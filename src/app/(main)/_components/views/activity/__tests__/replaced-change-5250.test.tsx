// 5.250(#545) — 복원·불러오기로 상태를 통째로 바꾼 구간은 성과 › 자산 변화(일·주·월·연)·허브 행도 증감·원인을 그리지 않는다(순자산 숫자 유지).
// 판정은 #542와 같은 보관 항목(restore·import) 날짜 — 구간 (시작 기록, 끝] 안에 있을 때만. 구간 밖·바꾸기 없음은 종전 표시 그대로.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { MonthlyAssetSnapshot } from "@/types/asset";
import { NOW_ISO, RICH_STEPS, buildScenario, type Scenario } from "./week-fixtures";

const h = vi.hoisted(() => ({ sc: null as null | Scenario, dates: [] as string[] }));
vi.mock("@/hooks/use-replace-dates", () => ({ useReplaceDates: () => h.dates }));
vi.mock("@/contexts/asset-data-context", async (orig) => ({
  ...(await orig<typeof import("@/contexts/asset-data-context")>()),
  useAssetData: () => ({
    assetData: h.sc!.assetData, exchangeRates: h.sc!.rates, snapshotVersion: 1, previousVisitDate: null, getAssetSummary: () => h.sc!.summary,
  }),
}));
vi.mock("@/lib/asset/snapshot-storage", async (orig) => ({
  ...(await orig<typeof import("@/lib/asset/snapshot-storage")>()),
  readDailySnapshots: () => h.sc!.daily,
  readMonthlySnapshots: () => h.sc!.monthly,
}));
vi.mock("@/lib/finance/profit-utils", async (orig) => ({
  ...(await orig<typeof import("@/lib/finance/profit-utils")>()),
  readExchangeHistory: () => h.sc!.exchangeHistory,
}));
vi.mock("@/lib/analytics/ga", async (orig) => ({ ...(await orig<typeof import("@/lib/analytics/ga")>()), track: () => {} }));
vi.mock("@/app/(main)/_components/layout/navigation/navigation-context", async (orig) => ({
  ...(await orig<typeof import("@/app/(main)/_components/layout/navigation/navigation-context")>()),
  useAssetNavigation: () => ({ navigate: () => {} }),
}));
vi.mock("../../../layout/ui/new-chip", () => ({ NewChip: () => null, useNewSpot: () => null }));

import { getReplaceDates, replaceDatesOf, replacedWithin, __resetStorageGuardsForTest, preserveLocalRawBeforeReplace, readArchivedRaw, restoreArchivedEntry, saveAssetData } from "@/lib/asset/asset-storage";
import { kstTodayString } from "@/lib/asset/import-inherit";
import { cashItem, emptyData, g, memoryStorage } from "@/lib/__tests__/physical-fixtures";
import { buildMonthlyLog } from "@/lib/report/monthly-log";
import { WeekList } from "../asset-change-view";
import { ChangeHero, settlementReplaced } from "../change-hero";
import { HubChangeRows } from "../hub-change-rows";
import { buildMonthlyBars, MonthlyLogBlock } from "../monthly-log-block";
import { buildYearBars } from "../net-asset-chart";
import { PeriodBars, type PeriodBar } from "../period-bars";
import { SettlementView } from "../settlement-view";
import { useDayHero } from "../use-day-hero";
import { useWeekHero } from "../use-week-hero";
import { weekStartDate } from "../week-attribution";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(NOW_ISO)); // KST 2026-11-12
  g.window = Object.assign(globalThis, { dispatchEvent: () => true }) as never;
  g.localStorage = memoryStorage();
  h.dates = []; h.sc = buildScenario(RICH_STEPS);
});
afterEach(() => { vi.useRealTimers(); __resetStorageGuardsForTest(); delete g.window; delete g.localStorage; });

