// 5.280 R2 — 단계 전환 직후 연타 가드: 0·150·300ms에는 진행 불가, 700ms 뒤 가능. 쓰기 시트가 가드를 쓴다(소스 단언)
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { STEP_LOCK_MS, SUBMIT_LOCK_MS, createStepGuard, lockMsFor } from "../step-guard";

describe("step guard", () => {
  it.each([0, 5, 150, 300, 450, 699])("단계 진입 %dms 뒤 진행 버튼은 무반응", (ms) => {
    let t = 1000; const g = createStepGuard(STEP_LOCK_MS, () => t);
    g.enter(); t += ms;
    expect(g.open()).toBe(false);
  });
  it("700ms 뒤에는 열리고, 다음 단계 진입 때 다시 잠긴다", () => {
    let t = 1000; const g = createStepGuard(STEP_LOCK_MS, () => t);
    g.enter(); t += 700; expect(g.open()).toBe(true);
    g.enter(); expect(g.open()).toBe(false);
  });
  it("1단계에서 0·150·300·450ms 연타: 2단계로 1번만 넘어가고 올리기(POST) 0건", () => {
    let t = 1000; const g = createStepGuard(STEP_LOCK_MS, () => t);
    let step = 1, posts = 0; g.enter();
    t += 800; // 2단계에서 충분히 머문 뒤 연타 시작
    for (const dt of [0, 150, 150, 150]) {
      t += dt;
      if (!g.open()) continue;
      if (step === 1) { step = 2; g.enter(); } else if (step === 2) posts += 1;
    }
    expect(step).toBe(2);
    expect(posts).toBe(0);
  });
  it.each([[300, 3], [450, 3], [450, 4], [150, 4]])("2단계 %dms 간격 %d연타: 3단계 유지·POST 0, 1500ms 뒤 올리기 가능", (gap, n) => {
    let t = 1000; const g = createStepGuard(STEP_LOCK_MS, () => t);
    let step = 2, posts = 0; g.enter(lockMsFor(2)); t += 800;
    for (let i = 0; i < n; i++) {
      if (i > 0) t += gap;
      if (!g.open()) continue;
      if (step === 2) { step = 3; g.enter(lockMsFor(3)); } else posts += 1;
    }
    expect(step).toBe(3);
    expect(posts).toBe(0);
    t += SUBMIT_LOCK_MS; expect(g.open()).toBe(true);
  });
  it("쓰기 시트: 다음·올리기 모두 가드를 거치고 locked 동안 비활성(요청 0)", () => {
    const s = readFileSync(path.resolve(__dirname, "../story-write-sheet.tsx"), "utf8");
    expect(s.match(/guard\.current\.open\(\)/g)).toHaveLength(2);
    expect(s).toMatch(/data-testid="write-submit"[^>]*disabled=\{busy \|\| paused \|\| locked \|\| !nickOk \|\| qtyBlock\}/);
    expect(s).toMatch(/data-testid="write-next"[^>]*disabled=\{busy \|\| locked/);
  });
});
