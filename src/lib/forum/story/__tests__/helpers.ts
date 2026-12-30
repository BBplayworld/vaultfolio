// 이야기 테스트 공용 — 메모리 저장소·서명된 body 생성
import { toBase64 } from "@/lib/cloud-sync/crypto";
import { buildComment, buildDelete, buildPost, buildReport } from "../client";
import { parseWriteBody, type WriteBody } from "../request";
import type { StoryStorage } from "../store";
import type { Attach } from "../types";

export const NOTE_OK = "배당 소식이 궁금해요";
export const seedOf = (n: number) => toBase64(new Uint8Array(32).fill(n));
export const tid = (n: number) => n.toString(16).padStart(32, "0");

export function memStorage(): StoryStorage & { data: Map<string, unknown>; counters: Map<string, number> } {
  const data = new Map<string, unknown>(); const counters = new Map<string, number>(); const locks = new Set<string>();
  return {
    data, counters,
    forumGet: async <T,>(k: string) => (data.has(k) ? (JSON.parse(JSON.stringify(data.get(k))) as T) : null),
    forumSet: async (k: string, v: unknown) => { data.set(k, JSON.parse(JSON.stringify(v))); },
    forumDel: async (k: string) => { data.delete(k); },
    acquireLock: async (k: string) => { if (locks.has(k)) return null; locks.add(k); return "t"; },
    releaseLock: async (k: string) => { locks.delete(k); },
    incrementCounter: async (k: string, by: number) => { const n = (counters.get(k) ?? 0) + by; counters.set(k, n); return n; },
  };
}
export const post = async (n: number, ts: number, o: { body?: string; attach?: Attach; topic?: "sector" | "dividend" } = {}): Promise<WriteBody> =>
  parseWriteBody(await buildPost(seedOf(n), { topic: o.topic ?? "dividend", body: o.body ?? NOTE_OK, attach: o.attach }, ts, tid(n)));
export const comment = async (n: number, ts: number, threadId: string, body = "저도 궁금해요"): Promise<WriteBody> =>
  parseWriteBody(await buildComment(seedOf(n), { threadId, body }, ts));
export const report = async (n: number, ts: number, threadId: string, targetId: string): Promise<WriteBody> =>
  parseWriteBody(await buildReport(seedOf(n), { threadId, targetId, reason: "advice" }, ts));
export const del = async (n: number, ts: number, threadId: string, targetId: string): Promise<WriteBody> =>
  parseWriteBody(await buildDelete(seedOf(n), { threadId, targetId }, ts));

/** 새 정기 글 검증기를 통과하는 목 본문 — 입력(구성·보유기간)에서 문장을 만든다 */
export function okVoice(input: unknown): { text: string; question: string } {
  const i = input as { 구성: { 이름: string; 비중: string }[]; 보유기간: string };
  const a = i.구성[0];
  return { text: `제 가상 구성에서 ${a.이름}이 ${a.비중}로 가장 커요. 가상으로 보유한 지 ${i.보유기간} 됐다는 설정이라 구성을 천천히 들여다보게 돼요. 한쪽으로 모여 있는 건 아닌지 고민이 돼요.`, question: "무엇을 기준으로 나뉘어 있다고 보세요?" };
}
