// 자산 성적표 계산 유틸 (Plus 산출물)
// - point-in-time: getAssetSummary 결과로 "넣은 돈 vs 번 돈(그중 환차익)" 분해
// - 시계열 원인분해 델타: 인리치드 스냅샷 2건으로 Δ순자산을 시세/환율/입출금으로 분해
// 투자 조언 아님 — 사용자 자신의 자산의 사실·구조·변화만 계산

import { cashLinkId } from "@/lib/trade/linked-record";
import { resyncInflowDate } from "@/lib/asset/resync/apply";
import { kstTodayString, isSundayDateStr } from "@/lib/asset/import-inherit";
import { assetIdRegisteredDate, DIVIDEND_CAUSE_LABEL } from "./settlement";
import { deriveBaseSnapshot, type PositionLike, type TxLike } from "@/lib/trade/trade-utils";
import type { AssetData, AssetSummary, DailyAssetSnapshot, MonthlyAssetSnapshot } from "@/types/asset";

// ── point-in-time 성적표 ──────────────────────────────────────────────
export interface AssetReport {
  totalCost: number;      // 넣은 돈 (총 투입원가, 부채 무관)
  equity: number;         // 자기자본 (= totalCost - 부채) — 실제 내가 넣은 돈
  totalProfit: number;    // 번 돈 (평가손익)
  totalProfitRate: number;   // 총자산 수익률 (= totalProfit / totalCost)
  equityReturnRate: number;  // 자기자본 수익률 gross (= totalProfit / equity, 레버리지 반영·이자 미차감). 성적표 뷰는 이자 차감 net rate를 별도 계산해 표시(ROE 표준)
  currencyGain: number;   // 그중 환차익 (해외주식)
  priceGain: number;      // 순수 시세손익 (= totalProfit, 환차 제외. #601)
  perClass: { key: string; label: string; cost: number; value: number; profit: number }[];
  // 부채 실질 비용
  annualInterest: number;         // 연간 이자 추정 = Σ 잔액 × 금리 (전체 부채)
  monthlyInterest: number;        // 월 이자 추정 = annualInterest / 12
  // 대출별 상세 (연이자 내림차순). id는 성적표에서 해당 대출 수정 다이얼로그를 여는 딥링크용
  loanInterest: { id: string; name: string; balance: number; rate: number; annual: number; isRealEstate: boolean }[];
  // 투자 레버리지 이자 — 부동산 담보(mortgage-home·부동산 연계) 제외.
  // 부동산은 시세 자동갱신이 없어 수익 측정이 불가하므로, "이자 vs 투자 수익" 비교에는
  // 주식·배당 수익과 짝이 되는 투자성 레버리지 이자만 사용한다.
  annualInterestInvest: number;
  monthlyInterestInvest: number;
  // 투자 레버리지 잔액(부동산 담보 제외)과, 금융 투자 원가(주식+암호화폐) 중 대출이 차지하는 비율.
  // "레버리지가 벌어온 수익" = 총 투자수익 × 이 비율 (빌린 돈도 내 돈과 같은 수익률로 일한다고 가정)
  investLoanBalance: number;
  financialInvestCost: number; // 대출비율의 분모 = 주식원가 + 코인원가 (부동산·현금 제외)
  investLeverageRatio: number; // 0~1 (cap 1)
  debtRatio: number;              // 부채비율 (%) = 대출잔액 / 총자산
  leverage: number;               // 레버리지 배수 = totalCost / equity (equity ≤ 0이면 0)
}

export function buildAssetReport(data: AssetData, summary: AssetSummary): AssetReport {
  const currencyGain = summary.stockCurrencyGain;
  // totalProfit은 getAssetSummary에서 이미 환차를 뺀 시세손익이다(원가를 현재 환율로 잡음) — 환차를 또 빼면 이중 차감(#601)
  const priceGain = summary.totalProfit;
  // 자기자본 = 총원가 - 부채(대출 + 임차보증금). 순자산과 동일한 부채 기준.
  const equity = summary.totalCost - summary.loanBalance - summary.tenantDepositTotal;
  const equityReturnRate = equity > 0 ? (summary.totalProfit / equity) * 100 : 0;
  // 연간 이자 추정 — risk 프롬프트와 동일 수식 (단순 잔액 × 금리)
  const loanInterest = data.loans
    .filter((l) => l.balance > 0 && l.interestRate > 0)
    .map((l) => ({
      id: l.id,
      name: l.name,
      balance: l.balance,
      rate: l.interestRate,
      annual: l.balance * (l.interestRate / 100),
      isRealEstate: l.type === "mortgage-home" || !!l.linkedRealEstateId,
    }))
    .sort((a, b) => b.annual - a.annual);
  const annualInterest = loanInterest.reduce((sum, l) => sum + l.annual, 0);
  const annualInterestInvest = loanInterest.filter((l) => !l.isRealEstate).reduce((sum, l) => sum + l.annual, 0);
  // 투자 레버리지 잔액 — 금리 0이어도 잔액은 비율에 포함 (부동산 담보만 제외)
  const investLoanBalance = data.loans
    .filter((l) => l.balance > 0 && !(l.type === "mortgage-home" || !!l.linkedRealEstateId))
    .reduce((sum, l) => sum + l.balance, 0);
  const financialInvestCost = summary.stockCost + summary.cryptoCost;
  const investLeverageRatio = financialInvestCost > 0 ? Math.min(1, investLoanBalance / financialInvestCost) : 0;
  const debtRatio = summary.totalValue > 0 ? (summary.loanBalance / summary.totalValue) * 100 : 0;
  const leverage = equity > 0 ? summary.totalCost / equity : 0;
  const perClass = [
    { key: "stock", label: "주식", cost: summary.stockCost, value: summary.stockValue, profit: summary.stockProfit },
    { key: "crypto", label: "암호화폐", cost: summary.cryptoCost, value: summary.cryptoValue, profit: summary.cryptoProfit },
    { key: "realEstate", label: "부동산", cost: summary.realEstateCost, value: summary.realEstateValue, profit: summary.realEstateProfit },
    { key: "physical", label: "실물", cost: summary.physicalCost, value: summary.physicalValue, profit: summary.physicalProfit },
  ].filter((c) => c.cost > 0 || c.value > 0);
  return {
    totalCost: summary.totalCost,
    equity,
    totalProfit: summary.totalProfit,
    totalProfitRate: summary.totalProfitRate,
    equityReturnRate,
    currencyGain,
    priceGain,
    perClass,
    annualInterest,
    monthlyInterest: annualInterest / 12,
    annualInterestInvest,
    monthlyInterestInvest: annualInterestInvest / 12,
    investLoanBalance,
    financialInvestCost,
    investLeverageRatio,
    loanInterest,
    debtRatio,
    leverage,
  };
}

// ── 기간별 원인분해 (스냅샷 기반) ─────────────────────────────────────
// Δ순자산을 직관적 원인으로 분해: 시세 / 환율 / 새로 넣은 자산(저축·신규 매수) / 부채 증감.
// 표시용 주 원인은 절대값 상위 1~2개(topCauses), 나머지도 restCauses로 이름을 살려 노출한다
// ("그 외" 한 덩어리로 접으면 환율·부채가 뭉쳐 무엇 때문인지 알 수 없다).
export type AttributionPeriod = "1w" | "1m" | "3m" | "ytd";

// 원인 키 — 시세·매수/매도는 자산군까지 명시한다("시세 상승"만으로는 주식인지 코인인지 알 수 없음).
// "price"(자산군 없는 통합 시세)는 시작 스냅샷이 레거시라 자산군 분해가 불가능한 예측 모드 전용.
// 순자산 변동의 원인은 시세·환율·자산 유입/유출뿐이므로 "그 외"(잔차) 범주는 두지 않는다.
// "income"과 "cash"는 서로 다른 것이다 — income은 cashTransactions에 실제로 기록된 입출금만,
// cash는 기록으로 설명되지 않는 현금 잔액의 실측 변동(직접 잔액 수정 등, 사건을 단정하지 않음).
export type AttributionCauseKey =
  | "price" | "price:stock" | "price:crypto" | "price:realEstate" | "price:physical"
  | "fx"
  | "buy:stock" | "sell:stock"
  | "buy:crypto" | "sell:crypto"
  | "buy:realEstate" | "sell:realEstate"
  | "buy:physical" | "sell:physical"
  | "income" | "cash" | "deposit" | "debt";

export interface AttributionCause {
  key: AttributionCauseKey;
  label: string;
  amount: number;
  sentence: string; // 뷰가 그대로 렌더하는 문장
  // 금액에 예측치(자산군 미분리 구간 안분 등)가 섞여 있는지 — 뷰의 항목별 "일부 예측" 배지가 이 값을 쓴다.
  estimated?: boolean;
}

export interface PeriodAttribution {
  fromDate: string;
  toDate: string;
  // 기록 필터용 실제 구간 경계(YYYY-MM-DD) — fromDate/toDate는 표시용이라 월별 시작점이면 "YYYY-MM"이다(S-4.33)
  windowFrom?: string;
  windowTo?: string;
  deltaNet: number;
  priceEffect: number;   // 투자 성과(시세)
  fxEffect: number;      // 환율 영향
  savingEffect: number;  // 새로 넣은 자산 중 거래내역으로 설명되지 않는 잔여 (직접 입력 수정·코인·부동산 매수 등)
  buyEffect: number;     // 기간 내 반영된 주식 매수 체결액 (KRW 환산)
  sellEffect: number;    // 기간 내 반영된 주식 매도 체결액 (음수)
  // 현금 순유입 (기간 내 입금−출금, 월급·목돈 등). **반영된 기록만** — cashTransactions에 실제
  // 기록이 없으면 0이다. 기록 없이 잔액이 변한 부분은 별도 "cash" 원인으로 분리된다.
  incomeEffect: number;
  debtEffect: number;    // 부채 증감 (−Δ대출: 상환=+, 증가=−)
  // Hero 경로에서 시작일 당일 현금·대출 기록을 createdAt로 걸러냈는가(#252) — 기록 목록이 원인과 같은 술어를 쓰게 한다(저장 안 함)
  startDayGated?: boolean;
  // 시작 스냅샷이 v2 미만 → 예측 분해: Δ순자산·과거 순자산은 실측(스냅샷) 그대로 쓰되,
  // 저축·부채는 현재 자산 정보의 매수일·대출일로, 환율은 환율 이력 + 현재 외화노출로 추정
  estimated: boolean;
  // 하이브리드 구간 합성 시: 이 날짜 **이전** 구간만 예측이고 이후는 실측. undefined=전체 실측,
  // toDate와 같으면 전체 예측(구 estimated===true와 동일 의미). 뷰의 "일부 예측" 배지가 이 필드를 쓴다.
  estimatedUntil?: string;
  // pickTopCauses에 넘긴 key별 raw 효과 벡터(top/rest 분류 전) — 하이브리드 구간 합성이
  // key별로 합산할 수 있도록 버리지 않고 보존한다. estimated: 이 구간 자체가 예측 분해인지
  // (resolveAttribution의 예측 분기 산출물은 전부 true, 정밀 분기는 전부 false).
  effects: { key: AttributionCauseKey; amount: number; estimated?: boolean }[];
  topCauses: AttributionCause[]; // 주요 원인 1~2개
  restEffect: number;    // topCauses 외 나머지 합 (표시 합계 검증용)
  restCauses: AttributionCause[]; // topCauses 외 원인 중 표시 임계값 이상인 것들 (환율·부채 등)
  // 기간 중 현금 잔액이 크게 움직였다가 순변화 없이(또는 미미하게) 되돌아온 경우 — resolveAttribution은
  // 두 끝점만 비교해 "cash" 순변화만 보므로, 왕복은 net에 안 잡혀 원인 목록에서 통째로 사라진다.
  // 없으면(왕복이 없거나 daily 세부가 없는 예측 구간) undefined.
  cashRoundTrip?: { peakAmount: number; peakDate: string };
}

const PERIOD_DAYS: Record<AttributionPeriod, number> = { "1w": 7, "1m": 30, "3m": 91, ytd: 366 };

// 원인 항목을 따로 표시할 최소 금액 — 만원 단위 반올림 표기라 1만원 미만은 "+0만원"이 되어 노이즈
export const CAUSE_DISPLAY_MIN = 10000;

const fmtManwon = (v: number): string => {
  const man = Math.round(Math.abs(v) / 10000);
  const sign = v >= 0 ? "+" : "−";
  if (man >= 10000) return `${sign}${(man / 10000).toFixed(1)}억원`;
  return `${sign}${man.toLocaleString()}만원`;
};

// 축약 정의형 라벨 — 방향(부호)까지 반영해 짧게. 홈 헤더 등 좁은 공간용이자 모든 라벨의 단일 출처
// (AttributionCause.label·서술형 문장이 모두 이 값에서 파생된다).
export function causeShortLabel(key: AttributionCauseKey, amount: number): string {
  switch (key) {
    case "price": return amount >= 0 ? "보유자산 시세 상승" : "보유자산 시세 하락";
    case "price:stock": return amount >= 0 ? "주식 시세 상승" : "주식 시세 하락";
    case "price:crypto": return amount >= 0 ? "코인 시세 상승" : "코인 시세 하락";
    case "price:realEstate": return amount >= 0 ? "부동산 시세 상승" : "부동산 시세 하락";
    case "price:physical": return amount >= 0 ? "실물 평가 상승" : "실물 평가 하락";
    case "fx": return amount >= 0 ? "환율 상승" : "환율 하락";
    case "buy:stock": return "주식 매수";
    case "sell:stock": return "주식 매도";
    case "buy:crypto": return "코인 매수";
    case "sell:crypto": return "코인 매도";
    case "buy:realEstate": return "부동산 매수";
    case "sell:realEstate": return "부동산 매도";
    case "buy:physical": return "실물 매입";
    case "sell:physical": return "실물 매도";
    case "income": return amount >= 0 ? "현금 입금" : "현금 출금";
    case "cash": return amount >= 0 ? "신규 현금" : "현금 정리";
    case "deposit": return amount >= 0 ? "임차보증금 반환" : "임차보증금 증가";
    case "debt": return amount >= 0 ? "대출 상환" : "추가 대출";
  }
}

