import { bodyOf } from "../text";
// 이야기 테스트 공용 — 메모리 저장소·서명된 body 생성
import { toBase64 } from "@/lib/cloud-sync/crypto";
import { buildComment, buildDelete, buildPost, buildReport } from "../client";
import { parseWriteBody, type WriteBody } from "../request";
import type { StoryStorage } from "../store";
import type { Attach } from "../types";
import type { Drafter } from "../llm";
import { openingFrame } from "../voice-rules";

/** 댓글 판정(judge) 호출에는 모두 통과로 답하는 mock — 나머지 종류는 원래 mock */
export const withJudge = (draft: Drafter): Drafter => async (kind, input, signal, hint) =>
  kind === "judge" ? { 판정: (input as { 후보: { 번호: number }[] }).후보.map((c) => ({ 번호: c.번호, 답: true, 자연: true, 어미: true })) } : draft(kind, input, signal, hint);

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
    (n, r) => `주말에 비중 한번 확인했어요. ${r} 이번에 보니 ${n}이 @@%였어요.`,
    (n, r) => `오늘은 짬 내서 구성 확인했어요. ${r} 지금은 ${n}이 @@% 수준이에요.`,
    (n, r) => `분기 끝나서 비중 살펴봤어요. ${r} 보니까 ${n}은 @@%예요.`,
  ],
  질문: [
    (n, r) => `분야 비중이 궁금한 게 있어요. ${r} 지금 @@%예요. 다들 ${n}은 분야로 어떻게 나누세요?`,
    (n, r) => `${n} 비중이 궁금해서 물어봐요. ${r} 그게 @@%예요. ${n}이랑 분야 쏠림은 어느 정도까지 편하세요?`,
    (n, r) => `질문이 있어요. 분야 비중이 @@%예요. ${r} 이럴 때 ${n}은 따로 나누는 게 맞는지 다들 어떻게 보세요?`,
    (n, r) => `여쭤볼 게 있어요. 분야 비중이 @@%예요. ${r} ${n}이랑 분야가 헷갈려요. 다들 ${n}은 어디까지 두세요?`,
    (n, r) => `다들 어떻게 하는지 궁금해요. ${r} 지금 @@%인데 ${n} 쪽은 어디까지 늘려도 편한가요?`,
    (n, r) => `한 가지 물어볼게요. ${r} 비중이 @@%라서요. ${n}은 보통 얼마나 두시는지 궁금해요?`,
  ],
};
const okCount: Record<string, number> = {};
let tailCount = 0;
const TAILS = ["아직은 처음 정한 모습과 비슷해요.", "지수 쪽은 그대로인 느낌이에요.", "분야 구성은 그대로 두고 봤어요.", "해외 쪽도 이유는 그대로예요.", "국내 쪽 메모도 다시 맞춰 봤어요.", "개별 회사 이유는 아직 맞아요."];
let rsCount = 0; // 이유 문장은 전체 호출에 걸쳐 돌려 쓴다(최근 글과 3어절 구절이 겹치는 flaky 방지)
/** 소재 줄(`계좌: 연금저축 — …`·`참고한 사람: 린치 — …`)에서 '내 이유' 문장을 만든다 — 소재의 말(label)을 넣어 검증기 why0·scope를 통과 */
const reasonSentence = (lines: string[] | undefined, n: number): string => {
  const m = (lines ?? [])[0]?.match(/^(계좌|전략|참고한 사람): ([^—]+?) —/);
  if (!m) return ["제가 오래 두려고 이 구성으로 골랐어요.", "제가 단순해서 이 구성으로 짰어요.", "제가 마음 편하려고 이렇게 나눴어요.", "제가 따로 볼 게 적어서 이렇게 골랐어요.", "제가 자주 안 보려고 이렇게 모았어요.", "제가 하나씩 챙기기 싫어서 이렇게 묶었어요."][n % 6];
  const label = m[2].trim();
  if (m[1] === "참고한 사람") return [`${label} 말처럼 제가 단순하게 가려고 해요.`, `${label} 얘기를 보고 제가 따라가 보려고 해요.`, `제가 ${label} 원칙을 참고해서 짰어요.`, `${label}처럼 제가 한 가지만 보려고 잡았어요.`, `제가 ${label}의 방식을 닮고 싶어서 골랐어요.`, `${label} 이야기를 읽고 닮고 싶어서 제가 이렇게 정했어요.`][n % 6].replace(/그런데/, "");
  return [`${label}에는 ETF를 제가 마음 편해서 넣었어요.`, `${label}에는 ETF를 제가 오래 두려고 담았어요.`, `제가 ETF를 ${label}에 넣은 건 단순해서예요.`, `${label}에는 ETF를 제가 편하게 쓰려고 넣었어요.`, `제가 ETF는 ${label}에 따로 두려고 모아 뒀어요.`, `${label}에 ETF를 제가 깔끔하게 두려고 넣었어요.`][n % 6];
};
/** 새 형식 모의 출력 — 입력 `유형`의 목적(고민·공유·점검·질문)에 맞는 템플릿을 돌려 쓴다(다양성 검사 통과) */
const FILL = ["메모장에 이유를 적어 두었거든요.", "주말에 천천히 읽어 보는 중이에요.", "가족에게 설명하듯 정리해 봤어요.", "처음 적은 기록과 나란히 놓고 봤어요.", "커피 마시면서 한 줄씩 챙겨 봤어요.", "마음이 급해지지 않게 천천히 보려고요.", "달력에 확인할 날을 표시해 두었어요.", "손으로 표를 그려 가며 따져 봤어요.", "잊기 전에 생각을 남겨 두려고요.", "퇴근길에 문득 떠올라서 열어 봤어요.", "예전 노트를 꺼내서 비교해 봤어요.", "아침마다 조금씩 읽어 두는 편이에요.", "설명이 막히는 부분을 골라 적었어요.", "혼자 정한 약속을 다시 떠올렸어요."];
let fillCount = 0;
/** 정기 글(가운데 평서문 3문장 이상 요청)이면 겹치지 않는 문장을 끝 문장 앞에 채운다 */
export function okVoice(input: unknown): { text: string } {
  const v = baseVoice(input);
  if (!(input as { 유형?: string }).유형?.includes("3문장 이상")) return v;
  const sens = v.text.split(/(?<=[.!?])\s+/);
  const own = () => bodyOf(sens.filter((x) => !x.includes("{사실2}")).join(" ")).length;
  while (own() < 4 && sens.length < 5) sens.splice(Math.max(1, sens.length - 1), 0, FILL[fillCount++ % FILL.length]); // 계좌·사실 문장은 후처리에서 합쳐질 수 있어 한 문장 넉넉히
  return { text: sens.join(" ") };
}
function baseVoice(input: unknown): { text: string } {
  const i = input as { 구성: string[]; 자리표시?: Record<string, string>; 유형?: string; 짚을지점?: string[]; 소재?: string[] };
  const pct = i.짚을지점?.join(" ").match(/(\d+)%/)?.[1] ?? "30";
  const kind = i.유형?.match(/이 글의 목적 — (고민|공유|점검|질문)/)?.[1] ?? "고민";
  const arr = OK_T[kind];
  const n = (okCount[kind] = (okCount[kind] ?? -1) + 1);
  const subj = (i as { 자리표시?: Record<string, string> }).자리표시?.["{사실1}"]?.replace(/ 비중을 말하는 한 문장$/, "") ?? i.구성[0];
  // 오늘 이미 쓴 첫 문장 틀(입력 `오늘첫문장`)은 피한다
  const used = ((i as { 오늘첫문장?: string[] }).오늘첫문장 ?? []).map((x) => openingFrame(x, i.구성));
  const rs = reasonSentence(i.소재, rsCount++);
  let k = 0;
  while (k < arr.length - 1 && used.includes(openingFrame(arr[(n + k) % arr.length](subj, rs).split(/(?<=[.!?])\s+/)[0], i.구성))) k += 1;
  const raw = arr[(n + k) % arr.length](subj, rs);
  const tags = Object.keys((i as { 자리표시?: Record<string, string> }).자리표시 ?? {}).filter((t) => t !== "{세금}"); // {세금}은 빠뜨려도 코드가 넣는다
  const tail = kind === "점검" && tags.length ? ` ${TAILS[tailCount++ % TAILS.length]}` : ""; // 점검 글은 결과 한 줄로 끝낸다(최근 글과 겹치지 않게 돌려 씀)
  // 비중 숫자를 받지 않은 정기 글 입력이면 % 문장 없이 쓴다
  if ((i as { 유형?: string }).유형?.includes("3문장 이상") && !i.자리표시?.["{사실1}"] && !/\d\s?%/.test(i.짚을지점?.join(" ") ?? "")) return { text: [...raw.split(/(?<=[.!?])\s+/).filter((x) => !x.includes("@@")), `${(i as { 대상?: string }).대상 ?? i.구성[0]}부터 ${FILL[fillCount++ % FILL.length]}`, ...tags.map((x) => `${x}.`)].join(" ") };
  if (!tags.length) return { text: raw.replace(/@@/g, pct) };
  // 자리표시 입력이면 %가 든 문장을 {사실1}로 바꾸고(없으면 두 번째 자리에 삽입), 나머지 자리표시는 이어 붙인다
  const sens = raw.match(/[^.?!]+[.?!]/g) ?? [raw];
  const at = sens.findIndex((x) => x.includes("@@"));
  if (kind === "공유") return { text: [sens[0], sens[1], ...tags.map((t) => `${t}.`)].map((x) => x.trim()).join(" ") };
  const rest = tags.filter((t) => t !== "{사실1}");
  if (tags.includes("{사실1}")) { if (at >= 0) sens[at] = (sens[at].trim().endsWith("?") ? "" : "") + "{사실1}."; else sens.splice(Math.min(2, sens.length), 0, "{사실1}."); }
  else if (at >= 0) sens[at] = "분야 비중이 제일 커서 신경 쓰여요.";
  for (const t of rest) sens.splice(Math.min(2, sens.length), 0, `${t}.`);
  if (sens.length > 5) { const o = sens.findIndex((x) => x.includes("{사실2}")); if (o >= 0) sens.splice(o, 1); } // 선택 항목부터 뺀다(이유 문장 보존)
  while (sens.length > (kind === "공유" ? 4 : 5)) { let k = sens.findIndex((x, j) => j > 0 && j < sens.length - 1 && !x.includes("{") && !x.includes("제가")); if (k < 0) k = sens.findIndex((x, j) => j > 0 && j < sens.length - 1 && !x.includes("{")); if (k < 0) break; sens.splice(k, 1); }
  return { text: sens.map((x) => x.trim()).join(" ").replace(/@@/g, pct) + tail };
}

/** 카운터 만료까지 흉내내는 메모리 저장소 — Redis COUNTER_SCRIPT처럼 만료는 처음 만들 때만 건다 */
export function ttlStorage(now: () => number) {
  const st = memStorage(), until = new Map<string, number>();
  st.incrementCounter = async (k: string, by: number, ttl: number) => {
    if ((until.get(k) ?? Infinity) <= now()) { st.counters.delete(k); until.delete(k); }
    const n = (st.counters.get(k) ?? 0) + by; st.counters.set(k, n);
    if (!until.has(k)) until.set(k, now() + ttl * 1000);
    return n;
  };
  return st;
}
