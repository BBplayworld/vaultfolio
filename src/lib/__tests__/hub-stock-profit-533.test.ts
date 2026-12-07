// 5.246 #533 P2-1 — 상세 허브 주식 줄 손익 = 상세 헤더(computeStockTotals, 매입환율 원가). getAssetSummary.stockProfit은 불변.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { computeStockTotals } from "@/app/(main)/_components/views/detail/asset-detail-tabs";
import type { Stock } from "@/types/asset";

const rd = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");

describe("허브 주식 줄", () => {
  const hub = rd("src/app/(main)/_components/views/detail/detail-hub.tsx");
  it("주식 손익은 computeStockTotals(상세 헤더와 같은 함수)", () => {
    expect(hub).toContain("computeStockTotals(assetData.stocks, exchangeRates)");
    expect(hub).not.toContain("s.stockProfit");
  });
  it("getAssetSummary.stockProfit 정의는 그대로(환차 제외)", () => {
    const ctx = rd("src/contexts/asset-data-context.tsx");
    expect(ctx).toMatch(/stockProfit\s*=\s*stockValue\s*-\s*stockCost|stockProfit: stockValue - stockCost|stockProfit,/);
  });
  it("매입환율이 다르면 환율 3값에서 상세 합계에 환차가 반영된다", () => {
    const st = { id: "a", name: "A", ticker: "A", category: "foreign", currency: "USD", quantity: 10, averagePrice: 100, currentPrice: 100, purchaseExchangeRate: 1300, broker: "b", } as unknown as Stock;
    const at = (usd: number) => computeStockTotals([st], { USD: usd, JPY: 9 }).totalProfit;
    // 현재 환율이 오를수록 손익이 커진다(환차 포함) — 매입환율 1300 기준
    expect(at(1200)).toBeLessThan(at(1300));
    expect(at(1300)).toBeLessThan(at(1400));
  });
});
