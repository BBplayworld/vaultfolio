// 5.199 #412(CEO 대안) — 첫 조각 그림: 서버 HTML은 main과 같이 src 바로(첫 방문자 LCP 유지),
// 체험 중 클라이언트에서 다시 그리는 첫 조각만 src 없음(체험 진입 요청 0). 보유자 숨긴 조각은 종전처럼 받는다(알려진 한계).
import { afterEach, describe, expect, it, vi } from "vitest";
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
import { __resetTrialModeForTest, markTrialActive } from "@/lib/trial/trial-mode";

const imgs = (html: string) => html.match(/<img[^>]*>/g) ?? [];

afterEach(() => __resetTrialModeForTest());

describe("첫 조각 그림 요청", () => {
  it("체험 아님: 그림 2개 모두 src 바로·eager·fetchPriority high(main과 같은 마크업 — 프리로드 스캐너가 바로 받음), 스크립트 0", () => {
    const shell = renderToStaticMarkup(<RootFirstPaint />);
    const list = imgs(shell);
    expect(list).toHaveLength(2);
    for (const tag of list) {
      expect(tag).toMatch(/\ssrc="\/welcome\/home-preview-(mobile|desktop)-dark\.webp"/);
      expect(tag).toContain('loading="eager"');
      expect(tag).toContain('fetchPriority="high"');
      expect(tag).not.toContain("data-src");
    }
    expect(shell).not.toContain("<script");
  });
  it("체험 중(게이트가 쿼리를 지운 뒤 클라이언트 렌더): 첫 조각 그림 src 없음 → 요청 0, 자리(상자 크기)는 그대로", () => {
    markTrialActive();
    const list = imgs(renderToStaticMarkup(<RootFirstPaint />));
    expect(list).toHaveLength(2);
    for (const tag of list) {
      expect(tag).not.toMatch(/\ssrc=/);
      expect(tag).toMatch(/width="\d+" height="\d+"/);
    }
  });
  it("웰컴 화면(보이는 그림)은 체험 판정과 무관하게 src 바로", () => {
    markTrialActive();
    for (const tag of imgs(renderToStaticMarkup(<WelcomeGuide />))) expect(tag).toMatch(/\ssrc="\/welcome\/home-preview-(mobile|desktop)-dark\.webp"/);
  });
});
