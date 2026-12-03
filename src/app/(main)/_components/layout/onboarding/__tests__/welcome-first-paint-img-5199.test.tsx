// 5.199 #412 — 루트 첫 조각의 홈 미리보기 그림: 자산 보유자·체험 진입은 요청 0, 첫 방문자는 파싱 중 바로 요청(LCP 유지).
// node 환경(jsdom 없음) — 인라인 스크립트는 가짜 document·location으로 실행해 TS 판정 함수와 같은 표로 대조한다.
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/hooks/use-asset-import", () => ({
  useAssetImport: () => ({ fileInputRef: { current: null }, isImporting: false, openFilePicker: () => {}, handleFileChange: () => {} }),
}));
vi.mock("@/lib/cloud-sync/cloud-sync-provider", () => ({
  useCloudSync: () => ({ setShowConnectDialog: () => {}, syncLink: null }),
}));
vi.mock("@/hooks/use-share-artifacts", () => ({
  useShareArtifacts: () => ({ generateShareArtifacts: async () => null, hasAssets: false }),
}));

import { WelcomeGuide } from "../welcome-guide";
import { RootFirstPaint } from "../welcome-intro";
import { FIRST_PAINT_IMG_SCRIPT, firstPaintPreviewAllowed } from "../welcome-home-preview";

const imgs = (html: string) => html.match(/<img[^>]*>/g) ?? [];

describe("첫 조각 마크업", () => {
  const shell = renderToStaticMarkup(<RootFirstPaint />);
  it("그림 2개(모바일·데스크톱) 모두 src 없이 data-src(테마 1장) — 숨긴 조각 안 <img src>도 브라우저가 받기 때문", () => {
    const list = imgs(shell);
    expect(list).toHaveLength(2);
    for (const tag of list) {
      expect(tag).not.toMatch(/\ssrc="/);
      expect(tag).toMatch(/data-src="\/welcome\/home-preview-(mobile|desktop)-dark\.webp"/); // Provider 밖 = 쿠키 기본값 dark
      expect(tag).toContain('loading="eager"');
      expect(tag).toContain('fetchPriority="high"');
    }
  });
  it("그림마다 </picture> 바로 뒤 인라인 스크립트 1개(파싱 중 실행 → 첫 방문자는 JS 번들을 기다리지 않음)", () => {
    expect(shell.split("</picture><script>").length - 1).toBe(2);
    expect(shell.match(/<script>/g)?.length).toBe(2);
    expect(shell).toContain(`<script>${FIRST_PAINT_IMG_SCRIPT}</script>`); // 이스케이프 없이 그대로(동작은 아래 실행 표)
  });
  it("웰컴 화면(보이는 그림)은 종전대로 src 바로 — 스크립트 0", () => {
    const guide = renderToStaticMarkup(<WelcomeGuide />);
    const list = imgs(guide);
    expect(list).toHaveLength(2);
    for (const tag of list) {
      expect(tag).toMatch(/\ssrc="\/welcome\/home-preview-(mobile|desktop)-dark\.webp"/);
      expect(tag).not.toContain("data-src");
    }
    expect(guide).not.toContain("<script");
  });
});

/** 인라인 스크립트를 가짜 DOM에서 실행 — 반환: img.src에 넣은 값(없으면 null) */
function runScript(env: { hasAssetsAttr: boolean; search: string }, opts: { noImg?: boolean } = {}): string | null {
  const img = { src: null as string | null, getAttribute: (k: string) => (k === "data-src" ? "/welcome/home-preview-mobile-dark.webp" : null) };
  const picture = { querySelector: (sel: string) => (sel === "img[data-src]" && !opts.noImg ? img : null) };
  const document = {
    documentElement: { hasAttribute: (k: string) => k === "data-has-assets" && env.hasAssetsAttr },
    currentScript: { previousElementSibling: picture },
  };
  const location = { search: env.search };
  new Function("document", "location", FIRST_PAINT_IMG_SCRIPT)(document, location);
  return img.src;
}

describe("요청 판정 표 — TS 함수 = 인라인 스크립트", () => {
  const table: [string, { hasAssetsAttr: boolean; search: string }, boolean][] = [
    ["첫 방문자 /", { hasAssetsAttr: false, search: "" }, true],
    ["첫 방문자 utm 유입", { hasAssetsAttr: false, search: "?utm_source=naver&utm_medium=cpc" }, true],
    ["자산 보유자 /", { hasAssetsAttr: true, search: "" }, false],
    ["체험 진입 /?trial=1", { hasAssetsAttr: false, search: "?trial=1" }, false],
    ["체험 진입 다른 쿼리 뒤", { hasAssetsAttr: false, search: "?utm_source=x&trial=1" }, false],
    ["보유자 + 체험", { hasAssetsAttr: true, search: "?trial=1" }, false],
    ["trial=10은 체험 아님(TrialGate는 '1'만)", { hasAssetsAttr: false, search: "?trial=10" }, true],
    ["trial=0", { hasAssetsAttr: false, search: "?trial=0" }, true],
    ["xtrial=1은 체험 아님", { hasAssetsAttr: false, search: "?xtrial=1" }, true],
  ];
  it.each(table)("%s", (_n, env, allowed) => {
    expect(firstPaintPreviewAllowed(env)).toBe(allowed);
    expect(runScript(env)).toBe(allowed ? "/welcome/home-preview-mobile-dark.webp" : null);
  });
  it("클라이언트 렌더(체험 게이트가 쿼리를 지운 뒤): 체험 중이면 쿼리가 없어도 받지 않는다", () => {
    expect(firstPaintPreviewAllowed({ hasAssetsAttr: false, search: "", trialActive: true })).toBe(false);
    expect(firstPaintPreviewAllowed({ hasAssetsAttr: false, search: "", trialActive: false })).toBe(true);
  });
  it("img를 못 찾아도 오류 없이 끝난다(try)", () => {
    expect(runScript({ hasAssetsAttr: false, search: "" }, { noImg: true })).toBeNull();
  });
});
