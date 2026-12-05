// 홈 Hero '지난 접속 이후'와 자산 변화 › 주 '최근 7일'이 같이 쓰는 원인 분해 단일 계산(4.79 #153).
// 본문은 dashboard.tsx useHeaderNetChange의 계산부를 그대로 옮긴 것 — 저장소 읽기는 호출부에 남겨 순수하게 유지한다.
// (change-hero.tsx의 matchRecordedTransferDetail을 쓰므로 lib이 아니라 뷰 폴더에 둔다 — lib→뷰 역의존 방지)

import {
  attachCauseDates, buildLiveAttributionCurr, CAUSE_DISPLAY_MIN, computeAttributionSince, dividendInflowOf, formatAttributionDate, formatAttributionSentence,
  getAttributionItems, getAttributionOffset, getAttributionRecords, sortCausesByDate, splitDividendItem,
  type AttributionDisplayItem, type AttributionRecord, type AttributionTransfer, type PeriodAttribution,
} from "@/lib/report/asset-report";
import type { AssetData, AssetSummary, DailyAssetSnapshot, MonthlyAssetSnapshot } from "@/types/asset";
import { daysBetween, type SettlementCause, type SettlementCauseKey, type SettlementCauses } from "@/lib/report/settlement";
import { matchRecordedTransferDetail } from "./change-hero";
import { kstTodayString } from "@/lib/asset/import-inherit";

export interface AttributionView {
  attr: PeriodAttribution;
  transfer: AttributionTransfer;
  causes: AttributionDisplayItem[];   // 날짜 부여·정렬까지 끝난 Hero 원인 항목
  records: AttributionRecord[];       // 구간 내 반영 기록 시간순
  offsetTotal: number;                // 내부 이동 상쇄 합(원)
  sentence: string | null;
  rangeLabel: string;                 // "M/D → M/D" (fromDate/toDate 기준 표기)
  // 1만 원 미만이라 Hero 항목으로 떼지 않은 배당 입금 몫(원, 5.193 #399) — 주·일 배당 입금 줄 전용. 10원 미만·1만 이상·배당 없음이면 키 없음(종전과 같은 객체)
  smallDividend?: number;
}

/** sinceDate 이하 가장 최근 기록 → 실시간 끝점의 원인 분해. 비교할 과거 기록이 없으면 null */
export function computeAttributionView({ assetData, rates, summary, daily, monthly, exchangeHistory, sinceDate, dividendIds }: {
  assetData: AssetData;
  rates: { USD: number; JPY: number };
  summary: AssetSummary;
  daily: DailyAssetSnapshot[];
  monthly: MonthlyAssetSnapshot[];
  exchangeHistory: Record<string, { USD: number; JPY: number }>;
  sinceDate: string;
  dividendIds?: ReadonlySet<string>; // 배당으로 적은 현금 거래 id(5.190) — 호출처가 읽어 넘긴다. 없으면 종전과 같다
}): AttributionView | null {
  const liveCurr = buildLiveAttributionCurr(assetData, rates, summary);
  const attr = computeAttributionSince(daily, monthly, exchangeHistory, sinceDate, assetData, rates, liveCurr, true); // 시작일 당일 기록 createdAt 보정(#252) — Hero 경로만
  if (!attr) return null;
  const records = getAttributionRecords(attr, assetData, rates, dividendIds);
  // 내부 이동 상쇄(#103): 결산과 같은 짝 함수의 내역을 넘긴다. 기록 짝이 없어도 잔차 짝(매수↔현금 정리 등)은 상쇄된다
  const transfer: AttributionTransfer = matchRecordedTransferDetail(assetData, attr.windowFrom ?? attr.fromDate, attr.windowTo ?? attr.toDate, rates);
  // 배당 입금(5.190): 항목 단계에서 현금 입금 안의 배당 몫만 뗀다(합계 불변). 같은 창 — computeAttributionSince의 첫 구간 = 시작일 포함
  const base = getAttributionItems(attr, transfer);
  const dividend = dividendInflowOf(attr, assetData, dividendIds, rates, true);
  const items = splitDividendItem(base, dividend);
  // 홈 Hero는 만원 단위라 1만 미만 배당을 따로 두지 않는다(splitDividendItem 기준 유지). 원 단위인 주·일 줄만 쓰도록 몫을 넘긴다(#399)
  const smallDividend = Math.round(dividend) >= WEEK_LINE_MIN && dividend < CAUSE_DISPLAY_MIN ? dividend : undefined;
  return {
    attr,
    transfer,
    causes: sortCausesByDate(attachCauseDates(items, records)),
    records,
    offsetTotal: getAttributionOffset(attr, transfer),
    sentence: items === base ? formatAttributionSentence(attr, transfer) : items.map((i) => `${i.label} ${i.text}`).join(" · "),
    rangeLabel: `${formatAttributionDate(attr.fromDate)} → ${formatAttributionDate(attr.toDate)}`,
    ...(smallDividend !== undefined ? { smallDividend } : {}),
  };
}

