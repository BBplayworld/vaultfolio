// 앱 잠금 PIN 설정 2회 입력 확인(#493) — 저장 방식·키·검증(app-lock.ts)은 건드리지 않는 순수 판정.
export const PIN_MISMATCH_MESSAGE = "PIN이 일치하지 않습니다. 처음부터 다시 입력해 주세요.";
export const PIN_CONFIRM_DESC = "같은 PIN을 한 번 더 입력해 주세요.";

export type PinConfirmStep =
  | { kind: "ask-again"; first: string } // 첫 입력 완료 → 한 번 더 입력
  | { kind: "save"; pin: string } // 두 번 일치 → 저장
  | { kind: "mismatch" }; // 불일치 → 처음부터

/** first가 null이면 첫 입력 단계. 4자리가 아니면 호출하지 않는다(버튼 비활성) */
export function resolvePinConfirm(first: string | null, entered: string): PinConfirmStep {
  if (first === null) return { kind: "ask-again", first: entered };
  return first === entered ? { kind: "save", pin: entered } : { kind: "mismatch" };
}
