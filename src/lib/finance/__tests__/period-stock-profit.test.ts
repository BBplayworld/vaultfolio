// 5.188 D2 — 기간 주식 수익에서 산 날 전 구간 제외.
// 픽스처 모양은 /api/finance/profit 응답(ProfitRefEntry: refPrice·refDate)을 그대로 따른다
// (qa-facts.md 2026-11-30 데모 목: 1년 기준일 2025-11-28, 끝 종가 2026-11-27, USD 1,430원).
import { describe, it, expect } from "vitest";
import { boughtAfterPeriodStart, computePeriodStockProfitTotal, computePeriodStockValues } from "../profit-utils";
import type { Stock } from "@/types/asset";
import { defaultNewPurchaseDate, planStockImport } from "@/lib/asset/import-inherit";
import type { ProfitRefResponse } from "@/app/api/finance/profit/route";

const RATES = { USD: 1430, JPY: 950 };

const stock = (o: Partial<Stock>): Stock => ({
  id: "s", ticker: "005930", category: "domestic", name: "종목", quantity: 10,
  averagePrice: 100, currentPrice: 100, currency: "KRW", purchaseDate: "2024-01-01", ...o,
} as Stock);

const YEAR: ProfitRefResponse = {
  "005930": { refPrice: 50000, refDate: "2025-11-28" },
  NVDA: { refPrice: 100, refDate: "2025-11-28" },
  "069500": { refPrice: 30000, refDate: "2025-11-28" },
};
const DAILY: ProfitRefResponse = {
  "005930": { refPrice: 70000, refDate: "2026-11-27", prevPrice: 69000, prevDate: "2026-11-26" },
  NVDA: { refPrice: 180, refDate: "2026-11-27", prevPrice: 178, prevDate: "2026-11-26" },
  "069500": { refPrice: 40000, refDate: "2026-11-27", prevPrice: 39500, prevDate: "2026-11-26" },
};

// main(f1c48090) 식 — 지금 수량 × (최근 종가 − 기준 종가) × 현재 환율
const mainRow = (st: Stock, ref: number, base: number, rate = 1) => ({ refValue: ref * st.quantity * rate, currentValue: base * st.quantity * rate });

describe("boughtAfterPeriodStart", () => {
  it("매수일 > 기준일이면 true, 같은 날·이전이면 false", () => {
    expect(boughtAfterPeriodStart({ purchaseDate: "2026-06-03", averagePrice: 1 }, "2025-11-28")).toBe(true);
    expect(boughtAfterPeriodStart({ purchaseDate: "2025-11-28", averagePrice: 1 }, "2025-11-28")).toBe(false);
    expect(boughtAfterPeriodStart({ purchaseDate: "2024-01-01", averagePrice: 1 }, "2025-11-28")).toBe(false);
  });
  it("매수일이 비었거나 형식이 다르면(옛 데이터) 판정하지 않는다 — 무변경", () => {
    expect(boughtAfterPeriodStart({ purchaseDate: "", averagePrice: 1 }, "2025-11-28")).toBe(false);
    expect(boughtAfterPeriodStart({ purchaseDate: "2026.06.03", averagePrice: 1 }, "2025-11-28")).toBe(false);
    expect(boughtAfterPeriodStart({ purchaseDate: undefined as unknown as string, averagePrice: 1 }, "2025-11-28")).toBe(false);
  });
  it("평단이 0이면 기준 종가 유지", () => {
    expect(boughtAfterPeriodStart({ purchaseDate: "2026-06-03", averagePrice: 0 }, "2025-11-28")).toBe(false);
  });
});

