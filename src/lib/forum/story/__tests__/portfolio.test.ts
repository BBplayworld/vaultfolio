// 5.280 — 가상 보유 구성 상수 검사: 5종목·각 20%(합 100)·master 존재·레버리지 0·중복 0·ETF 성격명(운용사명 0)·parseAttach 통과
import { describe, expect, it } from "vitest";
import { KR_CODE_TO_NAME } from "@/lib/finance/kr-master";
import { US_TICKER_TO_NAME } from "@/lib/finance/us-master";
import { isSupportedTicker, parseAttach, tickerName } from "../attach";
import { ETF_NAME, LEVERAGE_RE, PORTFOLIO_PER_ITEM_PCT, PORTFOLIO_SIZE, STOCK_META, VIRTUAL_PORTFOLIOS } from "../portfolio";
import { displayName, drawComposition } from "../compose-ai";

describe("VIRTUAL_PORTFOLIOS", () => {
  for (const [persona, p] of Object.entries(VIRTUAL_PORTFOLIOS).filter(([, v]) => !v.sectors)) {
    it(`${persona}: 5종목·각 20%·중복 0·master 존재·레버리지 0`, () => {
      expect(p.items).toHaveLength(PORTFOLIO_SIZE);
      expect(PORTFOLIO_SIZE * PORTFOLIO_PER_ITEM_PCT).toBe(100);
      expect(new Set(p.items.map((i) => i.ticker)).size).toBe(PORTFOLIO_SIZE);
      for (const i of p.items) {
        expect(isSupportedTicker(i.ticker), i.ticker).toBe(true);
        const name = KR_CODE_TO_NAME[i.ticker] ?? US_TICKER_TO_NAME[i.ticker] ?? "";
        expect(name, i.ticker).not.toBe("");
        expect(LEVERAGE_RE.test(name), name).toBe(false);
      }
    });
    it(`${persona}: attach로 저장 가능한 형태(parseAttach 통과)`, () => {
      const a = parseAttach({ kind: "holdings", items: p.items.map((i) => ({ ticker: i.ticker, pct5: PORTFOLIO_PER_ITEM_PCT })), otherPct5: 0 });
      expect(a.kind).toBe("holdings");
    });
  }
  it("ETF는 실제 종목명(국내)·티커(해외)로 표시 — '추종 ETF'·'커버드콜 ETF' 같은 상품 종류 이름 0", () => {
    const names = Object.keys(STOCK_META).map((t) => displayName(t, "gaon"));
    for (const n of names) expect(n).not.toMatch(/추종|(?:커버드콜|배당성장|고배당|반도체)\s?ETF|코스피200 ETF/);
    for (const [t, m] of Object.entries(STOCK_META).filter(([, m]) => m.etf)) {
      expect(isSupportedTicker(t), t).toBe(true);
      expect(displayName(t, "gaon"), t).toBe(m.region === "us" && !/^\d/.test(t) ? t : tickerName(t));
      expect(ETF_NAME.test(displayName(t, "gaon")), t).toBe(true);
    }
  });
  it("가상 구성·뽑은 구성의 비중 합은 100이고 5% 단위", () => {
    for (const p of Object.values(VIRTUAL_PORTFOLIOS)) if (p.items.length) expect(p.items.length * PORTFOLIO_PER_ITEM_PCT).toBe(100);
    let a = 7; const rand = () => (a = (a * 48271) % 2147483647) / 2147483647;
    for (let k = 0; k < 50; k++) for (const persona of ["daon", "haram", "gaon", "doam"] as const) {
      const w = drawComposition(persona, [], new Set(), rand).weights;
      expect(w.reduce((s, x) => s + x.pct5, 0)).toBe(100);
      expect(w.every((x) => x.pct5 % 5 === 0)).toBe(true);
    }
  });
  it("차등 비중·수익률·평가금액 필드가 없다(구조)", () => {
    for (const p of Object.values(VIRTUAL_PORTFOLIOS)) for (const i of p.items) expect(Object.keys(i).every((k) => k === "ticker" || k === "label")).toBe(true);
  });
});