describe("replacedWithin — 구간 (from, to] 판정", () => {
  it("일 단위: 시작일 뒤 ~ 끝일까지만", () => {
    const d = ["2026-12-06"];
    expect(replacedWithin(d, "2026-12-05")).toBe(true);
    expect(replacedWithin(d, "2026-12-06")).toBe(false); // 시작 기록에 이미 반영
    expect(replacedWithin(d, "2026-12-01", "2026-12-06")).toBe(true);
    expect(replacedWithin(d, "2026-12-01", "2026-12-05")).toBe(false); // 구간이 끝난 뒤의 바꾸기
    expect(replacedWithin([], "2026-12-01")).toBe(false);
  });
  it("월·연 단위(막대 id)도 같은 식", () => {
    const d = ["2026-12-06"];
    expect(replacedWithin(d, "2026-11", "2026-12")).toBe(true);
    expect(replacedWithin(d, "2026-12", "2027-01")).toBe(false);
    expect(replacedWithin(d, "2026-10", "2026-11")).toBe(false);
    expect(replacedWithin(d, "2025", "2026")).toBe(true);
    expect(replacedWithin(d, "2026", "2027")).toBe(false);
    expect(replacedWithin(d, "2024", "2025")).toBe(false);
  });
  it("실제 복원 경로가 남긴 보관 항목 → 오늘 날짜 1건, 동기화 보관은 제외", () => {
    vi.useRealTimers();
    const setCash = (list: [string, number][]) => saveAssetData({ ...emptyData(), cash: list.map(([id, b]) => cashItem(id, b)) });
    setCash([["a", 100], ["b", 200]]);
    expect(preserveLocalRawBeforeReplace("risk", "sync-remove")).toBe(true);
    expect(getReplaceDates()).toEqual([]);
    const at = readArchivedRaw()[0].at;
    setCash([["a", 100]]);
    expect(restoreArchivedEntry(at).ok).toBe(true);
    expect(getReplaceDates()).toEqual([kstTodayString()]);
    expect(replaceDatesOf([{ at: "2026-12-06T15:00:00.000Z", reason: "import" }, { at: "x", reason: "restore" }, { at: "2026-12-06T03:00:00.000Z", reason: "connect" }])).toEqual(["2026-12-07"]);
    // 5.251(#548): 공유 받기(share)는 통째 교체라 날짜에 포함
    expect(replaceDatesOf([{ at: "2026-12-06T03:00:00.000Z", reason: "share" }, { at: "2026-12-06T03:00:00.000Z", reason: "sync-remove" }])).toEqual(["2026-12-06"]);
  });
});

describe("공용 부품", () => {
  it("ChangeHero: replaced면 증감 줄 없이 끝 순자산만, 아니면 종전", () => {
    const hero = (replaced?: boolean) => renderToStaticMarkup(<ChangeHero title="오늘" range="어제 → 지금" delta={-400_000_000} pct={-81.8} start={488_804_400} end={88_804_400} replaced={replaced} />);
    expect(hero()).toContain("change-hero-delta");
    const r = hero(true);
    expect(r).not.toContain("change-hero-delta");
    expect(r).not.toContain("400,000,000");
    expect(r).toMatch(/data-testid="change-hero-end" data-value="88804400"/);
    expect(r).toContain("오늘");
  });
  it("PeriodBars: 바꾼 칸만 `—`·증감 없음, 다른 칸은 그대로", () => {
    const bars: PeriodBar[] = [
      { id: "a", label: "12/4", net: 480_000_000, diff: null, name: "12/4 기록", ariaName: "12/4" },
      { id: "b", label: "12/5", net: 488_000_000, diff: 8_000_000, name: "12/5 기록", vsLabel: "12/4 기록 대비", ariaName: "12/5" },
      { id: "c", label: "12/6", net: 88_000_000, diff: -400_000_000, name: "12/6 기록", vsLabel: "12/5 기록 대비", ariaName: "12/6", replaced: true },
    ];
    const html = (sel: string) => renderToStaticMarkup(<PeriodBars period="day" title="일별 기록" hint="h" bars={bars} selectedId={sel} onSelect={() => {}} />);
    const c = html("c");
    expect(c).toMatch(/data-testid="period-bar-label-c"[^>]*>—</);
    expect(c).not.toContain("-400000000");
    expect(c).not.toContain("period-detail-diff");
    expect(c).not.toContain("12/5 기록 대비");
    expect(c).toMatch(/aria-label="12\/6, 순자산 88,000,000원"/);
    expect(c).toContain('data-diff="8000000"'); // 앞 칸 증감은 그대로
    expect(c).toMatch(/data-testid="period-detail-net" data-value="88000000"/);
    const b = html("b");
    expect(b).toContain("period-detail-diff");
    expect(b).toContain("12/4 기록 대비");
  });
  it("연도별 막대: 바꾼 해 칸만 표식(그 전·후 해는 종전, 바꾸기 없으면 필드 없음)", () => {
    const items = [{ year: 2024, netAsset: 3, note: "" }, { year: 2025, netAsset: 5, note: "" }, { year: 2026, netAsset: 1, note: "" }, { year: 2027, netAsset: 2, note: "" }];
    const bars = buildYearBars(items, 2027, null, ["2026-12-06"]);
    expect(bars.map((b) => !!b.replaced)).toEqual([false, false, true, false]);
    expect(buildYearBars(items, 2027, null)).toEqual(buildYearBars(items, 2027, null, []));
    expect(buildYearBars(items, 2027, null).every((b) => !("replaced" in b))).toBe(true);
  });
});

