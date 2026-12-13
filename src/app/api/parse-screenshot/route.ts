import { NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import { lookupTicker } from "./ticker-map";
import { KR_CODES } from "@/lib/finance/kr-master";
import { US_TICKERS } from "@/lib/finance/us-master";
import { GEMINI_SERVER_DAILY_LIMIT } from "@/lib/cache-storage";
import { isTinyImage } from "./image-size";
import { reconcileImagePrices } from "./price-consistency";
import { stripTrailingQuantity } from "./name-normalize";
import { guardRequest, isRatioEntry, RATIO_POOL, reserveGeminiCalls } from "@/server/api-guard";
import { respondScreenTotal, STOCK_TOTAL_MODE } from "./screen-total";
import { normalizeTradeDate } from "@/lib/asset/trade-date";
import { isAbnormalRatio } from "@/lib/asset/value-sanity";

export const maxDuration = 30;

// 국내 종목 티커 Set — section이 "해외"여도 이 안에 있으면 domestic으로 강제
// KRX 전종목 마스터 기준 (src/lib/kr-master.ts)
const DOMESTIC_TICKERS = KR_CODES;

type ParseAssetType = "stock" | "crypto" | "cash" | "loan" | "trade" | "crypto-trade";

// ─────────────────────────────────────────────────────────
// 주식 스키마 / 프롬프트 / 후처리
// ─────────────────────────────────────────────────────────

const STOCK_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      name: { type: Type.STRING },
      ticker: { type: Type.STRING },
      quantity: { type: Type.NUMBER },
      quantityMissing: { type: Type.BOOLEAN },
      currentPrice: { type: Type.NUMBER },
      averagePrice: { type: Type.NUMBER },
      currentValue: { type: Type.NUMBER },
      profitAmount: { type: Type.NUMBER },
      profitRate: { type: Type.NUMBER },
      section: { type: Type.STRING, enum: ["국내", "해외", "기타"] },
      currency: { type: Type.STRING, enum: ["KRW", "USD", "JPY"] },
      brokerHint: { type: Type.STRING },
      purchaseFx: { type: Type.NUMBER },
    },
    required: ["name", "ticker", "quantity", "quantityMissing", "profitRate", "section", "purchaseFx"],
  },
};

const buildStockPrompt = () => `증권 앱 보유종목 화면에서 종목별 정보를 추출하라.

필드:
name=종목명(그대로·정확히·수량·괄호 숫자·다음 줄 숫자를 붙이지 말 것. 이름이 두 줄로 줄바꿈되면 한 이름으로 합침(단어 중간에서 끊겼으면 공백 없이, 단어 사이면 공백 한 칸). 이름이 잘려 끝이 "("·"…"면 그 기호는 빼고 보이는 글자까지만), ticker=티커(국내 종목은 종목명만 정확히 추출하고 6자리 코드는 불확실하면 빈칸""·후처리 마스터가 종목명으로 코드 확정·SPY 등 해외주식에 국내 코드 임의 매핑 절대 금지·해외주식은 해외 티커 추론·모르면 ""), quantity=보유수량(숫자만), quantityMissing=수량이 화면에 없으면 true(이때 quantity=0)·실제 수량이 있으면 false, currentPrice=현재가(화면에 숫자로 명시된 경우만·없으면 0), averagePrice=평균단가(화면에 숫자로 명시된 경우만·없으면 0), currentValue=총평가금액(종목명 우측에 위치한 가장 큰 금액 숫자·단위 제외하고 숫자만·없으면 0), profitAmount=평가손익 금액(부호포함·수익률 옆의 금액 숫자·단위 제외·없으면 0), profitRate=손익률(부호포함·퍼센트 숫자 그대로: 8.39%면 8.39이며 0.0839로 바꾸지 말 것·없으면 0), section=국내|해외|기타, currency=통화(KRW|USD|JPY), brokerHint=화면에서 증권사명이 텍스트로 보이면 그대로 추출(예:"토스증권"·"미래에셋"·"키움")·없으면 "", purchaseFx=매입환율(해외주식을 산 시점의 원/달러 환율·"매입환율"·"매입 환율"·"매수환율" 열의 숫자만·"현재환율"은 넣지 말 것·없으면 0)

환율 열 규칙(해외주식 표): 머리에 "현재환율"과 "매입환율"(또는 "매수환율")이 한 칸에 위·아래로 쌓여 있으면 행의 같은 칸도 숫자 2개가 위·아래로 쌓여 있다. 머리 라벨이 "매입환율"인 쪽의 숫자(머리 아래 줄이 매입환율이면 행의 아래 숫자)가 purchaseFx이고, "현재환율" 쪽 숫자는 purchaseFx에 넣지 말고 무시한다. 환율 열이 보이면 모든 종목 행의 purchaseFx를 채운다(종목마다 값이 다름·예: 1386.38). 환율 열이 없으면 0.
숫자는 화면에 보이는 소수 자릿수 그대로 쓴다(예: 화면 284.5509는 284.5509, 7.9100은 7.91). 반올림·절사 금지.
종목명 옆에 붙은 "현금"·"신용"·"대출"·"담보" 같은 구분 표기는 종목명에 넣지 말 것(예: "테슬라 현금" → "테슬라").

화면에 없는 열은 추측해서 채우지 말고 비워라(숫자는 0, quantityMissing은 true). 화면에 보이지 않는 값을 다른 열의 값으로 대신 채우지 말 것.
"매입금액"·"평가금액"·"투자원금"은 종목 전체의 총액이다. 총액은 averagePrice(1주당 평균단가)·currentPrice(1주당 현재가)에 절대 넣지 말 것. "평가금액"은 currentValue에만 넣고, "매입금액"은 무시한다.
수량(보유수량) 열이 화면에 없으면 quantity=0·quantityMissing=true. 평균단가 열이 없으면 averagePrice=0, 현재가 열이 없으면 currentPrice=0.

무시: 계좌번호·총평가금액·광고배너

2줄 헤더 표 규칙: 한 칸 머리에 라벨 2개가 위·아래로 쌓여 있으면(예: 위"현재가"/아래"평균단가", 위"매입가"/아래"현재가", 위"평가손익"/아래"수익률") 각 행의 해당 칸도 숫자 2개가 위·아래로 쌓여 있다. 머리 라벨의 위·아래 순서를 행의 위·아래 숫자에 그대로 대응시킬 것(증권사마다 순서가 다름·순서를 가정하지 말고 머리를 보고 판단). "매입가"·"평균단가"·"평단가"·"매수평균가"는 averagePrice, "현재가"는 currentPrice. 검산: (현재가-평균단가)/평균단가×100이 수익률과 일치해야 한다.

2줄 행 규칙: 종목명 아래 줄에 숫자 2개가 나란히 있고 머리가 "주문가능"/"보유수량"이면 quantity는 반드시 "보유수량"(주문가능 아님·두 값이 다를 수 있음). 머리가 "평가금액"/"매입금액"이면 currentValue는 평가금액(위)이고 매입금액(아래)은 currentValue가 아니다. 이 숫자들을 종목명 뒤에 붙이지 말 것.

예시 레이아웃 (토스증권/도미노):
- 왼쪽: 브랜드(TIGER 등), 종목명, 수량이 2~3줄
- 오른쪽: 평가금액(큰 숫자), 평가손익+수익률(작은 숫자)
- 증권사 앱마다 레이아웃이 다를 수 있으므로 레이아웃보다 종목명·티커 기준으로 판단할 것

section 판단 규칙:
- 화면에 "해외주식" "국내주식" 탭·헤더·레이블이 명시된 경우 최우선 적용
- 종목명에 "인베스코(Invesco)", "뱅가드(Vanguard)", "iShares", "SPDR" 등 해외 운용사명이 포함되거나 QQQ·SPY·VOO 등 해외 ETF 약칭이 포함된 경우 section=해외
- 국내 ETF 브랜드(TIGER·KODEX·ACE·HANARO·SOL·RISE 등)와 혼동 금지

추출 규칙: 종목명 줄과 수량 줄 우측에 있는 숫자들을 각각 currentValue와 profitAmount로 정확히 매핑할 것. 한 행에 데이터가 흩어져 있어도 하나의 종목으로 합쳐서 추출.`;

