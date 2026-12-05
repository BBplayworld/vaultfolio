import { describe, it, expect, beforeEach } from "vitest";

// node 환경용 localStorage·window 수동 stub
const mem = new Map<string, string>();
(globalThis as any).window = globalThis;
(globalThis as any).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear() };
import { mergeExchangeHistory, getRatesForDate, computeDailyStockProfit } from "../profit-utils";
import { STORAGE_KEYS } from "@/lib/local-storage";

const stock = { id: "j", ticker: "7203", name: "toyota", category: "foreign_stock", currency: "JPY", quantity: 100, currentPrice: 3000, ticker_market: "TSE" } as any;
const ref = { "7203": { prevPrice: 2900, prevDate: "2026-12-03", refPrice: 3000, refDate: "2026-12-04" } } as any;
const rates = { USD: 1400, JPY: 930 };
const readHist = () => JSON.parse(localStorage.getItem(STORAGE_KEYS.exchangeHistory) ?? "{}");

describe("#483 JPY 0 환율 이력", () => {
  beforeEach(() => localStorage.clear());

  it("mergeExchangeHistory: JPY 0·누락·USD 무효 항목은 기록하지 않고 유효 항목만 기록", () => {
    mergeExchangeHistory({
      "2026-12-01": { USD: 1400, JPY: 0 },
      "2026-12-02": { USD: 0, JPY: 930 },
      "2026-12-03": { USD: 1400 } as any,
      "2026-12-04": { USD: 1400, JPY: 930 },
    });
    expect(Object.keys(readHist())).toEqual(["2026-12-04"]);
  });

  it("getRatesForDate: 저장된 JPY 0 이력은 fallback JPY로 복구, USD는 유지", () => {
    localStorage.setItem(STORAGE_KEYS.exchangeHistory, JSON.stringify({ "2026-12-03": { USD: 1390, JPY: 0 } }));
    expect(getRatesForDate("2026-12-03", rates)).toEqual({ USD: 1390, JPY: 930 });
  });

  it("토요타 일간 손익: 전일 JPY 0 이력이 있어도 정상 손익(평가액 전체로 튀지 않음)", () => {
    const ok = computeDailyStockProfit([stock], ref, rates);
    localStorage.setItem(STORAGE_KEYS.exchangeHistory, JSON.stringify({ "2026-12-03": { USD: 1400, JPY: 0 }, "2026-12-04": { USD: 1400, JPY: 930 } }));
    const fixed = computeDailyStockProfit([stock], ref, rates);
    expect(fixed.dailyProfit).toBe(ok.dailyProfit);
    expect(fixed.dailyProfit!).toBeLessThan(300000 * 9.3 * 0.1);
  });
});