describe("주 탭·허브 `최근 7일` 행(실제 useWeekHero)", () => {
  const start = () => { let s = ""; function P() { const v = useWeekHero(); s = weekStartDate(v.decomposed!); return null; } renderToStaticMarkup(<P />); return s; };
  const week = () => renderToStaticMarkup(<WeekList />);
  const hub = () => renderToStaticMarkup(<HubChangeRows monthlyCount={3} />);

  it("바꾸기 없음·비교 시작일 당일 이전의 바꾸기: 증감·원인·허브 값 종전대로", () => {
    const base = week();
    expect(base).toContain("change-hero-delta");
    expect(base).toContain('data-testid="cause-bars"');
    expect(hub()).toMatch(/data-testid="hub-row-week-value" data-value="-?\d+"/);
    h.dates = [start(), "2026-10-01"];
    expect(week()).toBe(base);
    expect(hub()).toMatch(/data-testid="hub-row-week-value" data-value="-?\d+"/);
  });
  it("비교 시작 뒤에 바꿨으면: Hero 증감·원인 줄 없음, 끝 순자산 유지, 오늘 칸 `—`, 허브 값 `—`", () => {
    h.dates = ["2026-11-10"];
    const html = week();
    expect(html).not.toContain("change-hero-delta");
    expect(html).not.toContain('data-testid="cause-bars"');
    expect(html).toContain("change-hero-end");
    expect(html).toContain("week-title");
    expect(html).toMatch(/data-testid="period-bar-today"[^>]*data-replaced/);
    expect(html).toMatch(/data-testid="period-bar-label-today"[^>]*>—</);
    const hb = hub();
    expect(hb).toMatch(/data-testid="hub-row-week-value">—</);
    expect(hb).toContain("hub-row-week-name");
  });
});

describe("일 탭 Hero(실제 useDayHero)", () => {
  type Ok = Extract<ReturnType<typeof useDayHero>, { kind: "ok" }>;
  const day = (): Ok => {
    const box: { v?: ReturnType<typeof useDayHero> } = {};
    function P() { box.v = useDayHero(true); return null; }
    renderToStaticMarkup(<P />);
    expect(box.v?.kind).toBe("ok");
    return box.v as Ok;
  };
  it("어제 기록 뒤(오늘) 바꿨으면 replaced, 어제 이전의 바꾸기·바꾸기 없음은 아님", () => {
    const base = day();
    expect(base.replaced).toBeUndefined();
    h.dates = [base.startDate];
    expect(day().replaced).toBeUndefined();
    h.dates = ["2026-11-12"];
    const r = day();
    expect(r.replaced).toBe(true);
    expect(r.delta).toBe(base.delta); // 계산값은 그대로 — 표시만 숨긴다
  });
});

