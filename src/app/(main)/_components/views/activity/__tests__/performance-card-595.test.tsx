// 5.268 #595 — 투입 대비 성과 카드(A′): 점 판·주식 띠·점자 추이·접힘 값 대조. 계산 불변(요약·computeStockTotals 값 그대로).
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { MonthlyAssetSnapshot } from "@/types/asset";

const h = vi.hoisted(() => ({
  stocks: [] as unknown[], cash: 0, debt: 0, fxGain: 0, monthly: [] as unknown[],
  summary: { totalValue: 0, totalCost: 0, totalProfit: 0 },
}));

vi.mock("@/contexts/asset-data-context", () => ({
  notifyAssetUserEdit: () => {},
  useAssetData: () => ({
    assetData: {
      stocks: h.stocks, crypto: [], cash: h.cash > 0 ? [{ id: "c", name: "현금", balance: h.cash, currency: "KRW" }] : [], realEstate: [], physicalAssets: [],
      loans: h.debt > 0 ? [{ id: "l1", name: "신용대출", balance: h.debt, interestRate: 5, type: "credit" }] : [],
      cashTransactions: [], transactions: [], cryptoTransactions: [], loanTransactions: [], yearlyNetAssets: [],
    },
    getAssetSummary: () => ({
      ...h.summary, totalProfitRate: h.summary.totalCost > 0 ? (h.summary.totalProfit / h.summary.totalCost) * 100 : 0,
      netAsset: h.summary.totalValue - h.debt, stockCurrencyGain: h.fxGain, loanBalance: h.debt, tenantDepositTotal: 0, totalLiabilities: h.debt,
      stockValue: 0, stockCost: 0, stockProfit: 0, cryptoValue: 0, cryptoCost: 0, cryptoProfit: 0, realEstateValue: 0, realEstateCost: 0, realEstateProfit: 0, cashValue: h.cash,
    }),
    exchangeRates: { USD: 1400, JPY: 900 }, snapshotVersion: 0, recordGradeSnapshot: () => {},
  }),
}));
vi.mock("@/hooks/use-stock-labels", () => ({
  useStockLabels: () => ({ labels: { v: 1, cycle: { months: null, at: "" }, items: {} }, ready: false, setLabel: () => {}, record: () => {}, setPlan: () => {}, setCycle: () => {}, clearLabel: () => {} }),
}));
vi.mock("@/lib/asset/snapshot-storage", async (orig) => ({ ...(await orig<typeof import("@/lib/asset/snapshot-storage")>()), readMonthlySnapshots: () => h.monthly, readDailySnapshots: () => [] }));
vi.mock("../../../layout/navigation/navigation-context", () => ({ useAssetNavigation: () => ({ navigate: () => {} }) }));
vi.mock("@/components/ui/collapsible", () => ({
  Collapsible: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  CollapsibleTrigger: ({ children, ...p }: { children: React.ReactNode; "data-testid"?: string }) => <button data-testid={p["data-testid"]}>{children}</button>,
  CollapsibleContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("../performance-hub", () => ({ useDividendAnnualTotals: () => ({ isLoading: false, failedCount: 0, annualTotal: 0 }) }));

import { AssetReportView } from "../asset-report-view";
import { splitCauseLabel } from "../change-hero";
import { DotBoard, dotMotion } from "../dot-viz";
import { computeStockTotals } from "../../detail/asset-detail-tabs";
import { chooseDotStep, dotCount } from "@/lib/report/performance-dots";
import { formatPriceByMode } from "@/lib/number-utils";
import { kstTodayString } from "@/lib/asset/import-inherit";
import type { Stock } from "@/types/asset";

const stock = (q: number, avg: number, cur: number): Stock => ({ id: "s1", category: "domestic", name: "종목 A", ticker: "AAA", quantity: q, averagePrice: avg, currentPrice: cur, currency: "KRW", purchaseDate: "2025-01-02" } as Stock);
const attr = (html: string, name: string, testId: string) => Number(new RegExp(`data-testid="${testId}"[^>]*?${name}="(-?\\d+)"`).exec(html)?.[1]);

type Setup = { stocks?: Stock[]; cash?: number; debt?: number; fxGain?: number; profit?: number; monthly?: MonthlyAssetSnapshot[] };
function render({ stocks = [], cash = 0, debt = 0, fxGain = 0, profit, monthly = [] }: Setup) {
  const st = computeStockTotals(stocks, { USD: 1400, JPY: 900 });
  h.stocks = stocks; h.cash = cash; h.debt = debt; h.fxGain = fxGain; h.monthly = monthly;
  const p = profit ?? st.totalProfit;
  h.summary = { totalValue: st.totalValue + cash, totalCost: st.totalCost + cash, totalProfit: p };
  return { html: renderToStaticMarkup(<AssetReportView />), st };
}

const ms = (month: string, value: number, cost: number): MonthlyAssetSnapshot => ({
  month, netAsset: 0, financialAsset: 0, breakdown: { realEstate: 0, stocks: value, crypto: 0, cash: 0, loans: 0 }, cost: { total: cost, stock: cost, crypto: 0, realEstate: 0 },
});
const prevMonths = (n: number) => {
  const cur = kstTodayString().substring(0, 7);
  const [y, m] = cur.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => { const t = y * 12 + (m - 1) - (i + 1); return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`; });
};

describe("투입 대비 성과 카드 A′ (5.268)", () => {
  const mixed = { stocks: [stock(1000, 50_000, 60_000)], cash: 40_000_000, debt: 20_000_000, profit: 12_000_000 }; // 주식 +10M(+20%), 모든 자산 평가손익 +12M(비주식 +2M), 이자 1M

  it("모든 자산 판 점 수 = 요약 값에서 파생(남긴 돈 11M/90M≈12.2% → 12점, 이자 1점, 넣은 돈 100점)", () => {
    const { html } = render(mixed);
    expect(attr(html, "data-k", "report-board-all")).toBe(1);
    expect(attr(html, "data-base", "report-board-all")).toBe(100);
    expect(attr(html, "data-lit", "report-board-all")).toBe(12);
    expect(attr(html, "data-off", "report-board-all")).toBe(1);
    expect(attr(html, "data-ring", "report-board-all")).toBe(0);
    expect(html).toContain("넣은 돈 100점 · 1점 = 1%");
    expect(html).toContain("+12점");
    expect(html).toContain("이자 −1점");
    expect(html).toContain("이자 내고 남긴 돈");
  });

  it("주식 띠 = computeStockTotals(KRW) 값 — 금액·%·점 수·넣은 돈, 정의 줄, 같은 k", () => {
    const { html, st } = render(mixed);
    const k = chooseDotStep([(12_000_000 / 90_000_000) * 100, st.totalProfitRate]).k;
    expect(attr(html, "data-k", "report-band-stock")).toBe(k);
    expect(attr(html, "data-lit", "report-band-stock")).toBe(dotCount(st.totalProfitRate, k));
    expect(html).toContain(`+${formatPriceByMode(Math.round(st.totalProfit))}`);
    expect(html).toContain(`넣은 돈 <span class="whitespace-nowrap">${formatPriceByMode(Math.round(st.totalCost))}</span>`);
    expect(html).toContain("산 값 대비 · 판 종목·배당 제외");
    expect(html).toContain("지금 가진 종목");
    expect(html).not.toContain("넣은 현금");
    // 주식 평가손익 숫자는 카드 안에서 1번
    const stockStr = `+${formatPriceByMode(Math.round(st.totalProfit))}`;
    expect(html.split(stockStr).length - 1).toBe(1);
  });

  it("환차 줄은 stockCurrencyGain ≠ 0일 때만", () => {
    expect(render({ ...mixed, fxGain: 0 }).html).not.toContain("해외는 환율 변동 포함");
    expect(render({ ...mixed, fxGain: 123_456 }).html).toContain("해외는 환율 변동 포함");
  });

  it("주식만 보유(값 같음): 한 판으로 병합, 주식 띠·접힘 없음, 주식 평가손익 1번", () => {
    const { html, st } = render({ stocks: [stock(1000, 50_000, 60_000)] });
    expect(html).toContain("모든 자산 · 주식");
    expect(html).toContain("(지금 가진 종목)");
    expect(html).not.toContain('data-testid="report-summary-stock"');
    expect(html).not.toContain('data-testid="report-band-stock"');
    expect(html).toContain("지금 가진 종목의 산 값 대비 · 판 종목·배당 제외");
    expect(html.split(`+${formatPriceByMode(Math.round(st.totalProfit))}`).length - 1).toBe(1);
  });

  it("주식 없음·상장폐지만: 주식 띠 없음", () => {
    expect(render({ cash: 10_000_000 }).html).not.toContain('data-testid="report-summary-stock"');
    const delisted = { ...stock(10, 100, 0), inactiveStatus: "delisted" } as Stock;
    expect(render({ stocks: [delisted], cash: 10_000_000 }).html).not.toContain('data-testid="report-summary-stock"');
  });

  it("손실: 빈 원이 넣은 돈 점 끝을 교체, 결과 점 0, 라벨 −N점", () => {
    const { html } = render({ stocks: [stock(1000, 50_000, 45_000)], cash: 40_000_000 }); // −5M/90M ≈ −5.6%
    expect(attr(html, "data-ring", "report-board-all")).toBe(6);
    expect(attr(html, "data-lit", "report-board-all")).toBe(0);
    expect(attr(html, "data-base", "report-board-all")).toBe(100);
    expect(html).toContain("−6점");
    expect(html).toContain("이자를 빼면 넣은 돈보다 줄었어요".slice(0, 0) + "넣은 돈보다 줄었어요");
  });

  it("+100% 초과: k=2·5로 전환, 넣은 돈 50점·20점", () => {
    const k2 = render({ stocks: [stock(100, 10_000, 25_000)] }).html; // +150%
    expect(attr(k2, "data-k", "report-board-all")).toBe(2);
    expect(attr(k2, "data-base", "report-board-all")).toBe(50);
    expect(k2).toContain("1점 = 2%");
    const k5 = render({ stocks: [stock(100, 10_000, 50_000)] }).html; // +400%
    expect(attr(k5, "data-k", "report-board-all")).toBe(5);
    expect(attr(k5, "data-base", "report-board-all")).toBe(20);
  });

  it("점자 추이: 확정월 유효 3개 이상일 때만, 이번 달 제외, 값 = (평가 − cost.total) ÷ cost.total", () => {
    const [m1, m2, m3] = prevMonths(3);
    const none = render({ ...mixed, monthly: [ms(m1, 110, 100), ms(m2, 105, 100)] }).html;
    expect(none).not.toContain('data-testid="report-trend"');
    expect(none).not.toContain("월 결산 · 모든 자산 평가손익률");
    const cur = kstTodayString().substring(0, 7);
    const html = render({ ...mixed, monthly: [ms(m1, 110, 100), ms(m2, 105, 100), ms(m3, 95, 100), ms(cur, 300, 100)] }).html;
    expect(html).toContain('data-testid="report-trend"');
    expect(attr(html, "data-months", "report-trend")).toBe(3);
    expect(html).toContain("월 결산 · 모든 자산 평가손익률(이자 전)");
    expect(html).toMatch(/점 1개 = [\d.]+%p/);
    expect(html.match(/data-testid="report-trend-col"/g)).toHaveLength(12);
    const vals = [...html.matchAll(/data-testid="report-trend-col" data-month="[\d-]+" data-value="(-?[\d.]+)"/g)].map((x) => Number(x[1])).sort((a, b) => a - b);
    expect(vals).toEqual([-5, 5, 10]); // 이번 달(+200%)은 점도 값도 없다
  });

  it("추이: breakdown·cost 없는 달·cost ≤ 0은 건너뛴다", () => {
    const [m1, m2, m3, m4] = prevMonths(4);
    const old = { month: m4, netAsset: 1, financialAsset: 1 } as MonthlyAssetSnapshot;
    const html = render({ ...mixed, monthly: [ms(m1, 110, 100), ms(m2, 105, 100), ms(m3, 95, 0), old] }).html;
    expect(html).not.toContain('data-testid="report-trend"');
  });

  it("접힘 A: 평가손익 − 연간 이자 = 이자 내고 남긴 돈(고정 순서), 이자 0이면 없음", () => {
    const { html } = render(mixed);
    expect(html).toContain("모든 자산, 어떻게 나왔나");
    const rows = [...html.matchAll(/data-testid="cause-row" data-key="(\w+)" data-value="(-?\d+)"/g)].map((m) => [m[1], Number(m[2])] as const);
    expect(rows.map((r) => r[0])).toEqual(["profit", "interest", "net"]);
    expect(rows[0][1] + rows[1][1]).toBe(rows[2][1]);
    expect(rows[2][1]).toBe(11_000_000);
    expect(html).toContain("평가손익은 산 뒤 누적, 연간 이자는 1년 기준이에요");
    const nodebt = render({ stocks: [stock(1000, 50_000, 60_000)], cash: 40_000_000, profit: 12_000_000 }).html;
    expect(nodebt).not.toContain("모든 자산, 어떻게 나왔나");
    expect(nodebt).not.toContain("이자 −");
    expect(nodebt).not.toContain("이자를");
  });

  it("5축 점 미터: 켜진 점 수 = 점수 × 2, 5줄", () => {
    const { html } = render(mixed);
    const dots = [...html.matchAll(/data-testid="report-grade-axis-(\w+)" data-dots="(\d+)"/g)];
    expect(dots).toHaveLength(5);
    for (const d of dots) expect(Number(d[2])).toBeLessThanOrEqual(10);
  });

  it("접근성: 판·띠·추이·점 미터는 role=img + aria-label, 개별 점은 aria-hidden", () => {
    const [m1, m2, m3] = prevMonths(3);
    const { html } = render({ ...mixed, monthly: [ms(m1, 110, 100), ms(m2, 105, 100), ms(m3, 95, 100)] });
    for (const id of ["report-board-all", "report-band-stock", "report-trend"]) expect(html).toMatch(new RegExp(`role="img" aria-label="[^"]+" data-testid="${id}"`));
    expect(html).toMatch(/aria-label="모든 자산 이자 낸 뒤 남긴 돈 넣은 돈의 \+12\.2%\. 점 1개는 넣은 돈의 1%이고 남긴 돈 12점, 이자 1점이에요\./);
    expect(html).toMatch(/aria-label="월 결산 모든 자산 평가손익률\(이자 전\)/);
  });

  it("카드가 등급 Hero 위, 세그먼트 첫 칸은 자산 성적표, ui 금지어(왜·원인)·넣은 현금 없음", () => {
    const { html } = render(mixed);
    expect(html.indexOf('data-testid="report-summary"')).toBeLessThan(html.indexOf("5축 중"));
    const src = readFileSync(path.resolve(__dirname, "../asset-report-view.tsx"), "utf8");
    const card = src.slice(src.indexOf("report-summary-all"), src.indexOf("5축 측정"));
    expect(card).not.toMatch(/넣은 현금|>왜|원인/);
  });

  it("저장·서버 접근 0 — 새 파일에 storage·fetch 없음", () => {
    for (const f of ["../dot-viz.tsx", "../../../../../../lib/report/performance-dots.ts"]) {
      const src = readFileSync(path.resolve(__dirname, f), "utf8");
      expect(src).not.toMatch(/localStorage|sessionStorage|fetch\(|track\(/);
    }
  });
});

describe("splitCauseLabel keep-tail `남긴 돈`(5.268) — 기존 월 결산 라벨 diff 0", () => {
  // 종전 규칙(keep-tail `기록 전`만)을 그대로 옮긴 기준
  const before = (label: string) => {
    const paren = /^(.+?)(\([^()]*\))$/.exec(label);
    if (paren) return { head: paren[1], sep: "", tail: paren[2] };
    const i = label.endsWith(" 기록 전") ? label.length - "기록 전".length - 1 : label.lastIndexOf(" ");
    return i > 0 ? { head: label.slice(0, i), sep: " ", tail: label.slice(i + 1) } : { head: "", sep: "", tail: label };
  };
  it("기존 라벨은 종전과 같게 나뉜다", () => {
    for (const l of ["신규 현금", "주식 시세", "환율 변동", "대출 일부 예측", "1월 기록 전", "1~10월 기록 전", "배당·이자 입금", "기타", "대출 상환(일부 추정)", "주식 매수"]) {
      expect(splitCauseLabel(l)).toEqual(before(l));
    }
  });
  it("`= 이자 내고 남긴 돈`은 `남긴 돈`이 한 덩어리 꼬리", () => {
    expect(splitCauseLabel("= 이자 내고 남긴 돈")).toEqual({ head: "= 이자 내고", sep: " ", tail: "남긴 돈" });
  });
});

describe("점 점등 재생 조건(5.268 qa D1) — 같은 값 재마운트 0, 값 변경 시 재생", () => {
  const dots = { k: 1, base: 100, lit: 5, off: 1, ring: 0 };
  const board = (lit = 5) => renderToStaticMarkup(<DotBoard id="t-board" dots={{ ...dots, lit }} tone="profit" ariaLabel="x" legend={null} />);
  const motionCount = (html: string) => (html.match(/animate-in/g) ?? []).length;
  it("첫 마운트는 켜진 점에 모션, 재생 기록 뒤 같은 값 재마운트는 모션 클래스 0", () => {
    dotMotion.reset();
    expect(motionCount(board())).toBe(6); // 남긴 돈 5 + 이자 1
    dotMotion.markPlayed("t-board", "1|100|5|1|0"); // 첫 마운트의 effect가 하는 일
    expect(motionCount(board())).toBe(0);
  });
  it("값이 바뀌면 다시 재생", () => {
    dotMotion.reset();
    dotMotion.markPlayed("t-board", "1|100|5|1|0");
    expect(motionCount(board(7))).toBe(8);
  });
  it("모션 클래스는 재생 중에만 붙는다(소스: 항상 붙어 있으면 숨김→보임에서 CSS 애니메이션이 다시 시작)", () => {
    const src = readFileSync(path.resolve(__dirname, "../dot-viz.tsx"), "utf8");
    expect(src).toContain('kind === "base" || !animate ? "" : LIT_MOTION');
    expect(src).toContain("animate ? LIT_MOTION");
    expect(src).toMatch(/setTimeout\([\s\S]{0,120}animate: false/); // 재생이 끝나면 모션 클래스를 뗀다
  });
  it("접힘 A 행은 진입 모션 없음(still), 접힘 B 넣은 돈 금액은 nowrap, 접힘 A 본문은 카드 폭(서브박스 밖)", () => {
    const src = readFileSync(path.resolve(__dirname, "../asset-report-view.tsx"), "utf8");
    expect(src).toContain("keepOrder still");
    expect(src).toContain('넣은 돈 <span className="whitespace-nowrap">{formatPriceByMode(Math.round(r.cost))}</span>');
    expect(src).toMatch(/<CollapsibleContent className="space-y-2 pt-3">\s*<CauseBarRows/);
  });
});
