// #534(5.247) M2 전수(C209/C210) — 보류 항목이 있으면 기간 증감·원인·기록 대비 증감을 그리는 모든 화면이 숨기고(순자산 숫자는 유지),
// 보류 0이면 main과 같다. 판정은 asset-storage.hasHeldItems 한 함수.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { STORAGE_KEYS } from "@/lib/local-storage";
import { cashItem, emptyData, g, memoryStorage } from "@/lib/__tests__/physical-fixtures";

vi.mock("@/app/(main)/_components/layout/navigation/navigation-context", () => ({
  useAssetNavigation: () => ({ navigate: () => {} }),
}));
vi.mock("../use-week-hero", async (orig) => ({
  ...(await orig<typeof import("../use-week-hero")>()),
  useWeekHero: () => ({ hero: { kind: "recent", title: "최근 7일", range: "" }, delta: 5_000_000 }),
}));
vi.mock("../../../layout/ui/new-chip", () => ({ NewChip: () => null, useNewSpot: () => null }));

import { PeriodBars, type PeriodBar } from "../period-bars";
import { HubChangeRows } from "../hub-change-rows";
import { NetworthBenchmarkBlock } from "../networth-benchmark-block";
import { CompositionBlock } from "../composition-block";
import { MonthlyLogBlock } from "../monthly-log-block";
import { NetAssetSummaryBox } from "../../home/dashboard";
import { buildMonthlyLog } from "@/lib/report/monthly-log";
import type { MonthlyAssetSnapshot } from "@/types/asset";

const MAIN = STORAGE_KEYS.assetData;
const hold = () => localStorage.setItem(MAIN, JSON.stringify({ ...emptyData(), cash: [cashItem("c1", 1)], realEstate: [{ id: "r1", type: "hotel" }] }));
const clean = () => localStorage.setItem(MAIN, JSON.stringify({ ...emptyData(), cash: [cashItem("c1", 1)] }));

beforeEach(() => { g.window = Object.assign(globalThis, { dispatchEvent: () => true }) as never; g.localStorage = memoryStorage(); });
afterEach(() => { delete g.window; delete g.localStorage; });

const bars: PeriodBar[] = [
  { id: "a", label: "11/23", net: 500_000_000, diff: null, name: "11/23 기록", ariaName: "11/23" },
  { id: "b", label: "11/30", net: 100_000_000, diff: -400_000_000, name: "11/30 기록", vsLabel: "11/23 기록 대비", ariaName: "11/30", current: true },
];
const pb = () => renderToStaticMarkup(<PeriodBars period="week" title="주별" hint="h" bars={bars} selectedId="b" onSelect={() => {}} />);

describe("period-bars(일·주·월·연 공용)", () => {
  it("보류 0 = main과 같다: 막대 위 증감·범례·상세 증감 표시", () => {
    clean();
    const h = pb();
    expect(h).toContain("period-bar-label-b");
    expect(h).toContain("앞 기록 대비");
    expect(h).toContain("period-detail-diff");
  });
  it("보류 ≥1: 막대 높이·순자산 숫자만 남기고 증감 숫자·범례·상세 증감·기록 대비 줄 숨김", () => {
    hold();
    const h = pb();
    expect(h).not.toContain("period-bar-label-");
    expect(h).not.toContain("data-diff");
    expect(h).not.toContain("앞 기록 대비");
    expect(h).not.toContain("period-detail-diff");
    expect(h).not.toContain("기록 대비");
    expect(h).not.toContain("첫 기록");
    expect(h).toContain("period-detail-net");
    expect(h).toContain("높이 = 순자산");
  });
});

describe("성과 허브 `최근 7일` 행", () => {
  it("보류 0: 증감 값, 보류 ≥1: 값 `—`(행 이름 유지, data-value 없음)", () => {
    clean();
    expect(renderToStaticMarkup(<HubChangeRows monthlyCount={4} />)).toContain("data-value=\"5000000\"");
    hold();
    const h = renderToStaticMarkup(<HubChangeRows monthlyCount={4} />);
    expect(h).not.toContain("5000000");
    expect(h).toMatch(/data-testid="hub-row-week-value">—</);
    expect(h).toContain("hub-row-week-name");
  });
});

