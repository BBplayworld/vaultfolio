// 이야기 쓰기 실행(5.280) — 서명·L1~L3를 통과한 body를 전역 한도·락·저장으로 처리한다. 서버는 기기·IP를 모르고 키 해시만 본다.
import { sha256Hex } from "@/lib/cloud-sync/crypto";
import { COMMENTS_PER_POST, DAY_MS, NS_LIMITS, REPORTS_PER_TARGET, RECOGNIZE_MS, SKEW_MS, type Ns } from "./constants";
import { StoryError, type StoryErrorCode } from "./errors";
import { isAutoPaused, isHidden, type OpsSets } from "./moderation";
import type { WriteBody } from "./request";
import { roomHashOf, signingMessage, verifyBody } from "./sign";
import { mutateSnapshot, readAutopause, readSnapshot, readReports, toCommentTombstone, toTombstone, writeReports, type StoryStorage } from "./store";
import { checkStoryText, locateRule, whyOf } from "./text";
import { kRep } from "./constants";
import type { SComment, SPost } from "./types";

const kst = (now: number) => new Date(now + 9 * 3600_000).toISOString();
export interface WriteContext { now: number; ops: OpsSets; resumeAfter: string | null }
export interface WriteResult { id?: string; post?: SPost; comment?: SComment }

/** 서명·시각 창·텍스트 규칙(L2). 걸린 낱말은 응답에 싣지 않는다 */
export async function verifyAndCheck(body: WriteBody, now: number): Promise<void> {
  if (Math.abs(now - body.ts) > SKEW_MS) throw new StoryError("stale", 400);
  if (!(await verifyBody(body))) throw new StoryError("signature", 401);
  if (body.action === "post" || body.action === "comment") {
    const r = checkStoryText(body.body, body.action === "post" && !!body.attach);
    if (!r.ok) throw new StoryError("text-rule", 400, { why: whyOf(r.code), at: locateRule(body.body, body.action === "post" && !!body.attach) });
  }
}

type Taken = { key: string }[];
async function take(st: StoryStorage, taken: Taken, key: string, ttl: number, limit: number, code: StoryErrorCode): Promise<void> {
  let used: number;
  try { used = await st.incrementCounter(key, 1, ttl); } catch { throw new StoryError("store", 503); }
  taken.push({ key });
  if (used > limit) throw new StoryError(code, 429);
}
async function rollback(st: StoryStorage, taken: Taken): Promise<void> {
  for (const t of taken) { try { await st.incrementCounter(t.key, -1, 90_000); } catch { /* 하루 TTL로 사라진다 */ } }
}

/** L3(Gemini) 호출 전 읽기 전용 사전 검사 — 중복 글·없는 글·댓글 가득 참·자동 정지는 Gemini를 쓰지 않고 거절한다(락·카운터 0) */
export async function preflightWrite(st: StoryStorage, ns: Ns, body: WriteBody, ctx: WriteContext): Promise<void> {
  if (body.action !== "post" && body.action !== "comment") return;
  if (isAutoPaused(await readAutopause(st, ns), ctx.resumeAfter)) throw new StoryError("write-paused", 503);
  const snap = await readSnapshot(st, ns);
  const target = snap.posts.find((p) => p.id === body.threadId);
  if (body.action === "post") { if (target) throw new StoryError("duplicate", 409); return; }
  if (!target || target.st !== "shown" || isHidden(snap, target.id, ctx.now, ctx.ops)) throw new StoryError("not-found", 404);
  if (snap.comments.filter((c) => c.pid === target.id && c.st === "shown").length >= COMMENTS_PER_POST) throw new StoryError("comments-full", 409);
}

