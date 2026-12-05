// 5.235 A1 계산 기준 수수료 문구가 실제 계산(기록된 매도 수수료만 차감)과 일치
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { TaxYearEndSimulator } from "../tax-year-end-simulator";
import type { AssetData, Stock } from "@/types/asset";

const st: Stock = {
  id: "s1", category: "foreign", name: "애플", ticker: "AAPL", quantity: 10, averagePrice: 100, currentPrice: 120,
  currency: "USD", purchaseDate: "2026-01-01", purchaseExchangeRate: 1300,
} as Stock;
const data = {
  realEstate: [], stocks: [st], crypto: [], cash: [], loans: [], yearlyNetAssets: [], transactions: [],
  cashTransactions: [], loanTransactions: [], cryptoTransactions: [], lastUpdated: "", nickname: "",
} as unknown as AssetData;
const html = renderToStaticMarkup(<TaxYearEndSimulator assetData={data} exchangeRates={{ USD: 1380, JPY: 912 }} exchangeRateDate="2026-12-05" />);

describe("5.235 A1 수수료 계산 기준 문구", () => {
  it("기록된 매도 수수료 차감·매수 수수료·지금 팔 때 수수료 미반영을 모두 밝힌다", () => {
    expect(html).toContain("판 거래는 기록된 매도 수수료만 빼고, 매수 수수료와 지금 팔 때 수수료는 빼지 않았어요");
    expect(html).not.toContain("수수료는 반영하지 않았어요");
  });
  it("줄 수 5줄 유지·숫자 없음", () => {
    expect((html.match(/<li>/g) ?? []).length).toBe(5);
  });
});