interface GeminiStock {
  name: string;
  ticker?: string | null;
  quantity: number;
  quantityMissing: boolean;
  currentPrice?: number;
  averagePrice?: number;
  currentValue?: number;
  profitAmount?: number;
  profitRate: number;
  section: "국내" | "해외" | "기타";
  currency?: string;
  brokerHint?: string;
  /** 매입환율(원/달러). 화면에 있을 때만, 없으면 0 */
  purchaseFx?: number;
}

/** 매입환율 후보 범위(원/달러). 범위 밖(엔·오독 등)은 인식 안 된 값으로 본다 */
const FX_MIN = 300;
const FX_MAX = 5000;
const readPurchaseFx = (v: number | undefined): number => {
  const n = Number(v);
  return Number.isFinite(n) && n >= FX_MIN && n <= FX_MAX ? Math.round(n * 100) / 100 : 0;
};

function processStockResults(raw: GeminiStock[], today: string) {
  const filtered = raw.filter((s) => {
    if (!s.name) return false;
    const hasCurrentValue = (s.currentValue ?? 0) > 0;
    const hasCurrentPrice = (s.currentPrice ?? 0) > 0;
    const hasProfitAmount = (s.profitAmount ?? 0) !== 0;
    const hasProfitRate = (s.profitRate ?? 0) !== 0;
    const hasPurchaseFx = readPurchaseFx(s.purchaseFx) > 0;
    // 평가금액, 현재가, 수익금, 수익률, 매입환율 중 하나라도 있으면 처리 가능
    return hasCurrentValue || hasCurrentPrice || hasProfitAmount || hasProfitRate || hasPurchaseFx;
  });

  let prevCategory: "domestic" | "foreign" = "domestic";

  // 2줄 헤더 표에서 현재가·평단이 바뀌어 읽힌 경우 수익률로 교정 (평단 불일치 시 0 → 역산 경로).
  // 한 이미지는 위치가 모두 같으므로 이미지 단위 다수결로 소수익률 행에도 같은 방향 적용
  const fixedAll = reconcileImagePrices(
    filtered.map((r) => ({
      currentPrice: r.currentPrice ?? 0,
      averagePrice: r.averagePrice ?? 0,
      profitRate: r.profitRate ?? 0,
      evidence: {
        quantity: !r.quantityMissing && r.quantity > 0 ? r.quantity : undefined,
        currentValue: r.currentValue,
        profitAmount: r.profitAmount,
      },
    })),
  );

  return filtered.map((raw0, idx) => {
    const fixed = fixedAll[idx];
    // 종목명 끝에 붙은 수량 괄호(예: 미래에셋 "KODEX 미국빅테크10(104)") 제거
    // 종목명 끝에 붙은 계좌 구분(현금·신용·대출·담보, 공백으로 떨어진 경우만)은 종목명이 아니다(5.257)
    const cleanName = stripTrailingQuantity(raw0.name, raw0.quantityMissing ? 0 : raw0.quantity, raw0.ticker).replace(/\s+(?:현금|신용|대출|담보)$/, "").trim() || raw0.name;
    const s: GeminiStock = { ...raw0, name: cleanName, currentPrice: fixed.currentPrice, averagePrice: fixed.averagePrice };
    const rawTicker = s.ticker && s.ticker !== "null" ? s.ticker : null;
    let ticker = rawTicker || "";
    // ticker-map에 종목명이 등록된 경우 AI 반환값보다 map을 우선 (AI 오인식 교정)
    const mapTicker = lookupTicker(s.name);
    if (mapTicker && !(s.section === "해외" && /^\d{6}$/.test(mapTicker))) {
      ticker = mapTicker;
    } else if (!ticker) {
      // map에 없고 AI도 없으면 빈 티커 유지
    }

    // 유명 국내 ETF 브랜드로 시작하는지 검사 (예: TIGER 미국테크TOP10 IND)
    const isDomesticBrand = /^(TIGER|KODEX|ACE|KINDEX|HANARO|SOL|RISE|KBSTAR|ARIRANG|TIMEFOLIO|BIG|PLUS|KOSEF)(?:\s|[가-힣])/i.test(s.name);
    // 한글 없이 영문, 숫자, 기호 등으로만 구성된 순수 영문 이름인지 검사
    const isPureEnglish = /^[a-zA-Z0-9.\s&'-]+$/.test(s.name.trim());

    // AI가 티커 필드에 한글 종목명이나 이상한 긴 문자열을 넣은 경우 초기화
    if (/[가-힣]/.test(ticker) || ticker.length > 15) {
      ticker = lookupTicker(s.name) || "";
    }

    // 국내 ETF 브랜드인데 티커가 6자리 숫자가 아닌 경우(AI가 영문 문자열 등 환각을 넣은 경우) 재검색
    if (isDomesticBrand && !/^\d{6}$/.test(ticker)) {
      ticker = lookupTicker(s.name) || "";
    }

    // AI가 "SPY" 등 해외주식에 대해 의미상 유사한 국내 ETF 티커(예: 360750)를 환각으로 부여하는 것 방지
    if (isPureEnglish && !isDomesticBrand && /^\d{6}$/.test(ticker)) {
      ticker = lookupTicker(s.name) || "";
    }

    // 국내 브랜드가 아닌데 6자리 국내 코드를 AI가 반환한 경우 → lookupTicker로 재확인하여 해외 티커면 교체
    if (!isDomesticBrand && /^\d{6}$/.test(ticker)) {
      const lookedUp = lookupTicker(s.name);
      if (lookedUp && !/^\d{6}$/.test(lookedUp)) {
        ticker = lookedUp;
      }
    }

    // 티커 미확인인데 이름이 순수 영문(또는 영문+숫자 혼합, 마침표 포함)인 경우 티커로 간주
    if (!ticker && /^[a-zA-Z0-9.]+$/.test(s.name.replace(/\s/g, "")) && s.name.length <= 8) {
      ticker = s.name.replace(/\s/g, "").toUpperCase();
    }

    // 미국 방어 검증: 영문 티커가 마스터에 없으면(OCR 오독 의심) 종목명으로 유효 미국 티커를 찾아 교체
    if (ticker && !/^\d{6}$/.test(ticker) && /^[A-Z0-9.]+$/.test(ticker) && !US_TICKERS.has(ticker)) {
      const looked = lookupTicker(s.name);
      if (looked && looked !== ticker && US_TICKERS.has(looked)) {
        ticker = looked;
      }
    }

    const isDomesticTicker = ticker ? DOMESTIC_TICKERS.has(ticker) : false;
    // 6자리 숫자가 아닌 영문 티커 → 해외주식 (section이 "국내"여도 우선 적용)
    const isForeignTickerByShape = !!ticker && !/^\d{6}$/.test(ticker) && /^[A-Z0-9.]+$/.test(ticker);

    let category: "domestic" | "foreign" | "irp";
    if (s.section === "기타") {
      category = "irp";
    } else if (isDomesticTicker || isDomesticBrand) {
      category = "domestic";
      prevCategory = "domestic";
    } else if (isForeignTickerByShape || isPureEnglish || s.section === "해외") {
      category = "foreign";
      prevCategory = "foreign";
    } else if (s.section === "국내") {
      category = "domestic";
      prevCategory = "domestic";
    } else {
      category = prevCategory;
    }

    let quantity: number;
    let currentPrice: number;
    // 오독 가드(5.257): 총액이 수량 칸에 들어간 경우 — 같은 행의 현재가·평가금액과 앞뒤가 안 맞거나(평가금액÷현재가와 10배 이상 차이),
    // 현재가가 없을 때 수량이 평가금액과 사실상 같으면 수량 미인식으로 본다
    const cp = s.currentPrice ?? 0;
    // 평가금액 열이 없는 화면에서 모델이 평가손익을 currentValue에 넣는 경우가 있다(실측, 국내 2줄 헤더). 평가손익과 같은 값은 평가금액이 아니므로 오독 가드 근거로 쓰지 않는다
    const cvRaw = s.currentValue ?? 0;
    const cv = cvRaw > 0 && cvRaw !== Math.abs(s.profitAmount ?? 0) ? cvRaw : 0;
    const qtyLooksTotal = s.quantity > 0 && cv > 0 && (cp > 0 ? isAbnormalRatio(s.quantity, cv / cp) : Math.abs(s.quantity - cv) / cv < 0.005);
    const quantityUnread = !!s.quantityMissing || !(s.quantity > 0) || qtyLooksTotal;
    if (!quantityUnread) {
      quantity = Math.round(s.quantity * 1000000) / 1000000;
      // 현재가 우선, 없으면 평가금액÷수량, 없으면 수익금으로 역산
      if ((s.currentPrice ?? 0) > 0) {
        currentPrice = Math.round((s.currentPrice!) * 100) / 100;
      } else if ((s.currentValue ?? 0) > 0) {
        currentPrice = Math.round((s.currentValue! / quantity) * 100) / 100;
      } else if ((s.profitAmount ?? 0) !== 0 && s.profitRate !== 0) {
        // 수익금 = 현재가치 × (profitRate/100) → 현재가치 역산
        const currentTotalValue = (s.profitAmount! / (s.profitRate / 100)) + s.profitAmount!;
        currentPrice = Math.round((currentTotalValue / quantity) * 100) / 100;
      } else {
        currentPrice = 0;
      }
    } else {
      quantity = 1;
      // 수량을 못 읽었으면 평가금액(총액)을 1주당 현재가로 쓰지 않는다 — 화면에 있는 현재가만(없으면 0, 5.257)
      currentPrice = (s.currentPrice ?? 0) > 0 ? s.currentPrice! : 0;
    }

    // 오독 가드(5.257): 평단 칸에 매입금액·평가금액(총액)이 들어간 경우를 같은 행 값으로 걸러 미인식(0)으로 둔다.
    // ① 1주당 현재가 또는 평가금액÷수량과 10배 이상 차이 ② 수량을 못 읽었을 때 평가금액과 0.3~3배 안(총액끼리) ③ 평가금액−평가손익(=매입금액)과 2% 이내
    const rawAvg = s.averagePrice ?? 0;
    const unitRefs = [currentPrice, !quantityUnread && cv > 0 ? cv / quantity : 0];
    const costTotal = cv > 0 && (s.profitAmount ?? 0) !== 0 ? cv - s.profitAmount! : 0;
    const avgLooksTotal =
      rawAvg > 0 &&
      (unitRefs.some((r) => isAbnormalRatio(rawAvg, r)) ||
        (quantityUnread && cv > 0 && rawAvg / cv >= 0.3 && rawAvg / cv <= 3) ||
        (costTotal > 0 && Math.abs(rawAvg - costTotal) / costTotal < 0.02));
    const averagePriceEstimated = !(rawAvg > 0) || avgLooksTotal;
    const divisor = 1 + s.profitRate / 100;
    // 평단 미인식: 수량·현재가를 읽었고 수익률이 있을 때만 역산. 수익률 0·수량 미인식·현재가 0이면 만들지 않고 0(5.257)
    const canInferAvg = averagePriceEstimated && !quantityUnread && currentPrice > 0 && s.profitRate !== 0 && divisor > 0;
    // 화면에 보이는 자릿수를 유지(소수 넷째 자리까지, 5.257). 이전에는 둘째 자리 반올림
    const averagePrice = !averagePriceEstimated
      ? Math.round(rawAvg * 10000) / 10000
      : canInferAvg ? Math.round((currentPrice / divisor) * 100) / 100 : 0;

    // AI 원본 currency 보존 (환산 분기용)
    // 국내 티커가 아닌 종목(해외주식)인데 가격 >= 5000이면 원화 표시 앱으로 간주
    // category가 잘못 domestic으로 분류된 경우도 커버하기 위해 category 대신 isDomesticTicker 기준 사용
    const isForeignTicker = !isDomesticTicker && !!ticker;
    // 판정 기준 가격은 1주당 값(현재가, 없으면 화면 평단)뿐 — 총액은 쓰지 않는다
    const refPrice = currentPrice > 0 ? currentPrice : averagePriceEstimated ? 0 : averagePrice;
    const priceSeemKRW = (category === "foreign" || isForeignTicker) && refPrice >= 5000;
    const aiCurrencyIsKRW = s.currency === "KRW" || priceSeemKRW;
    const originalCurrency: "KRW" | "USD" | "JPY" = (s.currency === "JPY") ? "JPY"
      : aiCurrencyIsKRW ? "KRW"
        : (s.currency === "USD") ? "USD"
          : priceSeemKRW ? "KRW" : "USD";

    const currency = (originalCurrency === "USD" || originalCurrency === "JPY")
      ? originalCurrency
      : category === "foreign" ? "USD" : "KRW";

    return {
      id: `stock_import_${Date.now()}_${idx}`,
      name: s.name,
      ticker,
      quantity,
      currentPrice,
      averagePrice,
      currency: currency as "KRW" | "USD" | "JPY",
      originalCurrency,
      category,
      purchaseDate: today,
      description: "",
      section: category === "foreign" ? "해외" as const : category === "irp" ? "기타" as const : "국내" as const,
      brokerHint: s.brokerHint || "",
      // 수량 미인식(조용히 1로 채운 값)·평단 역산 여부 — 값 노출만, 기존 필드는 그대로
      quantityMissing: quantityUnread,
      averagePriceEstimated,
      // 매입환율(해외만, 화면에 있을 때만). 서버는 저장하지 않고 응답으로만 돌려준다
      purchaseFx: category === "foreign" ? readPurchaseFx(s.purchaseFx) : 0,
    };
  });
}

// ─────────────────────────────────────────────────────────
// 암호화폐 스키마 / 프롬프트 / 후처리
// ─────────────────────────────────────────────────────────

const CRYPTO_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      name: { type: Type.STRING },
      symbol: { type: Type.STRING },
      quantity: { type: Type.NUMBER },
      averagePrice: { type: Type.NUMBER },
      currentPrice: { type: Type.NUMBER },
      currentValue: { type: Type.NUMBER },
      profitAmount: { type: Type.NUMBER },
      profitRate: { type: Type.NUMBER },
      exchange: { type: Type.STRING },
      currency: { type: Type.STRING, enum: ["KRW", "USD"] },
    },
    required: ["name", "symbol", "quantity", "profitAmount", "profitRate"],
  },
};