// ── 자산 변화 › 주 '최근 7일'(4.79 #153) — Hero 원인 항목을 결산 어휘 6줄(배당 입금이 있으면 7줄, 5.190)로 합산만 한다(새 계산 없음) ──


const DAY_MS = 86_400_000;
/** 줄 표시 기준(원) — 월 탭 NOISE_WON과 같다 */
export const WEEK_LINE_MIN = 10;
/** 홈 Hero '변동 없음' 기준(CAUSE_DISPLAY_MIN)과 같다 — 이보다 작으면 줄 없이 '뚜렷한 변화 원인이 없어요' */
const WEEK_NEGLIGIBLE = 10000;

/** 홈 Hero와 같은 KST 오늘(YYYY-MM-DD) — 날짜 직접 계산 금지(C69) */
export const weekToday = (): string => kstTodayString();

/** today − 7일 */
export function weekSinceDate(today: string): string {
  return new Date(Date.parse(`${today}T00:00:00Z`) - 7 * DAY_MS).toISOString().slice(0, 10);
}

/**
 * 휴면 복귀 폴백 시작일(4.92) — (sinceDate, 오늘] 구간 일별 기록이 2개 이상이면 가장 이른 기록일, 아니면 null.
 * 기록일은 스냅샷 저장일(시스템 값). 홈 7일 카드 막대와 같은 일별 기록을 쓴다(C65·C84)
 */
export function weekFallbackSince(daily: readonly { date: string }[], today: string): string | null {
  const since = weekSinceDate(today);
  const dates = daily.map((s) => s.date).filter((d) => d > since && d <= today).sort();
  return dates.length >= 2 ? dates[0] : null;
}

/** Hero 항목 키 → 주 탭 줄. 모르는 키는 기록 안 된 변화로 보내 합계 항등식을 지킨다 */
export function weekLineOf(key: AttributionDisplayItem["key"]): SettlementCauseKey {
  if (key === "price:stock" || key === "price:crypto") return "price";
  if (key === "price:realEstate" || key === "price:physical") return "valuation";
  if (key === "fx") return "fx";
  if (key === "dividend") return "dividend";
  if (key === "income" || key.startsWith("buy:") || key.startsWith("sell:")) return "income";
  if (key === "debt") return "loan";
  return "unrecorded"; // cash·deposit·unrecorded·price(레거시 통합 시세, O-3)
}

const WEEK_LINE_ORDER: SettlementCauseKey[] = ["price", "valuation", "fx", "dividend", "income", "loan", "unrecorded"];

/**
 * 10원 미만이라 숨긴 줄(줄마다 따로 반올림한 잔차 포함)의 합을 보이는 줄에 얹어 보이는 줄 합 = Hero 증감으로 맞춘다(#413, C150).
 * 얹는 줄 우선순위: ① 기록 안 된 변화(원래 잔차 줄) ② 시세·평가·환율(추정 값) 중 홈 Hero 항목과 같은 규칙(asset-report getAttributionItemsBase) —
 * 부호가 같은 줄 중 절대값 최대, 없으면 절대값 최대 ③ 그래도 없으면 순유입·대출. 배당 입금은 기록값이라 얹지 않는다.
 * 기록한 돈(순유입 100만 원)이 999,999원처럼 보이지 않게 ②를 먼저 본다. 얹을 줄이 없으면 그대로(제자리 수정)
 */
