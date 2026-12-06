// 5.238 #515 — Button secondary 다크 전역 고스트화, 상단 더보기·설치 고스트(brand는 인증카드 1개), #513 button.bg-secondary CSS 흡수, 고스트 대비
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as theme from "../theme";

const SRC = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(SRC, "..", rel), "utf8");
const C = "app/(main)/_components/";

const lin = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const lum = (c: number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const over = (fg: number[], a: number, bg: number[]) => fg.map((v, i) => v * a + bg[i] * (1 - a));
const WHITE = [255, 255, 255];
const FG = [242, 243, 246];
const T = theme as unknown as Record<string, string>;

describe("Button secondary 다크 = 고스트(전역)", () => {
  const btn = read("components/ui/button.tsx");
  it("라이트 클래스 불변(bg-secondary hover:bg-secondary/80) + 다크 LAYER_GHOST_DARK 토큰", () => {
    expect(btn).toContain("`bg-secondary text-secondary-foreground hover:bg-secondary/80");
    expect(btn).toContain("LAYER_GHOST_DARK");
  });
  it("토큰 값 = #513 레이어 규칙과 같다(투명 · ring 12% · hover/active white 8%)", () => {
    expect(T.LAYER_GHOST_DARK).toBe("dark:bg-transparent dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/.12)] dark:hover:bg-white/8 dark:active:bg-white/8");
  });
  it("globals.css에 button.bg-secondary 레이어 한정 규칙 0", () => {
    expect(read("app/globals.css")).not.toContain("button.bg-secondary");
  });
});

describe("상단 더보기·설치 = 고스트, brand는 인증카드 1개", () => {
  it("HEADER_ENTRY_BTN_GHOST 존재, 라이트 bg-secondary, 다크 HEADER_GHOST_DARK", () => {
    const m = read(C + "header-menu/menu-styles.ts");
    expect(m).toContain("HEADER_ENTRY_BTN_GHOST");
    expect(m).toContain("bg-secondary");
    expect(m).toContain("HEADER_GHOST_DARK");
    expect(m).toContain("HEADER_ENTRY_BTN_BRAND");
  });
  it("MoreButton·PwaInstallButton: 고스트 사용, MAIN_PALETTE·text-white·style 제거, aria-label 유지", () => {
    const top = read(C + "header-menu/top-bar.tsx");
    const pwa = read(C + "pwa/pwa-install-button.tsx");
    expect(top).toContain("HEADER_ENTRY_BTN_GHOST");
    expect(top).not.toContain("MAIN_PALETTE[11]");
    expect(pwa).toContain("HEADER_ENTRY_BTN_GHOST");
    expect(pwa).not.toContain("MAIN_PALETTE");
    expect(pwa).toContain('aria-label="앱 설치"');
    expect(pwa).toContain("max-[358px]:hidden");
    expect(top).toContain('aria-label="더보기"');
  });
});

describe("상단 고스트 대비(다크 배경 #0e1116·#000) — 경계 ring ≥3:1, 아이콘 ≥3:1, 보정값", () => {
  const ringA = Number(/rgb\(255_255_255\/\.(\d+)\)/.exec(T.HEADER_GHOST_DARK ?? "")?.[1] ?? "0") / 100;
  const faceA = Number(/dark:bg-white\/\[?0?\.?(\d+)\]?/.exec(T.HEADER_GHOST_DARK ?? "")?.[1] ?? "0");
  for (const [name, bg] of [["#0e1116", [14, 17, 22]], ["#000000", [0, 0, 0]]] as const) {
    it(`${name}: ring 대 배경 ≥3:1`, () => {
      expect(ringA).toBeGreaterThan(0.12); // 12%는 1.3:1이라 미달 → 보정
      expect(ratio(over(WHITE, ringA, [...bg]), [...bg])).toBeGreaterThanOrEqual(3);
    });
    it(`${name}: 아이콘(foreground) 대 면 ≥3:1`, () => {
      const face = over(WHITE, faceA > 1 ? faceA / 100 : 0.06, [...bg]);
      expect(ratio(FG, face)).toBeGreaterThanOrEqual(3);
    });
  }
  it("신규 hex 0", () => {
    expect(T.HEADER_GHOST_DARK ?? "").not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
});

describe("직접 bg-secondary 버튼 역할 = 고스트(분류표 '고스트' 행)", () => {
  const rows: [string, string][] = [
    ["views/activity/dividend-chart.tsx", "LAYER_GHOST_DARK"],
    ["views/invest/invest-view.tsx", "LAYER_GHOST_DARK"],
    ["views/invest/year-table.tsx", "LAYER_GHOST_DARK"],
    ["views/invest/rise-list.tsx", "LAYER_GHOST_DARK"],
    ["views/invest/period-card.tsx", "LAYER_GHOST_DARK"],
    ["views/invest/three-view.tsx", "LAYER_GHOST_DARK"],
  ];
  it.each(rows)("%s", (f, tok) => {
    expect(read(C + f)).toContain(tok);
  });
});

describe("레이어 안 Button secondary는 #513 값 유지(CEO 조건 ②, 1회차 qa FAIL 수정)", () => {
  // cn()이 뒤의 LAYER_ACTION_DARK(foreground 4%·ring 6%)로 고스트 클래스를 덮어 #513(투명+ring 12%)과 달라졌다 → secondary 버튼에서 제거
  it.each(["functions/cloud-sync/cloud-sync-menu-entry.tsx", "forms/trade/trade-input.tsx"])("%s: secondary 버튼에 LAYER_ACTION_DARK 없음", (f) => {
    const lines = read(C + f).split("\n");
    lines.forEach((l, i) => {
      if (!l.includes("LAYER_ACTION_DARK") || l.trimStart().startsWith("import")) return;
      const ctx = lines.slice(Math.max(0, i - 6), i + 1).join(" ");
      expect(/secondary/.test(ctx), `${f}:${i + 1}`).toBe(false);
    });
  });
  it("인증카드 대화상자 아이콘 보조 버튼은 #513 값(고스트 12%)을 유지 — share-menu에 HEADER_GHOST_DARK 없음", () => {
    expect(read(C + "header-menu/share/share-menu.tsx")).not.toContain("HEADER_GHOST_DARK");
  });
});

describe("세그먼트 base 경로 다크 반경 정렬(fullWidth와 동일, 라이트 불변)", () => {
  it("InlineSelector 기본 경로: 트랙 dark:rounded-lg, 칸 dark:rounded-md", () => {
    const s = read(C + "layout/ui/inline-selector.tsx");
    expect(s).toContain("rounded-md dark:rounded-lg bg-muted/60");
    expect(s).toContain("shrink-0 rounded dark:rounded-md transition-colors");
  });
});
