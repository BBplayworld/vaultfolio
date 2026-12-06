// 5.238 #514 — 설치 앱 하단 4칸 플로팅 알약 + 브라우저 FAB 바 면 보완 (클래스·CSS 규칙 문자열 검증)
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import path from "path";

const ROOT = path.resolve(__dirname, "../../../../../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");
const C = "app/(main)/_components/";
const css = read("app/globals.css");
const nav = read(C + "pwa/bottom-nav.tsx");
const fab = read(C + "layout/floating/floating-add-button.tsx");
const top = read(C + "layout/floating/scroll-to-top.tsx");

// 모바일 설치 앱 알약 규칙 블록
const pill = (css.match(/html:not\(\[data-device="pc"\]\) nav\.pwa-nav-container \{[^}]*\}/) ?? [""])[0];
const pillDark = (css.match(/\.dark html:not\(\[data-device="pc"\]\) nav\.pwa-nav-container,\s*html\.dark:not\(\[data-device="pc"\]\) nav\.pwa-nav-container \{[^}]*\}/) ?? [""])[0];

describe("#514 설치 앱 플로팅 알약", () => {
  it("알약 위치·크기: 좌우 16, 하단 max(12px, safe), 높이 64, 최대 폭 420 중앙, full radius, 보더 0", () => {
    expect(pill).toContain("left: 16px");
    expect(pill).toContain("right: 16px");
    expect(pill).toContain("bottom: max(12px, env(safe-area-inset-bottom))");
    expect(pill).toContain("height: 64px");
    expect(pill).toContain("max-width: 420px");
    expect(pill).toContain("margin-inline: auto");
    expect(pill).toContain("border-radius: 9999px");
    expect(pill).toContain("border: 0");
  });
  it("라이트 면 card 90% + blur 12px, 다크 불투명 card(뒤 비침 0) + backdrop-filter 없음", () => {
    expect(pill).toContain("color-mix(in srgb, var(--card) 90%, transparent)");
    expect(pill).toContain("blur(12px)");
    expect(pillDark).toContain("background-color: var(--card);");
    expect(pillDark).not.toContain("color-mix");
    expect(pillDark).toMatch(/backdrop-filter:\s*none/);
    expect(pillDark).toContain("inset 0 1px 0 rgb(255 255 255 / 0.05)");
  });
  it("prefers-reduced-transparency 에서 불투명 card 폴백", () => {
    expect(css).toMatch(/@media \(prefers-reduced-transparency: reduce\) \{[^@]*nav\.pwa-nav-container[^}]*background-color: var\(--card\)/);
  });
  it("본문 하단 여백 7.5rem, scroll-to-top 8rem+safe", () => {
    expect(css).toContain("padding-bottom: 7.5rem !important");
    expect(css).not.toContain("padding-bottom: 6.75rem !important");
    expect(top).toContain("bottom-[calc(8rem+env(safe-area-inset-bottom))]");
  });
  it("토스트 오프셋 = 알약 상단 + 12px, 모달 푸터 규칙보다 앞(푸터 우선)", () => {
    const toast = css.indexOf("64px + max(12px, env(safe-area-inset-bottom)) + 12px");
    const footer = css.indexOf('body:has([data-slot="modal-footer"]) [data-sonner-toaster]');
    expect(toast).toBeGreaterThan(-1);
    expect(footer).toBeGreaterThan(toast);
  });
  it("nav: 칸 구성 불변, 활성 칩·aria-current·히트영역·transition-all 금지", () => {
    expect(nav).toContain('aria-current={isActive ? "page" : undefined}');
    expect(nav).toContain("motion-safe:transition-[background-color,color,scale]");
    expect(nav).toContain("active:scale-[0.96]");
    expect(nav).toContain("rounded-[26px]");
    expect(nav).toContain("motion-reduce:transition-none");
    expect(nav).toContain("min-h-[44px]");
    expect(nav).not.toContain("transition-all");
    expect(nav).toContain("rounded-[10px]");
    for (const l of ['"홈"', '"상세"', '"업데이트"', '"성과"']) expect(nav).toContain(l);
  });
  it("PC 설치 앱 상단 내비 규칙은 유지", () => {
    expect(css).toContain('html[data-device="pc"] nav.pwa-nav-container {');
    expect(css).toContain("border-bottom: 1px solid var(--border) !important");
  });
});

describe("#514 PC 설치 앱 상단 내비 = b56cf87 클래스 유지", () => {
  it("PC 분기 클래스 원문 보존", () => {
    expect(nav).toContain("const [isPc, setIsPc]");
    expect(nav).toContain("setIsPc(!isMobile)");
    expect(nav).toContain('"flex flex-col items-center justify-center gap-0.5 w-full min-h-[44px] py-1.5 select-none transition-transform duration-100 active:scale-95 [-webkit-tap-highlight-color:transparent]"');
    expect(nav).toContain('"flex items-center justify-center size-8 -mt-1 rounded-lg text-white"');
    expect(nav).toContain('"flex h-7 w-12 items-center justify-center"');
    expect(nav).toContain('"size-5 transition-colors"');
    expect(nav).toContain("pt-2 pb-[max(2rem,calc(env(safe-area-inset-bottom)+1.25rem))]");
    expect(nav).toContain("isActive && !isAction && isPc ? { color: MAIN_PALETTE[0] }");
  });
});

describe("#514 범위", () => {
  it("브라우저 FAB 바는 변경 없음(5.238 #514 범위 밖)", () => {
    expect(fab).toContain("bg-background border-t border-border dark:border-t-0");
  });
  it("standalone 공용 nav 규칙의 bottom:0·border-top 은 교체(알약 위치·테두리 덮어쓰기 금지)", () => {
    expect(css).not.toContain("bottom: 0 !important;\n    top: auto !important;\n    border-top: 1px solid var(--border) !important;");
    expect(css).toContain('html:not([data-device="pc"]) nav.pwa-nav-container > div {');
  });
});
