// 월별 기록(#127, 4.67 R3) — 월 탭 인라인 카드 노출 조건·위치, 줄 렌더(원 단위 순자산·변화 손익색·첫 기록·건너뛴 달·기록 없음·종류별 기록 없음),
// 기본 펼침·패널(자산군 기여 변화)·더 보기, 시트·표·가로 스크롤 제거, 읽기 전용
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import type { AssetData, MonthlyAssetSnapshot } from "@/types/asset";

const h = vi.hoisted(() => ({ monthly: [] as unknown[], causesThrow: false, hasAssets: true }));

vi.mock("@/contexts/asset-data-context", () => ({
  useAssetData: () => ({
    assetData: {
      realEstate: [], stocks: [], crypto: [], loans: [], cash: h.hasAssets ? [{ id: "c" }] : [],
      transactions: [], cashTransactions: [], loanTransactions: [], cryptoTransactions: [], yearlyNetAssets: [],
      lastUpdated: "2026-10-01T00:00:00.000Z",
    } as unknown as AssetData,
    exchangeRates: { USD: 1400, JPY: 9 },
    getAssetSummary: () => ({ netAsset: 110_000_000, cashValue: 10_000_000, totalValue: 110_000_000 }),
    snapshotVersion: 0,
  }),
}));
vi.mock("@/lib/asset/snapshot-storage", () => ({ readMonthlySnapshots: () => h.monthly, readDailySnapshots: () => [] }));
vi.mock("@/lib/finance/profit-utils", () => ({ readExchangeHistory: () => ({}) }));
vi.mock("@/lib/asset/asset-refresh-status", () => ({ getStaleCategories: () => [], daysSinceRefresh: () => null }));
vi.mock("@/lib/report/asset-report", async (orig) => ({
  ...(await orig<typeof import("@/lib/report/asset-report")>()),
  buildLiveAttributionCurr: () => ({}),
}));
vi.mock("../change-hero", async (orig) => ({
  ...(await orig<typeof import("../change-hero")>()),
  computeSettlementCauses: () => {
    if (h.causesThrow) throw new Error("x");
    return { mapped: { causes: [{ key: "price", amount: 1_000_000, estimated: false }], deltaNet: 1_000_000, showUnrecordedHint: false }, estimatedLabel: "예측" };
  },
}));

import { SettlementView } from "../settlement-view";
import { buildMonthlyBars, MonthlyLogBlock } from "../monthly-log-block";
import { buildMonthlyLog, buildMonthlyLogChanges, MONTHLY_LOG_KEYS } from "@/lib/report/monthly-log";
import { resolveSettlementWindow, settlementWindowName, shiftMonth } from "@/lib/report/settlement";
import { materializeDemo } from "@/lib/preview/demo-payload";

const snap = (month: string, date: string, netAsset: number): MonthlyAssetSnapshot => ({ month, date, netAsset, financialAsset: netAsset });
const render = (initialMonth?: string) => renderToStaticMarkup(<SettlementView initialMonth={initialMonth} source="menu" />);
/** data-testid 요소의 여는 태그 */
const tagOf = (html: string, id: string) => {
  const at = html.indexOf(`data-testid="${id}"`);
  if (at < 0) throw new Error(`no ${id}`);
  return html.slice(html.lastIndexOf("<", at), html.indexOf(">", at) + 1);
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-05T03:00:00Z")); // KST 11/5
  Object.assign(h, { monthly: [snap("2026-09", "2026-09-28", 100_000_000), snap("2026-10", "2026-10-28", 109_000_000)], causesThrow: false, hasAssets: true });
});
afterEach(() => vi.useRealTimers());

