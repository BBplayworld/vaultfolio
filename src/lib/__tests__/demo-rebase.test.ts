// 4.94 #183 S3 — 체험 데모(demo-data.json) 재기준: 순자산 = 웰컴 ±1%, 전일 대비 |Δ| ≤ 0.5%, 허브·결산·7일 원인 일관.
// 기준 시세 가정: JSON의 currentPrice와 환율 USD 1400·JPY 925(@M0 스냅샷 fx와 같은 값). 실시간 시세는 주입 시점 가격이 아니라 JSON 가격을 덮어쓰며 변동하므로
// 스트레스(주식·코인 ±10%, USD ±3%)에서도 |Δ| ≤ 0.5%가 유지되는지를 함께 본다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { pickRebaseRef, rebaseDemoRows, rebaseDemoYearlyEnds, rebaseRatio } from "../preview/demo-live-rebase";
import { materializeDemo } from "../preview/demo-payload";
import { computeAssetCost, computeNetAsset } from "@/contexts/asset-data-context";
import { buildLiveAttributionCurr } from "../report/asset-report";
import { resolveSettlementWindow, UNRECORDED_HINT_RATIO } from "../report/settlement";
import { computeSettlementCauses, MONTH_CAUSE_VISIBLE, orderMonthCauses, settlementDelta } from "@/app/(main)/_components/views/activity/change-hero";
import type { AssetData, DailyAssetSnapshot, MonthlyAssetSnapshot } from "@/types/asset";
import { computeAttributionView, mapWeekCauses, resolveWeekHero, weekFallbackSince, weekSinceDate } from "@/app/(main)/_components/views/activity/week-attribution";
import { dayYesterday } from "@/app/(main)/_components/views/activity/use-day-hero";
import { buildYearSettlementModel, yearCauseRows } from "@/app/(main)/_components/views/activity/year-settlement-block";
import { withDisplayCurrentYear } from "@/lib/asset/yearly-auto";
import previewData from "@/app/(main)/_components/layout/onboarding/welcome-preview-data.json";
import { getMultiplier } from "@/app/(main)/_components/views/detail/asset-detail-tabs";
import { formatHeroPct } from "@/lib/report/hero-cause-display";

const demoRaw = JSON.parse(readFileSync(path.resolve(__dirname, "../preview/demo-data.json"), "utf8"));
const TODAY = "2026-11-13";
const BASE = { USD: 1400, JPY: 925 };
type P = { assetData: AssetData; snapshots: { monthly: MonthlyAssetSnapshot[]; daily: (MonthlyAssetSnapshot & { date: string })[] } };
const load = (today = TODAY) => materializeDemo(demoRaw, today) as unknown as P;

// 시스템 시각 고정(C176, 5.192) — 원인분해 끝점(buildLiveAttributionCurr)의 날짜가 시스템 시각을 따른다.
// 작성 시점(TODAY)으로 고정해 실행 날짜와 무관하게 같은 결과를 낸다(케이스별 today는 체험 데이터 기준일만 바꾼다)
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(`${TODAY}T03:00:00Z`)); });
afterEach(() => { vi.useRealTimers(); });

/** 시세 스트레스 — 주식·코인 가격 ×pm, USD 환율 ×fm */
function stress(data: AssetData, pm: number, fm: number): { data: AssetData; rates: { USD: number; JPY: number } } {
  return {
    data: {
      ...data,
      stocks: data.stocks.map((s) => ({ ...s, currentPrice: s.currentPrice * pm })),
      crypto: data.crypto.map((c) => ({ ...c, currentPrice: c.currentPrice * pm })),
    },
    rates: { USD: BASE.USD * fm, JPY: BASE.JPY },
  };
}

function causesFrom(p: P, data: AssetData, rates: typeof BASE, start: MonthlyAssetSnapshot | null, startDate: string | null, today: string, w?: ReturnType<typeof resolveSettlementWindow>) {
  const n = computeNetAsset(data, rates);
  const c = computeAssetCost(data, rates);
  const live = buildLiveAttributionCurr(data, rates, { ...n, ...c } as never);
  const win = w ?? ({ start, end: null, startDate, endDate: today } as never);
  const { delta } = settlementDelta(win as never, n.netAsset);
  const { mapped } = computeSettlementCauses({
    start, end: null, live, deltaNet: delta, startDate, endDate: today, liveCash: n.cashValue, exchangeHistory: {}, assetData: data, rates,
  });
  return { delta, unrecorded: mapped.causes.find((x) => x.key === "unrecorded")?.amount ?? 0, sum: mapped.causes.reduce((s, x) => s + x.amount, 0), net: n.netAsset };
}

