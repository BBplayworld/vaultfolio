// 5.239 #518 — (1) 선택 하단 파란 줄(#516 C안 언더라인) 앱 전체 제거, 선택 면·누름·라벨 팝은 유지 (2) 홈 도넛 위 세그먼트(전체·금융자산·부동산·부채) 제거
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as theme from "../theme";

const SRC = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(SRC, rel), "utf8");
const C = "app/(main)/_components/";
const T = theme as unknown as Record<string, string | undefined>;

describe("언더라인 제거", () => {
  it("토큰·전용 CSS·전용 코드 없음", () => {
    expect(T.SEGMENT_UL_DARK).toBeUndefined();
    expect(T.SEGMENT_TABS_UL_DARK).toBeUndefined();
    expect(read("app/globals.css")).not.toContain(".seg-ul");
    const sel = read(C + "layout/ui/inline-selector.tsx");
    for (const w of ["SegmentUnderline", "useSegmentUnderline", 'data-slot="underline"', "2.6 1", "offsetHeight < 32"]) expect(sel, w).not.toContain(w);
    for (const f of ["views/activity/asset-report-view.tsx", "layout/ui/prompt-preview-dialog.tsx", "views/activity/grow-pick-panel.tsx", "../../components/ui/tabs.tsx"]) {
      expect(read(f.startsWith("..") ? f.slice(6) : C + f), f).not.toMatch(/SEGMENT_(TABS_)?UL_DARK/);
    }
  });
  it("선택 면·누름(.seg-press)·글자 pop은 유지", () => {
    expect(T.SEGMENT_ON_DARK).toContain("dark:bg-foreground/10");
    expect(read("app/globals.css")).toContain(".seg-press");
    const sel = read(C + "layout/ui/inline-selector.tsx");
    expect(sel).toContain("SEGMENT_PRESS");
    expect(sel).toContain('data-slot="label"');
    expect(sel).toContain("scale(1.1)");
  });
});

describe("홈 도넛 위 텍스트 메뉴(전체·금융자산·부동산·부채) UI 제거, 필터 동작·상태는 유지", () => {
  const d = read(C + "views/home/dashboard.tsx");
  it("메뉴 UI(자산 분포 필터 InlineSelector)·visibleTabs prop 없음, 필터 상태·패널은 그대로", () => {
    expect(d).not.toContain("자산 분포 필터");
    expect(d).not.toMatch(/visibleTabs(\.length|=\{)/);
    expect(d).toContain("activeDetailTab");
    expect(d).toContain("home-alloc-financial");
    expect(d).toContain("useDashboardTabs");
    expect(d).toMatch(/onSegmentClick=\{handleSegmentClick\}/);
  });
  it("stagger 순서는 남은 카드 기준 1~3(도넛 1·세부 분포 2·팁 3)", () => {
    const orders = [...d.matchAll(/staggerAt\(\w+, (\d+)\)/g)].map((m) => Number(m[1]));
    expect(orders.sort()).toEqual([2, 3]);
    expect(d).toMatch(/stagger=\{staggerIn \? 1 : undefined\}/);
  });
  it("저장 키 사용 0(필터 상태는 useState 메모리뿐)", () => {
    expect(d).not.toMatch(/localStorage|sessionStorage/);
  });
  it("중앙 순자산 라벨 = button '전체 보기', 40×40 이상, 이미 전체면 무동작, 금액 scale 없음(tap-row)", () => {
    expect(d).toContain('aria-label="전체 보기"');
    expect(d).toContain('data-testid="donut-center-all"');
    expect(d).toMatch(/min-h-10 min-w-10/);
    expect(d).toMatch(/isAll\) return|if \(isAll\)|if \(!isAll\)/);
    const btn = d.slice(d.indexOf('data-testid="donut-center-all"') - 400, d.indexOf('data-testid="donut-center-all"') + 400);
    expect(btn).toContain("tap-row");
    expect(btn).not.toMatch(/tap tap-|scale-/);
  });
});
