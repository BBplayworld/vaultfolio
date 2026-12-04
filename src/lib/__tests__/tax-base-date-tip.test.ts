// 5.205 #431 — 국내주식 대주주 판정 기준일은 임박 세금으로 올리지 않고, 국내주식 보유자에게만 보인다
import { describe, expect, it } from "vitest";
import type { AssetData, Stock } from "@/types/asset";
import { getAssetDrivenHighlights, isImminentTaxMatch } from "../tax-utils";

const stock = (over: Partial<Stock>): Stock => ({ id: "s", name: "x", ticker: "X", quantity: 1, averagePrice: 1, currentPrice: 1, currency: "KRW", category: "domestic", ...over }) as Stock;
const data = (stocks: Stock[]): AssetData => ({
  realEstate: [], stocks, crypto: [], cash: [], loans: [],
  yearlyNetAssets: [], transactions: [], cashTransactions: [], loanTransactions: [], cryptoTransactions: [],
  lastUpdated: "2026-01-01T00:00:00.000Z", nickname: "",
});
const KR = data([stock({})]);
const US = data([stock({ id: "u", category: "foreign", currency: "USD" })]);
const KR_PENSION = data([stock({ id: "p", category: "pension" })]);
const base = (d: AssetData, today: string) => getAssetDrivenHighlights(d, today).find((m) => m.event.id === "stock-major-base-date");

describe("대주주 판정 기준일", () => {
  for (const today of ["2026-12-24", "2026-12-25", "2026-12-28", "2026-12-31"]) {
    it(`${today}: 국내 보유 = 일정 있음·임박 아님 / 미국만 = 일정 없음`, () => {
      const m = base(KR, today);
      expect(m).toBeDefined();
      expect(isImminentTaxMatch(m!, today)).toBe(false);
      expect(base(US, today)).toBeUndefined();
    });
  }
  it("연금 납입 마감은 그대로 임박(12/25~31) — 연금 보유자만", () => {
    const pension = (d: AssetData, today: string) => getAssetDrivenHighlights(d, today).find((m) => m.event.id !== "stock-major-base-date" && m.event.dueLabel === "~12/31");
    expect(isImminentTaxMatch(pension(KR_PENSION, "2026-12-28")!, "2026-12-28")).toBe(true);
    expect(pension(KR_PENSION, "2026-12-24") && isImminentTaxMatch(pension(KR_PENSION, "2026-12-24")!, "2026-12-24")).toBe(false);
  });
});
