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
  share: "공유: 첫 문장에서 '제 포트폴리오 공유해요'처럼 보여 주려는 글임을 직접 말하고, 간단히 소개한 뒤 가볍게 끝내세요(물음은 있어도 없어도 됩니다).",
  review: "점검: 첫 문장에서 '구성 점검해 봤어요'처럼 점검했다고 직접 말하고, 마지막 문장은 점검해 보니 어떤지 결과를 한 줄로 말하세요(물음 없이).",
  ask: "질문: 첫 문장에서 '비율이 궁금한 게 있어요'처럼 묻고 싶은 것이 있다고 직접 말하고, 마지막 문장은 반드시 물음(?)으로 끝내세요.",
};

/** 첫 문장의 목적 표지 */
const MARKERS: Record<PurposeKind, RegExp> = {
  concern: /고민|걱정|신경\s?쓰|마음에\s?걸|망설|헷갈|부담|불안|치우친|막막|답답|걸려|걸리|쏠[려린]|몰려/,
  share: /공유|소개|보여\s?드|보여\s?주|올려|올릴게|적어|기록|남겨|이런\s?구성|이렇게\s?(?:담|구성|들고|가지|두)|정리해\s?(?:봤|보|둘|뒀)/,
  review: /점검|돌아봤|돌아보|훑|확인|살펴|다시\s?(?:봤|보)|쭉\s?봤|정리해\s?봤|들여다|체크|짚어|복기/,
  ask: /궁금|물어|질문|여쭤|알려|묻고|어떻게|의견|어떠|어때/,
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

/** 1인칭은 '제'(내 포트폴리오·내가 금지) — 해요체와 어울리지 않는다 */
export const NAE_RE = /(?<![가-힣])내\s?(?:포트폴리오|구성|자산|비중|가\s)/;
/** 한 문장에 연결어미 '라서/이라'가 2번 이상이면 어색(예: '30%라서 몰린 느낌이라') */
export const connDouble = (sentence: string): boolean => (sentence.match(/라서|이라(?=\s|$)|[0-9%]라(?=\s)/g) ?? []).length >= 2;

/** 고민·질문 글의 대상 말 묶음 — 첫 문장의 고민 대상과 마지막 물음 대상이 같아야 한다 */
const GROUPS: [string, string[]][] = [
  ["해외", ["해외", "달러", "환율"]], ["환율", ["해외", "달러", "환율"]], ["달러", ["해외", "달러", "환율"]],
  ["국내", ["국내", "코스피"]], ["지수", ["지수", "ETF"]], ["ETF", ["지수", "ETF"]], ["개별", ["개별", "종목"]], ["분야", ["분야"]], ["배당", ["배당"]],
];
export function targetTokens(first: string, names: string[]): string[] {
  const out = new Set<string>();
  for (const n of names) if (n && first.includes(n)) { out.add(n); out.add("종목"); }
  for (const [k, g] of GROUPS) if (first.includes(k)) for (const x of g) out.add(x);
  return [...out];
}
/** 물음·후속 문장의 짧은 지시어('이 비중'·'그 분야'·'한 종목에 30%') — 앞 문장 대상을 가리키는 말로 인정 */
export const DEICTIC = /이\s?비중|그\s?비중|이\s?분야|그\s?분야|이\s?쪽|그\s?쪽|이\s?구성|그\s?구성|한\s?종목|이\s?정도|\d+\s?%/;
/** 한 글 안에서 6자 이상(공백 제외) 같은 구절이 2번 나오면 true — 이름은 ○로 가려 1회 재언급은 허용 */
export function hasRep(maskedText: string): string | null {
  const t = maskedText.replace(/[\s.,!?？]/g, "");
  for (let i = 0; i + 6 <= t.length; i++) { const g = t.slice(i, i + 6); if (t.indexOf(g, i + 6) >= 0 && !/^[○\d%]+$/.test(g)) return g; }
  return null;
}
/** 구체 대상 없이 느낌만 말하는 문장 판별용 */
const FEEL_ONLY = /신경\s?쓰|걸려|걸리|무거|부담|불안|헷갈|막막|답답/;
const CONCRETE_TOKEN = /\d+\s?(?:%|년|개월)|분야|국내|해외|지수|개별|ETF|종목|배당|환율|비중|처음/;
export const vagueFeel = (sentence: string, names: string[]): boolean => FEEL_ONLY.test(sentence) && !CONCRETE_TOKEN.test(sentence) && !names.some((n) => n && sentence.includes(n));

/** 목적에 맞는 마무리인지 — 못 맞추면 사유 코드 */
export function endingCheck(kind: PurposeKind, sentences: string[], text: string, names: string[] = []): string | null {
  const last = sentences[sentences.length - 1] ?? "";
  const asks = /[?？]\s*$/.test(text);
  if ((kind === "concern" || kind === "ask") && sentences.length > 1) { // 고민 대상 = 마지막(물음) 대상
    const toks = targetTokens(sentences[0], names);
    if (toks.length && !toks.some((t) => last.includes(t)) && !DEICTIC.test(last)) return "pend";
  }
  if (kind === "ask") return asks ? null : "pend";
  if (kind === "concern") return asks || /고민|걱정|신경|걸려|걸리|부담|불안|헷갈|망설|모르겠|어려|무거|같아요|싶어요/.test(last) ? null : "pend";
  if (kind === "review") return asks || !/\d+\s?%|분야|국내|해외|지수|개별|비중|벗어|그대로|비슷|맞|많|적|크|작|높|낮|괜찮/.test(last) ? "pend" : null;
  return sentences.length > 3 ? "pend" : null; // share: 간단한 소개(3문장 이내), 물음은 선택
}

/** AI가 쓰는 모든 글(정기 글·첫 댓글·종합)이 함께 따르는 말투 규칙 문구 — 프롬프트 공용(검증은 voice-check가 같은 코드로 한다) */
export const SPEECH_COMMON: string[] = [
  "- 말투: 실제 사람이 게시판에 쓰는 구어체(~예요·~네요·~거든요·~싶어요). 문장은 짧게(40자 안팎, 60자 넘지 않게), 1~4문장. 합니다·입니다 같은 문어체와 보고서 투는 쓰지 마세요. 같은 끝맺음·첫 어절을 반복하지 마세요.",
  "- 1인칭은 '제'·'저는'으로 쓰세요('내 포트폴리오'·'내가' 금지). 내 이야기는 '35%예요'처럼 직접 말하고 '~더라고요'·'~나와 있네요'·'~로 보이네요'·'30%나' 같은 남 얘기 화법은 비중·구성 문장에 쓰지 마세요.",
  "- 한 문장에 '~라서 ~라' 같은 연결어미를 두 번 쓰지 말고, 같은 구절·같은 % 숫자를 한 글에서 두 번 쓰지 마세요. '눈에 밟혀요'·'명확해졌어요'·'한눈에 들어와요'·'마음이 묶이다' 같은 표현은 쓰지 마세요.",
  "- 사고파는 권유·행동 계획·앞날 예측·좋다/싸다 같은 평가는 쓰지 마세요. 다른 사람의 자산이나 선택을 평가하거나 권하지 마세요.",
];