// 웰컴 미리보기 계산(welcome-guide.tsx 상단 정적 계산과 같은 식, gross 분모)
type WelcomeJson = { exchangeRates: { USD: number; JPY: number }; stocks: { quantity: number; currentPrice: number; currency: string }[]; realEstateValue: number; loanValue: number; cryptoValue: number; cashValue: number; dailyProfit: number; dailyProfitRate: number };
const W = previewData as unknown as WelcomeJson;
function welcomeComposition() {
  const stock = W.stocks.reduce((s, x) => s + x.quantity * x.currentPrice * getMultiplier(x.currency, W.exchangeRates), 0);
  const financial = stock + W.cryptoValue + W.cashValue;
  const total = W.realEstateValue + financial;
  const gross = total + W.loanValue;
  return { net: total - W.loanValue, re: (W.realEstateValue / gross) * 100, fin: (financial / gross) * 100, debt: (W.loanValue / gross) * 100 };
}

describe("체험 순자산 = 웰컴 미리보기 ±1% (안 B, demo_re_1.currentValue만)", () => {
  const welcome = welcomeComposition().net;
  it("웰컴 합계 550,610,000원(기준값 확인, 5.197 C27 체험 기준 → 5.198 비중 재조정 값)", () => expect(welcome).toBe(550_610_000));
  it("체험 JSON 가격 기준 순자산이 웰컴 합계 ±1% 안", () => {
    const net = computeNetAsset(load().assetData, BASE).netAsset;
    expect(Math.abs(net - welcome) / welcome).toBeLessThanOrEqual(0.01);
  });
  // 5.198 #410: 부동산 매입가·현재가 같은 배율(×0.8075) — 수익률 그대로
  it("부동산: 현재가 약 4.33억·매입가 4.04억(수익률 +5~10%), 연 탭 증감 0~15%", () => {
    const p = load();
    const re = p.assetData.realEstate[0];
    expect(re.purchasePrice).toBe(403_750_000);
    expect(re.currentValue / re.purchasePrice).toBeGreaterThan(1.05);
    expect(re.currentValue / re.purchasePrice).toBeLessThan(1.1);
    const py = (p.assetData.yearlyNetAssets as { netAsset: number }[])[0].netAsset;
    const net = computeNetAsset(p.assetData, BASE).netAsset;
    expect((net - py) / py).toBeGreaterThan(0);
    expect((net - py) / py).toBeLessThan(0.15);
  });
});

// 5.197 C27 — 같은 '예시' 라벨 아래 웰컴 미리보기와 체험 홈의 구성·순자산·전일 대비가 같아야 한다(qa-welcome-trial-composition)
describe("웰컴 미리보기 = 체험 홈 구성(C27, gross 분모)", () => {
  const trialOf = () => {
    const p = load();
    const n = computeNetAsset(p.assetData, BASE);
    const debt = n.loanBalance + n.tenantDepositTotal;
    const gross = n.totalValue + debt;
    const d1 = p.snapshots.daily.find((d) => d.date === "2026-11-12")!.netAsset;
    const delta = n.netAsset - d1;
    return { net: n.netAsset, re: (n.realEstateValue / gross) * 100, fin: (n.financialAsset / gross) * 100, debt: (debt / gross) * 100, delta, pct: (delta / d1) * 100 };
  };
  it("부동산·금융자산·부채 % 차 ≤ 0.5%p", () => {
    const w = welcomeComposition();
    const t = trialOf();
    expect(Math.abs(w.re - t.re)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(w.fin - t.fin)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(w.debt - t.debt)).toBeLessThanOrEqual(0.5);
  });
  it("순자산 차 ≤ 1%", () => {
    const w = welcomeComposition();
    const t = trialOf();
    expect(Math.abs(w.net - t.net) / t.net).toBeLessThanOrEqual(0.01);
  });
  it("전일 대비 부호·표시 % 일치(웰컴 고정값 vs 체험 어제 기록 기준)", () => {
    const t = trialOf();
    expect(Math.sign(W.dailyProfit)).toBe(Math.sign(t.delta));
    expect(formatHeroPct(W.dailyProfitRate)).toBe(formatHeroPct(t.pct));
    expect(Math.abs(W.dailyProfit - t.delta)).toBeLessThanOrEqual(Math.abs(t.net) * 0.001);
  });
  it("환율은 체험 기준 시세(USD 1400·JPY 925)와 같다", () => expect(W.exchangeRates).toEqual(BASE));
});

