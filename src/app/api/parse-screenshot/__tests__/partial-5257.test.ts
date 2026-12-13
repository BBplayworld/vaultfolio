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
  it("모델이 매입금액을 평단 칸에 넣고 수량을 못 읽어도 현재가는 0 — 평단만 화면 값으로 전달된다(프롬프트로 방지, 맞추기에서는 사용자가 확인)", async () => {
    const [r] = await parse([SHOT2({ averagePrice: 401216.8 })]);
    expect(r.currentPrice).toBe(0);
    expect(r.quantityMissing).toBe(true);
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

describe("① 형태는 기존 동작 그대로", () => {
  it("수량·현재가·평단·수익률을 읽으면 이전과 같은 값", async () => {
    const [r] = await parse([SHOT1()]);
    expect(r).toMatchObject({ quantity: 1410, currentPrice: 349.17, averagePrice: 284.55, quantityMissing: false, averagePriceEstimated: false, purchaseFx: 0 });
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
