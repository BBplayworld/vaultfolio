// Gemini 바인딩(5.280) — 같은 GEMINI_API_KEY·모델. 예약(reserveGeminiCalls)은 호출 쪽이 이 호출 앞에서 1회씩 한다. 본문·입력은 로그에 남기지 않는다.
import { GoogleGenAI, Type } from "@google/genai";
import { FORUM_MODEL, FORUM_TEMPERATURE } from "../constants";
import { L3_LABELS, type Classifier } from "./l3";
import { buildAiPrompt, buildTrendPrompt, type AiKind, type TrendInput } from "./ai-prompt";

export type DraftKind = AiKind | "trend";
export type Drafter = (kind: DraftKind, input: object, signal?: AbortSignal) => Promise<unknown>;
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

export function createClassifier(apiKey: string): Classifier {
  return async (req, signal) => {
    const genAI = new GoogleGenAI({ apiKey });
    const result = await genAI.models.generateContent({
      model: FORUM_MODEL,
      config: { thinkingConfig: { thinkingBudget: 0 }, temperature: 0, maxOutputTokens: 8, responseMimeType: "text/x.enum", responseSchema: { type: Type.STRING, enum: [...L3_LABELS] }, abortSignal: signal },
      contents: [{ role: "user", parts: [{ text: `${req.지시문}\n\n${JSON.stringify({ 본문: req.본문 })}` }] }],
    });
    return result.text ?? "";
  };
}

export function createDrafter(apiKey: string): Drafter {
  return async (kind, input, signal) => {
    const genAI = new GoogleGenAI({ apiKey });
    const result = await genAI.models.generateContent({
      model: FORUM_MODEL,
      config: { thinkingConfig: { thinkingBudget: 0 }, temperature: FORUM_TEMPERATURE, maxOutputTokens: kind === "trend" ? 256 : 1024, responseMimeType: "application/json", responseSchema: kind === "trend" ? TREND_SCHEMA : DRAFT_SCHEMA, abortSignal: signal },
      contents: [{ role: "user", parts: [{ text: kind === "trend" ? buildTrendPrompt(input as TrendInput) : buildAiPrompt(kind, input) }] }],
    });
    return JSON.parse(result.text?.trim() ?? ""); // 파싱 실패는 호출 쪽이 폐기로 센다
  };
}