describe("체험 홈 Hero 전일 대비 |Δ| ≤ 순자산의 0.5%", () => {
  const yesterday = (p: P) => p.snapshots.daily.find((d) => d.date === "2026-11-12")!;
  it("기준 시세에서 어제 기록과 현재 순자산 차 ≤ 0.5%", () => {
    const p = load();
    const net = computeNetAsset(p.assetData, BASE).netAsset;
    expect(Math.abs(net - yesterday(p).netAsset) / net).toBeLessThanOrEqual(0.005);
  });
  it.each([
    ["주식·코인 +10%", 1.1, 1],
    ["주식·코인 -10%", 0.9, 1],
    ["USD +3%", 1, 1.03],
    ["USD -3%", 1, 0.97],
    ["모두 불리하게(+10%·+3%)", 1.1, 1.03],
    ["모두 불리하게(-10%·-3%)", 0.9, 0.97],
  ])("스트레스 %s 후에도 ≤ 0.5%(실시간 시세 재기준 R1 경로)", (_n, pm, fm) => {
    // 5.198 #410: 금융 비중 30%(주식·코인 약 1.4억)에서는 재기준 없이 시세 ±10%가 순자산 2%를 넘는다.
    // 데모·체험이 실제로 쓰는 경로(어제 기록을 지금 평가 배율로 옮기는 rebaseDemoRows)로 본다 — 4.94 의도(가짜 전일 대비 없음) 그대로
    const p = load();
    const s = stress(p.assetData, pm, fm);
    const r = rebased(p, s.data, s.rates, TODAY);
    const yest = r.daily.find((d) => d.date === "2026-11-12")!;
    expect(Math.abs(r.n.netAsset - yest.netAsset) / r.n.netAsset).toBeLessThanOrEqual(0.005);
  });
  it("D-1 ≥ D-2 유지(4.92)", () => {
    const d = load().snapshots.daily;
    expect(d.find((x) => x.date === "2026-11-12")!.netAsset).toBeGreaterThanOrEqual(d.find((x) => x.date === "2026-11-11")!.netAsset);
  });
});

describe("체험 7일·허브·결산 — 기록 안 된 변화 < 50%", () => {
  it.each(["2026-11-13", "2026-12-20", "2027-03-05"])("%s: 7일(D-7 → 현재)", (today) => {
    vi.setSystemTime(new Date(`${today}T03:00:00Z`)); // 5.193: 실시간 끝점 날짜 = 기준일(C176). 11-13 고정이면 3/1 입금이 구간 밖으로 빠진다
    const p = load(today);
    const d7 = p.snapshots.daily.find((d) => d.breakdown)!;
    const start = { ...d7, month: d7.date.slice(0, 7) } as MonthlyAssetSnapshot;
    for (const [pm, fm] of [[1, 1], [1.1, 1.03], [0.9, 0.97]]) {
      const s = stress(p.assetData, pm, fm);
      const r = causesFrom(p, s.data, s.rates, start, d7.date, today);
      expect(Math.abs(r.unrecorded)).toBeLessThan(Math.abs(r.delta) * UNRECORDED_HINT_RATIO);
      expect(r.sum).toBe(r.delta);
    }
  });
  it.each(["2026-11-13", "2026-12-20"])("%s: 허브·결산(직전 월 기록 → 현재) 증감이 상식 범위이고 원인 합 = Hero 증감", (today) => {
    vi.setSystemTime(new Date(`${today}T03:00:00Z`)); // 5.193: 기준일 고정(C176)
    const p = load(today);
    const w = resolveSettlementWindow(p.snapshots.monthly, today.slice(0, 7), today);
    expect(w.start?.breakdown).toBeTruthy();
    const r = causesFrom(p, p.assetData, BASE, w.start, w.startDate, today, w);
    expect(Math.abs(r.delta) / r.net).toBeLessThan(0.05);
    expect(Math.abs(r.unrecorded)).toBeLessThan(Math.abs(r.delta) * UNRECORDED_HINT_RATIO);
    expect(r.sum).toBe(r.delta);
  });
  it("직전 월 기록의 구성이 보유 종목×JSON 가격과 같은 수준(주식 ±10%)", () => {
    const p = load();
    const stocks = computeNetAsset(p.assetData, BASE).stockValue;
    const m1 = p.snapshots.monthly.filter((m) => m.breakdown).at(-1)!;
    expect(Math.abs(m1.breakdown!.stocks - stocks) / stocks).toBeLessThan(0.1);
  });
});

// ui-review R1 — 체험은 실시간 시세로 JSON 가격을 덮어쓴다. 스냅샷을 현재 평가/기준 평가 배율로 재기준(demo-live-rebase)하면
// 시세가 얼마나 움직여도 전일 대비·7일·허브가 가짜 급등락이 되지 않는다.

/** 실제 시세 근사(2026-11 ui-review 관측: 삼성 213,500·하이닉스 1,288,500·AAPL 354.88·BTC 95,840,000, USD 1470) */
const REAL: Record<string, number> = {
  demo_st_samsung: 213_500, demo_st_hynix: 1_288_500, demo_st_aapl: 354.88, demo_st_nvda: 190,
  demo_st_pension: 26_000, demo_st_isa: 105_000, demo_cr_btc: 95_840_000,
};

function liveAt(p: P, scale: number, usd: number) {
  const data = {
    ...p.assetData,
    stocks: p.assetData.stocks.map((s) => ({ ...s, currentPrice: (REAL[s.id] ?? s.currentPrice) * scale })),
    crypto: p.assetData.crypto.map((c) => ({ ...c, currentPrice: (REAL[c.id] ?? c.currentPrice) * scale })),
  } as AssetData;
  return { data, rates: { USD: usd, JPY: 925 } };
}

