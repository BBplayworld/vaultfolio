import type { ProfitRefEntry, ProfitRefResponse } from "@/app/api/finance/profit/route";
import { STORAGE_KEYS, STORAGE_KEY_PREFIXES } from "@/lib/local-storage";
import type { Stock, Transaction } from "@/types/asset";
import { reconstructQty } from "@/lib/finance/dividend-calc";
import { normalizeTicker } from "@/lib/finance/finance-service";
import { isValidFxRate } from "@/lib/finance/fx-guard";
import { isUsEasternDST } from "@/lib/finance/stock-cache-slot";

const DOMESTIC_CATEGORIES = new Set(["domestic", "irp", "isa", "pension"]);

function todayKstYmd(): string {
  const nowKST = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return nowKST.toISOString().split("T")[0];
}

// 일별 수익 계산 — profit-chart daily와 stock-tab의 "전일 대비"가 같은 값을 쓰도록 통일
// 모든 종목의 종가 vs 종가 비교, 시점별 환율(prev=어제, ref=오늘) 적용
//
// useLivePrice(옵션, 기본 false — 기존 호출처는 전원 무변경): "종가 vs 종가"가 아니라
// "실시간 currentPrice vs 가장 최근 확정 종가"로 분자만 교체한다(상세 > 주식 리스트 등락율 전용, S-4.31 후속과 무관한 별개 개선).
// baseline은 refDate가 오늘이면(=오늘 종가 확정) prevPrice(어제), 아니면(장중이라 refDate 자체가 이미 어제) refPrice를 쓴다 —
// 두 경우 모두 "어제 종가"로 수렴하므로 시간대와 무관하게 항상 동일한 기준을 비교한다.
export function computeDailyStockProfit(
  stocks: Stock[],
  refData: ProfitRefResponse | undefined,
  currentRates: { USD: number; JPY: number },
  options: { useLivePrice?: boolean } = {},
): { dailyProfit: number | null; dailyProfitRate: number | null } {
  const { useLivePrice = false } = options;
  if (!refData) return { dailyProfit: null, dailyProfitRate: null };
  let profitSum = 0;
  let refSum = 0;
  let hasAny = false;
  const today = useLivePrice ? todayKstYmd() : "";
  for (const st of stocks) {
    if (!st.ticker || st.category === "unlisted" || !st.currentPrice) continue;
    const ticker = normalizeTicker(st);
    const ref = refData[ticker];
    if (!ref || ref.prevPrice === undefined || ref.prevDate === undefined) continue;
    const isUS = st.currency === "USD" && !DOMESTIC_CATEGORIES.has(st.category);
    const isJP = st.currency === "JPY" && !DOMESTIC_CATEGORIES.has(st.category);
    const rateFor = (rates: { USD: number; JPY: number }) =>
      isUS ? rates.USD : isJP ? rates.JPY / 100 : 1;

    let currentValue: number;
    let refValue: number;
    if (useLivePrice) {
      const baselineIsPrev = ref.refDate === today;
      const baselinePrice = baselineIsPrev ? ref.prevPrice : ref.refPrice;
      const baselineDate = baselineIsPrev ? ref.prevDate : ref.refDate;
      const baselineRate = rateFor(getRatesForDate(baselineDate, currentRates));
      currentValue = st.currentPrice * st.quantity * rateFor(currentRates);
      refValue = baselinePrice * st.quantity * baselineRate;
    } else {
      // ET 거래일 = 동일 KST 날짜의 환율 (ET 마감=KST 새벽, FX 미개장 → 전일 환율 적용)
      const prevRate = rateFor(getRatesForDate(ref.prevDate, currentRates));
      const refRate = rateFor(getRatesForDate(ref.refDate, currentRates));
      currentValue = ref.refPrice * st.quantity * refRate;
      refValue = ref.prevPrice * st.quantity * prevRate;
    }

    profitSum += currentValue - refValue;
    refSum += refValue;
    hasAny = true;
  }
  if (!hasAny) return { dailyProfit: null, dailyProfitRate: null };
  return {
    dailyProfit: profitSum,
    dailyProfitRate: refSum > 0 ? (profitSum / refSum) * 100 : 0,
  };
}

// 기간 중 산 종목 판정 — 매수일(YYYY-MM-DD)이 기간 기준일(시작 종가일)보다 뒤이고 평단이 있으면 true.
// 매수일이 비었거나 형식이 다르거나 기본값(1월 1일)이면 판정하지 않고 기존 기준 종가를 쓴다(무변경, 5.188 D2·qa D-1)
const YMD_RE = /^\d{4}-\d{2}-\d{2}/;
export function boughtAfterPeriodStart(st: Pick<Stock, "purchaseDate" | "averagePrice">, refDate: string): boolean {
  const pd = st.purchaseDate;
  if (typeof pd !== "string" || !YMD_RE.test(pd) || !YMD_RE.test(refDate)) return false;
  // 1월 1일 = 새 종목 매수일 기본값(직접 입력·스크린샷 첫 등록·맞추기 defaultNewPurchaseDate, #139) — 실제 매수일이 아닌 자리값이고
  // 국내·해외 모두 휴장이라 실제 매수일일 수 없다 → 판정하지 않고 기간 전 보유로 센다(main 무변경, 5.188 qa D-1)
  if (pd.slice(5, 10) === "01-01") return false;
  return pd.slice(0, 10) > refDate.slice(0, 10) && st.averagePrice > 0;
}

