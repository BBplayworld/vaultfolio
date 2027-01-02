// Gemini 바인딩(5.280) — 같은 GEMINI_API_KEY·모델. 예약(reserveGeminiCalls)은 호출 쪽이 이 호출 앞에서 1회씩 한다. 본문·입력은 로그에 남기지 않는다.
import { GoogleGenAI, Type } from "@google/genai";
import { FORUM_MODEL, FORUM_TEMPERATURE, storyModelOf } from "../constants";
import type { Searcher } from "./issues";
import { L3_LABELS, type Classifier } from "./l3";
import { buildAiPrompt, buildJudgePrompt, buildTrendPrompt, type AiKind, type JudgeInput, type TrendInput } from "./ai-prompt";
import { buildTopicsPrompt } from "./topics";
import { POST_JUDGE_KEYS, buildPostJudgePrompt, buildWriterPrompt } from "./writer";

const retryNote = (hint?: string): string => (hint ? `\n\n직전 초안에서 걸린 표현: ${hint.replace(/[^가-힣A-Za-z\s]/g, "").slice(0, 12)} — 이 표현과 같은 뜻 없이 처음부터 다시 쓰세요.` : "");
const VOICE_CODE: Record<string, string> = {
  own: "보유 구성이 없는데 자기 보유·계좌·경험을 말함", topic: "글에 없는 다른 주제를 꺼냄", target: "물음·고민의 대상이 글과 어긋남", acct: "계좌 이야기가 계좌 자격과 어긋남", obs: "내 자산을 남 얘기하듯 말함", predict: "오를·내릴·전망 같은 예측 표현", eval: "좋다·기회·확실 같은 평가 표현", speech: "사람이 안 쓰는 문어체 문형", long: "긴 문장(짧은 구어체로)", name: "보유·소식에 없는 이름", act: "행동 계획 표현", second: "권유 표현", judge: "물음에 직접 답하지 않았거나 문장이 어색함 — 쉬운 말로 다시",
};
/** 댓글 재시도 힌트 — `code|걸린 문장 앞부분`. 이름·숫자를 기억시키지 않도록 문장은 한글·영문만 20자 */
const voiceRetry = (hint?: string): string => {
  if (!hint) return "";
  const parts = hint.split("\n").slice(0, 3).map((h) => {
    const [code, ex] = h.split("|");
    const why = VOICE_CODE[code] ?? code.replace(/[^가-힣A-Za-z\s]/g, "");
    const frag = (ex ?? "").replace(/[^가-힣A-Za-z\s]/g, "").trim().slice(0, 20);
    return `${why}${frag ? ` ("${frag}…")` : ""}`;
  });
  return `\n\n직전 후보들이 걸린 부분: ${parts.join(" / ")} — 이 부분 없이 처음부터 다시 쓰세요.`;
};
/** 정기 글 재시도 힌트 — 검사 코드와 뜻만(이름·숫자 0) */
const POST_CODE: Record<string, string> = {
  long: "길이(3~5문장, 문장 70자 이하)", number: "입력에 없는 숫자", weight: "보유와 다른 비중", taxnum: "절세사실에 없는 세금 숫자", taxid: "목록에 없는 절세사실", name: "보유·소식에 없는 종목", holding: "가지지 않은 것을 가진 것처럼 말함", acct: "계좌에 담을 수 없는 종목", advice: "권유·유불리 말", predict: "앞날 예측", eval: "좋다·나쁘다 평가", act: "매매 계획", leak: "지시문·번호가 글에 드러남", same: "최근 글과 겹치는 문장", judge: "뜻 검수 탈락", "persona-copy": "성격 설명·상투 대조 문형을 옮겨 적음", copy: "절세 사실 문장을 그대로 붙임(자기 상황에 녹여 말하기)", topic: "오늘주제를 말하지 않음", opener: "'저는'으로 시작함(주제 이야기로 시작)", pct: "비중 숫자를 두 번 이상 말함", ending: "'네요'·'게 되네요' 반복", echo: "동향 줄 문장을 되풀이함(자기 생각으로 시작)", grammar: "비중 표현이 비문", nosource: "주제 없이 사건·발표를 말함", subject: "주어 조사가 빠짐",
};
const postRetry = (hint?: string): string => (hint ? `\n\n직전 후보들이 걸린 이유: ${[...new Set(hint.split("\n").map((h) => POST_CODE[h.split("|")[0]] ?? "표현 규칙"))].slice(0, 3).join(", ")} — 소재와 말투를 바꿔 다시 쓰세요.` : "");
const TREND_HINT: Record<string, string> = {
  overlap: "원문 제목 표현을 그대로 쓰지 말고 다른 낱말로 바꿔 쓰세요.",
  number: "금액·퍼센트·소수 같은 숫자는 쓰지 마세요.",
  tense: "'~했어요' 또는 '~공개했어요'처럼 자료에 맞는 자연스러운 동사의 과거형 한 문장으로 쓰세요('의사록을 알렸어요' 같은 어색한 동사는 피하세요).",
  length: "60자 이하로 더 짧게 쓰세요.",
};
const trendRetry = (hint?: string): string => (hint ? `\n\n직전 문장이 규칙에 맞지 않았어요. ${TREND_HINT[hint] ?? "규칙대로 다시 쓰세요."}` : "");
export type DraftKind = AiKind | "trend" | "topics" | "voice" | "postjudge" | "judge";
/** hint: 직전 초안에서 걸린 낱말(AI 출력 낱말뿐) — 재시도 프롬프트에만 붙는다 */
export type Drafter = (kind: DraftKind, input: object, signal?: AbortSignal, hint?: string) => Promise<unknown>;
const BOOL = { type: Type.BOOLEAN };
const JUDGE_SCHEMA = { type: Type.OBJECT, properties: { 판정: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { 번호: { type: Type.INTEGER }, 답: BOOL, 자연: BOOL, 어미: BOOL }, required: ["번호", "답", "자연", "어미"] } } }, required: ["판정"] };
const VOICE_ITEM = { type: Type.OBJECT, properties: { text: { type: Type.STRING } }, required: ["text"] };
/** 한 호출에 후보 3개 — 호출 수는 그대로, 각 후보를 따로 검증해 첫 통과안을 쓴다 */
const STRS = { type: Type.ARRAY, items: { type: Type.STRING } };
const POST_ITEM = { type: Type.OBJECT, properties: { text: { type: Type.STRING }, question: { type: Type.STRING }, tax: STRS }, required: ["text", "question", "tax"] };
const TOPICS_SCHEMA = { type: Type.OBJECT, properties: { items: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { 번호: { type: Type.INTEGER }, 요약: { type: Type.STRING }, 메모: { type: Type.STRING }, 단위: { type: Type.STRING } }, required: ["번호", "요약", "메모", "단위"] } } }, required: ["items"] };
const POST_SCHEMA = { type: Type.OBJECT, properties: { candidates: { type: Type.ARRAY, items: POST_ITEM } }, required: ["candidates"] };
const POST_JUDGE_SCHEMA = { type: Type.OBJECT, properties: { 판정: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { 번호: { type: Type.INTEGER }, ...Object.fromEntries(POST_JUDGE_KEYS.map((k) => [k, BOOL])) }, required: ["번호", ...POST_JUDGE_KEYS] } } }, required: ["판정"] };
/** 한 호출에 댓글 후보 3개 */
const VOICE_SCHEMA = { type: Type.OBJECT, properties: { candidates: { type: Type.ARRAY, items: VOICE_ITEM } }, required: ["candidates"] };
const TREND_SCHEMA = { type: Type.OBJECT, properties: { text: { type: Type.STRING } }, required: ["text"] };

