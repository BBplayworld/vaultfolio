// 5.238 #516 — 세그먼트 C안(중립 면 foreground 10%, ring 없음) + 누름·pop. 5.239 #518에서 파란 언더라인 제거
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as theme from "../theme";

const SRC = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(SRC, rel), "utf8");
const C = "app/(main)/_components/";
const T = theme as unknown as Record<string, string>;

const lin = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const lum = (c: number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const over = (fg: number[], a: number, bg: number[]) => fg.map((v, i) => v * a + bg[i] * (1 - a));
const FG = [242, 243, 246];

describe("C안 토큰", () => {
  it("선택 면 = foreground 10%, ring·brand 면 없음, 신규 hex 0", () => {
    expect(T.SEGMENT_ON_FILL_DARK).toBe("dark:bg-foreground/10");
    expect(T.SEGMENT_ON_DARK).toContain("dark:bg-foreground/10");
    expect(T.SEGMENT_ON_DARK).not.toContain("var(--brand)");
    expect(T.SEGMENT_ON_DARK).not.toContain("brand/12");
    expect(T.SEGMENT_TABS_ON_DARK).toContain("bg-foreground/10");
    expect(T.SEGMENT_TABS_ON_DARK).not.toContain("var(--brand)");
    for (const k of ["SEGMENT_ON_DARK", "SEGMENT_PRESS"]) expect(T[k], k).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
});

describe("글자 ≥4.5:1 (페이지 #0e1116·시트 #191c22)", () => {
  for (const [name, surface] of [["#0e1116", [14, 17, 22]], ["#191c22", [25, 28, 34]]] as const) {
    it(name, () => {
      const track = over(FG, 0.04, [...surface]);
      const cell = over(FG, 0.1, track);
      expect(ratio(FG, cell)).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe("모션 CSS — motion-safe, transform·opacity·scale·translate만", () => {
  const css = read("app/globals.css");
  const block = css.slice(css.indexOf("5.238 #516 세그먼트"));
  it("누름 .92 · 해제 280ms 스프링, 누름 90ms", () => {
    expect(block).toContain(".seg-press:not(:disabled):active");
    expect(block).toContain("scale: 0.92");
    expect(block).toMatch(/scale 280ms cubic-bezier\(0\.34, 1\.56, 0\.64, 1\)/);
    expect(block).toMatch(/scale 90ms cubic-bezier\(0\.2, 0, 0, 1\)/);
  });
  it("전부 prefers-reduced-motion: no-preference 안, 언더라인 규칙 없음", () => {
    expect(block).not.toContain(".seg-ul");
    expect(block.slice(0, block.indexOf(".seg-press"))).toContain("prefers-reduced-motion: no-preference");
  });
  it("transition: all·will-change 없음", () => {
    expect(block).not.toMatch(/transition:\s*all/);
    expect(block).not.toContain("will-change");
  });
});

describe("InlineSelector 배선", () => {
  const s = read(C + "layout/ui/inline-selector.tsx");
  it("누름 클래스·글자 pop(WAAPI 240ms), 언더라인 없음", () => {
    expect(s).toContain("SEGMENT_PRESS");
    expect(s).toContain("useSegmentPop");
    expect(s).toContain("240");
    expect(s).toContain("prefers-reduced-motion: reduce");
    expect(s).not.toContain("SegmentUnderline");
    expect(s).not.toContain("active:scale-[0.96]");
  });
});

describe("그 밖의 세그먼트 — 누름 공용 클래스만", () => {
  it("SEGMENT_PRESS 사용, 언더라인 토큰 없음", () => {
    for (const f of [C + "views/activity/asset-report-view.tsx", C + "layout/ui/prompt-preview-dialog.tsx", C + "views/activity/grow-pick-panel.tsx"]) {
      expect(read(f), f).toContain("SEGMENT_PRESS");
      expect(read(f), f).not.toContain("SEGMENT_UL_DARK");
    }
  });
});

describe("선택 pop은 글자 span에만", () => {
  it("data-slot=label", () => {
    expect(read(C + "layout/ui/inline-selector.tsx")).toContain('data-slot="label"');
  });
});
