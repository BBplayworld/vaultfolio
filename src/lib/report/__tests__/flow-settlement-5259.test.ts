// #577 결산·홈 정합(A4) — E1(맞추기 출금·입금 ↔ 수동 매매)·E2(부족분 입금 ↔ 대출 추가) 픽스처.
// 먼저 빨간불로 만든 뒤 엔진(change-hero matchRecordedTransferDetail·asset-report offsetAttributionEffects)에 적용한다.
// 항상 Σ원인 = Δ순자산, 지난달 이전 diff 0(flow id 없는 기록은 불변)을 함께 본다.
import { describe, expect, it } from "vitest";
import { computeSettlementCauses, matchRecordedTransferDetail } from "@/app/(main)/_components/views/activity/change-hero";
import { computeAttributionBetween, getAttributionItems, type AttributionTransfer } from "@/lib/report/asset-report";
import type { AssetData, MonthlyAssetSnapshot } from "@/types/asset";

const RATES = { USD: 1400, JPY: 900 };
const M = 1_000_000;
const data = (o: Partial<AssetData> = {}): AssetData => ({
  realEstate: [], stocks: [], crypto: [], cash: [], loans: [],
  yearlyNetAssets: [], transactions: [], cashTransactions: [], loanTransactions: [], cryptoTransactions: [],
  lastUpdated: "2026-01-01T00:00:00.000Z", nickname: "", ...o,
});
type Bd = { cash: number; stock: number; stockCost: number; loans: number; crypto?: number; cryptoCost?: number };
const snap = (month: string, date: string, o: Bd): MonthlyAssetSnapshot => ({
  month, date, netAsset: o.cash + o.stock + (o.crypto ?? 0) - o.loans, financialAsset: o.cash + o.stock + (o.crypto ?? 0),
  breakdown: { realEstate: 0, stocks: o.stock, crypto: o.crypto ?? 0, cash: o.cash, loans: o.loans, tenantDeposit: 0, physical: 0 },
  fx: { ...RATES }, fxBase: { USD: 0, JPY: 0 },
  cost: { total: o.cash + o.stockCost + (o.cryptoCost ?? 0), stock: o.stockCost, crypto: o.cryptoCost ?? 0, realEstate: 0, physical: 0 },
});
const START = snap("2026-10", "2026-10-31", { cash: 10 * M, stock: 20 * M, stockCost: 20 * M, loans: 30 * M });
const LIVE = { date: "2026-11-05", _date: "2026-11-05", _display: "2026-11-05", netAsset: 0, financialAsset: 0 } as unknown as Parameters<typeof computeSettlementCauses>[0]["live"];
const END = (o: Bd) => snap("2026-11", "2026-11-05", o);
const stamp = { reflected: true, createdAt: "x" };
const ctx = (id: string, type: "deposit" | "withdrawal", amount: number, date = "2026-11-05") => ({ id, cashId: "a", type, amount, currency: "KRW" as const, date, ...stamp }) as AssetData["cashTransactions"][number];
const ltx = (id: string, type: "borrow" | "repay", amount: number, date = "2026-11-05") => ({ id, loanId: "l", type, amount, date, ...stamp }) as AssetData["loanTransactions"][number];
const base = (o: Partial<AssetData> = {}) => data({ cash: [{ id: "a", type: "bank", name: "주거래", balance: 10 * M, currency: "KRW" }], loans: [{ id: "l", type: "credit", name: "신용", balance: 30 * M, interestRate: 0, startDate: "2025-01-01" }], ...o });

function run(d: AssetData, e: MonthlyAssetSnapshot) {
  const mapped = computeSettlementCauses({ start: START, end: e, live: LIVE, deltaNet: e.netAsset - START.netAsset, startDate: START.date!, endDate: e.date!, liveCash: 0, exchangeHistory: {}, assetData: d, rates: RATES }).mapped;
  const attr = computeAttributionBetween(START, e, {}, d, RATES, true)!;
  const transfer = matchRecordedTransferDetail(d, START.date!, e.date!, RATES) as AttributionTransfer;
  const items = getAttributionItems(attr, transfer);
  return {
    mapped, items, keys: mapped.causes.map((c) => c.key), itemKeys: items.map((i) => i.key),
    sumMapped: mapped.causes.reduce((s, c) => s + c.amount, 0), delta: Math.round(e.netAsset - START.netAsset),
    sumItems: items.reduce((s, i) => s + i.amount, 0),
  };
}
const expectSigma = (r: ReturnType<typeof run>) => { expect(r.sumMapped).toBe(r.delta); expect(Math.round(r.sumItems)).toBe(r.delta); };