const buildCryptoPrompt = () => `암호화폐 거래소 앱 보유 화면에서 코인 정보를 추출하라.

필드:
name=코인명(한글 또는 영문), symbol=심볼(BTC/ETH/XRP 등 대문자), quantity=보유수량(소수점 포함), averagePrice=코인 1개당 평균 매수단가("매수평균가"·"평균단가"·"평균매수가"·"Avg Buy Price" 라벨의 숫자·1개당 단가만 해당·없으면 0), currentPrice=코인 1개당 현재가("현재가"·"Current Price" 라벨이 화면에 명시된 경우만·없으면 0), currentValue="평가금액" 라벨이 정확히 붙은 숫자만(코인별 현재 총 평가액·"Est. Total Value" 같은 계좌 전체 총액이나 "매수금액"과는 다른 값·없으면 0), profitAmount=평가손익 금액(부호포함·"평가손익"·"수익금"·"Unrealized PNL"의 금액 부분(예: "-$0.80104797 (-46.88%)"에서 -0.80104797) 라벨의 숫자·없으면 0), profitRate=수익률(부호포함 숫자·"수익률"·"Unrealized PNL"의 괄호 안 퍼센트 부분(위 예시에서 -46.88) 라벨의 숫자·없으면 0), exchange=거래소명(업비트/빗썸/바이낸스 등·없으면 ""), currency=화면에 표시된 통화(금액 앞에 "$"·"USD" 표시면 USD, "원"·"KRW"·달러 표시 없으면 KRW)

레이아웃 힌트(업비트류 앱): 코인별로 2행에 걸쳐 숫자 4개가 좌우로 배치되는 경우가 흔함 — 1행 좌="보유수량", 1행 우="매수평균가"(1개당 단가), 2행 좌="평가금액"(현재 총 평가액), 2행 우="매수금액"(총매입원가). "평가금액"과 "매수금액"은 반드시 라벨을 정확히 구분해서 매칭할 것.

주의: "매수금액"(총매입원가)은 총액이므로 averagePrice(1개당 단가)·currentValue(평가금액) 어디에도 넣지 말 것 — 무시 목록으로 처리. USDT/USDC 같은 스테이블코인도 다른 코인과 동일하게 추출.

무시: 매수금액(총매입원가)·입금주소·이벤트 배너·미보유 코인·"Est. Total Value"(계좌 전체 총액)`;

