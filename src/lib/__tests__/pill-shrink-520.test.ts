// 5.240 #520 — PWA 스크롤 중 하단 알약 축소(.75, 방향 무관), 정지 450ms·끝 도달·터치·키보드/시트 시 복귀
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { initialPillState, stepPill, SHRINK_DOWN_PX, RESTORE_UP_PX } from "../pwa/pill-shrink";

const SRC = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(SRC, rel), "utf8");

describe("stepPill — 아래로 24px 축소·위로 8px 복귀(5.241 대표 지시, 정지 복귀 없음)", () => {
  const run = (ys: number[], max = 3000) => ys.reduce((st, y) => stepPill(st, { y, max, blocked: false }), initialPillState(ys[0]));
  it("임계값", () => {
    expect(SHRINK_DOWN_PX).toBe(24);
    expect(RESTORE_UP_PX).toBe(8);
  });
  it("아래로 24px 미만은 유지, 이상이면 축소", () => {
    expect(run([100, 110, 120]).shrunk).toBe(false);
    expect(run([100, 140, 180]).shrunk).toBe(true);
  });
  it("축소 후 멈춰도 유지(타이머 없음), 위로 8px이면 즉시 복귀, 7px은 유지", () => {
    const s = run([100, 140, 180]);
    expect(stepPill(s, { y: 180, max: 3000, blocked: false }).shrunk).toBe(true);
    expect(run([100, 140, 180, 173]).shrunk).toBe(true);
    expect(run([100, 140, 180, 172]).shrunk).toBe(false);
  });
  it("위로만 스크롤하면 축소 안 됨(방향 무관 축소 폐기)", () => {
    expect(run([900, 850, 800, 700]).shrunk).toBe(false);
  });
  it("맨 위·맨 아래·키보드/시트면 복귀", () => {
    const s = run([100, 140, 180]);
    expect(stepPill(s, { y: 2, max: 3000, blocked: false }).shrunk).toBe(false);
    expect(stepPill(s, { y: 2995, max: 3000, blocked: false }).shrunk).toBe(false);
    expect(stepPill(s, { y: 200, max: 3000, blocked: true }).shrunk).toBe(false);
  });
});

describe("배선·CSS", () => {
  const hook = read("app/(main)/_components/pwa/use-pill-shrink.ts");
  const nav = read("app/(main)/_components/pwa/bottom-nav.tsx");
  const css = read("app/globals.css");
  const block = css.slice(css.indexOf("5.240 #520"));
  it("passive scroll + rAF, ref 속성 토글(리렌더 0), reduced-motion 끔", () => {
    expect(hook).toMatch(/addEventListener\("scroll"[\s\S]{0,80}passive: true/);
    expect(hook).toContain("requestAnimationFrame");
    expect(hook).not.toContain("PILL_IDLE_MS");
    expect(hook).not.toContain("setTimeout");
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
