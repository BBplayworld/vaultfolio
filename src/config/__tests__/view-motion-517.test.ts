// 5.238 #517 — 화면 영역 모션: 앞으로 이동만 fade+6px 280ms, 뒤로·재진입·첫 로드 0, 홈 stagger는 앱 시작 후 1회
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveNavKind } from "../../app/(main)/_components/layout/navigation/navigation-context";

const SRC = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(SRC, rel), "utf8");
const C = "app/(main)/_components/";
const css = read("app/globals.css");
const block = css.slice(css.indexOf("5.238 #517 화면 영역"));

describe("resolveNavKind", () => {
  it("앞으로 이동 = push", () => {
    expect(resolveNavKind({ type: "home" }, { type: "detail", tab: "hub" }, false)).toBe("push");
  });
  it("뒤로(back 호출·popstate) = back", () => {
    expect(resolveNavKind({ type: "detail", tab: "hub" }, { type: "home" }, true)).toBe("back");
  });
  it("같은 화면 재진입 = none", () => {
    expect(resolveNavKind({ type: "detail", tab: "stocks" }, { type: "detail", tab: "stocks" }, false)).toBe("none");
  });
});

describe("navigation-context", () => {
  const s = read(C + "layout/navigation/navigation-context.tsx");
  it("navKind를 context로만 노출(저장소 0), 초기값은 none(첫 로드 모션 0)", () => {
    expect(s).toContain("navKind");
    expect(s).toContain('useState<NavKind>("none")');
    expect(s).not.toMatch(/(localStorage|sessionStorage)[^\n]*navKind/);
  });
});

describe("asset-page-tabs 전환", () => {
  const s = read(C + "layout/navigation/asset-page-tabs.tsx");
  it("push일 때만 view-enter, 좌우 slideDir 기존 클래스 유지", () => {
    expect(s).toContain('navKind === "push"');
    expect(s).toContain("ENTER_VIEW");
    expect(s).toContain("slide-in-from-right-4");
    expect(s).toContain("slide-in-from-left-4");
    expect(s).not.toContain("slide-in-from-bottom-1");
  });
  it("허브·홈 래퍼의 옛 진입(slide-in-from-bottom-3 duration-500) 제거", () => {
    for (const f of ["views/detail/detail-hub.tsx", "views/activity/asset-change-view.tsx", "views/activity/market-compare-view.tsx", "views/activity/performance-hub.tsx", "views/home/dashboard.tsx"]) {
      expect(read(C + f), f).not.toContain("slide-in-from-bottom-3");
    }
  });
});

describe("CSS", () => {
  it("view-enter = fade + 6px 280ms, 모션은 no-preference 안", () => {
    expect(block).toContain("prefers-reduced-motion: no-preference");
    expect(block).toMatch(/\.view-enter\s*\{\s*animation:\s*tap-enter 280ms cubic-bezier\(0\.2, 0\.8, 0\.2, 1\) backwards/);
  });
  it("stagger 40ms 간격, transition all·will-change 0", () => {
    expect(block).toContain("animation-delay: calc(var(--i) * 40ms)");
    expect(block).not.toContain("will-change");
    expect(block).not.toMatch(/transition:\s*all/);
  });
});

describe("공용 상수·홈 stagger", () => {
  it("BODY_ENTER = ENTER_VIEW 단일 값(6px·280ms)", () => {
    const h = read(C + "views/activity/change-hero.tsx");
    expect(h).toContain("export const BODY_ENTER = ENTER_VIEW");
    expect(read("config/theme.ts")).toContain('export const ENTER_VIEW = "view-enter"');
  });
  it("홈: 히어로(첫 카드) 즉시, 2~6번째만 stagger, 세션 1회(homeEntered)", () => {
    const d = read(C + "views/home/dashboard.tsx");
    expect(d).toContain("homeEntered");
    expect(d).toContain("stagger-in");
    expect(d).toContain("Math.min(");
  });
});
