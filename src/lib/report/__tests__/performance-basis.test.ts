// 5.269 #599 — 화면 기준(D·P·L·N·I·M·E) 항등식. 요약·보고 값은 건드리지 않는다.
import { describe, expect, it } from "vitest";
import { computeAssetCost, computeNetAsset } from "@/contexts/asset-data-context";
import { buildAssetReport } from "../asset-report";
import { computeBasis, mineRows } from "../performance-basis";
import { computeStockTotals } from "@/app/(main)/_components/views/detail/asset-detail-tabs";
import type { AssetData, AssetSummary, Stock } from "@/types/asset";

const RATES = { USD: 1450, JPY: 930 };
const stock = (o: Partial<Stock>): Stock => ({ id: "s", category: "domestic", name: "n", ticker: "T", quantity: 1, averagePrice: 1, currentPrice: 1, currency: "KRW", purchaseDate: "2020-01-01", ...o } as Stock);

function summaryOf(data: AssetData): AssetSummary {
  const b = computeNetAsset(data, RATES);
  const c = computeAssetCost(data, RATES);
  const totalCost = c.realEstateCost + c.physicalCost + c.stockCost + c.cryptoCost + b.cashValue;
  const totalProfit = b.totalValue - totalCost;
  return { ...b, ...c, totalCost, totalProfit, totalProfitRate: totalCost > 0 ? (totalProfit / totalCost) * 100 : 0 } as unknown as AssetSummary;
}
const data = (o: Partial<AssetData>): AssetData => ({ stocks: [], crypto: [], cash: [], realEstate: [], loans: [], physicalAssets: [], transactions: [], ...o } as unknown as AssetData);
const re = (purchase: number, current: number, deposit = 0): never => ({ id: "r", name: "집", purchasePrice: purchase, currentValue: current, tenantDeposit: deposit }) as never;
const loan = (balance: number, rate: number): never => ({ id: "l" + balance, name: "대출", balance, interestRate: rate, type: "credit" }) as never;
const cash = (balance: number): never => ({ id: "c", name: "현금", balance, currency: "KRW" }) as never;

const scenarios: Array<[string, AssetData]> = [
  ["A 부채 있음(국내)", data({ realEstate: [re(350_000_000, 380_000_000)], stocks: [stock({ quantity: 1000, averagePrice: 96_400, currentPrice: 107_660 })], cash: [cash(35_900_000)], loans: [loan(200_000_000, 4.2), loan(12_000_000, 6)] })],
  ["B 현금 많음·부채 0", data({ stocks: [stock({ quantity: 1000, averagePrice: 50_000, currentPrice: 60_000 })], cash: [cash(150_000_000)] })],
  ["C 해외 주식만", data({ stocks: [stock({ category: "foreign", currency: "USD", quantity: 1000, averagePrice: 100, currentPrice: 110, purchaseExchangeRate: 1300 })] })],
  ["자본잠식(N < 0)", data({ realEstate: [re(300_000_000, 250_000_000)], loans: [loan(400_000_000, 5)] })],
  ["보증금만 있음", data({ realEstate: [re(300_000_000, 320_000_000, 100_000_000)] })],
  ["해외 + 대출 + 현금", data({ stocks: [stock({ category: "foreign", currency: "USD", quantity: 50, averagePrice: 200, currentPrice: 180, purchaseExchangeRate: 1380 })], cash: [cash(5_000_000)], loans: [loan(30_000_000, 3.5)] })],
];