describe("E1 — 맞추기 출금·입금 ↔ 수동 매매(주식)", () => {
  it("S1 매수 +1M, 맞추기 출금 1M(ctx_flow_s_) → 결산·홈 0줄, Σ=Δ", () => {
    const r = run(base({ cashTransactions: [ctx("ctx_flow_s_1_aaa", "withdrawal", M)] }), END({ cash: 9 * M, stock: 21 * M, stockCost: 21 * M, loans: 30 * M }));
    expect(r.keys).toEqual([]); expect(r.itemKeys).toEqual([]); expectSigma(r);
  });
  it("S4 매도 −1M, 맞추기 입금 1M(ctx_flow_s_) → 0줄", () => {
    const r = run(base({ cashTransactions: [ctx("ctx_flow_s_2_aaa", "deposit", M)] }), END({ cash: 11 * M, stock: 19 * M, stockCost: 19 * M, loans: 30 * M }));
    expect(r.keys).toEqual([]); expect(r.itemKeys).toEqual([]); expectSigma(r);
  });
  it("대조: flow id가 아닌 일반 출금은 종전처럼 두 줄(순유입 −·기록 안 된 변화 +) — 상쇄 안 함", () => {
    const r = run(base({ cashTransactions: [ctx("ctx_77_aaa", "withdrawal", M)] }), END({ cash: 9 * M, stock: 21 * M, stockCost: 21 * M, loans: 30 * M }));
    expect(r.keys).toEqual(["income", "unrecorded"]); expectSigma(r);
  });
  it("T5 사용자가 금액을 키움(출금 5M, 원가 +3M) → 상한 3M: 순유입 −2M 한 줄, Σ=Δ(−2M)", () => {
    const r = run(base({ cashTransactions: [ctx("ctx_flow_s_3_aaa", "withdrawal", 5 * M)] }), END({ cash: 5 * M, stock: 23 * M, stockCost: 23 * M, loans: 30 * M }));
    expect(r.keys).toEqual(["income"]);
    expect(r.mapped.causes[0].amount).toBe(-2 * M);
    expectSigma(r);
  });
  it("코인 매수 +1M, 맞추기 출금 1M(ctx_flow_c_) → 0줄", () => {
    const s = snap("2026-10", "2026-10-31", { cash: 10 * M, stock: 0, stockCost: 0, loans: 30 * M, crypto: 5 * M, cryptoCost: 5 * M });
    const e = snap("2026-11", "2026-11-05", { cash: 9 * M, stock: 0, stockCost: 0, loans: 30 * M, crypto: 6 * M, cryptoCost: 6 * M });
    const d = base({ cashTransactions: [ctx("ctx_flow_c_4_aaa", "withdrawal", M)] });
    const mapped = computeSettlementCauses({ start: s, end: e, live: LIVE, deltaNet: e.netAsset - s.netAsset, startDate: s.date!, endDate: e.date!, liveCash: 0, exchangeHistory: {}, assetData: d, rates: RATES }).mapped;
    expect(mapped.causes).toEqual([]);
  });
});

