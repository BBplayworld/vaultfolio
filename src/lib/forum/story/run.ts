// 푸시 cron 뒤 이야기 AI 단계(5.280) — 푸시 발송·발송 표시가 끝난 뒤에만 실행하고, 예외·지연이 푸시에 영향 0이도록 전부 삼킨다.
// 가상 투자자 글·AI 종합·첫 댓글 보충. 운영만(preview 0). audience=team이면 audit 이름공간, public이면 u. 수동 트리거 0(cron 비밀값 필요).
import { FORUM_AI_ON } from "@/config/forum-ops";
import { getCacheStorage } from "@/lib/cache-storage";
import { isCronAuthorized } from "@/lib/push/cron-run";
import { currentNs, hiddenIds, restoredIds } from "./ops";
import { defaultTrendFetcher, makeTrendFetcher, newTrendStats, type TrendStats } from "./trend";
import { fetchPublished } from "./issues";
import { loadIssues, runBackfill, runInvestorPosts, runSummaries } from "./ai";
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
    const deps = { st: getCacheStorage(), ns, draft: rt.draft, reserve: () => rt.reserve(ns), ops: { hidden: hiddenIds(), restored: restoredIds() }, now: Date.now, trend: defaultTrendFetcher, search: rt.search, published: fetchPublished };
    const budget: { calls: number; reasons: Record<string, number>; review?: import("./ai").ReviewStats; rescue?: import("./ai").RescueStats } = { calls: 0, reasons: {} };
    const deadline = startedAt + STORY_MAX_DURATION_MS;
    const t0 = Date.now();
    const posts = await runInvestorPosts(deps, deadline, budget);
    const tPosts = Date.now() - t0;
    const summaries = await runSummaries(deps, budget, deadline);
    const first = await runBackfill(deps, budget, deadline);
    // 운영 관측(본문 0): 글 수·폐기 코드 집계·검토 수정 채택 여부·단계별 시간(ms) — cron 60초 예산 확인용
    console.info("[story-cron]", JSON.stringify({ posts, summaries, first, calls: budget.calls, discards: budget.reasons, review: budget.review, rescue: budget.rescue, ms: { posts: tPosts, total: Date.now() - t0, sincePushStart: Date.now() - startedAt } }));
    return { status: "ran", posts, summaries, first };
  } catch {
    return { status: "skipped", reason: "error" }; // 본문·입력 로그 0
  }
}

// ── preview 전용 수동 실행(5.280, 대표 결정) — 머지 전에 cron 로직(가상 투자자 글·종합·첫 댓글 보충)을 forum:pv 샌드박스에서 실제로 돌려 본다 ──
// VERCEL_ENV==='preview'에서만 동작(그 밖은 404), 비밀값·CRON_SECRET 0, 이름공간 pv 고정. 같은 함수 재사용(영업일만 무시, 나머지 규칙·검사·하루 1회 동일).
import { StoryError } from "./errors";
import { NS_LIMITS } from "./constants";
import { mutateSnapshot } from "./store";

export const MANUAL_LIMITS = { hour: 30, day: 100, regenDay: 100, resetDay: 100 } as const; // 대표 지시: 이야기 완성 전까지 preview 수동 실행 여유 한도(운영 영향 0)
export interface ManualResult { posts: number; summaries: number; first: number; llmCalls: number; discarded: number; geminiDailyLimit: number; trend: TrendStats; discards: Record<string, number>; discardDetail: Record<string, number>; review?: import("./ai").ReviewStats; rescue?: import("./ai").RescueStats; ms?: { posts: number; total: number }; /** 오늘의 이슈(공개 뉴스 요약) */ issues?: import("./issues").Issue[] }

export async function runStoryManualPreview(req: Request, now = Date.now()): Promise<ManualResult> {
  if (process.env.VERCEL_ENV !== "preview") throw new StoryError("not-found", 404);
  const st = getCacheStorage();
  const kst = new Date(now + 9 * 3600_000).toISOString();
  const taken: string[] = [];
  const take = async (key: string, limit: number, ttl: number) => {
    const used = await st.incrementCounter(key, 1, ttl);
    taken.push(key);
    if (used > limit) { for (const k of taken) { try { await st.incrementCounter(k, -1, ttl); } catch { /* TTL */ } } throw new StoryError("limit-day-post", 429); }
  };
  // regen=1: pv 샌드박스의 AI 정기 글(과 그 AI 종합·댓글)을 지우고 오늘 정기 글을 다시 만든다 — 대표·팀 확인용, 별도 일 100회 한도(이야기 완성 전까지 여유)
  const q = new URL(req.url).searchParams;
  // reset=1: pv 스냅샷의 글·댓글·종합 전부(사람 글 포함)를 지우고 AI 정기 글을 다시 만든다 — preview 전용, 별도 일 100회 한도(이야기 완성 전까지 여유)(운영 경로 0)
  const reset = q.get("reset") === "1";
  const regen = reset || q.get("regen") === "1";
  await take(`rl:forum:pv:manual:h:${kst.slice(0, 13).replace(/\D/g, "")}`, MANUAL_LIMITS.hour, 7_500);
  if (reset) await take(`rl:forum:pv:manual:reset:d:${kst.slice(0, 10)}`, MANUAL_LIMITS.resetDay, 90_000);
  else if (regen) await take(`rl:forum:pv:manual:regen:d:${kst.slice(0, 10)}`, MANUAL_LIMITS.regenDay, 90_000);
  else await take(`rl:forum:pv:manual:d:${kst.slice(0, 10)}`, MANUAL_LIMITS.day, 90_000);
  const rt = getStoryRuntime(req);
  if (!rt.draft) throw new StoryError("write-off", 503);
  if (regen) {
    await mutateSnapshot(st, "pv", now, (s) => {
      const gone = new Set(s.posts.filter((p) => reset || p.h === "ai").map((p) => p.id));
      s.posts = s.posts.filter((p) => !gone.has(p.id));
      s.comments = s.comments.filter((c) => !gone.has(c.pid));
      for (const id of gone) delete s.summaries[id];
      if (reset) { s.comments = []; s.summaries = {}; }
      delete s.aiDay;
    });
  }
  const trendStats = newTrendStats();
  const deps = { st, ns: "pv" as const, draft: rt.draft, reserve: () => rt.reserve("pv"), ops: { hidden: hiddenIds(), restored: restoredIds() }, now: Date.now, trend: makeTrendFetcher(trendStats), search: rt.search, published: fetchPublished };
  const budget = { calls: 0, reasons: {} as Record<string, number>, detail: {} as Record<string, number> };
  const t0 = Date.now();
  if (q.get("issues") === "1") await loadIssues(deps, budget, true, true); // 이슈 다시 수집(확인용)
  const posts = await runInvestorPosts(deps, now + 50_000, budget, { ignoreBusinessDay: true });
  const tPosts = Date.now() - t0;
  const summaries = await runSummaries(deps, budget, now + 50_000);
  const first = await runBackfill(deps, budget, now + 50_000);
  return { ...(q.get("issues") === "1" ? { issues: await loadIssues(deps, budget, false) } : {}), posts, summaries, first, llmCalls: budget.calls, discarded: Object.values(budget.reasons).reduce((a, b) => a + b, 0), geminiDailyLimit: NS_LIMITS.pv.gemini, trend: trendStats, discards: budget.reasons, discardDetail: budget.detail, review: (budget as { review?: import("./ai").ReviewStats }).review, rescue: (budget as { rescue?: import("./ai").RescueStats }).rescue, ms: { posts: tPosts, total: Date.now() - t0 } };
}