describe.each(scenarios)("%s", (_n, d) => {
  const s = summaryOf(d);
  const r = buildAssetReport(d, s);
  const b = computeBasis(s, r.annualInterest);
  it("D + P = 지금 자산, D + P − L = 순자산(홈 Hero와 같은 summary.netAsset)", () => {
    expect(Math.abs(b.D + b.P - s.totalValue)).toBeLessThan(1e-6);
    expect(Math.abs(b.D + b.P - b.L - s.netAsset)).toBeLessThan(1e-6);
    expect(b.N).toBe(s.netAsset);
  });
  it("원장 항등식: 1 + 2 = 3, 3 − 4 − 5 = 6(원 단위), 마지막 행 = round(순자산)", () => {
    const l = b.ledger;
    expect(l.net).toBe(Math.round(s.netAsset));
    expect(l.base + l.gain).toBe(l.asset);
    if (b.hasDebt) {
      expect(l.asset - l.loan - l.deposit).toBe(l.net);
      expect(Math.abs(l.loan + l.deposit - Math.round(b.L))).toBeLessThanOrEqual(1);
      if (s.loanBalance > 0) expect(Math.abs(l.loan - Math.round(s.loanBalance))).toBeLessThanOrEqual(1);
      if (s.tenantDepositTotal > 0) expect(Math.abs(l.deposit - Math.round(s.tenantDepositTotal))).toBeLessThanOrEqual(1);
    } else {
      expect(Math.abs(l.asset - l.net)).toBeLessThanOrEqual(1);
    }
  });
  it("내 돈 기준 접힘 행: 항등식 3개 원 단위, 순자산 = 원장 = 홈, 내 돈 = 넣은 돈 − 대출 − 받은 보증금", () => {
    const m = mineRows(b);
    expect(m.net).toBe(Math.round(s.netAsset));
    expect(m.equity + m.gain).toBe(m.net); // 4 + 5 = 6
    expect(m.gain - m.interest).toBe(m.after); // 5 − 7 = 8
    if (b.hasDebt) expect(m.base - m.loan - m.deposit).toBe(m.equity); // 1 − 2 − 3 = 4
    expect(m.gain).toBe(b.ledger.gain);
    expect(m.gainRate === null || m.equity > 0).toBe(true);
  });
  it("내 돈 E = D − L, E + P = N(±1원), 내 돈 몫 + 빌린 돈 몫 = P, 이자 뒤 합 = M", () => {
    expect(b.E).toBeCloseTo(b.D - b.L, 6);
    expect(Math.abs(b.E + b.P - b.N)).toBeLessThan(1e-6);
    expect(b.equityShare + b.debtShare).toBeCloseTo(b.P, 6);
    expect(b.equityNet + b.debtNet).toBeCloseTo(b.M, 6);
    expect(b.M).toBeCloseTo(b.P - r.annualInterest, 6);
  });
  it("등급 입력 report.*는 요약 값 그대로(화면 기준과 무관)", () => {
    expect(r.totalProfit).toBe(s.totalProfit);
    expect(r.equity).toBeCloseTo(s.totalCost - s.loanBalance - s.tenantDepositTotal, 6);
    expect(r.currencyGain).toBe(s.stockCurrencyGain);
  });
});

describe("해외 보유 — D·P가 주식 탭(computeStockTotals)과 같다", () => {
  it("해외 주식만: D·P = 주식 줄 원가·평가손익(1원 미만), 병합 조건 성립", () => {
    const d = scenarios[2][1];
    const s = summaryOf(d);
    const b = computeBasis(s, 0);
    const t = computeStockTotals(d.stocks, RATES);
    expect(Math.abs(b.D - t.totalCost)).toBeLessThan(1);
    expect(Math.abs(b.P - t.totalProfit)).toBeLessThan(1);
    expect(s.totalCost).not.toBeCloseTo(t.totalCost, 0); // 요약은 현재 환율 원가라 값이 다르다(화면에서만 맞춘다)
  });
  it("국내만 보유하면 D = totalCost, P = totalProfit(화면 기준 diff 0)", () => {
    const s = summaryOf(scenarios[0][1]);
    const b = computeBasis(s, 1);
    expect(b.D).toBe(s.totalCost);
    expect(b.P).toBe(s.totalProfit);
  });
  it("환차 + · 시세 − · 이자 있음: M = P − I, 평가손익 부호가 시세와 달라질 수 있다", () => {
    const d = data({ stocks: [stock({ category: "foreign", currency: "USD", quantity: 100, averagePrice: 100, currentPrice: 95, purchaseExchangeRate: 1200 })], loans: [loan(10_000_000, 5)] });
    const s = summaryOf(d);
    const b = computeBasis(s, 500_000);
    expect(s.totalProfit).toBeLessThan(0);
    expect(s.stockCurrencyGain).toBeGreaterThan(0);
    expect(b.P).toBeGreaterThan(s.totalProfit);
    expect(b.M).toBeCloseTo(b.P - 500_000, 6);
  });
});