interface GeminiCrypto {
  name: string;
  symbol: string;
  quantity: number;
  averagePrice?: number;
  currentPrice?: number;
  currentValue?: number;
  profitAmount?: number;
  profitRate?: number;
  exchange?: string;
  currency?: string;
}

function processCryptoResults(raw: GeminiCrypto[], today: string) {
  const filtered = raw.filter((s) => {
    if (!s.name || !s.symbol) return false;
    const hasCurrentValue = (s.currentValue ?? 0) > 0;
    const hasCurrentPrice = (s.currentPrice ?? 0) > 0;
    const hasProfitAmount = (s.profitAmount ?? 0) !== 0;
    const hasProfitRate = (s.profitRate ?? 0) !== 0;
    const hasAveragePrice = (s.averagePrice ?? 0) > 0;
    return hasCurrentValue || hasCurrentPrice || hasProfitAmount || hasProfitRate || hasAveragePrice;
  });

  return filtered.map((s, idx) => {
    const quantity = Math.round(s.quantity * 1e10) / 1e10;

    const avg = s.averagePrice ?? 0;
    const profitAmount = s.profitAmount ?? 0;
    const profitRate = s.profitRate ?? 0;

    // 평가손익 기반 매수금액(원가) = 평가손익 ÷ (수익률/100)
    const costFromProfit = profitAmount !== 0 && profitRate !== 0 ? profitAmount / (profitRate / 100) : 0;
    // 매수평균가 신뢰 여부: avg×수량(원가)이 평가손익 기반 원가와 일치하면 화면에 실제 표시된 값으로 간주.
    // (바이낸스처럼 매수평균가 미표시 화면에서 AI가 엉뚱한 값을 넣는 경우를 걸러냄)
    const avgReliable = avg > 0 && quantity > 0 && costFromProfit > 0
      && Math.abs(avg * quantity - costFromProfit) / costFromProfit < 0.25;

    // 현재가 계산 우선순위:
    // 1) 화면에 현재가가 명시된 경우
    // 2) (신뢰 가능한 매수평균가) + (평가손익 ÷ 수량) — 업비트류에서 정확. currentValue(평가금액) 오인식 영향 없음
    // 3) 평가손익+수익률로 평가금액 역산 후 ÷수량 — 매수평균가 미표시·신뢰불가 화면(바이낸스류)
    // 4) 평가금액 ÷ 수량
    // 5) 매수평균가 × (1 + 수익률/100)
    // 6) 매수평균가 그대로
    let currentPrice: number;
    if ((s.currentPrice ?? 0) > 0) {
      currentPrice = Math.round(s.currentPrice! * 100) / 100;
    } else if (avgReliable && profitAmount !== 0) {
      currentPrice = Math.round((avg + profitAmount / quantity) * 100) / 100;
    } else if (costFromProfit > 0 && quantity > 0) {
      currentPrice = Math.round(((costFromProfit + profitAmount) / quantity) * 100) / 100;
    } else if ((s.currentValue ?? 0) > 0 && quantity > 0) {
      currentPrice = Math.round((s.currentValue! / quantity) * 100) / 100;
    } else if (avg > 0 && profitRate !== 0) {
      currentPrice = Math.round(avg * (1 + profitRate / 100) * 100) / 100;
    } else {
      currentPrice = avg > 0 ? Math.round(avg * 100) / 100 : 0;
    }

    // 평균단가: 신뢰 가능한 값이면 그대로, 아니면 현재가÷(1+수익률/100)로 역산
    let averagePrice: number;
    let averagePriceMissing: boolean;
    if (avgReliable || (avg > 0 && costFromProfit <= 0)) {
      averagePrice = Math.round(avg * 100) / 100;
      averagePriceMissing = false;
    } else if (currentPrice > 0 && profitRate !== 0) {
      const divisor = 1 + profitRate / 100;
      averagePrice = divisor > 0 ? Math.round((currentPrice / divisor) * 100) / 100 : currentPrice;
      averagePriceMissing = false;
    } else {
      averagePrice = currentPrice;
      averagePriceMissing = true;
    }

    return {
      id: `crypto_import_${Date.now()}_${idx}`,
      name: s.name,
      symbol: s.symbol.toUpperCase(),
      quantity,
      averagePrice,
      currentPrice,
      averagePriceMissing,
      exchange: s.exchange || "",
      currency: s.currency === "USD" ? "USD" as const : "KRW" as const,
      purchaseDate: today,
      description: "",
    };
  });
}

