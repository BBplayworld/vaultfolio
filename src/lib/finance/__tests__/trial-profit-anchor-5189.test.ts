// 5.189 D5 — 체험 데모의 평단·현재가·기간 종가 정합.
// 체험은 시세 갱신을 하지 않아 보유 현재가가 데모 고정값인데 /api/finance/profit 종가는 실종가라
// 5.188 preview에서 SK하이닉스 1년 행이 `750,000 → 5,550,000원 +640%`(불리기 평단 대비 +26.7%)로 역전됐다(5.188 ui-review·decision-brief).
// 종가 픽스처 모양·값: 5.188 dev-notes §4 preview 실호출(2026-11-30, KIS 실값) — 국내 최근 종가·1년 변화는 그 표에서 역산,
// 해외 종가는 같은 표의 행 값과 맞는 근사(AAPL·NVDA)다. 응답 모양은 ProfitRefEntry(refPrice·refDate·prevPrice·prevDate) 그대로.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { anchorProfitRefToHeldPrices, computePeriodStockProfitTotal, computePeriodStockValues } from "../profit-utils";
import { materializeDemo } from "@/lib/preview/demo-payload";
import { computeAssetCost, computeNetAsset } from "@/contexts/asset-data-context";
import { buildLiveAttributionCurr } from "@/lib/report/asset-report";
import { resolveSettlementWindow } from "@/lib/report/settlement";
import { computeSettlementCauses, settlementDelta } from "@/app/(main)/_components/views/activity/change-hero";
import type { ProfitRefResponse } from "@/app/api/finance/profit/route";
import type { AssetData, MonthlyAssetSnapshot, Stock } from "@/types/asset";

const TODAY = "2026-11-30";
const RATES = { USD: 1430, JPY: 925 };
const demoRaw = JSON.parse(readFileSync(path.resolve(__dirname, "../../preview/demo-data.json"), "utf8"));
const demo = () => materializeDemo(demoRaw, TODAY) as unknown as { assetData: AssetData; snapshots: { monthly: MonthlyAssetSnapshot[] } };

// 1년(25.11.28 → 26.11.27) 실종가 — 국내는 5.188 dev-notes §4 main 행 값 ÷ 수량으로 역산
const YEAR: ProfitRefResponse = {
  "005930": { refPrice: 100_000, refDate: "2025-11-28" },  // +78,600 × 65 = +5,109,000
  "000660": { refPrice: 530_000, refDate: "2025-11-28" },  // (1,110,000 − 530,000) × 5 = +2,900,000
  "069500": { refPrice: 55_156, refDate: "2025-11-28" },   // (76,705 − 55,156) × 40 = +861,960
  "360750": { refPrice: 26_454, refDate: "2025-11-28" },   // −454 × 105 = −47,670
  AAPL: { refPrice: 195, refDate: "2025-11-28" },
  NVDA: { refPrice: 205, refDate: "2025-11-28" },
};
const DAILY: ProfitRefResponse = {
  "005930": { refPrice: 178_600, refDate: "2026-11-27", prevPrice: 176_000, prevDate: "2026-11-26" },
  "000660": { refPrice: 1_110_000, refDate: "2026-11-27", prevPrice: 1_090_000, prevDate: "2026-11-26" },
  "069500": { refPrice: 76_705, refDate: "2026-11-27", prevPrice: 76_000, prevDate: "2026-11-26" },
  "360750": { refPrice: 26_000, refDate: "2026-11-27", prevPrice: 25_900, prevDate: "2026-11-26" },
  AAPL: { refPrice: 278.5, refDate: "2026-11-27", prevPrice: 276, prevDate: "2026-11-26" },
  NVDA: { refPrice: 177, refDate: "2026-11-27", prevPrice: 180, prevDate: "2026-11-26" },
};

const row = (st: Stock, p: ProfitRefResponse, d: ProfitRefResponse) => {
  const v = computePeriodStockValues([st], p[st.ticker!], d[st.ticker!], RATES)!;
  return { amount: v.currentValue - v.refValue, rate: (v.currentValue - v.refValue) / v.refValue, fromPurchase: v.fromPurchase };
};
const byId = (data: AssetData, id: string) => data.stocks.find((s) => s.id === id)!;

