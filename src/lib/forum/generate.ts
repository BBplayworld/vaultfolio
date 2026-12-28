// 종목 이야기 LLM 호출(#616 1-a) — 같은 GEMINI_API_KEY·모델, 온도만 별도 상수. 예약(reserveGeminiCalls)은 호출 쪽(cron)이 이 호출 앞에서 1회씩 한다.
import { GoogleGenAI, Type } from "@google/genai";
import { FORUM_MODEL, FORUM_TEMPERATURE } from "./constants";
import { buildPrompt, type LlmInput } from "./prompt";

export type LlmGenerate = (input: LlmInput, signal?: AbortSignal) => Promise<unknown>;

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    issue: { type: Type.STRING },
    pros: { type: Type.ARRAY, items: { type: Type.STRING } },
    cons: { type: Type.ARRAY, items: { type: Type.STRING } },
    question: { type: Type.STRING },
  },
  required: ["issue", "pros", "cons", "question"],
};

export function createGeminiGenerate(apiKey: string): LlmGenerate {
  return async (input, signal) => {
    const genAI = new GoogleGenAI({ apiKey });
    const result = await genAI.models.generateContent({
      model: FORUM_MODEL,
      config: {
        thinkingConfig: { thinkingBudget: 0 },
        temperature: FORUM_TEMPERATURE,
        maxOutputTokens: 1024,
        responseMimeType: "application/json",
        responseSchema: RESPONSE_SCHEMA,
        abortSignal: signal,
      },
      contents: [{ role: "user", parts: [{ text: buildPrompt(input) }] }],
    });
    const raw = result.text?.trim() ?? "";
    return JSON.parse(raw); // 파싱 실패는 호출 쪽이 llm 폐기로 센다. 본문은 로그에 남기지 않는다
  };
}