export interface PeriodStockValues {
  refValue: number; // 시작 값(기간 전 보유 = 기준 종가, 기간 중 산 종목 = 평단) × 지금 수량 × 현재 환율
  currentValue: number; // 최근 종가 × 지금 수량 × 현재 환율
  refDate: string; // 기간 기준일(시장 날짜 줄 표시용 — 산 종목도 기간 기준일 그대로)
  compareDate: string;
  fromPurchase: boolean; // 기간 중 산 종목이라 평단부터 셈(5.209: 기간 안 매수액을 시작 값에 더한 경우도 포함)
  withSellProceeds: boolean; // 5.209: 기간 안 매도대금을 끝 값에 더함('판 돈 포함')
}

// 거래를 stockId별로 색인(호출처가 1회 만들어 computePeriodStockValues에 넘긴다, 5.209) — 읽기 전용, 서버 전송 0
export function indexTxsByStock(txs: readonly Transaction[] | undefined): Map<string, Transaction[]> {
  const m = new Map<string, Transaction[]>();
  for (const t of txs ?? []) {
    const arr = m.get(t.stockId);
    if (arr) arr.push(t);
    else m.set(t.stockId, [t]);
  }
  return m;
}

// weekly/monthly/yearly 기간 수익 단일 계산(5.188 D2) — Hero·시장별·종목 행(profit-chart)과 성적표 투입 대비 성과·레버리지 축
// (computePeriodStockProfitTotal)이 같은 식을 쓴다. 같은 티커 병합 행은 항목(items)별로 계산해 더한다(산 날이 다른 묶음).
// 좌측 = 기간 기준 종가(기간 중 산 항목은 평단, 현지 통화), 우측 = 일별 최근 종가, 둘 다 현재 환율.
// daily는 prevPrice/prevDate 구조가 달라 대상 아님 — computeDailyStockProfit 사용.
// 5.209: txsByStock(선택)를 주면 기간 중 사고판 수량을 반영한다 — 시작 수량 = 지금 − 기간 안 매수 + 기간 안 매도(heldQtyAt 코어 공유),
// 시작 값 = (시작 수량 × 기준 종가 + Σ매수 수량×체결가) × 환율, 끝 값 = (지금 수량 × 최근 종가 + Σ매도 수량×체결가) × 환율.
// 항목별 대체(지금 식 = main과 같은 값): 기간 안 반영 거래 0건 · 맞추기 덮어씀 · 음수·NaN 역산 · 통화 불일치 · 체결가 이상.
// 5.256(#565): closedEnd = 닫힌 창(지난달 결산·지난해 결산). base가 '지금'이 아니라 창 끝 종가라, 끝 종가일(base.refDate) 뒤 거래는 창 밖이다 —
// 끝 수량에서 되돌리고 매수액·매도대금에 넣지 않는다. 끝 종가일 뒤에 산 항목은 창 동안 없던 것이라 뺀다. 기본(false)은 종전과 같은 값.
export function computePeriodStockValues(
  items: readonly Stock[],
  ref: ProfitRefEntry | null | undefined,
  base: ProfitRefEntry | null | undefined,
  currentRates: { USD: number; JPY: number },
  txsByStock?: ReadonlyMap<string, readonly Transaction[]>,
  closedEnd = false,
): PeriodStockValues | null {
  if (!ref || !base || ref.refPrice === undefined || ref.refDate === undefined || items.length === 0) return null;
  // 같은 묶음(티커·분류)은 통화·분류가 같아 환율 1개
  const st0 = items[0];
  const isUS = st0.currency === "USD" && !DOMESTIC_CATEGORIES.has(st0.category);
  const isJP = st0.currency === "JPY" && !DOMESTIC_CATEGORIES.has(st0.category);
  const rate = isUS ? currentRates.USD : isJP ? currentRates.JPY / 100 : 1;
  let totalQty = 0;
  let heldQty = 0; // 기간 전부터 보유(거래 역산 항목 제외)
  let boughtCost = 0; // 기간 중 산 항목의 평단 × 수량(현지 통화)
  let hasBoughtItem = false;
  let tradedQty = 0; // 거래로 역산한 항목의 지금 수량
  let tradedRef = 0; // 거래로 역산한 항목의 시작 값(현지 통화)
  let tradedCur = 0; // 거래로 역산한 항목의 끝 값(현지 통화)
  let tradedBuy = false;
  let tradedSell = false;
  for (const st of items) {
    if (closedEnd && boughtAfterPeriodStart(st, base.refDate)) continue; // 창이 끝난 뒤 산 항목
    totalQty += st.quantity;
    if (boughtAfterPeriodStart(st, ref.refDate)) {
      boughtCost += st.averagePrice * st.quantity;
      hasBoughtItem = true;
      continue;
    }
    const traded = txsByStock ? tradedValues(st, txsByStock.get(st.id), ref, base, closedEnd) : null;
    if (traded) {
      tradedQty += st.quantity;
      tradedRef += traded.refLocal;
      tradedCur += traded.curLocal;
      if (traded.buyCost > 0) tradedBuy = true;
      if (traded.sellProceeds > 0) tradedSell = true;
    } else {
      heldQty += st.quantity;
    }
  }
  const fromPurchase = hasBoughtItem || tradedBuy;
  // 산·거래 항목이 없으면 기존 식 그대로(지금 수량 × 기준 종가) — main과 같은 값(부동소수 순서 유지)
  const refLocal = (hasBoughtItem ? ref.refPrice * heldQty + boughtCost : ref.refPrice * heldQty) + tradedRef;
  const curLocal = base.refPrice * (totalQty - tradedQty) + tradedCur;
  const refValue = refLocal * rate;
  const currentValue = curLocal * rate;
  return { refValue, currentValue, refDate: ref.refDate, compareDate: base.refDate, fromPurchase, withSellProceeds: tradedSell };
}

