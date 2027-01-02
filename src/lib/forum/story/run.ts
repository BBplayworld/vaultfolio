// 푸시 cron 뒤 이야기 AI 단계(5.280) — 푸시 발송·발송 표시가 끝난 뒤에만 실행하고, 예외·지연이 푸시에 영향 0이도록 전부 삼킨다.
// 가상 투자자 글·AI 종합·첫 댓글 보충. 운영만(preview 0). audience=team이면 audit 이름공간, public이면 u. 수동 트리거 0(cron 비밀값 필요).
import { FORUM_AI_ON } from "@/config/forum-ops";
import { GEMINI_SERVER_DAILY_LIMIT, getCacheStorage } from "@/lib/cache-storage";
import { isCronAuthorized } from "@/lib/push/cron-run";
import { currentNs, hiddenIds, restoredIds } from "./ops";
import { makeTrendFetcher, newTrendStats, type TrendStats } from "./trend";
import { bokTopics, feedTopics, type TopicSource } from "./topics";
import { fetchArticle } from "./issues";
import { makeFeedFetch } from "./feed-fetch";
import { clearMaterial, collectFeeds, loadIssues, loadTopics, runBackfill, runFirstComment, dayShortfall, runInvestorPosts, runSummaries, type FeedCollector, type Trace } from "./ai";
import { getStoryRuntime } from "./runtime";
import { aiReserve, runFollowups, runTick } from "./followup";
import type { Ns } from "./constants";
import { MIN_POSTS_PER_DAY } from "../constants";

export const STORY_MAX_DURATION_MS = 60_000;
/** 정기 글 재료 수집기(공개 RSS, 키 0). 공공데이터포털 주식시세는 대표 결정 뒤 여기에 하나 더 넣는다(키가 없으면 빼면 된다) */
const topicSources = (stats?: TrendStats): TopicSource[] => [(now) => bokTopics((u, i) => fetch(u, i), now, stats)];
const feedCollector = (stats?: TrendStats): FeedCollector => (now, dropped, stage) => feedTopics({ fetchFn: makeFeedFetch(), now, env: process.env, stats, dropped, stage });
/** 끄기 — env `FORUM_AI_ENABLED=off` 또는 운영 상수 `FORUM_AI_ON=false`면 AI 단계만 건너뛴다(푸시 그대로) */
export const forumEnabled = (): boolean => process.env.FORUM_AI_ENABLED !== "off" && FORUM_AI_ON;

/** 서버 전역 오늘 Gemini 사용 비율 — 70%를 넘으면 이어 댓글을 멈춘다 */
const usageOf = (st: ReturnType<typeof getCacheStorage>) => async (): Promise<number> =>
  (await st.getGeminiDailyCount(new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10))) / GEMINI_SERVER_DAILY_LIMIT;

/** story-feed 읽기 뒤 틱 — 이어 댓글. preview(pv)는 cron이 없으므로 같은 틱에서 그 회차(09·16시) 정기 글과 빠진 첫 댓글도 만든다(수동 호출 0). 예외는 전부 삼킨다(읽기 영향 0), 로그는 건수만 */
export async function runStoryTick(req: Request, ns: Ns, startedAt: number): Promise<void> {
  try {
    if (!forumEnabled() || (process.env.VERCEL_ENV !== "production" && process.env.VERCEL_ENV !== "preview")) return;
    const rt = getStoryRuntime(req);
    if (!rt.draft) return;
    const st = getCacheStorage();
    const deps = { st, ns, draft: rt.draft, reserve: aiReserve(st, ns, () => rt.reserve(ns)), ops: { hidden: hiddenIds(), restored: restoredIds() }, now: Date.now };
    const deadlineAt = startedAt + TICK_MAX_MS;
    const budget = { calls: 0, reasons: {} as Record<string, number> };
    let posts = 0, first = 0;
    const before = async () => {
      const full = { ...deps, trend: makeTrendFetcher(), sources: topicSources(), search: rt.search, article: fetchArticle };
      if (ns !== "pv") { posts = await runInvestorPosts(full, deadlineAt, budget, { fillOnly: true }); return; } // 운영: cron이 못 채운 회차만 1회 보충
      posts = await runInvestorPosts(full, deadlineAt, budget, { ignoreBusinessDay: true });
      first = await runBackfill(full, budget, deadlineAt);
    };
    const r = await runTick(deps, { deadlineAt, ...(ns === "pv" ? {} : { usage: usageOf(st) }) }, before); // pv는 전역 카운터와 분리
    if (r && (posts || first || r.threads)) console.info("[story-tick]", JSON.stringify({ posts, first, follow: r, calls: budget.calls, discards: budget.reasons }));
  } catch { /* 본문 로그 0 */ }
}
const TICK_MAX_MS = 55_000; // story-feed maxDuration 60초 안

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
    const st = getCacheStorage();
    const sourceStats = newTrendStats();
    const deps = { st, ns, draft: rt.draft, reserve: aiReserve(st, ns, () => rt.reserve(ns)), ops: { hidden: hiddenIds(), restored: restoredIds() }, now: Date.now, trend: makeTrendFetcher(sourceStats), sources: topicSources(sourceStats), feeds: feedCollector(sourceStats), search: rt.search, article: fetchArticle };
    const budget = { calls: 0, reasons: {} as Record<string, number>, detail: {} as Record<string, number> };
    const deadline = startedAt + STORY_MAX_DURATION_MS;
    const t0 = Date.now();
    // 제목 수집은 글쓰기와 나란히 따로 돈다(글쓰기는 캐시만 읽는다) — 함수 시간 안에서 끝낸다
    const collecting = collectFeeds(deps, budget, deadline - 3_000);
    const posts = await runInvestorPosts(deps, deadline, budget);
    const tPosts = Date.now() - t0;
    // 글을 시도하고도 0건이면 실패로 남긴다(본문 0 — 단계별 건수·탈락 코드만)
    if (!posts && budget.calls) console.warn("[story-cron] 정기 글 0", JSON.stringify({ discards: budget.reasons, detail: budget.detail }));
    const short = dayShortfall((await readSnapshot(st, ns)).posts, Date.now());
    if (short !== null) console.warn("[story-cron] 하루 정기 글 목표 미달", JSON.stringify({ posts: short, min: MIN_POSTS_PER_DAY }));
    const summaries = await runSummaries(deps, budget, deadline);
    const first = await runBackfill(deps, budget, deadline);
    const follow = await runFollowups(deps, { deadlineAt: deadline, usage: usageOf(st) }, budget);
    await collecting;
    // 운영 관측(본문 0): 글 수·폐기 코드 집계·검토 수정 채택 여부·단계별 시간(ms) — cron 60초 예산 확인용
    console.info("[story-cron]", JSON.stringify({ posts, summaries, first, follow, sources: sourceStats, calls: budget.calls, discards: budget.reasons, ms: { posts: tPosts, total: Date.now() - t0, sincePushStart: Date.now() - startedAt } }));
    return { status: "ran", posts, summaries, first };
  } catch {
    return { status: "skipped", reason: "error" }; // 본문·입력 로그 0
  }
}

