// 5.280 대표 지시 — 해외주식은 이름 대신 티커로 보인다(저장값 그대로, 전체 이름은 title)
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HoldingChips, VirtualHolding, holdingLabel } from "../story-card";

describe("종목 표시 이름", () => {
  it("해외는 티커, 국내(숫자로 시작하는 코드)는 이름", () => {
    expect(holdingLabel("NVDA", "NVIDIA Corporation")).toBe("NVDA");
    expect(holdingLabel("BRK.B", "Berkshire Hathaway")).toBe("BRK.B");
    expect(holdingLabel("005930", "삼성전자")).toBe("삼성전자");
    expect(holdingLabel("0043B0", "TIGER 머니마켓")).toBe("TIGER 머니마켓");
  });
  it("사람 글 칩과 AI 가상 보유 행에 같이 적용된다", () => {
    const attach = { kind: "holdings" as const, items: [{ ticker: "AAPL", name: "Apple Inc.", pct5: 30 }, { ticker: "005930", name: "삼성전자", pct5: 25 }] };
    for (const html of [renderToStaticMarkup(<HoldingChips attach={attach} />), renderToStaticMarkup(<VirtualHolding persona="haram" attach={attach} />)]) {
      expect(html).toMatch(/title="Apple Inc\."[^>]*>AAPL</);
      expect(html).toMatch(/>삼성전자</);
      expect(html).not.toMatch(/>Apple Inc\.</);
    }
  });
});
