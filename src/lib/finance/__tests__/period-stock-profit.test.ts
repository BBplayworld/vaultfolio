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

// 5.209 #441 — 기간 중 사고판 수량 반영 (KRW 국내주, 기준 종가 100, 최근 종가 110, 기준일 2026-01-02)
import { indexTxsByStock } from "../profit-utils";
import { heldQtyAt, reconstructQty } from "../dividend-calc";
import type { Transaction } from "@/types/asset";

describe("computePeriodStockValues — 기간 중 거래 수량 반영(5.209)", () => {
  const REF = { refPrice: 100, refDate: "2026-01-02" };
  const BASE = { refPrice: 110, refDate: "2026-12-04" };
  const R1 = { USD: 1, JPY: 100 };
  const st = (o: Partial<Stock> = {}) => stock({ id: "a", quantity: 40, averagePrice: 100, purchaseDate: "2025-06-01", ...o });
  const tx = (o: Partial<Transaction>): Transaction => ({
    id: "t", stockId: "a", ticker: "005930", stockName: "x", type: "sell", quantity: 60, price: 105,
    currency: "KRW", date: "2026-05-10", reflected: true, createdAt: "", ...o,
  } as Transaction);
  const calc = (items: Stock[], txs?: Transaction[], rates = R1) =>
    computePeriodStockValues(items, REF, BASE, rates, txs ? indexTxsByStock(txs) : undefined)!;
  const diff = (v: { refValue: number; currentValue: number }) => v.currentValue - v.refValue;

  it("A 부분 매도: 시작 10,000 끝 10,700 손익 +700, 판 돈 포함", () => {
    const v = calc([st()], [tx({})]);
    expect(v.refValue).toBe(10000);
    expect(v.currentValue).toBe(10700);
    expect(diff(v)).toBe(700);
    expect(v.withSellProceeds).toBe(true);
    expect(v.fromPurchase).toBe(false);
  });
  it("B 기존 행에 추가 매수: 시작 11,000 끝 11,000 손익 0, 산 값", () => {
    const v = calc([st({ quantity: 100 })], [tx({ type: "buy", quantity: 50, price: 120 })]);
    expect(v.refValue).toBe(11000);
    expect(v.currentValue).toBe(11000);
    expect(v.fromPurchase).toBe(true);
    expect(v.withSellProceeds).toBe(false);
  });
  it("C 새 행(매수일 기간 중, 거래 0건) = main과 같은 값", () => {
    const rows = [st({ id: "a", quantity: 50 }), st({ id: "c", quantity: 50, averagePrice: 120, purchaseDate: "2026-06-01" })];
    const v = calc(rows, []);
    const m = calc(rows);
    expect(v).toEqual(m);
    expect(diff(v)).toBe(0);
    expect(v.fromPurchase).toBe(true);
  });
  it("거래 없음(undefined·빈 Map·다른 종목 거래)은 main과 동일", () => {
    const s = st();
    const m = calc([s]);
    expect(calc([s], [])).toEqual(m);
    expect(calc([s], [tx({ stockId: "zzz" })])).toEqual(m);
    expect(m.withSellProceeds).toBe(false);
  });
  it("맞추기 덮어씀(manual, 기준일 뒤): 지금 식 폴백 시작 4,000 손익 +400", () => {
    const v = calc([st({ positionSource: "manual", positionEffectiveDate: "2026-08-01" })], [tx({})]);
    expect(v.refValue).toBe(4000);
    expect(diff(v)).toBe(400);
    expect(v.withSellProceeds).toBe(false);
  });
  it("음수 역산·부동소수는 폴백, NaN 없음", () => {
    const v = calc([st()], [tx({ type: "buy", quantity: 60, price: 105 })]);
    expect(v.refValue).toBe(4000);
    expect(Number.isNaN(v.currentValue)).toBe(false);
    const f = calc([st({ quantity: 0.3 })], [tx({ type: "buy", quantity: 0.1, price: 100 }), tx({ id: "t2", type: "buy", quantity: 0.2, price: 100 })]);
    expect(f.fromPurchase).toBe(true); // 역산 0주(폴백 아님)
    expect(f.refValue).toBeCloseTo(30, 6);
  });
  it("당일 경계·미반영 거래는 기간 안 거래로 세지 않는다", () => {
    const s = st();
    expect(calc([s], [tx({ date: "2026-01-02" })])).toEqual(calc([s]));
    expect(calc([s], [tx({ reflected: false })])).toEqual(calc([s]));
  });
  it("통화 불일치·체결가 이상은 폴백", () => {
    const s = st();
    expect(calc([s], [tx({ currency: "USD" })])).toEqual(calc([s]));
    expect(calc([s], [tx({ price: 0 })])).toEqual(calc([s]));
    expect(calc([s], [tx({ price: NaN })])).toEqual(calc([s]));
  });
  it("USD 종목은 현재 환율 1개 적용", () => {
    const s = st({ ticker: "NVDA", category: "foreign", currency: "USD" });
    const v = calc([s], [tx({ currency: "USD" })], { USD: 1400, JPY: 100 });
    expect(diff(v)).toBe(700 * 1400);
  });
  it("병합 행: 항목별 계산 후 합, 총합 = computePeriodStockProfitTotal = 행 합", () => {
    const rows = [st({ id: "a" }), st({ id: "b", quantity: 100 })];
    const txs = [tx({}), tx({ id: "t3", stockId: "b", type: "buy", quantity: 50, price: 120 })];
    const v = calc(rows, txs);
    expect(v.fromPurchase && v.withSellProceeds).toBe(true);
    expect(diff(v)).toBe(700 + 0);
    const total = computePeriodStockProfitTotal(
      rows, { "005930": REF }, { "005930": BASE }, R1, txs,
    );
    expect(total).toBe(diff(v));
    const each = rows.reduce((a, r) => a + diff(calc([r], txs)), 0);
    expect(each).toBe(diff(v));
  });
});