// ─────────────────────────────────────────────────────────
// 현금성 자산 스키마 / 프롬프트 / 후처리
// ─────────────────────────────────────────────────────────

const CASH_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      name: { type: Type.STRING },
      type: { type: Type.STRING, enum: ["bank", "cma", "cash", "deposit", "savings"] },
      balance: { type: Type.NUMBER },
      institution: { type: Type.STRING },
    },
    required: ["name", "type", "balance"],
  },
};

const buildCashPrompt = () => `은행·증권 앱 계좌 화면에서 계좌·예금 정보를 추출하라.

필드:
name=계좌명 또는 상품명, type=bank(입출금·보통예금)|deposit(정기예금)|savings(적금)|cma(CMA·MMF)|cash(현금), balance=잔액(원화 정수), institution=금융기관명(없으면 "")

무시: 대출 항목·카드 한도·포인트·투자상품`;

interface GeminiCash {
  name: string;
  type: "bank" | "cma" | "cash" | "deposit" | "savings";
  balance: number;
  institution?: string;
}

function processCashResults(raw: GeminiCash[], today: string) {
  void today;
  return raw
    .filter((s) => s.name && s.balance > 0)
    .map((s, idx) => ({
      id: `cash_import_${Date.now()}_${idx}`,
      name: s.name,
      type: s.type,
      balance: Math.round(s.balance),
      currency: "KRW" as const,
      institution: s.institution || "",
      description: "",
    }));
}

