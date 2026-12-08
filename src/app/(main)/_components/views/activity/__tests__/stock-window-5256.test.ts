// 5.256 #565 — 자산 변화 › 주식 탭의 기간 창 = 전체 자산 탭이 고른 창(이름·구간·시작일·끝).
// tech-review 6절 대조표(12/1·12/8·12/11·월요일·1/1~1/10·1/11)를 날짜별 픽스처로 고정한다. 가정: 매일 접속해 기록이 있는 기기(일요일 행 없음).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { heroPct } from "@/lib/report/hero-cause-display";
import {
  formatSettlementPoint, pickSettlementMonth, resolveSettlementWindow, settlementHeroRange, settlementRangeLabel, settlementWindowName,
  SETTLEMENT_EMPTY_MESSAGE, SETTLEMENT_FIRST_MONTH_MESSAGE, type SettlementWindow,
} from "@/lib/report/settlement";
import { mdOf } from "@/lib/report/year-settlement";
import type { AssetData, DailyAssetSnapshot, MonthlyAssetSnapshot, YearlyNetAsset } from "@/types/asset";
import { computeAttributionView } from "../week-attribution";
import { DAY_EMPTY_MESSAGE, dayYesterday, resolveDayHero } from "../use-day-hero";
import { computeWeekView, WEEK_EMPTY_MESSAGE, WEEK_INSUFFICIENT_MESSAGE } from "../use-week-hero";
import { resolveWeekHero } from "../week-attribution";
import { resolveYearHero, YEARLY_ADD_MESSAGE, yearlyHeroNoCurrentYear, yearlyNoCurrentMessage } from "../use-year-hero";
import { buildYearSettlementModel, type YearSettlementModel } from "../year-settlement-block";
import { stockWindowFromDay, stockWindowFromMonth, stockWindowFromWeek, stockWindowFromYear, stockWindowTitle, type StockWindow } from "../use-stock-window";
import { baseData, snapOf, summaryOf } from "./week-fixtures";

const RATES = { USD: 1400, JPY: 900 };
const DAY = 86_400_000;
const shift = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const isSunday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() === 0;

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); });
afterEach(() => { vi.useRealTimers(); });
const at = (today: string) => vi.setSystemTime(new Date(`${today}T12:00:00+09:00`));

/** 매일 접속한 기기 — 최근 40일 일별(일요일 제외, 오늘 포함)·2025-12부터 월별(기록일 = 그 달 마지막 기록일)·연도별(2025·2026·올해) */
function device(today: string, opts: { dailyFrom?: string; monthlyFrom?: string; yearly?: YearlyNetAsset[] } = {}) {
  const assetData: AssetData = baseData();
  const days: string[] = [];
  for (let d = opts.dailyFrom ?? shift(today, -40); d <= today; d = shift(d, 1)) if (!isSunday(d)) days.push(d);
  const daily: DailyAssetSnapshot[] = days.map((date) => snapOf(assetData, RATES, date));
  const monthly: MonthlyAssetSnapshot[] = [];
  const firstMonth = opts.monthlyFrom ?? "2025-12";
  for (let m = firstMonth; m <= today.slice(0, 7); m = shift(`${m}-28`, 7).slice(0, 7)) {
    // 그 달 마지막 기록일(오늘 이하, 일요일 제외)
    let last = m === today.slice(0, 7) ? today : shift(`${shift(`${m}-28`, 7).slice(0, 7)}-01`, -1);
    while (isSunday(last)) last = shift(last, -1);
    if (last.slice(0, 7) !== m) continue;
    const { date, ...rest } = snapOf(assetData, RATES, last);
    monthly.push({ month: m, ...rest, date });
  }
  const summary = summaryOf(assetData, RATES);
  const net = (summary as unknown as { netAsset: number }).netAsset;
  const year = Number(today.slice(0, 4));
  const yearly = opts.yearly ?? [2025, 2026, year].filter((y, i, a) => a.indexOf(y) === i && y <= year).map((y) => ({ year: y, netAsset: y === year ? net : net - (year - y) * 10_000_000 }));
  return { assetData: { ...assetData, yearlyNetAssets: yearly }, daily, monthly, summary, net, today };
}
type Device = ReturnType<typeof device>;
const args = (d: Device) => ({ assetData: d.assetData, rates: RATES, summary: d.summary, daily: d.daily, monthly: d.monthly, exchangeHistory: {} });

