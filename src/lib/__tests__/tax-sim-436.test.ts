// #436 절세 시뮬레이션 정확도(D1·D2·D3·D6)와 허브 진입 A(날짜 × 보유 유형)
import { describe, it, expect } from "vitest";
import { computeForeignRealizedGain, getYearEndTaxSimulation, isTaxSimCandidate, taxEntryImminentLine, taxEntryTarget } from "../tax-utils";
import type { AssetData, Stock } from "@/types/asset";
import type { Transaction } from "@/types/transaction";

const RATES = { USD: 1400, JPY: 950 };

const data = (stocks: Stock[], transactions: Transaction[] = []): AssetData => ({
  realEstate: [], stocks, crypto: [], cash: [], loans: [], yearlyNetAssets: [], transactions,
  cashTransactions: [], loanTransactions: [], cryptoTransactions: [], lastUpdated: "", nickname: "",
} as AssetData);

const us = (o: Partial<Stock> = {}): Stock => ({
  id: "s1", category: "foreign", name: "애플", ticker: "AAPL", quantity: 10, averagePrice: 100, currentPrice: 120,
  currency: "USD", purchaseDate: "2026-01-01", purchaseExchangeRate: 1300, ...o,
} as Stock);

const kr = (o: Partial<Stock> = {}): Stock => ({
  id: "k1", category: "domestic", name: "삼성전자", ticker: "005930", quantity: 10, averagePrice: 70000, currentPrice: 80000,
  currency: "KRW", purchaseDate: "2026-01-01", ...o,
} as Stock);

let n = 0;
const tx = (o: Partial<Transaction>): Transaction => ({
  id: `t${n++}`, stockId: "s1", ticker: "AAPL", stockName: "애플", type: "buy", quantity: 10, price: 100, currency: "USD",
  date: "2026-01-10", reflected: true, createdAt: `2026-01-10T00:00:${String(n % 60).padStart(2, "0")}.000Z`, ...o,
} as Transaction);

describe("#436 재현", () => {
  it("D1: 기록 이전 보유 100주@$100/1,200 + 10주@$200/1,300 매수 + 50주@$200/1,300 매도 → 실현 약 +640만, 추정 아님", () => {
    // 현재 보유 60주: 평단 = (100*100+10*200)/110 = 109.0909 … 매도 후에도 평단 유지
    const avg = (100 * 100 + 10 * 200) / 110;
    const rate = (100 * 1200 + 10 * 1300) / 110;
    const d = data([us({ quantity: 60, averagePrice: avg, purchaseExchangeRate: rate })], [
      tx({ type: "buy", quantity: 10, price: 200, exchangeRate: 1300, date: "2026-03-01" }),
      tx({ type: "sell", quantity: 50, price: 200, exchangeRate: 1300, date: "2026-06-01" }),
    ]);
    const r = computeForeignRealizedGain(d, 2026, RATES)!;
    expect(r.gainKrw).toBeCloseTo(50 * 200 * 1300 - 50 * avg * rate, 0);
    expect(r.gainKrw).toBeGreaterThan(6_000_000);
    expect(r.estimated).toBe(false);
  });

  it("D2: 환율 없는 10주 매수 뒤 10주@1,400 매수, 20주 동가 매도 → 가짜 이익 140만이 아니라 0, 추정 표시", () => {
    const d = data([us({ quantity: 0, averagePrice: 0, purchaseExchangeRate: undefined })], [
      tx({ type: "buy", quantity: 10, price: 100, exchangeRate: undefined, date: "2026-01-10" }),
      tx({ type: "buy", quantity: 10, price: 100, exchangeRate: 1400, date: "2026-02-10" }),
      tx({ type: "sell", quantity: 20, price: 100, exchangeRate: 1400, date: "2026-06-10" }),
    ]);
    const r = computeForeignRealizedGain(d, 2026, RATES)!;
    expect(r.gainKrw).toBeCloseTo(0, 0);
    expect(r.estimated).toBe(true);
  });

  it("D3: 원가를 알 수 없는 매도(종목 삭제·매수 기록 없음)는 합산에서 빼고 건수를 센다", () => {
    const d = data([], [tx({ type: "sell", quantity: 10, price: 100, exchangeRate: 1400, date: "2026-06-10" })]);
    const r = computeForeignRealizedGain(d, 2026, RATES)!;
    expect(r.gainKrw).toBe(0);
    expect(r.sellCount).toBe(0);
    expect(r.excludedCount).toBe(1);
    expect(r.estimated).toBe(true);
    expect(getYearEndTaxSimulation(d, 2026, RATES).excludedCount).toBe(1);
  });
});

