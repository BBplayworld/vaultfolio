// 사람 글 저장(5.279, tech 5절) — `forum:u:feed` 스냅샷 1키를 락 아래 읽기-수정-쓰기. 읽기는 GET 1회. 전 키 TTL 필수.
import type { ICacheStorage } from "@/lib/cache-storage";
import { COMMENT_CAP, FEED_KEY, LOCK_KEY, POST_CAP, REPORTS_PER_TARGET, TTL_SEC, DAY_MS } from "./constants";
import { HumanError } from "./errors";
import { classifierShouldPause, hiddenBodyExpired } from "./moderation";
import type { ClassifierStat, HComment, HPost, HumanSnapshot } from "./types";

export type HumanStorage = Pick<ICacheStorage, "forumGet" | "forumSet" | "acquireLock" | "releaseLock" | "incrementCounter">;

export const emptySnapshot = (): HumanSnapshot => ({ v: 1, posts: [], comments: [], reports: {}, keys: {}, stats: {} });

export async function readSnapshot(st: Pick<ICacheStorage, "forumGet">): Promise<HumanSnapshot> {
  const s = await st.forumGet<HumanSnapshot>(FEED_KEY);
  return s && s.v === 1 ? { ...emptySnapshot(), ...s } : emptySnapshot();
}

/** 가지치기·상한 — 90일 지난 글, 자동 숨김 본문 30일 경과, 글 300·댓글 합계 상한(오래된 것부터), 글당 신고 ≤20, 고아 정리 */
export function prune(snap: HumanSnapshot, now: number): HumanSnapshot {
  const cutoff = now - 90 * DAY_MS;
  let posts = snap.posts.filter((p) => p.at > cutoff);
  // 자동 숨김 본문 30일 경과 → 본문 제거(tombstone)
  posts = posts.map((p) => (p.st === "shown" && hiddenBodyExpired(snap, p.id, now) ? toTombstone(p) : p));
  posts = [...posts].sort((a, b) => b.at - a.at).slice(0, POST_CAP);
  const alive = new Set(posts.map((p) => p.id));
  let comments = snap.comments.filter((c) => alive.has(c.pid) && c.at > cutoff);
  comments = comments.map((c) => (c.st === "shown" && hiddenBodyExpired(snap, c.id, now) ? toCommentTombstone(c) : c));
  comments = [...comments].sort((a, b) => b.at - a.at).slice(0, COMMENT_CAP);
  const ids = new Set([...posts.map((p) => p.id), ...comments.map((c) => c.id)]);
  const reports: HumanSnapshot["reports"] = {};
  for (const [id, list] of Object.entries(snap.reports)) if (ids.has(id)) reports[id] = list.slice(0, REPORTS_PER_TARGET);
  const used = new Set<string>([...posts.map((p) => p.h), ...comments.map((c) => c.h), ...Object.values(reports).flat().map((r) => r.h)]);
  const keys: Record<string, number> = {};
  for (const [h, t] of Object.entries(snap.keys)) if (used.has(h) && t > cutoff) keys[h] = t;
  const stats: HumanSnapshot["stats"] = {};
  for (const [d, s] of Object.entries(snap.stats).sort().slice(-14)) stats[d] = s;
  return { ...snap, posts, comments, reports, keys, stats };
}

/** 본문 제거 — 작성자 삭제(A2)·자동 숨김 30일 경과 공용. 식별용 id·종목·방 해시·시각만 남는다 */
export const toTombstone = (p: HPost): HPost => ({ id: p.id, ticker: p.ticker, h: p.h, tags: [], reasons: [], at: p.at, st: "deleted" });
export const toCommentTombstone = (c: HComment): HComment => ({ id: c.id, pid: c.pid, h: c.h, reasons: [], at: c.at, st: "deleted" });

/** 락 아래 읽기-수정-쓰기. 락 실패는 busy(503), 저장소 오류는 store(503) — 둘 다 부분 저장이 없다(SET 1회) */
export async function mutateSnapshot<T>(st: HumanStorage, now: number, fn: (snap: HumanSnapshot) => T | Promise<T>): Promise<T> {
  let token: string | null;
  try {
    token = await st.acquireLock(LOCK_KEY, 8);
  } catch {
    throw new HumanError("store", 503);
  }
  if (!token) throw new HumanError("busy", 503);
  try {
    const snap = prune(await readSnapshot(st), now);
    const out = await fn(snap);
    await st.forumSet(FEED_KEY, prune(snap, now), TTL_SEC);
    return out;
  } catch (e) {
    if (e instanceof HumanError) throw e;
    throw new HumanError("store", 503);
  } finally {
    try { await st.releaseLock(LOCK_KEY, token); } catch { /* 락은 TTL로 풀린다 */ }
  }
}

/** 릴리스 B(L3)가 부를 집계 — 분류 라벨 거절/통과/오류를 날짜별로 센다. 라벨 거절 >50%(표본 ≥10)이면 쓰기 자동 정지(A4) */
export async function recordClassifierOutcome(st: HumanStorage, now: number, date: string, outcome: keyof ClassifierStat): Promise<void> {
  await mutateSnapshot(st, now, (snap) => {
    const cur = snap.stats[date] ?? { labelReject: 0, labelOk: 0, error: 0 };
    snap.stats[date] = { ...cur, [outcome]: cur[outcome] + 1 };
    if (classifierShouldPause(snap.stats[date]) && !snap.autopause) snap.autopause = date;
  });
}
