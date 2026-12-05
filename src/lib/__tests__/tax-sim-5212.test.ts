// 5.212 D1d: 수량 수동 수정 종목 '추정' 표시 + rateFallback 플래그 (계산 금액 불변)
import { describe, it, expect } from "vitest";
import { getYearEndTaxSimulation } from "../tax-utils";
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
const buy = (o: Partial<Transaction> = {}): Transaction => ({
  id: "t1", stockId: "s1", ticker: "AAPL", stockName: "애플", type: "buy", quantity: 10, price: 100, currency: "USD",
  date: "2026-01-10", reflected: true, createdAt: "2026-01-10T00:00:00.000Z", ...o,
} as Transaction);
const cand = (d: AssetData) => getYearEndTaxSimulation(d, 2026, RATES).candidates[0];

describe("5.212 B 수량 수동 수정 추정", () => {
  it("기록 10주 + 보유 12주 -> 추정", () => {
    expect(cand(data([us({ quantity: 12 })], [buy()])).estimated).toBe(true);
  });
  it("기록과 수량 같음 -> 추정 아님", () => {
    expect(cand(data([us()], [buy()])).estimated).toBe(false);
  });
  it("거래 0건 -> 추정 아님", () => {
    expect(cand(data([us()])).estimated).toBe(false);
  });
  it("매수 없이 매도만 있는 기록은 판정 안 함", () => {
    expect(cand(data([us({ quantity: 7 })], [buy({ type: "sell", quantity: 3 })])).estimated).toBe(false);
  });
  it("금액은 플래그와 무관하게 같다", () => {
    const a = cand(data([us({ quantity: 12 })], [buy()]));
    const b = cand(data([us({ quantity: 12 })]));
    expect(a.unrealizedGainKrw).toBe(b.unrealizedGainKrw);
  });
});

describe("5.212 A rateFallback", () => {
  it("매입 환율 있음 -> false, 없음 -> true", () => {
    expect(cand(data([us()])).rateFallback).toBe(false);
    expect(cand(data([us({ purchaseExchangeRate: undefined })])).rateFallback).toBe(true);
  });
});
