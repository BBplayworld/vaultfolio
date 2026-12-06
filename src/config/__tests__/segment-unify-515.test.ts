// 5.238 #515 — 세그먼트 컨트롤 다크 통일: SEGMENT_* 토큰 단일 출처, #513 레이어 한정 radiogroup CSS 흡수, 선택 ring 대비 ≥3:1
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as theme from "../theme";

const SRC = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(SRC, rel), "utf8");
const C = "app/(main)/_components/";

const lin = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const lum = (c: number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const over = (fg: number[], a: number, bg: number[]) => fg.map((v, i) => v * a + bg[i] * (1 - a));
const FG = [242, 243, 246]; // --foreground(다크)
const BRAND = [91, 111, 191]; // --brand #5b6fbf

const T = theme as unknown as Record<string, string>;

describe("SEGMENT_* 토큰", () => {
  it("theme.ts가 트랙·선택 토큰을 export하고 신규 hex가 없다", () => {
    for (const k of ["SEGMENT_TRACK_DARK", "SEGMENT_ON_FILL_DARK", "SEGMENT_ON_DARK", "SEGMENT_TABS_ON_DARK"]) expect(typeof T[k]).toBe("string");
    for (const k of ["SEGMENT_TRACK_DARK", "SEGMENT_ON_DARK"]) expect(T[k]).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
  it("트랙 = foreground 4% + ring 10%, 선택 = brand 12% 면 + brand ring", () => {
    expect(T.SEGMENT_TRACK_DARK).toContain("dark:bg-foreground/[0.04]");
    expect(T.SEGMENT_TRACK_DARK).toContain("rgb(255_255_255/.10)");
    expect(T.SEGMENT_ON_FILL_DARK).toBe("dark:bg-brand/12");
    expect(T.SEGMENT_ON_DARK).toContain("dark:bg-brand/12");
    expect(T.SEGMENT_ON_DARK).toContain("var(--brand)");
  });
});

describe("선택 ring 대 트랙 대비 ≥3:1 (면 #191c22·#0e1116)", () => {
  const m = /var\(--brand\)(?:_(\d+)%)?/.exec(T.SEGMENT_ON_DARK ?? "");
  const pct = m && m[1] ? Number(m[1]) / 100 : 1;
  for (const [name, surface] of [["#191c22", [25, 28, 34]], ["#0e1116", [14, 17, 22]]] as const) {
    it(`${name} 위`, () => {
      const track = over(FG, 0.04, [...surface]);
      const cell = over(BRAND, 0.12, track);
      const ring = over(BRAND, pct, cell);
      expect(ratio(ring, track)).toBeGreaterThanOrEqual(3);
      expect(ratio(FG, cell)).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe("사용처 배선·회색 선택 칸 0", () => {
  const files = [
    C + "layout/ui/inline-selector.tsx",
    C + "views/activity/asset-report-view.tsx",
    C + "layout/ui/prompt-preview-dialog.tsx",
    C + "views/activity/grow-pick-panel.tsx",
    "components/ui/tabs.tsx",
  ];
  it("세그먼트 사용 5개 파일이 SEGMENT 토큰을 쓴다", () => {
    for (const f of files) expect(read(f), f).toContain("SEGMENT_");
  });
  it("다크 회색 선택 칸(foreground/15·ring-foreground/50·muted/40·muted/50 트랙)이 세그먼트 파일에 없다", () => {
    for (const f of files) {
      const s = read(f);
      expect(s, f).not.toContain("dark:bg-foreground/15");
      expect(s, f).not.toContain("ring-foreground/50");
      expect(s, f).not.toMatch(/dark:bg-muted\/(40|50)/);
    }
  });
  it("globals.css에 [role=radiogroup] 레이어 한정 규칙 0", () => {
    expect(read("app/globals.css")).not.toContain("[role=radiogroup]");
  });
  it("GrowKindTabs 선택 칸 다크 = brand 12% (링 없음)", () => {
    expect(read(C + "views/activity/grow-pick-panel.tsx")).toContain("SEGMENT_ON_FILL_DARK");
  });
});
