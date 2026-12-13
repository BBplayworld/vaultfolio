// 5.257 #574 — route.ts 후처리: 화면에 없는 값을 만들어 내지 않는다(Gemini 응답 모킹).
// 평가금액(총액)→현재가 대입, 수익률 0 역산 평단, ≥5000 원화 판정이 인식 안 된 값을 만들지 않고, 매입환율을 응답으로 돌려준다.
import { beforeEach, describe, expect, it, vi } from "vitest";

const generate = vi.fn();
vi.mock("@google/genai", async (orig) => ({
  ...(await orig<typeof import("@google/genai")>()),
  GoogleGenAI: class { models = { generateContent: generate }; },
}));
vi.mock("@/server/api-guard", () => ({
  guardRequest: () => null,
  isRatioEntry: () => false,
  RATIO_POOL: { name: "ratio", dailyLimit: 60 },
  STOCK_TOTAL_POOL: { name: "stock-total", dailyLimit: 60 },
  reserveGeminiCalls: async () => null,
}));

import { POST } from "../route";

const png = (w: number, h: number) => {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
};
async function parse(rows: unknown[]) {
  generate.mockResolvedValue({ text: JSON.stringify(rows), candidates: [{ finishReason: "STOP" }] });
  const fd = new FormData();
  fd.set("image", new File([png(1080, 1920) as BlobPart], "a", { type: "image/png" }));
  const res = await POST(new Request("http://localhost/api/parse-screenshot", { method: "POST", body: fd }));
  return (await res.json()).stocks as any[];
}

beforeEach(() => {
  process.env.GEMINI_API_KEY = "test-key";
  generate.mockReset();
});

// ② 화면(평가금액·매입금액·현재환율·매입환율·거래소)을 모델이 읽은 모양. 수량·현재가·평단 열이 없다
const SHOT2 = (over: Record<string, unknown> = {}) => ({
  name: "테슬라", ticker: "TSLA", quantity: 0, quantityMissing: true, currentPrice: 0, averagePrice: 0,
  currentValue: 492329.7, profitAmount: 0, profitRate: 0, section: "해외", currency: "USD", brokerHint: "", purchaseFx: 1386.38, ...over,
});
const SHOT1 = (over: Record<string, unknown> = {}) => ({
  name: "테슬라", ticker: "TSLA", quantity: 1410, quantityMissing: false, currentPrice: 349.17, averagePrice: 284.5509,
  currentValue: 0, profitAmount: 91112.9, profitRate: 22.71, section: "해외", currency: "USD", brokerHint: "", ...over,
});

