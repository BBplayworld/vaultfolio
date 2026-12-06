import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// 5.243 #527 — 주의 글자 단일 토큰: forms 아래 amber/orange 글자 클래스 0 + 같은 의미 앱 전체분도 warningText
const C = "src/app/(main)/_components/";
const rd = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");
const BAD = /text-(amber-(500|600|700)|orange-(600|800))\b/;
const ICON = /AlertTriangle|ShieldAlert|<svg|Icon\b/;

describe("warningText 단일 토큰", () => {
  it("forms 아래 주의 글자 클래스 0(아이콘 줄 제외)", () => {
    const out = execSync(`git grep -nE "text-(amber-(500|600|700)|orange-(600|800))" -- "${C}forms" || true`, { encoding: "utf8" });
    const bad = out.split("\n").filter((l) => l && !l.includes("__tests__") && !ICON.test(l));
    expect(bad).toEqual([]);
  });
  const APP = [
    "functions/cloud-sync/cloud-sync-connect-dialog.tsx", "functions/cloud-sync/cloud-sync-menu-entry.tsx",
    "pwa/pwa-lock-screen.tsx", "pwa/in-app-external-guide.tsx", "pwa/pwa-install-guide-content.tsx",
    "views/activity/profit-chart.tsx", "views/detail/tabs/stock-tab.tsx", "views/detail/xray/stock-xray-view.tsx",
  ];
  it("앱 전체 동일 의미분도 warningText(아이콘 줄 제외)", () => {
    for (const f of APP) {
      const lines = rd(C + f).split("\n").filter((l) => BAD.test(l) && !ICON.test(l));
      expect(lines, f).toEqual([]);
      expect(rd(C + f), f).toContain("ASSET_THEME.warningText");
    }
  });
  it("인식 실패 제목은 warningText(orange-800 폐기)", () => {
    const s = rd(C + "forms/asset-update/screenshot/screenshot-fail-notice.tsx");
    expect(s).toContain("ASSET_THEME.warningText");
    expect(s).not.toContain("orange-800");
  });
  it("예외 유지: 아이콘·테두리·in-app-browser-gate", () => {
    expect(rd(C + "pwa/in-app-browser-gate.tsx")).toContain("text-amber-600 dark:text-amber-400");
    expect(rd(C + "views/detail/tabs/stock-tab.tsx")).toContain("border-amber-600");
  });
});
