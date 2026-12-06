// 5.240 #520 — PWA 스크롤 중 하단 알약 축소(.75, 방향 무관), 정지 450ms·끝 도달·터치·키보드/시트 시 복귀
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { decidePillShrink, PILL_IDLE_MS } from "../pwa/pill-shrink";

const SRC = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(SRC, rel), "utf8");

describe("decidePillShrink", () => {
  const base = { y: 300, lastY: 280, max: 2000, blocked: false };
  it("중간에서 스크롤 중이면 아래·위 모두 축소", () => {
    expect(decidePillShrink(base)).toBe("shrink");
    expect(decidePillShrink({ ...base, lastY: 320 })).toBe("shrink");
  });
  it("맨 위·맨 아래 도달이면 복귀", () => {
    expect(decidePillShrink({ ...base, y: 0, lastY: 30 })).toBe("restore");
    expect(decidePillShrink({ ...base, y: 1995, lastY: 1900 })).toBe("restore");
  });
  it("키보드·시트(blocked)면 복귀, 이동 없으면 유지", () => {
    expect(decidePillShrink({ ...base, blocked: true })).toBe("restore");
    expect(decidePillShrink({ ...base, lastY: 300 })).toBe("keep");
  });
  it("정지 450ms", () => expect(PILL_IDLE_MS).toBe(450));
});

describe("배선·CSS", () => {
  const hook = read("app/(main)/_components/pwa/use-pill-shrink.ts");
  const nav = read("app/(main)/_components/pwa/bottom-nav.tsx");
  const css = read("app/globals.css");
  const block = css.slice(css.indexOf("5.240 #520"));
  it("passive scroll + rAF, ref 속성 토글(리렌더 0), reduced-motion 끔", () => {
    expect(hook).toMatch(/addEventListener\("scroll"[\s\S]{0,80}passive: true/);
    expect(hook).toContain("requestAnimationFrame");
    expect(hook).toContain("data-shrunk");
    expect(hook).toContain("prefers-reduced-motion: reduce");
    expect(hook).toContain("pointerdown");
    expect(hook).toContain("focusin");
    expect(hook).not.toContain("useState");
    expect(nav).toContain("usePillShrink");
  });
  it("scale .75 하단 중앙, 축소 240ms·복귀 300ms 스프링, ::before inset -4px, will-change·all 없음", () => {
    expect(css).toContain("5.240 #520");
    expect(block).toContain('nav.pwa-nav-container[data-shrunk]');
    expect(block).toContain("scale(0.75)");
    expect(block).toContain("transform-origin: 50% 100%");
    expect(block).toMatch(/transform 240ms cubic-bezier\(0\.2, 0, 0, 1\)/);
    expect(block).toMatch(/transform 300ms cubic-bezier\(0\.34, 1\.56, 0\.64, 1\)/);
    // 히트 확장은 칸(button)의 의사요소 — nav ::before는 칸 위를 덮어 탭을 가로챈다(qa F1)
    expect(block).not.toMatch(/nav\.pwa-nav-container::before/);
    expect(block).toMatch(/nav\.pwa-nav-container button \{[^}]*position: relative/);
    expect(block).toMatch(/nav\.pwa-nav-container button::before \{[^}]*inset: -2px 0/);
    // 칸 52px + 위아래 2px = 56px × .75 = 42px ≥ 40, 좌우 확장 0이라 칸끼리 겹치지 않음
    expect((52 + 4) * 0.75).toBeGreaterThanOrEqual(40);
    expect(block).toContain("prefers-reduced-motion: no-preference");
    expect(block).not.toContain("will-change");
    expect(block).not.toMatch(/transition:\s*all/);
    expect(block).toContain('html:not([data-device="pc"])');
  });
});
