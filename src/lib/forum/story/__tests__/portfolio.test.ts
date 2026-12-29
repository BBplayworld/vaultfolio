// 5.280 — 가상 보유 구성 상수 검사: 5종목·각 20%(합 100)·master 존재·레버리지 0·중복 0·ETF 성격명(운용사명 0)·parseAttach 통과
import { describe, expect, it } from "vitest";
import { KR_CODE_TO_NAME } from "@/lib/finance/kr-master";
import { US_TICKER_TO_NAME } from "@/lib/finance/us-master";
import { isSupportedTicker, parseAttach, tickerName } from "../attach";
import { ETF_ALIAS, LEVERAGE_RE, PORTFOLIO_PER_ITEM_PCT, PORTFOLIO_SIZE, VIRTUAL_PORTFOLIOS } from "../portfolio";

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
  it("ETF는 성격명으로만 표시: 운용사명(TIGER·KODEX·ACE 등) 0, 성격명은 종목 이름이 ETF인 것에만", () => {
    for (const label of Object.values(ETF_ALIAS)) expect(label).not.toMatch(/TIGER|KODEX|ACE|KBSTAR|ARIRANG|SOL|HANARO/i);
    for (const t of Object.keys(ETF_ALIAS)) expect(tickerName(t)).toMatch(/TIGER|KODEX|ACE|KBSTAR|ARIRANG|SOL|HANARO|나스닥|S&P|200/i);
  });
  it("차등 비중·수익률·평가금액 필드가 없다(구조)", () => {
    for (const p of Object.values(VIRTUAL_PORTFOLIOS)) for (const i of p.items) expect(Object.keys(i).every((k) => k === "ticker" || k === "label")).toBe(true);
  });
});