function rebased(p: P, data: AssetData, rates: typeof BASE, today: string) {
  const ref = pickRebaseRef(p.snapshots.daily as never, today)!;
  const n = computeNetAsset(data, rates);
  const ks = rebaseRatio(n.stockValue, ref.stocks);
  const kc = rebaseRatio(n.cryptoValue, ref.crypto);
  return {
    n,
    daily: rebaseDemoRows(p.snapshots.daily as never, ref, ks, kc) as unknown as P["snapshots"]["daily"],
    monthly: rebaseDemoRows(p.snapshots.monthly as never, ref, ks, kc) as unknown as MonthlyAssetSnapshot[],
  };
}

describe("실시간 시세 재기준(R1) — 실제 시세 근사 + 0.4x~2.5x 드리프트", () => {
  it("재기준 없이는 실제 시세에서 가짜 급등(회귀 확인)", () => {
    const p = load();
    const { data, rates } = liveAt(p, 1, 1470);
    const n = computeNetAsset(data, rates).netAsset;
    const d1 = p.snapshots.daily.find((d) => d.date === "2026-11-12")!.netAsset;
    expect(Math.abs(n - d1) / n).toBeGreaterThan(0.02);
  });
  it.each([0.4, 0.7, 1, 1.5, 2.5])("시세 ×%s·USD 1470: 전일 대비 |Δ| ≤ 0.5%, 7일 기록 안 된 변화 < 50%, 허브·결산 원인 합 = 증감", (scale) => {
    for (const today of ["2026-11-13", "2026-12-20"]) {
      vi.setSystemTime(new Date(`${today}T03:00:00Z`)); // 5.193: 기준일 고정(C176)
      const p = load(today);
      const { data, rates } = liveAt(p, scale, 1470);
      const r = rebased(p, data, rates, today);
      const yest = r.daily.find((d) => d.date === "2026-11-12" || d.date === `${today.slice(0, 8)}${String(Number(today.slice(8)) - 1).padStart(2, "0")}`)!;
      expect(Math.abs(r.n.netAsset - yest.netAsset) / r.n.netAsset).toBeLessThanOrEqual(0.005);
      const d7 = r.daily.find((d) => d.breakdown)!;
      const s7 = { ...d7, month: d7.date.slice(0, 7) } as MonthlyAssetSnapshot;
      const c7 = causesFrom(p, data, rates, s7, d7.date, today);
      expect(Math.abs(c7.unrecorded)).toBeLessThan(Math.abs(c7.delta) * UNRECORDED_HINT_RATIO);
      const w = resolveSettlementWindow(r.monthly, today.slice(0, 7), today);
      const cm = causesFrom(p, data, rates, w.start, w.startDate, today, w);
      expect(Math.abs(cm.delta) / cm.net).toBeLessThan(0.05); // 허브 +5.4% 같은 가짜 급등 없음
      expect(Math.abs(cm.unrecorded)).toBeLessThan(Math.abs(cm.delta) * UNRECORDED_HINT_RATIO);
      expect(cm.sum).toBe(cm.delta);
    }
  });
  it("부동산·현금·대출·투입원가는 그대로, net-only 기록도 같은 몫만 이동", () => {
    const p = load();
    const { data, rates } = liveAt(p, 2.5, 1470);
    const r = rebased(p, data, rates, TODAY);
    const o = p.snapshots.daily.find((d) => d.date === "2026-11-12")! as never as { breakdown: Record<string, number>; cost: unknown };
    const n = r.daily.find((d) => d.date === "2026-11-12")! as never as { breakdown: Record<string, number>; cost: unknown };
    for (const k of ["realEstate", "cash", "loans"]) expect(n.breakdown[k]).toBe(o.breakdown[k]);
    expect(n.cost).toEqual(o.cost);
    const net0 = p.snapshots.daily.find((d) => !d.breakdown)!.netAsset;
    expect(r.daily.find((d) => !d.breakdown)!.netAsset).toBeGreaterThan(net0);
  });
  it("배율 1이면 값 불변, 입력은 바꾸지 않는다", () => {
    const p = load();
    const before = JSON.stringify(p.snapshots.daily);
    expect(rebaseDemoRows(p.snapshots.daily as never, { stocks: 1, crypto: 1 }, 1, 1)).toEqual(p.snapshots.daily);
    expect(JSON.stringify(p.snapshots.daily)).toBe(before);
    expect(rebaseRatio(5, 0)).toBe(1);
  });
});

// ── 5.193 #398 체험 첫인상 — 화면과 같은 함수로 일·주·월·연 원인을 계산해 기준일 스윕으로 고정한다 ──
// 계산 조건(spec §8): materializeDemo, JSON 가격(체험은 시세 갱신 없음), USD 1430·JPY 925, rebaseDemoRows, 시스템 시각 = 기준일 03:00Z(C176)
const SCREEN_RATES = { USD: 1430, JPY: 925 };

interface ScreenCauses { delta: number; causes: { key: string; amount: number }[] }
interface ScreenMonth extends ScreenCauses { month: string; valuation: number }
interface ScreenYear extends ScreenCauses { title: string; total: number; period: number | null; conclusion: { n: number; m: number } | null; rows: { key: string; amount: number }[] }

