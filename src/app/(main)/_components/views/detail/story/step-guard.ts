// 쓰기 시트 단계 전환 가드(5.280 R2) — 단계가 바뀐 직후 같은 자리의 다음 버튼(다음 → 올리기)을 연타로 누르는 사고를 막는다.
// 단계 진입 후 STEP_LOCK_MS 동안은 모든 단계의 진행 버튼이 무반응이다(한 곳의 가드).
export const STEP_LOCK_MS = 700;
export function createStepGuard(lockMs = STEP_LOCK_MS, clock: () => number = Date.now) {
  let until = 0;
  return {
    /** 단계가 바뀔 때마다 호출 */
    enter: () => { until = clock() + lockMs; },
    /** 진행 버튼을 눌러도 되는지 */
    open: () => clock() >= until,
    remaining: () => Math.max(0, until - clock()),
  };
}
