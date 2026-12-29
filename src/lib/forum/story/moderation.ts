// 신고·자동 숨김·자동 정지 순수 로직(5.280, spec 9절 + CEO A3·A4·②-1) — 저장소·시계 접근 0.
import { AUTOPAUSE_MIN_SAMPLE, DAY_MS, HIDDEN_BODY_PURGE_MS, PRIORITY_HIDDEN_PER_DAY, REPORTS_TO_HIDE } from "./constants";
import type { ClassifierStat, StorySnapshot } from "./types";

/** 서로 다른 인정 신고 3건이 채워진 시각(없으면 null). `rec`는 신고 키마다 1건·인정 시각 오름차순 */
export const autoHiddenAt = (snap: StorySnapshot, id: string): number | null => snap.rec[id]?.[REPORTS_TO_HIDE - 1] ?? null;

export interface OpsSets { hidden: ReadonlySet<string>; restored: ReadonlySet<string> }

/** 운영 복구는 숨김(운영 HIDDEN·자동)보다 우선하고, 복구된 id는 자동 숨김 대상에서 영구 제외한다 */
export function isHidden(snap: StorySnapshot, id: string, now: number, ops: OpsSets): boolean {
  if (ops.restored.has(id)) return false;
  if (ops.hidden.has(id)) return true;
  const at = autoHiddenAt(snap, id);
  return at !== null && at <= now;
}

export const hiddenBodyExpired = (snap: StorySnapshot, id: string, now: number): boolean => {
  const at = autoHiddenAt(snap, id);
  return at !== null && now - at > HIDDEN_BODY_PURGE_MS;
};

/** 최근 24시간 자동 숨김이 5건 이상이면 우선 점검 표시 — 쓰기 정지 조건이 아니다 */
export function priorityReview(snap: StorySnapshot, now: number): boolean {
  let n = 0;
  for (const id of Object.keys(snap.rec)) {
    const at = autoHiddenAt(snap, id);
    if (at !== null && at <= now && now - at < DAY_MS) n += 1;
  }
  return n >= PRIORITY_HIDDEN_PER_DAY;
}

/** 자동 정지는 분류 라벨 거절만 센다(표본 ≥10, >50%). 오류(429·타임아웃·파싱)는 따로 세고 정지에 넣지 않는다 */
export function classifierShouldPause(s: ClassifierStat | undefined): boolean {
  if (!s) return false;
  const n = s.labelReject + s.labelOk;
  return n >= AUTOPAUSE_MIN_SAMPLE && s.labelReject / n > 0.5;
}

/** 자동 정지 중인지 — 재개 날짜가 정지 날짜보다 뒤면 재개 */
export function isAutoPaused(autopause: string | null | undefined, resumeAfter: string | null): boolean {
  if (!autopause) return false;
  return !(resumeAfter && resumeAfter > autopause);
}