// 한 항목의 거래 역산 값(현지 통화). null이면 지금 식으로 대체 — 거래 0건·덮어씀·음수·통화 불일치·체결가 이상
function tradedValues(
  st: Stock,
  txs: readonly Transaction[] | undefined,
  ref: ProfitRefEntry,
  base: ProfitRefEntry,
  closedEnd: boolean,
): { refLocal: number; curLocal: number; buyCost: number; sellProceeds: number } | null {
  if (!txs || txs.length === 0 || ref.refDate === undefined) return null;
  const own = txs.filter((t) => t.stockId === st.id && t.reflected);
  const r = reconstructQty(st, own, ref.refDate.slice(0, 10), "after");
  if (r.qtyUsed !== "derived" || r.reverted.length === 0) return null;
  // 닫힌 창: 끝 수량 = 끝 종가일 시점 수량, 창 안 거래 = (시작 종가일, 끝 종가일]
  let endQty = st.quantity;
  let inWindow: readonly Transaction[] = r.reverted;
  if (closedEnd) {
    const endCut = base.refDate.slice(0, 10);
    const e = reconstructQty(st, own, endCut, "after");
    if (e.qtyUsed !== "derived") return null;
    endQty = e.qty;
    inWindow = r.reverted.filter((t) => t.date <= endCut);
  }
  let buyCost = 0;
  let sellProceeds = 0;
  for (const t of inWindow) {
    if (t.currency !== st.currency || !Number.isFinite(t.price) || t.price <= 0 || !Number.isFinite(t.quantity)) return null;
    if (t.type === "buy") buyCost += t.quantity * t.price;
    else sellProceeds += t.quantity * t.price;
  }
  return {
    refLocal: r.qty * ref.refPrice + buyCost,
    curLocal: endQty * base.refPrice + sellProceeds,
    buyCost,
    sellProceeds,
  };
}

// 체험 데모 전용(5.189 D5) — 체험은 시세 갱신을 하지 않아 보유 현재가가 데모 고정값인데 기준 종가 응답은 실종가다.
// 그대로 쓰면 기간 끝 값(실종가)과 평단(데모 값)이 어긋나 `산 값 750,000원 → 5,550,000원 +640%`처럼 보인다.
// 종목마다 배율 k = 보유 현재가 ÷ 최근 종가(daily refPrice)를 기간·일별 종가에 같이 곱해
// 기간 끝 값 = 데모 현재가(불리기·상세와 같은 값), 기간 시작 종가는 실종가 변화율 그대로 둔다 → 기간 중 산 종목 행 = 평단 대비.
// 순수 함수, 입력 불변. 호출처는 체험(isTrialMode)에서만 쓴다 — 운영 사용자·preview 데모(실시간 시세)는 무변경.
// period === daily면 두 응답이 같은 객체라 같은 결과를 돌려준다. 최근 종가·현재가가 없는 종목은 그대로.
export function anchorProfitRefToHeldPrices(
  stocks: readonly Pick<Stock, "ticker" | "category" | "currentPrice">[],
  periodRef: ProfitRefResponse | undefined,
  dailyRef: ProfitRefResponse | undefined,
): { period: ProfitRefResponse | undefined; daily: ProfitRefResponse | undefined } {
  if (!dailyRef) return { period: periodRef, daily: dailyRef };
  const held = new Map<string, number>();
  const won = new Set<string>(); // 원화 종가 종목(국내 분류) — 배율 값을 원 단위로 맞춘다
  for (const s of stocks) {
    if (!s.ticker || !(s.currentPrice > 0)) continue;
    const t = normalizeTicker(s);
    if (held.has(t)) continue;
    held.set(t, s.currentPrice);
    if (DOMESTIC_CATEGORIES.has(s.category)) won.add(t);
  }
  const ratio = new Map<string, number>();
  for (const [t, price] of held) {
    const last = dailyRef[t]?.refPrice;
    if (last !== undefined && last > 0) ratio.set(t, price / last);
  }
  const scale = (data: ProfitRefResponse, isDaily: boolean): ProfitRefResponse => {
    const out: ProfitRefResponse = {};
    for (const [t, e] of Object.entries(data)) {
      const k = ratio.get(t);
      if (!e || k === undefined) { out[t] = e; continue; }
      // 최근 종가는 현재가 그대로(곱셈 오차 없이), 나머지 종가는 같은 배율.
      // 원화 종목은 원 단위로 반올림 — 소수 시작값이면 행(원 반올림 표시) 합과 Hero(반올림 전 합)가 1원 어긋난다(5.189 qa F-1)
      const sc = (v: number) => (won.has(t) ? Math.round(v * k) : v * k);
      const next: ProfitRefEntry = { ...e, refPrice: isDaily ? held.get(t)! : sc(e.refPrice) };
      if (e.prevPrice !== undefined) next.prevPrice = sc(e.prevPrice);
      if (e.chipPair) next.chipPair = { ...e.chipPair, closePrice: sc(e.chipPair.closePrice), basePrice: sc(e.chipPair.basePrice) };
      out[t] = next;
    }
    return out;
  };
  const daily = scale(dailyRef, true);
  if (periodRef === dailyRef) return { period: daily, daily };
  return { period: periodRef ? scale(periodRef, false) : periodRef, daily };
}

// weekly/monthly/yearly 기간 수익 합계 — computePeriodStockValues 합(자산 성적표 등 총합만 필요한 곳)
export function computePeriodStockProfitTotal(
  stocks: Stock[],
  periodRefData: ProfitRefResponse | undefined,
  dailyRefData: ProfitRefResponse | undefined,
  currentRates: { USD: number; JPY: number },
  txs?: readonly Transaction[],
): number | null {
  if (!periodRefData || !dailyRefData) return null;
  const txsByStock = txs && txs.length > 0 ? indexTxsByStock(txs) : undefined;
  let profitSum = 0;
  let hasAny = false;
  for (const st of stocks) {
    if (!st.ticker || st.category === "unlisted" || !st.currentPrice) continue;
    const ticker = normalizeTicker(st);
    const v = computePeriodStockValues([st], periodRefData[ticker], dailyRefData[ticker], currentRates, txsByStock);
    if (!v) continue;
    profitSum += v.currentValue - v.refValue;
    hasAny = true;
  }
  return hasAny ? profitSum : null;
}

