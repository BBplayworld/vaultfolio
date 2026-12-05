import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

// 5.220 ui-review: AlertDialog가 동기화 Dialog(10001/10002) 위에 떠야 하고, 잠금 화면은 넘칠 때 위가 잘리지 않아야 한다.
describe("5.220 ui-review", () => {
  it("AlertDialog overlay·content z-index가 Dialog보다 높고 잠금 화면(10200)보다 낮다", () => {
    const s = readFileSync("src/components/ui/alert-dialog.tsx", "utf8");
    expect(s).toContain("z-[10003]");
    expect(s).toContain("z-[10004]");
    expect(s).not.toMatch(/\bz-50\b/);
  });
  it("잠금 화면은 justify-center 대신 my-auto 안전 정렬, 오류 슬롯 shrink-0", () => {
    const s = readFileSync("src/app/(main)/_components/pwa/pwa-lock-screen.tsx", "utf8");
    expect(s).not.toContain("justify-center gap-8");
    expect(s).toContain("my-auto");
    expect(s).toMatch(/data-testid="lock-error" className="[^"]*shrink-0/);
  });
});
