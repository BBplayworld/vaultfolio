// 5.268 #595 — 투입 대비 성과 카드(v5): 요약(카운트업·흐름 막대·원장)·월 결산 추이·5축 막대·접힘 값 대조. 계산 불변(요약·computeStockTotals 값 그대로).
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
import { computeStockTotals } from "../../detail/asset-detail-tabs";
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

describe("투입 대비 성과 카드 v5 (5.268)", () => {
  const mixed = { stocks: [stock(1000, 50_000, 60_000)], cash: 40_000_000, debt: 20_000_000, profit: 12_000_000 }; // 주식 +10M(+20%), 모든 자산 평가손익 +12M(비주식 +2M), 이자 1M

  it("영웅 숫자 = 요약에서 파생(평가손익 12M − 연간 이자 1M = 11M), 퍼센트 알약, 탭 2개", () => {
    const { html } = render(mixed);
    expect(attr(html, "data-value", "perf-hero")).toBe(11_000_000);
    expect(html).toContain("이자 내고 남긴 돈");
    expect(html).toMatch(/data-testid="perf-hero-pill"[^>]*>[\s\S]*?\+12\.2%/);
    expect(html).toContain('data-testid="perf-mode-all"');
    expect(html).toContain('data-testid="perf-mode-stock"');
    expect(html).toContain('data-testid="perf-flow-track"');
    expect(html).toContain("흐름 다시 보기");
  });

  it("원장 행: 넣은 돈 · 평가손익 · 이자 · 남긴 돈, 부호 합이 맞는다", () => {
    const { html } = render(mixed);
    const v = (k: string) => attr(html, "data-value", `perf-ledger-row-${k}`);
    expect(v("base")).toBe(90_000_000);
    expect(v("gain")).toBe(12_000_000);
    expect(v("int")).toBe(-1_000_000);
    expect(v("net")).toBe(11_000_000);
    expect(v("gain") + v("int")).toBe(v("net"));
  });

  it("이자 0이면 이자 행 없음", () => {
    const html = render({ stocks: [stock(1000, 50_000, 60_000)], cash: 40_000_000, profit: 12_000_000 }).html;
    expect(html).not.toContain('data-testid="perf-ledger-row-int"');
  });

  it("주식만 보유(값 같음): 탭 없이 한 줄(`모든 자산 · 주식`), 정의 줄, 평가손익 행", () => {
    const { html, st } = render({ stocks: [stock(1000, 50_000, 60_000)] });
    expect(html).toContain("모든 자산 · 주식");
    expect(html).toContain("(지금 가진 종목)");
    expect(html).not.toContain('data-testid="perf-mode-stock"');
    expect(html).toContain("지금 가진 종목의 산 값 대비 · 판 종목·배당 제외");
    expect(html).toContain("= 평가손익");
    expect(attr(html, "data-value", "perf-hero")).toBe(Math.round(st.totalProfit));
  });

  it("주식 없음·상장폐지만: 탭 없음", () => {
    expect(render({ cash: 10_000_000 }).html).not.toContain('data-testid="perf-mode-stock"');
    const delisted = { ...stock(10, 100, 0), inactiveStatus: "delisted" } as Stock;
    expect(render({ stocks: [delisted], cash: 10_000_000 }).html).not.toContain('data-testid="perf-mode-stock"');
  });

  it("주식 줄 입력 = computeStockTotals(KRW) 값(소스 연결)·환차 줄은 환차 ≠ 0일 때만 전달", () => {
    const src = readFileSync(path.resolve(__dirname, "../asset-report-view.tsx"), "utf8");
    expect(src).toContain("{ cost: stockTotals.totalCost, profit: stockTotals.totalProfit, interest: 0, net: stockTotals.totalProfit }");
    expect(src).toContain("fxNote={Math.round(summary.stockCurrencyGain) !== 0}");
    expect(src).toContain("factStock={conclusionText(stockTotals.totalProfit, stockTotals.totalProfitRate, 0)}");
    expect(readFileSync(path.resolve(__dirname, "../performance-summary.tsx"), "utf8")).toContain("해외는 환율 변동 포함");
  });

  it("결론 문장 + 정보 힌트, 카드가 등급 Hero 위", () => {
    const { html } = render(mixed);
    expect(html).toContain("이자");
    expect(html.indexOf('data-testid="perf-summary"')).toBeLessThan(html.indexOf("5축 중"));
  });

  it("월 결산 추이: 확정월 유효 3개 이상일 때만, 이번 달 제외, 고정 선택 판독값 = breakdown 합 − cost.total", () => {
    const [m1, m2, m3] = prevMonths(3);
    const none = render({ ...mixed, monthly: [ms(m1, 110, 100), ms(m2, 105, 100)] }).html;
    expect(none).not.toContain('data-testid="report-trend"');
    const cur = kstTodayString().substring(0, 7);
    const html = render({ ...mixed, monthly: [ms(m1, 110, 100), ms(m2, 105, 100), ms(m3, 95, 100), ms(cur, 300, 100)] }).html;
    expect(html).toContain('data-testid="report-trend"');
    expect(attr(html, "data-months", "report-trend")).toBe(3);
    expect(html).toContain('data-testid="trend-chart"');
    // 처음 선택 = 가장 최근 확정월(m1: +10 / +10%)
    expect(attr(html, "data-value", "trend-readout-amount")).toBe(10);
    expect(Number(/data-testid="trend-readout-rate" data-value="(-?[\d.]+)"/.exec(html)?.[1])).toBe(10);
    expect(html).toContain("달을 누르면 그 달 금액이 고정돼요");
    expect(html).toMatch(/aria-label="월 결산 모든 자산 평가손익률\(이자 전\)/);
    // 이번 달(+200%)은 y축·선에 영향 없음
    expect(html).not.toContain("+200%");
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
  });

  it("5축 막대: 5줄, 막대 채움 = 점수 ÷ 5, 등급 요약 testid", () => {
    const { html } = render(mixed);
    const bars = [...html.matchAll(/data-testid="grade-bar-(\d)"(?: data-fill="([\d.]+)")?/g)];
    expect(bars.map((b) => b[1])).toEqual(["0", "1", "2", "3", "4"]);
    for (const b of bars) if (b[2] !== undefined) expect(Number(b[2])).toBeLessThanOrEqual(1);
    expect(html).toContain('data-testid="grade-tier"');
  });

  it("접근성: 추이·5축 막대는 role=img + aria-label, 영웅 값은 sr-only 문장", () => {
    const [m1, m2, m3] = prevMonths(3);
    const { html } = render({ ...mixed, monthly: [ms(m1, 110, 100), ms(m2, 105, 100), ms(m3, 95, 100)] });
    expect(html).toMatch(/role="img" aria-label="월 결산/);
    expect(html).toMatch(/role="img" aria-label="[^"]*점 \/ 5점/);
    expect(html).toMatch(/<span class="sr-only">이자 내고 남긴 돈 \+11,000,000원, \+12\.2%<\/span>/);
  });

  it("ui 금지어(왜·원인)·넣은 현금 없음", () => {
    const src = readFileSync(path.resolve(__dirname, "../asset-report-view.tsx"), "utf8");
    const card = src.slice(src.indexOf('data-testid="report-summary"'), src.indexOf("월 결산 추이(5.268"));
    expect(card).not.toMatch(/넣은 현금|>왜|원인/);
  });

  it("저장·서버 접근 0 — 새 파일에 storage·fetch·track 없음", () => {
    const files = ["../perf-motion-kit.ts", "../performance-summary.tsx", "../trend-card.tsx", "../grade-bars.tsx", "../../../../../../lib/report/performance-dots.ts", "../../../../../../lib/report/performance-flow.ts"];
    for (const f of files) {
      const src = readFileSync(path.resolve(__dirname, f), "utf8");
      expect(src, f).not.toMatch(/localStorage|sessionStorage|fetch\(|track\(/);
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

describe("모션 재생 조건(5.268 qa D1) — 같은 값 재마운트·접힘 토글에 재생 0", () => {
  const kit = readFileSync(path.resolve(__dirname, "../perf-motion-kit.ts"), "utf8");
  it("재생 기록(모듈 메모리): 같은 id·값이면 재생 완료로 본다, 값이 바뀌면 다시", async () => {
    const { playedRegistry } = await import("../perf-motion-kit");
    playedRegistry.reset();
    expect(playedRegistry.isPlayed("a", "1")).toBe(false);
    playedRegistry.mark("a", "1");
    expect(playedRegistry.isPlayed("a", "1")).toBe(true);
    expect(playedRegistry.isPlayed("a", "2")).toBe(false);
  });
  it("motion은 동적 import만(정적 import 없음), inView 1회, reduced-motion이면 duration 0·카운트업 없음", () => {
    expect(kit).toContain('import("motion")');
    expect(kit).not.toMatch(/^import .* from "motion"/m);
    expect(kit).toContain("inView");
    expect(kit).toContain("prefers-reduced-motion");
    expect(kit).toContain("{ duration: 0 }");
    expect(kit).toContain("if (opt.reduced)");
  });
  it("화면 컴포넌트에 CSS 진입 클래스(animate-in)를 두지 않는다(display 전환마다 재시작)", () => {
    for (const f of ["../performance-summary.tsx", "../trend-card.tsx", "../grade-bars.tsx"]) {
      expect(readFileSync(path.resolve(__dirname, f), "utf8"), f).not.toContain("animate-in");
    }
  });
  it("접힘 A 행은 진입 모션 없음(still), 접힘 B 넣은 돈 금액은 nowrap, 접힘 A 본문은 카드 폭(서브박스 밖)", () => {
    const src = readFileSync(path.resolve(__dirname, "../asset-report-view.tsx"), "utf8");
    expect(src).toContain("keepOrder still");
    expect(src).toContain('넣은 돈 <span className="whitespace-nowrap">{formatPriceByMode(Math.round(r.cost))}</span>');
    expect(src).toMatch(/<CollapsibleContent className="space-y-2 pt-3">\s*<CauseBarRows/);
  });
});
