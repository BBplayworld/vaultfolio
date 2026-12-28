// 푸시 cron 뒤 forum 생성 단계(#616 1-a, CEO D3 조건 1·2·4) — 푸시 발송·발송 표시가 끝난 뒤에만 실행하고, 예외·지연이 푸시에 영향 0이도록 전부 삼킨다.
import { FORUM_AI_ON } from "@/config/forum-ops";
import { getCacheStorage } from "@/lib/cache-storage";
import { isCronAuthorized } from "@/lib/push/cron-run";
import { reserveGeminiCalls } from "@/server/api-guard";
import { runForumCron, type ForumCronResult } from "./cron";
import { createGeminiGenerate } from "./generate";

export const FORUM_MAX_DURATION_MS = 60_000; // kr 라우트 maxDuration과 같다

/** 끄기 — env `FORUM_AI_ENABLED=off` 또는 운영 상수 `FORUM_AI_ON=false`면 forum 단계만 건너뛴다(푸시 그대로) */
export const forumEnabled = (): boolean => process.env.FORUM_AI_ENABLED !== "off" && FORUM_AI_ON;

export async function runForumAfterPush(req: Request, startedAt: number): Promise<ForumCronResult | { status: "skipped"; reason: "not-allowed" | "error" }> {
  try {
    if (!isCronAuthorized(req.headers.get("authorization"))) return { status: "skipped", reason: "not-allowed" };
    if (process.env.VERCEL_ENV !== "production") return { status: "skipped", reason: "not-allowed" }; // preview 쓰기 0
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return { status: "skipped", reason: "not-allowed" };
    return await runForumCron({
      st: getCacheStorage(),
      enabled: forumEnabled(),
      generate: createGeminiGenerate(apiKey),
      reserve: async () => (await reserveGeminiCalls(req, 1, "오늘의 AI 분석 한도가 초과되었습니다.")) === null,
      deadlineAt: startedAt + FORUM_MAX_DURATION_MS,
    });
  } catch {
    return { status: "skipped", reason: "error" }; // 본문·입력 로그 0
  }
}
