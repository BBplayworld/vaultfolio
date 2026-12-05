// 5.218 #460 — 세금 일정 '주식' 태그 오표기 정정: 국내 상장주식 예정신고(2/28·8/31)는 국내 보유자에게만, 칩 라벨은 "주식"
import { describe, expect, it } from "vitest";
import type { AssetData, Stock } from "@/types/asset";
import { getAssetDrivenHighlights, isImminentTaxMatch } from "@/lib/tax-utils";
import { TAX_TAG_LABEL } from "../tax-calendar";

const stock = (over: Partial<Stock>): Stock => ({ id: "s", name: "x", ticker: "X", quantity: 1, averagePrice: 1, currentPrice: 1, currency: "KRW", category: "domestic", ...over }) as Stock;
const data = (stocks: Stock[]): AssetData => ({
  realEstate: [], stocks, crypto: [], cash: [], loans: [],
  yearlyNetAssets: [], transactions: [], cashTransactions: [], loanTransactions: [], cryptoTransactions: [],
  lastUpdated: "2026-01-01T00:00:00.000Z", nickname: "",
});
const KR = stock({});
const US = stock({ id: "u", category: "foreign", currency: "USD" });
const ids = (d: AssetData, today: string) => getAssetDrivenHighlights(d, today).map((m) => m.event.id);

describe("5.218 세금 일정 주식 태그", () => {
  it("라벨: stock = 주식, domestic·foreign 유지", () => {
    expect(TAX_TAG_LABEL.stock).toBe("주식");
    expect(TAX_TAG_LABEL.domestic).toBe("국내주식");
    expect(TAX_TAG_LABEL.foreign).toBe("해외주식");
  });

  const cases: [string, AssetData, boolean][] = [
    ["해외만", data([US]), false],
    ["국내만", data([KR]), true],
    ["국내+해외", data([KR, US]), true],
    ["주식 없음", data([]), false],
  ];
  for (const [name, d, has] of cases) {
    it(`${name}: 2027-01-15 → 2/28, 2027-07-20 → 8/31 예정신고 ${has ? "포함" : "제외"}`, () => {
      expect(ids(d, "2027-01-15").includes("stock-major-2h-prelim")).toBe(has);
      expect(ids(d, "2027-07-20").includes("stock-major-1h-prelim")).toBe(has);
    });
  }

  it("해외만: 5/31 양도세는 그대로 관련", () => {
    expect(ids(data([US]), "2027-05-20")).toContain("capital-gains-final");
  });

  // main과 동일한 12월 결과(precheck 실측): 해외만·없음 = 없음, 국내 보유 = 기준일만(임박 아님)
  for (const today of ["2026-12-05", "2026-12-31"]) {
    it(`${today} 홈 팁 입력: main과 동일`, () => {
      for (const d of [data([US]), data([])]) expect(ids(d, today)).toEqual([]);
      for (const d of [data([KR]), data([KR, US])]) {
        expect(ids(d, today)).toEqual(["stock-major-base-date"]);
        expect(getAssetDrivenHighlights(d, today).some((m) => isImminentTaxMatch(m, today))).toBe(false);
      }
    });
  }
});