/** 전체 자산 탭 Hero(이름·구간·배지) — 화면이 부르는 것과 같은 함수 */
function allTab(d: Device) {
  const { today } = d;
  const yesterday = dayYesterday(today);
  const dayHero = resolveDayHero(computeAttributionView({ ...args(d), sinceDate: yesterday }), yesterday, d.net);
  const weekView = computeWeekView(args(d), today);
  const weekHero = resolveWeekHero(weekView, today);
  const week = { hero: weekHero, decomposed: weekView && (weekHero.kind === "recent" || weekHero.kind === "since") ? weekView : null };
  const month = pickSettlementMonth(d.monthly, today);
  const w = resolveSettlementWindow(d.monthly, month, today, null);
  const model = buildYearSettlementModel({ ...args(d), today });
  const yearHero = resolveYearHero({ yearly: [...d.assetData.yearlyNetAssets].sort((a, b) => a.year - b.year), currentYear: Number(today.slice(0, 4)), model });
  return { dayHero, week, w, monthName: settlementWindowName(w, today), monthRange: settlementHeroRange(w, today), yearHero };
}
function stockTab(d: Device, a: ReturnType<typeof allTab>) {
  return {
    day: stockWindowFromDay(a.dayHero),
    week: stockWindowFromWeek(a.week),
    month: stockWindowFromMonth({ monthly: d.monthly, hasAssets: true, today: d.today, firstRecord: null }),
    year: stockWindowFromYear(a.yearHero, Number(d.today.slice(0, 4))),
  };
}
const ok = (w: StockWindow) => { if (w.kind !== "ok") throw new Error(`ok 기대: ${JSON.stringify(w)}`); return w; };
const line = (w: StockWindow) => { const o = ok(w); return `${stockWindowTitle(o)} · ${o.range ?? ""}${o.inProgress ? " [진행 중]" : ""} | ${o.from} → ${o.to ?? "지금"}`; };

describe("대조표 — 같은 날짜에 두 탭의 이름·구간·시작일·끝이 같다", () => {
  // [오늘, 일, 주, 월, 연] — 주식 탭 한 줄 = `이름 · 구간 [배지] | 시작일 → 끝`
  const table: [string, string, string, string, string][] = [
    ["2026-12-01",
      "오늘 주식 수익 · 어제 → 지금 | 2026-11-30 → 지금",
      "최근 7일 주식 수익 · 11/24 → 오늘 | 2026-11-24 → 지금",
      "11월 결산 주식 수익 · 10/31 → 11/30 | 2026-10-31 → 2026-11-30",
      "2026년 주식 수익 · 2025년 말 → 오늘 [진행 중] | 2025-12-31 → 지금"],
    ["2026-12-08",
      "오늘 주식 수익 · 어제 → 지금 | 2026-12-07 → 지금",
      "최근 7일 주식 수익 · 12/1 → 오늘 | 2026-12-01 → 지금",
      "11월 결산 주식 수익 · 10/31 → 11/30 | 2026-10-31 → 2026-11-30",
      "2026년 주식 수익 · 2025년 말 → 오늘 [진행 중] | 2025-12-31 → 지금"],
    ["2026-12-11",
      "오늘 주식 수익 · 어제 → 지금 | 2026-12-10 → 지금",
      "최근 7일 주식 수익 · 12/4 → 오늘 | 2026-12-04 → 지금",
      "12월 주식 수익 · 11/30 → 오늘 [진행 중] | 2026-11-30 → 지금",
      "2026년 주식 수익 · 2025년 말 → 오늘 [진행 중] | 2025-12-31 → 지금"],
    ["2026-12-14", // 월요일 — 일요일 행이 없어 토요일 기록부터
      "오늘 주식 수익 · 12/12 기록 → 지금 | 2026-12-12 → 지금",
      "최근 7일 주식 수익 · 12/7 → 오늘 | 2026-12-07 → 지금",
      "12월 주식 수익 · 11/30 → 오늘 [진행 중] | 2026-11-30 → 지금",
      "2026년 주식 수익 · 2025년 말 → 오늘 [진행 중] | 2025-12-31 → 지금"],
    ["2027-01-01", // 1/1~1/10: 월 = 지난달 결산, 연 = 지난해 결산(배지 없음)
      "오늘 주식 수익 · 어제 → 지금 | 2026-12-31 → 지금",
      "최근 7일 주식 수익 · 12/25 → 오늘 | 2026-12-25 → 지금",
      "26년 12월 결산 주식 수익 · 11/30 → 12/31 | 2026-11-30 → 2026-12-31",
      "2026년 결산 주식 수익 · 2025년 말 → 2026년 말 | 2025-12-31 → 2026-12-31"],
    ["2027-01-09",
      "오늘 주식 수익 · 어제 → 지금 | 2027-01-08 → 지금",
      "최근 7일 주식 수익 · 1/2 → 오늘 | 2027-01-02 → 지금",
      "26년 12월 결산 주식 수익 · 11/30 → 12/31 | 2026-11-30 → 2026-12-31",
      "2026년 결산 주식 수익 · 2025년 말 → 2026년 말 | 2025-12-31 → 2026-12-31"],
    ["2027-01-11", // 월요일
      "오늘 주식 수익 · 1/9 기록 → 지금 | 2027-01-09 → 지금",
      "최근 7일 주식 수익 · 1/4 → 오늘 | 2027-01-04 → 지금",
      "1월 주식 수익 · 12/31 → 오늘 [진행 중] | 2026-12-31 → 지금",
      "2027년 주식 수익 · 2026년 말 → 오늘 [진행 중] | 2026-12-31 → 지금"],
  ];

  it.each(table)("%s", (today, day, week, month, year) => {
    at(today);
    const d = device(today);
    const a = allTab(d);
    const s = stockTab(d, a);
    expect([line(s.day), line(s.week), line(s.month), line(s.year)]).toEqual([day, week, month, year]);

    // 전체 자산 탭과 글자까지 같은 이름·구간·배지, 같은 시작일
    if (a.dayHero.kind !== "ok") throw new Error("일 ok 기대");
    expect(ok(s.day)).toMatchObject({ name: a.dayHero.title, range: a.dayHero.range, from: a.dayHero.startDate, to: null, inProgress: false });
    if (a.week.hero.kind !== "recent") throw new Error("주 recent 기대");
    expect(ok(s.week)).toMatchObject({ name: a.week.hero.title, range: a.week.hero.range, to: null });
    expect(ok(s.month)).toMatchObject({ name: a.monthName.name, inProgress: a.monthName.inProgress, range: a.monthRange, from: a.w.startDate, to: a.w.end ? a.w.endDate : null });
    expect(ok(s.year)).toMatchObject({ name: a.yearHero.title, range: a.yearHero.range, inProgress: a.yearHero.inProgress, from: a.yearHero.fromDate, to: a.yearHero.toDate });
  });
});

