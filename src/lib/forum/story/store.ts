// 이야기 저장(5.280) — `forum:{ns}:feed` 스냅샷 1키를 락 아래 읽기-수정-쓰기. 읽기는 GET 1회. 전 키 TTL 필수. 신고 원문은 `forum:{ns}:rep:{id}` 별도 키.
import type { ICacheStorage } from "@/lib/cache-storage";
import { COMMENT_CAP, DAY_MS, POST_CAP, kAutopause, kFeed, kLock, kRep, NS_LIMITS, type Ns } from "./constants";
import { StoryError } from "./errors";
import { HOT_WINDOW_MS, hotIds } from "./hot";
import { classifierShouldPause, hiddenBodyExpired } from "./moderation";
import type { ClassifierStat, SComment, SPost, StorySnapshot } from "./types";

export type StoryStorage = Pick<ICacheStorage, "forumGet" | "forumSet" | "forumDel" | "acquireLock" | "releaseLock" | "incrementCounter">;
export interface RepRecord { h: string; at: number; reason: string }

export const emptySnapshot = (): StorySnapshot => ({ v: 1, posts: [], comments: [], rec: {}, keys: {}, summaries: {} });

export async function readSnapshot(st: Pick<ICacheStorage, "forumGet">, ns: Ns): Promise<StorySnapshot> {
  const s = await st.forumGet<StorySnapshot>(kFeed(ns));
  return s && s.v === 1 ? { ...emptySnapshot(), ...s } : emptySnapshot();
}

/** 본문 제거 — 작성자 삭제·자동 숨김 30일 경과 공용. 식별용 id·방 해시·시각만 남는다 */
export const toTombstone = (p: SPost): SPost => ({ id: p.id, h: p.h, topic: p.topic, at: p.at, st: "deleted" });
export const toCommentTombstone = (c: SComment): SComment => ({ id: c.id, pid: c.pid, h: c.h, at: c.at, st: "deleted" });

/** 상한 정리 — 글 단위(글과 그 댓글을 함께). 일반 글 → 최근 7일 안에 작성·댓글이 있는 글 → hot 글(목록과 같은 함수) 순으로,
 *  같은 단계에서는 마지막 활동이 오래된 것부터 버린다. 크기 예산(상한)이 우선이다 */
function capPosts(posts: SPost[], comments: SComment[], now: number): SPost[] {
  const byPost = new Map<string, SComment[]>(posts.map((p) => [p.id, []]));
  for (const c of comments) byPost.get(c.pid)?.push(c);
  let total = comments.length, count = posts.length;
  if (count <= POST_CAP && total <= COMMENT_CAP) return posts;
  const last = (p: SPost) => Math.max(p.at, ...(byPost.get(p.id) ?? []).map((c) => c.at));
  const hot = new Set(hotIds(posts.filter((p) => p.st === "shown").map((p) => ({ id: p.id, h: p.h, at: p.at, comments: (byPost.get(p.id) ?? []).filter((c) => c.st === "shown") })), now));
  const rank = (p: SPost) => (hot.has(p.id) ? 2 : now - last(p) <= HOT_WINDOW_MS ? 1 : 0);
  const drop = new Set<string>();
  for (const p of [...posts].sort((a, b) => rank(a) - rank(b) || last(a) - last(b))) {
    if (count <= POST_CAP && total <= COMMENT_CAP) break;
    drop.add(p.id); count -= 1; total -= byPost.get(p.id)?.length ?? 0;
  }
  return posts.filter((p) => !drop.has(p.id));
}