// 효과값 → 사용자 문장 (증가/감소 방향별). 라벨은 causeShortLabel에서 파생해 두 표기가 어긋나지 않게 한다.
export function causeSentence(key: AttributionCauseKey, amount: number): string {
  const amt = fmtManwon(amount);
  const label = causeShortLabel(key, amount);
  switch (key) {
    case "price":
    case "price:stock":
    case "price:crypto":
    case "price:realEstate":
    case "price:physical":
      return amount >= 0 ? `${label}으로 ${amt} 늘었어요.` : `${label}이 ${amt} 깎았어요.`;
    case "fx":
      return amount >= 0 ? `${label}이 ${amt} 보탰어요.` : `${label}이 ${amt} 깎았어요.`;
    // 매수·매도는 자산군을 라벨에 명시해 "새로 넣은 돈"이 어디로 갔는지 바로 읽히게 한다.
    case "buy:stock":
    case "buy:crypto":
    case "buy:realEstate":
    case "buy:physical":
      return `${label}로 ${amt} 늘었어요.`;
    case "sell:stock":
    case "sell:crypto":
    case "sell:realEstate":
    case "sell:physical":
      return `${label}로 ${amt} 줄었어요.`;
    case "income":
      return amount >= 0
        ? `${label}으로 ${amt} 늘었어요.`
        : `${label}으로 ${amt} 줄었어요.`;
    case "cash":
      // 기록된 입출금(income)과 달리 이 값은 잔차다 — 주식·코인·부동산(dCostStock 등 델타)·
      // 대출(breakdown.loans 델타)과 완전히 같은 방식(createdAt 같은 생성시점 필드 없이 스냅샷
      // 델타만으로 감지)이라, 신규 계좌 추가든 기존 잔액 직접 수정이든 구분하지 않고 대출의
      // "새로 추가한 대출로 ~"와 동일한 확신 톤을 쓴다("직접 수정"·"추정"으로 되돌리지 말 것 —
      // 계좌를 정말 새로 만든 경우에도 "잔액을 몰래 고쳤다"는 오해를 주던 문제 수정, 2026-08-07).
      return amount >= 0
        ? `새로 추가한 현금으로 ${amt} 늘었어요.`
        : `현금 정리로 ${amt} 줄었어요.`;
    case "deposit":
      return amount >= 0
        ? `임차보증금 반환으로 ${amt} 늘었어요.`
        : `임차보증금 증가로 ${amt} 줄었어요.`;
    case "debt":
      // debtEffect는 대출 잔액 증감만 반영(임차보증금 제외) → "부채"보다 "대출"이 정확한 용어.
      // 매수(신규 유입)와 대칭을 이루도록 "새로 추가한 대출" 구조로 통일.
      return amount >= 0 ? `대출 상환으로 ${amt} 늘었어요.` : `새로 추가한 대출로 ${amt} 줄었어요.`;
  }
}

const makeCause = (key: AttributionCauseKey, amount: number, estimated?: boolean): AttributionCause => ({
  key,
  label: causeShortLabel(key, amount),
  amount,
  sentence: causeSentence(key, amount),
  ...(estimated ? { estimated: true } : {}),
});

// 원인 표시 순서(연관 원인끼리 인접하도록) — 시세·환율(시장 요인) → 주식 매수·매도(거래) →
// 주식 외 자산 추가(저축·코인·부동산) → 소득 → 대출. topCauses[0](가장 큰 원인, 지난 접속
// 브리핑의 한 줄 요약용)은 이 순서와 무관하게 기존 절대값 기준 선정을 그대로 유지한다.
const CAUSE_ORDER: Record<AttributionCauseKey, number> = {
  "price:stock": 0,
  "price:crypto": 1,
  "price:realEstate": 2,
  price: 3,
  fx: 4,
  "buy:stock": 5,
  "sell:stock": 6,
  "buy:crypto": 7,
  "sell:crypto": 8,
  "buy:realEstate": 9,
  "sell:realEstate": 10,
  income: 11,
  cash: 12,
  debt: 13,
  deposit: 14,
  // 실물(#58): 기존 순서 값을 밀지 않도록 뒤에 둔다(상대 순서가 정렬 결과에만 쓰여 기존 키끼리의 순서는 불변)
  "price:physical": 2.5,
  "buy:physical": 10.5,
  "sell:physical": 10.6,
};

// 표시용 원인 전체(topCauses+restCauses)를 카테고리 순서로 정렬 — 매수·매도처럼 연관된 원인이
// 절대값 크기와 무관하게 항상 나란히 보이도록. 합계·포함 여부(=pickTopCauses의 선정 로직)는 그대로,
// 오직 나열 순서만 바꾼다.
export function getOrderedCauses(attr: PeriodAttribution): AttributionCause[] {
  return [...attr.topCauses, ...attr.restCauses].sort((a, b) => CAUSE_ORDER[a.key] - CAUSE_ORDER[b.key]);
}

// 원인 리스트 표시용 — 표시 금액 합계 = deltaNet(반올림 오차 제외)을 보장하는 **단일 출처**.
// 홈 헤더(축약 라벨+만원)·성적표 원인분해(서술형 문장+원 단위)가 모두 이 함수를 쓴다
// — 뷰가 잔차를 각자 다시 계산하면 임계값이 갈려 두 화면 합계가 어긋난다(과거 P1 회귀 지점).
export interface AttributionDisplayItem {
  // unrecorded: 내부 이동 상쇄 뒤 남는 몫(#103, 결산 '기록 안 된 변화'와 같은 문자열)
  // dividend: 표시 단계에서 income 항목에서 떼어 낸 배당 입금(5.190, splitDividendItem) — 엔진 효과 키가 아니다
  key: AttributionCauseKey | "unrecorded" | "dividend";
  label: string;    // 축약 라벨(부호 방향 반영)
  sentence: string; // 서술형 문장
  amount: number;   // 색상 판정용 원값
  text: string;     // 부호+만원 표기
  estimated?: boolean; // 이 항목 금액에 예측치가 섞여 있는지 — 뷰의 항목별 "일부 예측" 배지
  // 근거 기록 날짜(S-4.33) — attachCauseDates가 부여. 기록이 없는 원인(시세·환율·신규 현금 등)은 없음
  dateLabel?: string;  // "10/21" 또는 "10/20~10/23"
  firstDate?: string;  // 정렬용 최초 기록일(YYYY-MM-DD)
}

// ── 홈 헤더 내부 이동 상쇄(#103 A) ───────────────────────────────────────────
// 앱 안에서 옮긴 돈(매수·매도·상환·보증금·현금 잔차)이 두 원인으로 갈려 보이는 것을 합쳐 지운다.
// 1단계 기록 짝: 결산과 같은 함수(matchRecordedTransferDetail)가 준 짝 금액만큼 income ↔ buy/sell/debt를 줄인다.
// 2단계 잔차 짝: 남은 매매·debt·deposit·cash 다리를 한 풀로 보고 양/음 중 작은 쪽만큼 서로 지운다(같은 부호끼리는 안 지움).
// transfer 인자가 없거나 지울 것이 없으면 호출 결과는 기존과 같다.
export interface AttributionTransfer {
  out: { stock: number; crypto: number; physical: number; loan: number }; // 반영 출금 ↔ 매수·실물 등록·상환 짝(KRW, 양수)
  in: { stock: number; crypto: number };                                   // 연결 입금 ↔ 매도 id 짝(비연결은 0)
  viaLoan?: { buy: number; sell: number };                                  // 연결 대출 짝(홈은 풀 상쇄로 이미 0이라 소비하지 않음 — 결산 대출 몫에서만 제외)
  viaLoanDeposit?: number;                                                  // 부족분 입금 ↔ 대출 추가 id 짝(#577 E2) — 홈은 income ↔ debt 상쇄
}
type Eff = { key: AttributionCauseKey; amount: number; estimated?: boolean };
const POOL_KEYS = new Set<AttributionCauseKey>([
  "buy:stock", "sell:stock", "buy:crypto", "sell:crypto", "buy:realEstate", "sell:realEstate", "buy:physical", "sell:physical",
  "debt", "deposit", "cash",
]);

// 원 단위 금액의 부동소수 잡음 한계(실제 금액은 1원 이상) — relink.ts EPS(1e-9)보다 크게 잡는다(1e8 규모 합산 오차 ~1e-8 포함)
const OFFSET_EPS = 1e-6;

export function offsetAttributionEffects(attr: PeriodAttribution, transfer: AttributionTransfer): { effects: Eff[]; offset: number } {
  const eff: Eff[] = attr.effects.map((e) => ({ ...e }));
  const get = (k: AttributionCauseKey) => eff.find((e) => e.key === k);
  let offset = 0;
  // 1단계: 기록 짝 — 한 다리가 모자라면 그만큼만(항등식 보호)
  const income = get("income");
  const pairOut = (legKey: AttributionCauseKey, matched: number) => {
    const leg = get(legKey);
    if (!income || !leg || matched <= 0) return;
    const o = Math.min(matched, Math.max(0, -income.amount), Math.max(0, leg.amount));
    if (o <= 0) return;
    income.amount += o; leg.amount -= o; offset += o;
  };
  pairOut("buy:stock", transfer.out.stock);
  pairOut("buy:crypto", transfer.out.crypto);
  pairOut("buy:physical", transfer.out.physical);
  pairOut("debt", transfer.out.loan);
  const pairIn = (legKey: AttributionCauseKey, matched: number) => {
    const leg = get(legKey);
    if (!income || !leg || matched <= 0) return;
    const o = Math.min(matched, Math.max(0, income.amount), Math.max(0, -leg.amount));
    if (o <= 0) return;
    income.amount -= o; leg.amount += o; offset += o;
  };
  pairIn("sell:stock", transfer.in.stock);
  pairIn("sell:crypto", transfer.in.crypto);
  pairIn("debt", transfer.viaLoanDeposit ?? 0); // 대출 추가로 늘린 대출(−)과 같은 쌍의 입금(+)
  // 2단계: 잔차 짝
  // 부동소수 합산 잡음(1e-10 등)이 반대 부호 다리로 잡혀 짝 없는 매수가 상쇄 경로로 들어가던 결함(4.79) — 0 비교를 EPS로
  const pool = eff.filter((e) => POOL_KEYS.has(e.key) && Math.abs(e.amount) > OFFSET_EPS);
  const pos = pool.filter((e) => e.amount > 0);
  const neg = pool.filter((e) => e.amount < 0);
  if (pos.length > 0 && neg.length > 0) {
    const P = pos.reduce((s, e) => s + e.amount, 0);
    const N = -neg.reduce((s, e) => s + e.amount, 0);
    const m = Math.min(P, N);
    const rem = P - N;
    const rest = eff.filter((e) => !POOL_KEYS.has(e.key));
    const origin = rem > 0 ? pos : neg;
    const merged: Eff[] = rem === 0 ? [] : [{
      key: origin.every((e) => e.key === "cash") ? "cash" : ("unrecorded" as AttributionCauseKey),
      amount: rem,
      ...(origin.some((e) => e.estimated) ? { estimated: true } : {}),
    }];
    offset += m;
    return { effects: [...rest, ...merged], offset };
  }
  return { effects: eff, offset };
}

const ORDER_UNRECORDED = 99;
const displayOrder = (k: AttributionCauseKey | "unrecorded" | "dividend") =>
  (k === "unrecorded" ? ORDER_UNRECORDED : k === "dividend" ? CAUSE_ORDER.income - 0.5 : CAUSE_ORDER[k]); // 배당 입금은 현금 입금 바로 앞
function getAttributionItemsBase(attr: PeriodAttribution): AttributionDisplayItem[] {
  const causes = [...getOrderedCauses(attr)];
  // 임계값 미만이라 펼치지 못한 원인들의 합(잔차)은 **부호가 같은 원인 중 절대값 최대**에 얹는다 —
  // "그 외" 범주를 만들지 않으면서 표시 합계 = deltaNet을 유지하기 위함.
  // 부호를 가리지 않고 아무 원인에나 얹으면 buy:stock처럼 방향이 라벨에 고정된 항목에 반대
  // 부호 잔차가 붙어 "주식 매수로 −3만원 늘었어요" 같은 모순 문장이 나온다.
  const shownRest = attr.restCauses.reduce((s, c) => s + c.amount, 0);
  const residual = attr.restEffect - shownRest;
  if (Math.abs(residual) >= CAUSE_DISPLAY_MIN && causes.length > 0) {
    const sameSign = causes
      .map((c, i) => ({ c, i }))
      .filter(({ c }) => (residual >= 0 ? c.amount >= 0 : c.amount <= 0));
    if (sameSign.length > 0) {
      let best = sameSign[0];
      for (const cand of sameSign) if (Math.abs(cand.c.amount) > Math.abs(best.c.amount)) best = cand;
      causes[best.i] = makeCause(causes[best.i].key, causes[best.i].amount + residual, causes[best.i].estimated);
    } else {
      // 부호가 맞는 원인이 하나도 없다 = 설명되지 않는 방향 전환이므로 정직하게 cash로 보낸다
      const cashIdx = causes.findIndex((c) => c.key === "cash");
      if (cashIdx >= 0) causes[cashIdx] = makeCause("cash", causes[cashIdx].amount + residual, causes[cashIdx].estimated);
      else causes.push(makeCause("cash", residual));
    }
  }
  return causes.map((c) => ({
    key: c.key, label: c.label, sentence: c.sentence, amount: c.amount, text: fmtManwon(c.amount),
    ...(c.estimated ? { estimated: true } : {}),
  }));
}

/** 상쇄한 금액 합(원). 캡션 판정용 — 홈이 1만 이상일 때만 안내 1줄을 띄운다 */
export function getAttributionOffset(attr: PeriodAttribution, transfer?: AttributionTransfer): number {
  return transfer ? offsetAttributionEffects(attr, transfer).offset : 0;
}