describe("공통 변형 — 전체 자산 탭 상태를 그대로 따른다", () => {
  it("주: 기록이 3일뿐이면 `M/D 이후`(구간 없음)", () => {
    at("2026-12-08");
    const d = device("2026-12-08", { dailyFrom: "2026-12-05", monthlyFrom: "2026-12" });
    const a = allTab(d);
    expect(a.week.hero).toEqual({ kind: "since", title: "12/5 이후" });
    expect(line(stockWindowFromWeek(a.week))).toBe("12/5 이후 주식 수익 ·  | 2026-12-05 → 지금");
  });

  it("주: 비교 시작이 14일보다 앞이고 이번 주 기록이 1건뿐이면 부족 문구", () => {
    at("2026-12-08");
    const d = device("2026-12-08", { dailyFrom: "2026-12-08", monthlyFrom: "2026-10" });
    d.monthly = d.monthly.filter((m) => m.month === "2026-10"); // 10/31 기록만
    const a = allTab(d);
    expect(a.week.hero.kind).toBe("insufficient");
    expect(stockWindowFromWeek(a.week)).toEqual({ kind: "none", name: "최근 7일", message: WEEK_INSUFFICIENT_MESSAGE });
  });

  it("일·주: 비교할 기록이 없으면 전체 탭과 같은 빈 문구", () => {
    expect(stockWindowFromDay({ kind: "empty" })).toEqual({ kind: "none", name: "오늘", message: DAY_EMPTY_MESSAGE });
    expect(stockWindowFromWeek({ hero: resolveWeekHero(null, "2026-12-08"), decomposed: null })).toEqual({ kind: "none", name: "최근 7일", message: WEEK_EMPTY_MESSAGE });
  });

  it("월: 기록 없음·보유 자산 없음 → 빈 문구, 첫 달 → `다음 달부터 결산이 열려요`", () => {
    at("2026-12-08");
    expect(stockWindowFromMonth({ monthly: [], hasAssets: true, today: "2026-12-08", firstRecord: null })).toEqual({ kind: "none", name: "12월", message: SETTLEMENT_EMPTY_MESSAGE });
    const d = device("2026-12-08", { monthlyFrom: "2026-12" });
    expect(stockWindowFromMonth({ monthly: d.monthly, hasAssets: false, today: "2026-12-08", firstRecord: null }).kind).toBe("none");
    expect(stockWindowFromMonth({ monthly: d.monthly, hasAssets: true, today: "2026-12-08", firstRecord: null })).toEqual({ kind: "none", name: "12월", message: SETTLEMENT_FIRST_MONTH_MESSAGE });
  });

  it("월: 1~10일이어도 지난달 기록이 21일 전이면 이번 달 진행 중, 25일 이상 벌어진 range도 날짜 그대로", () => {
    at("2026-12-08");
    const d = device("2026-12-08");
    const nov = d.monthly.find((m) => m.month === "2026-11")!;
    nov.date = "2026-11-12";
    const s = stockWindowFromMonth({ monthly: d.monthly, hasAssets: true, today: "2026-12-08", firstRecord: null });
    expect(line(s)).toBe("12월 주식 수익 · 11/12 → 오늘 [진행 중] | 2026-11-12 → 지금");
  });

  it("월: 날짜 없는 옛 기록은 `YYYY-MM 기록` 표기 그대로, 종가 조회일은 그 달 말일(전체 탭 계산과 같은 폴백)", () => {
    at("2026-12-11");
    const d = device("2026-12-11");
    const nov = d.monthly.find((m) => m.month === "2026-11")!;
    delete nov.date;
    const s = stockWindowFromMonth({ monthly: d.monthly, hasAssets: true, today: "2026-12-11", firstRecord: null });
    expect(line(s)).toBe("12월 주식 수익 · 2026-11 기록 → 오늘 [진행 중] | 2026-11-30 → 지금");
  });

  it("연: 연도 항목이 올해뿐이고 시작점 기록이 7일 미만이면 `작년 말 순자산…` 안내, 올해 항목이 없으면 `올해 순자산이 기록되면…`", () => {
    at("2026-12-08");
    const d = device("2026-12-08", { dailyFrom: "2026-12-05", monthlyFrom: "2026-12", yearly: [{ year: 2026, netAsset: 1 }] });
    expect(stockWindowFromYear(allTab(d).yearHero, 2026)).toEqual({ kind: "none", name: "2026년", message: YEARLY_ADD_MESSAGE });
    const n = device("2026-12-08", { yearly: [{ year: 2025, netAsset: 1 }] });
    expect(stockWindowFromYear(allTab(n).yearHero, 2026)).toEqual({ kind: "none", name: "2026년", message: yearlyNoCurrentMessage(2025) });
  });

  it("연: 첫 해(직전 해 값 없음)는 시작 기록일부터 `M/D → 오늘`", () => {
    at("2026-12-08");
    const d = device("2026-12-08", { monthlyFrom: "2026-09", yearly: [{ year: 2026, netAsset: 0 }] });
    d.assetData.yearlyNetAssets[0].netAsset = d.net;
    const a = allTab(d);
    expect(a.yearHero.firstYear).not.toBeNull();
    expect(line(stockWindowFromYear(a.yearHero, 2026))).toBe("2026년 주식 수익 · 9/30 → 오늘 [진행 중] | 2026-09-30 → 지금");
  });
});

