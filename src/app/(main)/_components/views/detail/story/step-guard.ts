// 쓰기 시트 단계 전환 가드(5.280 R2) — 단계가 바뀐 직후 같은 자리의 다음 버튼(다음 → 올리기)을 연타로 누르는 사고를 막는다.
// 단계 진입 후 STEP_LOCK_MS 동안은 모든 단계의 진행 버튼이 무반응이다(한 곳의 가드).
export const STEP_LOCK_MS = 700;
/** 3단계(미리보기) 진입 후 `올리기` 잠금 — 연타가 길어도 미리보기를 못 본 채 올라가지 않게 더 길게 */
export const SUBMIT_LOCK_MS = 1500;
export const lockMsFor = (step: number): number => (step === 3 ? SUBMIT_LOCK_MS : STEP_LOCK_MS);
export function createStepGuard(lockMs = STEP_LOCK_MS, clock: () => number = Date.now) {
  let until = 0;
  return {
    /** 단계가 바뀔 때마다 호출 */
    enter: (ms: number = lockMs) => { until = clock() + ms; },
    /** 진행 버튼을 눌러도 되는지 */
    open: () => clock() >= until,
    remaining: () => Math.max(0, until - clock()),
  };
}