export function getAttributionItems(attr: PeriodAttribution, transfer?: AttributionTransfer): AttributionDisplayItem[] {
  if (!transfer) return getAttributionItemsBase(attr);
  const { effects, offset } = offsetAttributionEffects(attr, transfer);
  if (offset <= 0) return getAttributionItemsBase(attr);
  let shown = effects.filter((e) => Math.abs(e.amount) >= CAUSE_DISPLAY_MIN).map((e) => ({ ...e, key: e.key as AttributionCauseKey | "unrecorded" }));
  const residual = attr.deltaNet - shown.reduce((s, e) => s + e.amount, 0);
  if (Math.abs(residual) >= CAUSE_DISPLAY_MIN) {
    const same = shown.filter((e) => (residual >= 0 ? e.amount >= 0 : e.amount <= 0));
    if (same.length > 0) {
      const best = same.reduce((a, b) => (Math.abs(b.amount) > Math.abs(a.amount) ? b : a));
      best.amount += residual;
    } else {
      const cash = shown.find((e) => e.key === "cash");
      if (cash) cash.amount += residual;
      else shown.push({ key: "cash", amount: residual });
    }
  }
  shown = shown.sort((a, b) => displayOrder(a.key) - displayOrder(b.key));
  return shown.map((e) => {
    if (e.key === "unrecorded") {
      return { key: e.key, label: "기록 안 된 변화", sentence: `기록 안 된 변화로 ${fmtManwon(e.amount)} ${e.amount >= 0 ? "늘었어요" : "줄었어요"}.`, amount: e.amount, text: fmtManwon(e.amount), ...(e.estimated ? { estimated: true } : {}) };
    }
    const c = makeCause(e.key, e.amount, e.estimated);
    return { key: c.key, label: c.label, sentence: c.sentence, amount: c.amount, text: fmtManwon(c.amount), ...(c.estimated ? { estimated: true } : {}) };
  });
}

// 자산 타입별 그룹 — 성적표 화면이 같은 자산군 원인(시세·매수·매도, 대출 상환·추가 대출)을
// 박스 하나에 묶어 보여줄 때 쓴다. fx·deposit·통합 price처럼 자산 타입이 없는 원인은 그룹을 만들지 않는다.
export type AttributionGroupKey = "stock" | "crypto" | "realEstate" | "physical" | "cash" | "loan";

const ATTRIBUTION_GROUP: Partial<Record<AttributionCauseKey, AttributionGroupKey>> = {
  "price:stock": "stock", "buy:stock": "stock", "sell:stock": "stock",
  "price:crypto": "crypto", "buy:crypto": "crypto", "sell:crypto": "crypto",
  "price:realEstate": "realEstate", "buy:realEstate": "realEstate", "sell:realEstate": "realEstate",
  "price:physical": "physical", "buy:physical": "physical", "sell:physical": "physical",
  income: "cash", cash: "cash",
  debt: "loan",
};

const ATTRIBUTION_GROUP_LABEL: Record<AttributionGroupKey, string> = {
  stock: "주식", crypto: "코인", realEstate: "부동산", physical: "실물", cash: "현금", loan: "대출",
};

export interface AttributionItemGroup {
  key: AttributionGroupKey | null; // null = 그룹 없는 단독 항목(fx·deposit·통합 price)
  label: string | null;
  items: AttributionDisplayItem[];
}

// getAttributionItems 결과(이미 CAUSE_ORDER로 정렬됨)를 자산 타입별로 묶은 뒤, 그룹 내 금액
// 합계(양음 상쇄 반영)의 절대값이 큰 순서로 재정렬한다 — 변동이 큰 자산 타입이 위로 오게.
// 그룹핑 자체(어떤 항목이 어떤 그룹에 속하는지)만 첫 등장 순서로 만들고, 이후 정렬만 별도로 한다
// — 그래야 그룹 소속 판정과 표시 순서가 서로 얽히지 않는다.
export function groupAttributionItems(items: AttributionDisplayItem[]): AttributionItemGroup[] {
  const groups: AttributionItemGroup[] = [];
  const byGroup = new Map<AttributionGroupKey, AttributionItemGroup>();
  for (const item of items) {
    const g = ATTRIBUTION_GROUP[item.key as AttributionCauseKey]; // unrecorded는 그룹 없음(단독 항목)
    if (!g) { groups.push({ key: null, label: null, items: [item] }); continue; }
    let bucket = byGroup.get(g);
    if (!bucket) {
      bucket = { key: g, label: ATTRIBUTION_GROUP_LABEL[g], items: [] };
      byGroup.set(g, bucket);
      groups.push(bucket);
    }
    bucket.items.push(item);
  }
  const groupAmount = (g: AttributionItemGroup) => Math.abs(g.items.reduce((s, i) => s + i.amount, 0));
  return groups.sort((a, b) => groupAmount(b) - groupAmount(a));
}

// 원인 전체를 한 줄로 결합 — 좁은 공간(홈 헤더 스크린샷·폴백용). 항목 집합은 getAttributionItems와 동일.
export function formatAttributionSentence(attr: PeriodAttribution, transfer?: AttributionTransfer): string | null {
  if (attr.topCauses.length === 0) return null;
  const items = getAttributionItems(attr, transfer);
  if (items.length === 0) return null;
  return items.map((i) => `${i.label} ${i.text}`).join(" · ");
}

// 비교 시작일 표기: YYYY-MM-DD → M/D, YYYY-MM → M월 (홈 헤더·성적표 공용)
export function formatAttributionDate(d: string): string {
  const parts = d.split("-");
  if (parts.length >= 3) return `${parseInt(parts[1])}/${parseInt(parts[2])}`;
  return `${parseInt(parts[1])}월`;
}

// ── 기록 타임라인 (S-4.33) ─────────────────────────────────────────────
// 원인분해 구간 안의 **반영된** 입출금·매매·대출 기록을 건별로 나열 — 합계 원인만으로는 "언제 무엇이"
// 일어났는지 알 수 없어 흐름이 이상하게 느껴지는 문제를 보완한다. 금액 계산은 하지 않는 순수 파생.
// 경계·환산은 reflected*Flow와 같은 규칙(inFlowWindow·krwMul·tradeKrwRate)을 쓴다.
export interface AttributionRecord {
  id: string;
  date: string;       // YYYY-MM-DD
  createdAt: string;  // 같은 날짜 내 입력 순 정렬용
  causeKey: AttributionCauseKey | "dividend"; // dividend = 배당으로 적은 입금(5.190, 호출처가 id 집합을 넘길 때만)
  label: string;      // 원인 라벨과 같은 표기("현금 출금"·"주식 매수" 등)
  title: string;      // 계좌·종목·대출명
  amount: number;     // KRW, 순자산 원인 방향 부호(입금·매수·상환 +, 출금·매도·추가 대출 −)
}

export function getAttributionRecords(
  attr: PeriodAttribution,
  assetData: AssetData,
  rates: { USD: number; JPY: number },
  // 배당으로 적은 현금 거래 id(5.190) — 호출처가 읽어 넘긴다(엔진은 분류 저장소를 읽지 않는다). 없으면 종전과 같다
  dividendIds?: ReadonlySet<string>,
): AttributionRecord[] {
  const from = attr.windowFrom ?? attr.fromDate;
  const to = attr.windowTo ?? attr.toDate;
  const records: AttributionRecord[] = [];
  const push = (r: Omit<AttributionRecord, "label">) =>
    records.push({ ...r, label: r.causeKey === "dividend" ? DIVIDEND_CAUSE_LABEL : causeShortLabel(r.causeKey, r.amount) });

  // 현금·대출: [from, to] (전체 기간 첫 구간 규칙), 주식·코인: (from, to]
  for (const t of assetData.cashTransactions || []) {
    if (!t.reflected || !inCashLoanWindow(t, from, to, true, !!attr.startDayGated)) continue;
    const amount = (t.type === "deposit" ? t.amount : -t.amount) * krwMul(t.currency, rates);
    const title = (assetData.cash ?? []).find((c) => c.id === t.cashId)?.name ?? "삭제된 계좌";
    const causeKey = t.type === "deposit" && dividendIds?.has(t.id) ? "dividend" as const : "income" as const;
    push({ id: t.id, date: t.date, createdAt: t.createdAt, causeKey, title, amount });
  }
  for (const t of assetData.transactions || []) {
    if (!t.reflected || !inFlowWindow(t.date, from, to, false)) continue;
    const krw = t.quantity * t.price * tradeKrwRate(t, rates);
    push({
      id: t.id, date: t.date, createdAt: t.createdAt,
      causeKey: t.type === "buy" ? "buy:stock" : "sell:stock",
      title: `${t.stockName} ${t.quantity.toLocaleString()}주`,
      amount: t.type === "buy" ? krw : -krw,
    });
  }
  for (const t of assetData.cryptoTransactions || []) {
    if (!t.reflected || !inFlowWindow(t.date, from, to, false)) continue;
    const krw = t.quantity * t.price;
    push({
      id: t.id, date: t.date, createdAt: t.createdAt,
      causeKey: t.type === "buy" ? "buy:crypto" : "sell:crypto",
      title: `${t.name} ${t.quantity.toLocaleString(undefined, { maximumFractionDigits: 8 })}개`,
      amount: t.type === "buy" ? krw : -krw,
    });
  }
  for (const t of assetData.loanTransactions || []) {
    if (!t.reflected || !inCashLoanWindow(t, from, to, true, !!attr.startDayGated)) continue;
    const title = (assetData.loans ?? []).find((l) => l.id === t.loanId)?.name ?? "삭제된 대출";
    push({
      id: t.id, date: t.date, createdAt: t.createdAt, causeKey: "debt", title,
      amount: t.type === "repay" ? t.amount : -t.amount,
    });
  }
  return records.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
}

// 원인 항목에 근거 기록 날짜 부착 — 같은 key 기록의 최초~최신일. 기록 없는 원인은 그대로 둔다.
export function attachCauseDates(
  items: AttributionDisplayItem[],
  records: AttributionRecord[],
): AttributionDisplayItem[] {
  const range = new Map<AttributionRecord["causeKey"], { min: string; max: string }>();
  for (const r of records) {
    const cur = range.get(r.causeKey);
    if (!cur) range.set(r.causeKey, { min: r.date, max: r.date });
    else range.set(r.causeKey, { min: r.date < cur.min ? r.date : cur.min, max: r.date > cur.max ? r.date : cur.max });
  }
  return items.map((item) => {
    const d = range.get(item.key as AttributionRecord["causeKey"]); // unrecorded는 기록 날짜 없음
    if (!d) return item;
    const dateLabel = d.min === d.max
      ? formatAttributionDate(d.min)
      : `${formatAttributionDate(d.min)}~${formatAttributionDate(d.max)}`;
    return { ...item, dateLabel, firstDate: d.min };
  });
}

// 날짜 기반 표시 순서 — 구간 전체에 걸친 시장 요인(시세·환율) → 날짜 있는 항목(최초일 오름차순)
// → 날짜 없는 나머지. 같은 순위 안에서는 기존 CAUSE_ORDER를 유지한다.
const MARKET_CAUSES = new Set<AttributionCauseKey>(["price", "price:stock", "price:crypto", "price:realEstate", "price:physical", "fx"]);
export function sortCausesByDate(items: AttributionDisplayItem[]): AttributionDisplayItem[] {
  const tier = (i: AttributionDisplayItem) => (MARKET_CAUSES.has(i.key as AttributionCauseKey) ? 0 : i.firstDate ? 1 : 2);
  return [...items].sort((a, b) =>
    tier(a) - tier(b)
    || (a.firstDate && b.firstDate ? a.firstDate.localeCompare(b.firstDate) : 0)
    || displayOrder(a.key) - displayOrder(b.key));
}

// 효과 목록에서 절대값 상위 1~2개를 topCauses로 선정 (2위가 1위의 25% 미만이면 1개만).
// top에 못 든 원인도 임계값(1만원) 이상이면 restCauses로 이름을 살려 함께 돌려준다.
function pickTopCauses(rawEffects: { key: AttributionCauseKey; amount: number; estimated?: boolean }[]): {
  effects: { key: AttributionCauseKey; amount: number; estimated?: boolean }[];
  topCauses: AttributionCause[];
  restEffect: number;
  restCauses: AttributionCause[];
} {
  // 같은 key가 두 번 들어와도 두 줄로 갈라지지 않게 먼저 합산(방어적). 합쳐지는 항목 중
  // 하나라도 estimated면 합계 전체를 "일부 예측"으로 표시한다(실측+예측 혼합이므로 정직한 상한).
  const byKey = new Map<AttributionCauseKey, { amount: number; estimated: boolean }>();
  for (const e of rawEffects) {
    const prev = byKey.get(e.key);
    byKey.set(e.key, {
      amount: (prev?.amount ?? 0) + e.amount,
      estimated: !!prev?.estimated || !!e.estimated,
    });
  }
  const effects = [...byKey].map(([key, v]) => ({ key, amount: v.amount, estimated: v.estimated }));
  const sorted = [...effects].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  const top: typeof sorted = [];
  if (sorted.length > 0 && Math.abs(sorted[0].amount) > 0) {
    top.push(sorted[0]);
    if (sorted.length > 1 && Math.abs(sorted[1].amount) >= Math.abs(sorted[0].amount) * 0.25) {
      top.push(sorted[1]);
    }
  }
  const topKeys = new Set(top.map((t) => t.key));
  const rest = effects.filter((e) => !topKeys.has(e.key));
  const restEffect = rest.reduce((s, e) => s + e.amount, 0);
  const toCause = (t: { key: AttributionCauseKey; amount: number; estimated?: boolean }) =>
    makeCause(t.key, t.amount, t.estimated);
  return {
    effects,
    topCauses: top.map(toCause),
    restEffect,
    restCauses: rest
      .filter((e) => Math.abs(e.amount) >= CAUSE_DISPLAY_MIN)
      .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))
      .map(toCause),
  };
}