// ── 리팩터 회귀: 전체 자산 탭 출력 불변 ─────────────────────────────

/** 옮기기 전 settlement-view.tsx 52행의 인라인 식(v5.253) */
const legacyMonthRange = (w: SettlementWindow, today: string) =>
  w.kind === "first_month" ? undefined : w.end === null || w.endDate === today ? `${formatSettlementPoint(w.startDate, w.startLegacy ? w.start?.month : undefined)} → 오늘` : settlementRangeLabel(w);

/** 옮기기 전 net-asset-chart.tsx 334~405행(v5.253) 그대로 */
function legacyYearHero(allYearlyData: YearlyNetAsset[], currentYear: number, model: YearSettlementModel | null) {
  let diff: number | null = null;
  let diffPct: number | null = null;
  let heroTitle = "";
  let heroRange: string | undefined;
  let heroInProgress = false;
  let heroStart: number | undefined;
  let heroEnd: number | undefined;
  let heroPrevYear: number | null = null;
  let heroPrev: YearlyNetAsset | null = null;
  const yearlyNoCurrent = yearlyHeroNoCurrentYear(allYearlyData.at(-1)?.year, currentYear);
  const lastIdx = allYearlyData.length - 1;
  const latest = lastIdx >= 0 ? allYearlyData[lastIdx] : null;
  const prev = lastIdx >= 1 && !yearlyNoCurrent ? allYearlyData[lastIdx - 1] : null;
  diff = (latest && prev) ? latest.netAsset - prev.netAsset : null;
  diffPct = diff !== null && prev ? heroPct(diff, prev.netAsset) : null;
  heroTitle = prev && latest ? `${latest.year}년` : "전년 대비";
  heroRange = prev ? `${prev.year}년 말 → 오늘` : undefined;
  heroInProgress = !!prev;
  heroPrevYear = prev ? prev.year : null;
  heroPrev = prev;
  heroStart = prev?.netAsset;
  heroEnd = latest?.netAsset;
  const openModel = model && !model.target.closed && allYearlyData.at(-1)?.year === model.target.year ? model : null;
  const firstYear = openModel?.firstStart && heroPrevYear === null ? openModel : null;
  if (firstYear) {
    heroTitle = `${firstYear.target.year}년`;
    heroRange = `${mdOf(firstYear.firstStart!)} → 오늘`;
    heroInProgress = true;
    heroStart = firstYear.heroStart;
    heroEnd = firstYear.target.end.netAsset;
    diff = heroEnd - heroStart;
    diffPct = heroPct(diff, heroStart);
  }
  const closedModel = model?.target.closed ? model : null;
  if (closedModel) {
    const t = closedModel.target;
    heroTitle = `${t.year}년 결산`;
    heroRange = t.start ? `${t.start.year}년 말 → ${t.year}년 말` : closedModel.firstStart ? `${mdOf(closedModel.firstStart)} → ${t.year}년 말` : undefined;
    heroInProgress = false;
    heroStart = closedModel.heroStart;
    heroEnd = t.end.netAsset;
    diff = closedModel.total;
    diffPct = heroPct(diff, heroStart);
    heroPrev = t.end;
  }
  const yearModel = closedModel ?? firstYear ?? (openModel && heroPrevYear !== null && openModel.target.start?.year === heroPrevYear ? openModel : null);
  const yearFrom = closedModel
    ? (closedModel.target.start ? String(closedModel.target.start.year) : closedModel.firstStart)
    : firstYear ? firstYear.firstStart : heroPrevYear !== null ? String(heroPrevYear) : null;
  return { title: heroTitle, range: heroRange, inProgress: heroInProgress, diff, pct: diffPct, start: heroStart, end: heroEnd, prevYear: heroPrevYear, prev: heroPrev, noCurrent: yearlyNoCurrent, latestYear: allYearlyData.at(-1)?.year ?? null, firstYear, closedModel, yearModel, replaceFrom: yearFrom };
}

