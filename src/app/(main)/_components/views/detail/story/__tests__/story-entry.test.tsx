// 5.280 ui v8 §4 — 홈 상단 진입: 첫 렌더(hydration 전)에는 DOM 0, 뒤로 라벨 `홈`, 키 등록·소스 규약
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { STORAGE_KEYS } from "@/lib/local-storage";
import { getBackLabel } from "../../../../layout/navigation/navigation-context";
import { markStoryFromHome, storyEnteredFromHome } from "../use-story-entry";
import { HomeStoryLine, StoryEntryButton } from "../story-entry";

vi.mock("../../../../layout/navigation/navigation-context", async (orig) => ({ ...(await orig<typeof import("../../../../layout/navigation/navigation-context")>()), useAssetNavigation: () => ({ navigate: vi.fn() }) }));

// eslint-disable-next-line security/detect-non-literal-fs-filename -- 테스트가 고정 경로의 소스를 읽는다
const src = (f: string) => readFileSync(path.resolve(__dirname, "..", f), "utf8");

describe("홈 이야기 진입", () => {
  it("마운트 전(서버 렌더·hydration 첫 렌더)에는 아이콘·소개 줄 DOM 0", () => {
    expect(renderToStaticMarkup(<StoryEntryButton />)).toBe("");
    expect(renderToStaticMarkup(<HomeStoryLine showable />)).toBe("");
  });
  it("표식 키 2개는 STORAGE_KEYS에 등록(값 `1`만 저장), 자산 키가 아니다", () => {
    expect(STORAGE_KEYS.storyPromoSeen).toBe("story_promo_seen");
    expect(STORAGE_KEYS.storyVisited).toBe("story_visited");
    const s = src("use-story-entry.ts");
    expect(s).toContain('setItem(k, "1")');
  });
  it("뒤로 라벨: 홈에서 들어왔으면 `홈`, 주식 타일 진입이면 `주식`", () => {
    const v = { type: "detail", tab: "stocks-story" } as const;
    markStoryFromHome(true); expect(storyEnteredFromHome()).toBe(true); expect(getBackLabel(v)).toBe("홈");
    markStoryFromHome(false); expect(getBackLabel(v)).toBe("주식");
  });
  it("소개 줄: 자산 카드 위·스크린샷 제외·X 40px·금액 문구 0, 아이콘은 인증카드 왼쪽(TopBar)", () => {
    const s = src("story-entry.tsx");
    expect(s).toContain("내 투자 고민, 함께 나눠요"); expect(s).toContain("data-screenshot-hide"); expect(s).toContain("size-10");
    expect(s).not.toMatch(/\d+원|\d,\d{3}|\d+%/);
    const t = readFileSync(path.resolve(__dirname, "../../../../header-menu/top-bar.tsx"), "utf8");
    expect(t.indexOf("<StoryEntryButton />")).toBeLessThan(t.indexOf("<ShareScreenshotButton />"));
    const d = readFileSync(path.resolve(__dirname, "../../../home/dashboard.tsx"), "utf8");
    expect(d.indexOf("<HomeStoryLine")).toBeLessThan(d.indexOf("자산 분포 카드 (통합)"));
  });
});