const WEEK_ABSORB_MARKET: readonly SettlementCauseKey[] = ["price", "valuation", "fx"];
function absorbHiddenRest(causes: SettlementCause[], deltaNet: number): void {
  const diff = deltaNet - causes.reduce((s, c) => s + c.amount, 0);
  if (diff === 0) return;
  const pick = (pool: SettlementCause[]): SettlementCause | undefined => {
    if (pool.length === 0) return undefined;
    const same = pool.filter((c) => (diff > 0 ? c.amount > 0 : c.amount < 0));
    return (same.length > 0 ? same : pool).reduce((b, c) => (Math.abs(c.amount) > Math.abs(b.amount) ? c : b));
  };
  const target = causes.find((c) => c.key === "unrecorded")
    ?? pick(causes.filter((c) => WEEK_ABSORB_MARKET.includes(c.key)))
    ?? pick(causes.filter((c) => c.key === "income" || c.key === "loan"));
  if (target) target.amount += diff;
}

/**
 * 6~7줄 합산(배당 입금 줄은 Hero 항목에 있거나 1만 미만 배당 몫이 있을 때). 각 줄 = 그룹 Hero 항목 원값 합(원 반올림), 기록 안 된 변화 = round(deltaNet) − 나머지 줄 합(1만 원 미만 잔차 흡수).
 * 10원 미만으로 숨긴 줄·반올림 잔차는 absorbHiddenRest로 보이는 줄에 얹어 보이는 줄 합 = round(deltaNet)(#413).
 * 1만 미만 배당(smallDividend, #399): 배당 입금 줄 = round(D), 현금 입금 항목(income)이 있으면 순유입 줄에서 같은 금액을 뺀다(부호 무관) — 항목이 없으면(1만 미만이라 빠짐) 항등식이 기록 안 된 변화에서 줄인다.
 * |round(deltaNet)| < 1만이면 줄 없이 빈 목록(CauseBlock이 '뚜렷한 변화 원인이 없어요'). 예측 = 그룹 항목 중 estimated 하나라도.
 */
export function mapWeekCauses(view: Pick<AttributionView, "attr" | "causes" | "smallDividend">): SettlementCauses {
  const deltaNet = Math.round(view.attr.deltaNet);
  const sum: Record<SettlementCauseKey, number> = { price: 0, valuation: 0, fx: 0, dividend: 0, income: 0, loan: 0, unrecorded: 0 };
  const est: Record<SettlementCauseKey, boolean> = { price: false, valuation: false, fx: false, dividend: false, income: false, loan: false, unrecorded: false };
  for (const c of view.causes) {
    const line = weekLineOf(c.key);
    sum[line] += c.amount;
    est[line] ||= !!c.estimated;
  }
  const rounded = { price: Math.round(sum.price), valuation: Math.round(sum.valuation), fx: Math.round(sum.fx), dividend: Math.round(sum.dividend), income: Math.round(sum.income), loan: Math.round(sum.loan) };
  const small = view.smallDividend !== undefined && !view.causes.some((c) => c.key === "dividend") ? Math.round(view.smallDividend) : 0;
  if (small >= WEEK_LINE_MIN) {
    rounded.dividend = small;
    // 현금 입금 항목(income)이 있으면 부호와 무관하게 그 안의 배당 몫을 뺀다(splitDividendItem rest = income − dividend와 같은 규칙, qa D-1: 출금과 함께면 순유입이 음수)
    if (view.causes.some((c) => c.key === "income")) rounded.income -= small;
  }
  const unrecorded = deltaNet - rounded.price - rounded.valuation - rounded.fx - rounded.dividend - rounded.income - rounded.loan;
  if (Math.abs(deltaNet) < WEEK_NEGLIGIBLE) return { causes: [], deltaNet, showUnrecordedHint: false };
  const amounts: Record<SettlementCauseKey, number> = { ...rounded, unrecorded };
  const causes: SettlementCause[] = WEEK_LINE_ORDER
    .map((key) => ({ key, amount: amounts[key], estimated: est[key] }))
    .filter((c) => Math.abs(c.amount) >= WEEK_LINE_MIN);
  absorbHiddenRest(causes, deltaNet);
  return { causes, deltaNet, showUnrecordedHint: false };
}

export type WeekHero =
  | { kind: "recent"; title: string; range: string }     // 7 ≤ D ≤ 9
  | { kind: "since"; title: string }                      // D < 7 또는 10 ≤ D ≤ 14
  | { kind: "insufficient"; title: string }               // D > 14(월 스냅샷 폴백 등)
  | { kind: "empty"; title: string };                     // 기록 없음

