// 5.280 대표 지시 — AI 가상 보유 카드는 주식 목록 행 톤(이름·가상 수량·분야·비중), 가격·평가·수익률 열 0, 참고 문구는 1줄 + 자세히
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StockIcon } from "../../tabs/stock-tab";
import { AiFootnote, HoldingChips, VirtualHolding } from "../story-card";

describe("AI 가상 보유 행", () => {
  const html = renderToStaticMarkup(
    <VirtualHolding persona="haram" months={18} attach={{ kind: "holdings", items: [{ ticker: "AAPL", name: "애플", pct5: 30, qb: "10", sector: "AI 및 소프트웨어" }, { ticker: "005930", name: "삼성전자", pct5: 25, qb: "50", sector: "AI 및 반도체" }] }} />,
  );
  it("이름·가상 수량·분야·비중 행, 보유 기간 칩", () => {
    expect(html).toContain("애플"); expect(html).toContain("가상 10~49주"); expect(html).toContain("AI 및 소프트웨어"); expect(html).toContain("30%");
    expect(html.match(/data-testid="story-virtual-row"/g)).toHaveLength(2);
    expect(html).toContain("1년 6개월 보유");
  });
  it("가격·평가금액·수익률·평단 열 0", () => {
    expect(html).not.toMatch(/평가|손익|수익률|평단|현재가|원<|\$/);
  });
  it("도담 분야 행은 종목 수량 0", () => {
    const d = renderToStaticMarkup(<VirtualHolding persona="doam" attach={{ kind: "sector", buckets: [{ key: "AI 및 반도체", pct5: 35 }, { key: "ETF/펀드", pct5: 65 }], otherPct5: 0 }} />);
    expect(d).toContain("AI 및 반도체"); expect(d).toContain("35%"); expect(d).not.toMatch(/가상 \d/);
  });
});
describe("AI 참고 문구 1줄", () => {
  it("한 줄 요약 + 자세히, 승인 문장은 펼침 안에 유지", () => {
    const h = renderToStaticMarkup(<AiFootnote persona="doam" kind="voice" />);
    expect(h).toContain("AI 가상 구성 · 실제 보유·추천 아님"); expect(h).toContain("자세히"); expect(h).toContain("<details");
    expect(h).toContain("story-virtual-note"); expect(h).toContain("글마다 다시 짠 가상 구성이에요");
    expect(h).toContain("min-w-0"); // 본문과의 margin(mt-2)은 PostCard 하단 줄 래퍼가 가진다
  });
  it("댓글용은 더 짧다", () => { expect(renderToStaticMarkup(<AiFootnote persona="daon" kind="comment" />)).toContain("AI 정리 · 추천 아님"); });
});
describe("ETF도 상세 > 주식과 같은 종목 아이콘", () => {
  const items = [{ ticker: "069500", name: "KODEX 200", pct5: 30, sector: "ETF/펀드" }, { ticker: "SCHD", name: "SCHD", pct5: 20, sector: "ETF/펀드" }];
  const icons = items.map((it) => renderToStaticMarkup(<StockIcon ticker={it.ticker} name={it.name} isForeign={it.ticker === "SCHD"} color="#000" />).match(/<img [^>]*src="[^"]+"|<span[^>]*>[^<]*<\/span>/)![0].match(/src="[^"]+"|>[^<]*</)![0]);
  it("카드 칩과 보유 행 모두 — 글자 'ETF' 대체 표시 0", () => {
    for (const html of [renderToStaticMarkup(<HoldingChips attach={{ kind: "holdings", items }} />), renderToStaticMarkup(<VirtualHolding persona="daon" attach={{ kind: "holdings", items }} />)]) {
      for (const icon of icons) expect(html).toContain(icon);
      expect(html).not.toContain(">ETF<");
    }
  });
});
