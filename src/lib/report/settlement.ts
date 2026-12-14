// 월말 결산(#32) 순수 함수 — 월 스냅샷 보존·결산 구간·표시 매핑·.ics·주간 목록.
// 엔진(asset-report.ts)·홈 헤더는 건드리지 않고, 엔진 결과(effects)를 입력으로만 쓴다.
// 투자 조언 아님 — 사용자 자신의 기록 사이 변화만 계산한다. 서버로 보내는 값 없음(전부 기기 안 계산).

import type { AssetData, DailyAssetSnapshot, MonthlyAssetSnapshot } from "@/types/asset";
import type { AttributionCauseKey } from "./asset-report";

// ── 13개월 롤링 보존 ─────────────────────────────────────────────

/** 보존 개월 수 — 현재월 포함 13개(전년 같은 달까지 비교 가능) */
export const SETTLEMENT_KEEP_MONTHS = 13;

/** "YYYY-MM"에 delta개월을 더한다(연 경계 처리) */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const idx = y * 12 + (m - 1) + delta;
  const ny = Math.floor(idx / 12);
  const nm = idx - ny * 12 + 1;
  return `${ny}-${String(nm).padStart(2, "0")}`;
}

/**
 * 월 스냅샷 보존 규칙 — `month >= 현재월 − 12개월`만 남긴다(현재월 포함 최대 13개).
 * 종전 `startsWith(올해)` 필터는 1월 첫 저장에 전년분을 모두 지웠다(qa 확정 결함).
 * 입력보다 건수가 늘지 않고, 형식이 깨진 항목(month 없음)·현재월보다 미래인 달은 버린다.
 */
export function pruneMonthlySnapshots<T extends { month: string }>(all: T[], currentMonth: string): T[] {
  const cutoff = shiftMonth(currentMonth, -(SETTLEMENT_KEEP_MONTHS - 1));
  // 상한 = 현재월 — 시계가 앞선 기기가 보낸 미래 달이 병합·저장에 남아 결산·습관 축을 왜곡하지 않게(cto 축소 판정)
  return all.filter((s) => typeof s?.month === "string" && /^\d{4}-\d{2}$/.test(s.month) && s.month >= cutoff && s.month <= currentMonth);
}

// ── 결산 구간 ───────────────────────────────────────────────────

const lastDayOf = (month: string): number => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** 월 스냅샷의 기준일 — 실제 마지막 기록일(date), 레거시는 월말(엔진과 같은 폴백) */
export function snapshotDate(s: MonthlyAssetSnapshot): string {
  return s.date ?? `${s.month}-${String(lastDayOf(s.month)).padStart(2, "0")}`;
}

/** 두 YYYY-MM-DD 사이 일수(b − a) */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** 전월 스냅샷 date가 이 날 이후면 "전월 결산"으로 본다(추정 임계, 조정 가능) */
export const SETTLED_FROM_DAY = 21;
/** 진행 중 구간이라도 간격이 이 일수 이상이면 날짜 구간만 표기한다(추정 임계) */
export const RANGE_MIN_DAYS = 25;
/** 간격이 이 일수를 넘으면 헤더에 "기록 간격이 길어요" 안내(추정 임계) */
export const LONG_GAP_DAYS = 35;
/** 카드 노출 — 말일−3일부터 다음 달 이 날짜까지 */
export const CARD_UNTIL_DAY = 10;
const CARD_FROM_BEFORE_END = 3;

/** settled=지난 달 결산, range=진행 중이지만 25일 이상(날짜 구간 표기), in_progress=25일 미만, first_month=비교할 직전 기록 없음 */
export type SettlementKind = "settled" | "range" | "in_progress" | "first_month";

export interface SettlementWindow {
  month: string;                       // 대상 달 YYYY-MM
  kind: SettlementKind;
  start: MonthlyAssetSnapshot | null;  // 직전 기록(없으면 첫 달)
  end: MonthlyAssetSnapshot | null;    // 대상 달 기록. null = 진행 중(끝=오늘 실시간)
  startDate: string | null;
  endDate: string;
  startLegacy: boolean;                // date 없는 레거시 기록 → 날짜 대신 "YYYY-MM 기록"
  endLegacy: boolean;
  gapDays: number | null;
  longGap: boolean;
  firstRecord?: true;                  // 4.94: 직전 달 월 기록이 없어 '마지막 등록일 이후 첫 일별 기록'을 시작점으로 연 구간
}

/** 처음 맞는 결산(4.94) 시작점→끝이 이 일수 미만이면 열지 않는다 */
export const FIRST_RECORD_MIN_DAYS = 7;
const ID_MS_RE = /(^|_)(\d{13})(_|$)/;
const ID_MS_MIN = Date.UTC(2024, 0, 1);

