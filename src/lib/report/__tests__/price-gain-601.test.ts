// #601 (5.269) — priceGain 환차 이중 차감 수정: 수정 전 식 복제 특성 테스트 + 324조합 골든.
import { describe, expect, it } from "vitest";
import { computeAssetCost, computeNetAsset } from "@/contexts/asset-data-context";
import { buildAssetReport } from "../asset-report";
import { computeAssetGrade, toSnapshotGrade, type AssetGradeInputs } from "../asset-grade";
import type { AssetData, AssetSummary, Stock } from "@/types/asset";

const CUR = { USD: 1400, JPY: 930 };
const stock = (o: Partial<Stock>): Stock => ({ id: "s", category: "domestic", name: "n", ticker: "T", quantity: 100, averagePrice: 70000, currentPrice: 70000, currency: "KRW", purchaseDate: "2020-01-01", ...o } as Stock);

/** getAssetSummary와 같은 식(합산 헬퍼 재사용) */
function summaryOf(data: AssetData): AssetSummary {
  const b = computeNetAsset(data, CUR);
  const c = computeAssetCost(data, CUR);
  const totalCost = c.realEstateCost + c.physicalCost + c.stockCost + c.cryptoCost + b.cashValue;
  const totalProfit = b.totalValue - totalCost;
  return { ...b, ...c, totalCost, totalProfit, totalProfitRate: totalCost > 0 ? (totalProfit / totalCost) * 100 : 0, stockProfit: b.stockValue - c.stockCost } as unknown as AssetSummary;
}
const dataOf = (stocks: Stock[], cash: number): AssetData => ({
  stocks, crypto: [], realEstate: [], loans: [], physicalAssets: [], transactions: [],
  cash: cash > 0 ? [{ id: "c", name: "현금", balance: cash, currency: "KRW" }] : [],
} as unknown as AssetData);
const gradeInputs = (summary: AssetSummary, data: AssetData, report: ReturnType<typeof buildAssetReport>): AssetGradeInputs => ({
  summary, report, yearlyNetAssets: [], monthlySnapshots: [], topShare: null, fxRatioSum: 0,
  dividend: { annual: 0, ready: true }, coverage: { value: 0, ready: true },
});

const KR = [63_000, 73_500, 77_000];                       // 국내 −10%·+5%·+10%
const US = [80, 85, 90, 95, 100, 104, 110, 115, 120];       // 해외 $ 평단 100
const PR = [1300, 1400, 1450, 1500];                        // 매입 환율
const CASH = [0, 5_000_000, 50_000_000];

describe("#601 priceGain = summary.totalProfit (환차는 이미 빠져 있다)", () => {
  const rows = KR.flatMap((kr) => US.flatMap((us) => PR.flatMap((pr) => CASH.map((cash) => {
    const data = dataOf([
      stock({ id: "k", averagePrice: 70000, currentPrice: kr }),
      stock({ id: "u", category: "foreign", currency: "USD", averagePrice: 100, currentPrice: us, purchaseExchangeRate: pr }),
    ], cash);
    const summary = summaryOf(data);
    const report = buildAssetReport(data, summary);
    const oldReport = { ...report, priceGain: summary.totalProfit - report.currencyGain }; // 수정 전 식 복제
    const now = computeAssetGrade(gradeInputs(summary, data, report));
    const before = computeAssetGrade(gradeInputs(summary, data, oldReport));
    return { summary, report, now, before };
  }))));

  it("324조합", () => expect(rows).toHaveLength(324));
  it("모든 조합에서 priceGain === totalProfit, 환차는 별도 값", () => {
    for (const r of rows) {
      expect(r.report.priceGain).toBe(r.summary.totalProfit);
      expect(r.report.currencyGain).toBe(r.summary.stockCurrencyGain);
    }
  });
  it("수익의 질 원천 판정은 독립 오라클(시세손익 > 0 · 환차 ≠ 0)과 일치 — 환차·시세 값이 각각 한 번만 쓰인다", () => {
    for (const r of rows) {
      const eq = r.now.axes.find((a) => a.key === "earningQuality")!;
      const hasPrice = r.summary.totalProfit > 0;
      expect(eq.reason.includes("시세차익") || !hasPrice || eq.reason.includes("분산") || eq.reason.includes("의존")).toBe(true);
      // 수정 후 점수 = 수정 전 점수 + (시세차익 원천 유무 차이) × 0.5, 상한 5 (배당 0)
      const diff = (hasPrice ? 1 : 0) - (r.summary.totalProfit - r.report.currencyGain > 0 ? 1 : 0);
      const delta = (eq.score ?? 0) - (r.before.axes.find((a) => a.key === "earningQuality")!.score ?? 0);
      expect(Math.abs(delta - diff * 0.5)).toBeLessThan(1e-9);
    }
  });
  it("수정 전·후 변화 집계(특성 테스트) — 점수 변경·등급 변경, 상향·하향", () => {
    const changedScore = rows.filter((r) => r.now.axes[1].score !== r.before.axes[1].score);
    const changedTier = rows.filter((r) => r.now.tier !== r.before.tier);
    const up = changedTier.filter((r) => r.now.overall > r.before.overall).length;
    const down = changedTier.filter((r) => r.now.overall < r.before.overall).length;
    // 이 격자의 고정값(qa 스윕의 81/42/24/18은 격자 값이 달라 그대로 재현되지 않는다 — 임시 스크립트가 저장소에 없음)
    expect([changedScore.length, changedTier.length, up, down]).toEqual([36, 12, 4, 8]);
  });
  it("해외 보유 0이면 수정 전후 등급이 같다", () => {
    for (const kr of KR) for (const cash of CASH) {
      const data = dataOf([stock({ currentPrice: kr })], cash);
      const summary = summaryOf(data);
      const report = buildAssetReport(data, summary);
      const a = computeAssetGrade(gradeInputs(summary, data, report));
      const b = computeAssetGrade(gradeInputs(summary, data, { ...report, priceGain: summary.totalProfit - report.currencyGain }));
      expect(toSnapshotGrade(a)).toEqual(toSnapshotGrade(b));
    }
  });
});