describe("② 형태(평가금액·매입금액·환율만) 후처리", () => {
  it("평가금액을 현재가·평단에 넣지 않는다 — 수량 미인식, 현재가 0, 평단 0(추정), 매입환율 전달", async () => {
    const [r] = await parse([SHOT2()]);
    expect(r).toMatchObject({ ticker: "TSLA", quantityMissing: true, currentPrice: 0, averagePrice: 0, averagePriceEstimated: true, purchaseFx: 1386.38, category: "foreign" });
  });
  it("수익률 0이어도 현재가=평단으로 역산하지 않는다", async () => {
    const [r] = await parse([SHOT2({ currency: "KRW" })]);
    expect(r.averagePrice).toBe(0);
    expect(r.currentPrice).toBe(0);
  });
  it("총액(≥5000)이 해외 원화 판정을 일으키지 않는다 — 통화를 못 읽어도 KRW가 되지 않는다", async () => {
    const [r] = await parse([SHOT2({ currency: "" })]);
    expect(r.originalCurrency).toBe("USD");
    expect(r.currency).toBe("USD");
  });
  it("오독 가드: 매입금액(401,216.80)·평가금액(492,329.70)이 평단 칸에 들어와도 평단 미인식(0)으로 거른다", async () => {
    for (const bad of [401216.8, 492329.7]) {
      const [r] = await parse([SHOT2({ averagePrice: bad })]);
      expect(r).toMatchObject({ currentPrice: 0, quantityMissing: true, averagePrice: 0, averagePriceEstimated: true });
    }
  });
  it("오독 가드: 수량·현재가를 읽은 행에서 평단이 총액이면(10배 이상) 걸러내고, 정상 평단은 통과", async () => {
    const [bad] = await parse([SHOT1({ averagePrice: 401216.8, profitRate: 0, profitAmount: 0, currentValue: 492329.7 })]);
    expect(bad.averagePriceEstimated).toBe(true);
    expect(bad.averagePrice).toBe(0);
    const [ok] = await parse([SHOT1()]);
    expect(ok).toMatchObject({ averagePrice: 284.5509, averagePriceEstimated: false });
  });
  it("오독 가드: 평가금액−평가손익(=매입금액)과 같은 값이 평단 칸에 있으면 걸러낸다", async () => {
    const [r] = await parse([SHOT2({ averagePrice: 401216.8, currentValue: 492329.7, profitAmount: 91112.9 })]);
    expect(r.averagePriceEstimated).toBe(true);
  });
  it("오독 가드: 평가금액이 수량 칸에 들어오면 수량 미인식 처리(현재가 있을 때 평가금액÷현재가와 10배 이상, 없을 때 평가금액과 같음)", async () => {
    const [a] = await parse([SHOT1({ quantity: 492329.7, currentValue: 492329.7 })]);
    expect(a.quantityMissing).toBe(true);
    const [b] = await parse([SHOT1({ quantity: 492329.7, currentValue: 492329.7, currentPrice: 0, averagePrice: 0 })]);
    expect(b.quantityMissing).toBe(true);
    const [ok] = await parse([SHOT1({ currentValue: 492329.7 })]);
    expect(ok).toMatchObject({ quantityMissing: false, quantity: 1410 });
  });
  it("평단 정밀도: 화면 자릿수(최대 4자리)를 유지 — 해외·국내 모두 4자리 반올림", async () => {
    const [f] = await parse([SHOT1({ quantity: 35, currentPrice: 179.83, averagePrice: 161.556, profitRate: 11.31, profitAmount: 639.59 })]);
    expect(f.averagePrice).toBe(161.556);
    const [d] = await parse([{ name: "삼성전자", ticker: "005930", quantity: 10, quantityMissing: false, currentPrice: 70000, averagePrice: 65000.5, profitRate: 7.69, section: "국내", currency: "KRW" }]);
    expect(d.averagePrice).toBe(65000.5);
  });
  it("행 7개 전부 매입환율을 돌려준다(범위 밖 값은 0)", async () => {
    const fx = [1386.38, 1421.99, 1341.99, 1399.49, 1339.52, 1383.59, 1476.09];
    const rows = await parse(fx.map((v, i) => SHOT2({ name: `종목${i}`, ticker: ["TSLA", "NVDA", "PLTR", "AVGO", "QLD", "VST", "TSLL"][i], purchaseFx: v })));
    expect(rows.map((r) => r.purchaseFx)).toEqual(fx);
    const [bad] = await parse([SHOT2({ purchaseFx: 9.2 })]);
    expect(bad.purchaseFx).toBe(0);
  });
  it("매입환율만 있는 행도 버리지 않는다(평가금액 등이 없어도)", async () => {
    const [r] = await parse([SHOT2({ currentValue: 0 })]);
    expect(r.purchaseFx).toBe(1386.38);
  });
  it("국내 종목에는 매입환율을 붙이지 않는다", async () => {
    const [r] = await parse([{ name: "삼성전자", ticker: "005930", quantity: 10, quantityMissing: false, currentPrice: 70000, averagePrice: 65000, profitRate: 7.69, section: "국내", currency: "KRW", purchaseFx: 1386.38 }]);
    expect(r.purchaseFx).toBe(0);
  });
});