/** 기준일 하나의 체험 성과 › 자산 변화 4기간(일·주는 Hero 경로, 월은 보이는 결산 창 전부, 연은 표시용 올해 항목 포함) */
function screensAt(today: string): { day: ScreenCauses | null; week: ScreenCauses | null; months: ScreenMonth[]; year: ScreenYear | null } {
  vi.setSystemTime(new Date(`${today}T03:00:00Z`));
  const p = load(today);
  const data = p.assetData;
  const n = computeNetAsset(data, SCREEN_RATES);
  const summary = { ...n, ...computeAssetCost(data, SCREEN_RATES) } as never;
  const ref = pickRebaseRef(p.snapshots.daily as never, today)!;
  const ks = rebaseRatio(n.stockValue, ref.stocks);
  const kc = rebaseRatio(n.cryptoValue, ref.crypto);
  const daily = rebaseDemoRows(p.snapshots.daily as never, ref, ks, kc) as unknown as DailyAssetSnapshot[];
  const monthly = rebaseDemoRows(p.snapshots.monthly as never, ref, ks, kc) as unknown as MonthlyAssetSnapshot[];
  const args = { assetData: data, rates: SCREEN_RATES, summary, daily, monthly, exchangeHistory: {} };
  const asLines = (v: ReturnType<typeof computeAttributionView>): ScreenCauses | null => {
    if (!v) return null;
    const m = mapWeekCauses(v);
    return { delta: m.deltaNet, causes: m.causes };
  };
  const day = asLines(computeAttributionView({ ...args, sinceDate: dayYesterday(today) }));
  let wv = computeAttributionView({ ...args, sinceDate: weekSinceDate(today) });
  if (resolveWeekHero(wv, today).kind === "insufficient") {
    const f = weekFallbackSince(daily, today);
    if (f) wv = computeAttributionView({ ...args, sinceDate: f });
  }
  const week = asLines(wv);
  const live = buildLiveAttributionCurr(data, SCREEN_RATES, summary);
  const months: ScreenMonth[] = [];
  for (const month of [...new Set([...monthly.map((m) => m.month), today.slice(0, 7)])].sort()) {
    const w = resolveSettlementWindow(monthly, month, today, null);
    if (!w.start) continue;
    const { delta } = settlementDelta(w, n.netAsset);
    const { mapped } = computeSettlementCauses({ start: w.start, end: w.end, live, deltaNet: delta, startDate: w.startDate, endDate: w.endDate, liveCash: n.cashValue, exchangeHistory: {}, assetData: data, rates: SCREEN_RATES });
    months.push({ month, delta: Math.round(delta), causes: mapped.causes, valuation: mapped.causes.find((c) => c.key === "valuation")?.amount ?? 0 });
  }
  const yd = { ...data, yearlyNetAssets: withDisplayCurrentYear(data.yearlyNetAssets, Number(today.slice(0, 4)), n.netAsset, { append: true }) };
  const ym = buildYearSettlementModel({ assetData: yd, monthly, daily, rates: SCREEN_RATES, exchangeHistory: {}, summary, today });
  const year: ScreenYear | null = ym ? {
    title: ym.title, total: ym.total, period: ym.period?.amount ?? null, conclusion: ym.conclusion,
    // 화면 원인 행(표시 순서 = |금액| 내림차순, 접힘 밖 상위 MONTH_CAUSE_VISIBLE행)
    rows: orderMonthCauses(yearCauseRows(ym)).map((r) => ({ key: r.key, amount: r.amount })),
    // 측정 구간(기간 행 뒤) 증감과 원인 — 묶음 합 = 측정 구간 증감
    delta: ym.total - (ym.period?.amount ?? 0),
    causes: [
      { key: "income", amount: ym.groups?.income ?? 0 },
      { key: "growth", amount: ym.groups?.growth?.amount ?? 0 },
      { key: "loan", amount: ym.groups?.loan ?? 0 },
      { key: "unrecorded", amount: ym.groups?.unrecorded?.amount ?? 0 },
    ],
  } : null;
  return { day, week, months, year };
}

const amountOf = (c: ScreenCauses | null, key: string) => c?.causes.find((x) => x.key === key)?.amount ?? 0;
/** |기록 안 된 변화| ≤ |증감| × 0.2 (spec §8) */
const unrecordedOk = (c: ScreenCauses | null) => !c || Math.abs(amountOf(c, "unrecorded")) <= Math.abs(c.delta) * 0.2;

