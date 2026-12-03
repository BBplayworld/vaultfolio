// #418 B1 PC 설치 가이드(설치 신호 없음) — node 환경: 정적 마크업·소스 계약만 검사
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/contexts/asset-data-context", () => ({ useAssetData: () => ({ assetData: { physicalAssets: [] } }) }));

import { InstallGuideContent } from "../pwa-install-guide-content";

const PC = { platform: "pc", browser: "chrome", isInApp: false, iosSafariModern: false } as const;
const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const read = (f: string) => readFileSync(path.resolve(__dirname, "..", f), "utf8");

describe("PC 설치 가이드(#418 B1)", () => {
  const html = renderToStaticMarkup(<InstallGuideContent env={PC} />);

  it("첫 줄은 설치 방법 2줄, 문구는 확정표 글자 그대로", () => {
    expect(html.indexOf('data-testid="pwa-guide-pc-steps"')).toBeGreaterThanOrEqual(0);
    expect(html.indexOf('data-testid="pwa-guide-pc-steps"')).toBeLessThan(html.indexOf('data-testid="pwa-guide-pc-trouble"'));
    expect(html).toContain('aria-label="설치 방법"');
    const chromium = html.match(/data-testid="pwa-guide-pc-step-chromium"[^>]*>([\s\S]*?)<\/li>/)![1];
    const safari = html.match(/data-testid="pwa-guide-pc-step-safari"[^>]*>([\s\S]*?)<\/li>/)![1];
    expect(text(chromium)).toBe("Chrome·Edge·웨일: 주소창 오른쪽 설치 아이콘을 누르거나, 브라우저 메뉴에서 '앱 설치'·'설치'를 고르세요.");
    expect(text(safari)).toBe("Mac Safari: 메뉴 막대 '파일 → Dock에 추가'(macOS Sonoma 이상).");
  });

  it("문제해결은 '설치 아이콘이 안 보이나요?' 접힘으로 기본 닫힘, 모바일 제목·자동 복사 문구 0", () => {
    const trigger = html.match(/<button[^>]*data-testid="pwa-guide-pc-trouble"[^>]*>/)![0];
    expect(trigger).toContain('aria-expanded="false"');
    expect(text(html)).toContain("설치 아이콘이 안 보이나요?");
    expect(html).not.toContain("설치가 안 되나요?");
    expect(html).not.toContain("자동 복사되었습니다");
    expect(html).toMatch(/<div data-state="closed"[^>]*hidden=""[^>]*data-testid="pwa-guide-pc-trouble-body"/);
    expect(html).not.toContain("chrome://apps");
  });

  it("펼친 본문 순서는 시크릿 → Firefox → 재설치, 재설치 첫 문장은 정정 문구, 주소 복사 h-10·성공 토스트 0", () => {
    const src = read("pwa-install-guide-content.tsx");
    const body = src.slice(src.indexOf("function PcTroubleshooting"));
    const i1 = body.indexOf("시크릿 모드(사생활 보호 모드) 설치 불가");
    const i2 = body.indexOf("Firefox 등 일부 브라우저 미지원");
    const i3 = body.indexOf("아이콘만 지운 뒤 재설치가 안 될 때");
    expect(i1).toBeGreaterThan(0);
    expect(i2).toBeGreaterThan(i1);
    expect(i3).toBeGreaterThan(i2);
    expect(body).toContain("브라우저에 기존 설치 기록이 남은 상태입니다. 아래 버튼으로 앱 관리 주소를 복사해 새 탭 주소창에 붙여넣어 주세요.");
    expect(body).toMatch(/data-testid="pwa-guide-apps-copy" className="h-10/);
    const copyFn = src.slice(src.indexOf("const handleCopyAppsLink"), src.indexOf("// ── PC:"));
    expect(copyFn).not.toContain("toast.success");
    expect(src).toContain('toast.error("주소 복사에 실패했습니다.")');
  });

  it("설치 신호 없음 경로에서 chrome://apps 자동 복사·토스트 0, PC 설명 문구 확정", () => {
    const flow = read("pwa-install-flow.tsx");
    expect(flow).not.toContain('writeText("chrome://apps")');
    expect(flow).not.toContain("자동 복사되었습니다");
    expect(flow).toContain("지금 브라우저에서 설치하는 방법이에요.");
  });
});
