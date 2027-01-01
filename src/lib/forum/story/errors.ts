// 이야기 쓰기 오류 — 코드는 화면 문구로 매핑하고, 걸린 낱말·입력 값은 응답에 되돌리지 않는다.
export type StoryErrorCode =
  | "schema" | "signature" | "stale" | "text-rule" | "write-off" | "write-paused" | "preview" | "deadman" | "not-found" | "forbidden" | "duplicate" | "busy" | "store"
  | "limit-day-post" | "limit-hour-post" | "limit-day-comment" | "limit-day-report" | "limit-key-report" | "comments-full" | "own-report" | "l3-reject" | "l3-error" | "nick";

export class StoryError extends Error {
  constructor(public code: StoryErrorCode, public status: number, /** 걸린 문장 위치·이유 코드(본문 0) */ public detail?: { why?: string; at?: { i: number; why: string }[] }) {
    super(code);
  }
}
/** 응답 코드 → 화면 문구(spec 2.1). text-rule은 호출 화면이 L1 사유 문구를 쓴다 */
export function codeMessage(code: string): string {
  if (["preview", "write-off", "write-paused", "deadman"].includes(code)) return "글쓰기는 잠시 쉬고 있어요";
  if (code.startsWith("limit-")) return "지금은 글이 많아 잠시 뒤에 올릴 수 있어요";
  if (code === "nick") return "이 닉네임은 이야기에서 쓸 수 없어요. 닉네임을 바꿔 주세요";
  if (code === "l3-reject") return "이 표현은 올릴 수 없어요. 고쳐서 다시 올려 주세요";
  if (code === "l3-error") return "지금은 글을 확인할 수 없어요. 쓰던 내용은 남아 있어요";
  return "올리지 못했어요. 쓰던 내용은 남아 있어요";
}
