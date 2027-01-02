import { describe, expect, it } from "vitest";
import { buildStockGroupHead } from "@/lib/finance/stock-page";
import type { Stock } from "@/types/asset";
import { checkReply } from "../ai";
import { buildFirstInput } from "../ai-prompt";
import { parseAttach, projectAttach } from "../attach";
import { composeHoldings } from "../compose";
import { toAttach, type Composition } from "../compose-ai";
import { postContext } from "../post-context";
import { isRb, rbLabel, rbOf, RB_CODES } from "../return-band";

const rates = { USD: 1400, JPY: 900 } as never;
const st = (ticker: string, quantity: number, averagePrice: number, currentPrice: number, id = ticker): Stock => ({ id, name: ticker, ticker, category: "domestic", quantity, averagePrice, currentPrice, currency: "KRW" }) as never;
const hold = (showRb: boolean, stocks: Stock[], picks = ["005930"]) => {
  const r = composeHoldings({ source: "mine", stocks, rates }, picks, false, (a) => a, false, showRb);
  return r.ok && r.attach.kind === "holdings" ? r.attach.items : [];
};

describe("수익률 범위", () => {
  it("경계값은 0에서 먼 구간, 반올림 뒤 판정", () => {
    const cases: [number, string][] = [[-30, "l30"], [-29.9, "l5"], [-5, "l5"], [-4.99, "l5"], [-4.94, "z"], [0, "z"], [4.94, "z"], [4.99, "p5"], [5, "p5"], [29.9, "p5"], [30, "p30"], [99.9, "p30"], [99.99, "p100"], [100, "p100"], [-4.995, "l5"]];
    for (const [r, code] of cases) expect(rbOf(r), String(r)).toBe(code);
    expect(rbOf(NaN)).toBeUndefined();
    for (const c of RB_CODES) expect(rbLabel(c)).not.toBe("");
  });
  it("원가 0·현재가 0·1주 미만이면 생략, 끄면 필드 0", () => {
    expect(hold(true, [st("005930", 10, 100, 120)])[0].rb).toBe("p5");
    for (const s of [st("005930", 10, 0, 120), st("005930", 10, 100, 0), st("005930", 0.5, 100, 120)]) expect(hold(true, [s])[0]?.rb).toBeUndefined();
    expect(JSON.stringify(hold(false, [st("005930", 10, 100, 120)]))).not.toContain("rb");
  });
  it("증권사별로 나뉜 종목은 합산한 값(상세·주식 행과 같은 계산)의 구간이고 숫자는 남지 않는다", () => {
    const stocks = [st("005930", 10, 100, 150, "a"), st("005930", 30, 150, 150, "b")];
    const items = hold(true, stocks);
    expect(items[0].rb).toBe(rbOf(buildStockGroupHead(stocks, rates, "KRW").profitRate));
    expect(Object.keys(items[0]).sort()).toEqual(["rb", "ticker"]);
  });
  it("서버는 6코드 밖을 거절하고, 구 글(필드 없음)은 그대로 읽는다", () => {
    const a = (rb: unknown) => ({ kind: "holdings", items: [{ ticker: "005930", rb }] });
    for (const c of RB_CODES) expect(() => parseAttach(a(c))).not.toThrow();
    for (const bad of [12, "P5", "p10", "", ["p5"]]) expect(() => parseAttach(a(bad)), String(bad)).toThrow();
    expect(() => parseAttach({ kind: "sector", buckets: [{ key: "AI 및 반도체", pct5: 50 }, { key: "ETF/펀드", pct5: 50 }], otherPct5: 0, rb: "p5" })).toThrow();
    const old = projectAttach({ kind: "holdings", items: [{ ticker: "005930", qb: "10" }] });
    expect(old).toEqual({ kind: "holdings", items: [expect.not.objectContaining({ rb: expect.anything() })] });
    expect(isRb("p5")).toBe(true);
  });
  it("AI: 가상 구성·모델 입력에 없고, 수익률을 말한 답은 폐기한다", () => {
    const ai = toAttach({ persona: "gaon", weights: [{ key: "005930", pct5: 100 }], months: 12, topic: "single", top: "005930" } as Composition);
    expect(JSON.stringify(ai)).not.toContain("\"rb\"");
    const body = "제 구성이에요";
    const input = JSON.stringify([buildFirstInput("industry", [], body, "holdings"), postContext(body, { kind: "holdings", items: [{ ticker: "005930", rb: "p30" }] })]);
    expect(input).not.toMatch(/p30|"rb"|수익/);
    for (const text of ["수익 5~30% 구간이시군요. 어떤 계기였나요?", "손실 나셨군요. 어떤 계기였나요?", "수익률이 좋네요. 어떤 계기였나요?"]) expect(checkReply({ text }, "first", "daon", [body]).ok, text).toBe(false);
  });
});