// 과거 구간 예측용: 현재 자산 정보의 매수일·대출일로 기간 내 신규 투입(저축)·신규 부채를 추정.
// 한계(예측치인 이유): 매수일은 항목당 1개(추가 매수 미분리), 이미 매도·상환한 과거 자산은 미포착.
// 단, 기간 내 반영 거래가 있는 주식은 reflectedTradeFlow(buy/sell)가 권위 소스이므로 건너뛴다
//  — 매수 반영 시 purchaseDate는 갱신되지 않아(원매수일 유지) 추가 매수가 이 추정에서 통째로 누락되던 문제 해소.
function estimatePeriodInflows(
  data: AssetData,
  fromDate: string,
  toDate: string,
  rates: { USD: number; JPY: number },
  isFirstSegment: boolean = true,
): { stock: number; crypto: number; realEstate: number; physical: number; cash: number; debt: number } {
  const inPeriod = (d?: string) => !!d && d > fromDate && d <= toDate;
  // 기간 내 반영 거래를 가진 종목 id — 이 종목의 투입은 buy/sell로 계산되므로 매수일 추정에서 제외
  const tradedStockIds = new Set(
    (data.transactions || [])
      .filter((t) => t.reflected && t.date > fromDate && t.date <= toDate)
      .map((t) => t.stockId),
  );
  // 기간 내 반영된 대출 거래를 가진 대출 id — 이 대출의 증감은 reflectedLoanFlow가 권위 소스이므로
  // startDate 기반 신규대출 추정에서 제외(이중계산 방지, S-4.24. tradedStockIds와 동일 패턴)
  const loanTxLoanIds = new Set(
    (data.loanTransactions || [])
      .filter((t) => t.reflected && t.date > fromDate && t.date <= toDate)
      .map((t) => t.loanId),
  );
  // 기간 내 반영된 코인 거래를 가진 코인 id — reflectedCryptoFlow가 권위 소스이므로 매수일 추정에서
  // 제외(이중계산 방지, tradedStockIds와 동일 패턴, S-4.25)
  const tradedCryptoIds = new Set(
    (data.cryptoTransactions || [])
      .filter((t) => t.reflected && t.date > fromDate && t.date <= toDate)
      .map((t) => t.cryptoId),
  );
  let stock = 0;
  for (const s of data.stocks) {
    if (tradedStockIds.has(s.id)) continue;
    // 맞추기로 새로 만든 항목은 매수일 기본값(1월 1일) 대신 만든 날을 투입일로 본다(#139)
    if (!inPeriod(resyncInflowDate(s))) continue;
    // 매입 시점 환율 우선(purchaseExchangeRate), 없으면 현재 환율로 환산 (JPY는 100엔당)
    const pr = s.purchaseExchangeRate && s.purchaseExchangeRate > 0 ? s.purchaseExchangeRate : undefined;
    const mul = s.currency === "USD" ? (pr ?? rates.USD)
      : s.currency === "JPY" ? ((pr ?? rates.JPY) / 100)
        : 1;
    stock += s.averagePrice * s.quantity * mul;
  }
  let crypto = 0;
  for (const c of data.crypto) {
    if (tradedCryptoIds.has(c.id)) continue;
    if (inPeriod(resyncInflowDate(c))) crypto += c.averagePrice * c.quantity;
  }
  let realEstate = 0;
  for (const r of data.realEstate) {
    if (inPeriod(r.purchaseDate)) realEstate += r.purchasePrice;
  }
  let physical = 0;
  for (const p of data.physicalAssets ?? []) {
    if (inPeriod(p.purchaseDate)) physical += p.purchasePrice;
  }
  // #251 현금·대출 등록일 추정 — id의 13자리 ms(4.94 assetIdRegisteredDate 재사용, 못 읽으면 null → 현행 폴백).
  // 구간 안 등록 현금 = 등록 당시 잔액(현재 잔액 − 이후 반영 입출금, 입출금은 income이 따로 잡아 이중 계상 0).
  // 외화는 현재 환율 환산(예측). 기존 계좌 잔액 직접 수정은 등록일이 구간 밖이라 여기서 못 잡는다(한계, 시세 잔차 유지).
  let cash = 0;
  for (const c of data.cash) {
    if (!inPeriod(assetIdRegisteredDate(c.id, toDate) ?? undefined)) continue;
    const later = (data.cashTransactions || [])
      // 첫 구간은 reflectedCashInflow가 시작일 당일 입출금도 income에 넣으므로 같은 경계로 뺀다(qa D-1, 이중 계상 0)
      .filter((t) => t.reflected && t.cashId === c.id && (isFirstSegment ? t.date >= fromDate : t.date > fromDate))
      .reduce((s, t) => s + (t.type === "deposit" ? t.amount : -t.amount) * krwMul(t.currency, rates), 0);
    cash += c.balance * krwMul(c.currency, rates) - later;
  }
  let debt = 0;
  for (const l of data.loans) {
    if (loanTxLoanIds.has(l.id)) continue;
    // 기간 내 신규 대출 = 부채 증가(−). startDate가 과거여도 구간 안에 등록한 대출이면 신규로 본다(#251)
    if (inPeriod(l.startDate) || inPeriod(assetIdRegisteredDate(l.id, toDate) ?? undefined)) debt -= l.balance;
  }
  return { stock, crypto, realEstate, physical, cash, debt };
}

// 기간[from, to] 내 반영된 대출 상환/추가대출 순액(Σ상환−Σ추가대출)을 집계.
// 대출은 통화 필드가 없어(항상 KRW) rates 불필요 — reflectedCashInflow·reflectedTradeFlow와 동형.
// 예측(estimated) 경로 전용: 정밀(bothEnriched) 경로의 debtEffect는 스냅샷 breakdown 델타로 이미 정확하다.
// 경계 규칙은 inFlowWindow 주석 참조 — 첫 구간만 시작일 당일 포함(소급 기록·마지막 방문일과 같은
// 날짜로 남긴 거래가 통째로 걸러져 debt가 무관한 cash 잔차로 둔갑하던 2026-08 P1 보존).
function reflectedLoanFlow(assetData: AssetData, fromDate: string, toDate: string, includeFrom: boolean): number {
  const txns = assetData.loanTransactions || [];
  let net = 0;
  for (const t of txns) {
    if (!t.reflected || !inFlowWindow(t.date, fromDate, toDate, includeFrom)) continue;
    net += t.type === "repay" ? t.amount : -t.amount;
  }
  return net;
}

// 기간[from, to] 내 반영된 코인 매수/매도 체결액을 매수/매도로 나눠 합산.
// 코인은 항상 KRW 취급(currency·exchangeRate 없음)이라 rates 불필요 — reflectedTradeFlow(주식)와
// 동형이나 통화 변환이 없다는 점만 다르다(reflectedLoanFlow와 동일한 이유로 rates 불필요).
// 시작일(fromDate) 당일 거래는 **항상 제외**한다 — 이유는 inFlowWindow ① 참조(자산군 축).
function reflectedCryptoFlow(assetData: AssetData, fromDate: string, toDate: string): { buy: number; sell: number } {
  const txns = assetData.cryptoTransactions || [];
  let buy = 0;
  let sell = 0;
  for (const t of txns) {
    if (!t.reflected || !inFlowWindow(t.date, fromDate, toDate, false)) continue;
    const amount = t.quantity * t.price;
    if (t.type === "buy") buy += amount;
    else sell -= amount;
  }
  return { buy, sell };
}

// 통합 시계열 포인트: daily는 date 그대로, monthly는 실제 말일로 정렬(표시는 YYYY-MM).
// _isLive: buildLiveAttributionCurr가 만든 실시간 끝점 표시(스냅샷=refPrice 기준과 달리 currentPrice=실시간 quote 기준).
type AttributionPoint = (DailyAssetSnapshot | MonthlyAssetSnapshot) & {
  _date: string; _display: string; _isLive?: boolean; _isMonthly?: boolean;
};

function buildAttributionPoints(
  daily: DailyAssetSnapshot[],
  monthly: MonthlyAssetSnapshot[],
): { dailyPoints: AttributionPoint[]; monthlyPoints: AttributionPoint[] } {
  const monthEnd = (month: string): string => {
    const [y, m] = month.split("-").map(Number);
    const last = new Date(y, m, 0).getDate(); // 해당 월 마지막 날
    return `${month}-${String(last).padStart(2, "0")}`;
  };
  return {
    dailyPoints: daily.map((s) => ({ ...s, _date: s.date, _display: s.date })),
    // _date는 범위 경계(fromDate)로도 쓰이므로 실제 캡처일(s.date)을 우선한다 — 월말로 강제하면
    // 실제 캡처일~월말 사이에 일어난 거래가 reflectedXFlow 범위 필터에서 누락된다. 레거시(필드
    // 없음)만 월말로 폴백. _display는 차트·문구용 "YYYY-MM" 표기이므로 그대로 둔다.
    monthlyPoints: monthly.map((s) => ({ ...s, _date: s.date ?? monthEnd(s.month), _display: s.month, _isMonthly: true })),
  };
}

// 날짜 오름차순, 같은 날짜(월말=daily)면 daily가 뒤 — 시작점은 이 배열을 reverse해서 고르므로
// daily가 우선 선택된다. monthly는 v2 필드(breakdown·cost)가 없거나 갱신이 늦어 예측 모드로
// 떨어질 수 있고, 표기도 "지난 접속(7월) 이후"가 아니라 "전일 대비"가 맞다.
const byDateThenDaily = (a: AttributionPoint, b: AttributionPoint): number =>
  a._date.localeCompare(b._date) || (a._isMonthly ? 0 : 1) - (b._isMonthly ? 0 : 1);

// 현재 시점: fx·fxBase 보유한 최신 daily (환율 분해 최소 요건).
// 월별을 임의의 미래 날짜로 두면 오늘자 daily보다 뒤로 정렬돼 현재 시점(curr)을 오염시키므로,
// curr은 반드시 최신 daily에서만 고른다 (daily는 접속 시마다 저장되어 항상 오늘자 존재).
function pickAttributionCurr(dailyPoints: AttributionPoint[]): AttributionPoint | null {
  const curr = [...dailyPoints]
    .sort((a, b) => a._date.localeCompare(b._date))
    .reverse()
    .find((s) => s.fx && s.fxBase);
  return curr?.fx && curr.fxBase ? curr : null;
}

// 정밀 분해에 필요한 필드를 모두 가졌는지 — computePeriodAttribution의 하이브리드 구간 탐색과
// resolveAttribution의 bothEnriched 판정이 반드시 같은 술어를 써야 두 곳의 실측/예측 경계가 일치한다.
function isFullyEnriched(p: AttributionPoint): boolean {
  return !!(p.breakdown && p.fx && p.fxBase && p.cost);
}