export async function executeWrite(st: StoryStorage, ns: Ns, body: WriteBody, ctx: WriteContext): Promise<WriteResult> {
  const { now, ops } = ctx;
  const lim = NS_LIMITS[ns];
  const h = await roomHashOf(body.pub);
  const day = kst(now).slice(0, 10);
  const hour = kst(now).slice(0, 13).replace(/\D/g, "");
  if (isAutoPaused(await readAutopause(st, ns), ctx.resumeAfter)) throw new StoryError("write-paused", 503);
  const taken: Taken = [];
  try {
    return await mutateSnapshot(st, ns, now, async (snap) => {
      const post = (id: string) => snap.posts.find((p) => p.id === id);
      const visible = (id: string) => !isHidden(snap, id, now, ops);

      if (body.action === "post") {
        if (post(body.threadId)) throw new StoryError("duplicate", 409);
        await take(st, taken, `rl:forum:${ns}:post:${day}`, 90_000, lim.dayPost, "limit-day-post");
        await take(st, taken, `rl:forum:${ns}:post:h:${hour}`, 7_500, lim.hourPost, "limit-hour-post");
        const p: SPost = { id: body.threadId, h, topic: body.topic, body: body.body, ...(body.attach ? { attach: body.attach } : {}), ...(body.nick ? { nick: body.nick } : {}), at: now, st: "shown" };
        snap.posts.push(p);
        return { id: p.id, post: p };
      }

      const target = post(body.threadId);
      if (!target || target.st !== "shown") throw new StoryError("not-found", 404);

      if (body.action === "comment") {
        if (!visible(target.id)) throw new StoryError("not-found", 404);
        if (snap.comments.filter((c) => c.pid === target.id && c.st === "shown").length >= COMMENTS_PER_POST) throw new StoryError("comments-full", 409);
        await take(st, taken, `rl:forum:${ns}:comment:${day}`, 90_000, lim.dayComment, "limit-day-comment");
        const id = `c-${(await sha256Hex(`${h}|${await signingMessage(body)}`)).slice(0, 12)}`;
        if (snap.comments.some((c) => c.id === id)) throw new StoryError("duplicate", 409);
        const c: SComment = { id, pid: target.id, h, body: body.body, ...(body.nick ? { nick: body.nick } : {}), at: now, st: "shown" };
        snap.comments.push(c);
        return { id, comment: c };
      }

      const tc = body.targetId === target.id ? target : snap.comments.find((c) => c.id === body.targetId && c.pid === target.id);
      if (!tc || tc.st !== "shown") throw new StoryError("not-found", 404);

      if (body.action === "report") {
        const list = await readReports(st, ns, tc.id);
        if (list.some((r) => r.h === h) || list.length >= REPORTS_PER_TARGET) return {}; // 같은 키 재신고·상한 초과는 무시(성공으로 보인다)
        await take(st, taken, `rl:forum:${ns}:rk:${h}:${day}`, 90_000, lim.keyReportPerDay, "limit-key-report");
        await take(st, taken, `rl:forum:${ns}:report:${day}`, 90_000, lim.dayReport, "limit-day-report");
        snap.keys[h] ??= now; // 신고 키가 처음 나타난 시각 — 인정은 24시간 뒤
        const rt = Math.max(now, snap.keys[h] + RECOGNIZE_MS);
        await writeReports(st, ns, tc.id, [...list, { h, at: now, reason: body.reason }]);
        snap.rec[tc.id] = [...(snap.rec[tc.id] ?? []), rt].sort((a, b) => a - b).slice(0, REPORTS_PER_TARGET);
        return {};
      }

      // delete — 작성자(같은 글 키)만. 본문을 즉시 제거하고 글이면 댓글·AI 첫 댓글·종합도 지운다(A2)
      if (tc.h !== h) throw new StoryError("forbidden", 403);
      if (tc === target) {
        snap.posts = snap.posts.map((p) => (p.id === target.id ? toTombstone(p) : p));
        const gone = snap.comments.filter((c) => c.pid === target.id).map((c) => c.id);
        snap.comments = snap.comments.filter((c) => c.pid !== target.id);
        delete snap.summaries[target.id];
        for (const id of [target.id, ...gone]) { delete snap.rec[id]; try { await st.forumDel(kRep(ns, id)); } catch { /* TTL로 사라진다 */ } }
      } else {
        snap.comments = snap.comments.map((c) => (c.id === tc.id ? toCommentTombstone(c) : c));
        delete snap.rec[tc.id];
        delete snap.summaries[target.id]; // 종합에 쓰인 댓글이 지워지면 종합을 즉시 비노출(다음 cron에서 재생성)
        try { await st.forumDel(kRep(ns, tc.id)); } catch { /* ignore */ }
      }
      return {};
    });
  } catch (e) {
    await rollback(st, taken);
    throw e;
  }
}
void DAY_MS;
