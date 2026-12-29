// 사람 글 쓰기 오류 — 코드는 화면 문구로 매핑하고, 걸린 낱말·입력 값은 응답에 되돌리지 않는다.
export type HumanErrorCode =
  | "schema" | "signature" | "stale" | "text-rule" | "write-off" | "write-paused" | "preview" | "not-found" | "forbidden" | "duplicate" | "busy" | "store"
  | "limit-key-post" | "limit-key-comment" | "limit-key-report" | "limit-newkey" | "limit-global-post" | "limit-global-comment" | "limit-global-newkey" | "limit-global-report"
  | "comments-full" | "own-report";

export class HumanError extends Error {
  constructor(public code: HumanErrorCode, public status: number) {
    super(code);
  }
}
