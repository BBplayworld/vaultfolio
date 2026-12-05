// 5.212 A: rateFallback 플래그 (계산 금액 불변)
import { describe, it, expect } from "vitest";
import { getYearEndTaxSimulation } from "../tax-utils";
import type { AssetData, Stock } from "@/types/asset";

const RATES = { USD: 1400, JPY: 950 };
const data = (stocks: Stock[], transactions: AssetData["transactions"] = []): AssetData => ({
  realEstate: [], stocks, crypto: [], cash: [], loans: [], yearlyNetAssets: [], transactions,
  cashTransactions: [], loanTransactions: [], cryptoTransactions: [], lastUpdated: "", nickname: "",
} as AssetData);
const us = (o: Partial<Stock> = {}): Stock => ({
  id: "s1", category: "foreign", name: "애플", ticker: "AAPL", quantity: 10, averagePrice: 100, currentPrice: 120,
  currency: "USD", purchaseDate: "2026-01-01", purchaseExchangeRate: 1300, ...o,
} as Stock);
const cand = (d: AssetData) => getYearEndTaxSimulation(d, 2026, RATES).candidates[0];

describe("5.212 A rateFallback", () => {
  it("매입 환율 있음 -> false, 없음 -> true", () => {
    expect(cand(data([us()])).rateFallback).toBe(false);
    expect(cand(data([us({ purchaseExchangeRate: undefined })])).rateFallback).toBe(true);
  });
});
