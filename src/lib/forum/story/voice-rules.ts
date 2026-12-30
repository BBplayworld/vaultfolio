/** AI 말투 공용 규칙 — 정기 글·첫 댓글·종합이 같은 기준을 쓰도록 한 곳에 둔다(대표 12-30: 내 자산은 1인칭 직접 서술, 글 목적은 첫 문장에). 서버 전송·저장 값 변경 0 */
import type { VoiceType } from "./compose-ai";

/** 글 목적 4종 — 글마다 1개를 정하고 첫 문장이 그 목적을 직접 말한다 */
export type PurposeKind = "concern" | "share" | "review" | "ask";
export const PURPOSE_KINDS: readonly PurposeKind[] = ["concern", "share", "review", "ask"];

/** 유형 → 목적 (worry는 고민/질문 중 무작위, news는 소식을 계기로 한 질문) */
export function purposeKindOf(type: VoiceType, rand: () => number = Math.random): PurposeKind {
  if (type === "worry") return rand() < 0.5 ? "concern" : "ask";
  if (type === "opinion") return "share";
  if (type === "check") return "review";
  return "ask";
}

/** 프롬프트에 넣는 목적별 지시(첫 문장 표현 예시는 한 가지일 뿐 베끼지 않기) */
export const PURPOSE_RULE: Record<PurposeKind, string> = {
  concern: "고민: 첫 문장에서 '비중 때문에 고민이에요'처럼 걱정되는 점을 직접 말하고, 마지막은 걱정을 한 번 더 말하거나 물음으로 끝내세요.",
  share: "공유: 첫 문장에서 '내 포트폴리오 공유해요'처럼 보여 주려는 글임을 직접 말하고, 간단히 소개한 뒤 가볍게 끝내세요(물음은 있어도 없어도 됩니다).",
  review: "점검: 첫 문장에서 '구성 점검해 봤어요'처럼 점검했다고 직접 말하고, 마지막 문장은 점검해 보니 어떤지 결과를 한 줄로 말하세요(물음 없이).",
  ask: "질문: 첫 문장에서 '비율이 궁금한 게 있어요'처럼 묻고 싶은 것이 있다고 직접 말하고, 마지막 문장은 반드시 물음(?)으로 끝내세요.",
};

/** 첫 문장의 목적 표지 */
const MARKERS: Record<PurposeKind, RegExp> = {
  concern: /고민|걱정|신경\s?쓰|마음에\s?걸|망설|헷갈|부담|불안|치우친|몰려\s?있는\s?게\s?걸/,
  share: /공유|소개|보여\s?드|보여\s?주|올려|적어\s?봐|이런\s?구성|이렇게\s?(?:담|구성|들고|가지|두)/,
  review: /점검|돌아봤|훑어봤|확인해\s?봤|살펴봤|다시\s?봤|쭉\s?봤|정리해\s?봤|들여다봤/,
  ask: /궁금|물어|질문|여쭤|알려\s?주|묻고|어떻게\s?(?:하|가져|두|보|나누)/,
};
export const firstSentenceOk = (kind: PurposeKind, first: string): boolean => MARKERS[kind].test(first) || (kind === "ask" && /[?？]\s*$/.test(first));

/** 사실 문장(비중·보유·구성 서술) 판별 — % 숫자·구성 말·종목 이름이 든 문장 */
const FACT_WORDS = /\d+\s?%|비중|분야|ETF|해외|국내|지수|개별|종목|몰려|쏠려|몰렸|차지|섞여|담고/;
/** 제3자 관찰 화법 — 내 자산을 남 얘기하듯 말하는 어미 */
const OBS_END = /더라고요|던데요|나와\s?있네요|차지하고\s?있더라|로\s?보이네요|게\s?되더라고요|더라구요|더라니까요|보이더라/;
/** 강조형 '30%나'·'35%나' */
const NA_EMPH = /\d+\s?%나(?![가-힣])/;
export function obsHit(sentence: string, names: string[]): string | null {
  const factual = FACT_WORDS.test(sentence) || names.some((n) => n && sentence.includes(n));
  if (!factual) return null;
  return sentence.match(NA_EMPH)?.[0] ?? sentence.match(OBS_END)?.[0] ?? null;
}

/** 목적에 맞는 마무리인지 — 못 맞추면 사유 코드 */
export function endingCheck(kind: PurposeKind, sentences: string[], text: string): string | null {
  const last = sentences[sentences.length - 1] ?? "";
  const asks = /[?？]\s*$/.test(text);
  if (kind === "ask") return asks ? null : "pend";
  if (kind === "concern") return asks || /고민|걱정|신경|걸려|걸리|부담|불안|헷갈|망설|모르겠|어려|무거|같아요|싶어요/.test(last) ? null : "pend";
  if (kind === "review") return asks || !/\d+\s?%|분야|국내|해외|지수|개별|비중|벗어|그대로|비슷|맞|많|적|크|작|높|낮|괜찮/.test(last) ? "pend" : null;
  return sentences.length > 3 ? "pend" : null; // share: 간단한 소개(3문장 이내), 물음은 선택
}