// prev/curr 두 스냅샷으로 Δ순자산을 여러 효과로 분해 (computePeriodAttribution·computeAttributionSince 공용)
function resolveAttribution(
  prev: AttributionPoint,
  curr: AttributionPoint,
  exchangeHistory: Record<string, { USD: number; JPY: number }>,
  assetData: AssetData,
  rates: { USD: number; JPY: number },
  // 전체 기간의 **첫 구간**인가 — 현금·대출 flow의 시작일 당일 포함 여부를 결정한다.
  // 하이브리드(older+newer)의 두 번째 구간은 반드시 false여야 mid 당일 거래가 중복 계상되지 않는다
  // (inFlowWindow ② 참조). 단일 구간 호출은 기본값 true.
  isFirstSegment: boolean = true,
  // Hero 경로 전용(#252) — 시작점이 정밀일 때만 시작일 당일 현금·대출 기록을 createdAt로 걸러낸다
  startDayGate: boolean = false,
): PeriodAttribution {
  const deltaNet = curr.netAsset - prev.netAsset;
  const fromDate = prev._display;
  const toDate = curr._display;

  const bothEnriched = isFullyEnriched(prev) && isFullyEnriched(curr);
  // 월 행은 평일엔 편집 때 갱신되지 않아 보정 대상 아님. 단 일요일자 월 행(실제 캡처일 date가 일요일, #557)은 일요일 편집값을 담으므로
  // 일별 행과 같이 '그날 행이 닫힌 뒤 입력된 기록'만 포함한다 — 월요일 Hero 시작점이 그 월 행일 때 일요일 입력이 원인에 한 번 더 나오는 것 방지.
  // date 없는 레거시 월 행(_date가 월말 폴백)은 종전대로 보정 안 함(평일 동작 diff 0)
  const sundayMonthlyStart = !!prev._isMonthly && (prev as MonthlyAssetSnapshot).date !== undefined && isSundayDateStr(prev._date);
  const startGate = startDayGate && bothEnriched && (!prev._isMonthly || sundayMonthlyStart);

  // 기간 내 현금 순유입(입금−출금, KRW 환산) — 월급·목돈 등을 saving에서 분리
  const incomeEffect = reflectedCashInflow(assetData, prev._date, curr._date, rates, isFirstSegment, startGate);

  if (bothEnriched) {
    // 정밀 분해. saving은 총원가 증감이라 현금 유입(income)을 포함 → income을 떼어내 투자자산 매수만 남긴다.
    const savingFull = curr.cost!.total - prev.cost!.total;                   // Δ총원가(현금 포함)
    // 외화 원가(주식·현금)는 cost.total이 현재 환율로 환산돼 환율만 움직여도 savingFull에 잡힌다 —
    // 신규 투입이 아니므로 제외한다. (fxEffect가 평가액 기준으로 환차익을 이미 잡으므로 saving에 남기면 이중 귀속)
    const costFx = costFxRevaluation(assetData, prev.fx!, curr.fx!, prev._date, curr._date, rates, isFirstSegment, startGate);
    const savingFullReal = savingFull - (costFx.stock + costFx.cash);
    // 구간 안 외화 매수·입출금의 (끝 환율 − 체결 환율) 몫(4.65 #122) — 환율 원인으로 옮기고 manual 잔차에서 같은 금액을 뺀다
    // (키 간 이동, 합계 불변). 시세·시작 보유분 환율 계산(fxEffectBase)은 건드리지 않는다.
    const flowFx = costFx.flowFxStock + costFx.flowFxCash;
    const savingInvest = savingFullReal - incomeEffect;                       // 투자자산 신규 매수
    // 거래내역으로 설명되는 매수·매도를 떼어내고 나머지만 saving으로 남긴다.
    // (buy + sell + saving = savingInvest 항등식이라 표시 합계는 그대로 deltaNet)
    const { buy: buyEffect, sell: sellEffect } = reflectedTradeFlow(assetData, prev._date, curr._date, rates);
    // 반영 매도의 실현손익(R) — 매도 대금 쪽(sellEffect)은 그대로 두고 실현손익만 시세로 보낸다(4.64 D1).
    // 합계는 키 간 이동이라 불변: priceEffect·priceStock(+R) ↔ stockManual(−R). 계산 불가 매도는 R=0(현행).
    const realized = realizedSellGains(assetData, prev._date, curr._date, prev.fx!, rates);
    const savingEffect = savingInvest - buyEffect - sellEffect - realized.stock - realized.crypto - flowFx;
    const debtEffect = -(curr.breakdown!.loans - prev.breakdown!.loans);     // 부채 증감 (상환=+)
    const fxByCurrency = (["USD", "JPY"] as const).map((c) => ({
      currency: c,
      effect: !prev.fx![c] || prev.fx![c] <= 0 ? 0 : prev.fxBase![c] * (curr.fx![c] / prev.fx![c] - 1),
    }));
    const fxEffectBase = fxByCurrency.reduce((sum, e) => sum + e.effect, 0);
    const fxEffect = fxEffectBase + flowFx;
    // 잔차 = 시세. income은 savingFull에 이미 포함돼 차감됐고,
    // costFx는 fxEffect가 담당하므로 여기선 제외.
    const priceEffect = deltaNet - savingFullReal - debtEffect - fxEffectBase + realized.stock + realized.crypto;

    // ── 자산군별 분해 ─────────────────────────────────────────────
    // 스냅샷의 breakdown(자산군별 평가액)·cost(자산군별 원가)로 시세·매수를 자산군까지 쪼갠다.
    // priceEffect·savingEffect **총액은 건드리지 않고** 그 안을 나누므로 표시 합계 = deltaNet은 불변이다.
    const dCostStockRaw = curr.cost!.stock - prev.cost!.stock;
    const dCostStock = dCostStockRaw - costFx.stock;   // 환율 재평가를 뺀 순수 투입
    const dCostCrypto = curr.cost!.crypto - prev.cost!.crypto;
    const dCostRealEstate = curr.cost!.realEstate - prev.cost!.realEstate;
    // 실물(#58): 필드 없는 과거 스냅샷은 0 — 기능 이전엔 실제로 0이고, 구버전 기기가 쓴 값은 mergeMonthlySnapshots가 보호한다
    const dCostPhysical = (curr.cost!.physical ?? 0) - (prev.cost!.physical ?? 0);

    // 환율효과 중 주식 몫 = 전체 − 현금 몫. 현금은 원가=잔액이라 costFxRevaluation이 정확히 계산하므로,
    // 나머지를 주식 몫으로 두면 안분 근사 오차가 0이 된다(= 설명되지 않는 잔차가 남지 않는다).
    const fxStock = fxEffectBase - costFx.cash;

    // 주식 평가손익의 환차익 = (평가액 기준 환차익) − (원가 기준 환차익) → 시세에서 제외
    const priceStock = (curr.breakdown!.stocks - prev.breakdown!.stocks - dCostStockRaw) - (fxStock - costFx.stock) + realized.stock;
    const priceCrypto = (curr.breakdown!.crypto - prev.breakdown!.crypto) - dCostCrypto + realized.crypto;
    const priceRealEstate = (curr.breakdown!.realEstate - prev.breakdown!.realEstate) - dCostRealEstate;
    const pricePhysical = ((curr.breakdown!.physical ?? 0) - (prev.breakdown!.physical ?? 0)) - dCostPhysical;

    // 거래내역 없이 수량·평단을 직접 수정한 분(스크린샷 일괄 등록 등)은 방향별로 매수/매도에 합산
    // — 같은 라벨이 두 줄로 갈라지지 않게 한다.
    const stockManual = dCostStock - buyEffect - sellEffect - realized.stock - costFx.flowFxStock;
    const buyStock = buyEffect + Math.max(stockManual, 0);
    const sellStock = sellEffect + Math.min(stockManual, 0);

    // 코인도 주식과 동형 — 반영된 매수/매도 거래(reflectedCryptoFlow)를 권위 소스로 쓰고,
    // 거래내역 없이 수량·평단만 직접 수정한 나머지(cryptoManual)는 방향별로 합산한다(S-4.25).
    const { buy: buyCryptoEffect, sell: sellCryptoEffect } = reflectedCryptoFlow(assetData, prev._date, curr._date);
    const cryptoManual = dCostCrypto - buyCryptoEffect - sellCryptoEffect - realized.crypto;
    const buyCrypto = buyCryptoEffect + Math.max(cryptoManual, 0);
    const sellCrypto = sellCryptoEffect + Math.min(cryptoManual, 0);

    // 자산군별 시세로 설명되지 않는 잔차 — fxStock 정의상 이론값은 0이고, 스냅샷의 netAsset과
    // breakdown 합이 어긋날 때(반올림·구버전 기록·breakdown에 없는 필드의 변동)만 비영이 된다.
    // 성격이 현금성 변동이므로 아래 dCostCash에 합산한다 — 이 항이 있어야 표시 합계 = deltaNet이 무조건 성립한다.
    const priceResidual = priceEffect - priceStock - priceCrypto - priceRealEstate - pricePhysical;

    // 임차보증금 증감 — netAsset = totalValue − loans − tenantDeposit이라 breakdown에 이 필드가
    // 없으면 그 변동이 통째로 priceResidual(→ 현금 잔차)로 새어나간다. 필드가 있는 스냅샷끼리만
    // 분리 가능(구버전은 여전히 잔차로 남음). debt와 대칭: 증가=−(부채성이므로), 반환=+.
    const depositEffect = (prev.breakdown!.tenantDeposit != null && curr.breakdown!.tenantDeposit != null)
      ? -(curr.breakdown!.tenantDeposit - prev.breakdown!.tenantDeposit)
      : 0;

    // 투자자산 3종+임차보증금으로 설명되지 않는 원가 증감 = 현금성 잔액 변동. 입출금 기록 없이
    // 잔액을 직접 수정한 경우가 여기 남는다 — "income"과 합치지 않고 별도 "cash"로 방출해
    // incomeEffect(실제 기록)가 대수적으로 소거되지 않게 한다(기록 없이도 표시가 바뀌던 회귀 수정).
    const dCostCash = savingInvest - dCostStock - dCostCrypto - dCostRealEstate - dCostPhysical + priceResidual - depositEffect - costFx.flowFxCash;

    // 미반영(과거 소급) 입출금 순액 U — 잔액은 직접 수정·스크린샷 갱신으로 이미 그 변화를 포함하므로
    // 그 증가분이 dCostCash 잔차(기록 안 된 변화)로 남는다. 같은 부호의 잔차 한도 안에서 income으로 옮긴다
    // (cash −x, income +x → 합계 불변). 반영 기록 계산은 그대로.
    const unreflectedNet = unreflectedCashNet(assetData, prev._date, curr._date, rates, isFirstSegment, startGate);
    const unreflectedShift = Math.sign(unreflectedNet) === Math.sign(dCostCash) && dCostCash !== 0
      ? Math.sign(dCostCash) * Math.min(Math.abs(unreflectedNet), Math.abs(dCostCash))
      : 0;

    const { effects, topCauses, restEffect, restCauses } = pickTopCauses([
      { key: "price:stock", amount: priceStock },
      { key: "price:crypto", amount: priceCrypto },
      { key: "price:realEstate", amount: priceRealEstate },
      ...(pricePhysical !== 0 ? [{ key: "price:physical" as const, amount: pricePhysical }] : []), // 실물 0건은 원인 목록이 main과 같도록
      { key: "fx", amount: fxEffect },
      { key: "buy:stock", amount: buyStock },
      { key: "sell:stock", amount: sellStock },
      { key: "buy:crypto", amount: buyCrypto },
      { key: "sell:crypto", amount: sellCrypto },
      { key: dCostRealEstate >= 0 ? "buy:realEstate" : "sell:realEstate", amount: dCostRealEstate },
      ...(dCostPhysical !== 0 ? [{ key: (dCostPhysical > 0 ? "buy:physical" : "sell:physical") as AttributionCauseKey, amount: dCostPhysical }] : []),
      { key: "income", amount: incomeEffect + unreflectedShift },
      { key: "cash", amount: dCostCash - unreflectedShift },
      { key: "deposit", amount: depositEffect },
      { key: "debt", amount: debtEffect },
    ]);
    return { fromDate, toDate, windowFrom: prev._date, windowTo: curr._date, deltaNet, priceEffect, fxEffect, savingEffect, buyEffect, sellEffect, incomeEffect, debtEffect, estimated: false, effects, topCauses, restEffect, restCauses, ...(startGate ? { startDayGated: true } : {}) };
  }

  // 예측 분해: 시작 스냅샷이 레거시(netAsset만) — Δ순자산은 실측 그대로 쓰고,
  //  - 저축·부채: 현재 자산 정보의 매수일·대출일로 기간 내 신규 투입 추정
  //  - 환율: 환율 이력 + 현재 외화노출(fxBase)로 추정 (이력 없으면 0)
  //  - 시세: 나머지 잔차
  const histDates = Object.keys(exchangeHistory).sort();
  const prevFxDate = [...histDates].reverse().find((d) => d <= prev._date);
  const prevFx = prevFxDate ? exchangeHistory[prevFxDate] : null;
  const fxEffect = prevFx
    ? (["USD", "JPY"] as const).reduce((sum, c) => {
      if (!prevFx[c] || prevFx[c] <= 0) return sum;
      return sum + curr.fxBase![c] * (curr.fx![c] / prevFx[c] - 1);
    }, 0)
    : 0;
  const inflows = estimatePeriodInflows(assetData, prev._date, curr._date, rates, isFirstSegment);
  // 구간 안 등록 현금(#251)도 새로 넣은 돈 — saving에 더해 항등식(price+…+saving=Δ순자산)을 유지한다
  const savingEffect = inflows.stock + inflows.crypto + inflows.realEstate + inflows.physical + inflows.cash;
  // breakdown(자산군별 평가액)은 fx/fxBase/cost 없이도 양쪽에 있을 수 있다 — breakdown.loans는
  // breakdown 존재 시 항상 채워지는 필수 필드이므로, 있으면 정밀 분기와 동일하게 잔액 차이로
  // 대출 증감을 직접 계산한다(대출 상환을 기록 없이 잔액만 수정한 경우도 정확히 잡힘).
  // 없으면(완전 레거시) 매수일 기반 신규대출 추정(inflows.debt) + 반영된 대출 거래로 폴백.
  const debtFromBreakdown = prev.breakdown && curr.breakdown
    ? -(curr.breakdown.loans - prev.breakdown.loans)
    : null;
  const debtEffect = debtFromBreakdown ?? (inflows.debt + reflectedLoanFlow(assetData, prev._date, curr._date, isFirstSegment));
  // 예측 모드의 saving은 매수일 기반이라 현금 유입을 포함하지 않음 → income을 별도 항으로 두고 잔차(price)에서 뺀다.
  // 거래내역이 있는 주식은 estimatePeriodInflows가 건너뛰므로(권위=거래내역) buy/sell을 여기서 분리해 노출한다.
  // (매수 반영 시 purchaseDate가 안 바뀌어 추가 매수가 saving에서 통째로 누락되던 문제 해소)
  const { buy: buyEffect, sell: sellEffect } = reflectedTradeFlow(assetData, prev._date, curr._date, rates);
  // 코인도 동일 — estimatePeriodInflows가 tradedCryptoIds를 건너뛰므로(권위=거래내역) 여기서 분리 노출(S-4.25)
  const { buy: buyCryptoEffect, sell: sellCryptoEffect } = reflectedCryptoFlow(assetData, prev._date, curr._date);
  const priceEffect = deltaNet - fxEffect - savingEffect - buyEffect - sellEffect - buyCryptoEffect - sellCryptoEffect - debtEffect - incomeEffect;
  // 시작 스냅샷에 자산군별 평가액(breakdown)이 없어 **시세만** 통합 "price"로 남고, 매수·매도는 자산군별로 나뉜다.
  const buyStock = buyEffect + Math.max(inflows.stock, 0);
  const sellStock = sellEffect + Math.min(inflows.stock, 0);
  const buyCrypto = buyCryptoEffect + Math.max(inflows.crypto, 0);
  const sellCrypto = sellCryptoEffect + Math.min(inflows.crypto, 0);
  // 예측 분해 구간에서 실제로 추정치인 것만 표시 — income(reflectedCashInflow)은 이 분기에서도
  // 기록된 거래내역을 그대로 쓰므로 예측이 아니다. debt·buy:stock/sell:stock은 실측(반영 거래)과
  // 추정(매수일·대출일 기반 inflows)이 섞여 있어 일부만 예측이라도 estimated:true로 표시한다.
  const { effects, topCauses, restEffect, restCauses } = pickTopCauses([
    { key: "price", amount: priceEffect, estimated: true },
    { key: "fx", amount: fxEffect, estimated: true },
    { key: "buy:stock", amount: buyStock, estimated: true },
    { key: "sell:stock", amount: sellStock, estimated: true },
    { key: "buy:crypto", amount: buyCrypto, estimated: true },
    { key: "sell:crypto", amount: sellCrypto, estimated: true },
    { key: inflows.realEstate >= 0 ? "buy:realEstate" : "sell:realEstate", amount: inflows.realEstate, estimated: true },
    ...(inflows.physical !== 0 ? [{ key: (inflows.physical > 0 ? "buy:physical" : "sell:physical") as AttributionCauseKey, amount: inflows.physical, estimated: true }] : []),
    { key: "income", amount: incomeEffect },
    ...(inflows.cash !== 0 ? [{ key: "cash" as const, amount: inflows.cash, estimated: true }] : []), // 0이면 원인 목록 현행 그대로(#251)
    { key: "debt", amount: debtEffect, estimated: debtFromBreakdown === null },
  ]);
  return {
    fromDate, toDate, windowFrom: prev._date, windowTo: curr._date, deltaNet,
    priceEffect, fxEffect, savingEffect, buyEffect, sellEffect, incomeEffect, debtEffect,
    estimated: true, estimatedUntil: toDate, effects, topCauses, restEffect, restCauses,
  };
}

// KRW 환산 배수 — 원인분해 전 구간 공용 (JPY는 100엔당)
const krwMul = (cur: string | undefined, rates: { USD: number; JPY: number }): number =>
  cur === "USD" ? rates.USD : cur === "JPY" ? rates.JPY / 100 : 1;