describe("5.193 #398 A — 넣은 돈 비중과 월 결산 기록 안 된 변화", () => {
  it.each(["2026-11-30", "2026-12-20"])("%s: 연 결론이 보이고 넣은 돈 비중 20~40, 기록 전 행 ≤ 연 증감, 측정 구간 기록 안 된 변화 ≤ 20%", (today) => {
    const { year } = screensAt(today);
    expect(year?.title).toBe("올해 결산");
    expect(year!.conclusion).not.toBeNull();
    expect(year!.conclusion!.n).toBeGreaterThanOrEqual(20);
    expect(year!.conclusion!.n).toBeLessThanOrEqual(40);
    expect(Math.abs(year!.period ?? 0)).toBeLessThanOrEqual(Math.abs(year!.total));
    expect(unrecordedOk(year)).toBe(true);
  });
  it.each(["2026-11-30", "2026-12-20"])("%s: 보이는 월 결산 창마다 기록 안 된 변화 ≤ 20%, 원인 합 = 증감, 지난 달 평가 갱신은 과반이 아니다", (today) => {
    const { months } = screensAt(today);
    expect(months).toHaveLength(3);
    for (const m of months) {
      expect(unrecordedOk(m), m.month).toBe(true);
      expect(m.causes.reduce((s, c) => s + c.amount, 0), m.month).toBe(m.delta);
    }
    const last = months[1]; // @M-1(지난 달 결산)
    expect(last.valuation).toBeLessThan(last.delta / 2);
  });
});