describe("월 탭 인라인 카드 monthly-log-block", () => {
  it("기록된 달 3개: 카드 1개, 원인 블록 뒤·AI 질문 행 앞, 진입 행·시트·dialog 없음", () => {
    const html = render();
    expect(html.match(/id="monthly-log-block"/g)?.length).toBe(1);
    const block = html.indexOf('id="monthly-log-block"');
    expect(html.indexOf('data-testid="cause-bars"')).toBeLessThan(block);
    expect(block).toBeLessThan(html.indexOf('data-testid="ai-ask-row"'));
    expect(html).not.toMatch(/monthly-log-button|monthly-log-sheet|monthly-log-table|role="dialog"/);
    expect(html).not.toContain("금액 아래 숫자는"); // 5.191 캡션 삭제(범례가 대신)
  });
  it("10월·11월 화면 — 칸 구성은 같고 선택 칸만 다르다(5.191 막대 선택 = 선택 달)", () => {
    const ids = (x: string) => [...x.matchAll(/data-testid="period-bar-(\d{4}-\d{2})"/g)].map((m) => m[1]);
    expect(ids(render("2026-10"))).toEqual(ids(render("2026-11")));
  });
  it("기록된 달 2개(지난 달 1 + 진행 중): 카드 있음", () => {
    h.monthly = [snap("2026-10", "2026-10-28", 1)];
    expect(render("2026-11")).toContain('id="monthly-log-block"');
  });
  it("첫 달 화면·이번 달만: 막대 1칸 `첫 기록`(5.191) / 빈 상태·계산 오류: 없음", () => {
    h.monthly = [snap("2026-10", "2026-10-28", 1)];
    const first = render("2026-10");
    expect(first).toContain("settlement-first-month");
    expect(first).toContain('id="monthly-log-block"');
    h.monthly = [snap("2026-11", "2026-11-03", 1)];
    const only = render("2026-11");
    expect(only.match(/data-testid="period-bar-2026-/g)).toHaveLength(1);
    expect(only).toContain("첫 기록");
    h.monthly = [];
    expect(render()).not.toContain("monthly-log-block");
    h.monthly = [snap("2026-09", "2026-09-28", 1), snap("2026-10", "2026-10-28", 2)]; h.hasAssets = false;
    expect(render()).not.toContain("monthly-log-block");
    h.hasAssets = true; h.causesThrow = true;
    expect(render()).not.toContain("monthly-log-block");
  });
  it("막대 칸 선택 = 선택 달(Hero와 같은 달)", () => {
    expect(render("2026-10")).toMatch(/data-testid="period-bar-2026-10"[^>]*data-selected=""/);
    expect(render("2026-11")).toMatch(/data-testid="period-bar-2026-11"[^>]*data-selected=""/);
  });
});

// 5.191: 줄 목록 → 월별 막대(PeriodBars). 높이 = 순자산, 숫자 = 앞 기록 대비, 선택 칸 상세 패널 `종류별 보기` = 현행 자산군 패널
describe("월별 막대 MonthlyLogBlock", () => {
  const TODAY = "2026-11-05";
  const monthly: MonthlyAssetSnapshot[] = [
    { month: "2026-07", netAsset: 300_000_000, financialAsset: 0 }, // 레거시(date·breakdown 없음)
    { month: "2026-08", date: "2026-08-28", netAsset: 410_000_000, financialAsset: 0,
      breakdown: { realEstate: 600_000_000, stocks: 30_000_000, crypto: 0, cash: 5_000, loans: 220_005_000, tenantDeposit: 0 } },
    { month: "2026-10", date: "2026-10-28", netAsset: 420_000_000, financialAsset: 0,
      breakdown: { realEstate: 600_000_000, stocks: 40_000_000, crypto: 0, cash: 0, loans: 220_000_000, tenantDeposit: 0 } },
  ];
  // 11월: 주식 +5,000,000, 대출 220,000,000 → 221,000,000(증가) — 순자산 +4,000,000
  const live = { breakdown: { realEstate: 600_000_000, stocks: 45_000_000, crypto: 0, cash: 0, loans: 221_000_000, tenantDeposit: 0, physical: 0 }, netAsset: 424_000_000 };
  const log = buildMonthlyLog(monthly, TODAY, live);
  const at = (month: string) => renderToStaticMarkup(<MonthlyLogBlock log={log} today={TODAY} month={month} onSelect={() => {}} monthly={monthly} />);
  const html = at("2026-11");

  it("칸 = 기록된 달(기록 없는 9월 칸 없음), 오래된 → 최근, 이번 달 진행 중·점선", () => {
    const bars = buildMonthlyBars(log, TODAY, monthly);
    expect(bars.map((b) => b.id)).toEqual(["2026-07", "2026-08", "2026-10", "2026-11"]);
    expect(html).not.toContain("period-bar-2026-09");
    expect(html).toMatch(/data-testid="period-bar-2026-11"[^>]*data-current=""/);
    expect(html).toContain("11월 · 진행 중");
  });
  it("숫자 = 앞 기록 대비(buildMonthlyLogChanges 값 그대로, C65), 첫 기록은 `첫 기록`", () => {
    const ch = buildMonthlyLogChanges(log.rows);
    expect(tagOf(html, "period-bar-2026-11")).toContain(`data-diff="${ch.get("2026-11")!.net}"`);
    expect(tagOf(html, "period-bar-2026-10")).toContain('data-diff="10000000"');
    expect(tagOf(html, "period-bar-2026-07")).toContain("data-first");
    expect(html).toMatch(/data-testid="period-bar-label-2026-11"[^>]*>\+400</);
  });
  it("상세 패널: 순자산 원 단위·앞 기록 대비 라벨, 레거시 앞 기록은 `YYYY-MM 기록 대비`", () => {
    expect(html).toMatch(/data-testid="period-detail-net" data-value="424000000"[^>]*>424,000,000원</);
    expect(html).toContain("10/28 기록 대비");
    expect(at("2026-08")).toContain("2026-07 기록 대비");
  });
  it("종류별 보기: 기본 접힘(inert·0fr), 자산군 기여 변화 합 = 순자산 변화, 대출 증가는 파랑 U+2212", () => {
    expect(tagOf(html, "period-detail-kinds")).toContain('aria-expanded="false"');
    const p11 = tagOf(html, "monthly-log-panel-2026-11");
    expect(p11).toContain("grid-rows-[0fr]");
    expect(p11).toMatch(/inert=""/);
    expect(html).toMatch(/monthly-log-group-2026-11-loans" data-delta="-1000000"[^>]*>.*?\u2212221,000,000원.*?text-blue-700[^"]*">\u22121,000,000원/);
    const deltas = [...html.matchAll(/monthly-log-group-2026-11-[a-zA-Z]+" data-delta="(-?\d+)"/g)].map((m) => Number(m[1]));
    expect(deltas.reduce((a, b) => a + b, 0)).toBe(4_000_000);
    expect(html).not.toContain("monthly-log-group-2026-11-crypto");
  });
  it("앞 기록이 레거시면 금액만 + 안내, 종류별 값 없는 달은 `종류별 기록 없음`", () => {
    const aug = at("2026-08");
    expect(aug).toContain('data-testid="monthly-log-panel-note-2026-08"');
    expect(at("2026-07")).toMatch(/data-testid="period-detail-kinds" data-kind="net-only"[^>]*>종류별 기록 없음</);
  });
  it("13개월 픽스처: 칸 13개, 해 넘김 1월 칸만 연도 둘째 줄", () => {
    const many = Array.from({ length: 12 }, (_, i) => snap(shiftMonth("2026-10", -i), `${shiftMonth("2026-10", -i)}-20`, 100_000_000 + i));
    const big = buildMonthlyLog(many, TODAY, { breakdown: null, netAsset: 100_000_000 });
    const bars = buildMonthlyBars(big, TODAY, many);
    expect(bars).toHaveLength(13);
    expect(bars.filter((b) => b.subLabel).map((b) => b.id)).toEqual(["2026-01"]);
  });
});

// 5.193 #398 p2① — 상세 패널 이름 = 그 달 결산 Hero 이름(settlementWindowName). 축 라벨은 짧은 `N월` 그대로
describe("월별 막대 상세 패널 이름 = 결산 Hero 이름", () => {
  const demoRaw = JSON.parse(readFileSync("src/lib/preview/demo-data.json", "utf8"));
  const TODAY = "2026-12-01";
  const monthly = (materializeDemo(demoRaw, TODAY) as unknown as { snapshots: { monthly: MonthlyAssetSnapshot[] } }).snapshots.monthly;
  const log = buildMonthlyLog(monthly, TODAY, { breakdown: null, netAsset: 550_699_200 });
  const nameAt = (month: string) => {
    const html = renderToStaticMarkup(<MonthlyLogBlock log={log} today={TODAY} month={month} onSelect={() => {}} monthly={monthly} />);
    return html.match(/data-testid="period-detail-name"[^>]*>([^<]*)</)?.[1];
  };
  it("체험 12/1: 11월 `11월 결산`·10월 `10월 결산`·이번 달 `12월 · 진행 중`·첫 달 `9월`", () => {
    expect(nameAt("2026-11")).toBe("11월 결산");
    expect(nameAt("2026-10")).toBe("10월 결산");
    expect(nameAt("2026-12")).toBe("12월 · 진행 중");
    expect(nameAt("2026-09")).toBe("9월");
  });
  it("모든 칸 이름이 같은 달 결산 Hero 이름(settlementWindowName + 진행 중 배지)과 같고, 축 라벨은 `N월`", () => {
    for (const b of buildMonthlyBars(log, TODAY, monthly)) {
      const { name, inProgress } = settlementWindowName(resolveSettlementWindow(monthly, b.id, TODAY), TODAY);
      expect(b.name, b.id).toBe(inProgress ? `${name} · 진행 중` : name);
      expect(b.ariaName, b.id).toBe(name);
      expect(b.label, b.id).toBe(`${Number(b.id.slice(5, 7))}월`);
    }
  });
});

describe("문구·데이터 안전", () => {
  const files = [
    readFileSync("src/lib/report/monthly-log.ts", "utf8"),
    readFileSync("src/app/(main)/_components/views/activity/monthly-log-block.tsx", "utf8"),
  ];
  it("'월말'·투자 조언·상승/하락 어휘 0건, 시트 파일·GA 화면 키 제거", () => {
    for (const f of files) expect(f).not.toMatch(/월말|상승|하락|추천|매수하|매도하/);
    expect(existsSync("src/app/(main)/_components/views/activity/monthly-log-sheet.tsx")).toBe(false);
    expect(readFileSync("src/lib/analytics/ga.ts", "utf8")).not.toContain("activity:change:monthly-log");
  });
  it("저장·서버 전송 코드 0(localStorage·fetch·save·sync·clipboard·share 없음)", () => {
    for (const f of files) expect(f).not.toMatch(/localStorage|setItem|fetch\(|save[A-Z]|sync|clipboard|navigator\.share/i);
  });
});
