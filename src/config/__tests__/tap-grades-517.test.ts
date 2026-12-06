// 5.238 #517 후속(ui-review §4) — raw button 중 눌리는 면이 작거나 카드형인 곳은 G4(tap-row)가 아니라 G1~G3
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const C = path.resolve(__dirname, "../../app/(main)/_components");
const count = (rel: string, needle: string) => readFileSync(path.join(C, rel), "utf8").split(needle).length - 1;

const G3: [string, number][] = [
  ["header-menu/tool-menu.tsx", 4], ["layout/floating/floating-add-button.tsx", 2], ["forms/trade/trade-input.tsx", 2], ["forms/asset-update/input/crypto-tx-input.tsx", 2],
  ["forms/asset-update/screenshot/crypto-screenshot-import.tsx", 1], ["forms/asset-update/screenshot/stock-screenshot-import.tsx", 1],
  ["forms/asset-update/screenshot/cash-screenshot-import.tsx", 1], ["forms/asset-update/screenshot/loan-screenshot-import.tsx", 1], ["forms/asset-update/relink/relink-entry.tsx", 1],
];
const CTL: [string, number][] = [
  ["views/detail/trades/stock-trades-view.tsx", 1], ["pwa/pwa-install-guide-content.tsx", 1], ["forms/trade/crypto-trade-screenshot-import.tsx", 1], ["forms/trade/trade-screenshot-import.tsx", 1],
  ["forms/asset-update/screenshot/crypto-screenshot-import.tsx", 1], ["forms/asset-update/screenshot/stock-screenshot-import.tsx", 1], ["views/home/dashboard.tsx", 1],
];
const ICON: [string, number][] = [
  ["forms/asset-update/screenshot/holdings-resync-dialog.tsx", 1], ["layout/onboarding/onboarding-wizard/onboarding-wizard-flow.tsx", 1], ["views/home/home-tip-box.tsx", 1],
  ["views/home/dashboard.tsx", 1], ["layout/ui/info-hint.tsx", 1], ["views/invest/invest-view.tsx", 1], ["views/invest/period-card.tsx", 1],
];
const BOX: [string, number][] = [
  ["forms/trade/crypto-trade-screenshot-import.tsx", 1], ["forms/trade/trade-screenshot-import.tsx", 1], ["forms/asset-update/screenshot/crypto-screenshot-import.tsx", 1],
  ["forms/asset-update/screenshot/cash-screenshot-import.tsx", 1], ["forms/asset-update/screenshot/loan-screenshot-import.tsx", 1], ["forms/asset-update/screenshot/stock-screenshot-import.tsx", 1],
];

describe("등급 상향", () => {
  for (const [name, list, cls] of [["G3 카드형", G3, "tap tap-card"], ["G1 칩·토글", CTL, "tap tap-ctl"], ["G1 아이콘", ICON, "tap tap-icon"], ["G1 체크형", BOX, "tap tap-box"]] as const) {
    it(name, () => { for (const [f, n] of list) expect(count(f, cls), `${f} ${cls}`).toBeGreaterThanOrEqual(n); });
  }
  it("G2 상단 뒤로 버튼", () => {
    expect(count("header-menu/top-bar.tsx", "tap tap-btn")).toBeGreaterThanOrEqual(1);
  });
  it("행·텍스트 링크·접기 행은 G4(tap-row) 유지 — welcome-guide 옵션 행", () => {
    expect(count("layout/onboarding/welcome-guide.tsx", "tap-row ${ROW_CLASS}")).toBe(2);
  });
});