/** 비교 시작일(YYYY-MM-DD) — 시작일이 월 표기(YYYY-MM)면 실제 기록일(windowFrom). 마감 기록 목록의 시작 행 기준 */
export function weekStartDate(view: Pick<AttributionView, "attr">): string {
  const { attr } = view;
  return attr.fromDate.length >= 10 ? attr.fromDate : (attr.windowFrom ?? attr.fromDate);
}

/** 표기 판정(spec 5-2). D = today − 비교 시작일. 시작일이 월 표기(YYYY-MM)면 실제 기록일(windowFrom)을 쓴다 */
export function resolveWeekHero(view: AttributionView | null, today: string): WeekHero {
  if (!view) return { kind: "empty", title: "최근 7일" };
  const { attr } = view;
  const start = weekStartDate(view);
  const d = daysBetween(start, today);
  if (!Number.isFinite(d) || d > 14) return { kind: "insufficient", title: "최근 7일" };
  const md = formatAttributionDate(start);
  if (d >= 7 && d <= 9) return { kind: "recent", title: "최근 7일", range: `${md} → 오늘` };
  return { kind: "since", title: `${md} 이후` };
}

/** 주별 막대 한 점(5.191) — 7일 경계(오늘 − 7k)에서 가장 가까운 앞 기록 */
export interface WeekBarPoint { date: string; netAsset: number }

/**
 * 주별 막대의 지난 칸들(오래된 → 최근). k = 1..maxWeeks, 경계 = today − 7k, 그 경계 이하·7일 창 안((경계−7, 경계])의 가장 최근 기록.
 * 창 안 기록이 없으면 그 주는 건너뛴다(칸 없음). k = 1은 Hero 시작점(heroStart)이 있으면 그것을 쓴다(Hero·막대 같은 시작, C65).
 * 기록 = 30일 일별 원본 + 장기 아카이브(읽기만). 저장 0.
 */
export function buildWeekBarPoints(records: readonly WeekBarPoint[], today: string, heroStart: WeekBarPoint | null, maxWeeks = 8): WeekBarPoint[] {
  const sorted = [...records].sort((a, b) => a.date.localeCompare(b.date));
  const first = sorted[0]?.date;
  const out: WeekBarPoint[] = [];
  const shift = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) - n * DAY_MS).toISOString().slice(0, 10);
  for (let k = 1; k <= maxWeeks; k++) {
    const boundary = shift(7 * k);
    const lower = shift(7 * k + 7);
    if (k === 1 && heroStart) { out.push(heroStart); continue; }
    if (!first || first > boundary) break;
    let hit: WeekBarPoint | null = null;
    for (const r of sorted) if (r.date <= boundary && r.date > lower) hit = r;
    if (hit && !out.some((p) => p.date === hit!.date) && (out.length === 0 || hit.date < out[out.length - 1].date)) out.push(hit);
  }
  return out.reverse();
}

/** 앞 기록 후보(5.191 ui R2) — 30일 원본 밖(장기 아카이브·월 스냅숏) 값까지 본다. label은 상세 패널 `{label} 대비` */
export interface PrevRecord { date: string; netAsset: number; label: string }

/**
 * date보다 앞선 가장 최근 기록. 일별(원본·아카이브)은 날짜 그대로, 월 스냅숏은 기록일(date)이 있으면 그날,
 * 날짜 없는 레거시는 date보다 앞 달일 때만(`YYYY-MM 기록`). 읽기 전용, 없으면 null
 */
export function prevRecordBefore(
  date: string,
  daily: readonly { date: string; netAsset: number }[],
  monthly: readonly Pick<MonthlyAssetSnapshot, "month" | "date" | "netAsset">[],
): PrevRecord | null {
  const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
  let best: PrevRecord | null = null;
  const take = (c: PrevRecord) => { if (c.date < date && Number.isFinite(c.netAsset) && (!best || c.date > best.date)) best = c; };
  for (const r of daily) take({ date: r.date, netAsset: r.netAsset, label: `${md(r.date)} 기록` });
  for (const s of monthly) {
    if (s.date) take({ date: s.date, netAsset: s.netAsset, label: `${md(s.date)} 기록` });
    else if (s.month < date.slice(0, 7)) take({ date: `${s.month}-01`, netAsset: s.netAsset, label: `${s.month} 기록` });
  }
  return best;
}
