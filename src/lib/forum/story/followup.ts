// AI 이어 댓글(5.280, 대표 지시) — 최근 48시간에 사람 댓글이 새로 달린 스레드에만, 그 댓글에 답하는 댓글 1개를 단다. AI끼리 이어 달기 0.
// 실행: 푸시 cron 뒤 story 단계 + story-feed 읽기 뒤 `after()` 틱(전역 잠금·운영 60분·KST 07~24시). 새 cron·비밀값 0. 입력은 공개 글·댓글뿐(사용자 자산 값 0).
import { PERSONA_ORDER } from "../constants";
import { displayName } from "./compose-ai";
import { answers, axisGuide, timeAxis, fallbackReply, followShape, belowOwn, personaMax, replyProblem, saidAlready } from "./reply-shape";
import { splitSentences } from "./text";
import type { PersonaId } from "../types";
import { stockNameHit } from "../validate";
import { checkReply, judgeReplies, kstDate, note, sectorsOf, sigOf, type AiDeps, type Budget } from "./ai";
import { postContext, topicOfContext } from "./post-context";
import { buildFollowInput, personaForKind, type TargetKind } from "./ai-prompt";
import { COMMENTS_PER_POST, FOLLOW_AI_PER_THREAD, FOLLOW_CALLS_PER_TICK, FOLLOW_COOLDOWN_SEC, FOLLOW_GIVE_UP, FOLLOW_JUDGE_PER_THREAD, FOLLOW_PER_TICK, FOLLOW_WINDOW_MS, GLOBAL_USAGE_STOP, NS_LIMITS, TICK_INTERVAL_SEC, type Ns } from "./constants";
import { isHidden } from "./moderation";
import { mutateSnapshot, readSnapshot, type StoryStorage } from "./store";
import type { AiBody, SComment, SPost, StorySnapshot } from "./types";
import { sha256Hex } from "@/lib/cloud-sync/crypto";

const DAY_TTL = 2 * 86_400;
export const FAIL_TTL = 2 * 86_400; // 틱 간격보다 훨씬 길게(Redis 카운터는 만료를 갱신하지 않는다) — 사람 댓글 창(48시간)과 같다
export { answers, followShape };

/** AI 자동화(글·종합·댓글·이슈) 호출 예약 — 이름공간별 일 예산 안에서만. 사람 글 검사(L3)는 이 예산을 거치지 않아 항상 우선한다 */
export function aiReserve(st: Pick<StoryStorage, "incrementCounter">, ns: Ns, reserve: () => Promise<boolean>, now: () => number = Date.now): () => Promise<boolean> {
  return async () => {
    const key = `rl:forum:${ns}:aicalls:${kstDate(now())}`;
    if ((await st.incrementCounter(key, 1, DAY_TTL)) <= NS_LIMITS[ns].aiCalls && (await reserve())) return true;
    await st.incrementCounter(key, -1, DAY_TTL);
    return false;
  };
}

// 주제어 — 댓글에서 답에 그대로 넣을 수 있는 낱말(서술어·접속어·지시어·종목명 제외)
const STOP = /^(?:저도|저는|제가|우리|다들|여러분|그냥|정말|진짜|요즘|지금|이번|오늘|어제|때문|어떻게|어떤|얼마|정도|생각|이거|그거|저거|이게|그게|혹시|근데|그런데|그리고|하지만|약간|조금|많이|너무|계속|아직|다시|같이|그럼|일단|보통|역시|아마|거의|별로|완전|궁금|고민|감사|동감|공감|좋은|댓글)/;
const PREDICATE = /(?:다|요|죠|까|네|서|고|며|면|랑|듯|음|함|던|는|은|을|한|할|된|될|게)$/;
const JOSA = /(?:에서|에게|으로|까지|부터|이나|이랑|처럼|보다|은|는|이|가|을|를|의|에|와|과|로|도|만|랑)$/;
export function topicWords(text: string): string[] {
  const words = (text.match(/[가-힣]{2,}|[A-Za-z]{2,}/g) ?? []).map((w) => (w.length > 2 ? w.replace(JOSA, "") : w));
  return [...new Set(words.filter((w) => w.length >= 2 && !STOP.test(w) && !PREDICATE.test(w) && !stockNameHit(w)))].slice(0, 4);
}