// 주식 체결 KRW 환산 배수 — 체결 환율 우선(JPY는 100엔당), 없으면 현재 환율.
// reflectedTradeFlow·getAttributionRecords 공용(두 곳의 환산이 갈리면 기록 합계와 원인 금액이 어긋난다)
export const tradeKrwRate = (
  t: { currency: string; exchangeRate?: number },
  rates: { USD: number; JPY: number },
): number =>
  t.exchangeRate && t.exchangeRate > 0
    ? (t.currency === "JPY" ? t.exchangeRate / 100 : t.currency === "KRW" ? 1 : t.exchangeRate)
    : krwMul(t.currency, rates);

// 거래 flow 윈도우 판정 — reflected*Flow 4종의 단일 출처(경계 규칙이 함수마다 갈리지 않게).
// includeFrom=true면 [from, to], false면 (from, to].
//
// **경계는 두 축으로 결정된다 — 둘을 섞지 말 것:**
//  ① 자산군 — 주식·코인은 항상 false. buy/sell이 dCostStock(스냅샷 원가 차이)에서 **차감**되는
//     값이라, 시작 스냅샷이 그날 거래를 이미 반영했으면(반영 후 저장이 일반적) 같은 금액이 두 번
//     계상돼 stockManual이 반대 부호로 튄다 → 입력한 적 없는 "주식 매도"가 매수와 쌍으로 표시
//     (2026-08-06 실사례 117,515원). 현금·대출의 income/debt는 **독립 항**이라 누락되면 무관한
//     cash 잔차로 새므로(2026-08 P1) 아래 ②에 따른다.
//  ② 구간 위치(현금·대출만) — 전체 기간의 **첫 구간**만 true. computePeriodAttribution의 하이브리드는
//     [prevOld,mid] + (mid,curr]로 쪼개는데, 양쪽 다 시작일을 포함하면 mid 당일 거래가 두 구간에
//     모두 잡혀 income이 2배가 되고 반대급부로 없는 "현금 잔액 감소"가 뜬다(2026-08-06 QA에서 발견).
//     두 구간의 합집합이 정확히 [prevOld, curr]가 되고 교집합이 비어야 한다.
const inFlowWindow = (date: string, fromDate: string, toDate: string, includeFrom: boolean): boolean =>
  (includeFrom ? date >= fromDate : date > fromDate) && date <= toDate;

// 기록 입력 시각(createdAt)의 KST 날짜 — 없거나 해석 불가면 null(옛 기록)
const createdKstDate = (createdAt: string | undefined): string | null => {
  if (!createdAt) return null;
  const ms = new Date(createdAt).getTime();
  return Number.isFinite(ms) ? kstTodayString(ms) : null;
};

// 현금·대출 기록 윈도우 판정 — inFlowWindow에 시작일 당일 보정(#252)을 더한다.
// startGate=true(Hero 경로 + 시작점이 정밀 스냅샷)이면 시작일 당일 기록은 **그날 행이 닫힌 뒤 입력된 것**
// (createdAt KST 날짜 > 시작일)만 포함한다: 편집 시 오늘 행을 재계산하므로 그날 기록은 행에 이미 반영돼 있다
// (포함하면 '입금+정리' 유령 짝). createdAt 없는 옛 기록은 종전대로 포함. 거래 날짜(사용자 입력)는 판정에 쓰지 않는다.
const inCashLoanWindow = (
  t: { date: string; createdAt?: string },
  fromDate: string,
  toDate: string,
  includeFrom: boolean,
  startGate: boolean,
): boolean => {
  if (!inFlowWindow(t.date, fromDate, toDate, includeFrom)) return false;
  if (startGate && includeFrom && t.date === fromDate) {
    const c = createdKstDate(t.createdAt);
    if (c !== null && c <= fromDate) return false;
  }
  return true;
};

// 외화 원가(주식 매입원가·현금 잔액)가 환율 변동으로만 재평가된 KRW 증감 — 신규 투입이 아님.
// computeAssetCost와 동일 원가 기준(주식=수량×평균단가, 현금=잔액), delisted 제외.
// 주식 몫은 자산군별 시세 분해에서 따로 쓰이므로 나눠 반환한다.
// 4.65(#122): 재평가 대상은 **구간 시작 보유분**이다 — 현재 포지션·잔액에서 구간 안 반영 거래를 역산(주식은
// deriveBaseSnapshot 재사용, 현금은 입출금 역가감)한다. 구간 안에서 산 외화 주식·들어온 외화 현금까지
// 시작부터 보유한 것처럼 재평가하면 환율 몫이 시세·잔차로 새 '대출 일부 예측'·'주식 매도'로 보였다.
// flowFx = 구간 안 외화 거래·입출금의 (끝 환율 − 체결 환율) 몫 → 호출부가 환율 원인으로 옮긴다(manual 잔차에서 같은 금액 차감).
// 구간 안 외화 거래가 없으면 시작 보유분 = 현재 포지션이라 반환값이 이전과 동일하다(diff 0).
function costFxRevaluation(
  data: AssetData,
  prevFx: { USD: number; JPY: number },
  currFx: { USD: number; JPY: number },
  fromDate: string,
  toDate: string,
  rates: { USD: number; JPY: number },
  includeFromCash: boolean,
  startGate: boolean = false,
): { stock: number; cash: number; flowFxStock: number; flowFxCash: number } {
  const d = (cur: string | undefined) => krwMul(cur, currFx) - krwMul(cur, prevFx); // KRW은 0
  let stock = 0;
  let flowFxStock = 0;
  const stockTxs = (data.transactions || []).filter((t) => t.reflected && inFlowWindow(t.date, fromDate, toDate, false));
  for (const s of data.stocks) {
    if (s.inactiveStatus === "delisted") continue;
    const mine = s.currency === "KRW" ? [] : stockTxs.filter((t) => t.stockId === s.id);
    let qty = s.quantity;
    let avg = s.averagePrice;
    if (mine.length > 0) {
      const base = deriveBaseSnapshot<PositionLike>(
        { quantity: s.quantity, avgPrice: s.averagePrice, avgExchangeRate: s.purchaseExchangeRate ?? 0, source: "computed", effectiveDate: toDate, lockedByManual: false },
        mine,
      );
      // 시작 보유분 중 구간 안에 팔지 않은 몫만 재평가한다 — 판 몫은 환율 효과(fxEffect)가 시작 평가액 기준으로 이미 담고,
      // 매도 대금은 체결액·실현손익(R)으로 분류돼 이전 동작(현재 수량 기준)과 같다. 역산 불가면 현행 동작.
      if (base.quantity >= 0 && base.avgPrice >= 0 && Number.isFinite(base.avgPrice)) {
        const sold = mine.reduce((sum, t) => sum + (t.type === "sell" ? t.quantity : 0), 0);
        qty = Math.max(0, base.quantity - sold);
        avg = base.avgPrice;
      }
    }
    stock += qty * avg * d(s.currency);
    // 구간 안 매수: 체결 환율 → 끝 환율 사이 환차익. (매도는 체결액이 시세 R로 이미 분류돼 별도 몫 없음)
    for (const t of mine) if (t.type === "buy") flowFxStock += t.quantity * t.price * (krwMul(s.currency, currFx) - tradeKrwRate(t, rates));
  }
  let cash = 0;
  let flowFxCash = 0;
  const cashTxs = (data.cashTransactions || []).filter((t) => t.reflected && inCashLoanWindow(t, fromDate, toDate, includeFromCash, startGate));
  for (const c of data.cash ?? []) {
    let bal = c.balance;
    if (c.currency !== "KRW") {
      for (const t of cashTxs) {
        if (t.cashId !== c.id || t.currency !== c.currency) continue;
        const signed = t.type === "deposit" ? t.amount : -t.amount;
        bal -= signed;
        flowFxCash += signed * (krwMul(c.currency, currFx) - krwMul(t.currency, rates));
      }
    }
    cash += bal * d(c.currency);
  }
  return { stock, cash, flowFxStock, flowFxCash };
}

// 기간 내 **미반영**(과거 소급) 현금 입출금 순액(KRW) — reflectedCashInflow와 같은 경계·환산 규칙.
// 잔액이 이미 그 변화를 포함한 경우 정밀 분해의 cash 잔차를 income으로 옮기는 한도 계산에만 쓴다(#293).
function unreflectedCashNet(
  assetData: AssetData,
  fromDate: string,
  toDate: string,
  rates: { USD: number; JPY: number },
  includeFrom: boolean,
  startGate: boolean,
): number {
  let net = 0;
  for (const t of assetData.cashTransactions || []) {
    if (t.reflected || !inCashLoanWindow(t, fromDate, toDate, includeFrom, startGate)) continue;
    net += (t.type === "deposit" ? t.amount : -t.amount) * krwMul(t.currency, rates);
  }
  return net;
}

// 기간[from, to] 내 **반영된** 현금 거래 순유입(입금−출금)을 KRW로 환산해 합산.
// 앱이 잔액을 가감했으므로 cost.total 변화(savingFull)에 이미 포함 → saving에서 차감해 소득으로 귀속한다.
// 미반영(과거 소급 기록)은 잔액을 건드리지 않아 순자산을 움직이지 않았으므로 변동 원인이 아니다 → 제외.
// (그 입금이 실제로 잔액에 반영돼 있었다면 그 증감은 dCostCash로 이미 소득 항목에 잡힌다)
// 경계 규칙은 inFlowWindow 주석 참조 — 첫 구간만 시작일 당일 포함(2026-08 P1: 소급 기록·마지막
// 방문일과 같은 날짜의 거래가 통째로 걸러져 income이 0이 되고 그 금액이 무관한 cash 잔차
// "현금 잔액 증가/감소"로 새어나가던 회귀 보존).
function reflectedCashInflow(
  assetData: AssetData,
  fromDate: string,
  toDate: string,
  rates: { USD: number; JPY: number },
  includeFrom: boolean,
  startGate: boolean = false,
): number {
  const txns = assetData.cashTransactions || [];
  let reflected = 0;
  for (const t of txns) {
    if (!t.reflected || !inCashLoanWindow(t, fromDate, toDate, includeFrom, startGate)) continue;
    reflected += (t.type === "deposit" ? t.amount : -t.amount) * krwMul(t.currency, rates);
  }
  return reflected;
}

// ── 배당 입금 분리(5.190 S1) — 엔진 효과·합계는 그대로, 표시 단계에서 income 안의 배당 몫 D만 떼어 낸다 ──
// 배당 표시는 분리 저장 키에 있고 엔진은 그 저장소를 읽지 않는다. 호출처가 배당으로 적은 현금 거래 id 집합을 넘긴다.

/**
 * 구간 원인 income 안의 배당 입금 몫 D(KRW, ≥ 0).
 *  - 반영 입금: reflectedCashInflow와 같은 창(inCashLoanWindow, 같은 includeFrom·startGate)·같은 환산(krwMul)으로 합한다
 *  - 기록만(미반영) 입금: 엔진이 unreflectedShift로 income에 옮긴 양수 몫(= income 효과 − 반영 순유입) 중
 *    min(기록만 배당 입금 합, 옮긴 몫)만 더한다. 옮겨지지 않은 몫은 종전대로 기록 안 된 변화
 *  - 출금·모르는 id·거래가 사라진 id는 0. id 집합이 비면 0(종전과 같은 결과)
 * includeFrom은 그 구간을 만든 호출(computeAttributionBetween·computeAttributionSince)에 넘긴 값과 같아야 한다.
 */
export function dividendInflowOf(
  attr: PeriodAttribution,
  assetData: AssetData,
  dividendIds: ReadonlySet<string> | undefined,
  rates: { USD: number; JPY: number },
  includeFrom: boolean,
): number {
  if (!dividendIds || dividendIds.size === 0) return 0;
  const from = attr.windowFrom ?? attr.fromDate;
  const to = attr.windowTo ?? attr.toDate;
  const gate = !!attr.startDayGated;
  let reflected = 0;
  let recordOnly = 0;
  for (const t of assetData.cashTransactions || []) {
    if (t.type !== "deposit" || !dividendIds.has(t.id) || !inCashLoanWindow(t, from, to, includeFrom, gate)) continue;
    const krw = t.amount * krwMul(t.currency, rates);
    if (t.reflected) reflected += krw;
    else recordOnly += krw;
  }
  const incomeTotal = attr.effects.filter((e) => e.key === "income").reduce((s, e) => s + e.amount, 0);
  const shifted = incomeTotal - attr.incomeEffect; // 정밀 분기의 unreflectedShift(예측 분기는 0)
  const fromRecordOnly = recordOnly > 0 && shifted > 0 ? Math.min(recordOnly, shifted) : 0;
  return Math.max(0, reflected) + fromRecordOnly;
}

/**
 * 홈·주·일 원인 항목(getAttributionItems 결과)에서 배당 입금을 현금 입금 항목 바로 앞 줄로 뗀다. 합계 불변(키 간 이동).
 *  - D < 1만(CAUSE_DISPLAY_MIN)이거나 income 항목이 없으면 그대로 돌려준다(태그 없는 사용자 = 입력 배열 그대로)
 *  - 남은 현금 입금이 1만 미만이면 따로 두지 않고 배당 입금 줄에 합친다(0만원 줄 방지 — 잔차를 큰 원인에 얹는 기존 규칙과 같다)
 */
export function splitDividendItem(items: AttributionDisplayItem[], dividend: number): AttributionDisplayItem[] {
  const idx = items.findIndex((i) => i.key === "income");
  if (idx < 0 || !(dividend >= CAUSE_DISPLAY_MIN)) return items;
  const income = items[idx];
  const rest = income.amount - dividend;
  const divAmount = Math.abs(rest) < CAUSE_DISPLAY_MIN ? income.amount : dividend;
  const divItem: AttributionDisplayItem = {
    key: "dividend", label: DIVIDEND_CAUSE_LABEL, amount: divAmount, text: fmtManwon(divAmount),
    sentence: `${DIVIDEND_CAUSE_LABEL}으로 ${fmtManwon(divAmount)} ${divAmount >= 0 ? "늘었어요" : "줄었어요"}.`,
  };
  const next = [...items];
  if (divAmount === income.amount) next.splice(idx, 1, divItem);
  else {
    const c = makeCause("income", rest, income.estimated);
    next.splice(idx, 1, divItem, { key: c.key, label: c.label, sentence: c.sentence, amount: c.amount, text: fmtManwon(c.amount), ...(c.estimated ? { estimated: true } : {}) });
  }
  return next;
}

