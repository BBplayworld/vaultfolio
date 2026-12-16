// #587(5.263) 시장과 비교 끄기 — 진입점 0·해시 리다이렉트·홈 줄 비버튼·알림 경로 불변
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MARKET_COMPARE_ENABLED } from "@/config/market-compare";
import { APP_FEATURES } from "@/config/app-features";
import { WHATS_NEW } from "@/config/whats-new";
import { HUB_NEW_SPOT_ORDER } from "@/config/new-spots";
import { parseHash } from "@/app/(main)/_components/layout/navigation/navigation-context";
import { MarketLine, type MarketEntryValue } from "@/app/(main)/_components/views/activity/market-entry-line";
import { PUSH_CATALOG } from "@/lib/push/catalog";

const read = (p: string) => readFileSync(path.resolve(__dirname, "../..", p), "utf8");

const okMarket: MarketEntryValue = {
  hasTickerStock: true, markets: ["kr", "us"], ready: true, linkOnly: false, ytdLinkReady: false, open: true,
  values: [
    { m: "kr", rate: 0.8, endDate: "2026-12-15", holiday: false },
    { m: "us", rate: -0.3, endDate: "2026-12-12", holiday: false },
  ],
} as unknown as MarketEntryValue;

describe("플래그 off — 진입점 0", () => {
  it("플래그는 코드 상수 false", () => {
    expect(MARKET_COMPARE_ENABLED).toBe(false);
    expect(read("config/market-compare.ts")).not.toMatch(/process\.env|localStorage/);
  });
  it("기능 목록·새 소식·새 자리 후보에 시장과 비교가 없다, 새 소식 1줄은 맨 위·도착 화면 없음", () => {
    expect(APP_FEATURES.some((f) => f.id === "market-compare")).toBe(false);
    expect(WHATS_NEW.some((e) => e.featureId === "market-compare")).toBe(false);
    expect(HUB_NEW_SPOT_ORDER).not.toContain("hub-market");
    const top = WHATS_NEW.find((e) => e.id === "20261216-01")!;
    expect(top.id).toBe("20261216-01");
    expect(top.title).toBe("시장과 비교 화면을 정리했어요");
    expect(top.featureId).toBeUndefined();
    expect((top.body ?? "").length).toBeLessThanOrEqual(48);
    expect(top.body).toContain("성과 › 자산 변화");
  });
  it("자산 변화 MarketTile·탭 렌더는 플래그 뒤에만 있다", () => {
    expect(read("app/(main)/_components/views/activity/asset-change-view.tsx")).toContain("{MARKET_COMPARE_ENABLED && <MarketTile");
    const tabs = read("app/(main)/_components/layout/navigation/asset-page-tabs.tsx");
    expect(tabs).toContain('tab === "change-market" && MARKET_COMPARE_ENABLED && <MarketCompareView');
    expect(tabs).toContain('(tab === "change" || (tab === "change-market" && !MARKET_COMPARE_ENABLED))');
  });
});

describe("해시 리다이렉트", () => {
  it("#activity/change-market(+ 뒤 값)은 자산 변화로, 다른 성과 탭은 그대로", () => {
    expect(parseHash("#activity/change-market")).toEqual({ type: "activity", tab: "change" });
    expect(parseHash("activity/change-market")).toEqual({ type: "activity", tab: "change" });
    expect(parseHash("#activity/dividend")).toEqual({ type: "activity", tab: "dividend" });
    expect(parseHash("#activity")).toEqual({ type: "activity", tab: "hub" });
  });
});

describe("홈 '오늘 시장' 줄 — 표시 유지, 탭 동작 없음", () => {
  it("onOpen 없으면 버튼이 아니고 화살표·aria-label 버튼 역할·눌림 효과 0, 값·문구는 그대로", () => {
    for (const variant of ["slot", "panel", "card"] as const) {
      const html = renderToStaticMarkup(<MarketLine market={okMarket} variant={variant} />);
      expect(html).toContain('data-testid="home-market-today"');
      expect(html).not.toContain("<button");
      expect(html).not.toContain("tap-row");
      expect(html).not.toContain("active:");
      expect(html).not.toContain("hover:");
      expect(html).not.toContain("lucide-chevron-right");
      expect(html).not.toContain("aria-label");
      expect(html).toContain("코스피");
      expect(html).toContain("S&amp;P");
    }
  });
  it("값이 없을 때 도착지 없는 입구 문구('지수와 나란히 보기')를 두지 않는다, 로딩 스켈레톤은 유지", () => {
    const empty = { ...okMarket, values: [] } as MarketEntryValue;
    expect(renderToStaticMarkup(<MarketLine market={empty} />)).toBe("");
    const loading = { ...okMarket, ready: false, values: [] } as MarketEntryValue;
    expect(renderToStaticMarkup(<MarketLine market={loading} />)).toContain('data-state="loading"');
  });
  it("onOpen이 주어지면 기존 버튼 동작 그대로(플래그 on 복귀 경로)", () => {
    const html = renderToStaticMarkup(<MarketLine market={okMarket} onOpen={() => {}} variant="card" />);
    expect(html).toContain("<button");
    expect(html).toContain("시장과 비교 하루 보기");
  });
  it("대시보드는 플래그 off에서 onMarketOpen을 넘기지 않는다(GA home_market 누름 0)", () => {
    const d = read("app/(main)/_components/views/home/dashboard.tsx");
    expect(d).toContain("onMarketOpen={MARKET_COMPARE_ENABLED ?");
    expect(d).toContain("<MarketLine market={market} onOpen={onMarketOpen} variant=\"panel\" />");
  });
});

describe("알림·공유 코드 불변", () => {
  it("시장 알림 카탈로그(morning·kr)와 시세 모듈은 그대로", () => {
    const ids = PUSH_CATALOG.map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(["morning", "kr"]));
    const quotes = read("lib/push/quotes.ts");
    expect(quotes).toContain("fetchKospiDailySeries");
    expect(quotes).toContain("fetchOverseasIndexDailySeries");
    expect(quotes).not.toContain("MARKET_COMPARE_ENABLED");
    expect(read("lib/push/cron-run.ts")).not.toContain("MARKET_COMPARE_ENABLED");
    expect(read("lib/push/catalog.ts")).not.toContain("MARKET_COMPARE_ENABLED");
  });
  it("공유 함수 formatCompareRate·rateTenths는 남아 있다", () => {
    const m = read("lib/finance/market-compare.ts");
    expect(m).toMatch(/export (const|function) formatCompareRate/);
    expect(m).toMatch(/export (const|function) rateTenths/);
  });
});