describe("anchorProfitRefToHeldPrices — 체험 종가를 데모 현재가 눈금으로", () => {
  it("SK하이닉스 1년 행: 앵커 전 +640%(5.188 preview 역전 재현) → 앵커 뒤 평단 대비 +26.7%", () => {
    const sk = byId(demo().assetData, "demo_st_hynix");
    const before = row(sk, YEAR, DAILY);
    expect(before.fromPurchase).toBe(true);
    expect(Math.round(before.rate * 100)).toBe(640); // 750,000 → 5,550,000
    const a = anchorProfitRefToHeldPrices([sk], YEAR, DAILY);
    const after = row(sk, a.period!, a.daily!);
    expect(after.amount).toBeCloseTo((190_000 - 150_000) * sk.quantity, 6); // 평단 대비 손익 그대로(5.198: 수량 5 → 40)
    expect(Math.round(after.rate * 1000) / 10).toBe(26.7);
  });

  it("기간 중 산 종목(SK·Apple·NVIDIA·KODEX 200) 행 수익률 = 불리기 평단 대비 수익률(현지 통화 주가 기준, 환율분 이내)", () => {
    const { stocks } = demo().assetData;
    const a = anchorProfitRefToHeldPrices(stocks, YEAR, DAILY);
    const bought = stocks.filter((s) => row(s, a.period!, a.daily!).fromPurchase);
    expect(bought.map((s) => s.id).sort()).toEqual(["demo_st_aapl", "demo_st_hynix", "demo_st_isa", "demo_st_nvda"]);
    for (const s of bought) {
      const r = row(s, a.period!, a.daily!);
      // 행은 시작·끝 모두 현재 환율이라 주가 수익률과 같다
      expect(r.rate).toBeCloseTo(s.currentPrice / s.averagePrice - 1, 10);
      // 불리기·상세 평단 대비(해외는 매입 환율 원가)와의 차이는 환율분뿐
      const rate = s.currency === "USD" ? RATES.USD : 1;
      const costRate = s.currency === "USD" ? s.purchaseExchangeRate! : 1;
      const grow = (s.currentPrice * rate) / (s.averagePrice * costRate) - 1;
      expect(Math.abs(r.rate - grow)).toBeLessThanOrEqual(Math.abs(rate / costRate - 1) * (1 + grow) + 1e-9);
    }
  });

  it("기간 전 보유 행은 실종가 변화율 유지, Hero = 기간 전 보유분 변화 + 매수분 평단 대비(수용 기준 ③)", () => {
    const { stocks } = demo().assetData;
    const a = anchorProfitRefToHeldPrices(stocks, YEAR, DAILY);
    let held = 0;
    let boughtSum = 0;
    for (const s of stocks) {
      const r = row(s, a.period!, a.daily!);
      if (r.fromPurchase) { boughtSum += (s.currentPrice - s.averagePrice) * s.quantity * (s.currency === "USD" ? RATES.USD : 1); continue; }
      const raw = row(s, YEAR, DAILY);
      // 실종가 1년 변화율 그대로 — 원화 종목은 시작 종가를 원 단위로 반올림하므로(qa F-1) 0.01%p 이내
      expect(Math.abs(r.rate - raw.rate)).toBeLessThan(1e-4);
      held += r.amount;
    }
    const total = computePeriodStockProfitTotal(stocks, a.period, a.daily, RATES)!;
    expect(total).toBeCloseTo(held + boughtSum, 6);
  });

  it("끝 값 = 보유 현재가(곱셈 오차 없이), 일별 전일 종가도 같은 배율, 입력은 바꾸지 않는다", () => {
    const { stocks } = demo().assetData;
    const snap = JSON.stringify([YEAR, DAILY]);
    const a = anchorProfitRefToHeldPrices(stocks, YEAR, DAILY);
    for (const s of stocks) {
      expect(a.daily![s.ticker!]!.refPrice).toBe(s.currentPrice);
      const k = s.currentPrice / DAILY[s.ticker!]!.refPrice;
      const prev = DAILY[s.ticker!]!.prevPrice! * k;
      // 원화 종목은 원 단위 반올림(qa F-1), 해외는 배율 값 그대로
      if (s.currency === "USD") expect(a.daily![s.ticker!]!.prevPrice).toBeCloseTo(prev, 8);
      else expect(a.daily![s.ticker!]!.prevPrice).toBe(Math.round(prev));
      expect(a.period![s.ticker!]!.refDate).toBe(YEAR[s.ticker!]!.refDate);
    }
    expect(JSON.stringify([YEAR, DAILY])).toBe(snap);
  });

  it("하루(period === daily): 같은 응답이면 같은 결과 객체", () => {
    const { stocks } = demo().assetData;
    const a = anchorProfitRefToHeldPrices(stocks, DAILY, DAILY);
    expect(a.period).toBe(a.daily);
  });

  it("최근 종가·현재가가 없는 종목과 null 항목은 그대로, daily 없으면 입력 그대로", () => {
    const st = { ticker: "005930", category: "domestic", currentPrice: 0 } as Stock;
    const a = anchorProfitRefToHeldPrices([st], YEAR, { ...DAILY, X: null });
    expect(a.period!["005930"]).toEqual(YEAR["005930"]);
    expect(a.daily!.X).toBeNull();
    const b = anchorProfitRefToHeldPrices([st], YEAR, undefined);
    expect(b.period).toBe(YEAR);
    expect(b.daily).toBeUndefined();
  });
});

