// 사람 글 테스트 공용 — 메모리 저장소·서명된 body 생성
import { deriveRoomKeys } from "../identity";
import { buildCommentBody, buildDeleteBody, buildPostBody, buildReportBody } from "../client";
import type { HumanStorage } from "../store";
import { parseWriteBody } from "../request";
import { toBase64 } from "@/lib/cloud-sync/crypto";

export const STOCK = "098120";
export const ETF = "0193M0";
export const NOTE_OK = "배당 소식이 궁금해요";

export function memStorage(): HumanStorage & { data: Map<string, unknown>; counters: Map<string, number> } {
  const data = new Map<string, unknown>(); const counters = new Map<string, number>(); const locks = new Set<string>();
  return {
    data, counters,
    forumGet: async <T,>(k: string) => (data.has(k) ? (JSON.parse(JSON.stringify(data.get(k))) as T) : null),
    forumSet: async (k: string, v: unknown) => { data.set(k, JSON.parse(JSON.stringify(v))); },
    acquireLock: async (k: string) => { if (locks.has(k)) return null; locks.add(k); return "t"; },
    releaseLock: async (k: string) => { locks.delete(k); },
    incrementCounter: async (k: string, by: number) => { const n = (counters.get(k) ?? 0) + by; counters.set(k, n); return n; },
  };
}
export const seedOf = (n: number) => toBase64(new Uint8Array(32).fill(n));
export const keysFor = (n: number, ticker = STOCK) => deriveRoomKeys(seedOf(n), ticker);
export const post = async (n: number, ts: number, o: { ticker?: string; note?: string } = {}) => {
  const k = await keysFor(n, o.ticker ?? STOCK);
  return parseWriteBody(await buildPostBody(k, { ticker: o.ticker ?? STOCK, stance: "watch", tags: ["earnings"], reasonIds: ["earnings:p1"], note: o.note }, ts));
};
export const comment = async (n: number, ts: number, postId: string) => {
  const k = await keysFor(n);
  return parseWriteBody(await buildCommentBody(k, { ticker: STOCK, postId, reaction: "curious", reasonIds: [] }, ts));
};
export const report = async (n: number, ts: number, targetId: string) => {
  const k = await keysFor(n);
  return parseWriteBody(await buildReportBody(k, { ticker: STOCK, targetId, reason: "ad" }, ts));
};
export const del = async (n: number, ts: number, targetId: string) => {
  const k = await keysFor(n);
  return parseWriteBody(await buildDeleteBody(k, { ticker: STOCK, targetId }, ts));
};