// 기간[from, to] 내 반영된 주식 거래 체결액을 KRW로 환산해 매수/매도로 나눠 합산.
// 체결 시 환율(exchangeRate)이 있으면 그걸, 없으면 현재 환율로 환산한다.
// 한계 ①: transactionSchema는 주식 전용(stockId·ticker) — 부동산 매수는 saving 잔여로 남는다
// (코인은 cryptoTransactionSchema·reflectedCryptoFlow로 동일하게 분리됨, S-4.25).
// 한계 ②(4.64·4.65 이후 상태): 매도의 원가 감소분은 당시 평균단가를 알 수 없어 체결액으로 잡으므로 실현손익만큼의 차이가
//         남는데, **정밀(bothEnriched) 분기**에서는 realizedSellGains가 이 차이를 계산해 시세로 옮긴다(4.64 D1 — 합계 불변).
//         **예측 분기**(레거시 시작점)는 여전히 이 차이를 saving 잔여가 흡수한다(diff 0 유지, 알려진 한계).
//         외화 매도 대금이 같은 외화 현금 계좌에 연결 입금된 경우(4.63)는 realizedSellGains가 대금을 입금 기록과 같은 환산(끝 환율)으로 잡아
//         체결≠끝 환율의 (끝−체결)×대금 몫이 양방향 모두 시세·순유입·대출 일부 예측으로 새지 않는다(매도 줄 = 입금 줄, 환율은 fxEffect가 담당).
//         남는 2차 오차: 연결 없이 따로 기록한 외화 입금(짝 없음)은 현행 유지 — 입금을 체결 환율로 볼 근거가 없어 끝 환율 그대로 둔다.
//         외화 매수·입출금의 (끝 환율 − 체결 환율) 몫은 costFxRevaluation(4.65 #122)이 환율 원인으로 옮긴다.
// 시작일(fromDate) 당일 거래는 **항상 제외**한다 — 이유는 inFlowWindow ① 참조(자산군 축).
// 제외해도 누락되지 않는다 — 스냅샷 저장 **후** 시작일자로 소급 반영한 거래는 원가가 올라가
// stockManual이 같은 부호로 잡아 "주식 매수"로 표시된다(체결액 대신 원가 근사).
function reflectedTradeFlow(
  assetData: AssetData,
  fromDate: string,
  toDate: string,
  rates: { USD: number; JPY: number },
): { buy: number; sell: number } {
  const txns = assetData.transactions || [];
  let buy = 0;
  let sell = 0;
  for (const t of txns) {
    if (!t.reflected || !inFlowWindow(t.date, fromDate, toDate, false)) continue;
    const amount = t.quantity * t.price * tradeKrwRate(t, rates);
    if (t.type === "buy") buy += amount;
    else sell -= amount;
  }
  return { buy, sell };
}

// 반영 매도의 실현손익 R(KRW) — 정밀 분기 전용(4.64 D1).
// R = 체결액(tradeKrwRate, reflectedTradeFlow와 동일 환산) − 매도 수량 × 매도 직전 평단 × 월초 환율(prev.fx).
// 월초 환율을 쓰는 이유: 시작 스냅샷 원가가 prev.fx로 환산돼 dCostStock(매도분) = −수량×평단×prev.fx 이기 때문
// (매도 외화 몫의 환율 차는 R에 함께 들어가 시세로 간다 — 2차 오차).
// 매도 직전 평단 = 현재 포지션에서 그 매도 이후(포함) 반영 거래를 역순 제거(deriveBaseSnapshot 재사용).
// 직전 수량 < 매도 수량이거나 평단 ≤ 0(전량 매도로 평단이 지워진 경우 등)이면 그 매도는 R=0(현행 동작).
function realizedSellGains(
  data: AssetData,
  fromDate: string,
  toDate: string,
  prevFx: { USD: number; JPY: number },
  rates: { USD: number; JPY: number },
): { stock: number; crypto: number } {
  type Tx = TxLike & { id: string; _pid: string };
  const gainsOf = (
    txs: Tx[],
    positionOf: (pid: string) => { quantity: number; avgPrice: number; avgExchangeRate: number; mul: number } | null,
    proceedsOf: (t: Tx) => number,
  ): number => {
    const byAsset = new Map<string, Tx[]>();
    for (const t of txs) {
      if (!t.reflected) continue;
      byAsset.set(t._pid, [...(byAsset.get(t._pid) ?? []), t]);
    }
    let total = 0;
    for (const [pid, list] of byAsset) {
      const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
      const pos = positionOf(pid);
      if (!pos) continue;
      sorted.forEach((t, i) => {
        if (t.type !== "sell" || !inFlowWindow(t.date, fromDate, toDate, false)) return;
        const base: PositionLike = {
          quantity: pos.quantity, avgPrice: pos.avgPrice, avgExchangeRate: pos.avgExchangeRate,
          source: "computed", effectiveDate: t.date, lockedByManual: false,
        };
        const before = deriveBaseSnapshot(base, sorted.slice(i));
        if (!(before.avgPrice > 0) || before.quantity < t.quantity - 1e-9) return;
        total += proceedsOf(t) - t.quantity * before.avgPrice * pos.mul;
      });
    }
    return total;
  };

  const stockTxs: Tx[] = (data.transactions || []).map((t) => ({ ...t, _pid: t.stockId }));
  const stock = gainsOf(
    stockTxs,
    (id) => {
      const s = data.stocks.find((x) => x.id === id);
      if (!s || s.inactiveStatus === "delisted") return null;
      return { quantity: s.quantity, avgPrice: s.averagePrice, avgExchangeRate: s.purchaseExchangeRate ?? 0, mul: krwMul(s.currency, prevFx) };
    },
    (t) => {
      const raw = data.transactions!.find((x) => x.id === t.id)!;
      // 같은 외화 현금 계좌에 연결 입금된 매도(4.65 #122): 대금은 외화로 보유되므로 입금 기록(income)과 같은 환산(rates)으로 잡는다.
      // 체결 환율 ≠ 끝 환율의 (끝−체결)×대금 몫이 시세·순유입 한 쌍이나 대출 일부 예측으로 새지 않고, 매도 줄(manual 합산)과 입금 줄이 같은 금액으로 짝을 이룬다.
      const dep = raw.currency !== "KRW" ? (data.cashTransactions || []).find((c) => c.id === cashLinkId(raw.id)) : undefined;
      if (dep && dep.reflected && dep.type === "deposit" && dep.currency === raw.currency) return dep.amount * krwMul(dep.currency, rates);
      return raw.quantity * raw.price * tradeKrwRate(raw, rates);
    },
  );
  const cryptoTxs: Tx[] = (data.cryptoTransactions || []).map((t) => ({ ...t, _pid: t.cryptoId }));
  const crypto = gainsOf(
    cryptoTxs,
    (id) => {
      const c = data.crypto.find((x) => x.id === id);
      return c ? { quantity: c.quantity, avgPrice: c.averagePrice, avgExchangeRate: 0, mul: 1 } : null;
    },
    (t) => t.quantity * t.price,
  );
  return { stock, crypto };
}

// 작년 이전 yearlyNetAssets(연도별 종가 순자산, netAsset만)를 12/31 앵커 포인트로 승격 —
// daily(30일 롤링)·monthly(올해분만)가 못 미치는 먼 과거 구간에서도 "기록 없음" 대신
// 예측이라도 시작점을 잡을 수 있게 후보 풀을 넓힌다. 값의 정확한 저장 시점은 알 수 없어(그 해
// 마지막 접속일) 12/31은 근사 표기일 뿐이지만, 이 포인트는 enrich가 없어 항상 예측 경로로만 쓰인다.
function yearlyAnchorPoints(assetData: AssetData): AttributionPoint[] {
  return (assetData.yearlyNetAssets || []).map((y) => {
    const d = `${y.year}-12-31`;
    return { date: d, netAsset: y.netAsset, financialAsset: y.netAsset, _date: d, _display: d } as AttributionPoint;
  });
}

// older(예측 구간)의 통합 "price" 효과를 mid 시점의 **주식·코인** 구성비(breakdown)로 안분해
// price:stock/price:crypto로 재배분한다 — 그래야 newer(실측 구간)의 같은 key와 pickTopCauses에서
// 합쳐져 "시세 하락"·"주식 시세 하락"이 별도 줄로 뜨는 문제가 없어진다.
// 부동산은 안분 대상에서 제외한다 — 부동산 currentValue는 주식·코인과 달리 시장가 자동 갱신이
// 없고 사용자가 실거래가 조회 후 수동으로만 바꾸는 계단식 값이라(real-estate-input.tsx),
// "정체불명 시세 변동"을 부동산 비중만큼 떼어주면 사용자가 값을 건드리지도 않았는데
// "부동산 시세 하락"이 뜨는 근거 없는 추정이 된다. 부동산의 실제 시세 변동은 정밀 분해
// (bothEnriched) 경로에서 breakdown.realEstate 차이로 직접 재는 것만 신뢰한다.
// 구성비를 알 수 없으면(mid breakdown 없음·주식+코인 구성 0) 안분하지 않고 통합 "price" 그대로
// 남긴다(이 경우 causeShortLabel의 "보유자산 시세" 라벨이 자산군 통합임을 대신 알려준다).
function reallocatePriceEffects(
  effects: { key: AttributionCauseKey; amount: number; estimated?: boolean }[],
  mid: AttributionPoint,
): { key: AttributionCauseKey; amount: number; estimated?: boolean }[] {
  const priceIdx = effects.findIndex((e) => e.key === "price");
  if (priceIdx < 0) return effects;
  const bd = mid.breakdown;
  const total = bd ? bd.stocks + bd.crypto : 0;
  if (!bd || total <= 0) return effects;
  const priceAmount = effects[priceIdx].amount;
  const splits = ([
    ["price:stock", bd.stocks],
    ["price:crypto", bd.crypto],
  ] as const)
    .filter(([, v]) => v > 0)
    .map(([key, v]) => ({ key, amount: priceAmount * (v / total), estimated: true }));
  return [...effects.slice(0, priceIdx), ...effects.slice(priceIdx + 1), ...splits];
}

// 두 인접 구간((prevOld, mid] 예측 + (mid, curr] 실측)의 raw 효과를 key별로 합산해 하나로 재구성.
// 각 필드가 텔레스코핑(가산적)이라 성립 — deltaNet·집계 필드 모두 단순 합, effects도 key별 합산 뒤
// pickTopCauses를 1회만 다시 돌려 표시용 top/rest를 재선정한다(합계 = deltaNet 항등식은 자동 유지).
function mergeAttributions(older: PeriodAttribution, newer: PeriodAttribution, mid: AttributionPoint): PeriodAttribution {
  const reallocatedOlder = reallocatePriceEffects(older.effects, mid);
  const { effects, topCauses, restEffect, restCauses } = pickTopCauses([...reallocatedOlder, ...newer.effects]);
  return {
    fromDate: older.fromDate,
    toDate: newer.toDate,
    windowFrom: older.windowFrom,
    windowTo: newer.windowTo,
    deltaNet: older.deltaNet + newer.deltaNet,
    priceEffect: older.priceEffect + newer.priceEffect,
    fxEffect: older.fxEffect + newer.fxEffect,
    savingEffect: older.savingEffect + newer.savingEffect,
    buyEffect: older.buyEffect + newer.buyEffect,
    sellEffect: older.sellEffect + newer.sellEffect,
    incomeEffect: older.incomeEffect + newer.incomeEffect,
    debtEffect: older.debtEffect + newer.debtEffect,
    estimated: false, // 실측 구간이 섞였으므로 "전체 예측"은 아님 — 부분예측은 estimatedUntil로 표현
    // older가 실제로 예측이었을 때만 경계를 표시한다(하드코딩하면 호출부가 실측끼리도 쪼개 넘길 때
    // 근거 없이 "일부 예측" 배지가 붙는다 — computePeriodAttribution의 mid 탐색 가드와 별개로 방어).
    estimatedUntil: older.estimated ? older.toDate : undefined,
    effects, topCauses, restEffect, restCauses,
  };
}

// 기간 내 breakdown.cash가 baselineCash에서 일시적으로 크게 벗어났다가 순변화 없이(또는 미미하게)
// 되돌아온 경우를 감지한다. resolveAttribution은 두 끝점만 비교해 "cash" 순변화만 보므로, 구간
// 중간의 왕복은 net에 안 잡혀 원인 목록에서 통째로 사라진다 — "더 긴 기간엔 왜 안 보이냐"는
// 혼란을 막기 위한 안내용. cash만 대상으로 한다(시세는 상시 변동이 정상이라 매번 안내하면 노이즈).
// 이탈폭은 시점별 "기록으로 설명되는 현금 유입(income)"을 뺀 뒤 재는다 — 왕복 판정에 쓰는
// netCashEffect(= cash cause, 기록으로 설명되지 않는 잔차)와 같은 기준으로 맞추기 위함.
// 그렇지 않으면 기록된 입금만으로 잔액이 단조 증가한 경우에도(잔차는 0인데 breakdown.cash는
// 영구히 올라 있으므로) "왕복 후 복귀"로 오판된다.
function detectCashRoundTrip(
  segmentDaily: AttributionPoint[],
  baselineCash: number,
  netCashEffect: number,
  startDate: string,
  assetData: AssetData,
  rates: { USD: number; JPY: number },
  // netCashEffect(= cash cause)를 만든 구간과 **같은 경계**를 써야 두 값의 기준이 맞는다.
  // 하이브리드의 왕복 탐지 구간은 (mid, curr]이므로 false, 단일 구간은 전체 첫 구간이라 true.
  includeFrom: boolean,
): { peakAmount: number; peakDate: string } | null {
  let peak = { amount: 0, date: "" };
  for (const p of segmentDaily) {
    if (!p.breakdown) continue;
    const incomeToDate = reflectedCashInflow(assetData, startDate, p._date, rates, includeFrom);
    const dev = p.breakdown.cash - baselineCash - incomeToDate;
    if (Math.abs(dev) > Math.abs(peak.amount)) peak = { amount: dev, date: p._date };
  }
  if (Math.abs(peak.amount) < CAUSE_DISPLAY_MIN) return null;
  // 순변화가 최고 이탈폭의 절반 이상이면 "왕복 후 복귀"로 보기 어렵다 — 조용히 생략
  if (Math.abs(netCashEffect) >= Math.abs(peak.amount) * 0.5) return null;
  return { peakAmount: peak.amount, peakDate: peak.date };
}

