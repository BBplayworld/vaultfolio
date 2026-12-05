// 5.211 시뮬 환율 기준 1줄(후보 통화만·기준일 괄호)·계산 기준 박스 환율 줄 삭제
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { TaxYearEndSimulator } from "../tax-year-end-simulator";
import type { AssetData, Stock } from "@/types/asset";

const RATES = { USD: 1380, JPY: 912 };
const st = (o: Partial<Stock>): Stock => ({
  id: "s1", category: "foreign", name: "애플", ticker: "AAPL", quantity: 10, averagePrice: 100, currentPrice: 120,
  currency: "USD", purchaseDate: "2026-01-01", purchaseExchangeRate: 1300, ...o,
} as Stock);
const data = (stocks: Stock[]) => ({
  realEstate: [], stocks, crypto: [], cash: [], loans: [], yearlyNetAssets: [], transactions: [],
  cashTransactions: [], loanTransactions: [], cryptoTransactions: [], lastUpdated: "", nickname: "",
} as unknown as AssetData);
const html = (stocks: Stock[], date?: string) =>
  renderToStaticMarkup(<TaxYearEndSimulator assetData={data(stocks)} exchangeRates={RATES} exchangeRateDate={date} />);

describe("5.211 시뮬 환율 기준 줄", () => {
  it("USD만: USD만 표시, 기준일 M/D", () => {
    const h = html([st({})], "2026-12-05");
    expect(h).toContain('data-testid="tax-sim-fx-basis"');
    expect(h).toContain("원화 환산: 매입은 저장된 환율 · 지금 환율 1,380원(12/5 기준)");
    expect(h).not.toContain("100엔");
  });
  it("JPY 후보 포함 시 100엔 이어붙임", () => {
    const h = html([st({}), st({ id: "s2", ticker: "X", currency: "JPY" })], "2026-12-05");
    expect(h).toContain("지금 환율 1,380원(12/5 기준) · 100엔 912원");
  });
  it("기준일 없으면 괄호 생략", () => {
    const h = html([st({})], "");
    expect(h).toContain("지금 환율 1,380원<");
    expect(h).not.toContain("기준)");
  });
  it("후보 0건이면 줄 없음", () => {
    const h = html([], "2026-12-05");
    expect(h).not.toContain("tax-sim-fx-basis");
  });
  it("계산 기준 박스: 환율 줄 삭제, 나머지 5줄 유지", () => {
    const h = html([st({})], "2026-12-05");
    expect(h).not.toContain("환율은 매도는 현재 환율");
    expect((h.match(/<li>/g) ?? []).length).toBe(5);
  });
});

describe("5.212 환율 줄 대체 문구·추정 칩", () => {
  it("매입 환율 있는 USD만: 현행 문구 유지", () => {
    const h = html([st({})], "2026-12-05");
    expect(h).not.toContain("(없으면 지금 환율)");
  });
  it("매입 환율 없는 종목 섞임: 문구 덧붙임 + 행 추정 칩", () => {
    const h = html([st({}), st({ id: "s2", ticker: "X", purchaseExchangeRate: undefined })], "2026-12-05");
    expect(h).toContain("원화 환산: 매입은 저장된 환율(없으면 지금 환율) · 지금 환율 1,380원(12/5 기준)");
    expect(h).toContain('data-testid="tax-sim-row-estimated"');
  });
});
