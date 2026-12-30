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
// 목적(고민·공유·점검·질문)별 템플릿 — 낱말이 모두 달라 최근 5글과 3어절 구절이 겹치지 않는다. 첫 문장이 목적을 직접 말한다
const OK_T: Record<string, ((n: string) => string)[]> = {
  고민: [
    (n) => `비중 때문에 고민이에요. ${n}이 먼저 눈에 들어와요. @@%예요. 다들 ${n}은 분야랑 따로 보세요?`,
    (n) => `요즘 분야 쏠림이 걱정이에요. ${n}을 자주 열어 봐요. 그중 한 쪽이 @@%예요. 분야 비중이 이 정도면 신경 쓰이네요.`,
    (n) => `솔직히 ${n} 비중이 부담이에요. @@%라서 쓱 보니 한쪽으로 모인 것 같아요. ${n}은 분야에서 어디서부터 나누세요?`,
    (n) => `사실 분야 비중이 헷갈려요. ${n}만 @@%로 크게 보여서요. 분야 비중이 이 정도가 맞는지 모르겠어요.`,
  ],
  공유: [
    (n) => `제 포트폴리오 공유해요. 분야 비중은 ${n} 중심이에요.`,
    (n) => `이번 구성 소개해요. ${n} 위주로 분야 비중을 맞췄어요.`,
    (n) => `가상 구성 한번 공유해요. ${n}이 한쪽에 모여 있어요. 다들 ${n}은 분야랑 따로 어떻게 두세요?`,
    (n) => `오늘은 분야 구성 올려 봐요. ${n} 쪽이 무게가 있어요.`,
    (n) => `요즘 담은 구성 소개할게요. 비중으로 보면 ${n}이 앞에 있어요.`,
    (n) => `자랑은 아니지만 공유해요. ${n}과 분야 비중을 나란히 놨어요.`,
  ],
  점검: [
    (n) => `연말이라 구성 점검해 봤어요. ${n}이 먼저 보여요. 분야 비중은 한쪽으로 모인 편이에요.`,
    (n) => `이번엔 분야 비중 점검해 봤어요. ${n}을 중심으로 쭉 봤어요. 결과는 분야가 한쪽에 많은 편이에요.`,
    (n) => `구성 다시 봤어요. ${n} 비중부터 확인해 봤어요. 분야는 그대로예요.`,
    (n) => `오랜만에 분야 구성 점검해 봤어요. ${n}이 눈에 띄어요. 비중은 처음과 비슷해요.`,
  ],
  질문: [
    (n) => `분야 비중이 궁금한 게 있어요. ${n}이 한쪽으로 모인 것 같아서요. 다들 ${n}은 분야로 어떻게 나누세요?`,
    (n) => `${n} 비중이 궁금해서 물어봐요. ${n}이랑 분야 쏠림은 어느 정도까지 편하세요?`,
    (n) => `질문이 있어요. 분야 비중에서 ${n}은 따로 나누는 게 맞는지 다들 ${n}은 어떻게 보세요?`,
    (n) => `여쭤볼 게 있어요. ${n}이랑 분야 비중이 헷갈려요. 다들 ${n}은 어디까지 두세요?`,
  ],
};
const okCount: Record<string, number> = {};
/** 새 형식 모의 출력 — 입력 `유형`의 목적(고민·공유·점검·질문)에 맞는 템플릿을 돌려 쓴다(다양성 검사 통과) */
export function okVoice(input: unknown): { text: string } {
  const i = input as { 구성: string[]; 유형?: string; 짚을지점?: string[] };
  const pct = i.짚을지점?.join(" ").match(/(\d+)%/)?.[1] ?? "30";
  const kind = i.유형?.match(/이 글의 목적 — (고민|공유|점검|질문)/)?.[1] ?? "고민";
  const arr = OK_T[kind];
  const n = (okCount[kind] = (okCount[kind] ?? -1) + 1);
  return { text: arr[n % arr.length](i.구성[0]).replace(/@@/g, pct) };
}