const DRAFT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    issue: { type: Type.STRING },
    pros: { type: Type.ARRAY, items: { type: Type.STRING } },
    cons: { type: Type.ARRAY, items: { type: Type.STRING } },
    question: { type: Type.STRING },
    notes: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ["issue", "pros", "cons", "question"],
};

/** 오늘의 이슈 검색 — google_search 그라운딩의 근거 기사 주소만 쓴다 */
export function createSearcher(apiKey: string): Searcher {
  return async (prompt, signal) => {
    const genAI = new GoogleGenAI({ apiKey });
    const r = await genAI.models.generateContent({
      model: storyModelOf(process.env.FORUM_STORY_MODEL),
      config: { thinkingConfig: { thinkingBudget: 0 }, temperature: 0.1, maxOutputTokens: 2048, tools: [{ googleSearch: {} }], abortSignal: signal },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
    });
    const m = r.candidates?.[0]?.groundingMetadata;
    return { chunks: (m?.groundingChunks ?? []).map((c) => ({ uri: c.web?.uri })) };
  };
}

export function createClassifier(apiKey: string): Classifier {
  return async (req, signal) => {
    const genAI = new GoogleGenAI({ apiKey });
    if (req.문장) { // 거절 뒤 걸린 문장 찾기
      const located = await genAI.models.generateContent({
        model: FORUM_MODEL,
        config: { thinkingConfig: { thinkingBudget: 0 }, temperature: 0, maxOutputTokens: 512, responseMimeType: "application/json", responseSchema: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { i: { type: Type.INTEGER }, label: { type: Type.STRING, enum: [...L3_LABELS] } }, required: ["i", "label"] } }, abortSignal: signal },
        contents: [{ role: "user", parts: [{ text: `${req.지시문}\n\n${JSON.stringify({ 문장: req.문장 })}` }] }],
      });
      return located.text ?? "[]";
    }
    const result = await genAI.models.generateContent({
      model: FORUM_MODEL,
      config: { thinkingConfig: { thinkingBudget: 0 }, temperature: 0, maxOutputTokens: 8, responseMimeType: "text/x.enum", responseSchema: { type: Type.STRING, enum: [...L3_LABELS] }, abortSignal: signal },
      contents: [{ role: "user", parts: [{ text: `${req.지시문}\n\n${JSON.stringify({ 본문: req.본문 })}` }] }],
    });
    return result.text ?? "";
  };
}