describe("computePeriodStockValues — 기간 안에 산 종목 = 평단 대비 손익(현재 환율)", () => {
  it("해외: 5개월 전 산 NVDA는 (최근 종가 − 평단) × 수량 × 현재 환율, ±1원", () => {
    const nv = stock({ ticker: "NVDA", category: "foreign", currency: "USD", quantity: 3, averagePrice: 140, purchaseDate: "2026-06-20" });
    const v = computePeriodStockValues([nv], YEAR.NVDA, DAILY.NVDA, RATES)!;
    expect(v.fromPurchase).toBe(true);
    expect(Math.abs(v.currentValue - v.refValue - (180 - 140) * 3 * 1430)).toBeLessThanOrEqual(1);
    expect(v.refDate).toBe("2025-11-28"); // 시장 날짜 줄은 기간 기준일 그대로
  });
  it("국내: 9개월 전 산 종목도 평단부터", () => {
    const k = stock({ ticker: "069500", quantity: 10, averagePrice: 36000, purchaseDate: "2026-02-10" });
    const v = computePeriodStockValues([k], YEAR["069500"], DAILY["069500"], RATES)!;
    expect(Math.abs(v.currentValue - v.refValue - 40000 * 10 + 36000 * 10)).toBeLessThanOrEqual(1);
  });
});

describe("computePeriodStockValues — 기간 전 보유 종목은 main과 같은 값", () => {
  it("국내·해외 모두 main 식과 정확히 같다(toBe)", () => {
    const s = stock({ quantity: 65, averagePrice: 52000, purchaseDate: "2023-05-02" });
    const v = computePeriodStockValues([s], YEAR["005930"], DAILY["005930"], RATES)!;
    const m = mainRow(s, 50000, 70000);
    expect(v.refValue).toBe(m.refValue);
    expect(v.currentValue).toBe(m.currentValue);
    expect(v.fromPurchase).toBe(false);

    const us = stock({ ticker: "NVDA", category: "foreign", currency: "USD", quantity: 7, averagePrice: 40.5, purchaseDate: "2024-01-01" });
    const vu = computePeriodStockValues([us], YEAR.NVDA, DAILY.NVDA, RATES)!;
    const mu = mainRow(us, 100, 180, 1430);
    expect(vu.refValue).toBe(mu.refValue);
    expect(vu.currentValue).toBe(mu.currentValue);
  });
  it("기준가가 없으면 null(기준가 없음 표시 유지)", () => {
    expect(computePeriodStockValues([stock({})], undefined, DAILY["005930"], RATES)).toBeNull();
    expect(computePeriodStockValues([stock({})], null, DAILY["005930"], RATES)).toBeNull();
  });
});

describe("병합 행(같은 티커 여러 증권사) — 항목별 매수일로 나눠 센다", () => {
  it("기간 전 보유분은 기준 종가, 기간 중 산 분은 평단", () => {
    const a = stock({ id: "a", quantity: 50, averagePrice: 45000, purchaseDate: "2023-01-01" });
    const b = stock({ id: "b", quantity: 15, averagePrice: 60000, purchaseDate: "2026-03-01" });
    const v = computePeriodStockValues([a, b], YEAR["005930"], DAILY["005930"], RATES)!;
    expect(v.refValue).toBe(50000 * 50 + 60000 * 15);
    expect(v.currentValue).toBe(70000 * 65);
    expect(v.fromPurchase).toBe(true);
  });
  it("성적표 합계(항목별)와 화면 병합 행 합이 같다", () => {
    const a = stock({ id: "a", quantity: 50, averagePrice: 45000, purchaseDate: "2023-01-01" });
    const b = stock({ id: "b", quantity: 15, averagePrice: 60000, purchaseDate: "2026-03-01" });
    const merged = computePeriodStockValues([a, b], YEAR["005930"], DAILY["005930"], RATES)!;
    const total = computePeriodStockProfitTotal([a, b], YEAR, DAILY, RATES)!;
    expect(Math.abs(total - (merged.currentValue - merged.refValue))).toBeLessThanOrEqual(1e-6);
  });
});

