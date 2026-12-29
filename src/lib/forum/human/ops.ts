// 사람 글 운영 상태(5.279) — 코드 상수 + env. 비밀값 0. 쓰기는 env FORUM_WRITE_ENABLED!=off ∧ FORUM_WRITE_ON ∧ now<FORUM_WRITE_UNTIL(A9) ∧ 자동 정지 아님일 때만. 읽기는 영향 0.
import { FORUM_HIDDEN_POST_IDS, FORUM_RESTORED_POST_IDS, FORUM_WRITE_ON, FORUM_WRITE_RESUME_AFTER, FORUM_WRITE_UNTIL } from "@/config/forum-ops";

const ISO_KST = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/;

/** 순수 판정(테스트용) — WRITE_ON=false가 항상 우선, until 누락·형식 오류·경과는 정지 */
export function writeAllowed(a: { on: boolean; until: string | null; now: number; envOff?: boolean }): boolean {
  if (a.envOff || !a.on) return false;
  if (!a.until || !ISO_KST.test(a.until)) return false;
  const t = Date.parse(a.until);
  return Number.isFinite(t) && a.now < t;
}
export const writeSwitchOn = (now: number = Date.now()): boolean =>
  writeAllowed({ on: FORUM_WRITE_ON, until: FORUM_WRITE_UNTIL, now, envOff: process.env.FORUM_WRITE_ENABLED === "off" });
export const hiddenIds = (): ReadonlySet<string> => new Set(FORUM_HIDDEN_POST_IDS);
export const restoredIds = (): ReadonlySet<string> => new Set(FORUM_RESTORED_POST_IDS);
export const writeResumeAfter = (): string | null => FORUM_WRITE_RESUME_AFTER;
