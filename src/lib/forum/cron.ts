// 종목 이야기 생성(#616 1-a, spec 3.5·CEO D3) — 푸시 cron 뒤 독립 단계로 실행된다. 하루 ≤3글·LLM ≤6회, 실패는 그날 0건(직전 글 유지).
// 순서·예외·시간 예산은 호출 쪽(`runForumAfterPush`)이 try/catch로 격리한다. 이 모듈은 본문·입력을 로그에 남기지 않는다.
import { isKrBusinessDay } from "@/lib/finance/kr-holidays";
import { ANGLES, MAX_LLM_CALLS_PER_DAY, MAX_POSTS_PER_DAY, MIN_TIME_BUDGET_MS, PERSONA_ORDER, TOPICS, FORUM_MODEL, pickIndexes } from "./constants";
import type { LlmGenerate } from "./generate";
import { buildLlmInput } from "./prompt";
import { getDayIds, getPost, getStat, isAutoPaused, isPaused, K, postId, recordStat, savePost, setAutoPause, type ForumStorage } from "./store";
import type { ForumPost, PersonaId } from "./types";
import { validateDraft } from "./validate";

export interface ForumCronDeps {
  st: ForumStorage;
  enabled: boolean; // env FORUM_AI_ENABLED !== "off"
  generate: LlmGenerate;
  reserve: () => Promise<boolean>; // reserveGeminiCalls(1) 통과 여부 — 시간당·일 전역 한도 공유
  now?: () => number;
  resumeAfter?: string | null; // 자동 정지 재개 날짜(기본 FORUM_AI_RESUME_AFTER)
  deadlineAt: number; // 이 시각까지 함수가 살아 있어야 한다(ms epoch, 시작 + maxDuration)
}

export type ForumCronResult =
  | { status: "skipped"; reason: "off" | "paused" | "holiday" | "time" | "locked" | "full" }
  | { status: "ran"; posts: number; llmCalls: number };

const DAY_MS = 86_400_000;
const ANCHOR = Date.parse("2026-01-01T00:00:00Z");
export const kstDate = (ms: number): string => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);

/** 앵커(2026-01-01)부터 date까지의 영업일 번호(date 포함, 첫 영업일 = 1) */
export function businessDayNo(date: string): number {
  let n = 0;
  for (let t = ANCHOR; t <= Date.parse(`${date}T00:00:00Z`); t += DAY_MS) if (isKrBusinessDay(new Date(t))) n += 1;
  return n;
}
export function prevBusinessDay(date: string): string {
  let t = Date.parse(`${date}T00:00:00Z`) - DAY_MS;
  for (let i = 0; i < 14; i++, t -= DAY_MS) if (isKrBusinessDay(new Date(t))) return new Date(t).toISOString().slice(0, 10);
  return new Date(t).toISOString().slice(0, 10);
}