// ── preview 전용 수동 실행(5.280, 대표 결정) — 머지 전에 cron 로직(가상 투자자 글·종합·첫 댓글 보충)을 forum:pv 샌드박스에서 실제로 돌려 본다 ──
// VERCEL_ENV==='preview'에서만 동작(그 밖은 404), 비밀값·CRON_SECRET 0, 이름공간 pv 고정. 같은 함수 재사용(영업일만 무시, 나머지 규칙·검사·하루 1회 동일).
import { StoryError } from "./errors";
import { NS_LIMITS } from "./constants";
import { mutateSnapshot, readSnapshot } from "./store";

export const MANUAL_LIMITS = { hour: 30, day: 100, regenDay: 100, resetDay: 100 } as const; // 대표 지시: 이야기 완성 전까지 preview 수동 실행 여유 한도(운영 영향 0)
export interface ManualResult { posts: number; summaries: number; first: number; llmCalls: number; discarded: number; geminiDailyLimit: number; trend: TrendStats; discards: Record<string, number>; discardDetail: Record<string, number>; ms?: { posts: number; total: number }; /** 오늘의 이슈(공개 뉴스 요약) */ issues?: import("./issues").Issue[]; /** ?reply=1 수동 틱 건수 */ reply?: import("./followup").FollowResult; /** ?reply=1 후보별 결과(preview 진단) */ trace?: import("./ai").Trace[] }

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
  const reply = q.get("reply") === "1"; // 이어 댓글 수동 틱 — 글 재생성 없이 이어 댓글만(시간대·60분 간격·쿨다운 생략)
  // add=N: 지우지 않고 AI 글 N건(≤12)을 더 올린다 — pv 전용(이 함수는 preview에서만 돌고 이름공간도 pv 고정)
  const add = Math.min(12, Math.max(0, Math.floor(Number(q.get("add"))) || 0));
  const regen = !reply && !add && (reset || q.get("regen") === "1");
  await take(`rl:forum:pv:manual:h:${kst.slice(0, 13).replace(/\D/g, "")}`, MANUAL_LIMITS.hour, 7_500);
  if (reset && !reply && !add) await take(`rl:forum:pv:manual:reset:d:${kst.slice(0, 10)}`, MANUAL_LIMITS.resetDay, 90_000);
  else if (regen || add) await take(`rl:forum:pv:manual:regen:d:${kst.slice(0, 10)}`, MANUAL_LIMITS.regenDay, 90_000);
  else await take(`rl:forum:pv:manual:d:${kst.slice(0, 10)}`, MANUAL_LIMITS.day, 90_000);
  const rt = getStoryRuntime(req);
  if (!rt.draft) throw new StoryError("write-off", 503);
  if (reset && regen) await clearMaterial(st, "pv", now); // 제목 캐시는 남긴다(?issues=1로만 다시 모은다)
  if (regen) {
    await mutateSnapshot(st, "pv", now, (s) => {
      const gone = new Set(s.posts.filter((p) => reset || p.h === "ai").map((p) => p.id));
      s.posts = s.posts.filter((p) => !gone.has(p.id));
      s.comments = s.comments.filter((c) => !gone.has(c.pid));
      for (const id of gone) delete s.summaries[id];
      if (reset) { s.comments = []; s.summaries = {}; }
      delete s.aiDay; delete s.aiSlot; delete s.aiWho; delete s.aiIss; delete s.aiN; delete s.aiTry;
    });
  }
  if (reset && !reply && !add) { // 확인용 빈 한도로 시작 — pv의 오늘 글·댓글·이어 댓글 카운터만 0으로(키에 pv가 고정돼 운영 영향 0)
    const day = kst.slice(0, 10), hour = kst.slice(0, 13).replace(/\D/g, "");
    for (const k of [`rl:forum:pv:post:${day}`, `rl:forum:pv:post:h:${hour}`, `rl:forum:pv:comment:${day}`, `rl:forum:pv:follow:${day}`]) {
      const used = await st.incrementCounter(k, 0, 90_000);
      if (used) await st.incrementCounter(k, -used, 90_000);
    }
  }
  const trendStats = newTrendStats();
  const dry = q.get("dry"); // preview 진단 — 그 글의 첫 댓글을 저장 없이 다시 만들어 후보별 결과를 돌려준다
  const deps = { st, ns: "pv" as const, draft: rt.draft, reserve: aiReserve(st, "pv", () => rt.reserve("pv")), ops: { hidden: hiddenIds(), restored: restoredIds() }, now: Date.now, trend: makeTrendFetcher(trendStats), sources: topicSources(trendStats), feeds: feedCollector(trendStats), search: rt.search, article: fetchArticle };
  const budget = { calls: 0, reasons: {} as Record<string, number>, detail: {} as Record<string, number> };
  const t0 = Date.now();
  if (q.get("issues") === "1") { // 재료 수집만 다시(글 0) — 제목 소스(전용 35초)와 검색·공식 거시
    await Promise.all([collectFeeds(deps, budget, t0 + 50_000), loadTopics(deps, budget, true, true)]);
    return { issues: await loadIssues(deps, budget, false), posts: 0, summaries: 0, first: 0, llmCalls: budget.calls, discarded: Object.values(budget.reasons).reduce((a, b) => a + b, 0), geminiDailyLimit: NS_LIMITS.pv.gemini, trend: trendStats, discards: budget.reasons, discardDetail: budget.detail, ms: { posts: 0, total: Date.now() - t0 } };
  }
  if (add) {
    const made = await runInvestorPosts(deps, t0 + 55_000, budget, { ignoreBusinessDay: true, add });
    return { posts: made, summaries: 0, first: 0, llmCalls: budget.calls, discarded: Object.values(budget.reasons).reduce((a, b) => a + b, 0), geminiDailyLimit: GEMINI_SERVER_DAILY_LIMIT, trend: trendStats, discards: budget.reasons, discardDetail: budget.detail };
  }
  if (dry) {
    const diag = { ...budget, dry: true, trace: [] as Trace[] };
    await runFirstComment(deps, dry, diag);
    return { trace: diag.trace, posts: 0, summaries: 0, first: 0, llmCalls: diag.calls, discarded: Object.values(budget.reasons).reduce((a, b) => a + b, 0), geminiDailyLimit: NS_LIMITS.pv.gemini, trend: trendStats, discards: budget.reasons, discardDetail: budget.detail };
  }
  if (reply) {
    // 수동 진단 — 빠진 첫 댓글과 이어 댓글을 포기 상태와 상관없이 다시 시도하고 후보별 결과를 돌려준다
    const diag = { ...budget, force: true, trace: [] as Trace[] };
    const first = await runBackfill(deps, diag, now + 50_000);
    const r = await runFollowups(deps, { deadlineAt: now + 50_000, cooldown: false }, diag);
    budget.calls = diag.calls;
    return { reply: r, trace: diag.trace, posts: 0, summaries: 0, first, llmCalls: budget.calls, discarded: Object.values(budget.reasons).reduce((a, b) => a + b, 0), geminiDailyLimit: NS_LIMITS.pv.gemini, trend: trendStats, discards: budget.reasons, discardDetail: budget.detail, ms: { posts: 0, total: Date.now() - t0 } };
  }
  const posts = await runInvestorPosts(deps, now + 50_000, budget, { ignoreBusinessDay: true });
  const tPosts = Date.now() - t0;
  const summaries = await runSummaries(deps, budget, now + 50_000);
  const first = await runBackfill(deps, budget, now + 50_000);
  return { posts, summaries, first, llmCalls: budget.calls, discarded: Object.values(budget.reasons).reduce((a, b) => a + b, 0), geminiDailyLimit: NS_LIMITS.pv.gemini, trend: trendStats, discards: budget.reasons, discardDetail: budget.detail, ms: { posts: tPosts, total: Date.now() - t0 } };
}