describe("reconstructQty — heldQtyAt 코어 공유(배당 diff 0)", () => {
  it("무작위 거래 200건: heldQtyAt = 추출 전 식과 qty·qtyUsed 동일", () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let i = 0; i < 200; i++) {
      const s = stock({ id: "a", quantity: Math.floor(rnd() * 100), purchaseDate: rnd() < 0.5 ? "2025-03-01" : "", positionSource: rnd() < 0.3 ? "manual" : undefined, positionEffectiveDate: rnd() < 0.5 ? "2026-05-01" : undefined } as Partial<Stock>);
      const txs = Array.from({ length: Math.floor(rnd() * 5) }, (_, k) => ({
        id: `t${k}`, stockId: "a", ticker: "x", stockName: "x", type: rnd() < 0.5 ? "buy" : "sell", quantity: Math.floor(rnd() * 30),
        price: 100, currency: "KRW", date: `2026-0${1 + Math.floor(rnd() * 9)}-1${Math.floor(rnd() * 9)}`, reflected: rnd() < 0.85, createdAt: "",
      })) as Transaction[];
      const payout = `2026-0${1 + Math.floor(rnd() * 9)}-15`;
      // 추출 전 식(참조 구현)
      const ref = (() => {
        const own = txs.filter((t) => t.stockId === s.id && t.reflected);
        if (s.purchaseDate && payout <= s.purchaseDate) return { qty: 0, qtyUsed: own.length === 0 ? "current" : "derived" };
        if (own.length === 0) return { qty: s.quantity, qtyUsed: "current" };
        if (s.positionSource === "manual") {
          const e = s.positionEffectiveDate || s.purchaseDate;
          if (e && e > payout) return { qty: s.quantity, qtyUsed: "current" };
        }
        let q = s.quantity;
        for (const t of own) { if (t.date < payout) continue; q = t.type === "buy" ? q - t.quantity : q + t.quantity; }
        q = Math.round(q * 1e8) / 1e8 + 0;
        if (Number.isNaN(q) || q < 0) return { qty: s.quantity, qtyUsed: "current" };
        return { qty: q, qtyUsed: "derived" };
      })();
      expect(heldQtyAt(s, txs, payout)).toEqual(ref);
    }
  });
  it("after 모드는 기준일 당일 거래를 되돌리지 않는다", () => {
    const s = stock({ id: "a", quantity: 10 });
    const t = { id: "t", stockId: "a", type: "buy", quantity: 4, price: 1, currency: "KRW", date: "2026-01-02", reflected: true } as Transaction;
    expect(reconstructQty(s, [t], "2026-01-02", "after").qty).toBe(10);
    expect(reconstructQty(s, [t], "2026-01-02", "onOrAfter").qty).toBe(6);
  });
});
