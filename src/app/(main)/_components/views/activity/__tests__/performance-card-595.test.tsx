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
  // 요약(getAssetSummary)은 주식 원가를 '현재 환율'로 잡는다 = 매입 환율 원가 + 환차, 평가손익은 환차 제외
  const p = profit ?? st.totalProfit - fxGain;
  h.summary = { totalValue: st.totalCost + fxGain + cash + p, totalCost: st.totalCost + fxGain + cash, totalProfit: p }; // 지금 자산 = 넣은 돈 + 평가손익(요약 항등식)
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

describe("투입 대비 성과 카드 B′ (5.269)", () => {
  const mixed = { stocks: [stock(1000, 50_000, 60_000)], cash: 40_000_000, debt: 20_000_000, profit: 12_000_000 }; // 넣은 돈 90M, 평가손익 +12M, 대출 20M(5% = 이자 1M), 순자산 82M
  const v = (html: string, k: string) => attr(html, "data-value", `perf-ledger-row-${k}`);

  it("큰 금액 = 평가손익(kicker), `이자 내고 남긴 돈` 문구 없음, % 알약 + `넣은 돈 대비`, 탭 2개", () => {
    const { html } = render(mixed);
    expect(attr(html, "data-value", "perf-hero")).toBe(12_000_000);
    expect(html).toMatch(/<p[^>]*>평가손익<\/p>/);
    expect(html).not.toContain("이자 내고 남긴 돈");
    expect(html).toMatch(/data-testid="perf-hero-pill"[^>]*>[\s\S]*?\+13\.3%/); // 12M ÷ 90M
    expect(html).toContain('data-testid="perf-pill-denom"');
    expect(html).toContain("넣은 돈 대비");
    expect(html).toContain('data-testid="perf-mode-all"');
    expect(html).toContain('data-testid="perf-mode-stock"');
    expect(html).toContain('data-testid="perf-flow-track"');
  });

  it("원장: 넣은 돈 / + 평가손익 / = 지금 자산 / − 대출 / = 순자산 — 항등식 2개(홈 Hero와 같은 summary.netAsset, 원 단위)", () => {
    const { html } = render(mixed);
    expect(v(html, "base")).toBe(90_000_000);
    expect(v(html, "gain")).toBe(12_000_000);
    expect(v(html, "asset")).toBe(102_000_000);
    expect(v(html, "loan")).toBe(-20_000_000);
    expect(v(html, "net")).toBe(82_000_000);
    expect(v(html, "base") + v(html, "gain")).toBe(v(html, "asset"));
    expect(v(html, "asset") + v(html, "loan")).toBe(v(html, "net"));
    expect(html).not.toContain('data-testid="perf-ledger-row-deposit"');
    expect(html).not.toContain('data-testid="perf-ledger-row-debt"');
    const ledger = html.slice(html.indexOf('data-testid="perf-ledger-row-base"'), html.indexOf('data-testid="perf-replay"'));
    expect(ledger).toContain("= 지금 자산");
    expect(ledger).toContain("− 대출");
    expect(ledger).toContain("= 순자산");
    expect(ledger).not.toContain("빌린 돈");
  });

  it("빌린 돈 0이면 원장 3행(넣은 돈 + 평가손익 = 순자산)", () => {
    const { html } = render({ stocks: [stock(1000, 50_000, 60_000)], cash: 40_000_000, profit: 12_000_000 });
    expect(html).not.toContain('data-testid="perf-ledger-row-loan"');
    expect(html).not.toContain('data-testid="perf-ledger-row-asset"');
    expect(v(html, "base") + v(html, "gain")).toBe(v(html, "net"));
  });

  it("순자산은 숫자 글자만 주황 — 큰 금액·알약·막대·점에는 주황 0", () => {
    const { html } = render(mixed);
    const orange = html.match(/[^>]*text-orange-[^>]*>/g) ?? [];
    expect(orange.length).toBe(2); // 원장 `= 순자산` + 접힘 `= 순자산`(같은 값·숫자 글자만)
    expect(html.slice(html.indexOf('data-testid="perf-hero"'), html.indexOf('data-testid="perf-flow-track"'))).not.toContain("orange");
  });

  it("히어로 아래 문장 0줄: 이자 문장·결론 문장·판 종목 줄 없음(모든 자산 탭), 안내는 ⓘ", () => {
    const { html } = render(mixed);
    expect(html).not.toContain('data-testid="perf-fact-interest"');
    expect(html).not.toContain("이자를 내고도");
    expect(html).not.toContain("빠져 있어요");
    expect(html).not.toContain('data-testid="perf-fact-excluded"');
    const src = readFileSync(path.resolve(__dirname, "../asset-report-view.tsx"), "utf8");
    expect(src).toContain("판 종목·배당을 뺀 값이고, 해외는 환율 변동이 포함돼요");
  });

  it("화면 기준 D·P: 환차가 있으면 넣은 돈 −fx, 평가손익 +fx(합·순자산 불변)", () => {
    const base = render({ ...mixed, fxGain: 0 }).html;
    const fx = render({ ...mixed, fxGain: 2_000_000 }).html;
    // 요약 원가가 환차만큼 커져도(현재 환율 원가) 화면 넣은 돈은 매입 환율 기준 그대로, 평가손익은 환차만큼 늘어난다
    expect(v(fx, "base")).toBe(v(base, "base"));
    expect(v(fx, "gain")).toBe(v(base, "gain") + 2_000_000);
    expect(v(fx, "asset") + v(fx, "loan")).toBe(v(fx, "net"));
  });

  it("주식만 보유(값 같음, 국내·해외 모두): 탭 없이 한 줄, 같은 원장 3행, 해외만이어도 병합", () => {
    const dom = render({ stocks: [stock(1000, 50_000, 60_000)] });
    expect(dom.html).toContain("모든 자산 · 주식");
    expect(dom.html).not.toContain('data-testid="perf-mode-stock"');
    expect(v(dom.html, "gain")).toBe(Math.round(dom.st.totalProfit));
    expect(v(dom.html, "base") + v(dom.html, "gain")).toBe(v(dom.html, "net"));
    // 해외만: 요약은 현재 환율 원가(fx 제외 손익) — D·P로 읽으면 주식 줄(매입 환율)과 같아져 병합
    const us = stock(10, 100, 110); us.category = "foreign"; us.currency = "USD"; (us as Stock & { purchaseExchangeRate?: number }).purchaseExchangeRate = 1300;
    const st = computeStockTotals([us], { USD: 1400, JPY: 900 });
    const fx = (1400 - 1300) * 10 * 100; // stockCurrencyGain
    const r = render({ stocks: [us], fxGain: fx, profit: st.totalProfit - fx });
    expect(r.html).not.toContain('data-testid="perf-mode-stock"');
    expect(r.html).toContain('data-testid="perf-fact-excluded"');
    expect(r.html).toContain("판 종목·배당 제외");
    expect(r.html).toContain("해외는 환율 포함");
  });

  it("주식 없음·상장폐지만: 탭 없음", () => {
    expect(render({ cash: 10_000_000 }).html).not.toContain('data-testid="perf-mode-stock"');
    const delisted = { ...stock(10, 100, 0), inactiveStatus: "delisted" } as Stock;
    expect(render({ stocks: [delisted], cash: 10_000_000 }).html).not.toContain('data-testid="perf-mode-stock"');
  });

  it("주식 줄 입력 = computeStockTotals(KRW)(소스 연결), 화면 기준은 performance-basis 한 곳", () => {
    const src = readFileSync(path.resolve(__dirname, "../asset-report-view.tsx"), "utf8");
    expect(src).toContain("{ cost: stockTotals.totalCost, profit: stockTotals.totalProfit, interest: 0, net: stockTotals.totalProfit }");
    expect(src).toContain("computeBasis(summary, report.annualInterest)");
    expect(src).not.toContain("factStock=");
    expect(src).not.toContain("factAll=");
    expect(readFileSync(path.resolve(__dirname, "../performance-summary.tsx"), "utf8")).toContain("해외는 환율 포함");
  });

  it("분모 표기 없는 % 0 — 알약 `넣은 돈 대비`, 접힘 `내 돈 대비`(평가손익·이자 뺀 평가손익 두 곳)", () => {
    const { html } = render(mixed);
    expect(html.match(/data-testid="perf-pill-denom"/g)).toHaveLength(1);
    const panel = html.slice(html.indexOf('data-testid="report-mine-trigger"'));
    expect(panel.match(/내 돈 대비/g)!.length).toBeGreaterThanOrEqual(2);
    for (const id of ["mine-row-gain", "mine-row-after"]) expect(panel.slice(panel.indexOf(`data-testid="${id}"`), panel.indexOf(`data-testid="${id}"`) + 700)).toMatch(/[+−]\d+\.\d%<\/span>|내 돈 대비/);
  });

  it("% 알약 줄: 알약·`넣은 돈 대비` 같은 줄 items-center, 알약에 자체 세로 여백 없음, 낱말 leading-none(세로 중심 정렬)", () => {
    const { html } = render(mixed);
    expect(html).toMatch(/data-testid="perf-pill-row" class="[^"]*items-center/);
    const pill = html.match(/<div data-testid="perf-hero-pill"[^>]*class="([^"]*)"/)![1];
    expect(pill).not.toMatch(/(^|\s)mt-/);
    expect(html).toMatch(/data-testid="perf-pill-denom" class="[^"]*leading-none/);
  });

  it("5축 펼침: 근거 금액 1문장 12px(axis-fact), 나머지는 12px muted 보조 문단(axis-fact-sub)", () => {
    const { html } = render(mixed);
    for (const k of ["growth", "earningQuality", "leverage", "diversification", "habit"]) {
      const m = html.match(new RegExp(`<p data-testid="axis-fact-${k}" class="([^"]*)">([^<]*)</p>`));
      if (!m) continue; // 측정불가·잠정이면 기존 문구
      expect(m[1]).toContain("text-xs");
      expect(m[2].split(/(?<=요\.)\s/).length).toBe(1); // 한 문장
    }
    expect(html).toMatch(/data-testid="axis-fact-sub-\w+" class="[^"]*text-xs[^"]*text-muted-foreground/);
  });

  it("카드가 등급 Hero 위", () => {
    const { html } = render(mixed);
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
    expect(html).toContain('data-testid="trend-sub"');
    expect(html).toContain("모든 자산 월말 평가손익 · 이자 전");
    expect(html).not.toContain("환율 변동 제외");
    expect(html).toMatch(/aria-label="모든 자산 월말 평가손익률\(이자 전/);
    // 이번 달(+200%)은 y축·선에 영향 없음
    expect(html).not.toContain("+200%");
  });

  it("추이: breakdown·cost 없는 달·cost ≤ 0은 건너뛴다", () => {
    const [m1, m2, m3, m4] = prevMonths(4);
    const old = { month: m4, netAsset: 1, financialAsset: 1 } as MonthlyAssetSnapshot;
    const html = render({ ...mixed, monthly: [ms(m1, 110, 100), ms(m2, 105, 100), ms(m3, 95, 0), old] }).html;
    expect(html).not.toContain('data-testid="report-trend"');
  });

  it("내 돈 기준으로 보기: 행 8개·항등식 3개 원 단위·순자산 = 원장 = 홈, 설명 문장 0, 이자 0이면 이자 묶음 없음", () => {
    const { html } = render(mixed);
    const mv = (k: string) => attr(html, "data-value", `mine-row-${k}`);
    expect(html).toContain("내 돈 기준으로 보기");
    expect(html).toContain("1년 이자 빼면");
    expect([...html.matchAll(/data-testid="mine-row-(\w+)"/g)].map((m) => m[1])).toEqual(["base", "loan", "equity", "gain", "net", "interest", "after"]);
    expect(mv("base")).toBe(90_000_000);
    expect(mv("loan")).toBe(-20_000_000);
    expect(mv("equity") ).toBe(70_000_000);
    expect(mv("base") + mv("loan")).toBe(mv("equity")); // 1 − 2 − 3 = 4
    expect(mv("equity") + mv("gain")).toBe(mv("net")); // 4 + 5 = 6
    expect(mv("net")).toBe(v(html, "net")); // 원장 순자산 = 접힘 순자산(홈과 같은 값)
    expect(mv("gain") + mv("interest")).toBe(mv("after")); // 5 − 7 = 8
    expect(mv("after")).toBe(11_000_000);
    expect(html).toContain("+17.1% 내 돈 대비"); // 12M ÷ 70M
    const none = render({ stocks: [stock(1000, 50_000, 60_000)], cash: 40_000_000, profit: 12_000_000 }).html;
    expect(none).not.toContain('data-testid="report-mine-trigger"');
  });

  it("D8 — 평가손익이 음수면 접힘 행 라벨은 `− 평가손익`(원장과 같은 규칙), 부호와 값이 모순되지 않는다", () => {
    const loss = render({ stocks: [stock(1000, 50_000, 45_000)], cash: 40_000_000, debt: 20_000_000, profit: -5_000_000 }).html;
    const panel = loss.slice(loss.indexOf('data-testid="mine-row-gain"'), loss.indexOf('data-testid="mine-row-net"'));
    expect(panel).toContain("− 평가손익");
    expect(panel).not.toContain("+ 평가손익");
    expect(panel).toMatch(/−[\d,]+원/);
    const src = readFileSync(path.resolve(__dirname, "../mine-fold.tsx"), "utf8");
    expect(src).toContain('label={rows.gain < 0 ? "− 평가손익" : "+ 평가손익"}');
    expect(src).toContain('label="= 이자 뺀 평가손익"'); // `=` 접두는 부호가 아니라 합계 표시
  });

  it("주식 탭에서는 접힘 DOM 0(소스 조건) — 모드를 화면 쪽이 안다", () => {
    const src = readFileSync(path.resolve(__dirname, "../asset-report-view.tsx"), "utf8");
    expect(src).toContain('perfMode === "all" && !stockOnly && (basis.hasDebt || mine.interest > 0)');
    expect(src).toContain("onModeChange={setPerfMode}");
    expect(readFileSync(path.resolve(__dirname, "../performance-summary.tsx"), "utf8")).toContain("onModeChange?.(effMode)");
  });

  it("5축 막대: 5줄, 막대 채움 = 점수 ÷ 5, 등급 요약 testid", () => {
    const { html } = render(mixed);
    const bars = [...html.matchAll(/data-testid="grade-bar-(\d)"(?: data-fill="([\d.]+)")?/g)];
    expect(bars.map((b) => b[1])).toEqual(["0", "1", "2", "3", "4"]);
    for (const b of bars) if (b[2] !== undefined) expect(Number(b[2])).toBeLessThanOrEqual(1);
    expect(html).toContain('data-testid="grade-tier"');
  });

  it("접근성: 추이·5축 막대는 role=img + aria-label, 영웅 값은 sr-only 문장(분모 낱말 포함)", () => {
    const [m1, m2, m3] = prevMonths(3);
    const { html } = render({ ...mixed, monthly: [ms(m1, 110, 100), ms(m2, 105, 100), ms(m3, 95, 100)] });
    expect(html).toMatch(/role="img" aria-label="모든 자산 월말/);
    expect(html).toMatch(/role="img" aria-label="[^"]*점 \/ 5점/);
    expect(html).toMatch(/<span class="sr-only">평가손익 \+12,000,000원, 넣은 돈 대비 \+13\.3%<\/span>/);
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
  it("내 돈 기준 접힘·5축 새 행은 정적(motion 호출·카운트업 없음), 이자 행은 40px 히트 버튼", () => {
    const m = readFileSync(path.resolve(__dirname, "../mine-fold.tsx"), "utf8");
    for (const t of ["loadMotion", "countUp", "data-countup", "motion/react"]) expect(m).not.toContain(t);
    expect(m).toContain("min-h-10");
    expect(m).toContain("mine-loan-item");
  });
});
