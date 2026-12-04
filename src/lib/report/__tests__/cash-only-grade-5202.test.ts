// 5.202 #422 현금만 보유 시 분산 쏠림 감점 — qa 패턴표 7행(qa-defects D2)
import { describe, expect, it } from "vitest";
import { buildAssetReport } from "../asset-report";
import { computeAssetGrade } from "../asset-grade";
import type { AssetData, AssetSummary } from "@/types/asset";

const sum = (o: Partial<AssetSummary>): AssetSummary => ({
  totalValue: 0, totalCost: 0, totalProfit: 0, totalProfitRate: 0, netAsset: 0, loanBalance: 0, tenantDepositTotal: 0,
  stockValue: 0, stockCost: 0, stockProfit: 0, cryptoValue: 0, cryptoCost: 0, cryptoProfit: 0,
  realEstateValue: 0, realEstateCost: 0, realEstateProfit: 0, physicalValue: 0, physicalCost: 0, physicalProfit: 0,
  cashValue: 0, stockCurrencyGain: 0, ...o,
} as AssetSummary);
const emptyData = { realEstate: [], stocks: [], crypto: [], cash: [], loans: [], yearlyNetAssets: [], transactions: [] } as unknown as AssetData;
const grade = (s: AssetSummary) => computeAssetGrade({
  summary: s, report: buildAssetReport(emptyData, s), yearlyNetAssets: [], monthlySnapshots: [], topShare: null, fxRatioSum: 0,
  dividend: { annual: 0, ready: true }, coverage: { value: 0, ready: true },
});
const M = 1_000_000;

describe("분산 축 패턴표", () => {
  it.each([
    ["현금만 5백만", { totalValue: 5 * M, totalCost: 5 * M, netAsset: 5 * M, cashValue: 5 * M }, 2, "현금 100% 쏠림.", 2.5],
    ["현금만 + 신용대출", { totalValue: 5 * M, totalCost: 5 * M, netAsset: 3 * M, cashValue: 5 * M, loanBalance: 2 * M }, 2, "현금 100% 쏠림.", 2.5],
    ["주식만(현금 0)", { totalValue: 10 * M, totalCost: 8 * M, netAsset: 10 * M, stockValue: 10 * M, stockCost: 8 * M }, 2, "주식 100% 쏠림.", 3],
    ["주식 + 현금 1원(범위 밖, 현행 유지)", { totalValue: 10 * M + 1, totalCost: 8 * M + 1, netAsset: 10 * M + 1, stockValue: 10 * M, stockCost: 8 * M, cashValue: 1 }, 3.5, "주식 100% 쏠림.", 3.5],
    ["주식 75% + 현금 25%", { totalValue: 12 * M, totalCost: 11 * M, netAsset: 12 * M, stockValue: 9 * M, stockCost: 8 * M, cashValue: 3 * M }, 4.5, "주식 75%로 다소 집중.", 4],
    ["부동산만", { totalValue: 500 * M, totalCost: 400 * M, netAsset: 500 * M, realEstateValue: 500 * M, realEstateCost: 400 * M }, 2, "부동산 100% 쏠림.", 3],
    ["주식 50 + 코인 50", { totalValue: 10 * M, totalCost: 10 * M, netAsset: 10 * M, stockValue: 5 * M, stockCost: 5 * M, cryptoValue: 5 * M, cryptoCost: 5 * M }, 5, "자산군·분야·통화가 고루 분산돼 있습니다.", 4],
  ] as [string, Partial<AssetSummary>, number, string, number][])("%s", (_n, o, score, reason, overall) => {
    const g = grade(sum(o));
    const d = g.axes.find((a) => a.key === "diversification")!;
    expect(d.score).toBe(score);
    expect(d.reason).toBe(reason);
    expect(g.overall).toBe(overall);
  });
  it("현금만은 실버로 한 단계 내려간다(골드 3.5 → 실버 2.5)", () => {
    const g = grade(sum({ totalValue: 5 * M, totalCost: 5 * M, netAsset: 5 * M, cashValue: 5 * M }));
    expect(g.overall).toBe(2.5);
    expect(g.tier).toBe("silver");
    expect(grade(sum({ totalValue: 5 * M, totalCost: 5 * M, netAsset: 3 * M, cashValue: 5 * M, loanBalance: 2 * M })).tier).toBe("silver");
  });
});
