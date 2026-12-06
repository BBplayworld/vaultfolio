// 5.238 #516 — 세그먼트 C안(중립 면 foreground 10% + brand 2×16 언더라인, ring 없음) + 누름·pop·이동 언더라인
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
const BRAND = [91, 111, 191];

describe("C안 토큰", () => {
  it("선택 면 = foreground 10%, ring·brand 면 없음, 신규 hex 0", () => {
    expect(T.SEGMENT_ON_FILL_DARK).toBe("dark:bg-foreground/10");
    expect(T.SEGMENT_ON_DARK).toContain("dark:bg-foreground/10");
    expect(T.SEGMENT_ON_DARK).not.toContain("var(--brand)");
    expect(T.SEGMENT_ON_DARK).not.toContain("brand/12");
    expect(T.SEGMENT_TABS_ON_DARK).toContain("bg-foreground/10");
    expect(T.SEGMENT_TABS_ON_DARK).not.toContain("var(--brand)");
    for (const k of ["SEGMENT_ON_DARK", "SEGMENT_UL_DARK", "SEGMENT_PRESS"]) expect(T[k], k).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
  it("언더라인 = brand 16×2 radius 2, 다크 한정 표시", () => {
    expect(T.SEGMENT_UL_DARK).toContain("bg-brand");
    expect(T.SEGMENT_UL_DARK).toContain("h-0.5");
    expect(T.SEGMENT_UL_DARK).toContain("w-4");
    expect(T.SEGMENT_UL_DARK).not.toContain("dark:block"); // 라이트에도 표시(#516 qa)
    expect(T.SEGMENT_TABS_UL_DARK).not.toMatch(/dark:data-\[state=active\]:after/);
  });
});

describe("언더라인 ÷ 트랙 ≥3:1, 글자 ≥4.5:1 (페이지 #0e1116·시트 #191c22)", () => {
  for (const [name, surface] of [["#0e1116", [14, 17, 22]], ["#191c22", [25, 28, 34]]] as const) {
    it(name, () => {
      const track = over(FG, 0.04, [...surface]);
      const cell = over(FG, 0.1, track);
      expect(ratio(BRAND, track)).toBeGreaterThanOrEqual(3);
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
  it("언더라인 이동 320ms, 전부 prefers-reduced-motion: no-preference 안", () => {
    expect(block).toContain("translate 320ms cubic-bezier(0.34, 1.3, 0.64, 1)");
    expect(block.slice(0, block.indexOf(".seg-press"))).toContain("prefers-reduced-motion: no-preference");
  });
  it("transition: all·will-change 없음", () => {
    expect(block).not.toMatch(/transition:\s*all/);
    expect(block).not.toContain("will-change");
  });
});

describe("InlineSelector 배선", () => {
  const s = read(C + "layout/ui/inline-selector.tsx");
  it("누름 클래스·이동 언더라인 훅·글자 pop(WAAPI 240ms)", () => {
    expect(s).toContain("SEGMENT_PRESS");
    expect(s).toContain("useSegmentUnderline");
    expect(s).toContain("data-slot=\"underline\"");
    expect(s).toContain("240");
    expect(s).toContain("2.6 1");
    expect(s).toContain("prefers-reduced-motion: reduce");
    expect(s).not.toContain("active:scale-[0.96]");
  });
  it("기본·fullWidth 두 경로 모두 언더라인", () => {
    expect(s.split("<SegmentUnderline").length - 1).toBe(2);
  });
});

describe("그 밖의 세그먼트 4곳 — 정적 언더라인 + 누름 공용 클래스", () => {
  const files = [
    C + "views/activity/asset-report-view.tsx",
    C + "layout/ui/prompt-preview-dialog.tsx",
    C + "views/activity/grow-pick-panel.tsx",
  ];
  it("SEGMENT_UL_DARK·SEGMENT_PRESS 사용", () => {
    for (const f of files) {
      expect(read(f), f).toContain("SEGMENT_UL_DARK");
      expect(read(f), f).toContain("SEGMENT_PRESS");
    }
    expect(read("components/ui/tabs.tsx")).toContain("SEGMENT_TABS_UL_DARK");
  });
});

describe("소형(<32px) 칸 언더라인은 글자와 ≥3px 간격(하단 오프셋 2px)", () => {
  const s2 = read(C + "layout/ui/inline-selector.tsx");
  it("칸 높이 32 미만이면 하단 오프셋 2, 아니면 5", () => {
    expect(s2).toContain("b.offsetHeight < 32 ? 2 : 5");
  });
});

describe("라이트 언더라인 대 트랙 ≥3:1 (페이지 배경·시트 흰 면)", () => {
  const MUTED = [217, 217, 217]; // --muted oklch(.88 0 0)
  for (const [name, surface] of [["페이지", [244, 245, 247]], ["시트", [255, 255, 255]]] as const) {
    it(name, () => {
      const track = over(MUTED, 0.6, [...surface]); // bg-muted/60
      expect(ratio(BRAND, track)).toBeGreaterThanOrEqual(3);
    });
  }
  it("선택 pop은 글자 span에만, 언더라인은 hidden 클래스 없음", () => {
    const s = read(C + "layout/ui/inline-selector.tsx");
    expect(s).toContain('data-slot="label"');
    expect(s).not.toContain("bg-brand dark:block");
  });
});