const addDaysStr = (date: string, n: number): string => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * 자산·부채 id의 13자리 ms → KST 날짜(등록일). 첫 매치만 쓰고 뒤쪽 `_idx`는 무시한다.
 * 2024-01-01 이전이거나 오늘+1일 이후면 null(데모·미리보기·복원 id 등). 읽기 전용 — 저장 값은 건드리지 않는다.
 */
export function assetIdRegisteredDate(id: unknown, today: string): string | null {
  if (typeof id !== "string") return null;
  const m = ID_MS_RE.exec(id);
  if (!m) return null;
  const ms = Number(m[2]);
  if (!Number.isFinite(ms) || ms < ID_MS_MIN) return null;
  const date = new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
  return date > addDaysStr(today, 1) ? null : date;
}

/** 현금 자산 최초 등록 시각(ms) — id의 13자리 ms 중 가장 이른 값. 현금이 없거나 id를 못 읽는 항목이 있으면 null(현행 규칙 폴백). 읽기 전용 */
function firstCashRegisteredMs(assetData: AssetData): number | null {
  const cash = assetData.cash ?? [];
  if (cash.length === 0) return null;
  let min = Infinity;
  for (const c of cash) {
    const m = typeof c.id === "string" ? ID_MS_RE.exec(c.id) : null;
    const ms = m ? Number(m[2]) : NaN;
    if (!Number.isFinite(ms) || ms < ID_MS_MIN) return null;
    min = Math.min(min, ms);
  }
  return min;
}

/**
 * 현금 등록 사용자 판정(`cashTracked`) — 구간 시작 현금·입출금 기록이 있으면 참. 현금이 구간 도중에 처음 생긴 경우만,
 * 구간 안 매매 기록이 모두 현금 최초 등록 시각보다 먼저 입력(`createdAt`, 거래 날짜 아님)됐으면 거짓(그 매매는 순유입 유지, #250 ⑯).
 * 매매가 없거나 시각을 못 읽거나 등록 뒤 입력분이 섞여 있으면 종전과 같이 참.
 */
export function isCashTrackedForTrades(
  assetData: AssetData,
  o: { startCash: number; endCash: number; hasCashRecords: boolean; startDate: string | null; endDate: string },
): boolean {
  if (o.startCash > 0 || o.hasCashRecords) return true;
  if (!(o.endCash > 0)) return false;
  const first = firstCashRegisteredMs(assetData);
  if (first === null) return true;
  const trades = [...(assetData.transactions ?? []), ...(assetData.cryptoTransactions ?? [])]
    .filter((t) => (!o.startDate || t.date > o.startDate) && t.date <= o.endDate);
  if (trades.length === 0) return true;
  return trades.some((t) => !(Date.parse((t as { createdAt?: string }).createdAt ?? "") < first));
}

const isEnrichedDaily = (s: DailyAssetSnapshot): boolean => !!(s?.date && s.breakdown && s.fx && s.fxBase && s.cost);

/** 모든 자산·부채 id 등록일의 최댓값 R. 항목이 없거나 하나라도 등록일을 못 읽으면 null(pickFirstRecordStart·settlementWaitMessage 공용) */
function registeredMax(assetData: AssetData, today: string): string | null {
  const items = [
    ...(assetData?.stocks ?? []), ...(assetData?.crypto ?? []), ...(assetData?.cash ?? []),
    ...(assetData?.realEstate ?? []), ...(assetData?.loans ?? []), ...(assetData?.physicalAssets ?? []),
  ];
  if (items.length === 0) return null;
  let r = "";
  for (const it of items) {
    const d = assetIdRegisteredDate((it as { id?: unknown }).id, today);
    if (!d) return null;
    if (d > r) r = d;
  }
  return r;
}

/**
 * 처음 맞는 결산 시작점(4.94). R = 모든 자산·부채 id 등록일의 최댓값. 하나라도 등록일을 못 읽으면 null.
 * 시작점 = 날짜가 R보다 엄격히 뒤(등록 당일 제외)이고 오늘 이하인, breakdown·fx·fxBase·cost가 모두 있는 가장 이른 일별 기록.
 * 월 스냅샷 모양(month=date 앞 7자리, date 포함)으로 돌려 기존 원인 엔진이 그대로 받는다.
 */
