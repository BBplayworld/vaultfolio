// 5.276 #600 선행 — 평가손익 3곳(점검 칸·상세 주식 헤더·성적표 주식 칸)의 계산 경로가 원 단위로 같다
// 세 곳 모두 computeStockTotals(= 보유 건마다 computeStockMetrics 합, 상장폐지 제외)를 쓴다. 점검 칸 행·묶음 합도 같은 값이어야 한다.
import { describe, expect, it } from "vitest";
import type { Stock } from "@/types/asset";
import type { StockLabels } from "@/lib/asset/stock-labels";
import { computeStockTotals } from "@/app/(main)/_components/views/detail/asset-detail-tabs";
import { boardTotal, buildAxisGroups, buildBoardRows, BOARD_AXES } from "@/lib/asset/grow-board";

const RATES = { USD: 1400, JPY: 900 };
const NOW = Date.parse("2026-12-28T03:00:00Z");
const stock = (o: Partial<Stock>): Stock => ({
  id: "s", category: "domestic", name: "삼성전자", ticker: "005930", quantity: 65,
  averagePrice: 70000, currentPrice: 80000, currency: "KRW", purchaseDate: "2025-03-04", ...o,
} as Stock);

const STOCKS: Stock[] = [
  stock({ id: "d1" }), // 국내 1
  stock({ id: "f1", category: "foreign", name: "Apple", ticker: "AAPL", quantity: 30, averagePrice: 180, currentPrice: 150, currency: "USD", purchaseExchangeRate: 1300 } as Partial<Stock>), // 해외 1(환차 포함)
  stock({ id: "x1", name: "폐지전자", ticker: "999990", quantity: 3, averagePrice: 1000, currentPrice: 0, inactiveStatus: "delisted" } as Partial<Stock>), // 상장폐지 1(제외)
];

describe("5.276 평가손익 3곳 계산 경로 대조", () => {
  const totals = computeStockTotals(STOCKS, RATES); // 상세 › 주식 '전체' 헤더·성적표 주식 칸이 쓰는 호출 그대로
  const rows = buildBoardRows(STOCKS, RATES, { items: {} } as unknown as StockLabels, NOW);

  it("점검 칸 종합(boardTotal) = 상세 헤더·성적표 주식 칸(computeStockTotals) 원 단위", () => {
    expect(Math.round(boardTotal(STOCKS, RATES, rows).profit)).toBe(Math.round(totals.totalProfit));
  });
  it("상장폐지 제외: 행 2개, 폐지 종목 손익이 합에 섞이지 않는다", () => {
    expect(rows).toHaveLength(2);
    const withoutDelisted = computeStockTotals(STOCKS.filter((s) => s.inactiveStatus !== "delisted"), RATES);
    expect(Math.round(totals.totalProfit)).toBe(Math.round(withoutDelisted.totalProfit));
  });
  it("행 손익 합 = 묶음 손익 합 = 전체 (모든 기준 축)", () => {
    const rowSum = rows.reduce((s, r) => s + r.profit, 0);
    expect(Math.round(rowSum)).toBe(Math.round(totals.totalProfit));
    for (const a of BOARD_AXES) {
      const g = buildAxisGroups(a.value, rows).reduce((s, x) => s + x.profit, 0);
      expect(Math.round(g)).toBe(Math.round(totals.totalProfit));
    }
  });
  it("해외 종목은 매입 환율 원가 기준(환차 포함)이라 달러 기준 손익과 다르다", () => {
    const usd = computeStockTotals(STOCKS, RATES, "USD");
    expect(Math.round(usd.totalProfit)).not.toBe(Math.round(totals.totalProfit));
  });
});
