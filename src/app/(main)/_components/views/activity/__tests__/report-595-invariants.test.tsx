// #595(5.268) 성과 개선 1차 — 화면 무관 부분: 탭 기본 칸·입구 도착 칸, CauseBarRows keepOrder, 불변(등급 골든·주식 줄 등식·저장·서버 diff 0)
import { describe, expect, it, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import path from "node:path";
import { aimGrowStockView, aimGrowTab, getGrowView, getReportTab, resetReportTab, setReportTab } from "../report-tab";
import { CauseBarRows } from "../change-hero";
import { computeStockTotals } from "../../detail/asset-detail-tabs";
import { computeAssetCost, computeNetAsset } from "@/contexts/asset-data-context";
import { computeAssetGrade, type AssetGradeInputs } from "@/lib/report/asset-grade";
import type { AssetSummary, AssetData, Stock } from "@/types/asset";
import type { AssetReport } from "@/lib/report/asset-report";
import { APP_FEATURES } from "@/config/app-features";

const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, "src", p), "utf8");
const V = "app/(main)/_components/views/";

describe("기본 칸·입구 도착 칸(세션 메모리만)", () => {
  beforeEach(() => resetReportTab());
  it("기본 = 자산 성적표, 사용자가 고른 칸은 세션 안에서 기억", () => {
    expect(getReportTab()).toBe("grade");
    setReportTab("grow");
    expect(getReportTab()).toBe("grow");
  });
  it("허브(차례 없음)·홈 트로피·기능 안내 = resetReportTab → 성적표, 이전에 고른 점검 칸도 되돌린다", () => {
    setReportTab("grow");
    resetReportTab();
    expect(getReportTab()).toBe("grade");
  });
  it("점검 차례 입구(aimGrowTab·aimGrowStockView) = 점검 칸, 보기·대상 규칙 유지", () => {
    aimGrowTab();
    expect([getReportTab(), getGrowView()]).toEqual(["grow", null]);
    resetReportTab();
    aimGrowStockView("AAPL");
    expect([getReportTab(), getGrowView()]).toEqual(["grow", "stock"]);
  });
  it("입구 4곳 소스: 허브 due만 점검, 홈 트로피·기능 안내는 reset, 홈 팁 due는 aimGrowTab", () => {
    expect(read(`${V}activity/performance-hub.tsx`)).toContain('if (grow.kind === "due") aimGrowTab(); else resetReportTab(); go("report");');
    expect(read(`${V}home/dashboard.tsx`)).toContain('onGradeClick={() => { resetReportTab(); navigate({ type: "activity", tab: "report" }); }}');
    expect(read(`${V}home/home-tip-box.tsx`)).toMatch(/aimGrowTab\(\);[^\n]*\n\s*navigate\(\{ type: "activity", tab: "report" \}\)/);
    expect(read(`${V}activity/grow-due-entry.tsx`)).toContain("aimGrowStockView(labelKey);");
    expect(APP_FEATURES.find((f) => f.id === "report")?.beforeNavigate).toBe(resetReportTab);
  });
  it("세그먼트 첫 칸 = 자산 성적표", () => {
    const s = read(`${V}activity/asset-report-view.tsx`);
    expect(s.indexOf('value: "grade" as const, title: "자산 성적표"')).toBeGreaterThan(0);
    expect(s.indexOf('value: "grade" as const, title: "자산 성적표"')).toBeLessThan(s.indexOf('value: "grow" as const, title: "내 자산 점검"'));
  });
});

describe("CauseBarRows keepOrder", () => {
  const rows = [
    { key: "a", label: "평가손익", amount: 100 },
    { key: "b", label: "연간 이자", amount: -300 },
    { key: "c", label: "남긴 돈", amount: -200 },
  ];
  const keys = (html: string) => [...html.matchAll(/data-key="([^"]+)"/g)].map((m) => m[1]);
  it("기본(false)은 |값| 내림차순 재정렬(종전)", () => {
    expect(keys(renderToStaticMarkup(<CauseBarRows rows={rows} groupEstimated={false} />))).toEqual(["b", "c", "a"]);
  });
  it("keepOrder는 받은 순서 그대로, 3행은 접히지 않음", () => {
    const html = renderToStaticMarkup(<CauseBarRows rows={rows} groupEstimated={false} keepOrder />);
    expect(keys(html)).toEqual(["a", "b", "c"]);
    expect(html).not.toContain('data-testid="cause-more"');
  });
});