/** 자기 구성 한 문장 — 글쓴 AI가 비중·구성 물음에 답할 때만, 카드의 가상 보유 값으로 코드가 쓴다 */
export function ownFact(post: SPost, persona: PersonaId, comment: string): string | undefined { // 대상: 댓글이 부른 항목 → 글이 먼저 말한 항목 → 가장 큰 비중
  if (post.ai?.p !== persona || !post.attach || !/비중|비율|구성|분산|분야|종목|포트/.test(comment)) return undefined;
  const list = post.attach.kind === "holdings"
    ? post.attach.items.map((i) => ({ name: displayName(i.ticker, persona), pct: i.pct5 }))
    : post.attach.buckets.map((b) => ({ name: `${b.key} 분야`, pct: b.pct5 }));
  const withPct = list.filter((x): x is { name: string; pct: number } => x.pct != null).sort((a, b) => b.pct - a.pct);
  const word = (x: { name: string }) => x.name.replace(/ 분야$/, "");
  const said = post.ai?.voice?.text ?? "";
  const hit = withPct.find((x) => comment.includes(word(x))) ?? withPct.filter((x) => said.includes(word(x))).sort((a, b) => said.indexOf(word(a)) - said.indexOf(word(b)))[0] ?? withPct[0];
  return hit ? `제 구성에서 ${hit.name} 비중은 ${hit.pct}%예요.` : undefined;
}
const withFact = (text: string, fact: string | undefined, said: string[]): string => {
  if (!fact || /\d\s?(?:%|퍼센트)/.test(text) || said.some((x) => x.includes(fact.replace(/[.]$/, "")))) return text; // 이미 %를 말했거나 같은 글에 있는 문장은 붙이지 않는다
  const s = splitSentences(text);
  return [...s.slice(0, -1), fact, s[s.length - 1]].join(" ");
};

export interface FollowTarget { post: SPost; human: SComment; lastAi?: PersonaId; must: string[]; /** 이 글에 이미 달린 AI 댓글 — 같은 문장을 다시 쓰지 않는다 */ said: string[] }
/** 답할 스레드 — 최신 사람 활동순. cooldownMs=0은 저장 직전 재확인·preview 수동 확인용 */
export function followTargets(snap: StorySnapshot, now: number, ops: AiDeps["ops"], cooldownMs = FOLLOW_COOLDOWN_SEC.u * 1000): FollowTarget[] {
  const out: FollowTarget[] = [];
  for (const post of snap.posts) {
    if (post.st !== "shown" || isHidden(snap, post.id, now, ops)) continue;
    const list = snap.comments.filter((c) => c.pid === post.id && c.st === "shown").sort((a, b) => a.at - b.at);
    if (list.length >= COMMENTS_PER_POST) continue;
    const ais = list.filter((c) => c.ai);
    if (ais.length >= FOLLOW_AI_PER_THREAD) continue;
    const ai = ais.at(-1);
    // 마지막 AI 댓글 뒤의 사람 댓글 중 주제어가 있는 가장 최근 것 — '저도 궁금해요'가 덧달려도 앞 물음에 답한다
    const human = list.filter((c) => !c.ai && c.body && (!ai || c.at > ai.at) && !isHidden(snap, c.id, now, ops) && topicWords(c.body).length).at(-1);
    if (!human || now - human.at > FOLLOW_WINDOW_MS || (ai && now - ai.at < cooldownMs)) continue;
    const must = topicWords(human.body as string);
    out.push({ post, human, ...(ai?.ai ? { lastAi: ai.ai.p } : {}), must, said: ais.map((c) => c.ai?.voice?.text ?? "").filter(Boolean) });
  }
  return out.sort((a, b) => b.human.at - a.human.at);
}

/** 답하는 AI — AI 글은 글쓴 투자자, 사람 글은 대상에 맞는 투자자. 직전 AI와 같으면 다음 투자자(연속 금지) */
export function followPersona(t: FollowTarget): PersonaId {
  const kind: TargetKind = t.post.attach?.kind === "sector" || t.post.attach?.kind === "holdings" ? t.post.attach.kind : "none";
  const first = t.post.ai?.p ?? personaForKind(kind);
  return first !== t.lastAi ? first : PERSONA_ORDER[(PERSONA_ORDER.indexOf(first) + 1) % PERSONA_ORDER.length];
}