// mtd = 이번 달(지난달 마지막 거래일 종가 → 오늘, #560) — 5.256부터 주식 월 탭은 asof를 쓰고 mtd는 구 클라이언트용 서버 경로로만 남는다. monthly(최근 1개월)는 시장과 비교가 쓴다
// asof = 임의 날짜 이하 마지막 종가(5.256 #565) — 자산 변화 주식 탭이 전체 자산 탭과 같은 창(시작일·닫힌 창 끝일)으로 조회한다. 날짜 인자(asOf) 필수
export type ProfitPeriod = "daily" | "weekly" | "monthly" | "yearly" | "ytd" | "mtd" | "asof";

// 국내·해외 날짜 맞춤(종가 기준) 옵션
// - sameBusinessDay(같은 거래일, 기본): 국내·해외 모두 해외(foreign) 영업일로 정렬
// - kstAccessDay(시장별 최신): 국내=domestic, 해외=foreign 독립 산출 (현행)
export type ProfitBasis = "sameBusinessDay" | "kstAccessDay";

export const DEFAULT_PROFIT_BASIS: ProfitBasis = "sameBusinessDay";

// 더보기·성과 두 화면이 공유하는 화면 문구(#222). 옵션 배열은 두 곳이 동일 참조로 InlineSelector에 전달
const PROFIT_BASIS_OPTIONS = [
  { value: "sameBusinessDay", label: "같은 거래일" },
  { value: "kstAccessDay", label: "시장별 최신" },
] as const;
export const PROFIT_BASIS_COPY = {
  name: "국내·해외 날짜 맞춤",
  summary: "국내·해외 종가를 어느 날짜로 묶어 더할지 정해요.",
  options: PROFIT_BASIS_OPTIONS,
  notes: [
    { label: PROFIT_BASIS_OPTIONS[0].label, text: "국내·해외 모두 같은 날짜의 종가로 더해요. 해외 종가는 다음 날 새벽에 정해져요." },
    { label: PROFIT_BASIS_OPTIONS[1].label, text: "지금(한국 시간) 기준으로 각 시장의 마지막 종가를 더해요. 두 시장 날짜가 다를 수 있어요." },
    // ")" 뒤 줄바꿈 방지: keep-all이어도 괄호 뒤에서 끊겨 U+2060으로 묶음(qa D-1 재점검)
    { label: undefined, text: "기간 수익·성적표·시장 비교(홈·상세 포함)\u2060에 함께 적용돼요." },
  ],
} as const;

export function getProfitBasis(): ProfitBasis {
  if (typeof window === "undefined") return DEFAULT_PROFIT_BASIS;
  const v = localStorage.getItem(STORAGE_KEYS.profitBasis);
  return v === "kstAccessDay" || v === "sameBusinessDay" ? v : DEFAULT_PROFIT_BASIS;
}

export function setProfitBasis(basis: ProfitBasis): void {
  if (typeof window === "undefined") return;
  try { localStorage.setItem(STORAGE_KEYS.profitBasis, basis); } catch { /* ignore */ }
}

function formatYmd(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

function rollbackToWeekday(d: Date): void {
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) {
    d.setUTCDate(d.getUTCDate() - 1);
  }
}

// 일별 종가 비교쌍 산출 (KST, 시장별 보정 + 토/일 보정)
// - domestic: 16:00 컷오프 — 장후면 ref=오늘, 장중이면 ref=어제
// - foreign:  미국장이 같은 KST 일자에 다시 열려 한투 API가 장중 데이터를 줄 수 있으므로
//             항상 ref=어제 KST 영업일(=새벽에 완전 마감된 미국 종가)
// 일별 수익 = ref 종가 - prev 종가
export function getDailyClosingRefDates(market: "domestic" | "foreign"): { prevDate: string; refDate: string } {
  const nowKST = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const todayDow = nowKST.getUTCDay();

  const ref = new Date(nowKST);
  if (market === "foreign") {
    // 해외: 어제 KST 영업일 (마감 후 1시간까지는 한 칸 더 과거 — KIS 게시 지연 안전망)
    // 미국장 마감: DST(ET 16:00) = KST 05:00 → 컷오프 06:00, STD = KST 06:00 → 컷오프 07:00
    // 새벽 ET 장중 시간대에 요청 시 KIS가 직전 완료일을 반환하여 stale 매핑이 영구 저장되는 문제 방지
    const hhmm = nowKST.getUTCHours() * 100 + nowKST.getUTCMinutes();
    const cutoff = isUsEasternDST(new Date()) ? 600 : 700;
    ref.setUTCDate(ref.getUTCDate() - 1);
    rollbackToWeekday(ref);
    if (hhmm < cutoff) {
      ref.setUTCDate(ref.getUTCDate() - 1);
      rollbackToWeekday(ref);
    }
  } else {
    // 국내: 컷오프 이후 평일이면 오늘, 그 외엔 직전 영업일
    const hhmm = nowKST.getUTCHours() * 100 + nowKST.getUTCMinutes();
    const afterCutoffOnWeekday = hhmm >= 1600 && todayDow !== 0 && todayDow !== 6;
    if (!afterCutoffOnWeekday) {
      ref.setUTCDate(ref.getUTCDate() - 1);
      rollbackToWeekday(ref);
    }
  }
  const prev = new Date(ref);
  prev.setUTCDate(prev.getUTCDate() - 1);
  rollbackToWeekday(prev);

  return { prevDate: formatYmd(prev), refDate: formatYmd(ref) };
}