/** 가지치기 — 보관 기간(작성 후 ttl) 지난 글, 자동 숨김 본문 30일 경과, 상한 초과 글 정리, 고아 정리. 살아 있는 글의 댓글은 따로 자르지 않는다 */
export function prune(snap: StorySnapshot, now: number, ns: Ns): StorySnapshot {
  const cutoff = now - NS_LIMITS[ns].ttlSec * 1000;
  const fresh = snap.posts.filter((p) => p.at > cutoff).map((p) => (p.st === "shown" && hiddenBodyExpired(snap, p.id, now) ? toTombstone(p) : p));
  const freshIds = new Set(fresh.map((p) => p.id));
  const all = snap.comments.filter((c) => freshIds.has(c.pid)).map((c) => (c.st === "shown" && hiddenBodyExpired(snap, c.id, now) ? toCommentTombstone(c) : c));
  const posts = capPosts(fresh, all, now).sort((a, b) => b.at - a.at);
  const alive = new Set(posts.map((p) => p.id));
  const comments = all.filter((c) => alive.has(c.pid)).sort((a, b) => b.at - a.at);
  const ids = new Set([...posts.map((p) => p.id), ...comments.map((c) => c.id)]);
  const rec: StorySnapshot["rec"] = {};
  for (const [id, t] of Object.entries(snap.rec)) if (ids.has(id)) rec[id] = t.slice(0, 10);
  const summaries: StorySnapshot["summaries"] = {};
  for (const [pid, s] of Object.entries(snap.summaries)) if (alive.has(pid)) summaries[pid] = s;
  const keys: Record<string, number> = {};
  for (const [h, t] of Object.entries(snap.keys)) if (now - t < 8 * DAY_MS) keys[h] = t; // 신고 키는 주 단위라 8일이면 충분하다
  return { ...snap, posts, comments, rec, keys, summaries };
}

/** 락 아래 읽기-수정-쓰기. 락 실패는 busy(503), 저장소 오류는 store(503) — 부분 저장 없음(SET 1회) */
export async function mutateSnapshot<T>(st: StoryStorage, ns: Ns, now: number, fn: (snap: StorySnapshot) => T | Promise<T>): Promise<T> {
  let token: string | null;
  try { token = await st.acquireLock(kLock(ns), 8); } catch { throw new StoryError("store", 503); }
  if (!token) throw new StoryError("busy", 503);
  try {
    const snap = prune(await readSnapshot(st, ns), now, ns);
    const out = await fn(snap);
    await st.forumSet(kFeed(ns), prune(snap, now, ns), NS_LIMITS[ns].ttlSec);
    return out;
  } catch (e) {
    if (e instanceof StoryError) throw e;
    throw new StoryError("store", 503);
  } finally {
    try { await st.releaseLock(kLock(ns), token); } catch { /* 락은 TTL로 풀린다 */ }
  }
}

export async function readReports(st: Pick<ICacheStorage, "forumGet">, ns: Ns, id: string): Promise<RepRecord[]> {
  return (await st.forumGet<RepRecord[]>(kRep(ns, id))) ?? [];
}
export const writeReports = (st: Pick<ICacheStorage, "forumSet">, ns: Ns, id: string, list: RepRecord[]) => st.forumSet(kRep(ns, id), list, NS_LIMITS[ns].ttlSec);

// ── L3 결과 집계 — 날짜별 카운터(락 없음). 라벨 거절 >50%(표본 ≥10)이면 쓰기 자동 정지(A4) ──
const kstDay = (now: number) => new Date(now + 9 * 3600_000).toISOString().slice(0, 10);
export async function recordClassifierOutcome(st: StoryStorage, ns: Ns, now: number, outcome: keyof ClassifierStat): Promise<void> {
  try {
    const day = kstDay(now);
    const key = (o: string) => `rl:forum:${ns}:l3:${day}:${o}`;
    await st.incrementCounter(key(outcome), 1, 3 * 86_400);
    if (outcome === "labelReject" || outcome === "labelOk") {
      const stat: ClassifierStat = {
        labelReject: await st.incrementCounter(key("labelReject"), 0, 3 * 86_400),
        labelOk: await st.incrementCounter(key("labelOk"), 0, 3 * 86_400),
        error: 0,
      };
      if (classifierShouldPause(stat)) await st.forumSet(kAutopause(ns), day, 3 * 86_400);
    }
  } catch { /* 집계 실패는 쓰기 결과에 영향 0 */ }
}
export async function readAutopause(st: Pick<ICacheStorage, "forumGet">, ns: Ns): Promise<string | null> {
  try { return await st.forumGet<string>(kAutopause(ns)); } catch { return null; }
}
