// 이야기 기기 쪽 요청 조립·전송(5.280) — 자산 데이터를 받는 인자가 없다(타입·소스 단언). 쓰기 본문은 이미 계산된 구간값·종목 코드·분류 키(`Attach`)만 받는다.
// A1: 쿠키·referrer·식별 헤더를 보내지 않는다(credentials omit, referrerPolicy no-referrer, content-type 외 헤더 0).
import type { Blocked, WhyCode } from "./text";
import { deriveReportKeys, deriveThreadKeys, kstWeek, newThreadId } from "./identity";
import { signBody } from "./sign";
import type { ReportReason, Topic } from "./constants";
import { normBody } from "./text";
import type { Attach, StoryFeed } from "./types";

export const WRITE_URL = "/api/forum/story-write";
export const FEED_URL = "/api/forum/story-feed";
const FETCH_BASE = { credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" } as const;
const q = (audit: boolean) => (audit ? "?audit=1" : "");

export async function buildPost(seed: string, a: { topic: Topic; body: string; attach?: Attach; nick?: string }, ts = Date.now(), threadId = newThreadId()) {
  const k = await deriveThreadKeys(seed, threadId);
  return signBody({ v: 1 as const, action: "post" as const, threadId, pub: k.pub, ts, topic: a.topic, body: normBody(a.body), ...(a.attach ? { attach: a.attach } : {}), ...(a.nick ? { nick: a.nick } : {}) }, k.priv);
}
export async function buildComment(seed: string, a: { threadId: string; body: string; nick?: string }, ts = Date.now()) {
  const k = await deriveThreadKeys(seed, a.threadId);
  return signBody({ v: 1 as const, action: "comment" as const, threadId: a.threadId, pub: k.pub, ts, body: normBody(a.body), ...(a.nick ? { nick: a.nick } : {}) }, k.priv);
}
export async function buildReport(seed: string, a: { threadId: string; targetId: string; reason: ReportReason }, ts = Date.now()) {
  const k = await deriveReportKeys(seed, kstWeek(ts));
  return signBody({ v: 1 as const, action: "report" as const, threadId: a.threadId, pub: k.pub, ts, targetId: a.targetId, reason: a.reason }, k.priv);
}
export async function buildDelete(seed: string, a: { threadId: string; targetId: string }, ts = Date.now()) {
  const k = await deriveThreadKeys(seed, a.threadId);
  return signBody({ v: 1 as const, action: "delete" as const, threadId: a.threadId, pub: k.pub, ts, targetId: a.targetId }, k.priv);
}

export interface WriteOutcome { ok: boolean; status: number; code?: string; id?: string; why?: WhyCode; at?: Blocked[] }
export async function postWrite(body: object, audit = false): Promise<WriteOutcome> {
  try {
    const res = await fetch(`${WRITE_URL}${q(audit)}`, { ...FETCH_BASE, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = (await res.json().catch(() => ({}))) as { ok?: boolean; code?: string; id?: string; why?: WhyCode; at?: Blocked[] };
    return { ok: res.ok && j.ok === true, status: res.status, code: j.code, id: j.id, ...(j.why ? { why: j.why } : {}), ...(j.at ? { at: j.at } : {}) };
  } catch {
    return { ok: false, status: 0, code: "network" };
  }
}
export async function fetchStoryFeed(audit = false, fresh = false): Promise<StoryFeed | null> {
  try {
    const res = await fetch(`${FEED_URL}${q(audit)}${fresh ? `${audit ? "&" : "?"}after=1` : ""}`, { ...FETCH_BASE, method: "GET" });
    return res.ok ? ((await res.json()) as StoryFeed) : null;
  } catch {
    return null;
  }
}