// 단일 기준일 반환 — 기존 호출처 호환용 (ref 날짜만 사용)
export function getDailyClosingRefDate(market: "domestic" | "foreign"): string {
  return getDailyClosingRefDates(market).refDate;
}

// 이번 달(mtd) 명목 기준일 = KST 지난달 말일(주말이면 금요일) — 서버(profit-dates)·캐시 토큰이 같은 함수를 쓴다(#560).
// 휴장이면 그 이하 최근 종가(서버 롤백). 해외는 미국 날짜 기준이라, 1일 새벽처럼 미국 말일 장이 아직 안 끝났으면
// 확정된 최근 미국 종가일로 당긴다(시작·끝 같은 날 = 0원, 컷오프 뒤 말일 종가로 바뀜) — 진행 중 종가가 기준으로 굳지 않게
export function getMtdRefDate(market: "domestic" | "foreign"): string {
  const nowKST = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const end = new Date(Date.UTC(nowKST.getUTCFullYear(), nowKST.getUTCMonth(), 0));
  rollbackToWeekday(end);
  const monthEnd = formatYmd(end);
  if (market === "domestic") return monthEnd;
  const usRef = getDailyClosingRefDates("foreign").refDate;
  return usRef < monthEnd ? usRef : monthEnd;
}

// asof 조회 허용 범위(일) — 연 결산(전전년 말 → 전년 말)과 건너뛴 해까지 덮고, 임의 옛 날짜로 캐시 키·외부 호출이 늘지 않게 막는다
export const ASOF_MAX_DAYS = 1100;
const ASOF_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// 서버(라우트 검증)·화면(조회 전 판정)이 같은 함수를 쓴다. 실제 달력 날짜이고 오늘(KST) 이하·ASOF_MAX_DAYS 이내
export function isAsofDateAllowed(date: string | null | undefined): date is string {
  if (typeof date !== "string" || !ASOF_DATE_RE.test(date)) return false;
  const ms = Date.parse(`${date}T00:00:00.000Z`);
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== date) return false;
  const today = Date.parse(`${todayKstYmd()}T00:00:00.000Z`);
  return ms <= today && today - ms <= ASOF_MAX_DAYS * 86_400_000;
}

// 전체 자산 탭의 KST d일 기록에 들어 있는 해외 종가의 명목일 = d 전날(주말이면 금요일) — saveSnapshots가 쓰는 getDailyClosingRefDates("foreign")의
// "해외 = KST 어제"와 같은 규칙(KST d일이 끝날 때 미국 d일 장은 아직 열리지도 않았다). 미국 휴장이면 서버가 그 이하 최근 종가로 롤백
export function asofForeignNominalDate(date: string): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  rollbackToWeekday(d);
  return formatYmd(d);
}

// asof 실제 조회일 — 서버(라우트)·캐시 토큰·화면이 같은 함수를 쓴다(5.256 #565). 전체 자산 탭의 d일 기록에 든 종가일과 같아야 하므로
// 두 시장 모두 기록 규칙(saveSnapshots = getDailyClosingRefDates, kstAccessDay)을 따르고 basis(국내·해외 날짜 맞춤 설정)는 쓰지 않는다.
// - 국내 = min(요청일(주말이면 금요일), 국내 확정 종가일)
// - 해외 = 지난 날짜면 요청일 전날(주말이면 금요일) = 그날 마지막 기록의 미국 종가일. 이 날짜는 늦어도 KST 어제 아침에 확정돼 상한이 필요 없다.
//   오늘 날짜면 지금 저장되는 기록과 같은 getDailyClosingRefDates("foreign")(컷오프 전에는 한 칸 더 과거).
//   지난 날짜에 getDailyClosingRefDates를 상한으로 쓰면 안 된다 — 일·월요일 새벽(컷오프 전)에는 KST 어제가 주말인데도 한 칸 더 내려가
//   금요일 종가(토 아침 확정)가 목요일로 당겨진다(qa 재점검 결함). 저장 규칙(getDailyClosingRefDates)은 건드리지 않는다
// 요청일의 장이 아직 안 끝났으면 진행 중 종가가 기준으로 굳지 않게 확정된 날로 당긴다. 휴장은 서버가 그 이하 최근 종가로 롤백.
// 세 번째 인자(basis)는 호출처 호환용으로만 받는다
export function getAsofRefDate(date: string, market: "domestic" | "foreign", _basis?: ProfitBasis): string {
  void _basis;
  if (market === "foreign") {
    if (date >= todayKstYmd()) return getDailyClosingRefDates("foreign").refDate;
    return asofForeignNominalDate(date);
  }
  const d = new Date(`${date}T00:00:00.000Z`);
  rollbackToWeekday(d);
  const nominal = formatYmd(d);
  const confirmed = getDailyClosingRefDates("domestic").refDate;
  return nominal < confirmed ? nominal : confirmed;
}

