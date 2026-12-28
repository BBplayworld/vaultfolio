// 종목 이야기 서버 저장(#616 1-a, spec 3.1) — `forum:ai:*`만. 값은 글·날짜 목록·통계뿐이고 사용자 종목·기기·IP·LLM 입출력 본문 로그는 저장하지 않는다.
import type { ICacheStorage } from "@/lib/cache-storage";
import { FORUM_AI_RESUME_AFTER } from "@/config/forum-ops";
import { MAX_POSTS_PER_DAY, POST_TTL_SEC } from "./constants";
import type { ForumDayStat, ForumPost } from "./types";

export type ForumStorage = Pick<ICacheStorage, "forumGet" | "forumSet" | "forumDel" | "acquireLock">;

export const K = {
  post: (id: string) => `forum:ai:post:${id}`,
  day: (date: string) => `forum:ai:day:${date}`,
  latest: "forum:ai:latest",
  paused: "forum:ai:paused",
  autopause: "forum:ai:autopause", // 값 = 자동 정지가 걸린 날짜(KST), TTL 35일
  lock: (date: string) => `forum:ai:lock:${date}`,
  stat: (date: string) => `forum:ai:stat:${date}`,
  review: (date: string) => `forum:ai:review:${date}`,
} as const;

export const LATEST_MAX = 30;
const DAY_MS = 86_400_000;

export const postId = (date: string, persona: string): string => `${date}-${persona}`;
const dateOfId = (id: string): string => id.slice(0, 10);

export async function isPaused(st: ForumStorage): Promise<boolean> {
  return (await st.forumGet<string>(K.paused)) === "1";
}
/** 자동 정지 — 걸린 날짜가 있고, 재개 날짜(FORUM_AI_RESUME_AFTER)가 그보다 뒤가 아니면 정지 */
export async function isAutoPaused(st: ForumStorage, resumeAfter: string | null = FORUM_AI_RESUME_AFTER): Promise<boolean> {
  const d = await st.forumGet<string>(K.autopause);
  if (!d) return false;
  return !(resumeAfter && resumeAfter > d);
}
export async function setAutoPause(st: ForumStorage, date: string): Promise<void> {
  await st.forumSet(K.autopause, date, POST_TTL_SEC);
}
export async function setPaused(st: ForumStorage, on: boolean): Promise<void> {
  if (on) await st.forumSet(K.paused, "1", POST_TTL_SEC); // 무TTL 키 0 — 정지는 35일 안에 CEO가 재개하거나 갱신
  else await st.forumDel(K.paused);
}

export async function getDayIds(st: ForumStorage, date: string): Promise<string[]> {
  return (await st.forumGet<string[]>(K.day(date))) ?? [];
}
export async function getPost(st: ForumStorage, id: string): Promise<ForumPost | null> {
  return st.forumGet<ForumPost>(K.post(id));
}
export async function getStat(st: ForumStorage, date: string): Promise<ForumDayStat | null> {
  return st.forumGet<ForumDayStat>(K.stat(date));
}

/** 글 저장 — post·day(≤3)·latest(종목별 1건, ≤30, 35일 지난 항목 정리). 하루 상한을 넘기면 저장하지 않는다 */
export async function savePost(st: ForumStorage, post: ForumPost): Promise<boolean> {
  const ids = await getDayIds(st, post.date);
  if (ids.includes(post.id)) return false;
  if (ids.length >= MAX_POSTS_PER_DAY) return false;
  await st.forumSet(K.post(post.id), post, POST_TTL_SEC);
  await st.forumSet(K.day(post.date), [...ids, post.id], POST_TTL_SEC);
  await updateLatest(st, post);
  return true;
}

async function updateLatest(st: ForumStorage, post: ForumPost, now = Date.now()): Promise<void> {
  const map = { ...((await st.forumGet<Record<string, string>>(K.latest)) ?? {}) };
  map[post.ticker] = post.id;
  const cutoff = new Date(now - 35 * DAY_MS + 9 * 3600_000).toISOString().slice(0, 10);
  for (const [t, id] of Object.entries(map)) if (dateOfId(id) < cutoff) delete map[t];
  const entries = Object.entries(map).sort((a, b) => (dateOfId(b[1]) > dateOfId(a[1]) ? 1 : -1)).slice(0, LATEST_MAX);
  await st.forumSet(K.latest, Object.fromEntries(entries), POST_TTL_SEC);
}

