// 쓰기 body strict 스키마(5.279, spec 6절) — 허용 키 집합 정확히 일치, 미지 키 거부, number는 `ts`뿐, 근거는 상수 id만, body ≤2KB(라우트에서 길이 검사).
import krEtfs from "@/lib/data/kr-etf-master.json";
import krStocks from "@/lib/data/kr-stock-master.json";
import {
  COMMENT_NOTE_MAX, POST_NOTE_MAX, REACTIONS, REASON_ID_RE, REPORT_REASONS, STANCES, TOPICS, reasonTopic,
  type Reaction, type ReportReason, type Stance, type Topic,
} from "./constants";
import { HumanError } from "./errors";

export type WriteAction = "post" | "comment" | "report" | "delete";
interface Base { action: WriteAction; ticker: string; pub: string; sig: string; ts: number }
export interface PostBody extends Base { action: "post"; stance: Stance; tags: Topic[]; reasonIds: string[]; note?: string }
export interface CommentBody extends Base { action: "comment"; postId: string; reaction: Reaction; reasonIds: string[]; note?: string }
export interface ReportBody extends Base { action: "report"; targetId: string; reason: ReportReason }
export interface DeleteBody extends Base { action: "delete"; targetId: string }
export type WriteBody = PostBody | CommentBody | ReportBody | DeleteBody;

const KEYS: Record<WriteAction, string[]> = {
  post: ["action", "ticker", "pub", "sig", "ts", "stance", "tags", "reasonIds", "note"],
  comment: ["action", "ticker", "pub", "sig", "ts", "postId", "reaction", "reasonIds", "note"],
  report: ["action", "ticker", "pub", "sig", "ts", "targetId", "reason"],
  delete: ["action", "ticker", "pub", "sig", "ts", "targetId"],
};
const REQUIRED: Record<WriteAction, string[]> = {
  post: ["action", "ticker", "pub", "sig", "ts", "stance", "tags", "reasonIds"],
  comment: ["action", "ticker", "pub", "sig", "ts", "postId", "reaction", "reasonIds"],
  report: KEYS.report, delete: KEYS.delete,
};

let stockCodes: Set<string> | null = null;
let etfCodes: Set<string> | null = null;
function codes() {
  if (!stockCodes) {
    stockCodes = new Set((krStocks as { code: string }[]).map((s) => s.code));
    etfCodes = new Set((krEtfs as { code: string }[]).map((s) => s.code));
  }
  return { stockCodes: stockCodes!, etfCodes: etfCodes! };
}
/** 국내 상장 주식·ETF만(1-b 범위). 서버는 보유를 확인하지 않는다 — 마스터에 있는 종목이면 받는다 */
export const isListedKr = (t: string): boolean => { const c = codes(); return c.stockCodes.has(t) || c.etfCodes.has(t); };
export const isEtf = (t: string): boolean => codes().etfCodes.has(t);

const B64_PUB = /^[A-Za-z0-9+/]{43}=$/; // 32바이트
const B64_SIG = /^[A-Za-z0-9+/]{86}==$/; // 64바이트
const ID_RE = /^[pc]-[0-9a-f]{12}$/;
const bad = (): never => { throw new HumanError("schema", 400); };

function noteOf(v: unknown, max: number): string | undefined {
  if (v === undefined) return undefined;
  if (typeof v !== "string") return bad();
  const t = v.trim();
  if (t.length === 0 || [...t].length > max) return bad();
  return t;
}
function reasonList(v: unknown, min: number, max: number): string[] {
  if (!Array.isArray(v) || v.length < min || v.length > max) return bad();
  const out = v.map((x) => (typeof x === "string" && REASON_ID_RE.test(x) ? x : bad())) as string[];
  if (new Set(out).size !== out.length) return bad();
  return out;
}

export function parseWriteBody(raw: unknown): WriteBody {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return bad();
  const o = raw as Record<string, unknown>;
  const action = o.action;
  if (action !== "post" && action !== "comment" && action !== "report" && action !== "delete") return bad();
  for (const k of Object.keys(o)) if (!KEYS[action].includes(k)) return bad();
  for (const k of REQUIRED[action]) if (o[k] === undefined) return bad();
  const { ticker, pub, sig, ts } = o;
  if (typeof ticker !== "string" || !/^[0-9A-Z]{6}$/.test(ticker) || !isListedKr(ticker)) return bad();
  if (typeof pub !== "string" || !B64_PUB.test(pub) || typeof sig !== "string" || !B64_SIG.test(sig)) return bad();
  if (typeof ts !== "number" || !Number.isInteger(ts)) return bad();
  const base = { action, ticker, pub, sig, ts } as Base;
  if (action === "post") {
    if (typeof o.stance !== "string" || !(STANCES as readonly string[]).includes(o.stance)) return bad();
    if (!Array.isArray(o.tags) || o.tags.length < 1 || o.tags.length > 2) return bad();
    const tags = o.tags.map((t) => (typeof t === "string" && (TOPICS as readonly string[]).includes(t) ? (t as Topic) : bad())) as Topic[];
    if (new Set(tags).size !== tags.length) return bad();
    if (tags.includes("product") && !isEtf(ticker)) return bad(); // `상품 구조`는 ETF만
    const reasonIds = reasonList(o.reasonIds, 1, 2);
    if (!reasonIds.every((r) => tags.includes(reasonTopic(r)))) return bad();
    const note = noteOf(o.note, POST_NOTE_MAX);
    return { ...base, action, stance: o.stance as Stance, tags, reasonIds, ...(note ? { note } : {}) };
  }
  if (action === "comment") {
    if (typeof o.postId !== "string" || !/^p-[0-9a-f]{12}$/.test(o.postId)) return bad();
    if (typeof o.reaction !== "string" || !(REACTIONS as readonly string[]).includes(o.reaction)) return bad();
    const reasonIds = reasonList(o.reasonIds, 0, 1);
    if (reasonIds.some((r) => reasonTopic(r) === "product" && !isEtf(ticker))) return bad();
    const note = noteOf(o.note, COMMENT_NOTE_MAX);
    return { ...base, action, postId: o.postId, reaction: o.reaction as Reaction, reasonIds, ...(note ? { note } : {}) };
  }
  if (typeof o.targetId !== "string" || !ID_RE.test(o.targetId)) return bad();
  if (action === "report") {
    if (typeof o.reason !== "string" || !(REPORT_REASONS as readonly string[]).includes(o.reason)) return bad();
    return { ...base, action, targetId: o.targetId, reason: o.reason as ReportReason };
  }
  return { ...base, action, targetId: o.targetId };
}
