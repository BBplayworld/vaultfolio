import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// 5.243 #527 — 색 의미 정리 후속(글자색 클래스만)
const rd = (p: string) => readFileSync(path.join(process.cwd(), "src/app", p), "utf8");
const M = "(main)/_components/";

describe("5.243 색 후속", () => {
  it("인식 실패 제목은 주황 800/dark 400", () => {
    const s = rd(M + "forms/asset-update/screenshot/screenshot-fail-notice.tsx");
    expect(s).toContain("text-sm font-semibold text-orange-800 dark:text-orange-400");
  });
  it("국내 배지 글자는 badgeText 토큰", () => {
    expect(rd(M + "forms/trade/stock-target-picker.tsx")).toContain("ASSET_THEME.primary.badgeText");
    expect(rd(M + "forms/trade/trade-input.tsx")).toMatch(/bg-primary\/10 px-1\.5 py-0\.5 font-medium \$\{ASSET_THEME\.primary\.badgeText\}/);
    expect(rd(M + "forms/asset-update/input/real-estate-input.tsx")).toContain('"bg-primary/10 text-indigo-700 dark:text-primary"');
    expect(rd(M + "forms/asset-update/input/real-estate-input.tsx")).toContain('"bg-primary/15 text-indigo-700 dark:text-primary"');
  });
  it("경고성 글자는 warningText(orange-600 잔존 없음)", () => {
    for (const p of ["header-menu/tool-menu.tsx", "header-menu/notify-section.tsx", "views/activity/settlement-view.tsx"]) {
      expect(rd(M + p), p).not.toContain("text-orange-600");
    }
    expect(rd("ratio/ratio-preview.tsx")).not.toContain("text-orange-600");
    for (const p of ["header-menu/tool-menu.tsx", "header-menu/notify-section.tsx", "views/activity/settlement-view.tsx"]) {
      expect(rd(M + p), p).toContain("ASSET_THEME.warningText");
      if (p !== "header-menu/tool-menu.tsx") expect(rd(M + p), p).not.toContain("ASSET_THEME.importantText"); // tool-menu PIN 라벨은 기존 importantText
    }
    expect(rd("ratio/ratio-preview.tsx")).toContain("ASSET_THEME.warningText");
    expect(readFileSync(path.join(process.cwd(), "src/config/theme.ts"), "utf8")).toContain('warningText: "text-amber-800 dark:text-orange-400"');
    expect(rd(M + "header-menu/tool-menu.tsx")).toContain("${ASSET_THEME.warningText} font-medium");
  });
});