export function pickFirstRecordStart(daily: DailyAssetSnapshot[] | undefined, assetData: AssetData, today: string): MonthlyAssetSnapshot | null {
  if (!Array.isArray(daily)) return null;
  const r = registeredMax(assetData, today);
  if (r === null) return null;
  const start = daily
    .filter((s) => isEnrichedDaily(s) && s.date > r && s.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!start) return null;
  return {
    month: start.date.slice(0, 7), date: start.date, netAsset: start.netAsset, financialAsset: start.financialAsset,
    breakdown: start.breakdown, fx: start.fx, fxBase: start.fxBase, cost: start.cost,
  };
}

const sortByMonth = (monthly: MonthlyAssetSnapshot[]) =>
  [...monthly].filter((s) => typeof s?.month === "string").sort((a, b) => a.month.localeCompare(b.month));

/**
 * 대상 달의 결산 구간. 시작 = 대상 달 직전의 가장 최근 스냅샷(달이 건너뛰어도 허용).
 * 대상 달이 이번 달이면 끝 = 오늘(실시간), 지난 달이면 끝 = 그 달 스냅샷.
 */
export function resolveSettlementWindow(
  monthly: MonthlyAssetSnapshot[], month: string, today: string,
  /** 4.94 선택 인자 — 직전 달 월 기록이 없을 때만 쓴다(있으면 무시). 끝까지 7일 이상일 때만 시작점으로 채택 */
  firstRecord?: MonthlyAssetSnapshot | null,
): SettlementWindow {
  const sorted = sortByMonth(monthly);
  const currentMonth = today.slice(0, 7);
  let start = [...sorted].reverse().find((s) => s.month < month) ?? null;
  const isCurrent = month >= currentMonth;
  const end = isCurrent ? null : sorted.find((s) => s.month === month) ?? null;
  const endDate = end ? snapshotDate(end) : today;
  let usedFirstRecord = false;
  if (!start && firstRecord?.date && (isCurrent || end?.date) && daysBetween(firstRecord.date, endDate) >= FIRST_RECORD_MIN_DAYS) {
    start = firstRecord;
    usedFirstRecord = true;
  }
  const startDate = start ? snapshotDate(start) : null;
  const gapDays = startDate ? daysBetween(startDate, endDate) : null;
  let kind: SettlementKind;
  if (!start) kind = "first_month";
  else if (!isCurrent) kind = usedFirstRecord ? "range" : "settled"; // 처음 맞는 결산이 지난 달이면 "N월 결산"이 아닌 날짜 구간 이름(COO ②)
  else kind = (gapDays ?? 0) >= RANGE_MIN_DAYS ? "range" : "in_progress";
  return {
    month, kind, start, end, startDate, endDate,
    startLegacy: !!start && !start.date,
    endLegacy: !!end && !end.date,
    gapDays,
    longGap: gapDays !== null && gapDays > LONG_GAP_DAYS,
    ...(usedFirstRecord ? { firstRecord: true as const } : {}),
  };
}

/**
 * 오늘 기준 결산 대상 달 — 1~10일이고 전월 스냅샷 기준일이 전월 21일 이후면 전월(결산),
 * 그 밖에는 이번 달(진행 중 구간). 메뉴 진입 시 월 탭의 기본 선택 달로도 쓴다.
 */
export function pickSettlementMonth(monthly: MonthlyAssetSnapshot[], today: string): string {
  const currentMonth = today.slice(0, 7);
  const day = Number(today.slice(8, 10));
  if (day <= CARD_UNTIL_DAY) {
    const prevMonth = shiftMonth(currentMonth, -1);
    const prev = monthly.find((s) => s.month === prevMonth);
    if (prev && Number(snapshotDate(prev).slice(8, 10)) >= SETTLED_FROM_DAY) return prevMonth;
  }
  return currentMonth;
}

/**
 * 월 탭·주식 월 탭의 기본 달(#580) — pickSettlementMonth가 고른 전달의 창이 첫 달(first_month)이면 이번 달.
 * 허브 pickSettlementCard가 첫 달이면 이번 달로 넘어가는 규칙과 같다(판정은 resolveSettlementWindow 그대로).
 * firstRecord를 반드시 넘긴다 — 빼면 처음 맞는 결산(range)인 전달이 first_month로 오판된다.
 */
export function pickDefaultSettlementMonth(monthly: MonthlyAssetSnapshot[], today: string, firstRecord?: MonthlyAssetSnapshot | null): string {
  const cur = today.slice(0, 7);
  const m = pickSettlementMonth(monthly, today);
  if (m === cur) return m;
  return resolveSettlementWindow(monthly, m, today, firstRecord).kind === "first_month" ? cur : m;
}

/** 허브 결산 카드 노출 기간(말일−3일 ~ 다음 달 10일) */
export function isSettlementCardPeriod(today: string): boolean {
  const day = Number(today.slice(8, 10));
  return day <= CARD_UNTIL_DAY || day >= lastDayOf(today.slice(0, 7)) - CARD_FROM_BEFORE_END;
}

