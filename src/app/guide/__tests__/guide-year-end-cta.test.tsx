import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/components/logo", () => ({ Logo: () => null })); // next/font 의존 제거(node 환경)

import { GUIDES, GUIDE_SLUGS } from "../guide-copy";
import { GuideShell } from "../guide-shell";
import { TRIAL_ENTRY_URL } from "@/lib/trial/trial-mode";
import { parseHash } from "@/app/(main)/_components/layout/navigation/navigation-context";

// 5.237 #507: 결산 가이드 주 버튼 → 예시의 자산 변화 연 탭. 다른 가이드 10편·웰컴은 도착지 diff 0
describe("결산 가이드 주 버튼(5.237)", () => {
  it("year-end 주 버튼 = 예시로 올해 결산 보기 → /?trial=1#activity/netasset", () => {
    expect(GUIDES["year-end"].primary).toEqual({ label: "예시로 올해 결산 보기", kind: "trial", href: "/?trial=1#activity/netasset" });
  });
  it("JS 없이도 a href가 같은 주소(SSR)", () => {
    const h = renderToStaticMarkup(<GuideShell slug="year-end" />);
    expect(h).toMatch(/<a[^>]*href="\/\?trial=1#activity\/netasset"[^>]*>예시로 올해 결산 보기<\/a>/);
  });
  it("나머지 10편의 trial CTA href === TRIAL_ENTRY_URL (회귀 고정)", () => {
    for (const slug of GUIDE_SLUGS.filter((s) => s !== "year-end")) {
      for (const cta of [GUIDES[slug].primary, GUIDES[slug].secondary]) if (cta.kind === "trial") expect(cta.href, slug).toBe(TRIAL_ENTRY_URL);
    }
  });
  it("guide-actions는 이동 대상을 cta.href로 쓴다", () => {
    const src = readFileSync(join(__dirname, "../guide-actions.tsx"), "utf8");
    expect(src).toContain('trackThenNavigate("feature_use", { category: "demo" }, cta.href)');
  });
  it("레거시 해시 netasset → 자산 변화 연 탭 고정(새 입구의 정본, 지우지 말 것)", () => {
    expect(parseHash("#activity/netasset")).toEqual({ type: "activity", tab: "change", init: { scope: "all", period: "year" } });
    const nav = readFileSync(join(__dirname, "../../(main)/_components/layout/navigation/navigation-context.tsx"), "utf8");
    expect(nav).toContain("가이드 결산 버튼(/guide/year-end)의 도착 해시");
  });
});
