// 5.206 UI 정리 — 클래스 문자열 가드(transition-all 0, tabular-nums, 대비 클래스, 히트영역)
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ASSET_THEME } from "@/config/theme";

const SRC = join(__dirname, "../../../../../..");
const read = (rel: string) => readFileSync(join(SRC, rel), "utf8");
const C = "app/(main)/_components/";

describe("5.206 transition-all 제거", () => {
  it.each([
    [C + "views/detail/xray/stock-xray-view.tsx"],
    [C + "views/activity/dividend-chart.tsx"],
    ["components/ui/progress.tsx"],
    ["config/theme.ts"],
    [C + "forms/asset-update/screenshot/stock-screenshot-import.tsx"],
  ])("%s", (f) => {
    expect(read(f)).not.toMatch(/transition-all/);
  });
});

describe("5.206 tabular-nums·히트영역·대비", () => {
  it("상세 카드 값·row-share는 tabular-nums", () => {
    expect(ASSET_THEME.cardDetailValue).toContain("tabular-nums");
    for (const f of ["cash", "loan", "real-estate", "crypto"]) {
      expect(read(C + `views/detail/tabs/${f}-tab.tsx`)).toMatch(/data-testid="row-share" className="[^"]*tabular-nums/);
    }
  });
  it("히트 40: 프롬프트·실물 추가·뒤로가기", () => {
    expect(read(C + "views/detail/xray/stock-xray-view.tsx")).toMatch(/xray-prompt-open"[\s\S]{0,80}h-10/);
    expect(read(C + "views/detail/tabs/physical-tab.tsx")).toMatch(/physical-add-empty" className="h-10"/);
    expect(read(C + "header-menu/top-bar.tsx")).toMatch(/top-bar-back"[\s\S]{0,300}min-h-10/);
  });
  it("라이트 대비: 해시태그 칩 indigo-700, 세금 월 라벨 foreground/70", () => {
    expect(read(C + "views/detail/xray/stock-xray-view.tsx")).toContain("text-indigo-700 dark:text-primary");
    expect(read(C + "views/tax/tax-calendar-view.tsx")).toContain('"text-foreground/70"');
  });
  it("X-Ray 축 줄은 CategoryScrollRow, 컬러 이모지 0", () => {
    const s = read(C + "views/detail/xray/stock-xray-view.tsx");
    expect(s).toContain("CategoryScrollRow");
    expect(s).not.toMatch(/[🎯🏷📊📈🌏💵📋]/u);
  });
});

describe("5.206 QA 수정 가드", () => {
  it("D-1 주식 범례 1열 변경 없음(#343), D-2 현재월 badgeText, D-3 캡션 점 부착·nowrap", () => {
    expect(read(C + "views/detail/tabs/stock-tab.tsx")).not.toContain("max-[360px]:grid-cols-1");
    expect(read(C + "views/tax/tax-calendar-view.tsx")).toContain("ASSET_THEME.primary.badgeText");
    const pb = read(C + "views/activity/period-bars.tsx");
    expect(pb).toContain('whitespace-nowrap">높이 = 순자산');
    expect(pb).not.toMatch(/ · 숫자 = /);
  });
});