// 캐시 키의 기간 경계 토큰(날짜 부분). 캐시 키 생성과 옛 키 정리(prunePeriodProfitCache)가 공유
export function getProfitCacheToken(
  period: ProfitPeriod,
  basis: ProfitBasis = "kstAccessDay",
  asOf?: string,
): string {
  const nowKST = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const todayStr = nowKST.toISOString().split("T")[0];
  // asof = 오늘 + 시장별 실제 조회일. 오늘이 맨 앞이라 날짜가 바뀌면 옛 키가 통째로 정리된다(prunePeriodProfitCache, #558과 같은 하루 단위).
  // 컷오프를 지나 실제 조회일이 바뀌면 다시 받는다(#560 mtd와 같은 이유)
  if (period === "asof") {
    const d = asOf ?? todayStr;
    return `${todayStr}_${getAsofRefDate(d, "domestic", basis)}_${getAsofRefDate(d, "foreign", basis)}`;
  }
  if (period === "daily") {
    // 국내·해외 컷오프가 독립적(국내 16:00, 해외 06:00/07:00 KST)이므로 두 시장 기준일을 모두 포함
    // → kstAccessDay에서 해외 컷오프만 지나도(국내 16:00 전) 캐시가 무효화되어 해외 종가가 갱신됨
    // (sameBusinessDay는 둘 다 해외 기준이라 동일 값)
    const krRef = getDailyClosingRefDates(basis === "sameBusinessDay" ? "foreign" : "domestic").refDate;
    const usRef = getDailyClosingRefDates("foreign").refDate;
    return `${krRef}_${usRef}`;
  }
  // mtd = 날짜 + 해외 기준일 — 1일 새벽 미국 컷오프를 지나 기준일이 말일로 바뀌면 다시 받는다(#560). 평소엔 하루 1키
  if (period === "mtd") return `${todayStr}_${getMtdRefDate("foreign")}`;
  // weekly·monthly·yearly·ytd = 날짜. 기준일이 매일 한 칸씩 움직이므로 달·연 토큰이면 그 달·그해 첫 계산의 기준일이 고착된다(#558).
  // ytd는 분할 반영이 연말까지 지연되지 않게 날짜(#150)
  return todayStr;
}

export function getProfitCacheKey(
  tickers: string,
  period: ProfitPeriod,
  basis: ProfitBasis = "kstAccessDay",
  asOf?: string,
): string {
  const p = `${STORAGE_KEY_PREFIXES.profit}${basis}:`;
  return `${p}${period}:${getProfitCacheToken(period, basis, asOf)}:${tickers}`;
}

// 환율 이력 (날짜별 USD/JPY)
export type ExchangeHistory = Record<string, { USD: number; JPY: number }>;

export function readExchangeHistory(): ExchangeHistory {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.exchangeHistory);
    return raw ? (JSON.parse(raw) as ExchangeHistory) : {};
  } catch {
    return {};
  }
}

function writeExchangeHistory(h: ExchangeHistory): void {
  try {
    localStorage.setItem(STORAGE_KEYS.exchangeHistory, JSON.stringify(h));
  } catch { /* ignore */ }
}

// 오늘자 환율 기록 (입장 시 1회 호출). 한 달치만 유지.
export function recordTodayExchangeRate(rates: { USD: number; JPY: number }): void {
  if (typeof window === "undefined") return;
  const nowKST = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const todayStr = nowKST.toISOString().split("T")[0];
  const history = readExchangeHistory();
  history[todayStr] = { USD: rates.USD, JPY: rates.JPY };
  // 30일 이전 항목 정리
  const cutoff = new Date(nowKST);
  cutoff.setUTCDate(cutoff.getUTCDate() - 30);
  const cutoffStr = cutoff.toISOString().split("T")[0];
  for (const date of Object.keys(history)) {
    if (date < cutoffStr) delete history[date];
  }
  writeExchangeHistory(history);
}

// 서버 3일치 환율 이력을 로컬에 보충 — 로컬에 없는 날짜만 추가(로컬 우선, 서버는 빈칸 보충)
// 해외 일별수익의 전날 환율을 미접속 기기에서도 동일하게 확보하기 위함
export function mergeExchangeHistory(server: Record<string, { USD: number; JPY: number }>): void {
  if (typeof window === "undefined" || !server) return;
  const history = readExchangeHistory();
  let changed = false;
  for (const [date, rates] of Object.entries(server)) {
    if (history[date]) continue; // 로컬 우선: 이미 있으면 보존
    // USD·JPY 각각 유효해야 기록 (JPY 0 오염 방지, #483)
    if (!rates || !isValidFxRate(rates.USD) || !isValidFxRate(rates.JPY)) continue;
    history[date] = { USD: rates.USD, JPY: rates.JPY };
    changed = true;
  }
  if (changed) writeExchangeHistory(history);
}

// 특정 일자의 환율 조회. 없으면 fallback.
// 클라이언트 전용 (localStorage 접근)
export function getRatesForDate(
  date: string,
  fallback: { USD: number; JPY: number },
): { USD: number; JPY: number } {
  if (typeof window === "undefined") return fallback;
  const history = readExchangeHistory();
  const found = history[date];
  if (!found) return fallback;
  // 통화별로 무효(0·누락)면 fallback 사용 — 이미 저장된 JPY 0 이력 복구 (#483)
  return {
    USD: isValidFxRate(found.USD) ? found.USD : fallback.USD,
    JPY: isValidFxRate(found.JPY) ? found.JPY : fallback.JPY,
  };
}

/** 닫힌 기간(to = 끝일 YYYY-MM-DD)은 끝일 환율(그날 기록, 없으면 현재 환율), 진행 중(null)은 현재 환율 — 닫힌 결산 값이 매일 바뀌지 않게 한다(#573) */
export function ratesForWindowEnd(
  to: string | null,
  live: { USD: number; JPY: number },
): { USD: number; JPY: number } {
  return to ? getRatesForDate(to, live) : live;
}

// 현재가 갱신과 동일한 배치 패턴 (asset-data-context.tsx BATCH_SIZE/BATCH_DELAY_MS 참조)
// KIS rate limit 회피: 3개씩 묶어 1초 간격으로 순차 호출
const PROFIT_BATCH_SIZE = 3;
const PROFIT_BATCH_DELAY_MS = 1000;
/** 오늘 행 저장(saveSnapshots) 경로 전용 배치 대기(5.275 #614) — 다른 호출자는 기본 1000ms 유지 */
export const SNAPSHOT_PROFIT_BATCH_DELAY_MS = 500;