describe("E2 — 부족분 입금 ↔ 대출 추가(id 접미 공유)", () => {
  it("S2 대출 +1M + 입금 1M(ctx_flow_x_·ltx_flow_ 같은 stamp) → 0줄, Σ=Δ", () => {
    const r = run(base({ cashTransactions: [ctx("ctx_flow_x_5_bbb", "deposit", M)], loanTransactions: [ltx("ltx_flow_5_bbb", "borrow", M)] }), END({ cash: 11 * M, stock: 20 * M, stockCost: 20 * M, loans: 31 * M }));
    expect(r.keys).toEqual([]); expect(r.itemKeys).toEqual([]); expectSigma(r);
  });
  it("T2b 별개의 입금+대출 추가(id 접미 다름·일반 기록)는 상쇄하지 않는다 — 입금·대출 두 줄", () => {
    const r = run(base({ cashTransactions: [ctx("ctx_88_aaa", "deposit", M)], loanTransactions: [ltx("ltx_99_zzz", "borrow", M)] }), END({ cash: 11 * M, stock: 20 * M, stockCost: 20 * M, loans: 31 * M }));
    expect(r.keys).toEqual(["income", "loan"]); expectSigma(r);
  });
  it("T2c 접미는 같지만 id 종류가 다른 쌍(ctx_flow_ + ltx_flow_r_)은 짝이 아니다", () => {
    const r = run(base({ cashTransactions: [ctx("ctx_flow_x_6_ccc", "deposit", M)], loanTransactions: [ltx("ltx_flow_r_6_ccc", "repay", M)] }), END({ cash: 11 * M, stock: 20 * M, stockCost: 20 * M, loans: 29 * M }));
    expectSigma(r);
  });
  it("T2 1단계 C3: 매수 3M(link 출금 3M) + 부족분 입금 2M + 대출 2M → 결산·홈 0줄", () => {
    const d = base({
      cashTransactions: [ctx("ctx_link_tx_1", "withdrawal", 3 * M), ctx("ctx_flow_x_7_ddd", "deposit", 2 * M)],
      loanTransactions: [ltx("ltx_flow_7_ddd", "borrow", 2 * M)],
      transactions: [{ id: "tx_1", stockId: "s", ticker: "T", stockName: "삼성", type: "buy", quantity: 3, price: M, currency: "KRW", date: "2026-11-05", reflected: true, createdAt: "x" } as AssetData["transactions"][number]],
    });
    // 현금: 10M +2M −3M = 9M, 주식 +3M, 대출 +2M
    const r = run(d, END({ cash: 9 * M, stock: 23 * M, stockCost: 23 * M, loans: 32 * M }));
    expect(r.keys).toEqual([]); expect(r.itemKeys).toEqual([]); expectSigma(r);
  });
});

// ── 실제 빌더(buildLinkWithSupply·applyFlowItems) 산출 데이터로 Σ원인 = Δ순자산 확인 ──
import { applyFlowItems, buildLinkWithSupply } from "@/lib/trade/flow-record";
import type { LinkTrade } from "@/lib/trade/linked-record";

