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
// 템플릿마다 낱말이 모두 달라 최근 5글과 3어절 구절이 겹치지 않는다(다양성 검사 통과). 모두 분야·비중 말과 느낌·물음을 가진다
const OK_T: ((n: string) => string)[] = [
  (n) => `${n}이 먼저 눈에 들어와요. 분야 비중이 한쪽으로 모인 건 아닌지 궁금하네요. 다들 ${n}은 분야랑 따로 보세요?`,
  (n) => `요즘 ${n}을 자주 열어 봐요. 분야 비중을 다시 보니 제법 쏠린 것 같아요. 다른 분들은 ${n}을 어떻게 나누세요?`,
  (n) => `그냥 ${n} 얘기부터 꺼내 볼게요. 분야 비중을 정리하다 보니 싶은 마음이 들었어요. ${n}은 분야에서 얼마나 두세요?`,
  (n) => `가끔 ${n}만 생각나더라고요. 분야 비중표를 쓱 보니 헷갈려요. ${n}이랑 분야를 같이 묶어 보세요?`,
  (n) => `새삼 ${n}이 크게 보이네요. 분야 비중이 이 정도면 괜찮은지 모르겠어요. ${n}은 어떤 기준으로 보세요?`.replace("괜찮은지", "맞는지"),
  (n) => `문득 ${n} 쪽으로 눈이 가요. 분야 비중이 무거운 편이라 신경 쓰이네요. ${n}은 어디서부터 나누세요?`,
];
/** 새 형식 모의 출력 — 호출마다 다른 템플릿이라 다양성 검사(최근 5글)를 통과한다 */
export function okVoice(input: unknown): { text: string } {
  const i = input as { 구성: string[] };
  return { text: OK_T[okN++ % OK_T.length](i.구성[0]) };
}