// ─────────────────────────────────────────────────────────
// 대출 스키마 / 프롬프트 / 후처리
// ─────────────────────────────────────────────────────────

const LOAN_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      name: { type: Type.STRING },
      type: { type: Type.STRING, enum: ["credit", "minus", "mortgage-home", "mortgage-stock", "mortgage-insurance", "mortgage-deposit", "mortgage-other"] },
      balance: { type: Type.NUMBER },
      interestRate: { type: Type.NUMBER },
      institution: { type: Type.STRING },
      startDate: { type: Type.STRING },
    },
    required: ["name", "type", "balance", "interestRate"],
  },
};

const buildLoanPrompt = () => `대출 계좌 화면에서 대출 정보를 추출하라.

필드:
name=대출명, type=credit(신용대출)|minus(마이너스통장)|mortgage-home(부동산담보·주택/상가 무관)|mortgage-stock(주식담보)|mortgage-insurance(보험담보)|mortgage-deposit(예금담보)|mortgage-other(기타담보), balance=현재잔액(원화 정수), interestRate=금리(숫자만·예:3.5), institution=금융기관명(없으면 ""), startDate=대출실행일(YYYY-MM-DD·모르면 "")

무시: 예금·적금 항목·카드·포인트`;

interface GeminiLoan {
  name: string;
  type: "credit" | "minus" | "mortgage-home" | "mortgage-stock" | "mortgage-insurance" | "mortgage-deposit" | "mortgage-other";
  balance: number;
  interestRate: number;
  institution?: string;
  startDate?: string;
}

function processLoanResults(raw: GeminiLoan[], today: string) {
  return raw
    .filter((s) => s.name && s.balance > 0)
    .map((s, idx) => ({
      id: `loan_import_${Date.now()}_${idx}`,
      name: s.name,
      type: s.type,
      balance: Math.round(s.balance),
      interestRate: s.interestRate ?? 0,
      institution: s.institution || "",
      startDate: s.startDate || today,
      startDateMissing: !s.startDate,
      description: "",
    }));
}

// ─────────────────────────────────────────────────────────
// 거래 체결 내역 스키마 / 프롬프트 / 후처리
// ─────────────────────────────────────────────────────────

const TRADE_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      name: { type: Type.STRING },
      ticker: { type: Type.STRING },
      type: { type: Type.STRING, enum: ["buy", "sell"] },
      quantity: { type: Type.NUMBER },
      price: { type: Type.NUMBER },
      date: { type: Type.STRING },
      fee: { type: Type.NUMBER },
      section: { type: Type.STRING, enum: ["국내", "해외", "기타"] },
      currency: { type: Type.STRING, enum: ["KRW", "USD", "JPY"] },
      brokerHint: { type: Type.STRING },
    },
    required: ["name", "type", "quantity", "price", "section"],
  },
};

const buildTradePrompt = () => `증권 앱 체결 내역(거래 내역) 화면에서 거래 정보를 추출하라.

필드:
name=종목명(그대로), ticker=티커(화면에 보이면 최우선·없으면 ""), type=buy(매수)|sell(매도), quantity=체결수량(숫자만), price=체결단가(1주당 가격·숫자만), date=체결일(연도가 화면에 보이면 YYYY-MM-DD·연도가 없으면 MM-DD만·아예 없으면 ""), fee=수수료(숫자·없으면 0), section=국내|해외|기타, currency=통화(KRW|USD|JPY), brokerHint=화면에서 증권사명이 텍스트로 보이면 그대로 추출(예:"메리츠증권"·"토스증권"·"키움")·없으면 ""

판단 규칙:
- "매수" "BUY" → type=buy, "매도" "SELL" → type=sell
- price는 1주당 단가다. "체결가격/주문가격/체결단가/단가" 컬럼 값은 이미 1주당 가격이므로 그대로 사용하고 절대 수량으로 나누지 마라. (예: 수량 5, 체결가격 362 → price=362)
- "총 매수금액/정산금액/거래금액"처럼 합계 금액만 있고 1주당 단가가 전혀 없을 때만 price=합계÷수량으로 계산
- 체결일에 연도가 화면에 표시되지 않았으면 절대 연도를 추측하지 말고 MM-DD만 반환하라(예: "06/03" → "06-03")

무시: 계좌번호·총 평가금액·광고`;

interface GeminiTrade {
  name: string;
  ticker?: string | null;
  type: "buy" | "sell";
  quantity: number;
  price: number;
  date?: string;
  fee?: number;
  section: "국내" | "해외" | "기타";
  currency?: string;
  brokerHint?: string;
}

function processTradeResults(raw: GeminiTrade[], today: string) {
  return raw
    .filter((t) => t.name && t.quantity > 0 && t.price > 0)
    .map((t, idx) => {
      const rawTicker = t.ticker && t.ticker !== "null" ? t.ticker : null;
      let ticker = rawTicker || "";
      const mapTicker = lookupTicker(t.name);
      if (mapTicker) ticker = mapTicker;

      // 티커 없는데 영문 이름이면 티커로 간주
      if (!ticker && /^[a-zA-Z0-9.]+$/.test(t.name.replace(/\s/g, "")) && t.name.length <= 8) {
        ticker = t.name.replace(/\s/g, "").toUpperCase();
      }

      const isDomesticTicker = ticker ? DOMESTIC_TICKERS.has(ticker) : false;
      const isForeignTicker = !!ticker && !/^\d{6}$/.test(ticker) && /^[A-Z0-9.]+$/.test(ticker) && !isDomesticTicker;

      const section = isDomesticTicker ? "국내" as const
        : isForeignTicker || t.section === "해외" ? "해외" as const
        : t.section;

      const currency = section === "해외" ? (t.currency === "JPY" ? "JPY" : "USD") : "KRW";

      return {
        id: `trade_import_${Date.now()}_${idx}`,
        name: t.name,
        ticker,
        type: t.type,
        quantity: Math.round(t.quantity * 1000000) / 1000000,
        price: Math.round(t.price * 100) / 100,
        date: normalizeTradeDate(t.date, today),
        dateMissing: !t.date,
        fee: t.fee ?? 0,
        section,
        currency: currency as "KRW" | "USD" | "JPY",
        brokerHint: t.brokerHint || "",
      };
    });
}