describe("데모 형태 손계산 — 1년 Hero ≤ 기간 전 보유 시세 변화 + 1년 내 매수분 평단 대비", () => {
  it("산 뒤 전체 손익보다 1년 수익이 커지는 역전이 사라진다", () => {
    const held = stock({ id: "h", quantity: 65, averagePrice: 52000, purchaseDate: "2023-05-02" });
    const nv = stock({ id: "n", ticker: "NVDA", category: "foreign", currency: "USD", quantity: 3, averagePrice: 140, purchaseDate: "2026-06-20" });
    const kd = stock({ id: "k", ticker: "069500", quantity: 10, averagePrice: 36000, purchaseDate: "2026-02-10" });
    const all = [held, nv, kd];
    const total = computePeriodStockProfitTotal(all, YEAR, DAILY, RATES)!;
    const heldChange = (70000 - 50000) * 65;
    const boughtVsAvg = (180 - 140) * 3 * 1430 + (40000 - 36000) * 10;
    expect(Math.abs(total - (heldChange + boughtVsAvg))).toBeLessThanOrEqual(1);
    // main 식이면 산 날 전 구간까지 들어가 더 크다
    const mainTotal = heldChange + (180 - 100) * 3 * 1430 + (40000 - 30000) * 10;
    expect(total).toBeLessThan(mainTotal);
    // 1년 안에 산 종목은 1년 수익이 평단 대비 손익을 넘지 않는다
    for (const s of [nv, kd]) {
      const v = computePeriodStockValues([s], YEAR[s.ticker!], DAILY[s.ticker!], RATES)!;
      const rate = s.currency === "USD" ? 1430 : 1;
      expect(v.currentValue - v.refValue).toBeLessThanOrEqual((DAILY[s.ticker!]!.refPrice - s.averagePrice) * s.quantity * rate + 1);
    }
  });
});

// qa D-1 — 매수일 기본값(올해 1월 1일)은 실제 쓰기 경로(planStockImport + defaultNewPurchaseDate)로 만든 종목으로 고정한다
describe("매수일 기본값 1월 1일 = 기간 전 보유(main과 동일)", () => {
  const imported = (today: string): Stock => {
    const incoming = [stock({ id: "stock_import_1_0", ticker: "035420", name: "NAVER", quantity: 100, averagePrice: 120000, currentPrice: 190000, purchaseDate: "" })];
    const plan = planStockImport([], incoming, "merge", defaultNewPurchaseDate(today), today);
    return plan.items[0];
  };
  it("2026-11-30 등록: 매수일 2026-01-01, 1년 칸은 main 식과 toBe 동일(평단 대비로 바뀌지 않음)", () => {
    const s = imported("2026-11-30");
    expect(s.purchaseDate).toBe("2026-01-01");
    const ref = { refPrice: 200000, refDate: "2025-11-28" };
    const base = { refPrice: 190000, refDate: "2026-11-27" };
    const v = computePeriodStockValues([s], ref, base, RATES)!;
    expect(v.fromPurchase).toBe(false);
    expect(v.refValue).toBe(200000 * 100);
    expect(v.currentValue - v.refValue).toBe(-1_000_000);
    expect(computePeriodStockProfitTotal([s], { "035420": ref }, { "035420": base }, RATES)).toBe(-1_000_000);
  });
  it("2027-01-05 등록: 매수일 2027-01-01이 1주·1개월 기준일보다 뒤여도 main과 동일", () => {
    const s = imported("2027-01-05");
    expect(s.purchaseDate).toBe("2027-01-01");
    const base = { refPrice: 190000, refDate: "2027-01-04" };
    const week = computePeriodStockValues([s], { refPrice: 191000, refDate: "2026-12-28" }, base, RATES)!;
    const month = computePeriodStockValues([s], { refPrice: 195000, refDate: "2026-12-04" }, base, RATES)!;
    expect(week.currentValue - week.refValue).toBe(-100_000);
    expect(month.currentValue - month.refValue).toBe(-500_000);
  });
  it("실제 매수일(2026-06-03)을 넣은 종목은 평단부터 유지", () => {
    const s = { ...imported("2026-11-30"), purchaseDate: "2026-06-03" };
    const v = computePeriodStockValues([s], { refPrice: 200000, refDate: "2025-11-28" }, { refPrice: 190000, refDate: "2026-11-27" }, RATES)!;
    expect(v.fromPurchase).toBe(true);
    expect(v.currentValue - v.refValue).toBe((190000 - 120000) * 100);
  });
});