describe("국내 2줄 헤더(평가금액 열 없음) 회귀 — 모델이 평가손익을 currentValue에 넣은 실측 응답", () => {
  const A = (over: Record<string, unknown>) => ({ quantityMissing: false, section: "국내", currency: "KRW", purchaseFx: 0, ...over });
  it("수량 120·현재가 71,400·currentValue(=평가손익) 739,800 → 수량·평단 유지", async () => {
    const rows = await parse([
      A({ name: "삼성전자", ticker: "005930", quantity: 120, averagePrice: 65250, currentPrice: 71400, currentValue: 739800, profitAmount: 739800, profitRate: 9.45 }),
      A({ name: "네이버", ticker: "035420", quantity: 15, averagePrice: 212300, currentPrice: 205500, currentValue: -102000, profitAmount: -102000, profitRate: -3.2 }),
      A({ name: "카카오", ticker: "035720", quantity: 40, averagePrice: 45100, currentPrice: 48950, currentValue: 154000, profitAmount: 154000, profitRate: 8.54 }),
    ]);
    expect(rows.map((r) => [r.quantity, r.quantityMissing, r.currentPrice, r.averagePrice, r.averagePriceEstimated])).toEqual([
      [120, false, 71400, 65250, false],
      [15, false, 205500, 212300, false],
      [40, false, 48950, 45100, false],
    ]);
  });
  it("진짜 평가금액이 있는 행의 총액 오독 가드는 그대로(수량 칸에 평가금액)", async () => {
    const [r] = await parse([A({ name: "삼성전자", ticker: "005930", quantity: 8568000, averagePrice: 65250, currentPrice: 71400, currentValue: 8568000, profitAmount: 738000, profitRate: 9.45 })]);
    expect(r.quantityMissing).toBe(true);
  });
});

describe("종목명 계좌 구분 접미어", () => {
  it("공백으로 떨어진 현금·신용·대출·담보는 종목명에서 제거, 이름 중간·붙은 글자는 유지", async () => {
    const rows = await parse([SHOT2({ name: "테슬라 현금" }), SHOT2({ name: "엔비디아 신용", ticker: "NVDA" }), SHOT2({ name: "KODEX 현금성자산", ticker: "" })]);
    expect(rows.map((r) => r.name)).toEqual(["테슬라", "엔비디아", "KODEX 현금성자산"]);
  });
});

describe("① 형태는 기존 동작 그대로", () => {
  it("수량·현재가·평단·수익률을 읽으면 이전과 같은 값", async () => {
    const [r] = await parse([SHOT1()]);
    expect(r).toMatchObject({ quantity: 1410, currentPrice: 349.17, averagePrice: 284.5509, quantityMissing: false, averagePriceEstimated: false, purchaseFx: 0 });
  });
  it("평단이 없고 수익률이 있으면 이전처럼 역산(추정 표시)", async () => {
    const [r] = await parse([SHOT1({ averagePrice: 0 })]);
    expect(r.averagePriceEstimated).toBe(true);
    expect(r.averagePrice).toBeCloseTo(349.17 / 1.2271, 1);
  });
  it("수량·평가금액만 있으면 평가금액÷수량으로 현재가(총액을 수량으로 나눈 1주당 값)", async () => {
    const [r] = await parse([SHOT1({ currentPrice: 0, averagePrice: 0, profitAmount: 0, profitRate: 0, currentValue: 492329.7 })]);
    expect(r.currentPrice).toBeCloseTo(349.17, 1);
    expect(r.averagePrice).toBe(0); // 수익률 0 → 평단 역산 안 함
  });
  it("원화로 읽은 해외 1주당 가격(≥5000)은 기존처럼 원화 판정", async () => {
    const [r] = await parse([SHOT1({ currency: "KRW", currentPrice: 480000, averagePrice: 390000 })]);
    expect(r.originalCurrency).toBe("KRW");
  });
});
