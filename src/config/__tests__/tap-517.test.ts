// 5.238 #517 — 앱 전체 인터랙션: 공용 토큰(.tap·--tap 4등급)과 공용 컴포넌트 배선
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(SRC, rel), "utf8");
const css = read("app/globals.css");
const block = css.slice(css.indexOf("5.238 #517 인터랙션"));
const ui = (f: string) => read(`components/ui/${f}`);

describe("공용 토큰 — 등급 4개 + 300ms 스프링", () => {
  it("--tap 4등급(G1 icon .88·ctl .9·box .86 / G2 btn .92 / G3 card .975), 오버슈트 1.56 고정", () => {
    expect(block).toMatch(/\.tap-icon\s*\{\s*--tap:\s*0\.88/);
    expect(block).toMatch(/\.tap-ctl\s*\{\s*--tap:\s*0\.9;/);
    expect(block).toMatch(/\.tap-box\s*\{\s*--tap:\s*0\.86/);
    expect(block).toMatch(/\.tap-btn\s*\{\s*--tap:\s*0\.92/);
    expect(block).toMatch(/\.tap-card\s*\{\s*--tap:\s*0\.975/);
    expect(block).toContain("scale 300ms cubic-bezier(0.34, 1.56, 0.64, 1)");
    expect(block).toContain("scale 90ms cubic-bezier(0.2, 0, 0, 1)");
  });
  it("모션은 no-preference 안, transition all·will-change 0, G4 행은 scale 없이 면만", () => {
    expect(block).toContain("prefers-reduced-motion: no-preference");
    expect(block).not.toMatch(/transition:\s*all/);
    expect(block).not.toContain("will-change");
    const row = block.slice(block.indexOf(".tap-row:active"), block.indexOf(".tap-row:active") + 200);
    expect(row).toContain("color-mix(in srgb, var(--foreground) 6%, transparent)");
    expect(row).not.toContain("scale");
  });
});

describe("공용 컴포넌트", () => {
  it("Button: transform 누락 transition·옛 scale 제거, tap 등급(아이콘 .88·그 외 .92), static·link 제외", () => {
    const b = ui("button.tsx");
    expect(b).not.toContain("transition-[color,box-shadow,transform]");
    expect(b).not.toContain("active:not-disabled:scale-[0.96]");
    expect(b).toContain("tap-icon");
    expect(b).toContain("tap-btn");
    expect(b).toContain('variant !== "link"');
  });
  it("Checkbox: 박스 .86 + 체크 스프링, 히트 40px", () => {
    const c = ui("checkbox.tsx");
    expect(c).toContain("tap tap-box");
    expect(c).toContain("chk-ind");
    expect(c).toContain("after:-inset-3");
    expect(block).toContain("@keyframes tap-check");
  });
  it("Switch: thumb 스프링 + 누름 scaleX 1.18", () => {
    expect(ui("switch.tsx")).toContain("sw-thumb");
    expect(block).toContain("scale: 1.18 1");
    expect(block).toContain("translate 320ms cubic-bezier(0.34, 1.56, 0.64, 1)");
  });
  it("Toggle·Select 트리거 = tap 등급", () => {
    expect(ui("toggle.tsx")).toContain("tap tap-ctl");
    expect(ui("toggle.tsx")).not.toContain("active:not-disabled:scale-[0.96]");
    expect(ui("select.tsx")).toContain("tap tap-btn");
  });
  it("대화상자 .94 280ms 스프링 · 닫힘 .97 150ms, 시트 360/240 오버슈트 없음, Popover 180ms", () => {
    for (const f of ["dialog.tsx", "alert-dialog.tsx"]) {
      const s = ui(f);
      expect(s, f).toContain("data-[state=open]:zoom-in-[0.94]");
      expect(s, f).toContain("data-[state=open]:duration-[280ms]");
      expect(s, f).toContain("data-[state=closed]:zoom-out-[0.97]");
      expect(s, f).toContain("data-[state=closed]:duration-150");
      expect(s, f).toContain("motion-safe:data-[state=open]:animate-in");
    }
    const sh = ui("sheet.tsx");
    expect(sh).toContain("data-[state=open]:duration-[360ms]");
    expect(sh).toContain("data-[state=closed]:duration-[240ms]");
    expect(sh).toContain("cubic-bezier(0.32,0.72,0,1)");
    expect(sh).not.toContain("data-[state=open]:duration-500");
    const p = ui("popover.tsx");
    expect(p).toContain("data-[state=open]:duration-[180ms]");
    expect(p).toContain("zoom-in-95");
  });
  it("FoldPanel·Collapsible: chevron 스프링 회전 + 내용 fade(높이 즉시)", () => {
    expect(ui("fold-panel.tsx")).toContain("tap-chev");
    expect(ui("fold-panel.tsx")).toContain("tap-enter");
    expect(ui("collapsible.tsx")).toContain("tap-enter");
    expect(block).toContain("@keyframes tap-enter");
  });
  it("transition-all 소스 0(input-otp·welcome-guide 정리)", () => {
    expect(ui("input-otp.tsx")).not.toContain("transition-all");
    expect(read("app/(main)/_components/layout/onboarding/welcome-guide.tsx")).not.toContain("transition-all");
  });
});

describe("G2 버튼 .92 (대표 결정) — 다른 등급·#516 값 불변", () => {
  it(".tap 기본·tap-btn = .92, icon .88·ctl .9·box .86·card .975 그대로", () => {
    expect(block).toMatch(/\.tap\s*\{\s*--tap:\s*0\.92;/);
    expect(block).toMatch(/\.tap-icon\s*\{\s*--tap:\s*0\.88/);
    expect(block).toMatch(/\.tap-card\s*\{\s*--tap:\s*0\.975/);
    expect(css.slice(css.indexOf(".seg-press:not(:disabled):active"))).toContain("scale: 0.92");
    expect(css).toContain("scale: 0.87");
  });
  it("문서 등급표도 .92", () => {
    const doc = readFileSync(path.join(SRC, "../.claude/_knowledge/interaction.md"), "utf8");
    expect(doc).toMatch(/\| G2 버튼 \| `tap tap-btn` \| \.92 \|/);
  });
});