describe("월별 기록 막대(종류별 변화 포함)", () => {
  const TODAY = "2026-11-05";
  const monthly: MonthlyAssetSnapshot[] = [
    { month: "2026-08", date: "2026-08-28", netAsset: 410_000_000, financialAsset: 0, breakdown: { realEstate: 600_000_000, stocks: 30_000_000, crypto: 0, cash: 5_000, loans: 220_005_000, tenantDeposit: 0 } },
    { month: "2026-10", date: "2026-10-28", netAsset: 420_000_000, financialAsset: 0, breakdown: { realEstate: 600_000_000, stocks: 40_000_000, crypto: 0, cash: 0, loans: 220_000_000, tenantDeposit: 0 } },
  ];
  const live = { breakdown: { realEstate: 600_000_000, stocks: 45_000_000, crypto: 0, cash: 0, loans: 221_000_000, tenantDeposit: 0, physical: 0 }, netAsset: 424_000_000 };
  const html = () => renderToStaticMarkup(<MonthlyLogBlock log={buildMonthlyLog(monthly, TODAY, live)} today={TODAY} month="2026-10" onSelect={() => {}} monthly={monthly} />);
  it("보류 0이면 막대 증감, 보류 ≥1이면 숨김", () => {
    clean();
    expect(html()).toContain("period-bar-label-2026-10");
    hold();
    const h = html();
    expect(h).not.toContain("period-bar-label-");
    expect(h).not.toContain("period-detail-diff");
  });
});

describe("홈 Hero", () => {
  const change = {
    deltaNet: -430_000_000, pct: -4, isBig: true, negligible: false, label: "전일 대비", estimated: false, sentence: "부동산 매도",
    causes: [{ key: "realEstate", label: "부동산 매도", amount: -400_000_000 }], offsetTotal: 0,
  } as never;
  const home = () => renderToStaticMarkup(<NetAssetSummaryBox netAsset={100_000_000} treemapData={[]} change={change} />);
  it("보류 0: 전일 대비 증감·원인 줄 표시", () => {
    clean();
    const h = home();
    expect(h).toContain("전일 대비");
    expect(h).toContain("home-cause-line");
  });
  it("보류 ≥1: 순자산 숫자만 남기고 증감·원인 숨김", () => {
    hold();
    const h = home();
    expect(h).not.toContain("전일 대비");
    expect(h).not.toContain("home-cause");
    expect(h).toContain("100,000,000원");
  });
});

describe("월 탭 자산 구성(%p 비교)", () => {
  const w = {
    kind: "settled", month: "2026-10", start: { month: "2026-09", netAsset: 1, financialAsset: 1, breakdown: { realEstate: 600_000_000, stocks: 40_000_000, crypto: 0, cash: 0, loans: 0, tenantDeposit: 0 } },
    end: { month: "2026-10", netAsset: 1, financialAsset: 1, breakdown: { realEstate: 600_000_000, stocks: 40_000_000, crypto: 0, cash: 0, loans: 0, tenantDeposit: 0 } },
    startDate: "2026-09-30", endDate: "2026-10-31", longGap: false, gapDays: 0,
  } as never;
  const br = { realEstate: 0, stocks: 40_000_000, crypto: 0, cash: 0, loans: 0, tenantDeposit: 0, physical: 0 };
  const comp = () => renderToStaticMarkup(<CompositionBlock w={w} liveBreakdown={br} />);
  it("보류 0이면 표시, 보류 ≥1이면 블록 없음", () => {
    clean();
    expect(comp()).toContain("composition-block");
    hold();
    expect(comp()).toBe("");
  });
});

describe("순자산 벤치마크·또래 비교", () => {
  it("보류 0이면 표시, 보류 ≥1이면 내 구간·구성·틀린 안내 모두 없음", () => {
    clean();
    expect(renderToStaticMarkup(<NetworthBenchmarkBlock netAsset={300_000_000} realEstateCount={1} />)).toContain("benchmark-row-");
    hold();
    expect(renderToStaticMarkup(<NetworthBenchmarkBlock netAsset={300_000_000} realEstateCount={0} />)).toBe("");
  });
});