/** 결산 창(카드 노출 기간)이 열리는 첫날 — 말일−3일. 푸시 '월 결산 열림' 판정이 같은 기준을 재사용한다(4.91) */
export function isSettlementWindowOpenDay(today: string): boolean {
  return Number(today.slice(8, 10)) === lastDayOf(today.slice(0, 7)) - CARD_FROM_BEFORE_END;
}

/** 허브 카드에 띄울 구간. 기간 밖·첫 달(비교할 직전 기록 없음)이면 null */
export function pickSettlementCard(monthly: MonthlyAssetSnapshot[], today: string, firstRecord?: MonthlyAssetSnapshot | null): SettlementWindow | null {
  if (!isSettlementCardPeriod(today)) return null;
  const w = resolveSettlementWindow(monthly, pickSettlementMonth(monthly, today), today, firstRecord);
  return w.kind === "first_month" ? null : w;
}

/** 월 선택기 항목 — 현재월 포함 최근 13개월(오래된 순). 저장된 달·이번 달만 선택 가능 */
export function listSettlementMonths(monthly: MonthlyAssetSnapshot[], today: string): { month: string; enabled: boolean }[] {
  const currentMonth = today.slice(0, 7);
  const stored = new Set(monthly.map((s) => s.month));
  return Array.from({ length: SETTLEMENT_KEEP_MONTHS }, (_, i) => {
    const month = shiftMonth(currentMonth, i - (SETTLEMENT_KEEP_MONTHS - 1));
    return { month, enabled: month === currentMonth || stored.has(month) };
  });
}