interface FetchProfitRefOptions {
  // 배치 응답이 올 때마다 누적 결과를 콜백으로 전달 (점진 노출용)
  onProgress?: (partial: ProfitRefResponse) => void;
  // 모든 배치 완료(또는 캐시 hit) 시 호출. fromCache=true면 네트워크 호출 없이 즉시 반환된 것
  onComplete?: (fromCache: boolean) => void;
  // 중단 신호 (탭 전환 등). true 반환 시 다음 배치 전 종료
  signal?: AbortSignal;
  // 호출자 식별자 (signal 미전달 등 경고 로그에 사용)
  caller?: string;
  // 종가 기준 옵션. 미전달 시 kstAccessDay(legacy: 스냅샷·기존 호출 동작 보존)
  basis?: ProfitBasis;
  // KIS 외부 API 일시 오류(5회 이상 토큰 실패) 응답 헤더 감지 시 호출
  onKisUnavailable?: () => void;
  // 429·5xx로 끝내 실패하고 받은 종목이 0일 때 호출(abort·점검·일부 성공 제외) — 스켈레톤 잔존 방지(#170)
  onFailed?: () => void;
  // period === "asof" 전용 — 이 날짜(YYYY-MM-DD) 이하 마지막 종가. 서버로는 종목코드·날짜·basis만 나간다(5.256 #565)
  asOf?: string;
  // 배치 사이 대기(ms). 미전달 시 PROFIT_BATCH_DELAY_MS(1000) — saveSnapshots만 짧게 전달(5.275 #614)
  batchDelayMs?: number;
}

// 동일 cacheKey로 진행 중인 호출을 추적 — 두 호출자가 동시에 캐시 miss 시 한쪽만 fetch하고 결과 공유
// aborted: 선행 호출이 자기 signal abort로 끝났는지, unavailable: 점검(X-KIS-Unavailable)으로 잘렸는지
// — 부분 결과를 후행 호출자에게 "완료"로 넘기지 않기 위함(#141)
// incomplete: 429·5xx로 배치가 끝내 실패 — 일부 종목이 빠진 결과라 저장·완료 처리하지 않는다(#4.85)
type InFlightResult = { data: ProfitRefResponse; aborted: boolean; unavailable: boolean; incomplete: boolean };

/** 재시도 대상 응답(429·5xx). X-KIS-Unavailable(점검)은 별도 경로 */
const isRetryableStatus = (status: number) => status === 429 || status >= 500;
/** Retry-After(초) → 대기 ms. 1~5초로 제한, 10초 초과 요청은 재시도하지 않는다(null) */
export function profitRetryDelayMs(retryAfter: string | null): number | null {
  const sec = retryAfter === null ? NaN : Number(retryAfter);
  if (!Number.isFinite(sec) || sec < 0) return 1000;
  if (sec > 10) return null;
  return Math.min(5000, Math.max(1000, sec * 1000));
}
const inFlightFetches = new Map<string, Promise<InFlightResult>>();

// 완전한 로컬 캐시만 동기로 읽는다(없거나 불완전하면 null). fetchProfitRef 첫 단계와 같은 판정 —
// 홈 '내 종목 오늘'(#246)이 첫 렌더에 캐시 적중 결과를 그려 자리 잡기를 없애는 데 쓴다(요청 0)
export function readCompleteProfitCache(
  tickers: string,
  period: ProfitPeriod,
  basis: ProfitBasis = "kstAccessDay",
  asOf?: string,
): ProfitRefResponse | null {
  const cacheKey = getProfitCacheKey(tickers, period, basis, asOf);
  // 요청한 모든 티커가 키로 존재해야 완전한 캐시 — 점검으로 잘려 일부만 저장된
  // 과거 잔존 캐시를 "완료"로 오인하지 않도록 검증(과거 종가는 불변이라 완전하면 그대로 신뢰)
  // daily는 prevPrice/prevDate(전일 대비용, 선택 필드)가 ref와 별개 하위 작업으로 채워지므로
  // 그것까지 있어야 진짜 완전 — 없으면 computeDailyStockProfit이 해당 종목만 조용히 건너뛰어
  // 일부 데이터로 계산된 수치가 점검 배너 대신 노출되는 문제 방지
  const requestedTickers = tickers.split(",").filter(Boolean);
  const isCacheComplete = (data: ProfitRefResponse): boolean =>
    requestedTickers.length > 0 && requestedTickers.every((t) => {
      if (!(t in data)) return false;
      const entry = data[t];
      if (entry === null) return true; // 확정된 "기준가 없음" — 완전한 응답
      if (period === "daily") return entry.prevPrice !== undefined && entry.prevDate !== undefined;
      return true;
    });
  try {
    const raw = localStorage.getItem(cacheKey);
    if (raw) {
      const cached = JSON.parse(raw) as ProfitRefResponse;
      if (isCacheComplete(cached)) return cached;
    }
  } catch { /* ignore */ }
  return null;
}

