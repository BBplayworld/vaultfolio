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
// 목적(고민·공유·점검·질문)별 템플릿 — 낱말이 모두 달라 최근 5글과 3어절 구절이 겹치지 않는다. 첫 문장이 목적을 직접 말하고, r은 '내 이유' 문장(소재)
const OK_T: Record<string, ((n: string, r: string) => string)[]> = {
  고민: [
    (n, r) => `비중 때문에 고민이에요. ${r} @@%예요. 다들 ${n}은 분야랑 따로 보세요?`,
    (n, r) => `요즘 분야 쏠림이 걱정이에요. ${r} 그중 한 쪽이 @@%예요. 분야 비중이 이 정도면 신경 쓰이네요.`,
    (n, r) => `솔직히 ${n} 비중이 부담이에요. ${r} @@%라서 한쪽으로 모인 것 같아요.`,
    (n, r) => `사실 분야 비중이 헷갈려요. ${r} ${n}만 @@%로 크게 보여서요. 분야 비중이 이 정도가 맞는지 모르겠어요.`,
  ],
  공유: [
    (n, r) => `제 포트폴리오 공유해요. ${r} 분야 비중은 ${n} 중심이에요.`,
    (n, r) => `이번 구성 소개해요. ${r} ${n} 위주로 분야 비중을 맞췄어요.`,
    (n, r) => `가상 구성 한번 공유해요. ${r} ${n}이 한쪽에 모여 있어요.`,
    (n, r) => `오늘은 분야 구성 보여 드려요. ${r} ${n} 쪽이 무게가 있어요.`,
    (n, r) => `요즘 담은 구성 소개할게요. ${r} 비중으로 보면 ${n}이 앞에 있어요.`,
    (n, r) => `자랑은 아니지만 공유해요. ${r} ${n}과 분야 비중을 나란히 놨어요.`,
  ],
  점검: [
    (n, r) => `연말이라 구성 점검해 봤어요. ${r} ${n} 비중이 @@%예요.`,
    (n, r) => `이번엔 분야 비중 점검해 봤어요. ${r} 결과는 ${n}이 @@%예요.`,
    (n, r) => `구성 다시 봤어요. ${r} 분야 중 ${n}이 @@%쯤 돼요.`,
    (n, r) => `오랜만에 분야 구성 점검해 봤어요. ${r} 비중은 ${n}이 @@% 정도예요.`,
  ],
  질문: [
    (n, r) => `분야 비중이 궁금한 게 있어요. ${r} 지금 @@%예요. 다들 ${n}은 분야로 어떻게 나누세요?`,
    (n, r) => `${n} 비중이 궁금해서 물어봐요. ${r} 그게 @@%예요. ${n}이랑 분야 쏠림은 어느 정도까지 편하세요?`,
    (n, r) => `질문이 있어요. 분야 비중이 @@%예요. ${r} 이럴 때 ${n}은 따로 나누는 게 맞는지 다들 어떻게 보세요?`,
    (n, r) => `여쭤볼 게 있어요. 분야 비중이 @@%예요. ${r} ${n}이랑 분야가 헷갈려요. 다들 ${n}은 어디까지 두세요?`,
  ],
};
const okCount: Record<string, number> = {};
let rsCount = 0; // 이유 문장은 전체 호출에 걸쳐 돌려 쓴다(최근 글과 3어절 구절이 겹치는 flaky 방지)
/** 소재 줄(`계좌: 연금저축 — …`·`참고한 사람: 린치 — …`)에서 '내 이유' 문장을 만든다 — 소재의 말(label)을 넣어 검증기 why0·scope를 통과 */
const reasonSentence = (lines: string[] | undefined, n: number): string => {
  const m = (lines ?? [])[0]?.match(/^(계좌|전략|참고한 사람): ([^—]+?) —/);
  if (!m) return ["제가 오래 두려고 이 구성으로 골랐어요.", "제가 단순해서 이 구성으로 짰어요.", "제가 마음 편하려고 이렇게 나눴어요."][n % 3];
  const label = m[2].trim();
  if (m[1] === "참고한 사람") return [`${label} 말처럼 제가 단순하게 가려고 해요.`, `${label} 얘기를 보고 제가 따라가 보려고 해요.`, `제가 ${label} 원칙을 참고해서 짰어요.`][n % 3].replace(/그런데/, "");
  return [`${label}에는 ETF를 제가 마음 편해서 넣었어요.`, `${label}에는 ETF를 제가 오래 두려고 담았어요.`, `제가 ETF를 ${label}에 넣은 건 단순해서예요.`][n % 3];
};
/** 새 형식 모의 출력 — 입력 `유형`의 목적(고민·공유·점검·질문)에 맞는 템플릿을 돌려 쓴다(다양성 검사 통과) */
export function okVoice(input: unknown): { text: string } {
  const i = input as { 구성: string[]; 유형?: string; 짚을지점?: string[]; 소재?: string[] };
  const pct = i.짚을지점?.join(" ").match(/(\d+)%/)?.[1] ?? "30";
  const kind = i.유형?.match(/이 글의 목적 — (고민|공유|점검|질문)/)?.[1] ?? "고민";
  const arr = OK_T[kind];
  const n = (okCount[kind] = (okCount[kind] ?? -1) + 1);
  return { text: arr[n % arr.length](i.구성[0], reasonSentence(i.소재, rsCount++)).replace(/@@/g, pct) };
}
