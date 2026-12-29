// 푸시 cron 뒤 이야기 AI 단계(5.280) — 푸시 발송·발송 표시가 끝난 뒤에만 실행하고, 예외·지연이 푸시에 영향 0이도록 전부 삼킨다.
// 가상 투자자 글·AI 종합·첫 댓글 보충. 운영만(preview 0). audience=team이면 audit 이름공간, public이면 u. 수동 트리거 0(cron 비밀값 필요).
import { FORUM_AI_ON } from "@/config/forum-ops";
import { getCacheStorage } from "@/lib/cache-storage";
import { isCronAuthorized } from "@/lib/push/cron-run";
import { currentNs, hiddenIds, restoredIds } from "./ops";
import { runBackfill, runInvestorPosts, runSummaries } from "./ai";
import { getStoryRuntime } from "./runtime";

export const STORY_MAX_DURATION_MS = 60_000;
/** 끄기 — env `FORUM_AI_ENABLED=off` 또는 운영 상수 `FORUM_AI_ON=false`면 AI 단계만 건너뛴다(푸시 그대로) */
export const forumEnabled = (): boolean => process.env.FORUM_AI_ENABLED !== "off" && FORUM_AI_ON;

export async function runStoryAfterPush(req: Request, startedAt: number): Promise<{ status: "skipped" | "ran"; posts?: number; summaries?: number; first?: number; reason?: string }> {
  try {
    if (!isCronAuthorized(req.headers.get("authorization"))) return { status: "skipped", reason: "not-allowed" };
    if (process.env.VERCEL_ENV !== "production" || !forumEnabled()) return { status: "skipped", reason: "off" };
    const now = Date.now();
    const r = currentNs(true, now); // team이면 audit(기한 안), public이면 아래에서 u로 다시 판정
    const pub = currentNs(false, now);
    const ns = "ns" in pub ? pub.ns : "ns" in r ? r.ns : null;
    if (!ns) return { status: "skipped", reason: "closed" };
    const rt = getStoryRuntime(req);
    if (!rt.draft) return { status: "skipped", reason: "no-key" };
    const deps = { st: getCacheStorage(), ns, draft: rt.draft, reserve: () => rt.reserve(ns), ops: { hidden: hiddenIds(), restored: restoredIds() }, now: Date.now };
    const budget = { calls: 0 };
    const posts = await runInvestorPosts(deps, startedAt + STORY_MAX_DURATION_MS, budget);
    const summaries = await runSummaries(deps, budget);
    const first = await runBackfill(deps, budget);
    return { status: "ran", posts, summaries, first };
  } catch {
    return { status: "skipped", reason: "error" }; // 본문·입력 로그 0
  }
}