/** "M/D" — 레거시는 "YYYY-MM 기록" */
export function formatSettlementPoint(date: string | null, legacyMonth?: string): string {
  if (legacyMonth) return `${legacyMonth} 기록`;
  if (!date) return "";
  return `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
}

export function settlementRangeLabel(w: SettlementWindow): string {
  const a = formatSettlementPoint(w.startDate, w.startLegacy ? w.start!.month : undefined);
  const b = formatSettlementPoint(w.endDate, w.endLegacy ? w.end!.month : undefined);
  return `${a} → ${b}`;
}

/**
 * 결산 Hero 구간 문자열 — 진행 중(끝 = 지금)이면 `시작 → 오늘`, 닫힌 달이면 `시작 → 끝 기록일`. 첫 달(비교할 기록 없음)은 없음.
 * 전체 자산 월 탭과 주식 월 탭이 같은 함수를 쓴다(5.256 #565 — settlement-view 인라인 식을 옮긴 것, 출력 불변)
 */
export function settlementHeroRange(w: SettlementWindow, today: string): string | undefined {
  if (w.kind === "first_month") return undefined;
  return w.end === null || w.endDate === today
    ? `${formatSettlementPoint(w.startDate, w.startLegacy ? w.start?.month : undefined)} → 오늘`
    : settlementRangeLabel(w);
}

/** 지난 달로 이동했는데 그 달이 첫 달일 때(화살표) 월 탭 문구 */
export const SETTLEMENT_PAST_FIRST_MONTH_MESSAGE = "이 달은 비교할 앞 기록이 없어요";
/** 자산 0건 — 허브·월 탭 빈 상태 */
export const SETTLEMENT_NO_ASSET_MESSAGE = "자산을 등록하면 기록이 쌓이기 시작해요";

const isSundayStr = (d: string): boolean => new Date(`${d}T00:00:00Z`).getUTCDay() === 0;

/**
 * 첫 달 결산 안내 문구(#580) — 허브 설명 줄·월 탭 첫 달/빈 상태 공용 1곳. 실제로 열리는 날(settlement.ts resolveSettlementWindow 규칙)과 같은 날짜만 쓴다.
 * F = 시작점(R 이후 첫 일별 기록). F 있음 → min(F+7, 다음 달 1일). F 없음 → E(R+1·오늘 중 늦은 날부터 일요일 아닌 첫날, 일요일 방문은 토요일 날짜로 기록되므로)
 * 이후 다시 연 날부터 7일 안. E+7이 다음 달 1일 이상이면 1일. R을 못 읽으면 다음 달 1일.
 */
export function settlementWaitMessage(assetData: AssetData, daily: DailyAssetSnapshot[] | undefined, today: string): string {
  if (!assetData || registeredMaxItemsEmpty(assetData)) return SETTLEMENT_NO_ASSET_MESSAGE;
  const nextFirst = `${shiftMonth(today.slice(0, 7), 1)}-01`;
  const openOn = (d: string) => `${formatSettlementPoint(d)}부터 결산이 열려요`;
  const r = registeredMax(assetData, today);
  if (r === null) return openOn(nextFirst);
  const f = pickFirstRecordStart(daily, assetData, today)?.date;
  if (f) {
    const open = addDaysStr(f, FIRST_RECORD_MIN_DAYS);
    return openOn(open < nextFirst ? open : nextFirst);
  }
  let e = addDaysStr(r, 1);
  if (e < today) e = today;
  if (isSundayStr(e)) e = addDaysStr(e, 1);
  if (addDaysStr(e, FIRST_RECORD_MIN_DAYS) >= nextFirst) return openOn(nextFirst);
  return `${formatSettlementPoint(e)} 이후 다시 연 날부터 ${FIRST_RECORD_MIN_DAYS}일 안에 결산이 열려요`;
}

function registeredMaxItemsEmpty(a: AssetData): boolean {
  return (a.stocks?.length ?? 0) + (a.crypto?.length ?? 0) + (a.cash?.length ?? 0) + (a.realEstate?.length ?? 0) + (a.loans?.length ?? 0) + (a.physicalAssets?.length ?? 0) === 0;
}

const monthNum = (month: string) => Number(month.slice(5, 7));

/**
 * 결산 이름 — 팁·허브·결산 화면 공용 1곳(4.94). settled "N월 결산", in_progress·range·첫 달 "N월"
 * (진행 중 여부는 inProgress로 — 결산 화면은 점선 배지, 허브는 " · 진행 중" 텍스트).
 * 5.191: 날짜 구간만으로 된 이름(range "M/D → M/D 변화")을 없앴다 — 이번 달 range는 "N월"·진행 중, 지난 달 range(처음 맞는 결산)는 "N월"(배지 없음).
 * 월 이름만 해가 다르면 "25년 " 접두.
 */
export function settlementWindowName(w: SettlementWindow, today: string): { name: string; inProgress: boolean } {
  const prefix = w.month.slice(0, 4) === today.slice(0, 4) ? "" : `${w.month.slice(2, 4)}년 `;
  const base = `${prefix}${monthNum(w.month)}월`;
  if (w.kind === "settled") return { name: `${base} 결산`, inProgress: false };
  if (w.kind === "range") return { name: base, inProgress: w.month === today.slice(0, 7) };
  return { name: base, inProgress: w.kind === "in_progress" };
}

/** GA settlement_view의 result — 월 1회 방문자의 날짜 구간 표기(range)는 settled로 분류. 처음 맞는 결산(4.94)은 first_month 유지 */
export function settlementGaResult(w: SettlementWindow): "settled" | "in_progress" | "first_month" {
  if (w.kind === "first_month" || w.firstRecord) return "first_month";
  return w.kind === "in_progress" ? "in_progress" : "settled";
}

// ── 표시 매핑: 엔진 키 15종 → 결산 5항목 ──────────────────────────────

// dividend = 배당 입금(5.190) — income에서 떼어 낸 몫. 엔진 효과 키가 아니라 표시 매핑 단계에서만 생긴다
export type SettlementCauseKey = "price" | "valuation" | "fx" | "dividend" | "income" | "loan" | "unrecorded";

export interface SettlementCause {
  key: SettlementCauseKey;
  amount: number;       // 원 단위 정수(반올림). 표시 항목 합계 = 반올림한 Δ순자산
  estimated: boolean;   // 기여 효과 중 하나라도 예측이면 true
}

export interface SettlementCauses {
  causes: SettlementCause[];  // 0원 항목 제외, 고정 순서
  deltaNet: number;           // 반올림한 Δ순자산
  showUnrecordedHint: boolean;
}

const PRICE_KEYS = new Set<AttributionCauseKey>(["price", "price:stock", "price:crypto"]);
const TRADE_KEYS = new Set<AttributionCauseKey>(["buy:stock", "sell:stock", "buy:crypto", "sell:crypto", "buy:realEstate", "sell:realEstate", "buy:physical", "sell:physical"]);
const POOL_EXTRA_KEYS = new Set<AttributionCauseKey>(["debt", "deposit"]);

const NOISE_WON = 10;

/** 기록 안 된 변화가 Δ순자산의 이 비율 이상이면 안내 한 줄(추정 임계) */
export const UNRECORDED_HINT_RATIO = 0.5;

/**
 * 월 탭 전용 매핑(spec §5-3). 내부 이동 풀 G = 매수·매도·대출·보증금, C = 현금 잔차.
 * - cashTracked(현금 등록 사용자): G와 C가 반대 부호면 min(|G|,|C|)만큼 서로 지운다(앱 안 이동은 순자산을 안 바꿈).
 * - !cashTracked(현금 미등록·입출금 기록 없음): 매수·매도만 순유입으로 귀속. 대출·보증금은 예외에 넣지 않는다.
 * 남은 G·C는 "기록 안 된 변화" = Δ순자산 − (시세+평가 갱신+환율+순유입) — 항등식 보장.
 */
export function mapSettlementCauses(
  effects: { key: AttributionCauseKey; amount: number; estimated?: boolean }[],
  ctx: {
    deltaNet: number;
    cashTracked: boolean;
    // 아래 3개는 월·연 탭 화면이 넘긴다(미지정 시 종전 동작, qa R1~R5)
    matchedTransfer?: number;           // 출금 ↔ 매수·상환 짝(+) − 연결 입금 ↔ 매도 짝(−), KRW
    hasCashRecords?: boolean;           // 구간 안 현금 거래 존재 — 있으면 "입출금을 기록하면" 안내를 띄우지 않음
    estimatedPriceAsUnrecorded?: boolean; // 예측 구간의 통합 시세 잔차는 시세가 아니라 기록 안 된 변화(예측)
    // 배당 입금 D(5.190, dividendInflowOf 합) — 순유입 = round(기존 순유입) − round(D). 다른 항목·기록 안 된 변화는 그대로.
    // round(D) < 10원이면 없는 것으로 본다(미지정·0 = 종전과 같은 결과)
    dividend?: number;
  },
): SettlementCauses {
  const acc = { price: 0, valuation: 0, fx: 0, income: 0 };
  const est = { price: false, valuation: false, fx: false, income: false, unrecorded: false };
  // 기록으로 짝이 확인된 출금 → 매수·상환은 앱 안 이동 — 출금(순유입 −)을 그 금액만큼 되돌려, 같은 금액의 매수·상환
  // (내부 이동 풀)과 함께 0이 되게 한다(C23). 짝 없는 출금은 순유입 −로 남는다(qa R4·R5, cto 판정 b).
  // 음수 = 연결 입금↔매도 id 짝(#103) — 입금(순유입 +)을 그 금액만큼 되돌려 매도와 함께 0이 되게 한다
  if (ctx.matchedTransfer && ctx.matchedTransfer !== 0) acc.income += ctx.matchedTransfer;
  for (const e of effects) {
    const flag = !!e.estimated;
    if (ctx.estimatedPriceAsUnrecorded && e.key === "price" && flag) { est.unrecorded = true; continue; } // qa R3
    if (PRICE_KEYS.has(e.key)) { acc.price += e.amount; est.price ||= flag; }
    else if (e.key === "price:realEstate" || e.key === "price:physical") { acc.valuation += e.amount; est.valuation ||= flag; }
    else if (e.key === "fx") { acc.fx += e.amount; est.fx ||= flag; }
    else if (e.key === "income") { acc.income += e.amount; est.income ||= flag; }
    else if (TRADE_KEYS.has(e.key)) {
      if (ctx.cashTracked) est.unrecorded ||= flag; // 내부 이동 풀
      else { acc.income += e.amount; est.income ||= flag; }
    }
    else if (POOL_EXTRA_KEYS.has(e.key) || e.key === "cash") est.unrecorded ||= flag; // 내부 이동 풀
  }
  // 풀 G와 C를 반대 부호끼리 min(|G|,|C|)만큼 지워도 G+C는 그대로다 — 남은 몫(= 기록 안 된 변화)은
  // 아래 항등식(Δ순자산 − 표시 4항목)과 같으므로 별도 상쇄 계산 없이 항등식으로 구한다.
  const deltaNet = Math.round(ctx.deltaNet);
  const rounded = {
    price: Math.round(acc.price),
    valuation: Math.round(acc.valuation),
    fx: Math.round(acc.fx),
    income: Math.round(acc.income),
  };
  const unrecorded = deltaNet - rounded.price - rounded.valuation - rounded.fx - rounded.income;
  const dividend = Math.round(ctx.dividend ?? 0);
  const hasDividend = dividend >= NOISE_WON;
  const all: SettlementCause[] = [
    { key: "price", amount: rounded.price, estimated: est.price },
    { key: "valuation", amount: rounded.valuation, estimated: est.valuation },
    { key: "fx", amount: rounded.fx, estimated: est.fx },
    ...(hasDividend ? [{ key: "dividend" as const, amount: dividend, estimated: false }] : []), // 기록값이라 추정 아님
    { key: "income", amount: hasDividend ? rounded.income - dividend : rounded.income, estimated: est.income },
    { key: "unrecorded", amount: unrecorded, estimated: est.unrecorded },
  ];
  // 10원 미만이라 숨기는 원인 금액은 버리지 않고 '기록 안 된 변화'에 더한다(5.205 #430) — 화면 항목 합 = Δ순자산.
  // 합쳐진 결과가 10원 이상일 때만 그 줄을 보인다(3원짜리 줄을 새로 만들지 않음). 엔진 합계의 부동소수 잔차도 같은 처리.
  const small = all.filter((c) => c.key !== "unrecorded" && Math.abs(c.amount) < NOISE_WON);
  const hiddenSum = small.reduce((s, c) => s + c.amount, 0);
  const merged = all.filter((c) => !small.includes(c)).map((c) => (c.key === "unrecorded" ? { ...c, amount: c.amount + hiddenSum, estimated: c.estimated || small.some((x) => x.estimated) } : c));
  const unrecordedTotal = unrecorded + hiddenSum;
  return {
    causes: merged.filter((c) => Math.abs(c.amount) >= NOISE_WON),
    deltaNet,
    showUnrecordedHint: !ctx.hasCashRecords && Math.abs(unrecordedTotal) >= NOISE_WON && Math.abs(unrecordedTotal) >= Math.abs(deltaNet) * UNRECORDED_HINT_RATIO,
  };
}

/** 배당 입금 이름(5.190) — 결산·홈·주·원인 기록 목록·AI 질문 공용. 입금 폼·저장 토스트·입출금 배지와 같은 말(C133) */
export const DIVIDEND_CAUSE_LABEL = "배당 입금";

export const SETTLEMENT_CAUSE_LABEL: Record<SettlementCauseKey, string> = {
  price: "시세 변동",
  valuation: "평가 갱신",
  fx: "환율 효과",
  dividend: DIVIDEND_CAUSE_LABEL,
  income: "순유입",
  loan: "대출",
  unrecorded: "기록 안 된 변화",
};

// ── 대출 항목(대표 수정 2026-10-29) — 기록 안 된 변화 U에서 대출 이자·대출 순증 사용분만 떼어낸다 ──

/** 구간 이자 추정 = Σ(현재 잔액 × 금리 ÷ 100) × 일수 ÷ 365 — 잔액·금리 > 0 대출 전체(성적표 annualInterest와 같은 식) */
export function estimateLoanInterest(loans: readonly { balance: number; interestRate: number }[], days: number): number {
  if (!(days > 0)) return 0;
  const annual = loans.reduce((s, l) => s + (l.balance > 0 && l.interestRate > 0 ? (l.balance * l.interestRate) / 100 : 0), 0);
  return (annual * days) / 365;
}

/**
 * 기록 안 된 변화 U가 음수일 때만, |U|를 넘지 않게 "대출" = −min(|U|, 대출 순증 B + 이자 추정 I)를 떼어낸다.
 * 대출과 남은 기록 안 된 변화는 같은 부호이거나 0 — 큰 +/−가 나란히 나오지 않는다. 합 = Δ순자산 불변.
 * 예측 표시: 이자 몫이 금액에 들어가면 true, B 몫만이면 엔진 debt의 estimated를 따른다(B를 먼저 채운다).
 */
export function splitLoanCause(
  mapped: SettlementCauses,
  { interest, debtIncrease, debtEstimated = false, hasCashRecords = false }: { interest: number; debtIncrease: number; debtEstimated?: boolean; hasCashRecords?: boolean },
): SettlementCauses {
  const others = mapped.causes.filter((c) => c.key !== "unrecorded");
  const prevU = mapped.causes.find((c) => c.key === "unrecorded");
  const u = mapped.deltaNet - others.reduce((s, c) => s + c.amount, 0);
  const b = Math.max(0, debtIncrease);
  const i = Math.max(0, interest);
  // 10원 미만 대출 몫은 줄로 못 보이므로 떼지 않고 기록 안 된 변화에 둔다(5.205 #430) — 숨긴 두 몫이 합쳐 Δ와 10원 이상 벌어지는 것을 막는다
  const rawTake = Math.round(Math.min(Math.max(0, -u), b + i));
  const take = rawTake >= NOISE_WON ? rawTake : 0;
  const loan = -take;
  const rest = u - loan;
  const estimated = (take > b && i > 0) || (Math.min(take, b) > 0 && debtEstimated);
  const causes: SettlementCause[] = [
    ...others,
    ...(Math.abs(loan) >= NOISE_WON ? [{ key: "loan" as const, amount: loan, estimated }] : []),
    ...(Math.abs(rest) >= NOISE_WON ? [{ key: "unrecorded" as const, amount: rest, estimated: prevU?.estimated ?? false }] : []),
  ];
  return {
    causes,
    deltaNet: mapped.deltaNet,
    showUnrecordedHint: !hasCashRecords && Math.abs(rest) >= NOISE_WON && Math.abs(rest) >= Math.abs(mapped.deltaNet) * UNRECORDED_HINT_RATIO,
  };
}

// ── .ics (RFC 5545) ─────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, "0");
const icsUtc = (d: Date) =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;

// 75옥텟 초과 줄은 CRLF + 공백으로 접는다(RFC 5545 3.1). UTF-8 멀티바이트 문자는 쪼개지 않는다.
function foldLine(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    const limit = out.length === 0 ? 75 : 74;
    if (bytes + b > limit) { out.push(cur); cur = ""; bytes = 0; }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join("\r\n ");
}

/**
 * "시크릿에셋 월말 결산" 반복 일정 1개 — 매월 마지막 날 21:00 KST(=12:00Z), 금액 없음.
 * 첫 일정은 now가 속한 KST 달의 말일. 서버 호출 없음(클라이언트 Blob 다운로드).
 */
// 정적 배포본(public/calendar) — iOS 서드파티 브라우저(WKWebView)·인앱은 blob 다운로드를 처리하지 못해
// 같은 출처 URL(text/calendar)로 연다(C19). 내용은 사용자 데이터 없는 고정 반복 일정이라 기준 시각을 고정한다.
// 파일 = buildSettlementIcs(SETTLEMENT_ICS_STAMP) — settlement-ics-static.test.ts가 일치를 고정
export const SETTLEMENT_ICS_PATH = "/calendar/secretasset-monthly-settlement.ics";
export const SETTLEMENT_ICS_STAMP = new Date("2026-10-01T00:00:00Z");

export function buildSettlementIcs(now: Date = new Date()): string {
  const kst = new Date(now.getTime() + 9 * 3_600_000);
  const y = kst.getUTCFullYear();
  const m = kst.getUTCMonth() + 1;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const dtStart = `${y}${pad(m)}${pad(last)}T120000Z`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//SecretAsset//Monthly Settlement//KO",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    "UID:monthly-settlement@secretasset.xyz",
    `DTSTAMP:${icsUtc(now)}`,
    `DTSTART:${dtStart}`,
    "DURATION:PT30M",
    "RRULE:FREQ=MONTHLY;BYMONTHDAY=-1",
    "SUMMARY:시크릿에셋 월말 결산",
    "DESCRIPTION:이번 달 자산 변화를 확인해 보세요",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

// ── 전체·연: 올해 변화 원인 체인(#32 보완, B안) ──────────────────

export const isEnriched = (s: MonthlyAssetSnapshot): boolean => !!(s.breakdown && s.fx && s.fxBase && s.cost);

/**
 * 연 탭 원인 체인 점 — [앵커, 올해 enrich 월 스냅샷(이번 달 제외)…]. 끝(실시간)은 호출부가 붙인다.
 * 앵커 = 전년 12월 월 스냅샷(있으면) 또는 Hero 시작과 같은 전년 수동 순자산(`${prevYear}-12-31`, netAsset만 → 예측 경로).
 * 체인은 올해(today 기준) 월만 쓴다 — 13개월 보존분의 전년 1~11월은 쓰지 않는다(C8). 레거시 달은 건너뛰어
 * 첫 구간(예측)에 흡수된다. 이번 달은 월 탭처럼 "직전 기록 → 실시간"이 되도록 점에서 뺀다.
 * 앵커를 만들 근거(전년 12월 스냅샷·수동값)가 없으면 null(기록 부족).
 */
export function resolveYearChain(
  monthly: MonthlyAssetSnapshot[],
  prevYear: number,
  prevYearNetAsset: number | null,
  today: string,
): MonthlyAssetSnapshot[] | null {
  const dec = monthly.find((s) => s?.month === `${prevYear}-12`);
  const anchor: MonthlyAssetSnapshot | null = dec
    ?? (prevYearNetAsset !== null
      ? { month: `${prevYear}-12`, date: `${prevYear}-12-31`, netAsset: prevYearNetAsset, financialAsset: prevYearNetAsset }
      : null);
  if (!anchor || snapshotDate(anchor) >= today) return null;
  const year = today.slice(0, 4);
  const currentMonth = today.slice(0, 7);
  const anchorDate = snapshotDate(anchor);
  const rest = monthly
    .filter((s) => typeof s?.month === "string" && s.month.startsWith(year) && s.month < currentMonth && isEnriched(s) && snapshotDate(s) > anchorDate)
    .sort((a, b) => a.month.localeCompare(b.month));
  return [anchor, ...rest];
}