export function createDrafter(apiKey: string): Drafter {
  return async (kind, input, signal, hint) => {
    const genAI = new GoogleGenAI({ apiKey });
    if (kind === "topics") { // 뉴스 제목 → 중립 한 줄
      const r = await genAI.models.generateContent({
        model: storyModelOf(process.env.FORUM_STORY_MODEL),
        config: { thinkingConfig: { thinkingBudget: 0 }, temperature: 0.2, maxOutputTokens: 2048, responseMimeType: "application/json", responseSchema: TOPICS_SCHEMA, abortSignal: signal },
        contents: [{ role: "user", parts: [{ text: buildTopicsPrompt(input) }] }],
      });
      return JSON.parse(r.text?.trim() ?? "");
    }
    if (kind === "voice" || kind === "postjudge") { // 정기 글 쓰기·뜻 검수
      const write = kind === "voice";
      const r = await genAI.models.generateContent({
        model: storyModelOf(process.env.FORUM_STORY_MODEL),
        config: { thinkingConfig: { thinkingBudget: 0 }, temperature: write ? FORUM_TEMPERATURE : 0, maxOutputTokens: write ? 2048 : 512, responseMimeType: "application/json", responseSchema: write ? POST_SCHEMA : POST_JUDGE_SCHEMA, abortSignal: signal },
        contents: [{ role: "user", parts: [{ text: write ? buildWriterPrompt(input) + postRetry(hint) : buildPostJudgePrompt(input) }] }],
      });
      return JSON.parse(r.text?.trim() ?? "");
    }
    if (kind === "judge") { // 댓글 판정 — 예·아니오 셋, 온도 0
      const jd = await genAI.models.generateContent({
        model: storyModelOf(process.env.FORUM_STORY_MODEL),
        config: { thinkingConfig: { thinkingBudget: 0 }, temperature: 0, maxOutputTokens: 256, responseMimeType: "application/json", responseSchema: JUDGE_SCHEMA, abortSignal: signal },
        contents: [{ role: "user", parts: [{ text: buildJudgePrompt(input as JudgeInput) }] }],
      });
      return JSON.parse(jd.text?.trim() ?? "");
    }
    const reply = kind === "first" || kind === "summary" || kind === "followup"; // 첫 댓글·종합 — 정기 글과 같은 말투 규칙(후보 3개)
    const result = await genAI.models.generateContent({
      model: reply ? storyModelOf(process.env.FORUM_STORY_MODEL) : FORUM_MODEL,
      config: { thinkingConfig: { thinkingBudget: 0 }, temperature: FORUM_TEMPERATURE, maxOutputTokens: kind === "trend" ? 256 : reply ? 1536 : 1024, responseMimeType: "application/json", responseSchema: kind === "trend" ? TREND_SCHEMA : reply ? VOICE_SCHEMA : DRAFT_SCHEMA, abortSignal: signal },
      contents: [{ role: "user", parts: [{ text: kind === "trend" ? buildTrendPrompt(input as TrendInput) + trendRetry(hint) : reply ? buildAiPrompt(kind, input) + voiceRetry(hint) : buildAiPrompt(kind, input) + retryNote(hint) }] }],
    });
    return JSON.parse(result.text?.trim() ?? ""); // 파싱 실패는 호출 쪽이 폐기로 센다
  };
}