export interface FollowResult { threads: number; made: number; calls: number; skipped?: "daily" | "usage" }
export interface FollowOpts { deadlineAt: number; cooldown?: boolean; /** 서버 전역 오늘 Gemini 사용 비율(0~1) */ usage?: () => Promise<number> }

export async function runFollowups(deps: AiDeps, o: FollowOpts, budget: Budget = { calls: 0 }): Promise<FollowResult> {
  const res: FollowResult = { threads: 0, made: 0, calls: 0 };
  if (o.usage && (await o.usage()) >= GLOBAL_USAGE_STOP) return { ...res, skipped: "usage" };
  const dayKey = `rl:forum:${deps.ns}:follow:${kstDate(deps.now())}`;
  const snap = await readSnapshot(deps.st, deps.ns);
  const targets = followTargets(snap, deps.now(), deps.ops, o.cooldown === false ? 0 : FOLLOW_COOLDOWN_SEC[deps.ns] * 1000);
  for (const t of targets) {
    if (res.threads >= FOLLOW_PER_TICK) break;
    const failKey = `rl:forum:${deps.ns}:ffail:${t.post.id}:${t.human.id}`; // 새 사람 댓글이 달리면 키가 바뀌어 다시 시도한다
    if (!budget.force && (await deps.st.incrementCounter(failKey, 0, FAIL_TTL)) >= FOLLOW_GIVE_UP) { budget.trace?.push({ kind: "followup", stage: "giveup", text: t.human.body }); continue; }
    if (o.deadlineAt - deps.now() < 6_000 || res.calls >= FOLLOW_CALLS_PER_TICK) break;
    if ((await deps.st.incrementCounter(dayKey, 0, DAY_TTL)) >= NS_LIMITS[deps.ns].follow) return { ...res, skipped: "daily" };
    res.threads += 1;
    const persona = followPersona(t);
    const min = personaMax(snap.posts, persona);
    const news = t.post.ai?.trend?.text;
    const said0 = t.post.ai?.voice?.text ?? t.post.ai?.issue ?? "", q = t.post.ai?.voice && !said0.includes(t.post.ai.question) ? t.post.ai.question : ""; // 새 정기 글은 물음이 본문 밖에 있다
    const postText = t.post.body ?? [said0, q, news ? `참고 기사: ${news}` : ""].filter(Boolean).join(" ");
    const text = t.human.body as string;
    const input = { ...buildFollowInput(persona, t.post.topic, sectorsOf(t.post), postText, text, t.must, !!t.post.ai), ...(min && !timeAxis(text) ? { 내최대비중: `${min}%` } : {}), ...axisGuide(text) };
    let hint: string | undefined;
    let tried = false, passed = false, judged = 0;
    const save = async (draftBody: AiBody) => {
      const ai = { ...draftBody, voice: { ...draftBody.voice!, text: withFact(draftBody.voice!.text, ownFact(t.post, persona, text), t.said) } };
      const id = `c-${(await sha256Hex(`ai-follow|${t.post.id}|${t.human.id}`)).slice(0, 12)}`;
      const saved = await mutateSnapshot(deps.st, deps.ns, deps.now(), (s) => {
        const cur = followTargets(s, deps.now(), deps.ops, 0).find((x) => x.post.id === t.post.id);
        if (!cur || cur.human.id !== t.human.id || s.comments.some((c) => c.id === id)) return false; // 그 사이 삭제·새 댓글·중복이면 버린다
        s.comments.push({ id, pid: t.post.id, h: "ai", ai, at: deps.now(), st: "shown" });
        return true;
      });
      if (saved) { res.made += 1; await deps.st.incrementCounter(dayKey, 1, DAY_TTL); }
      return saved;
    };
    // 댓글에 나온 대상, 없으면 글의 대상
    const said = postContext(text), whole = postContext(postText, t.post.attach);
    const about = topicOfContext(said) ? said : whole;
    const fallback = async (): Promise<boolean> => {
      const line = fallbackReply(text, t.said, `${t.post.id}|${t.human.id}`, min, about);
      return !!line && save({ p: persona, issue: "", pros: [], cons: [], question: "", voice: { t: "follow", tp: "", mo: 0, text: line } });
    };
    for (let attempt = 0; attempt < 3 && judged < FOLLOW_JUDGE_PER_THREAD && res.calls < FOLLOW_CALLS_PER_TICK; attempt++) {
      if (!(await deps.reserve())) return res;
      res.calls += 1; budget.calls += 1; tried = true;
      let body: ReturnType<typeof checkReply> | undefined;
      try {
        const out = (await deps.draft("followup", input, sigOf(deps, o.deadlineAt), hint)) as { candidates?: unknown[] } | null;
        const hints: string[] = [];
        const passing: ReturnType<typeof checkReply>[] = [], weakOnly: ReturnType<typeof checkReply>[] = [];
        for (const cand of (out?.candidates ?? []).slice(0, 3)) {
          const r = checkReply(cand, "followup", persona, [text, postText], [...sectorsOf(t.post), ...whole.sectors], [...said.allow, ...whole.allow]);
          const shape = r.ok ? replyProblem(r.body.voice!.text, text, `${text} ${postText} ${sectorsOf(t.post).join(" ")}`, !t.post.ai && t.human.h === t.post.h ? `${text} ${postText}` : text) // 상대의 기간은 상대가 쓴 글에서만(AI 글의 기간은 AI 것)
          : null;
          const clash = !r.ok ? null : saidAlready(r.body.voice!.text, t.said) ? "copy" : belowOwn(r.body.voice!.text, min) ? "ratio" : null;
          const keyed = r.ok && t.must.some((w) => r.body.voice!.text.includes(w));
          if (r.ok && !clash && !shape && keyed) { passing.push(r); continue; }
          if (r.ok && !clash && (!shape || shape === "weak")) weakOnly.push(r); // 낱말 확인만 못 넘은 후보는 판정에 맡긴다
          const code = r.ok ? (clash ?? shape ?? "keyword") : r.code;
          note(budget, "followup", code, r.ok ? undefined : r.hit);
          budget.trace?.push({ kind: "followup", stage: "rule", code, text: r.ok ? r.body.voice!.text : String((cand as { text?: unknown })?.text ?? "") });
          hints.push(`${code}|${r.ok ? (code === "keyword" ? t.must.join(" ") : "답 1문장 + 되묻는 물음 1문장") : (r.hit ?? "").slice(0, 20)}`);
        }
        // 규칙을 통과한 후보를 한 번에 판정 — 탈락하면 한 번만 다시 생성한다
        const pool = [...passing, ...weakOnly];
        if (pool.length && res.calls < FOLLOW_CALLS_PER_TICK) {
          if (!(await deps.reserve())) return res;
          res.calls += 1; budget.calls += 1; judged += 1;
          const at = await judgeReplies(deps, text, pool.map((p) => (p.ok ? p.body.voice!.text : "")), sigOf(deps, o.deadlineAt), budget.trace, "followup");
          if (at >= 0) body = pool[at];
          else if (at === -2 && passing[0]) body = passing[0]; // 판정 호출 실패일 때만
          else { note(budget, "followup", "judge"); hints.unshift("judge|"); }
        }
        hint = hints.join("\n");
      } catch (e) { note(budget, "followup", "error"); budget.trace?.push({ kind: "followup", stage: "call-error", code: (e as Error).name }); hint = undefined; }
      if (!body?.ok) continue;
      passed = true;
      await save(body.body);
      break;
    }
    // 쓸 후보가 없으면(규칙·판정 탈락, 호출 오류) 같은 틱에 코드가 쓴 답을 단다. 그것도 못 달면 실패로 세어 LLM을 계속 부르지 않는다
    if (tried && !passed && !(await fallback())) await deps.st.incrementCounter(failKey, 1, FAIL_TTL);
  }
  return res;
}

/** 읽기 뒤 자동 틱 — 전역 잠금은 풀지 않고 TTL로 만료시켜 간격을 만든다(운영 60분·pv 10분). 운영·audit은 KST 07~24시만.
 * before = 같은 잠금 안에서 먼저 할 일(pv의 정기 글·첫 댓글 보충) */
export async function runTick(deps: AiDeps, o: FollowOpts, before?: () => Promise<unknown>): Promise<FollowResult | null> {
  if (deps.ns !== "pv" && new Date(deps.now() + 9 * 3600_000).getUTCHours() < 7) return null;
  if (!(await deps.st.acquireLock(`forum:${deps.ns}:tick`, TICK_INTERVAL_SEC[deps.ns]))) return null;
  if (before) await before();
  return runFollowups(deps, o);
}
