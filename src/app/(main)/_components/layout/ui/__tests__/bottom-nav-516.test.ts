// 5.238 #516 — 설치 앱 모바일 하단 알약: 칸 누름 .87·활성 bounce 1.22·outline→filled 차오름·아이콘 24px (PC 상단 내비 diff 0)
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import path from "path";

const ROOT = path.resolve(__dirname, "../../../../../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");
const nav = read("app/(main)/_components/pwa/bottom-nav.tsx");
const css = read("app/globals.css");
const block = css.slice(css.indexOf("5.238 #516 하단 알약"));

describe("#516 하단 칸 누름·bounce CSS", () => {
  it("칸 누름 .87(90ms) → 해제 320ms 스프링", () => {
    expect(block).toContain(".nav-press:active");
    expect(block).toContain("scale: 0.87");
    expect(block).toContain("scale 320ms cubic-bezier(0.34, 1.56, 0.64, 1)");
    expect(block).toContain("scale 90ms cubic-bezier(0.2, 0, 0, 1)");
  });
  it("활성 bounce 1.22 420ms, keyframes .78→1.22→.95→none", () => {
    expect(block).toContain("@keyframes nav-pop");
    expect(block).toContain("scale(0.78) translateY(1px)");
    expect(block).toContain("scale(1.22) translateY(-3px)");
    expect(block).toContain("scale(0.95)");
    expect(block).toContain("420ms cubic-bezier(0.3, 0.9, 0.4, 1)");
  });
  it("채움 차오름 380ms, 해제 160ms ease-in, transform만", () => {
    expect(block).toContain(".nav-rise");
    expect(block).toContain("translateY(24px)");
    expect(block).toContain("transform 380ms cubic-bezier(0.2, 0.8, 0.2, 1)");
    expect(block).toContain("transform 160ms ease-in");
  });
  it("모션은 reduced-motion: no-preference 안, transition all·will-change 0", () => {
    expect(block).toContain("prefers-reduced-motion: no-preference");
    expect(block).not.toMatch(/transition:\s*all/);
    expect(block).not.toContain("will-change");
    // 활성 상태(채움 위치)는 미디어 쿼리 밖 — reduced-motion이면 즉시 반영
    const outside = block.slice(0, block.indexOf("@media (prefers-reduced-motion: no-preference)"));
    expect(outside).toContain("[aria-current=\"page\"] .nav-rise");
  });
});

describe("#516 bottom-nav.tsx", () => {
  it("모바일 칸: nav-press, 옛 scale-[0.96] 제거, 바 전체 scale 없음", () => {
    expect(nav).toContain("nav-press");
    expect(nav).not.toContain("active:scale-[0.96]");
    expect(nav).not.toMatch(/<nav[^>]*scale/);
  });
  it("활성 전환 pop은 탭 시에만(popId), animationend로 해제", () => {
    expect(nav).toContain("popId");
    expect(nav).toContain("onAnimationEnd");
    expect(nav).toContain("nav-pop");
  });
  it("outline 위 clipPath 채움 레이어: 홈 문 evenodd·상세 두 조각·성과 영역, brand 채움", () => {
    expect(nav).toContain("NavFillIcon");
    expect(nav).toContain("clipRule=\"evenodd\"");
    expect(nav).toContain("M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 21v-8a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v8z");
    expect(nav).toContain("M21.21 15.89A10 10 0 1 1 8 2.83L12 12z");
    expect(nav).toContain("M22 12A10 10 0 0 0 12 2v10z");
    expect(nav).toContain("M2 17L8.5 10.5L13.5 15.5L22 7V20H2z");
    expect(nav).toContain("fill-brand");
    expect(nav).not.toMatch(/#[0-9a-fA-F]{6}\b/);
  });
  it("모바일 아이콘 24px(size-6), PC는 size-5 유지, 칸·알약 박스 불변", () => {
    expect(nav).toContain("size-6");
    expect(nav).toContain('className="size-5 transition-colors"');
    expect(nav).toContain("rounded-[26px]");
    expect(nav).toContain("min-h-[44px]");
  });
  it("4칸 아이콘 래퍼 높이 32px(size-8) 통일 — 라벨 top 일치", () => {
    expect(nav).toContain("grid size-8 place-items-center");
    expect(nav).not.toContain("grid size-7 place-items-center");
  });
  it("업데이트 칸은 brand 타일 유지, 채움 없음", () => {
    expect(nav).toContain("backgroundColor: MAIN_PALETTE[0]");
    expect(nav).not.toMatch(/update[^\n]*NavFillIcon/);
  });
});
