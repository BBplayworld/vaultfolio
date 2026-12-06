// 5.196 #406 — 1280 이상 PC 브라우저 하위 화면 머리 1차 내비(홈·상세·성과).
// 1280 미만 스냅숏은 main(83e200e5) 코드로 먼저 만들어 고정했다 → 이 파일이 통과하면 1280 미만 top-bar 마크업 diff 0.
// 시각 의존 없음(날짜·시각을 쓰지 않는다, C176).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import type { AssetView } from "../../layout/navigation/navigation-context";

const h = vi.hoisted(() => ({
  view: { type: "home" } as AssetView,
  wide: false,
  trial: false,
  queries: [] as string[],
  navigate: vi.fn(),
}));
vi.mock("@/contexts/asset-data-context", () => ({
  useAssetData: () => ({
    assetData: { realEstate: [], stocks: [{ id: "s1" }], crypto: [], cash: [], loans: [], physicalAssets: [] },
    isSharePending: false,
  }),
}));
vi.mock("../../layout/navigation/navigation-context", async (orig) => ({
  ...(await orig<typeof import("../../layout/navigation/navigation-context")>()),
  useAssetNavigation: () => ({ view: h.view, navigate: h.navigate, back: () => {} }),
}));
vi.mock("@/lib/trial/trial-mode", () => ({ isTrialMode: () => h.trial }));
vi.mock("../../views/invest/use-width", async (orig) => ({
  ...(await orig<typeof import("../../views/invest/use-width")>()),
  useMediaQuery: (q: string) => { h.queries.push(q); return h.wide; },
}));
// 인증카드 대화상자(닫힘)·설치 버튼(설정 Provider 필요)은 이번 변경과 무관 — 렌더 비용만 줄인다
vi.mock("../share/share-menu", () => ({ ShareScreenshotDialog: () => null }));
vi.mock("../../pwa/pwa-install-button", () => ({ PwaInstallButton: () => <i data-mock="install" /> }));
vi.mock("../../pwa/install-nudge", () => ({ InstallNudge: () => <i data-mock="nudge" /> }));

import { TopBar } from "../top-bar";
import { PRIMARY_AREA_OPTIONS, backGoesToPrimaryHub, primaryAreaView } from "../primary-area-nav";
import { getActiveId } from "../../pwa/bottom-nav";

const VIEWS: [string, AssetView][] = [
  ["home", { type: "home" }],
  ["detail-hub", { type: "detail", tab: "hub" }],
  ["detail-stocks", { type: "detail", tab: "stocks" }],
  ["detail-stocks-trades", { type: "detail", tab: "stocks-trades" }],
  ["detail-cash", { type: "detail", tab: "cash" }],
  ["activity-hub", { type: "activity", tab: "hub" }],
  ["activity-change", { type: "activity", tab: "change" }],
  ["activity-report", { type: "activity", tab: "report" }],
  ["tax", { type: "tax" }],
  ["more", { type: "more" }],
  ["settings", { type: "settings" }],
];
const render = (v: AssetView) => { h.view = v; return renderToStaticMarkup(<TopBar />); };

beforeEach(() => { h.wide = false; h.trial = false; h.queries = []; });

describe("1280 미만 — main과 같은 마크업(diff 0)", () => {
  for (const trial of [false, true]) {
    for (const [name, v] of VIEWS) {
      it(`${trial ? "체험" : "일반"} ${name}`, () => {
        h.trial = trial;
        const html = render(v);
        expect(html).not.toContain("top-bar-primary-nav");
        expect(html).toMatchSnapshot();
      });
    }
  }
});

// 1280+에서 뒤로를 숨기는 화면(목적지 = 홈·상세·성과 허브) — 나머지(세금·설정·종목·거래 등)는 뒤로 유지
const BACK_HIDDEN = new Set(["detail-hub", "detail-stocks", "detail-cash", "activity-hub", "activity-change", "activity-report", "more"]);

