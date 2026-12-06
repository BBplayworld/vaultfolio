// 5.238 #516 — 상단 I-1: 더보기·설치·인증카드 박스(배경·ring) 제거, 아이콘 24px만, 히트 40px, 누름 때만 원형 면 + scale .88, 인증카드만 채움
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as theme from "../theme";
import * as styles from "../../app/(main)/_components/header-menu/menu-styles";

const SRC = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(SRC, rel), "utf8");
const C = "app/(main)/_components/";
const S = styles as unknown as Record<string, string>;

describe("상단 아이콘 버튼 상수", () => {
  it("HEADER_GHOST_DARK 폐지(박스·ring 없음)", () => {
    expect((theme as Record<string, unknown>).HEADER_GHOST_DARK).toBeUndefined();
    expect(read("config/theme.ts")).not.toContain("HEADER_GHOST_DARK");
  });
  it("버튼 박스 = 원형 40(sm 44), 배경·border·shadow·ring 0", () => {
    for (const k of ["HEADER_ICON_BTN", "HEADER_ENTRY_BTN_BRAND", "HEADER_ENTRY_BTN_GHOST"]) {
      expect(S[k], k).not.toMatch(/\bbg-|border|shadow|ring/);
    }
    expect(S.HEADER_ICON_BTN).toContain("h-10 sm:h-11 w-10 sm:w-11");
    expect(S.HEADER_ICON_BTN).toContain("rounded-full");
    expect(S.HEADER_ICON_BTN).toContain("hdr-icon-btn");
  });
  it("색: 인증카드 brand, 더보기·설치 foreground 70%", () => {
    expect(S.HEADER_ENTRY_BTN_BRAND).toContain("text-brand");
    expect(S.HEADER_ENTRY_BTN_GHOST).toContain("text-foreground/70");
    expect(S.HEADER_ENTRY_BTN_BRAND).not.toContain("text-white");
  });
});

describe("아이콘 24px·접근성 유지", () => {
  const top = read(C + "header-menu/top-bar.tsx");
  const hub = read(C + "layout/ui/hub-share-button.tsx");
  const pwa = read(C + "pwa/pwa-install-button.tsx");
  it("세 버튼 아이콘 size-6, aria-label·title 유지", () => {
    expect(top).toContain("<MoreHorizontal className=\"size-6\" />");
    expect(pwa).toContain("<Download className=\"size-6\" />");
    expect(read(C + "header-menu/share-card-icon.tsx")).toContain("size-6");
    expect(top).toContain("<ShareCardIcon />");
    expect(hub).toContain("<ShareCardIcon />");
    expect(top).toContain('aria-label="인증카드"');
    expect(top).toContain('aria-label="더보기"');
    expect(pwa).toContain('aria-label="앱 설치"');
    expect(top).toContain('data-testid="top-bar-share-card"');
  });
  it("설치 버튼 중복 크기 상수 제거(HEADER_ICON_BTN 재사용)", () => {
    expect(pwa).toContain("HEADER_ICON_BTN");
    expect(pwa).not.toContain("const ICON_BTN");
  });
});

describe("모션 CSS — 누름 면 8%, scale .88, 인증카드 채움 opacity만, motion-safe", () => {
  const css = read("app/globals.css");
  const block = css.slice(css.indexOf("5.238 #516 상단 아이콘"));
  it("원형 면 foreground 8%, hover는 hover:hover 한정", () => {
    expect(block).toContain("color-mix(in srgb, var(--foreground) 8%, transparent)");
    expect(block).toContain("@media (hover: hover)");
  });
  it("아이콘 scale .88 90ms → 280ms 스프링", () => {
    expect(block).toContain("scale: 0.88");
    expect(block).toContain("scale 280ms cubic-bezier(0.34, 1.56, 0.64, 1)");
  });
  it("채움 레이어 opacity 0→1 (누름 60ms, 해제 240ms)", () => {
    expect(block).toContain(".hdr-fill");
    expect(block).toMatch(/\.hdr-icon-btn:active \.hdr-fill/);
    expect(block).toContain("opacity 240ms");
    expect(block).toContain("60ms");
  });
  it("hover가 눌림 면을 덮지 않도록 :active 규칙이 마지막(데스크톱)", () => {
    expect(block.lastIndexOf(".hdr-icon-btn:active::before")).toBeGreaterThan(block.lastIndexOf(".hdr-icon-btn:hover::before"));
  });
  it("transition: all·will-change 없음, 모션은 no-preference 안", () => {
    expect(block).not.toMatch(/transition:\s*all/);
    expect(block).not.toContain("will-change");
    expect(block).toContain("prefers-reduced-motion: no-preference");
  });
});