// ─────────────────────────────────────────────────────────
// 암호화폐 거래(체결) 내역 스키마 / 프롬프트 / 후처리 (S-4.30)
// trade(주식)와 대칭이나 국내/해외 구분·통화 분기가 없어 section/currency 필드는 두지 않는다.
// ─────────────────────────────────────────────────────────

const CRYPTO_TRADE_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      name: { type: Type.STRING },
      symbol: { type: Type.STRING },
      type: { type: Type.STRING, enum: ["buy", "sell"] },
      quantity: { type: Type.NUMBER },
      price: { type: Type.NUMBER },
      date: { type: Type.STRING },
      fee: { type: Type.NUMBER },
      exchangeHint: { type: Type.STRING },
    },
    required: ["name", "symbol", "type", "quantity", "price"],
  },
};

const buildCryptoTradePrompt = () => `암호화폐 거래소 앱 체결 내역(거래 내역) 화면에서 거래 정보를 추출하라.

필드:
name=코인명(그대로), symbol=심볼(예: BTC, ETH — 화면에 보이면 최우선·없으면 코인명에서 추정), type=buy(매수)|sell(매도), quantity=체결수량(숫자만), price=체결단가(1개당 가격·숫자만), date=체결일(연도가 화면에 보이면 YYYY-MM-DD·연도가 없으면 MM-DD만·아예 없으면 ""), fee=수수료(숫자·없으면 0), exchangeHint=화면에서 거래소명이 텍스트로 보이면 그대로 추출(예:"업비트"·"빗썸"·"바이낸스")·없으면 ""

판단 규칙:
- "매수" "BUY" → type=buy, "매도" "SELL" → type=sell
- price는 1개당 단가다. "체결가격/주문가격/체결단가/단가" 컬럼 값은 이미 1개당 가격이므로 그대로 사용하고 절대 수량으로 나누지 마라.
- "총 매수금액/정산금액/거래금액"처럼 합계 금액만 있고 1개당 단가가 전혀 없을 때만 price=합계÷수량으로 계산
- 체결일에 연도가 화면에 표시되지 않았으면 절대 연도를 추측하지 말고 MM-DD만 반환하라

무시: 지갑주소·총 평가금액·광고`;

interface GeminiCryptoTrade {
  name: string;
  symbol: string;
  type: "buy" | "sell";
  quantity: number;
  price: number;
  date?: string;
  fee?: number;
  exchangeHint?: string;
}

function processCryptoTradeResults(raw: GeminiCryptoTrade[], today: string) {
  return raw
    .filter((t) => t.name && t.symbol && t.quantity > 0 && t.price > 0)
    .map((t, idx) => ({
      id: `crypto_trade_import_${Date.now()}_${idx}`,
      name: t.name,
      symbol: t.symbol.toUpperCase(),
      type: t.type,
      quantity: Math.round(t.quantity * 1000000) / 1000000,
      price: Math.round(t.price * 100) / 100,
      date: normalizeTradeDate(t.date, today),
      dateMissing: !t.date,
      fee: t.fee ?? 0,
      exchangeHint: t.exchangeHint || "",
    }));
}

// ─────────────────────────────────────────────────────────
// API 핸들러
// ─────────────────────────────────────────────────────────

// 업로드 이미지 실제 형식 검증(매직 바이트) — 클라이언트가 선언한 MIME만 믿지 않는다
function matchesImageSignature(bytes: Uint8Array, mime: string): boolean {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  switch (mime) {
    case "image/jpeg":
      return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case "image/png":
      return bytes[0] === 0x89 && ascii(1, 4) === "PNG";
    case "image/webp":
      return ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
    case "image/heic":
      return ascii(4, 8) === "ftyp";
    default:
      return false;
  }
}

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
/** /ratio 입구 요청의 모든 429 문구(일반 IP·입구·전역 공통) */
const RATIO_LIMIT_MESSAGE = "오늘 미리보기 이용이 많아 마감됐어요. 내일 다시 시도해 주세요.";

// 타입별 후처리 + 응답 — Gemini 결과와 작은 이미지 가드(빈 배열)가 같은 응답 형태를 쓴다
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function respondParsed(assetType: ParseAssetType, geminiRaw: any[], todayStr: string) {
  if (assetType === "crypto") return NextResponse.json({ cryptos: processCryptoResults(geminiRaw as GeminiCrypto[], todayStr) });
  if (assetType === "cash") return NextResponse.json({ cashes: processCashResults(geminiRaw as GeminiCash[], todayStr) });
  if (assetType === "loan") return NextResponse.json({ loans: processLoanResults(geminiRaw as GeminiLoan[], todayStr) });
  if (assetType === "trade") return NextResponse.json({ trades: processTradeResults(geminiRaw as GeminiTrade[], todayStr) });
  if (assetType === "crypto-trade") return NextResponse.json({ cryptoTrades: processCryptoTradeResults(geminiRaw as GeminiCryptoTrade[], todayStr) });
  // stock (기본)
  return NextResponse.json({ stocks: processStockResults(geminiRaw as GeminiStock[], todayStr) });
}

