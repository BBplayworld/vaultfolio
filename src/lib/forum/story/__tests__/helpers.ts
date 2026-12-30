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
let okN = 0;
const OK_LEAD = ["", "문득 ", "요즘 ", "그냥 ", "가끔 ", "새삼 "], OK_Q = ["따로 보세요?", "나눠 두세요?", "어떻게 가르세요?"], OK_MID = ["한쪽으로 모여 있는 건 아닌지 궁금하네요.", "한쪽으로 모인 건 아닌지 싶어요.", "한쪽으로 쏠렸나 모르겠어요."];
/** 새 형식 모의 출력 — 호출마다 첫 어절·끝맺음이 달라 다양성 검사(최근 5글)를 통과한다 */
export function okVoice(input: unknown): { text: string } {
  const i = input as { 구성: string[] };
  const name = i.구성[0], k = okN++;
  return { text: `${OK_LEAD[k % 6]}${name}이 눈에 들어와요. 분야 비중이 ${OK_MID[k % 3]} 다들 ${name}은 ${OK_Q[k % 3]}` };
}