describe("#436 정상(변화 없음)", () => {
  it("기록만으로 완결: 매수 1,200 → 매도 1,400 = 900,000, 추정 아님", () => {
    const d = data([us({ quantity: 0, averagePrice: 0, purchaseExchangeRate: undefined })], [
      tx({ type: "buy", quantity: 5, price: 100, exchangeRate: 1200 }),
      tx({ type: "sell", quantity: 5, price: 100.5 + 0, exchangeRate: 1400, date: "2026-06-10" }),
    ]);
    const r = computeForeignRealizedGain(d, 2026, RATES)!;
    expect(r.gainKrw).toBeCloseTo(5 * 100.5 * 1400 - 5 * 100 * 1200, 0);
    expect(r.estimated).toBe(false);
    expect(r.excludedCount).toBe(0);
  });

  it("이익 280만 − 손실 280만 = 0, 매도 없는 해는 null", () => {
    const d = data([us({ quantity: 0, averagePrice: 0, purchaseExchangeRate: undefined })], [
      tx({ type: "buy", quantity: 10, price: 100, exchangeRate: 1400 }),
      tx({ type: "sell", quantity: 5, price: 200, exchangeRate: 1400, date: "2026-05-01" }),
      tx({ type: "sell", quantity: 5, price: 0, exchangeRate: 1400, date: "2026-06-01" }),
    ]);
    const r = computeForeignRealizedGain(d, 2026, RATES)!;
    expect(r.gainKrw).toBeCloseTo(5 * 100 * 1400 - 5 * 100 * 1400, 0);
    expect(computeForeignRealizedGain(d, 2025, RATES)).toBeNull();
  });

  it("국내주식 거래는 제외, 매수 기록 있는 평범한 흐름은 estimated=false", () => {
    const d = data([us({ quantity: 5, averagePrice: 100, purchaseExchangeRate: 1300 }), kr()], [
      tx({ type: "buy", quantity: 10, price: 100, exchangeRate: 1300 }),
      tx({ type: "sell", quantity: 5, price: 120, exchangeRate: 1400, date: "2026-06-10" }),
      tx({ stockId: "k1", currency: "KRW", ticker: "005930", type: "sell", quantity: 1, price: 90000, date: "2026-06-11" }),
    ]);
    const r = computeForeignRealizedGain(d, 2026, RATES)!;
    expect(r.sellCount).toBe(1);
    expect(r.gainKrw).toBeCloseTo(5 * 120 * 1400 - 5 * 100 * 1300, 0);
    expect(r.estimated).toBe(false);
  });
});

describe("#436 D6 연금계좌 제외", () => {
  it.each(["irp", "isa", "pension"] as const)("%s 카테고리 외화 종목은 후보·실현손익에서 제외", (category) => {
    const s = us({ category });
    expect(isTaxSimCandidate(s)).toBe(false);
    const d = data([s], [tx({ type: "sell", quantity: 1, price: 500, exchangeRate: 1400, date: "2026-06-10" })]);
    expect(computeForeignRealizedGain(d, 2026, RATES)).toBeNull();
    expect(getYearEndTaxSimulation(d, 2026, RATES).candidates).toHaveLength(0);
  });
});

describe("#436 진입 A — 날짜 × 보유 유형", () => {
  const foreignOnly = data([us()]);
  const both = data([us(), kr()]);
  const pensionForeign = data([us({ category: "isa" })]);
  const domesticOnly = data([kr()]);
  const cases: [string, string, AssetData, "simulator" | "schedule"][] = [
    ["10/31", "해외만", foreignOnly, "schedule"],
    ["11/01", "해외만", foreignOnly, "simulator"],
    ["12/31", "해외만", foreignOnly, "simulator"],
    ["1/1", "해외만", foreignOnly, "schedule"],
    ["10/31", "해외+국내", both, "schedule"],
    ["11/01", "해외+국내", both, "simulator"],
    ["12/31", "해외+국내", both, "simulator"],
    ["1/1", "해외+국내", both, "schedule"],
    ["11/01", "국내만", domesticOnly, "schedule"],
    ["12/31", "국내만", domesticOnly, "schedule"],
    ["11/01", "연금계좌 해외", pensionForeign, "schedule"],
    ["12/31", "연금계좌 해외", pensionForeign, "schedule"],
  ];
  const date = (md: string) => (md === "1/1" ? "2027-01-01" : `2026-${md.replace("/", "-")}`);
  it.each(cases)("%s · %s → %s", (md, _t, d, want) => {
    expect(taxEntryTarget(d, date(md))).toBe(want);
  });

  const re = { type: "apartment" };
  const pension = { id: "p1", category: "pension", name: "연금", ticker: "", quantity: 1, averagePrice: 1, currentPrice: 1, currency: "KRW", purchaseDate: "2026-01-01" };
  const mk = (extra: Record<string, unknown>, base = foreignOnly) => ({ ...base, ...extra }) as unknown as AssetData;

  it("5.211 임박 일정이 있어도 시뮬(해외+부동산, 12/10 종부세 마감 5일 전), 보조줄은 임박 첫 건", () => {
    const d = mk({ realEstate: [re] });
    expect(taxEntryTarget(d, "2026-12-10")).toBe("simulator");
    expect(taxEntryTarget(d, "2026-12-01")).toBe("simulator");
    expect(taxEntryImminentLine(d, "2026-12-10")).toEqual({ dueLabel: "12/1~12/15", title: "종합부동산세 신고·납부" });
  });
  it("5.211 12/5 해외+부동산+연금: 임박 없음(시뮬, 날짜 없는 보조줄)", () => {
    const d = mk({ realEstate: [re], stocks: [us(), pension] });
    expect(taxEntryTarget(d, "2026-12-05")).toBe("simulator");
    expect(taxEntryImminentLine(d, "2026-12-05")).toBeNull();
  });
  it("5.211 12/5 국내만: 일정", () => {
    expect(taxEntryTarget(domesticOnly, "2026-12-05")).toBe("schedule");
  });
  it("5.211 12/27 해외+연금: 시뮬 + ~12/31 임박", () => {
    const d = mk({ stocks: [us(), pension] });
    expect(taxEntryTarget(d, "2026-12-27")).toBe("simulator");
    expect(taxEntryImminentLine(d, "2026-12-27")?.dueLabel).toBe("~12/31");
  });
  it("5.211 12/27 해외+국내(대주주 기준일만): 임박 아님", () => {
    expect(taxEntryTarget(both, "2026-12-27")).toBe("simulator");
    expect(taxEntryImminentLine(both, "2026-12-27")).toBeNull();
  });
  it("5.211 1/2 해외+연금: 일정", () => {
    expect(taxEntryTarget(mk({ stocks: [us(), pension] }), "2027-01-02")).toBe("schedule");
  });
});
