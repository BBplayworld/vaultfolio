// 이야기 서버 런타임 배선(5.280) — Gemini 키·풀 예약을 한곳에서 만든다. 라우트 테스트는 이 모듈을 모킹한다. 키 값은 로그·응답에 남기지 않는다.
import { reserveGeminiCalls } from "@/server/api-guard";
import { NS_LIMITS, type Ns } from "./constants";
import { createClassifier, createDrafter, createSearcher, type Drafter } from "./llm";
import type { Searcher } from "./issues";
import type { Classifier } from "./l3";

export interface StoryRuntime { classify: Classifier | null; draft: Drafter | null; search?: Searcher; reserve: (ns: Ns) => Promise<boolean> }
export function getStoryRuntime(req: Request): StoryRuntime {
  const key = process.env.GEMINI_API_KEY;
  return {
    classify: key ? createClassifier(key) : null,
    draft: key ? createDrafter(key) : null,
    ...(key ? { search: createSearcher(key) } : {}),
    reserve: async (ns) => (await reserveGeminiCalls(req, 1, "이야기 AI 한도가 초과되었습니다.", { name: ns === "u" ? "forum" : ns === "pv" ? "forum-pv" : "forum-audit", dailyLimit: NS_LIMITS[ns].gemini })) === null,
  };
}