describe("월 탭 결산·월별 기록·허브 카드 판정", () => {
  const snap = (month: string, date: string, netAsset: number, re = 0): MonthlyAssetSnapshot => ({
    month, date, netAsset, financialAsset: netAsset - re, breakdown: { realEstate: re, stocks: 0, crypto: 0, cash: netAsset - re, loans: 0, tenantDeposit: 0 },
  });
  const monthly = [snap("2026-09", "2026-09-28", 480_000_000, 400_000_000), snap("2026-10", "2026-10-28", 88_000_000)];
  const settle = (m: string) => renderToStaticMarkup(<SettlementView initialMonth={m} source="menu" />);
  beforeEach(() => { h.sc = { ...h.sc!, monthly } as Scenario; });

  it("settlementReplaced: 시작 기록 뒤 ~ 끝 기록까지만(진행 중은 지금까지)", () => {
    const closed = { start: monthly[0], end: monthly[1], startDate: "2026-09-28", endDate: "2026-10-28" };
    expect(settlementReplaced(["2026-10-15"], closed)).toBe(true);
    expect(settlementReplaced(["2026-09-28"], closed)).toBe(false);
    expect(settlementReplaced(["2026-11-03"], closed)).toBe(false);
    const open = { start: monthly[1], end: null, startDate: "2026-10-28", endDate: "2026-11-12" };
    expect(settlementReplaced(["2026-11-03"], open)).toBe(true);
    expect(settlementReplaced(["2026-10-15"], open)).toBe(false);
    expect(settlementReplaced(["2026-11-03"], { start: null, end: null, startDate: null, endDate: "2026-11-12" })).toBe(false);
    // 날짜 없는 레거시 시작 기록은 달 단위로
    expect(settlementReplaced(["2026-10-15"], { start: { ...monthly[0], date: undefined }, end: monthly[1], startDate: null, endDate: "2026-10-28" })).toBe(true);
  });
  it("10월 결산: 구간 안 바꾸기면 Hero 증감·원인·구성·AI 행 숨김, 10월 칸 `—`. 구간 밖이면 종전", () => {
    const base = settle("2026-10");
    expect(base).toContain("change-hero-delta");
    expect(base).toContain('data-testid="cause-bars"');
    expect(base).toContain("ai-ask-row");
    expect(base).toContain("composition-block");
    h.dates = ["2026-11-03"]; // 10월 구간이 끝난 뒤
    const after = settle("2026-10");
    expect(after).toContain("change-hero-delta");
    expect(after).toContain("ai-ask-row");
    expect(after).toMatch(/data-testid="period-bar-2026-10"[^>]*data-diff="-392000000"/);

    h.dates = ["2026-10-15"];
    const r = settle("2026-10");
    expect(r).not.toContain("change-hero-delta");
    expect(r).not.toContain('data-testid="cause-bars"');
    expect(r).not.toContain("ai-ask-row");
    expect(r).not.toContain("composition-block");
    expect(r).toContain("settlement-title");
    expect(r).toMatch(/data-testid="change-hero-end" data-value="88000000"/);
    expect(r).toMatch(/data-testid="period-bar-label-2026-10"[^>]*>—</);
    expect(r).not.toContain("-392000000");
  });
  it("월별 막대·종류별 변화: 바꾼 달만 숨기고 다음 달은 종전", () => {
    const TODAY = "2026-11-12";
    const live = { breakdown: { realEstate: 0, stocks: 0, crypto: 0, cash: 90_000_000, loans: 0, tenantDeposit: 0, physical: 0 }, netAsset: 90_000_000 };
    const log = buildMonthlyLog(monthly, TODAY, live);
    const bars = buildMonthlyBars(log, TODAY, monthly, null, ["2026-10-15"]);
    expect(bars.map((b) => [b.id, !!b.replaced])).toEqual([["2026-09", false], ["2026-10", true], ["2026-11", false]]);
    expect(buildMonthlyBars(log, TODAY, monthly, null)).toEqual(buildMonthlyBars(log, TODAY, monthly));
    const block = (m: string, dates?: string[]) => renderToStaticMarkup(<MonthlyLogBlock log={log} today={TODAY} month={m} onSelect={() => {}} monthly={monthly} replaceDates={dates} />);
    expect(block("2026-10")).toContain("period-detail-diff");
    const oct = block("2026-10", ["2026-10-15"]);
    expect(oct).not.toContain("period-detail-diff");
    expect(oct).toMatch(/data-testid="period-bar-label-2026-10"[^>]*>—</);
    expect(block("2026-11", ["2026-10-15"])).toContain("period-detail-diff");
  });
});