describe("리팩터 회귀 — 전체 자산 탭 월·연 Hero 출력은 옮기기 전과 같다", () => {
  const cases: [string, Parameters<typeof device>[1]?][] = [
    ["2026-12-01"], ["2026-12-08"], ["2026-12-11"], ["2026-12-14"], ["2027-01-01"], ["2027-01-10"], ["2027-01-11"],
    ["2026-12-08", { monthlyFrom: "2026-09", yearly: [{ year: 2026, netAsset: 5 }] }],        // 첫 해
    ["2026-12-08", { yearly: [{ year: 2025, netAsset: 1 }] }],                                  // 올해 항목 없음
    ["2026-12-08", { yearly: [] }],                                                             // 연도 항목 없음
    ["2026-12-08", { yearly: [{ year: 2023, netAsset: 3 }, { year: 2026, netAsset: 9 }] }],    // 건너뛴 해
    ["2027-01-05", { monthlyFrom: "2026-09", yearly: [{ year: 2026, netAsset: 5 }, { year: 2027, netAsset: 6 }] }], // 1월 초 + 첫 해 결산
    ["2026-12-08", { monthlyFrom: "2026-12" }],                                                 // 월 첫 달
  ];
  it.each(cases)("%s %j", (today, opts) => {
    at(today);
    const d = device(today, opts);
    const month = pickSettlementMonth(d.monthly, today);
    for (const m of [month, today.slice(0, 7), "2026-11", "2026-10"]) {
      const w = resolveSettlementWindow(d.monthly, m, today, null);
      expect(settlementHeroRange(w, today)).toBe(legacyMonthRange(w, today));
    }
    const yearly = [...d.assetData.yearlyNetAssets].sort((a, b) => a.year - b.year);
    const year = Number(today.slice(0, 4));
    for (const model of [buildYearSettlementModel({ ...args(d), today }), null]) {
      const { fromDate: _f, toDate: _t, ...hero } = resolveYearHero({ yearly, currentYear: year, model });
      expect(hero).toEqual(legacyYearHero(yearly, year, model));
    }
  });
});