// qa F-1 — profit-chart와 같은 식으로 Hero(반올림 전 합)와 행 표시값(원 반올림) 합·시작값 합이 맞는지
const WEEK: ProfitRefResponse = {
  "005930": { refPrice: 171_000, refDate: "2026-11-20" }, "000660": { refPrice: 1_051_000, refDate: "2026-11-20" },
  "069500": { refPrice: 74_985, refDate: "2026-11-20" }, "360750": { refPrice: 25_745, refDate: "2026-11-20" },
  AAPL: { refPrice: 271.49, refDate: "2026-11-20" }, NVDA: { refPrice: 181.36, refDate: "2026-11-20" },
};
const MONTH: ProfitRefResponse = {
  "005930": { refPrice: 163_700, refDate: "2026-10-30" }, "000660": { refPrice: 987_000, refDate: "2026-10-30" },
  "069500": { refPrice: 73_215, refDate: "2026-10-30" }, "360750": { refPrice: 25_335, refDate: "2026-10-30" },
  AAPL: { refPrice: 270.37, refDate: "2026-10-30" }, NVDA: { refPrice: 202.89, refDate: "2026-10-30" },
};
const rowsOf = (stocks: Stock[], p: ProfitRefResponse, d: ProfitRefResponse, daily: boolean) => stocks.map((s) => {
  const rate = s.currency === "USD" ? RATES.USD : 1;
  if (daily) {
    const e = d[s.ticker!]!;
    return { ref: e.prevPrice! * s.quantity * rate, cur: e.refPrice * s.quantity * rate };
  }
  const v = computePeriodStockValues([s], p[s.ticker!], d[s.ticker!], RATES)!;
  return { ref: v.refValue, cur: v.currentValue };
});

describe("체험 Hero = 행 표시값 합(qa F-1, 일·주·월·연)", () => {
  it.each([["일", DAILY, true], ["주", WEEK, false], ["월", MONTH, false], ["연", YEAR, false]] as const)("%s: Hero 증감·시작값 = 행(원 반올림) 합", (_n, ref, daily) => {
    const { stocks } = demo().assetData;
    const a = anchorProfitRefToHeldPrices(stocks, daily ? DAILY : ref, DAILY);
    const rows = rowsOf(stocks, a.period!, a.daily!, daily);
    const heroProfit = rows.reduce((s, r) => s + (r.cur - r.ref), 0);
    const heroCur = rows.reduce((s, r) => s + r.cur, 0);
    const heroRef = heroCur - heroProfit;
    expect(Math.round(heroProfit)).toBe(rows.reduce((s, r) => s + Math.round(r.cur - r.ref), 0));
    expect(Math.round(heroRef)).toBe(rows.reduce((s, r) => s + Math.round(r.ref), 0));
    // 원화 종목 행 시작값은 원 단위 정수
    stocks.forEach((s, i) => { if (s.currency !== "USD") expect(Number.isInteger(rows[i].ref)).toBe(true); });
  });
});

describe("데모 기록 정합(5.189 D5)", () => {
  const causesOf = (month: string) => {
    const p = demo();
    const n = computeNetAsset(p.assetData, RATES);
    const live = buildLiveAttributionCurr(p.assetData, RATES, { ...n, ...computeAssetCost(p.assetData, RATES) } as never);
    const w = resolveSettlementWindow(p.snapshots.monthly, month, TODAY);
    const { delta } = settlementDelta(w, n.netAsset);
    const { mapped } = computeSettlementCauses({ start: w.start, end: w.end, live, deltaNet: delta, startDate: w.startDate, endDate: w.endDate, liveCash: n.cashValue, exchangeHistory: {}, assetData: p.assetData, rates: RATES });
    return { delta, causes: mapped.causes };
  };

  // 5.198 #410: 매매 수량 ×2(TIGER 5 → 10주) — 시드 원가 차이도 같은 배율로 180,000
  it("11월 '기록 안 된 변화' 694,000 → 90,000(상환 500,000·매수 104,000을 현금 잔액에 반영), 원인 합 = 증감", () => {
    const { delta, causes } = causesOf("2026-11");
    expect(causes.find((c) => c.key === "unrecorded")?.amount).toBe(180_000);
    expect(causes.reduce((s, c) => s + c.amount, 0)).toBe(delta);
  });

  it("남는 90,000원 = 10월 기록(@M-1)의 주식 투입원가가 지금 보유 − 이후 매수보다 90,000원 적은 시드 값(원인 기록, 데이터는 그대로)", () => {
    const p = demo();
    const m1 = p.snapshots.monthly.find((m) => m.month === "2026-10")!;
    // 10/28 환율(1,380)로 본 지금 보유 원가 − 10/28 뒤 매수(TIGER 5주 × 20,800)
    const fx = m1.fx!.USD;
    const costNow = p.assetData.stocks.reduce((s, st) => s + st.averagePrice * st.quantity * (st.currency === "USD" ? fx : 1), 0);
    const buyAfter = p.assetData.transactions.filter((t) => t.date > m1.date! && t.type === "buy").reduce((s, t) => s + t.quantity * t.price, 0);
    expect(buyAfter).toBe(208_000);
    expect(costNow - buyAfter - m1.cost!.stock).toBe(180_000);
  });
});
