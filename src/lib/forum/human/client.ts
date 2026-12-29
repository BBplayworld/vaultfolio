// 사람 글 기기 쪽 요청 조립·전송(5.279) — 릴리스 A에서는 부르는 화면이 없다. 자산 데이터를 받는 인자가 없다(타입·소스 단언).
// A1: 쿠키·referrer·식별 헤더를 보내지 않는다(credentials omit, referrerPolicy no-referrer, content-type 외 헤더 0).
import type { RoomFeed } from "./types";
import { signBody } from "./sign";
import type { RoomKeys } from "./identity";
import type { Reaction, ReportReason, Stance, Topic } from "./constants";

export const WRITE_URL = "/api/forum/write";
export const ROOM_FEED_URL = "/api/forum/room-feed";

const FETCH_BASE = { credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" } as const;

interface Common { ticker: string }
export const buildPostBody = (k: RoomKeys, a: Common & { stance: Stance; tags: Topic[]; reasonIds: string[]; note?: string }, ts = Date.now()) =>
  signBody({ action: "post" as const, ticker: a.ticker, pub: k.pub, ts, stance: a.stance, tags: a.tags, reasonIds: a.reasonIds, ...(a.note ? { note: a.note } : {}) }, k.priv);
export const buildCommentBody = (k: RoomKeys, a: Common & { postId: string; reaction: Reaction; reasonIds: string[]; note?: string }, ts = Date.now()) =>
  signBody({ action: "comment" as const, ticker: a.ticker, pub: k.pub, ts, postId: a.postId, reaction: a.reaction, reasonIds: a.reasonIds, ...(a.note ? { note: a.note } : {}) }, k.priv);
export const buildReportBody = (k: RoomKeys, a: Common & { targetId: string; reason: ReportReason }, ts = Date.now()) =>
  signBody({ action: "report" as const, ticker: a.ticker, pub: k.pub, ts, targetId: a.targetId, reason: a.reason }, k.priv);
export const buildDeleteBody = (k: RoomKeys, a: Common & { targetId: string }, ts = Date.now()) =>
  signBody({ action: "delete" as const, ticker: a.ticker, pub: k.pub, ts, targetId: a.targetId }, k.priv);

export async function postWrite(body: object): Promise<{ ok: boolean; status: number; code?: string; id?: string }> {
  const res = await fetch(WRITE_URL, { ...FETCH_BASE, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = (await res.json().catch(() => ({}))) as { ok?: boolean; code?: string; id?: string };
  return { ok: res.ok && j.ok === true, status: res.status, code: j.code, id: j.id };
}

export async function fetchRoomFeed(): Promise<RoomFeed | null> {
  try {
    const res = await fetch(ROOM_FEED_URL, { ...FETCH_BASE, method: "GET" });
    return res.ok ? ((await res.json()) as RoomFeed) : null;
  } catch {
    return null;
  }
}