// 실측 daily 구간(start 이후 ~ curr까지)이 있을 때만 왕복을 탐지해 붙인다.
// start가 없거나 breakdown이 없으면(예측 전용 구간) 탐지 자체가 불가능하므로 그대로 반환.
function attachCashRoundTrip(
  attr: PeriodAttribution,
  dailyPoints: AttributionPoint[],
  start: AttributionPoint | undefined,
  curr: AttributionPoint,
  assetData: AssetData,
  rates: { USD: number; JPY: number },
  // start가 전체 기간의 첫 구간 시작점이면 true, 하이브리드의 mid면 false (detectCashRoundTrip 주석 참조)
  includeFrom: boolean,
): PeriodAttribution {
  if (!start || !start.breakdown) return attr;
  const segment = dailyPoints.filter((p) => p._date > start._date && p._date <= curr._date && p.breakdown);
  const netCash = attr.effects.find((e) => e.key === "cash")?.amount ?? 0;
  const roundTrip = detectCashRoundTrip(segment, start.breakdown.cash, netCash, start._date, assetData, rates, includeFrom);
  return roundTrip ? { ...attr, cashRoundTrip: roundTrip } : attr;
}

// 기간 시작점에 가장 가까운(시작일 이하 최근) 스냅샷 선택 후, 그 안에서 실측 가능한 부분 구간을
// 찾아 예측+실측으로 나눠 합성한다. **1주·1개월·3개월·올해 전부 이 알고리즘 하나를 공유** —
// 기간마다 다른 것은 시작일(targetStr) 계산뿐이다: 실측 스냅샷이 있는 구간은 실측으로, 그 이전의
// 부족한 구간만 예측으로 채운다(1주도 예외 아님 — 공유 링크로 복원한 기기는 daily의 enrich가
// 소실돼 1주도 예측이 될 수 있다).
// liveCurr 전달 시 끝점을 저장된 종가 스냅샷 대신 실시간 현재값(buildLiveAttributionCurr)으로
// 사용한다(computeAttributionSince와 동일 패턴) — 세션 중 기록한 자산 변경이 다음 스냅샷 저장
// 전까지 누락되던 문제, 일요일엔 "오늘" 날짜 daily가 아예 없어(토요일 슬롯만 upsert) curr이
// 토요일에 고정돼 일요일자 거래가 range 밖으로 밀리던 문제를 함께 해소한다(2026-08).
export function computePeriodAttribution(
  daily: DailyAssetSnapshot[],
  monthly: MonthlyAssetSnapshot[],
  exchangeHistory: Record<string, { USD: number; JPY: number }>,
  period: AttributionPeriod,
  assetData: AssetData,
  rates: { USD: number; JPY: number },
  liveCurr?: AttributionPoint,
): PeriodAttribution | null {
  const { dailyPoints, monthlyPoints } = buildAttributionPoints(daily, monthly);
  const curr = liveCurr ?? pickAttributionCurr(dailyPoints);
  if (!curr) return null;

  // 기간 시작일 계산 (ytd = 올해 1/1)
  let targetStr: string;
  if (period === "ytd") {
    targetStr = `${curr._date.substring(0, 4)}-01-01`;
  } else {
    const t = new Date(curr._date);
    t.setDate(t.getDate() - PERIOD_DAYS[period]);
    targetStr = t.toISOString().split("T")[0];
  }

  const allPoints = [...dailyPoints, ...monthlyPoints, ...yearlyAnchorPoints(assetData)]
    .filter((s) => s._date < curr._date)
    .sort(byDateThenDaily);
  if (allPoints.length === 0) return null;

  // 시작 스냅샷: 목표일 이하 중 가장 최근. 없으면(연초 등 목표일보다 오래된 기록만 있거나 전혀
  // 없는 경우) "기록 없음"으로 죽이지 않고 가진 것 중 가장 오래된 포인트로 폴백한다
  // (computeAttributionSince의 `?? candidates[0]` 패턴과 동일 — 홈과 성적표가 같은 원칙을 쓴다).
  const prevOld = [...allPoints].reverse().find((s) => s._date <= targetStr) ?? allPoints[0];

  // 하이브리드 분기점: prevOld가 이미 실측(enrich 완비)이면 애초에 mid를 찾지 않는다 — 예를 들어
  // 1주는 daily 30일 롤링 창 안이라 prevOld가 대개 이미 완전히 실측인데, 여기서 무조건 mid를
  // 찾으면 불필요하게 두 구간으로 쪼개고(다음 줄부터) 실측 구간에 "예측" 경계가 잘못 찍힌다(P1 회귀).
  // prevOld가 예측(레거시 monthly·yearly 앵커 등)일 때만 (prevOld, curr) 구간에서 enrich를 모두
  // 가진 가장 오래된 daily를 찾는다. monthly는 mid 후보에서 제외 — _date가 월말로 강제돼 값 시점
  // (그 달 마지막 접속일)과 최대 30일 어긋나, 그 사이 거래·입출금이 flow 윈도우에서 누락된다.
  const mid = isFullyEnriched(prevOld) ? undefined : dailyPoints
    .filter((s) => s._date > prevOld._date && s._date < curr._date && isFullyEnriched(s))
    .sort((a, b) => a._date.localeCompare(b._date))[0];

  if (!mid) {
    const attr = resolveAttribution(prevOld, curr, exchangeHistory, assetData, rates);
    // prevOld가 실측일 때만(=isFullyEnriched) daily 세부가 있어 왕복 탐지가 가능하다
    return attachCashRoundTrip(attr, dailyPoints, isFullyEnriched(prevOld) ? prevOld : undefined, curr, assetData, rates, true);
  }
  // 두 구간의 flow 윈도우 합집합이 정확히 [prevOld, curr]가 되도록: older만 시작일 당일 포함,
  // newer는 제외(false). 양쪽 다 포함하면 mid 당일 거래가 두 번 잡혀 income이 2배가 되고
  // 반대급부로 없는 "현금 잔액 감소"가 뜬다(2026-08-06 QA).
  const older = resolveAttribution(prevOld, mid, exchangeHistory, assetData, rates, true);
  const newer = resolveAttribution(mid, curr, exchangeHistory, assetData, rates, false);
  const merged = mergeAttributions(older, newer, mid);
  // 실측 구간은 (mid, curr]뿐이므로 왕복 탐지의 시작점도 mid로 한정한다 — newer와 같은 경계(false)
  return attachCashRoundTrip(merged, dailyPoints, mid, curr, assetData, rates, false);
}

// "지난 접속 이후" 브리핑용: sinceDate(마지막 스냅샷 저장일) 이하 최근 스냅샷 vs 끝점 비교.
// 30일 롤링으로 sinceDate 이하 기록이 없으면 보유한 가장 오래된 포인트로 폴백
// (fromDate가 실제 비교 시작일이므로 표기와 자연스럽게 정합). 비교쌍이 없으면 null.
// liveCurr 전달 시 끝점을 종가 스냅샷 대신 실시간 현재값(buildLiveAttributionCurr)으로 사용 —
// 헤더 Hero 순자산(실시간)과 동일 기준이 되어 "Hero − 등락 = 지난 접속일 종가" 산수가 맞는다.
export function computeAttributionSince(
  daily: DailyAssetSnapshot[],
  monthly: MonthlyAssetSnapshot[],
  exchangeHistory: Record<string, { USD: number; JPY: number }>,
  sinceDate: string,
  assetData: AssetData,
  rates: { USD: number; JPY: number },
  liveCurr?: AttributionPoint,
  // 홈 Hero·7일 카드 경로만 true(#252) — 시작일 당일 현금·대출 기록을 createdAt로 거른다. 기본 false = 종전 동작
  startDayGate: boolean = false,
): PeriodAttribution | null {
  const { dailyPoints, monthlyPoints } = buildAttributionPoints(daily, monthly);
  const curr = liveCurr ?? pickAttributionCurr(dailyPoints);
  if (!curr) return null;

  // 끝점이 실시간(liveCurr)이면 오늘자 종가 스냅샷은 시작점 후보에서 제외(_date < curr._date로 자동 처리)
  const candidates = [...dailyPoints, ...monthlyPoints]
    .filter((s) => s._date < curr._date)
    .sort(byDateThenDaily);
  if (candidates.length === 0) return null;

  const prev = [...candidates].reverse().find((s) => s._date <= sinceDate) ?? candidates[0];
  return resolveAttribution(prev, curr, exchangeHistory, assetData, rates, true, startDayGate);
}

// 월말 결산(#32)용: 과거 두 시점(월 스냅샷 → 월 스냅샷 또는 실시간 끝점) 사이의 단일 구간 분해.
// computePeriodAttribution은 끝점이 항상 최신 daily/실시간이라 "10/5 → 11/5" 같은 과거 구간을 못 다룬다.
// 새 경로를 만들지 않고 resolveAttribution(첫 구간=true)만 호출한다 — 하이브리드 mid 분할은 하지 않으므로
// 시작점이 레거시면 구간 전체가 "예측"이다. 끝점에 fx·fxBase가 없으면(레거시 끝점) 분해 불가로 null.
export function computeAttributionBetween(
  prev: MonthlyAssetSnapshot,
  curr: MonthlyAssetSnapshot | ReturnType<typeof buildLiveAttributionCurr>,
  exchangeHistory: Record<string, { USD: number; JPY: number }>,
  assetData: AssetData,
  rates: { USD: number; JPY: number },
  // 시작일 당일 현금·대출 흐름 포함 여부. 월 결산처럼 앞 구간의 끝점이 곧 이 구간의 시작점이면 false —
  // 그날 거래는 앞 구간(끝일 포함)에 이미 잡혀 있어 두 달에 중복 계상된다(qa D6). 기본 true(기존 동작)
  includeStartDay: boolean = true,
): PeriodAttribution | null {
  const prevPoint = buildAttributionPoints([], [prev]).monthlyPoints[0];
  const currPoint: AttributionPoint = "_date" in curr
    ? curr
    : buildAttributionPoints([], [curr as MonthlyAssetSnapshot]).monthlyPoints[0];
  if (!currPoint.fx || !currPoint.fxBase) return null;
  return resolveAttribution(prevPoint, currPoint, exchangeHistory, assetData, rates, includeStartDay);
}

// 실시간 현재값으로 원인분해 끝점(curr) 생성 — saveSnapshots의 enrich와 동일 수식(현재가 기준).
// getAssetSummary·computeFxExposure 결과를 재사용해 중복 수식을 만들지 않는다.
export function buildLiveAttributionCurr(
  data: AssetData,
  rates: { USD: number; JPY: number },
  summary: AssetSummary,
): AttributionPoint {
  const todayStr = kstTodayString();
  // 통화별 외화노출 기준액(KRW) — 환율효과 분리용. computeFxExposure의 exposureKrw 재사용.
  const fxBase = { USD: 0, JPY: 0 };
  for (const e of computeFxExposure(data, rates, summary.totalValue)) {
    fxBase[e.currency] = e.exposureKrw;
  }
  return {
    date: todayStr,
    netAsset: summary.netAsset,
    financialAsset: summary.stockValue + summary.cryptoValue + summary.cashValue,
    breakdown: {
      realEstate: summary.realEstateValue,
      stocks: summary.stockValue,
      crypto: summary.cryptoValue,
      cash: summary.cashValue,
      loans: summary.loanBalance,
      tenantDeposit: summary.tenantDepositTotal,
      physical: summary.physicalValue,
    },
    fx: { USD: rates.USD, JPY: rates.JPY },
    fxBase,
    cost: {
      total: summary.realEstateCost + summary.physicalCost + summary.stockCost + summary.cryptoCost + summary.cashValue,
      stock: summary.stockCost,
      crypto: summary.cryptoCost,
      realEstate: summary.realEstateCost,
      physical: summary.physicalCost,
    },
    _date: todayStr,
    _display: todayStr,
    _isLive: true,
  } as AttributionPoint;
}

// ── 환노출 (외화자산 KRW 환산·민감도) ────────────────────────────────
// saveSnapshots의 fxBase와 동일 수식 — 현재가 기준 (delisted 제외, JPY는 100엔당)
export interface FxExposure {
  currency: "USD" | "JPY";
  exposureKrw: number;   // 외화자산 KRW 환산액
  ratio: number;         // 총자산 대비 비중 (%)
  per10Won: number;      // 환율 10원 변동 시 영향 (KRW)
}

// 통화별 외화노출 기준액(KRW 환산)을 자산군별로 산출 — computeFxExposure가 소비
function fxBaseByClass(
  data: AssetData,
  rates: { USD: number; JPY: number },
): { stock: { USD: number; JPY: number }; cash: { USD: number; JPY: number } } {
  const stock = { USD: 0, JPY: 0 };
  const cash = { USD: 0, JPY: 0 };
  for (const s of data.stocks) {
    if (s.inactiveStatus === "delisted") continue;
    if (s.currency === "USD") stock.USD += s.quantity * s.currentPrice * rates.USD;
    else if (s.currency === "JPY") stock.JPY += s.quantity * s.currentPrice * (rates.JPY / 100);
  }
  for (const c of data.cash ?? []) {
    if (c.currency === "USD") cash.USD += c.balance * rates.USD;
    else if (c.currency === "JPY") cash.JPY += c.balance * (rates.JPY / 100);
  }
  return { stock, cash };
}

export function computeFxExposure(
  data: AssetData,
  rates: { USD: number; JPY: number },
  totalValue: number,
): FxExposure[] {
  const { stock, cash } = fxBaseByClass(data, rates);
  const base = { USD: stock.USD + cash.USD, JPY: stock.JPY + cash.JPY };
  return (["USD", "JPY"] as const)
    .filter((cur) => base[cur] > 0)
    .map((cur) => ({
      currency: cur,
      exposureKrw: base[cur],
      ratio: totalValue > 0 ? (base[cur] / totalValue) * 100 : 0,
      // 10원 변동 영향 = 외화 수량 × 10원 (JPY는 100엔당 환율이므로 동일 수식 적용)
      per10Won: rates[cur] > 0 ? (base[cur] / rates[cur]) * 10 : 0,
    }));
}