describe("등급 골든 6종 — computeAssetGrade 입력→출력 고정(성적표 화면 변경과 무관)", () => {
  const summary = (o: Partial<AssetSummary> = {}): AssetSummary => ({
    totalValue: 500_000_000, totalCost: 400_000_000, totalProfit: 100_000_000, totalProfitRate: 25, netAsset: 400_000_000,
    loanBalance: 100_000_000, cashValue: 50_000_000, ...o,
  } as AssetSummary);
  const report = (o: Partial<AssetReport> = {}): AssetReport => ({
    totalProfitRate: 10, priceGain: 1, currencyGain: 0, equity: 300_000_000, debtRatio: 20, annualInterest: 3_000_000,
    perClass: [{ label: "주식", value: 250_000_000 }, { label: "현금", value: 250_000_000 }], ...o,
  } as unknown as AssetReport);
  const inputs = (o: Partial<AssetGradeInputs> = {}): AssetGradeInputs => ({
    summary: summary(), report: report(), yearlyNetAssets: [{ year: 2024, netAsset: 300_000_000 }, { year: 2025, netAsset: 360_000_000 }],
    monthlySnapshots: [], topShare: 40, fxRatioSum: 10, dividend: { annual: 2_000_000, ready: true }, coverage: { value: 1_000_000, ready: true }, ...o,
  });
  const cases: Array<[string, AssetGradeInputs]> = [
    ["기본(대출·배당·해외 일부)", inputs()],
    ["해외 비중 큼", inputs({ fxRatioSum: 70, report: report({ currencyGain: 5_000_000 }) })],
    ["부채 없음", inputs({ summary: summary({ loanBalance: 0 }), report: report({ debtRatio: 0, annualInterest: 0 }) })],
    ["손실", inputs({ summary: summary({ totalProfit: -20_000_000, totalProfitRate: -5 }), report: report({ totalProfitRate: -5, priceGain: -1 }) })],
    ["배당 대기 중·커버리지 미확정", inputs({ dividend: { annual: 0, ready: false }, coverage: { value: 0, ready: false } })],
    ["무자산", inputs({ summary: summary({ totalValue: 0, totalCost: 0, totalProfit: 0, totalProfitRate: 0, loanBalance: 0, cashValue: 0 }), yearlyNetAssets: [] })],
  ];
  // 스냅샷 = 변경 전(main 52c265e3) computeAssetGrade 출력 — grade 파일·입력 구성을 안 건드렸음을 고정
  it.each(cases)("%s", (name, input) => {
    const g = computeAssetGrade(input);
    const snap = { overall: g.overall, tier: g.tier, scores: g.axes.map((a) => a.score) };
    expect(g.axes.map((a) => a.key)).toEqual(["growth", "earningQuality", "leverage", "diversification", "habit"]);
    expect(snap).toMatchSnapshot();
  });
  it("같은 입력은 입력을 변형하지 않고 항상 같은 결과(순수)", () => {
    const i = inputs();
    const before = JSON.stringify(i);
    expect(JSON.stringify(computeAssetGrade(i))).toBe(JSON.stringify(computeAssetGrade(i)));
    expect(JSON.stringify(i)).toBe(before);
  });
  it("grade 입력 구성은 성적표 소스에서 summary·report를 읽기만 한다(grade 파일 변경 0)", () => {
    const s = read(`${V}activity/asset-report-view.tsx`);
    expect(s).toContain("const grade = useMemo(() => computeAssetGrade({\n    summary,\n    report,");
  });
});

describe("주식 줄 등식 — computeStockTotals(KRW) = summary.stockFxProfit, 주식 줄 − stockProfit = stockCurrencyGain", () => {
  const RATES = { USD: 1400, JPY: 930 };
  const st = (o: Partial<Stock>): Stock => ({ id: "s", category: "domestic", name: "n", ticker: "T", quantity: 10, averagePrice: 1000, currentPrice: 1200, currency: "KRW", purchaseDate: "2020-01-01", ...o } as Stock);
  const data = (stocks: Stock[]): AssetData => ({ stocks, crypto: [], cash: [], realEstate: [], loans: [], physicalAssets: [], transactions: [] } as unknown as AssetData);
  const cases: Array<[string, Stock[]]> = [
    ["국내만", [st({ id: "a" })]],
    ["해외 USD(매입환율 있음)", [st({ id: "a", category: "foreign", currency: "USD", averagePrice: 100, currentPrice: 130, purchaseExchangeRate: 1300 })]],
    ["해외 USD(매입환율 없음)", [st({ id: "a", category: "foreign", currency: "USD", averagePrice: 100, currentPrice: 130 })]],
    ["해외 JPY(100엔당 매입환율)", [st({ id: "a", category: "foreign", currency: "JPY", averagePrice: 3000, currentPrice: 3300, purchaseExchangeRate: 900 })]],
    ["상장폐지 포함", [st({ id: "a" }), st({ id: "b", category: "foreign", currency: "USD", averagePrice: 100, currentPrice: 130, purchaseExchangeRate: 1300, inactiveStatus: "delisted" })]],
    ["다 판 종목(0주)·혼합", [st({ id: "a", quantity: 0 }), st({ id: "b", category: "foreign", currency: "USD", averagePrice: 50, currentPrice: 40, purchaseExchangeRate: 1450 }), st({ id: "c" })]],
    ["빈 목록", []],
  ];
  it.each(cases)("%s", (_n, stocks) => {
    const d = data(stocks);
    const t = computeStockTotals(d.stocks, RATES);
    const { stockValue } = computeNetAsset(d, RATES);
    const { stockCost, stockCurrencyGain } = computeAssetCost(d, RATES);
    const stockProfit = stockValue - stockCost;
    const stockFxProfit = stockProfit + stockCurrencyGain;
    expect(t.totalProfit).toBeCloseTo(stockFxProfit, 6);
    expect(t.totalProfit - stockProfit).toBeCloseTo(stockCurrencyGain, 6);
    expect(t.totalValue).toBeCloseTo(stockValue, 6);
  });
});

describe("저장·서버 diff 0(소스 단언)", () => {
  const files = ["report-tab.ts", "performance-hub.tsx", "change-hero.tsx"].map((f) => read(`${V}activity/${f}`));
  it("1차 변경 파일에 새 localStorage·sessionStorage 키·fetch 없음", () => {
    for (const s of files) {
      expect(s).not.toMatch(/sessionStorage\.|localStorage\.setItem/);
      expect(s).not.toMatch(/\bfetch\(/);
    }
    expect(read(`${V}activity/report-tab.ts`)).not.toMatch(/STORAGE_KEYS|localStorage|sessionStorage/);
  });
  it("새 GA 이벤트 0 — report-tab·허브 카드 변경에 track 호출 추가 없음", () => {
    expect(read(`${V}activity/report-tab.ts`)).not.toContain("track(");
  });
});