export async function POST(request: Request) {
  // 본문 파싱 전 출처·크기(이미지 10MB + multipart 여유) 검사 — 대용량 본문을 메모리에 올리기 전에 차단
  const blocked = guardRequest(request, { route: "parse-screenshot", maxBodyBytes: MAX_IMAGE_BYTES + 512 * 1024, l1PerMinute: 10 });
  if (blocked) return blocked;

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "AI 분석을 사용할 수 없습니다." }, { status: 500 });
  }

  // KST 기준 오늘 날짜
  const todayStr = new Date(Date.now() + 9 * 3600 * 1000).toISOString().split("T")[0];

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "이미지 업로드에 실패했습니다." }, { status: 400 });
  }

  const imageFile = formData.get("image") as File | null;
  if (!imageFile) {
    return NextResponse.json({ error: "이미지 파일이 없습니다." }, { status: 400 });
  }

  if (imageFile.size > MAX_IMAGE_BYTES) {
    return NextResponse.json({ error: "이미지 크기는 10MB 이하여야 합니다." }, { status: 400 });
  }

  const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/heic"];
  if (!allowedTypes.includes(imageFile.type)) {
    return NextResponse.json({ error: "JPG, PNG, WEBP, HEIC 형식만 지원합니다." }, { status: 400 });
  }

  // assetType 파라미터 (기본값: stock)
  const assetTypeRaw = formData.get("assetType");
  const assetType: ParseAssetType =
    assetTypeRaw === "crypto" ? "crypto"
      : assetTypeRaw === "cash" ? "cash"
        : assetTypeRaw === "loan" ? "loan"
          : assetTypeRaw === "trade" ? "trade"
            : assetTypeRaw === "crypto-trade" ? "crypto-trade"
              : "stock";

  // 이미지 → base64 변환 (처리 후 메모리에서 소멸, 저장 없음)
  const arrayBuffer = await imageFile.arrayBuffer();
  if (!matchesImageSignature(new Uint8Array(arrayBuffer, 0, Math.min(16, arrayBuffer.byteLength)), imageFile.type)) {
    return NextResponse.json({ error: "JPG, PNG, WEBP, HEIC 형식만 지원합니다." }, { status: 400 });
  }

  // 화면 합계 전용 호출(5.164) — 행 인식과 분리된 분기. 아래 행 경로(프롬프트·스키마·설정·응답)는 건드리지 않는다
  if (assetTypeRaw === STOCK_TOTAL_MODE) return respondScreenTotal(request, apiKey, arrayBuffer, imageFile.type);

  // 너무 작은 이미지(긴 변 < 200px)는 Gemini를 부르지 않고 빈 결과를 돌려준다 — 한도 차감 전에 거른다.
  // 판독 실패·HEIC는 통과. 크기·바이트는 로그하지 않는다(#109)
  if (isTinyImage(new Uint8Array(arrayBuffer), imageFile.type)) {
    return respondParsed(assetType, [], todayStr);
  }

  // 비중 미리보기(/ratio) 입구 요청은 전용 풀 한도를 추가로 적용하고 429 문구도 마감 안내로 바꾼다
  const ratioEntry = isRatioEntry(request, formData.get("entry"));

  // Gemini 호출 전 원자 예약(IP 일 한도 + 입구 풀 + 전역 한도) — 실패 응답도 비용이 발생하므로 차감 유지
  const denied = await reserveGeminiCalls(
    request,
    1,
    ratioEntry
      ? RATIO_LIMIT_MESSAGE
      : `오늘의 AI 분석 한도(${GEMINI_SERVER_DAILY_LIMIT}회)가 초과되었습니다. 내일 다시 시도해주세요.`,
    ratioEntry ? RATIO_POOL : undefined,
  );
  if (denied) return denied;

  const base64 = Buffer.from(arrayBuffer).toString("base64");

  // 타입별 프롬프트·스키마 선택
  const promptText =
    assetType === "crypto" ? buildCryptoPrompt()
      : assetType === "cash" ? buildCashPrompt()
        : assetType === "loan" ? buildLoanPrompt()
          : assetType === "trade" ? buildTradePrompt()
            : assetType === "crypto-trade" ? buildCryptoTradePrompt()
              : buildStockPrompt();

  const responseSchema =
    assetType === "crypto" ? CRYPTO_SCHEMA
      : assetType === "cash" ? CASH_SCHEMA
        : assetType === "loan" ? LOAN_SCHEMA
          : assetType === "trade" ? TRADE_SCHEMA
            : assetType === "crypto-trade" ? CRYPTO_TRADE_SCHEMA
              : STOCK_SCHEMA;

  try {
    const genAI = new GoogleGenAI({ apiKey });

    const result = await genAI.models.generateContent({
      model: "gemini-2.5-flash-lite",
      config: {
        thinkingConfig: { thinkingBudget: 0 },
        temperature: 0,
        maxOutputTokens: 2048,
        responseMimeType: "application/json",
        responseSchema,
      },
      contents: [
        {
          role: "user",
          parts: [
            { text: promptText },
            {
              inlineData: {
                mimeType: imageFile.type as "image/jpeg" | "image/png" | "image/webp" | "image/heic",
                data: base64,
              },
            },
          ],
        },
      ],
    });

    // 출력 한도에서 잘린 응답은 일부 종목만 담겼을 수 있다(#91 보유 현황 맞추기가 구분해 표시) — 기존 error 문구는 그대로
    if (String(result.candidates?.[0]?.finishReason) === "MAX_TOKENS") {
      return NextResponse.json(
        { error: "파싱 결과를 읽을 수 없습니다. 다른 스크린샷으로 시도해보세요.", code: "truncated" },
        { status: 422 }
      );
    }

    const rawText = result.text?.trim() ?? "";

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let geminiRaw: any[];
    try {
      geminiRaw = JSON.parse(rawText);
      if (!Array.isArray(geminiRaw)) throw new Error("배열이 아닌 응답");
    } catch {
      return NextResponse.json(
        { error: "파싱 결과를 읽을 수 없습니다. 다른 스크린샷으로 시도해보세요." },
        { status: 422 }
      );
    }

    return respondParsed(assetType, geminiRaw, todayStr);

  } catch (e) {
    const message = e instanceof Error ? e.message : "알 수 없는 오류";
    console.error("[api/parse-screenshot] error: ", message);

    const isOverloaded = message.includes("503") || message.includes("UNAVAILABLE") || message.includes("high demand");
    const isQuotaExceeded = message.includes("429") || message.includes("RESOURCE_EXHAUSTED") || message.includes("quota");
    const userMessage = isOverloaded
      ? "AI 서버가 일시적으로 혼잡합니다. 잠시 후 다시 시도해주세요."
      : isQuotaExceeded
        ? "AI 요청 한도를 초과했습니다. 잠시 후 다시 시도해주세요."
        : "AI 인식 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.";
    return NextResponse.json({ error: userMessage }, { status: 500 });
  }
}
