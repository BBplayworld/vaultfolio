// 신고·자동 숨김·자동 정지 순수 로직(5.279, spec 7절 + CEO A3·A4) — 저장소·시계 접근 0.
import {
  AUTOPAUSE_MIN_SAMPLE, AUTO_HIDDEN_PRIORITY_PER_DAY, DAY_MS, HIDDEN_BODY_PURGE_MS, RECOGNIZE_MS, REPORTS_TO_HIDE,
} from "./constants";
import type { ClassifierStat, HumanSnapshot } from "./types";

/** 신고 인정 시각 = max(신고 시각, 신고자 키가 처음 나타난 시각 + 24h). 키마다 가장 이른 신고만 센다 */
export function recognitionTimes(snap: HumanSnapshot, targetId: string): number[] {
  const byKey = new Map<string, number>();
  for (const r of snap.reports[targetId] ?? []) {
    const t = Math.max(r.at, (snap.keys[r.h] ?? r.at) + RECOGNIZE_MS);
    byKey.set(r.h, Math.min(byKey.get(r.h) ?? Infinity, t));
  }
  return [...byKey.values()].sort((a, b) => a - b);
}

/** 서로 다른 인정 신고 3건이 채워진 시각(없으면 null) */
export function autoHiddenAt(snap: HumanSnapshot, targetId: string): number | null {
  const t = recognitionTimes(snap, targetId);
  return t.length >= REPORTS_TO_HIDE ? t[REPORTS_TO_HIDE - 1] : null;
}

export interface OpsSets { hidden: ReadonlySet<string>; restored: ReadonlySet<string> }

/** 운영 복구가 숨김(운영 HIDDEN·자동)보다 우선한다 */
export function isHidden(snap: HumanSnapshot, id: string, now: number, ops: OpsSets): boolean {
  if (ops.restored.has(id)) return false;
  if (ops.hidden.has(id)) return true;
  const at = autoHiddenAt(snap, id);
  return at !== null && at <= now;
}

/** 자동 숨김 본문 30일 경과 여부(가지치기 대상). 작성자 삭제(A2)는 즉시 제거하므로 이 규칙과 무관 */
export const hiddenBodyExpired = (snap: HumanSnapshot, id: string, now: number): boolean => {
  const at = autoHiddenAt(snap, id);
  return at !== null && now - at > HIDDEN_BODY_PURGE_MS;
};

/** A3: 오늘(KST 날짜 기준 24시간 창이 아니라 최근 24시간) 자동 숨김이 5건 이상이면 우선 점검 표시 — 쓰기 정지 조건이 아니다 */
export function priorityReview(snap: HumanSnapshot, now: number): boolean {
  let n = 0;
  for (const id of [...snap.posts.map((p) => p.id), ...snap.comments.map((c) => c.id)]) {
    const at = autoHiddenAt(snap, id);
    if (at !== null && at <= now && now - at < DAY_MS) n += 1;
  }
  return n >= AUTO_HIDDEN_PRIORITY_PER_DAY;
}

/** A4: 자동 정지는 분류 라벨 거절만 센다. 오류(429·타임아웃·파싱 실패)는 따로 세고 정지에 넣지 않는다 */
export function classifierShouldPause(s: ClassifierStat | undefined): boolean {
  if (!s) return false;
  const n = s.labelReject + s.labelOk;
  return n >= AUTOPAUSE_MIN_SAMPLE && s.labelReject / n > 0.5;
}

/** 자동 정지 중인지 — 재개 날짜가 정지 날짜보다 뒤면 재개 */
export function isAutoPaused(autopause: string | undefined, resumeAfter: string | null): boolean {
  if (!autopause) return false;
  return !(resumeAfter && resumeAfter > autopause);
}
