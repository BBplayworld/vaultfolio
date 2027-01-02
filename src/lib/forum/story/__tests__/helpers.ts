import { topicWords } from "../writer";
// 이야기 테스트 공용 — 메모리 저장소·서명된 body 생성
import { toBase64 } from "@/lib/cloud-sync/crypto";
import { buildComment, buildDelete, buildPost, buildReport } from "../client";
import { parseWriteBody, type WriteBody } from "../request";
import type { StoryStorage } from "../store";
import type { Attach } from "../types";
import type { Drafter } from "../llm";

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

const SOURCE_WORDS = ["해운", "제지", "수산", "가구", "게임", "통신", "식품", "건설", "항공", "섬유", "유통", "교육", "관광", "인쇄", "목재", "철강", "물류", "의류", "농기계", "완구"];
/** 정기 글 재료 목 — 서로 다른 소식 20건(재료가 없으면 글을 쓰지 않는다) */
export const topicSource = async () => SOURCE_WORDS.map((w, i) => ({ fact: `${w} ${w}창고를 새로 열었어요`, src: "example.com", date: "2026-12-30", region: i % 3 ? ("kr" as const) : ("global" as const), group: i % 2 ? ("news" as const) : ("interest" as const) }));

/** 정기 글 재료 요약·쓰기·뜻 검수 목 — 쓰기 입력이면 검사를 통과하는 후보(호출마다 낱말이 달라 최근 글과 겹치지 않는다), 검수 입력이면 전부 통과 */
const A = ["가람", "나래", "라온", "마루", "바람", "새벽", "아침", "자두", "초록", "타래", "파도", "하늘"], B = ["길", "숲", "골", "뜰", "못"];
const OPEN = ["얘기를 우연히 들었어요", "일에 눈길이 머물렀네요", "글을 천천히 넘겨 봤어요", "대목이 오래 남더라고요", "이야기로 아침을 열었어요", "한 줄이 계속 맴돌아요"];
const MID = ["메모장에 따로 적어 뒀어요", "곁에 두고 다시 생각했어요", "예전 기억이 문득 떠올랐어요", "가족과 잠깐 나눠 봤어요", "산책길에 곱씹어 봤어요", "달력에 표시해 두었어요", "커피 한 잔 사이에 살폈어요"];
const END = ["천천히 지켜보려는 마음이에요", "서두를 일은 아니라 느꼈어요", "다른 분들 생각이 궁금했어요", "아직 모르는 게 많더라고요", "조금 더 알아볼 참이에요"];
let voiceCount = 0;
export function okVoice(input: unknown): any { // 목 출력
  const i = input as { 후보?: { 번호: number }[]; 제목?: { 번호: number; 제목: string }[]; 보유배경?: { 이름: string }[]; 오늘주제?: { 키워드: string[] } };
  if (i.후보) return { 판정: i.후보.map((c) => ({ 번호: c.번호, 조언없음: true, 사실일치: true, 보유일치: true, 주제반영: true, 연결: true, 지어냄없음: true, 비중문법: true, 새로움: true, 자연: true })) };
  if (i.제목) return { items: i.제목.map((t) => ({ 번호: t.번호, 요약: `${topicWords(t.제목).slice(0, 2).join(" ")} 일이 ${A[t.번호 % A.length]}${B[Math.floor(t.번호 / A.length) % B.length]}에서 나왔어요`, 단위: "섹터" })) };
  const n = voiceCount++;
  const t = `${A[n % A.length]}${B[Math.floor(n / A.length) % B.length]}`;
  const word = i.오늘주제?.키워드[0] ?? "";
  return { candidates: [{ text: `${t} ${word} ${OPEN[n % 6]}. ${i.보유배경?.[0].이름} 쪽은 ${t}처럼 ${MID[n % 7]}. ${t}답게 ${END[n % 5]}.`, question: `${t} 이야기는 어떻게 보세요?`, tax: [] }] };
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