export async function runForumCron(deps: ForumCronDeps): Promise<ForumCronResult> {
  const { st } = deps;
  const clock = deps.now ?? Date.now;
  const today = kstDate(clock());
  if (!deps.enabled) return { status: "skipped", reason: "off" };
  if ((await isPaused(st)) || (await isAutoPaused(st, deps.resumeAfter))) return { status: "skipped", reason: "paused" };
  if (!isKrBusinessDay(new Date(`${today}T00:00:00Z`))) return { status: "skipped", reason: "holiday" };
  if (deps.deadlineAt - clock() < MIN_TIME_BUDGET_MS) {
    await recordStat(st, today, { rejected: "time" });
    return { status: "skipped", reason: "time" };
  }

  if ((await st.acquireLock(K.lock(today), 86_400)) === null) return { status: "skipped", reason: "locked" };
  let saved = (await getDayIds(st, today)).length;
  if (saved >= MAX_POSTS_PER_DAY) return { status: "skipped", reason: "full" };

  const no = businessDayNo(today);
  const { topic: baseTopic, angle: angleIdx } = pickIndexes(no);
  const used = new Set<string>();
  for (const id of await getDayIds(st, today)) { const p = await getPost(st, id); if (p) used.add(p.ticker); }

  let calls = 0;
  let posts = 0;
  let quotaStop = false;
  let qualityRej = 0;
  for (const persona of PERSONA_ORDER) {
    if (saved >= MAX_POSTS_PER_DAY || quotaStop) break;
    if (deps.deadlineAt - clock() < MIN_TIME_BUDGET_MS) { await recordStat(st, today, { rejected: "time" }); break; }
    const list = TOPICS[persona];
    // 같은 날 종목 겹침 0 — 두 페르소나 공유 종목이 같은 날 걸리면 뒤 페르소나가 다음 순번을 쓴다
    let idx = baseTopic;
    for (let i = 0; i < list.length && used.has(list[idx].ticker); i++) idx = (idx + 1) % list.length;
    const topic = list[idx];
    const angle = ANGLES[persona][angleIdx];
    const input = buildLlmInput(persona, topic, today, angle);
    for (let attempt = 0; attempt < 2; attempt++) {
      if (calls >= MAX_LLM_CALLS_PER_DAY) break;
      if (deps.deadlineAt - clock() < MIN_TIME_BUDGET_MS) { await recordStat(st, today, { rejected: "time" }); break; }
      if (!(await deps.reserve())) { await recordStat(st, today, { rejected: "quota" }); quotaStop = true; break; }
      calls += 1;
      let draft: unknown;
      try {
        draft = await deps.generate(input, AbortSignal.timeout(Math.max(5_000, Math.min(20_000, deps.deadlineAt - clock() - 5_000))));
      } catch {
        await recordStat(st, today, { rejected: "llm" });
        continue;
      }
      const v = validateDraft(draft, { persona, name: topic.name });
      if (!v.ok) {
        await recordStat(st, today, { rejected: v.code });
        qualityRej += 1;
        continue;
      }
      const d = draft as { issue: string; pros: [string, string]; cons: [string, string]; question: string };
      const post: ForumPost = {
        v: 1, id: postId(today, persona), persona: persona as PersonaId, ticker: topic.ticker, name: topic.name, date: today, angle,
        issue: d.issue.trim(), pros: d.pros.map((x) => x.trim()) as [string, string], cons: d.cons.map((x) => x.trim()) as [string, string],
        question: d.question.trim(), model: FORUM_MODEL, createdAt: clock(),
      };
      if (await savePost(st, post)) {
        saved += 1; posts += 1; used.add(topic.ticker);
        await recordStat(st, today, { ok: 1, angle });
      }
      break;
    }
    if (qualityRej >= BAD_DAY_REJECTS) break; // 그날 폐기가 시도의 절반 이상 — 그날 남은 생성 중단
  }
  await autoPauseOnBadDays(st, today);
  return { status: "ran", posts, llmCalls: calls };
}

/** 그날 품질 폐기(시간·한도·LLM 장애 제외)가 하루 호출 상한의 절반(6회 중 3회) 이상이면 나쁜 날 */
export const BAD_DAY_REJECTS = Math.ceil(MAX_LLM_CALLS_PER_DAY / 2);
export function isBadDay(s: { rejected: Record<string, number> } | null): boolean {
  if (!s) return false;
  const rej = Object.entries(s.rejected).reduce((a, [k, n]) => (k === "time" || k === "quota" || k === "llm" ? a : a + n), 0);
  return rej >= BAD_DAY_REJECTS;
}

/** 나쁜 날이 2영업일 연속이면 자동 정지(`forum:ai:autopause={date}`) — 재개는 FORUM_AI_RESUME_AFTER 날짜 변경 PR */
async function autoPauseOnBadDays(st: ForumStorage, today: string): Promise<void> {
  if (!isBadDay(await getStat(st, today))) return;
  if (isBadDay(await getStat(st, prevBusinessDay(today)))) await setAutoPause(st, today);
}