/** 단건 삭제 — 글·날짜 목록·latest를 다시 계산(운영 삭제 경로, CRON_SECRET 보호) */
export async function deletePost(st: ForumStorage, id: string): Promise<boolean> {
  const post = await getPost(st, id);
  if (!post) return false;
  await st.forumDel(K.post(id));
  const ids = (await getDayIds(st, post.date)).filter((x) => x !== id);
  if (ids.length > 0) await st.forumSet(K.day(post.date), ids, POST_TTL_SEC);
  else await st.forumDel(K.day(post.date));
  const map = { ...((await st.forumGet<Record<string, string>>(K.latest)) ?? {}) };
  if (map[post.ticker] === id) {
    delete map[post.ticker];
    // 같은 종목의 직전 글로 되돌린다(최근 30일 안, 없으면 비움)
    for (let i = 1; i <= 30; i++) {
      const d = new Date(Date.parse(`${post.date}T00:00:00Z`) - i * DAY_MS).toISOString().slice(0, 10);
      const found = (await Promise.all((await getDayIds(st, d)).map((x) => getPost(st, x)))).find((p) => p?.ticker === post.ticker);
      if (found) { map[post.ticker] = found.id; break; }
    }
    await st.forumSet(K.latest, map, POST_TTL_SEC);
  }
  return true;
}

export async function recordStat(st: ForumStorage, date: string, patch: { ok?: number; rejected?: string; angle?: string }): Promise<void> {
  const cur = (await getStat(st, date)) ?? { ok: 0, rejected: {}, angles: [] };
  if (patch.ok) cur.ok += patch.ok;
  if (patch.rejected) cur.rejected[patch.rejected] = (cur.rejected[patch.rejected] ?? 0) + 1;
  if (patch.angle) cur.angles.push(patch.angle);
  await st.forumSet(K.stat(date), cur, POST_TTL_SEC);
}

export async function markReview(st: ForumStorage, date: string): Promise<void> {
  await st.forumSet(K.review(date), "done", POST_TTL_SEC);
}
export async function hasReview(st: ForumStorage, date: string): Promise<boolean> {
  return (await st.forumGet<string>(K.review(date))) === "done";
}

/** feed — 가장 최근 글이 있는 날(최대 10일 전까지)의 글 + 종목별 최신 */
export async function readFeed(st: ForumStorage, today: string, hidden: readonly string[] = []): Promise<{ paused: boolean; today: ForumPost[]; latest: Record<string, ForumPost> }> {
  const paused = (await isPaused(st)) || (await isAutoPaused(st));
  if (paused) return { paused: true, today: [], latest: {} };
  let todayPosts: ForumPost[] = [];
  for (let i = 0; i < 10; i++) {
    const d = new Date(Date.parse(`${today}T00:00:00Z`) - i * DAY_MS).toISOString().slice(0, 10);
    const ids = await getDayIds(st, d);
    if (ids.length > 0) {
      todayPosts = (await Promise.all(ids.map((id) => getPost(st, id)))).filter((p): p is ForumPost => !!p && !hidden.includes(p.id));
      if (todayPosts.length > 0) break;
    }
  }
  const map = (await st.forumGet<Record<string, string>>(K.latest)) ?? {};
  const posts = await Promise.all(Object.values(map).slice(0, LATEST_MAX).map((id) => getPost(st, id)));
  const latest: Record<string, ForumPost> = {};
  for (const p of posts) if (p && !hidden.includes(p.id)) latest[p.ticker] = p;
  const order = ["daon", "haram", "gaon"];
  todayPosts.sort((a, b) => order.indexOf(a.persona) - order.indexOf(b.persona));
  return { paused: false, today: todayPosts, latest };
}