describe("실제 빌더 산출 데이터 — 결산·홈 정합", () => {
  const S0 = snap("2026-10", "2026-10-31", { cash: M, stock: 20 * M, stockCost: 20 * M, loans: 5 * M });
  const E = (o: Bd) => snap("2026-11", "2026-11-05", o);
  const NOW = new Date("2026-11-05T03:00:00Z");
  const tr = (type: "buy" | "sell"): LinkTrade => ({ id: "tx_1", type, quantity: 1, price: 1_350_000, currency: "KRW", date: "2026-11-05", name: "삼성", ...({} as object) });
  const withTx = (d: AssetData, t: LinkTrade): AssetData => ({ ...d, transactions: [{ id: t.id, stockId: "s", ticker: "005930", stockName: t.name, type: t.type, quantity: t.quantity, price: t.price, currency: t.currency, date: t.date, reflected: true, createdAt: "x" } as AssetData["transactions"][number]] });
  const mk = (d: AssetData, e: MonthlyAssetSnapshot) => {
    const mapped = computeSettlementCauses({ start: S0, end: e, live: LIVE, deltaNet: e.netAsset - S0.netAsset, startDate: S0.date!, endDate: e.date!, liveCash: 0, exchangeHistory: {}, assetData: d, rates: RATES }).mapped;
    const attr = computeAttributionBetween(S0, e, {}, d, RATES, true)!;
    const items = getAttributionItems(attr, matchRecordedTransferDetail(d, S0.date!, e.date!, RATES) as AttributionTransfer);
    return { keys: mapped.causes.map((c) => c.key), amounts: mapped.causes.map((c) => c.amount), items: items.map((i) => i.key), sum: mapped.causes.reduce((s, c) => s + c.amount, 0), delta: Math.round(e.netAsset - S0.netAsset), itemSum: Math.round(items.reduce((s, i) => s + i.amount, 0)) };
  };
  const b0 = (): AssetData => data({ cash: [{ id: "a", type: "bank", name: "주거래", balance: M, currency: "KRW" }], loans: [{ id: "l", type: "credit", name: "신용", balance: 5 * M, interestRate: 0, startDate: "2025-01-01" }] });
  const build = (type: "buy" | "sell", o: Parameters<typeof buildLinkWithSupply>[3]) => {
    const r = buildLinkWithSupply(b0(), tr(type), { kind: "cash", cashId: "a" }, { today: "2026-11-05", now: NOW, stamp: "1_aaa", ...o });
    if (!r.ok) throw new Error(r.reason);
    return withTx(r.data, tr(type));
  };
  it("C2 부족분 입금: 입금은 실제 순유입 한 줄(+350,001), Σ=Δ", () => {
    const r = mk(build("buy", { supply: { mode: "deposit" } }), E({ cash: 1, stock: 21_350_000, stockCost: 21_350_000, loans: 5 * M }));
    expect(r.keys).toEqual(["income"]); expect(r.amounts).toEqual([350_001]); expect(r.sum).toBe(r.delta); expect(r.itemSum).toBe(r.delta);
  });
  it("C3 대출 추가 + 입금: 입금·대출 줄 0, Σ=Δ=0", () => {
    const r = mk(build("buy", { supply: { mode: "loan", loanId: "l" } }), E({ cash: 1, stock: 21_350_000, stockCost: 21_350_000, loans: 5 * M + 350_001 }));
    expect(r.keys).toEqual([]); expect(r.items).toEqual([]); expect(r.delta).toBe(0);
  });
  it("C5 매도 입금 + 일반 상환·출금: 0줄, Σ=Δ=0", () => {
    const r = mk(build("sell", { repay: { loanId: "l", amount: 800_000 } }), E({ cash: M + 1_350_000 - 800_000, stock: 18_650_000, stockCost: 18_650_000, loans: 5 * M - 800_000 }));
    expect(r.keys).toEqual([]); expect(r.items).toEqual([]); expect(r.sum).toBe(r.delta);
  });
  it("2단계 기존 현금(C7)·대출 추가(S6)·입금(월급 등) — Σ=Δ, 다른 줄 0", () => {
    const apply = (source: Parameters<typeof applyFlowItems>[1][number]["source"]) => {
      const r = applyFlowItems(b0(), [{ kind: "stock", side: "buy", broker: "삼성증권", source, amount: 500_000 }], { today: "2026-11-05", now: NOW });
      if (!r.ok) throw new Error(r.reason);
      return r.data;
    };
    const cashR = mk(apply({ t: "cash", cashId: "a" }), E({ cash: 500_000, stock: 20_500_000, stockCost: 20_500_000, loans: 5 * M }));
    expect(cashR.keys).toEqual([]); expect(cashR.items).toEqual([]);
    const loanR = mk(apply({ t: "loan", loanId: "l" }), E({ cash: M, stock: 20_500_000, stockCost: 20_500_000, loans: 5_500_000 }));
    expect(loanR.keys).toEqual([]); expect(loanR.items).toEqual([]);
    const depR = mk(apply({ t: "deposit", cashId: "a" }), E({ cash: M, stock: 20_500_000, stockCost: 20_500_000, loans: 5 * M }));
    expect(depR.keys).toEqual(["income"]); expect(depR.amounts).toEqual([500_000]); expect(depR.sum).toBe(depR.delta);
  });
  it("2단계 매도(C8): 입금 받은 곳 → 0줄 / 대출 상환 → 0줄", () => {
    const apply = (source: Parameters<typeof applyFlowItems>[1][number]["source"]) => {
      const r = applyFlowItems(b0(), [{ kind: "stock", side: "sell", broker: "삼성증권", source, amount: 500_000 }], { today: "2026-11-05", now: NOW });
      if (!r.ok) throw new Error(r.reason);
      return r.data;
    };
    expect(mk(apply({ t: "cash", cashId: "a" }), E({ cash: 1_500_000, stock: 19_500_000, stockCost: 19_500_000, loans: 5 * M })).keys).toEqual([]);
    expect(mk(apply({ t: "loan", loanId: "l" }), E({ cash: M, stock: 19_500_000, stockCost: 19_500_000, loans: 4_500_000 })).keys).toEqual([]);
  });
  it("USD 현금 출금($1,000 = 1,400,000원)이 수동 매수 +1,400,000원과 짝", () => {
    const d = base({ cashTransactions: [{ ...ctx("ctx_flow_s_9_zzz", "withdrawal", 1000), currency: "USD" }] });
    const r = run(d, END({ cash: 10 * M - 1_400_000, stock: 21_400_000, stockCost: 21_400_000, loans: 30 * M }));
    expect(r.keys).toEqual([]); expectSigma(r);
  });
});
