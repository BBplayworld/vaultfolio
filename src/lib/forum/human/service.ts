// 사람 글 쓰기 실행(5.279) — 서명·텍스트 규칙을 통과한 body를 한도·락·저장으로 처리한다. 서버는 기기·IP를 모른다(방 키 해시만).
import { COMMENTS_PER_POST, DAY_MS, LIMITS, REPORTS_PER_TARGET, SKEW_MS } from "./constants";
import { HumanError } from "./errors";
import { isAutoPaused, isHidden, type OpsSets } from "./moderation";
import { toCommentTombstone, toTombstone, mutateSnapshot, type HumanStorage } from "./store";
import { roomHashOf, signingMessage, verifyBody } from "./sign";
import { sha256Hex } from "@/lib/cloud-sync/crypto";
import { validateHumanText } from "@/lib/forum/validate";
import type { WriteBody } from "./request";
import type { HComment, HPost } from "./types";

const kstDay = (now: number): string => new Date(now + 9 * 3600_000).toISOString().slice(0, 10);

export interface WriteContext { now: number; ops: OpsSets; resumeAfter: string | null }
export interface WriteResult { id?: string }

/** 서명·시각 창·텍스트 규칙(L2). 한마디가 있으면 사람 글 검사를 통과해야 한다. 걸린 낱말은 응답에 싣지 않는다 */
export async function verifyAndCheck(body: WriteBody, now: number): Promise<void> {
  if (Math.abs(now - body.ts) > SKEW_MS) throw new HumanError("stale", 400);
  if (!(await verifyBody(body))) throw new HumanError("signature", 401);
  if ("note" in body && body.note) {
    const r = validateHumanText(body.note);
    if (!r.ok) throw new HumanError("text-rule", 400);
  }
}

/** 한도 카운터(IP 없음) — 저장소 오류는 fail-closed(503). 증가 후 초과면 되돌리고 거절한다 */
async function take(st: HumanStorage, taken: { key: string }[], key: string, limit: number, code: ConstructorParameters<typeof HumanError>[0]): Promise<void> {
  let used: number;
  try { used = await st.incrementCounter(key, 1, 90_000); } catch { throw new HumanError("store", 503); }
  taken.push({ key });
  if (used > limit) throw new HumanError(code, 429);
}
async function rollback(st: HumanStorage, taken: { key: string }[]): Promise<void> {
  for (const t of taken) { try { await st.incrementCounter(t.key, -1, 90_000); } catch { /* 한도는 하루 TTL로 사라진다 */ } }
}

export async function executeWrite(st: HumanStorage, body: WriteBody, ctx: WriteContext): Promise<WriteResult> {
  const { now, ops } = ctx;
  const h = await roomHashOf(body.pub);
  const day = kstDay(now);
  const taken: { key: string }[] = [];
  try {
    return await mutateSnapshot(st, now, async (snap) => {
      if (isAutoPaused(snap.autopause, ctx.resumeAfter)) throw new HumanError("write-paused", 503);
      const find = (id: string) => snap.posts.find((p) => p.id === id) ?? snap.comments.find((c) => c.id === id);

      if (body.action === "post") {
        const first = snap.keys[h];
        const isNew = first === undefined || now - first < DAY_MS;
        await take(st, taken, `rl:forum:post:${h}:${day}`, LIMITS.keyPostPerDay, "limit-key-post");
        if (isNew) {
          const since = first ?? now;
          if (snap.posts.filter((p) => p.h === h && p.at >= since).length >= LIMITS.newKeyPostsInWindow) throw new HumanError("limit-newkey", 429);
          await take(st, taken, `rl:forum:newkeypost:global:${day}`, LIMITS.globalNewKeyPostPerDay, "limit-global-newkey");
        }
        await take(st, taken, `rl:forum:post:global:${day}`, LIMITS.globalPostPerDay, "limit-global-post");
        const id = `p-${(await sha256Hex(`${h}|${await signingMessage(body)}`)).slice(0, 12)}`;
        if (find(id)) throw new HumanError("duplicate", 409);
        const post: HPost = { id, ticker: body.ticker, h, stance: body.stance, tags: body.tags, reasons: body.reasonIds, ...(body.note ? { note: body.note } : {}), at: now, st: "shown" };
        snap.posts.push(post);
        snap.keys[h] ??= now;
        return { id };
      }

      if (body.action === "comment") {
        const post = snap.posts.find((p) => p.id === body.postId);
        if (!post || post.st !== "shown" || post.ticker !== body.ticker || isHidden(snap, post.id, now, ops)) throw new HumanError("not-found", 404);
        if (snap.comments.filter((c) => c.pid === post.id && c.st === "shown").length >= COMMENTS_PER_POST) throw new HumanError("comments-full", 409);
        await take(st, taken, `rl:forum:comment:${h}:${day}`, LIMITS.keyCommentPerDay, "limit-key-comment");
        await take(st, taken, `rl:forum:comment:global:${day}`, LIMITS.globalCommentPerDay, "limit-global-comment");
        const id = `c-${(await sha256Hex(`${h}|${await signingMessage(body)}`)).slice(0, 12)}`;
        if (find(id)) throw new HumanError("duplicate", 409);
        const c: HComment = { id, pid: post.id, h, reaction: body.reaction, reasons: body.reasonIds, ...(body.note ? { note: body.note } : {}), at: now, st: "shown" };
        snap.comments.push(c);
        snap.keys[h] ??= now;
        return { id };
      }

      const target = find(body.targetId);
      if (!target || target.st !== "shown") throw new HumanError("not-found", 404);
      const tTicker = "ticker" in target ? target.ticker : snap.posts.find((p) => p.id === (target as HComment).pid)?.ticker;
      if (tTicker !== body.ticker) throw new HumanError("not-found", 404);

      if (body.action === "report") {
        if (target.h === h) throw new HumanError("own-report", 400);
        const list = snap.reports[target.id] ?? [];
        if (list.some((r) => r.h === h)) return {}; // 같은 키 재신고는 무시(성공으로 보인다)
        if (list.length >= REPORTS_PER_TARGET) return {};
        await take(st, taken, `rl:forum:report:${h}:${day}`, LIMITS.keyReportPerDay, "limit-key-report");
        await take(st, taken, `rl:forum:report:global:${day}`, LIMITS.globalReportPerDay, "limit-global-report");
        snap.reports[target.id] = [...list, { h, at: now, reason: body.reason }];
        snap.keys[h] ??= now; // 신고도 키가 처음 나타나는 시점이다(인정은 24h 뒤)
        return {};
      }

      // delete — 작성자(같은 방 키)만. 본문을 즉시 제거하고 글이면 댓글도 지운다(A2)
      if (target.h !== h) throw new HumanError("forbidden", 403);
      if ("ticker" in target) {
        snap.posts = snap.posts.map((p) => (p.id === target.id ? toTombstone(p) : p));
        snap.comments = snap.comments.filter((c) => c.pid !== target.id);
      } else {
        snap.comments = snap.comments.map((c) => (c.id === target.id ? toCommentTombstone(c) : c));
      }
      delete snap.reports[target.id];
      return {};
    });
  } catch (e) {
    await rollback(st, taken);
    throw e;
  }
}