describe("1280 이상 — 하위 화면 머리 1차 내비", () => {
  const SUB = VIEWS.filter(([n]) => n !== "home");
  const expected: Record<string, string | null> = {
    "detail-hub": "detail", "detail-stocks": "detail", "detail-stocks-trades": "detail", "detail-cash": "detail",
    "activity-hub": "activity", "activity-change": "activity", "activity-report": "activity",
    tax: "detail", more: null, settings: null,
  };
  it("쿼리는 min-width 1280px 하나", () => {
    h.wide = true;
    render({ type: "detail", tab: "stocks" });
    expect(new Set(h.queries)).toEqual(new Set(["(min-width: 1280px)"]));
  });
  for (const [name, v] of SUB) {
    it(`${name}: 홈·상세·성과, 현재 영역만 aria-current=page·aria-checked, 뒤로 버튼 유지`, () => {
      h.wide = true;
      const html = render(v);
      const nav = html.match(/<div[^>]*data-testid="top-bar-primary-nav"[^>]*>/)?.[0] ?? "";
      expect(nav).toContain("pwa-hide-actions"); // 설치 앱(standalone)에서는 CSS로 숨김
      const radios = [...html.matchAll(/<button[^>]*role="radio"[^>]*>(?:<span[^>]*>)?([^<]+)(?:<\/span>)?<\/button>/g)];
      expect(radios.map((m) => m[1])).toEqual(["홈", "상세", "성과"]);
      const cur = radios.filter((m) => m[0].includes('aria-current="page"')).map((m) => m[1]);
      const want = expected[name];
      expect(cur).toEqual(want ? [{ detail: "상세", activity: "성과" }[want]] : []);
      const checked = radios.filter((m) => m[0].includes('aria-checked="true"')).map((m) => m[1]);
      expect(checked).toEqual(cur);
      expect(html).toContain('aria-label="뒤로가기"');
      // 내비가 뒤로 버튼보다 앞(Tab 순서: 홈·상세·성과 → 뒤로)
      expect(html.indexOf("top-bar-primary-nav")).toBeLessThan(html.indexOf('aria-label="뒤로가기"'));
      // 뒤로 숨김(C124) — 목적지가 1차 허브면 브라우저 숨김(pwa-only-action), 구분선도 없음
      const backTag = html.match(/<button[^>]*aria-label="뒤로가기"[^>]*>/)?.[0] ?? "";
      const hidden = BACK_HIDDEN.has(name);
      expect(backTag.includes("pwa-only-action")).toBe(hidden);
      expect(html.includes('data-slot="separator"')).toBe(!hidden);
    });
  }
  it("홈은 1280 이상에서도 기존 머리 그대로(상세·성과 선택기, 1차 내비 추가 없음)", () => {
    h.wide = false;
    const narrow = render({ type: "home" });
    h.wide = true;
    expect(render({ type: "home" })).toBe(narrow);
  });
  it("체험도 같은 3칸", () => {
    h.wide = true; h.trial = true;
    const html = render({ type: "detail", tab: "stocks" });
    expect([...html.matchAll(/role="radio"[^>]*>(?:<span[^>]*>)?([^<]+)</g)].map((m) => m[1])).toEqual(["홈", "상세", "성과"]);
  });
});

describe("뒤로 목적지 = 1차 허브 판정(back() 분기와 같은 기준)", () => {
  const d = (tab: string) => ({ type: "detail", tab }) as AssetView;
  const a = (tab: string) => ({ type: "activity", tab }) as AssetView;
  const CASES: [AssetView, boolean, boolean][] = [
    // 허브 → 홈
    [d("hub"), false, true], [a("hub"), false, true], [{ type: "more" } as AssetView, false, true],
    // 1단 → 허브
    ...["stocks", "real-estate", "physical", "crypto", "cash", "loans"].map((t): [AssetView, boolean, boolean] => [d(t), false, true]),
    [a("change"), false, true], [a("dividend"), false, true], [a("report"), false, true],
    // 상세에서 연 성적표는 들어온 화면으로 pop → 유지
    [a("report"), true, false],
    // 더 깊은 화면·중립 복귀 → 유지
    ...["stocks-item", "stocks-trades", "stocks-xray", "cash-transactions", "loan-transactions", "crypto-transactions"].map((t): [AssetView, boolean, boolean] => [d(t), false, false]),
    [a("change-market"), false, false], [{ type: "tax" } as AssetView, false, false], [{ type: "settings" } as AssetView, false, false],
    [{ type: "home" } as AssetView, false, false],
  ];
  it.each(CASES)("%o (성적표 상세 진입 %s) → %s", (v, fromDetail, want) => {
    expect(backGoesToPrimaryHub(v, fromDetail)).toBe(want);
  });
  it("1280 미만은 숨김 0(스냅숏과 별도로 클래스 단언)", () => {
    for (const [, v] of VIEWS) expect(render(v)).not.toContain("pwa-only-action");
  });
  it("깊은 화면(거래)은 1280+에서도 뒤로·구분선 유지", () => {
    h.wide = true;
    const html = render({ type: "detail", tab: "stocks-trades" });
    expect(html.match(/<button[^>]*aria-label="뒤로가기"[^>]*>/)?.[0]).not.toContain("pwa-only-action");
    expect(html).toContain('data-slot="separator"');
  });
});

describe("이동 — 각 영역 허브(기존 navigate·해시 그대로, 새 GA 없음)", () => {
  it("홈·상세·성과 → home·detail/hub·activity/hub", () => {
    expect(PRIMARY_AREA_OPTIONS.map((o) => o.value)).toEqual(["home", "detail", "activity"]);
    expect(primaryAreaView("home")).toEqual({ type: "home" });
    expect(primaryAreaView("detail")).toEqual({ type: "detail", tab: "hub" });
    expect(primaryAreaView("activity")).toEqual({ type: "activity", tab: "hub" });
  });
  it("현재 영역 판정은 설치 앱 nav와 같은 함수(세금=상세, 더보기·설정=없음)", () => {
    expect(getActiveId("tax")).toBe("detail");
    expect(getActiveId("more")).toBeNull();
    expect(getActiveId("settings")).toBeNull();
  });
  it("새 GA 이벤트·저장 접근 없음", () => {
    const src = readFileSync(join(__dirname, "../primary-area-nav.tsx"), "utf8");
    expect(src).not.toMatch(/track\(|localStorage|sessionStorage|fetch\(/);
  });
});