export async function fetchProfitRef(
  tickers: string,
  period: ProfitPeriod,
  options: FetchProfitRefOptions = {},
): Promise<ProfitRefResponse> {
  const { onProgress, onComplete, signal, caller = "unknown", basis = "kstAccessDay", onKisUnavailable, onFailed, asOf, batchDelayMs = PROFIT_BATCH_DELAY_MS } = options;
  const cacheKey = getProfitCacheKey(tickers, period, basis, asOf);
  if (!signal) {
    console.warn(`[PROFIT][${caller}] signal 미전달 — 이 호출은 abort 불가`);
  }
  const cached = readCompleteProfitCache(tickers, period, basis, asOf);
  if (cached) {
    onProgress?.(cached);
    onComplete?.(true);
    return cached;
  }

  // 동일 cacheKey로 진행 중인 fetch가 있으면 그 결과를 공유 (네트워크 중복 호출 방지)
  // dedup된 호출자는 점진 노출 없이 최종 결과만 1회 받음 (캐시 hit과 동일 취급)
  const existing = inFlightFetches.get(cacheKey);
  if (existing) {
    const { data, aborted, unavailable, incomplete } = await existing;
    if (signal?.aborted) return data;
    // 선행 호출이 abort로 끝났으면 부분 결과(첫 배치 중이면 {})를 완료로 주지 않고 처음부터 다시 조회 —
    // 선행은 저장하지 않았으므로 캐시 miss, 그 사이 다른 호출이 시작했으면 그쪽에 dedup(#141)
    if (aborted) return fetchProfitRef(tickers, period, options);
    // 선행이 점검으로 잘렸으면 선행 호출자와 같은 규칙: 받은 부분만 진행으로 넘기고 점검 알림, 완료 처리·재요청 없음(#141)
    if (unavailable) {
      if (Object.keys(data).length > 0) onProgress?.(data);
      onKisUnavailable?.();
      return data;
    }
    // 선행이 429·5xx로 일부 실패했으면 부분만 진행으로 넘기고 완료 처리하지 않음(#4.85)
    if (incomplete) {
      if (Object.keys(data).length > 0) onProgress?.(data);
      else onFailed?.();
      return data;
    }
    onProgress?.(data);
    onComplete?.(true);
    return data;
  }

  // abort 가능한 sleep — signal abort 시 즉시 깨어나 다음 배치 진입을 차단
  const sleepAbortable = (ms: number) => new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => { clearTimeout(t); resolve(); }, { once: true });
  });

  // abort 시 inFlightFetches에서 즉시 제거 — 후속 호출자가 죽은 promise에 묶이지 않도록
  const cleanupInFlight = () => {
    if (inFlightFetches.get(cacheKey) === promise) inFlightFetches.delete(cacheKey);
  };
  signal?.addEventListener("abort", cleanupInFlight, { once: true });

  const runFetch = async (): Promise<InFlightResult> => {
    const tickerArr = tickers.split(",").filter(Boolean);
    const merged: ProfitRefResponse = {};
    // 점검(X-KIS-Unavailable)으로 배치 중 잘린 경우 — 불완전한 결과이므로 "완료"로 취급하지 않음
    let hitUnavailable = false;
    // 429·5xx로 배치가 끝내 실패 — 불완전 결과(저장·완료 생략). 재시도는 실행 전체에서 1회만(요청량 상한: 배치 수 + 1)
    let incomplete = false;
    let retriesLeft = 1;
    for (let i = 0; i < tickerArr.length; i += PROFIT_BATCH_SIZE) {
      if (signal?.aborted) break;
      if (i > 0) await sleepAbortable(batchDelayMs);
      if (signal?.aborted) break;
      const batchTickers = tickerArr.slice(i, i + PROFIT_BATCH_SIZE).join(",");
      try {
        const url = `/api/finance/profit?tickers=${batchTickers}&period=${period}&basis=${basis}${period === "asof" && asOf ? `&date=${asOf}` : ""}`;
        let res = await fetch(url, { signal });
        // 토큰 발급 실패 누적 또는 전량 조회 실패로 외부 API 일시 오류 → 콜백 후 추가 배치 중단
        if (res.headers.get("X-KIS-Unavailable") === "1") {
          hitUnavailable = true;
          onKisUnavailable?.();
          break;
        }
        if (!res.ok && isRetryableStatus(res.status) && retriesLeft > 0) {
          const delay = profitRetryDelayMs(res.headers.get("Retry-After"));
          if (delay !== null) {
            retriesLeft--;
            await sleepAbortable(delay);
            if (signal?.aborted) break;
            res = await fetch(url, { signal });
            if (res.headers.get("X-KIS-Unavailable") === "1") {
              hitUnavailable = true;
              onKisUnavailable?.();
              break;
            }
          }
        }
        if (res.ok) {
          const data: ProfitRefResponse = await res.json();
          Object.assign(merged, data);
          onProgress?.({ ...merged });
        } else {
          // 끝내 실패 — 429가 이어질 가능성이 커 남은 배치는 보내지 않는다.
          // 재시도 대상이 아닌 4xx(400·404 등, 서버 롤백으로 asof를 모르는 경우 포함)도 같다: 예전엔 '정상 완료'로 지나가
          // 응답 0·완료 처리만 되어 주식 탭 시세가 로딩에 고착됐다(#572)
          incomplete = true;
          break;
        }
      } catch { /* abort 등 정상 흐름 */ }
    }
    // 모든 배치가 정상 완료된 경우에만 저장 — 점검으로 잘린 불완전한 결과는 캐시에 남기지 않아
    // 다음 호출이 "정상 완료"로 오인하지 않고 반드시 재시도하도록 함
    if (!signal?.aborted && !hitUnavailable && !incomplete) {
      try { localStorage.setItem(cacheKey, JSON.stringify(merged)); } catch { /* ignore */ }
      onComplete?.(false);
    }
    if (!signal?.aborted && !hitUnavailable && incomplete && Object.keys(merged).length === 0) onFailed?.();
    return { data: merged, aborted: !!signal?.aborted, unavailable: hitUnavailable, incomplete };
  };

  const promise = runFetch();
  inFlightFetches.set(cacheKey, promise);
  try {
    return (await promise).data;
  } finally {
    cleanupInFlight();
  }
}
