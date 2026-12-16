// #586 G1 iOS 설치 가이드 — 접힘 기본, 한 줄 문구는 INSTALL_COPY 재사용, 자산 0·이관 경로 같은 컴포넌트
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/contexts/asset-data-context", () => ({ useAssetData: () => ({ assetData: { physicalAssets: [] } }) }));

import { InstallGuideContent } from "../pwa-install-guide-content";
import { INSTALL_COPY } from "../install-steps";

const IOS = { platform: "ios", browser: "safari", isInApp: false, iosSafariModern: true } as const;
const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const src = readFileSync(path.resolve(__dirname, "../pwa-install-guide-content.tsx"), "utf8");

describe("G1 iOS 가이드(#586)", () => {
  const withCode = renderToStaticMarkup(<InstallGuideContent env={IOS} shareCode="share:abc" />);
  const noCode = renderToStaticMarkup(<InstallGuideContent env={IOS} />);

  it("한 줄 문구는 INSTALL_COPY 2단계 라벨 그대로(공유 → 홈 화면에 추가), 아이콘은 aria-hidden", () => {
    const line = withCode.match(/data-testid="g1-line"[^>]*>([\s\S]*?)<\/p>/)![1];
    expect(text(line)).toBe(INSTALL_COPY.steps[1]);
    expect(line).toContain("aria-hidden");
  });
  it("기본은 접힘(aria-expanded=false, 패널 inert), 펼침 첫 줄 문구", () => {
    expect(withCode).toMatch(/data-testid="g1-more-toggle"[^>]*aria-expanded="false"|aria-expanded="false"[^>]*data-testid="g1-more-toggle"/);
    expect(withCode).toContain('data-state="closed"');
    const first = withCode.match(/data-testid="g1-first"[^>]*>([\s\S]*?)<\/p>/)![1];
    expect(text(first)).toBe("공유 버튼이 안 보이면 주소창 ⋯을 눌러요");
    expect(withCode.indexOf('data-testid="g1-first"')).toBeLessThan(withCode.indexOf("브라우저 메뉴 열기"));
  });
  it("이관 경로만 '코드가 복사됐어요' 행, 코드 전체 문자열·'복원 코드' 용어는 기본 화면에 없음", () => {
    expect(withCode).toContain("코드가 복사됐어요");
    const basic = withCode.replace(/<div[^>]*data-testid="g1-more-panel"[\s\S]*$/, "");
    expect(withCode).not.toContain("share:abc");
    expect(basic).not.toContain("복원 코드");
    expect(noCode).not.toContain("코드가 복사됐어요");
    expect(noCode).toContain('data-testid="g1-line"');
    expect(noCode).toContain('data-testid="g1-more"');
  });
  it("기본 노출 글자(자세히 제외)는 짧다 — 이관 경로 한 줄+코드 행+자세히", () => {
    const visible = text(withCode.replace(/<div[^>]*data-testid="g1-more-panel"[\s\S]*$/, ""));
    expect(visible.replace(/\s/g, "").length).toBeLessThanOrEqual(45);
  });
  it("접힌 안에 기존 그림·단계·다른 브라우저·문제해결 유지", () => {
    for (const kept of ["브라우저 메뉴 열기", "홈 화면에 추가", "다른 브라우저인가요?", "설치가 안 되나요?"]) expect(withCode).toContain(kept);
  });
  it("Android·PC 경로는 기존 구조(4단계 카드) 유지 — G1 분기는 iOS 한정", () => {
    expect(src).toContain('if (platform === "ios") {');
    const android = renderToStaticMarkup(<InstallGuideContent env={{ platform: "android", browser: "chrome", isInApp: false, iosSafariModern: false }} shareCode="share:abc" />);
    expect(android).not.toContain("g1-line");
    expect(android).toContain("복원 코드 복사");
  });
  it("전환은 motion-safe(FoldPanel 재사용), 새 색·토큰 0", () => {
    expect(src).toContain("FoldPanel");
    expect(readFileSync(path.resolve(__dirname, "../install-steps.tsx"), "utf8")).toContain("bg-white/8");
  });
});
