// 5.280 R2 — 단계 전환 직후 연타 가드: 0·150·300ms에는 진행 불가, 700ms 뒤 가능. 쓰기 시트가 가드를 쓴다(소스 단언)
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { STEP_LOCK_MS, createStepGuard } from "../step-guard";

describe("step guard", () => {
  it.each([0, 5, 150, 300, 699])("단계 진입 %dms 뒤 진행 버튼은 무반응", (ms) => {
    let t = 1000; const g = createStepGuard(STEP_LOCK_MS, () => t);
    g.enter(); t += ms;
    expect(g.open()).toBe(false);
  });
  it("700ms 뒤에는 열리고, 다음 단계 진입 때 다시 잠긴다", () => {
    let t = 1000; const g = createStepGuard(STEP_LOCK_MS, () => t);
    g.enter(); t += 700; expect(g.open()).toBe(true);
    g.enter(); expect(g.open()).toBe(false);
  });
  it("쓰기 시트: 다음·올리기 모두 가드를 거치고 locked 동안 비활성(요청 0)", () => {
    const s = readFileSync(path.resolve(__dirname, "../story-write-sheet.tsx"), "utf8");
    expect(s.match(/guard\.current\.open\(\)/g)).toHaveLength(2);
    expect(s).toMatch(/data-testid="write-submit"[^>]*disabled=\{busy \|\| paused \|\| locked\}/);
    expect(s).toMatch(/data-testid="write-next"[^>]*disabled=\{busy \|\| locked/);
  });
});
