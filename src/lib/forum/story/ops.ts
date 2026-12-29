// 이야기 운영 상태(5.280) — 코드 상수 + env. 비밀값 0.
// 이름공간: preview·로컬 = pv(샌드박스), production = audience public이면 u / team이면 `?audit=1` 요청만 audit(그 밖 write-off·paused).
import { FORUM_AUDIENCE, FORUM_AUDIT_UNTIL, FORUM_HIDDEN_POST_IDS, FORUM_RESTORED_POST_IDS, FORUM_WRITE_ON, FORUM_WRITE_RESUME_AFTER, FORUM_WRITE_UNTIL } from "@/config/forum-ops";
import type { Ns } from "./constants";

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/;
/** ISO(오프셋 포함) 시각이 지금보다 뒤면 true. 없음·형식 오류·경과는 false */
export function untilValid(until: string | null, now: number): boolean {
  if (!until || !ISO.test(until)) return false;
  const t = Date.parse(until);
  return Number.isFinite(t) && now < t;
}

/** 순수 판정(테스트용) — WRITE_ON=false가 항상 우선, 기한 누락·형식 오류·경과는 정지, env off 우선 */
export function writeAllowed(a: { on: boolean; until: string | null; now: number; envOff?: boolean }): boolean {
  if (a.envOff || !a.on) return false;
  return untilValid(a.until, a.now);
}

export type NsResolution = { ns: Ns } | { closed: "write-off" | "not-found" };
/** 요청이 어느 이름공간을 쓰는지 — 순수 함수(env·상수는 인자). 공개 이름공간 u는 audience=public일 때만 열린다 */
export function resolveNs(a: { vercelEnv: string | undefined; audience: "team" | "public"; auditUntil: string | null; auditRequested: boolean; now: number }): NsResolution {
  if (a.vercelEnv !== "production") return { ns: "pv" };
  if (a.auditRequested) {
    return a.audience === "team" && untilValid(a.auditUntil, a.now) ? { ns: "audit" } : { closed: "not-found" };
  }
  return a.audience === "public" ? { ns: "u" } : { closed: "write-off" };
}
export function currentNs(auditRequested: boolean, now: number = Date.now()): NsResolution {
  return resolveNs({ vercelEnv: process.env.VERCEL_ENV, audience: FORUM_AUDIENCE, auditUntil: FORUM_AUDIT_UNTIL, auditRequested, now });
}
export const writeSwitchOn = (now: number = Date.now()): boolean =>
  writeAllowed({ on: FORUM_WRITE_ON, until: FORUM_WRITE_UNTIL, now, envOff: process.env.FORUM_WRITE_ENABLED === "off" });
/** 데드맨만 지났는지(응답 코드 구분용) */
export const deadmanExpired = (now: number = Date.now()): boolean => FORUM_WRITE_ON && !untilValid(FORUM_WRITE_UNTIL, now);
export const hiddenIds = (): ReadonlySet<string> => new Set(FORUM_HIDDEN_POST_IDS);
export const restoredIds = (): ReadonlySet<string> => new Set(FORUM_RESTORED_POST_IDS);
export const writeResumeAfter = (): string | null => FORUM_WRITE_RESUME_AFTER;