/** 2026-11-30 + 2026-12-01 ~ 2027-03-31 매일(월초·월말·연말·2월 28일 포함) */
const SWEEP_DAYS: string[] = (() => {
  const out = ["2026-11-30"];
  for (let t = Date.parse("2026-12-01T00:00:00Z"); t <= Date.parse("2027-03-31T00:00:00Z"); t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
})();

describe("5.193 #398 B1 — 매월 1~7일에도 일·주 기록이 그날까지의 입출금만 반영", () => {
  it("스윕: 일·주 기록 안 된 변화 ≤ 증감 20%, `넣은 돈 +x`·`기록 안 된 변화 −x` 짝 0, 원인 합 = 증감", () => {
    const bad: string[] = [];
    for (const today of SWEEP_DAYS) {
      const { day, week } = screensAt(today);
      for (const [tab, c] of [["일", day], ["주", week]] as const) {
        if (!c) { bad.push(`${today} ${tab} 없음`); continue; }
        const income = amountOf(c, "income");
        const unrec = amountOf(c, "unrecorded");
        if (!unrecordedOk(c)) bad.push(`${today} ${tab} 기록 안 된 변화 ${unrec} / 증감 ${c.delta}`);
        if (income > 0 && Math.abs(unrec + income) < 10) bad.push(`${today} ${tab} 짝 ${income}/${unrec}`);
        if (Math.abs(c.causes.reduce((s, x) => s + x.amount, 0) - c.delta) >= 10) bad.push(`${today} ${tab} 합 ≠ 증감`);
      }
    }
    expect(bad).toEqual([]);
  });
  // 5.198 #410: 매월 1일 적금 입금 500,000 → 1,000,000(1월 연 탭에서 넣은 돈이 상위 2행 안에 남게)
  it.each(["2026-12-01", "2027-01-01", "2027-03-01"])("%s(1일): 일 탭 = 시세·환율·넣은 돈 +1,000,000, 기록 안 된 변화 없음", (today) => {
    const { day } = screensAt(today);
    expect(amountOf(day, "income")).toBe(1_000_000);
    expect(amountOf(day, "unrecorded")).toBe(0);
  });
  it("월 기록은 건드리지 않고, 일별 기록은 기록 날짜 뒤 입출금만큼만 되돌린다(같은 날짜는 그대로)", () => {
    const p = load("2026-12-01");
    const raw = materializeDemoRawDaily("2026-12-01");
    const d1 = p.snapshots.daily.find((d) => d.date === "2026-11-30")!;
    const r1 = raw.find((d) => d.date === "2026-11-30")!;
    expect(r1.netAsset - d1.netAsset).toBe(1_000_000); // 12/1 적금 입금
    const d7 = p.snapshots.daily.find((d) => d.date === "2026-11-24")!;
    const r7 = raw.find((d) => d.date === "2026-11-24")!;
    expect(r7.netAsset - d7.netAsset).toBe(4_000_000); // 11/25 월급 + 12/1 적금
    expect(r7.breakdown!.cash - d7.breakdown!.cash).toBe(4_000_000);
    expect(r7.cost!.total - d7.cost!.total).toBe(4_000_000);
    expect(r7.breakdown!.stocks).toBe(d7.breakdown!.stocks);
    const p2 = load("2026-12-02");
    const raw2 = materializeDemoRawDaily("2026-12-02");
    expect(p2.snapshots.daily.find((d) => d.date === "2026-12-01")!.netAsset).toBe(raw2.find((d) => d.date === "2026-12-01")!.netAsset); // 같은 날짜
    expect(JSON.stringify(load("2026-12-01").snapshots.monthly)).toBe(JSON.stringify(materializeDemoRawMonthly("2026-12-01")));
  });
});

/** 토큰만 바꾼 일·월 기록(되돌림 전) — 비교용. materializeDemo에서 스냅샷만 빼서 다시 토큰 변환한다 */
function materializeDemoRawDaily(today: string) {
  return (materializeDemo({ snapshots: demoRaw.snapshots }, today) as unknown as P).snapshots.daily;
}
function materializeDemoRawMonthly(today: string) {
  return (materializeDemo({ snapshots: demoRaw.snapshots }, today) as unknown as P).snapshots.monthly;
}

describe("5.193 #398 B2 — 1~3월에도 작년 말 값이 월 기록과 이어진다", () => {
  it("스윕: 연 원인 합(기간 행 포함) = Hero, 기록 전 행 ≤ Hero, 측정 구간 기록 안 된 변화 ≤ 20%, 1/1~1/10은 닫힌 `2026년 결산`(증감 > 0)", () => {
    const bad: string[] = [];
    for (const today of SWEEP_DAYS) {
      const { year } = screensAt(today);
      if (!year) { bad.push(`${today} 연 없음`); continue; }
      const early = today >= "2027-01-01" && today <= "2027-01-10";
      if (year.title !== (early ? "2026년 결산" : "올해 결산")) bad.push(`${today} 제목 ${year.title}`);
      if (early && !(year.total > 0)) bad.push(`${today} 증감 ${year.total}`);
      if (Math.abs(year.period ?? 0) > Math.abs(year.total)) bad.push(`${today} 기록 전 ${year.period} > ${year.total}`);
      if (!unrecordedOk(year)) bad.push(`${today} 기록 안 된 변화 ${amountOf(year, "unrecorded")} / ${year.delta}`);
      if (Math.abs((year.period ?? 0) + year.causes.reduce((s, c) => s + c.amount, 0) - year.total) >= 10) bad.push(`${today} 합 ≠ Hero`);
    }
    expect(bad).toEqual([]);
  });
  it("스윕: 보이는 월 결산 창(@M-2·@M-1·@M0)마다 기록 안 된 변화 ≤ 20%, 원인 합 = 증감", () => {
    const bad: string[] = [];
    for (const today of SWEEP_DAYS) {
      for (const m of screensAt(today).months) {
        if (!unrecordedOk(m)) bad.push(`${today} ${m.month} ${amountOf(m, "unrecorded")} / ${m.delta}`);
        if (m.causes.reduce((s, c) => s + c.amount, 0) !== m.delta) bad.push(`${today} ${m.month} 합 ≠ 증감`);
      }
    }
    expect(bad).toEqual([]);
  });
  it.each(["2026-11-30", "2026-12-20", "2027-03-05"])("%s: 연 결론이 보이고 넣은 돈 비중 20~40", (today) => {
    const { year } = screensAt(today);
    expect(year!.conclusion!.n).toBeGreaterThanOrEqual(20);
    expect(year!.conclusion!.n).toBeLessThanOrEqual(40);
  });
  it("2027-01-10: `2026년 결산` = 작년 말 기록 − 재작년 말, 원인 합 = Hero", () => {
    const { year } = screensAt("2027-01-10");
    const p = load("2027-01-10");
    const dec = p.snapshots.monthly.find((m) => m.month === "2026-12")!;
    expect(year!.title).toBe("2026년 결산");
    expect(year!.total).toBe(Math.round(dec.netAsset) - 525_680_000);
    expect((year!.period ?? 0) + year!.causes.reduce((s, c) => s + c.amount, 0)).toBe(year!.total);
  });
  it("작년 12월 월 기록이 있을 때만 작년 말 = 그 기록, 원래 값은 재작년 말로(목록 맨 앞은 작년 항목)", () => {
    const jan = load("2027-01-10");
    const dec = jan.snapshots.monthly.find((m) => m.month === "2026-12")!;
    expect(jan.assetData.yearlyNetAssets.map((y) => [y.year, y.netAsset])).toEqual([[2026, dec.netAsset], [2025, 525_680_000]]);
    const mar = load("2027-03-05");
    expect(mar.assetData.yearlyNetAssets.map((y) => y.year)).toEqual([2026, 2025]);
    expect(mar.assetData.yearlyNetAssets[0].netAsset).toBe(mar.snapshots.monthly.find((m) => m.month === "2026-12")!.netAsset);
    for (const today of ["2026-11-30", "2026-12-31", "2027-04-01"]) {
      expect(load(today).assetData.yearlyNetAssets.map((y) => [y.year, y.netAsset]), today).toEqual([[Number(today.slice(0, 4)) - 1, 525_680_000]]);
    }
  });
});

// ── 5.194 #401 체험 연 탭 — 넣은 돈(순유입) 행이 접힘(`외 N개`) 밖 상위 2행 안에 보인다 ──
describe("5.194 #401 A — 연 탭 넣은 돈 행 = 상위 2행", () => {
  it("스윕: 순유입 행이 있는 날은 표시 순서 상위 MONTH_CAUSE_VISIBLE행 안, 원인 합 = Hero", () => {
    const bad: string[] = [];
    for (const today of SWEEP_DAYS) {
      const { year } = screensAt(today);
      if (!year) { bad.push(`${today} 연 없음`); continue; }
      const rank = year.rows.findIndex((r) => r.key === "income");
      if (rank < 0) bad.push(`${today} 순유입 행 없음`);
      else if (rank >= MONTH_CAUSE_VISIBLE) bad.push(`${today} 순유입 ${rank + 1}번째: ${year.rows.map((r) => `${r.key}:${r.amount}`).join(" ")}`);
      if (Math.abs(year.rows.reduce((t, r) => t + r.amount, 0) - year.total) >= 10) bad.push(`${today} 행 합 ≠ Hero`);
    }
    expect(bad).toEqual([]);
  });
  // 5.198 #410: 주식이 금융 30%의 주인공이 되어 시세 변동(약 300만)이 평가 갱신(부동산 274만)보다 커졌다 — 셋째 행은 고정하지 않는다
  it.each(["2026-11-30", "2026-12-20"])("%s: 평가 갱신 < 넣은 돈(연), 행 = 기록 전 · 넣은 돈 순", (today) => {
    const { year } = screensAt(today);
    const amt = (k: string) => year!.rows.find((r) => r.key === k)?.amount ?? 0;
    expect(amt("valuation")).toBeLessThan(amt("income"));
    expect(year!.rows.slice(0, 2).map((r) => r.key)).toEqual(["period", "income"]);
  });
});

// 5.224 D1 — 체험 연도별 해 말 값이 재기준된 12월 월 기록과 같아야 한다(월 결산 끝 = 연 결산 끝)
describe("5.224 D1 연도별 해 말 값 재기준", () => {
  const rebased = (today: string, ks: number, kc = 1) => {
    const p = load(today);
    const monthly = p.snapshots.monthly;
    const daily = p.snapshots.daily as unknown as DailyAssetSnapshot[];
    const ref = pickRebaseRef(daily, today)!;
    const scaled = rebaseDemoRows(monthly, ref, ks, kc);
    return { p, monthly, scaled };
  };
  it("1/5 체험: 재기준 전엔 12월 끝 ≠ 연 끝, 옮긴 뒤 같다", () => {
    vi.setSystemTime(new Date("2027-01-05T03:00:00Z"));
    const { p, monthly, scaled } = rebased("2027-01-05", 1.02);
    const yearly = p.assetData.yearlyNetAssets;
    const dec = (rows: MonthlyAssetSnapshot[]) => rows.find((m) => m.month === "2026-12")!.netAsset;
    expect(yearly.find((y) => y.year === 2026)!.netAsset).toBe(dec(monthly));
    expect(dec(scaled)).not.toBe(dec(monthly)); // 월 기록만 옮기면 어긋나던 상태(D1)
    const applied = new Map<number, number>();
    const next = rebaseDemoYearlyEnds(yearly, yearly, monthly, scaled, applied);
    expect(next.find((y) => y.year === 2026)!.netAsset).toBe(dec(scaled));
    expect(next.find((y) => y.year === 2025)).toEqual(yearly.find((y) => y.year === 2025)); // 재작년(시작값)은 그대로
    // 다시 배율이 바뀌어도 기준에서 계산(누적 곱셈 없음)
    const again = rebased("2027-01-05", 1.05);
    const next2 = rebaseDemoYearlyEnds(next, yearly, monthly, again.scaled, applied);
    expect(next2.find((y) => y.year === 2026)!.netAsset).toBe(dec(again.scaled));
  });
  it("1/11 이후: 연 시작(2027년 시작 = 2026 해 말)이 월 1월 시작(12월 기록)과 같다", () => {
    vi.setSystemTime(new Date("2027-01-12T03:00:00Z"));
    const { p, monthly, scaled } = rebased("2027-01-12", 0.97);
    const yearly = p.assetData.yearlyNetAssets;
    const next = rebaseDemoYearlyEnds(yearly, yearly, monthly, scaled, new Map());
    expect(next.find((y) => y.year === 2026)!.netAsset).toBe(scaled.find((m) => m.month === "2026-12")!.netAsset);
  });
  it("사용자가 고친 값·12월 기록과 다른 연도 값·배율 1은 건드리지 않는다", () => {
    vi.setSystemTime(new Date("2027-01-05T03:00:00Z"));
    const { p, monthly, scaled } = rebased("2027-01-05", 1.02);
    const yearly = p.assetData.yearlyNetAssets;
    const edited = yearly.map((y) => (y.year === 2026 ? { ...y, netAsset: 123 } : y));
    expect(rebaseDemoYearlyEnds(edited, yearly, monthly, scaled, new Map())).toBe(edited);
    const unlinked = yearly.map((y) => (y.year === 2026 ? { ...y, netAsset: 525_680_000 } : y));
    expect(rebaseDemoYearlyEnds(unlinked, unlinked, monthly, scaled, new Map())).toBe(unlinked);
    const same = rebased("2027-01-05", 1);
    expect(rebaseDemoYearlyEnds(yearly, yearly, same.monthly, same.scaled, new Map())).toBe(yearly);
  });
  it("4~12월 기준일(작년 12월 기록 없음)은 변화 없음", () => {
    vi.setSystemTime(new Date("2026-11-13T03:00:00Z"));
    const { p, monthly, scaled } = rebased("2026-11-13", 1.02);
    const yearly = p.assetData.yearlyNetAssets;
    expect(rebaseDemoYearlyEnds(yearly, yearly, monthly, scaled, new Map())).toBe(yearly);
  });
});
