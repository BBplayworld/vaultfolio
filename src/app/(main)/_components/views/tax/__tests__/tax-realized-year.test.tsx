// 5.213 새해 세금 화면 연도 전환 — 1~5월 작년 / 6~12월 올해, 닫힌 연도 문구 (qa 선행 표 고정)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { AssetData, Stock, Transaction } from "@/types/asset";

let mockData: AssetData;
vi.mock("@/contexts/asset-data-context", () => ({
  useAssetData: () => ({ assetData: mockData, exchangeRates: { USD: 1380, JPY: 912 }, exchangeRateDate: "" }),
}));

import { TaxCalendarView, realizedGainYear } from "../tax-calendar-view";

const stock = {
  id: "s1", category: "foreign", name: "애플", ticker: "AAPL", quantity: 0, averagePrice: 100, currentPrice: 200,
  currency: "USD", purchaseDate: "2020-01-01", purchaseExchangeRate: 1300,
} as unknown as Stock;
const sell = (date: string, price = 200): Transaction =>
  ({
    id: `t-${date}`, stockId: "s1", type: "sell", date, quantity: 20, price, currency: "USD", exchangeRate: 1380,
    createdAt: `${date}T00:00:00.000Z`, averagePriceAtTrade: 100, avgExchangeRateAtTrade: 1300,
  }) as unknown as Transaction;
const data = (txs: Transaction[]) =>
  ({
    realEstate: [], stocks: [stock], crypto: [], cash: [], loans: [], yearlyNetAssets: [], transactions: txs,
    cashTransactions: [], loanTransactions: [], cryptoTransactions: [], lastUpdated: "", nickname: "",
  }) as unknown as AssetData;
const render = (now: string, txs: Transaction[]) => {
  vi.setSystemTime(new Date(`${now}T03:00:00Z`)); // KST 정오
  mockData = data(txs);
  return renderToStaticMarkup(<TaxCalendarView />).replace(/<!-- -->/g, "");
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("realizedGainYear 경계", () => {
  it("5/31=작년, 6/1=올해, 1/1=작년, 12/31=올해", () => {
    expect(realizedGainYear("2027-05-31")).toEqual({ year: 2026, closed: true });
    expect(realizedGainYear("2027-06-01")).toEqual({ year: 2027, closed: false });
    expect(realizedGainYear("2027-01-01")).toEqual({ year: 2026, closed: true });
    expect(realizedGainYear("2026-12-31")).toEqual({ year: 2026, closed: false });
  });
});

describe("5.213 실현손익 카드 표시 연도", () => {
  it("12/5·12/31: 2026 카드, 진행 연도 문구 (현행 불변)", () => {
    for (const d of ["2026-12-05", "2026-12-31"]) {
      const h = render(d, [sell("2026-09-10")]);
      expect(h).toContain("2026년 해외주식 실현손익");
      expect(h).toContain("2027년 5월 양도소득세 확정신고 대상");
    }
  });
  it("12월 공제 이내: '연말까지' 문장 유지", () => {
    const h = render("2026-12-05", [sell("2026-09-10", 101)]);
    expect(h).toContain("현재로선 신고 대상이 아닙니다. 연말까지의 추가 매도로 달라질 수 있습니다.");
  });
  it("2027-01-02·03-15·05-31: 2026 카드 + 올해 5월 신고 대상", () => {
    for (const d of ["2027-01-02", "2027-03-15", "2027-05-31"]) {
      const h = render(d, [sell("2026-09-10")]);
      expect(h).toContain("2026년 해외주식 실현손익");
      expect(h).toContain("2027년 5월 양도소득세 확정신고 대상");
      expect(h).not.toContain("2028년");
    }
  });
  it("닫힌 연도 공제 이내: '연말까지' 문장 없음", () => {
    const h = render("2027-01-02", [sell("2026-09-10", 101)]);
    expect(h).toContain("신고 대상이 아닙니다.");
    expect(h).not.toContain("연말까지");
    expect(h).not.toContain("현재로선");
  });
  it("작년 0·올해 1월 매도: 올해 카드로 폴백(현행 동작·진행 연도 문구)", () => {
    for (const d of ["2027-01-02", "2027-03-15"]) {
      const h = render(d, [sell("2027-01-02")]);
      expect(h).toContain("2027년 해외주식 실현손익");
      expect(h).toContain("2028년 5월 양도소득세 확정신고 대상");
    }
  });
  it("작년·올해 매도 모두 0이면 카드 없음", () => {
    expect(render("2027-03-15", [])).not.toContain("해외주식 실현손익");
  });
  it("2027-03-15 2026·2027 둘 다: 2026만 집계(합산 금지)", () => {
    const h = render("2027-03-15", [sell("2026-09-10"), sell("2027-02-01")]);
    expect(h).toContain("2026년 해외주식 실현손익");
    expect(h).toContain("반영된 매도 1건");
  });
  it("2027-06-01: 2026만 있으면 카드 없음, 2027도 있으면 2027 카드", () => {
    expect(render("2027-06-01", [sell("2026-09-10")])).not.toContain("해외주식 실현손익");
    const h = render("2027-06-01", [sell("2026-09-10"), sell("2027-02-01")]);
    expect(h).toContain("2027년 해외주식 실현손익");
    expect(h).toContain("2028년 5월 양도소득세 확정신고 대상");
  });
});
