// 쓰기 body strict 스키마(5.280 spec 3절) — 허용 키 집합 정확히 일치, 미지 키 거부, number는 `ts`·`pct5`·`v`뿐, body ≤3KB(라우트에서 길이 검사).
import { BODY_MAX, COMMENT_MAX, REPORT_REASONS, TOPICS, type ReportReason, type Topic } from "./constants";
import { StoryError } from "./errors";
import { parseAttach } from "./attach";
import { checkNick } from "./nick";
import { normBody } from "./text";
import type { Attach } from "./types";

export type WriteAction = "post" | "comment" | "report" | "delete";
interface Base { v: 1; action: WriteAction; threadId: string; pub: string; sig: string; ts: number }
export interface PostBody extends Base { action: "post"; topic: Topic; body: string; attach?: Attach; nick?: string }
export interface CommentBody extends Base { action: "comment"; body: string; nick?: string }
export interface ReportBody extends Base { action: "report"; targetId: string; reason: ReportReason }
export interface DeleteBody extends Base { action: "delete"; targetId: string }
export type WriteBody = PostBody | CommentBody | ReportBody | DeleteBody;

const COMMON = ["v", "action", "threadId", "pub", "sig", "ts"];
const KEYS: Record<WriteAction, string[]> = {
  post: [...COMMON, "topic", "body", "attach", "nick"],
  comment: [...COMMON, "body", "nick"],
  report: [...COMMON, "targetId", "reason"],
  delete: [...COMMON, "targetId"],
};
const REQUIRED: Record<WriteAction, string[]> = {
  post: [...COMMON, "topic", "body"], comment: [...COMMON, "body"], report: KEYS.report, delete: KEYS.delete,
};
const B64_PUB = /^[A-Za-z0-9+/]{43}=$/;
const B64_SIG = /^[A-Za-z0-9+/]{86}==$/;
export const THREAD_RE = /^[0-9a-f]{32}$/;
export const TARGET_RE = /^(?:[0-9a-f]{32}|c-[0-9a-f]{12})$/;
const bad = (): never => { throw new StoryError("schema", 400); };
function nickOf(v: unknown): string | undefined {
  if (v === undefined) return undefined;
  const r = checkNick(v);
  if (!r.ok) throw new StoryError("nick", 400);
  return r.nick;
}

function bodyOf(v: unknown, max: number): string {
  if (typeof v !== "string") return bad();
  const t = normBody(v);
  if (t.length === 0 || [...t].length > max || t !== v) return bad(); // 서명한 값이 정규화된 값과 달라도 거절(B12: 기기가 정규화 후 서명)
  return t;
}

export function parseWriteBody(raw: unknown): WriteBody {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return bad();
  const o = raw as Record<string, unknown>;
  const action = o.action;
  if (action !== "post" && action !== "comment" && action !== "report" && action !== "delete") return bad();
  for (const k of Object.keys(o)) if (!KEYS[action].includes(k)) return bad();
  for (const k of REQUIRED[action]) if (o[k] === undefined) return bad();
  const { v, threadId, pub, sig, ts } = o;
  if (v !== 1) return bad();
  if (typeof threadId !== "string" || !THREAD_RE.test(threadId)) return bad();
  if (typeof pub !== "string" || !B64_PUB.test(pub) || typeof sig !== "string" || !B64_SIG.test(sig)) return bad();
  if (typeof ts !== "number" || !Number.isInteger(ts)) return bad();
  const base: Base = { v: 1, action, threadId, pub, sig, ts };
  if (action === "post") {
    if (typeof o.topic !== "string" || !(TOPICS as readonly string[]).includes(o.topic)) return bad();
    const body = bodyOf(o.body, BODY_MAX);
    let attach: Attach | undefined;
    if (o.attach !== undefined) { try { attach = parseAttach(o.attach); } catch { return bad(); } }
    const nick = nickOf(o.nick);
    return { ...base, action, topic: o.topic as Topic, body, ...(attach ? { attach } : {}), ...(nick ? { nick } : {}) };
  }
  if (action === "comment") { const nick = nickOf(o.nick); return { ...base, action, body: bodyOf(o.body, COMMENT_MAX), ...(nick ? { nick } : {}) }; }
  if (typeof o.targetId !== "string" || !TARGET_RE.test(o.targetId)) return bad();
  if (action === "report") {
    if (typeof o.reason !== "string" || !(REPORT_REASONS as readonly string[]).includes(o.reason)) return bad();
    return { ...base, action, targetId: o.targetId, reason: o.reason as ReportReason };
  }
  return { ...base, action, targetId: o.targetId };
}
