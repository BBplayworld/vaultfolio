// 5.238 #513 qa FAIL·ui 수정 — 레이어 안 보조 글자 대비 ≥7:1, 회색 채움 0(고스트), 선택 상태 brand 12%+ring 40%.
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import path from "path";

const ROOT = path.resolve(__dirname, "../../../../../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");
const C = "app/(main)/_components/";

const lin = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const lum = (c: number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const over = (fg: number[], a: number, bg: number[]) => fg.map((v, i) => v * a + bg[i] * (1 - a));

describe("#513 레이어 보조 글자 대비 (측정값)", () => {
  const sheet = [25, 28, 34]; // --card = --popover
  const fgTok = [242, 243, 246]; // --foreground
  const group = over(fgTok, 0.04, sheet); // LAYER_ACTION_DARK 면
  const groupHover = over(fgTok, 0.07, sheet);
  it("그룹 면 위 보조 글자(foreground/70)는 hover 포함 ≥7:1", () => {
    expect(ratio(over(fgTok, 0.7, group), group)).toBeGreaterThanOrEqual(7);
    expect(ratio(over(fgTok, 0.7, groupHover), groupHover)).toBeGreaterThanOrEqual(7);
  });
  it("qa 실측 hover 면 rgb(53,56,61) 위 보조 글자: 70%는 7:1 미달, 80%는 ≥7:1", () => {
    const hov = [53, 56, 61];
    expect(ratio(over(fgTok, 0.7, hov), hov)).toBeLessThan(7);
    expect(ratio(over(fgTok, 0.8, hov), hov)).toBeGreaterThanOrEqual(7);
    expect(read("config/theme.ts")).toContain("dark:hover:[&_.text-muted-foreground]:text-foreground/80");
  });
  it("기존 muted-foreground(#a6abb5)는 그룹 위 7:1 미달 → 레이어 한정 규칙 필요", () => {
    expect(ratio([166, 171, 181], group)).toBeLessThan(7);
  });
  it("LAYER_ACTION_DARK가 그룹 안 .text-muted-foreground를 foreground/70로 올린다(전역 토큰 불변)", () => {
    expect(read("config/theme.ts")).toContain("dark:[&_.text-muted-foreground]:text-foreground/70");
    expect(read("app/globals.css")).toMatch(/\.dark \{[\s\S]*?--muted-foreground: oklch\(0\.74 0\.016 265\)/);
  });
});

describe("#513 레이어 회색 채움 0·선택 상태", () => {
  // #515: button.bg-secondary 레이어 한정 CSS를 Button secondary 다크 클래스(LAYER_GHOST_DARK)로 이관 — 레이어 안·밖 동일, 값 불변
  it("Button secondary = 고스트 토큰(LAYER_GHOST_DARK), globals 레이어 규칙 삭제", () => {
    expect(read("app/globals.css")).not.toContain("button.bg-secondary");
    expect(read("components/ui/button.tsx")).toContain("LAYER_GHOST_DARK");
  });
  // #515: 레이어 한정 radiogroup CSS를 SEGMENT_* 컴포넌트 클래스로 흡수 — 기대값 변경(레이어 안·밖 동일 규약, 선택 ring 대비 3:1 확보를 위해 brand 40%→100%)
  it("세그먼트 = 컴포넌트 클래스(SEGMENT_*)로 레이어 안·밖 동일, globals 레이어 규칙 삭제", () => {
    expect(read("app/globals.css")).not.toContain("[role=radiogroup]");
    const p = read(C + "layout/ui/prompt-preview-dialog.tsx");
    expect(p).toContain("SEGMENT_ON_DARK");
    expect(p).not.toContain("dark:bg-foreground/15");
    expect(read("config/theme.ts")).toContain("dark:bg-foreground/10");
  });
  it("SelectItem focus 다크 = white 7%", () => {
    expect(read("components/ui/select.tsx")).toContain("dark:focus:bg-white/[0.07]");
  });
  it("금액 빠른 칩 히트영역 40px(28px + 위아래 6px)", () => {
    expect(read("components/ui/number-input.tsx")).toContain("after:-inset-y-1.5");
  });
  it("스크린샷 import 선택 행은 ring·박스 없음(5.242 #525 헤어라인 행)", () => {
    for (const f of ["asset-update/screenshot/cash-screenshot-import.tsx", "asset-update/screenshot/crypto-screenshot-import.tsx", "asset-update/screenshot/loan-screenshot-import.tsx", "asset-update/screenshot/stock-screenshot-import.tsx", "trade/trade-screenshot-import.tsx", "trade/crypto-trade-screenshot-import.tsx"]) {
      expect(read(C + "forms/" + f)).not.toContain("dark:ring-1 dark:ring-brand/40");
    }
  });
  it("subCard 리터럴은 design-system에 등재", () => {
    expect(read("../.claude/_knowledge/design-system.md")).toContain("oklch(0.275 0.014 265)");
  });
});
