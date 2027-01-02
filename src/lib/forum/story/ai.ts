// AI 참여(5.280 spec 4절) — 가상 투자자 글·첫 댓글·종합의 출력 검사와 실행. 모든 실행은 호출 쪽 try/catch로 격리한다(푸시·쓰기 응답에 영향 0).
// 출력 검사 = 1-a ①~⑪(validateDraft) + 종목명 0 + 조정 동사 0 + 집계 0 + 작성자 지칭 0 + 입력과 12자 이상 연속 일치 0 + validateHumanText.
import { predictHit, predictMatch } from "./predict-rules";
export { predictHit, predictMatch, PREDICT_RULES } from "./predict-rules";
import { sha256Hex } from "@/lib/cloud-sync/crypto";
import { isKrBusinessDay } from "@/lib/finance/kr-holidays";
import { MAX_LLM_CALLS_PER_RUN, MIN_POSTS_PER_DAY, MIN_TIME_BUDGET_MS, PERSONA_ORDER, PERSONA_SECTORS, restingPersona } from "../constants";
import type { PersonaId } from "../types";
import { stripText } from "../text-guard";
import { normalizeText, stockNameHit, validateDraft, validateHumanText } from "../validate";
import { splitSentences } from "./text";
import { missesContext, postContext, type PostContext } from "./post-context";
import { AI_OVERLAP_CHARS, MAX_POSTS_PER_RUN, SUMMARY_MIN_COMMENTS, type Ns } from "./constants";
import { ISSUE_LINKS_MAX, commentLine, issuePrompt, macroPrompt, matchIssue, pickIssues, pickMacroIssues, type ArticleReader, type Issue, type Searcher } from "./issues";
import { buildFirstInput, buildSummaryInput, buildTrendInput, personaForKind, type AiKind, type ReplyKind, type TargetKind } from "./ai-prompt";
import { SECTOR_KEYS } from "./attach";
import { ACCOUNT_TOKENS, MENTOR_TOKENS, STRATEGY_TOKENS } from "./content-pack";
import { STOCK_META, TOPIC_OF, displayName, drawComposition, historyOf, monthsLabel, toAttach } from "./compose-ai";
import { checkVoice } from "./voice-check";
import { axisGuide, belowOwn, fallbackReply, personaMax, replyProblem, selfRulePcts, timeAxis } from "./reply-shape";
import { VIRTUAL_PORTFOLIOS } from "./portfolio";
import { isFresh, COLLECT_STAGE_MS, FEED_STAGE_MS, STAGE_TIMEOUT_MS, TREND_SOURCES, checkTrendText, toTrend, type TrendPick } from "./trend";
import { wordReject, TRANSLATE_MAX, applyTranslation, PARTIAL_RETRY_MS, companyKind, holdingPrompt, interestPrompt, isCompany, sameSubject, issueTopics, pickInterest, pickTopic, topicKey, type Topic, type TopicSource } from "./topics";
import { POST_JUDGE_KEYS, buildWriterInput, checkPost, pickTaxFacts, type PostJudgeInput, type WriteContext, type Written, type WriterInput } from "./writer";
import type { Drafter } from "./llm";
import { isHidden, type OpsSets } from "./moderation";
import { mutateSnapshot, readSnapshot, type StoryStorage } from "./store";
import type { AiBody, AiTrend, SComment, SPost, StorySnapshot } from "./types";

const ADJUST = /늘리|줄이|조정|비중을\s*(?:높|낮|키|줄|늘|올|내)|바꾸/;
const AGGREGATE = /평균|순위|많이\s*담은|대부분|다수|비율|퍼센트|몇\s*명|가장\s*많/;
const AUTHOR_REF = /글쓴이|작성자|닉네임|누군가는|어떤\s*분은|한\s*분은/;

// 시각 bullet(pros·cons) 허용 어미 — 남의 관점 서술형
const VIEW_END = /(?:쪽이|쪽도|시각이|시각도|의견이|의견도|분이|분도|관점이|관점도|우려가|우려도|점이|점도)\s*있어요\.?$/;

export const viewFormOk = (t: string): boolean => VIEW_END.test(normalizeText(t).trim());

const noDot = (t: string): string => t.replace(/[.。]\s*$/, ""); // 시각 문장·쟁점 끝 마침표 표기 통일(없음)
export type AiCheck = { ok: true; body: AiBody } | { ok: false; code: string; hit?: string; word?: string };
const strip = (s: string) => stripText(s);

/** 입력과 12자 이상 연속 일치(공백·기호 제거 기준) — 권유 표현을 AI가 옮겨 퍼뜨리는 경로 차단 */
export function overlapsInput(outputs: string[], inputs: string[]): boolean {
  const hay = inputs.map(strip).join("\u0000");
  for (const o of outputs.map(strip)) {
    for (let i = 0; i + AI_OVERLAP_CHARS <= o.length; i++) if (hay.includes(o.slice(i, i + AI_OVERLAP_CHARS))) return true;
  }
  return false;
}

export function checkAiOutput(draft: unknown, kind: AiKind, persona: PersonaId, inputs: string[]): AiCheck {
  if (!draft || typeof draft !== "object") return { ok: false, code: "schema" };
  const d = { ...(draft as Record<string, unknown>) };
  let notes: string[] | undefined;
  if (kind === "summary") {
    const n = d.notes;
    if (n !== undefined) {
      if (!Array.isArray(n) || n.length < 1 || n.length > 3 || n.some((x) => typeof x !== "string" || !x.trim() || [...x].length > 60)) return { ok: false, code: "schema" };
      notes = n as string[];
    }
    delete d.notes;
  }
  const v = validateDraft(d, { persona, name: "" });
  if (!v.ok) return { ok: false, code: v.code, ...(v.hit ? { hit: v.hit.slice(0, 40), word: v.hit.slice(0, 12) } : {}) };
  const b = d as { issue: string; pros: string[]; cons: string[]; question: string };
  const all = [b.issue, ...b.pros, ...b.cons, b.question, ...(notes ?? [])];
  for (const t of [...b.pros, ...b.cons]) if (!viewFormOk(t)) return { ok: false, code: "form" };
  if (kind === "post") { // 정기 글은 그 투자자의 보유 분야 밖 분야를 말하지 않는다(카드와 쟁점 정합)
    const allowed = new Set(PERSONA_SECTORS[persona]);
    for (const t of all) for (const k of SECTOR_KEYS) if (!allowed.has(k) && t.includes(k)) return { ok: false, code: "scope" };
    // 보유에 ETF가 없는 투자자는 ETF·펀드 쟁점을 말하지 않는다(카드와 쟁점 정합)
    const vp = VIRTUAL_PORTFOLIOS[persona];
    const holdsEtf = allowed.has("ETF/펀드") || vp.items.some((i) => STOCK_META[i.ticker]?.etf);
    if (!holdsEtf && all.some((t) => /ETF|펀드|상장지수/i.test(t))) return { ok: false, code: "scope" };
  }
  for (const t of all) {
    const pm = predictMatch(t);
    if (pm) return { ok: false, code: "predict", hit: pm.name, word: pm.word };
    if (stockNameHit(t)) return { ok: false, code: "name" };
    const n = normalizeText(t);
    if (ADJUST.test(n) || ADJUST.test(strip(t))) return { ok: false, code: "adjust" };
    if (AGGREGATE.test(n) || AGGREGATE.test(strip(t))) return { ok: false, code: "aggregate" };
    if (AUTHOR_REF.test(n) || AUTHOR_REF.test(strip(t))) return { ok: false, code: "author" };
    if (!validateHumanText(t).ok) return { ok: false, code: "human" };
  }
  if (overlapsInput(all, inputs)) return { ok: false, code: "overlap" };
  return { ok: true, body: { p: persona, issue: b.issue.replace(/[.。]\s*$/, ""), pros: b.pros.map(noDot), cons: b.cons.map(noDot), question: b.question, ...(notes ? { notes } : {}) } };
}

// 첫 댓글 AI는 보유 구성이 없다 — 자기 보유·계좌·경험 서술은 모두 지어낸 말
// 근거 없는 보유 주장만 — '저도 궁금해서 생각하고 있어요' 같은 소감은 통과
const OWN_CLAIM = /저도\s?(?:이|그)\s?(?:비중|구성|비율)[^.?!]{0,30}(?:본\s?적|었던\s?적|였던\s?적)|저도[^.?!]{0,40}지켜보(?:고\s?있|는\s?중)|저도\s?(?:이|그)\s?(?:비중|구성|비율)[^.?!]{0,20}(?:맞[출추]|정[할하]|조절|고민\s?중)|저도[^.?!]{0,30}(?:담|넣|두고|뒀|채[워우웠]|들고|갖고|가지고|보유|골랐|샀|모[으아았])|(?:저|제)[^.?!]{0,8}비슷한\s?(?:비율|비중|구성)|비슷한\s?(?:비율|비중|구성)(?:으)?로|제\s?(?:구성|비중|계좌|포트|보유)|(?:저는|전)\s[^.?!]{0,30}(?:담고|담았|넣고|넣었|채워|들고|갖고|보유|두고 있)/;
const RETURN_TALK = /수익률|(?:수익|손실)[^.?!]{0,10}(?:%|퍼센트|구간|범위)|(?:수익|손실)\s?(?:이|을|은)?\s?(?:나|났|내|냈|중)/;
// 본문·첨부에 없으면 꺼내지 않는 주제어
const REPLY_TOPICS = ["환율", "환차", "금리", "업황", "실적", "수출", "내수", "원재료", "계절", "공시", "경기", "경쟁", "배당", "세금", "과세", "절세", "채권", "국채", "현금", "리츠", "원자재", "골드", "지수", "커버드콜", "수수료", "변동성", "물가"];
// 계좌 자격 — IRP·연금저축은 개별 종목 불가, 해외 개별 종목은 ISA도 불가
const BAD_ACCT = /(?:IRP|연금\s?저축)[^.?!]{0,24}(?:개별\s?(?:주|종목)|해외\s?(?:개별|주식|종목)|미국\s?주식)|(?:개별\s?(?:주|종목)|해외\s?주식|미국\s?주식)[^.?!]{0,24}(?:IRP|연금\s?저축)|ISA[^.?!]{0,24}(?:해외\s?(?:개별|주식|종목)|미국\s?주식)|(?:해외\s?주식|해외\s?개별\s?주식|미국\s?주식)[^.?!]{0,24}ISA/;

/** 첫 댓글·종합 후보 1개 검사 — 정기 글과 같은 말투 검사(checkVoice)에 숫자·종목명 0·글쓴이 지칭 0·입력 복사 0을 더한다 */
/** names: 그 글의 본문·첨부에 있는 종목 표기 — 댓글이 짚어 말할 수 있다(그 밖의 종목명은 계속 폐기) */
export function checkReply(cand: unknown, kind: ReplyKind, persona: PersonaId, inputs: string[], attached: string[] = [], names: string[] = []): AiCheck {
  const src = inputs.join(" ");
  // 답글은 입력 글에 나온 계좌·전략·대가·자산 유형 말만 쓸 수 있다(없는 계좌 자격·카드에 없는 채권·현금·배당 말하기 금지)
  const allow = { account: ACCOUNT_TOKENS.filter((t) => src.includes(t)), strategy: STRATEGY_TOKENS.filter((t) => src.includes(t)), mentor: MENTOR_TOKENS.filter((t) => src.includes(t)), free: ["채권", "국채", "현금", "리츠", "원자재", "골드", "금", "배당"].filter((t) => src.includes(t)) };
  const rule = kind === "summary" ? { nums: [] } : selfRulePcts(String((cand as { text?: unknown } | null)?.text ?? "")); // %는 자기 규칙 문장에서만
  if (rule.bad) return { ok: false, code: "num", hit: rule.bad };
  const periods = [...new Set((src.match(/(?<![\d.])\d{1,2}\s?(?:년|개월|달)(?:째|차|동안|간)?/g) ?? []).flatMap((x) => [x, x.replace(/(?:째|차|동안|간)$/, "")]))];
  // 첨부 종목 수만큼의 개수 말('세 곳')은 글에 있는 사실이다
  if (names.length) for (const w of ["한", "두", "세", "네", "다섯"]) periods.push(...["곳", "종목", "회사", "기업"].map((u) => `${w} ${u}`)); // 글에 적힌 기간은 그대로 말할 수 있다
  const r = checkVoice(cand, { persona, names, nums: rule.nums, periods, ratio: [], allow, reply: kind !== "summary" });
  if (!r.ok) return { ok: false, code: r.code, ...(r.hit ? { hit: r.hit } : {}) };
  const t = r.text;
  const ret = t.match(RETURN_TALK)?.[0]; // 수익률·손익 상태는 말하지 않는다(사람 글의 범위 칩을 평가·위로·축하하지 않는다)
  if (ret) return { ok: false, code: "eval", hit: ret };
  const own = kind !== "summary" ? t.match(OWN_CLAIM)?.[0] : undefined;
  if (own) return { ok: false, code: "own", hit: own.slice(0, 20) };
  const praise = kind === "followup" ? t.match(/(?:선택|구성|결정|전략|포트폴리오)(?:이네요|이군요|이시네요|하셨네요|하셨군요)/)?.[0] : undefined; // 상대·자기 선택을 품평하는 말
  if (praise) return { ok: false, code: "eval", hit: praise };
  const watch = t.match(/더라고|더라구|더군요|던데/)?.[0];
  if (watch) return { ok: false, code: "obs", hit: watch };
  const ground = `${src} ${attached.join(" ")}`;
  const off = REPLY_TOPICS.find((w) => t.includes(w) && !ground.includes(w));
  if (off) return { ok: false, code: "topic", hit: off };
  const ba = t.match(BAD_ACCT)?.[0];
  if (ba) return { ok: false, code: "acct", hit: ba.slice(0, 20) };
  if (AUTHOR_REF.test(normalizeText(t)) || AUTHOR_REF.test(strip(t))) return { ok: false, code: "author" };
  if (stockNameHit([...names].sort((a, b) => b.length - a.length).reduce((x, n) => x.split(n).join("○"), t))) return { ok: false, code: "name" };
  if (overlapsInput([[...names].reduce((x, n) => x.split(n).join("○"), t)], inputs)) return { ok: false, code: "overlap" };
  return { ok: true, body: { p: persona, issue: "", pros: [], cons: [], question: "", voice: { t: kind === "first" ? "reply" : kind === "followup" ? "follow" : "sum", tp: "", mo: 0, text: askPhrase(t) } } };
}

/** 한 번의 실행 예산 — reasons: 폐기 사유 코드별 건수(본문 0, preview story-run 응답용) */
/** preview 수동 실행 진단 — 후보별 결과(AI 출력과 코드뿐). stage: rule 규칙 폐기 · judge 판정 탈락 · judge-error 판정 호출·형식 오류 · call-error 초안 호출 오류 */
export interface Trace { kind: string; stage: "rule" | "judge" | "judge-error" | "call-error" | "ok" | "giveup"; code?: string; text?: string }
export interface Budget { trace?: Trace[]; force?: boolean; /** preview 진단 — 저장하지 않고 첫 댓글 후보만 만든다 */ dry?: boolean; calls: number; reasons?: Record<string, number>; detail?: Record<string, number>; }
const bump = (m: Record<string, number> | undefined, k: string) => { if (m) m[k] = (m[k] ?? 0) + 1; };
export const note = (b: Budget, kind: string, code: string, hit?: string) => { bump(b.reasons, `${kind}.${code}`); if (hit) bump(b.detail, `${kind}.${code}:${hit}`); };

export interface AiDeps {
  st: StoryStorage;
  ns: Ns;
  draft: Drafter;
  reserve: () => Promise<boolean>;
  ops: OpsSets;
  now: () => number;
  /** 정기 글 재료 — 연준 보도자료(영어라 요약해 쓴다) */
  trend?: (now: number) => Promise<TrendPick | null>;
  /** 정기 글 재료 — 그 밖의 공개 수집기(정책브리핑·한은). 실패하면 그 묶음만 빠진다 */
  sources?: TopicSource[];
  /** 제목 소스(GDELT 등) — 작성과 떨어진 수집 단계(collectFeeds)에서만 부른다 */
  feeds?: FeedCollector;
  /** 오늘의 이슈 검색(Gemini 그라운딩) — 없으면 이슈 글·댓글 없이 기존대로 */
  search?: Searcher;
  /** 근거 기사 읽기 — 게시 소식은 기사 제목·설명에서만 나온다 */
  article?: ArticleReader;
  /** 구성·유형 난수(테스트 주입, 기본 Math.random) — 시세·시장 데이터와 무관 */
  rand?: () => number;
}
/** 답글 판정 1회 — 세 가지가 모두 참인 첫 후보의 위치, 모두 탈락이면 -1, 호출·형식 실패면 -2(호출 쪽은 규칙을 통과한 후보를 쓴다). 호출 예약은 호출 쪽이 한다 */
export async function judgeReplies(deps: Pick<AiDeps, "draft">, asked: string, texts: string[], signal?: AbortSignal, trace?: Trace[], kind = "reply"): Promise<number> {
  try {
    const out = (await deps.draft("judge", { 원글: asked, 후보: texts.map((t, i) => ({ 번호: i, 댓글: t })) }, signal)) as { 판정?: { 번호?: unknown; 답?: unknown; 자연?: unknown; 어미?: unknown }[] } | null;
    const ok = (out?.판정 ?? []).filter((x) => x.답 === true && x.자연 === true && x.어미 === true).map((x) => x.번호).filter((n): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n < texts.length);
    (out?.판정 ?? []).forEach((x) => trace?.push({ kind, stage: "judge", code: `답=${String(x.답)} 자연=${String(x.자연)} 어미=${String(x.어미)}`, text: texts[Number(x.번호)] }));
    if (!out?.판정?.length) { trace?.push({ kind, stage: "judge-error", code: "format" }); return -2; }
    return ok.length ? Math.min(...ok) : -1;
  } catch (e) { trace?.push({ kind, stage: "judge-error", code: (e as Error).name }); return -2; }
}

/** 초안 1건 — 예약 → 호출 → 검사. 정기 글은 최대 3회, 첫 댓글·종합은 2회. 재시도에는 직전에 걸린 낱말을 알려 준다(AI 출력 낱말뿐). 실패는 null(폐기) */
async function makeDraft(deps: AiDeps, kind: AiKind, persona: PersonaId, input: object, texts: string[], budget: Budget, attached: string[] = [], min = 0, ctx?: PostContext): Promise<AiBody | null> {
  const tries = kind === "post" ? 3 : 2;
  let hint: string | undefined;
  for (let attempt = 0; attempt < tries; attempt++) {
    if (budget.calls >= MAX_LLM_CALLS_PER_RUN) return null; // 한 번의 실행당 상한(전역은 forum 풀이 막는다)
    if (!(await deps.reserve())) return null;
    budget.calls += 1;
    try {
      const out = await deps.draft(kind, input, undefined, hint);
      const cands = kind !== "post" && Array.isArray((out as { candidates?: unknown })?.candidates) ? ((out as { candidates: unknown[] }).candidates).slice(0, 3) : null;
      if (cands) { // 새 형식(1인칭 구어체 댓글 후보 3개) — 첫 통과안을 쓰고 실패 사유는 묶어 다음 힌트로 준다
        const hints: string[] = [];
        const passing: AiBody[] = [], weakOnly: AiBody[] = [];
        for (const cand of cands) {
          const rr = checkReply(cand, kind as ReplyKind, persona, texts, attached, ctx?.allow);
          // 물음 없는 글에 자기 % 규칙을 꺼내거나, 글에 있는 종목·분야·기간을 하나도 짚지 않으면 글과 무관한 답
          const off = rr.ok && kind === "first" && ctx ? ((!ctx.asks && /\d\s?(?:%|퍼센트)/.test(rr.body.voice!.text)) || (!ctx.asks && missesContext(rr.body.voice!.text, ctx)) ? "target" : null) : null;
          const weak = rr.ok && kind === "first" ? off ?? (belowOwn(rr.body.voice!.text, min) ? "ratio" : null) ?? replyProblem(rr.body.voice!.text, texts[0], `${texts.join(" ")} ${attached.join(" ")}`) : null;
          if (rr.ok && !weak) {
            if (kind !== "first") return rr.body;
            passing.push(rr.body);
            continue;
          }
          if (rr.ok && weak === "weak") weakOnly.push(rr.body);
          const code = rr.ok ? weak! : rr.code;
          budget.trace?.push({ kind, stage: "rule", code, text: rr.ok ? rr.body.voice!.text : String((cand as { text?: unknown })?.text ?? "") });
          note(budget, kind, code, rr.ok ? undefined : rr.hit);
          hints.push(`${code}|${rr.ok ? "답 1문장 + 되묻는 물음 1문장" : (rr.hit ?? "").slice(0, 20)}`);
        }
        const pool = [...passing, ...weakOnly];
        if (pool.length) { // 첫 댓글은 판정까지 — 탈락하면 한 번 다시 생성, 판정 호출이 실패하면 규칙 통과 후보를 쓴다
          if (!(await deps.reserve())) return passing[0] ?? null; // 판정 전 예산 소진 — 탈락한 것이 아니다
          budget.calls += 1;
          const at = await judgeReplies(deps, ctx ? withAttach(texts[0], ctx) : texts[0], pool.map((b) => b.voice!.text), AbortSignal.timeout(6_000), budget.trace, kind);
          if (at >= 0) return pool[at];
          if (at === -2 && passing[0]) return passing[0]; // 판정 호출 실패일 때만 규칙 통과 후보를 그대로 쓴다(탈락 후보는 쓰지 않는다)
          note(budget, kind, "judge");
          hints.unshift("judge|");
        }
        hint = hints.slice(0, 3).join("\n");
        continue;
      }
      const r = checkAiOutput(out, kind, persona, texts);
      if (r.ok) return r.body;
      note(budget, kind, r.code, r.hit);
      const w = (r.word ?? "").replace(/[^가-힣A-Za-z\s]/g, "").trim();
      hint = w ? w.slice(0, 12) : r.code;
    } catch (e) { note(budget, kind, "error"); budget.trace?.push({ kind, stage: "call-error", code: (e as Error).name }); hint = undefined; /* 파싱·네트워크 실패는 폐기 */ }
  }
  return null;
}
/** 동향 1줄 — 공식 기관 제목 1건 → LLM 요약 → 검사(과거형 사실 1문장·숫자/URL/전망 0·원문 12자 일치 0). 최대 2회, 실패는 null(줄 생략) */
async function makeTrend(deps: AiDeps, pick: TrendPick, budget: Budget) {
  let hint: string | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (budget.calls >= MAX_LLM_CALLS_PER_RUN) return null;
    if (!(await deps.reserve())) return null;
    budget.calls += 1;
    try {
      const out = (await deps.draft("trend", buildTrendInput(TREND_SOURCES[pick.inst].name, pick.item.title), undefined, hint)) as { text?: unknown } | null;
      const r = checkTrendText(out?.text, pick.item.title);
      if (r.ok) return toTrend(r.text, pick);
      note(budget, "trend", r.code);
      hint = r.code; // 내부 고정 코드(overlap·number·tense 등)만 — 재시도 프롬프트에 규칙 안내로 바뀐다
    } catch { note(budget, "trend", "error"); hint = undefined; }
  }
  return null;
}
const withAttach = (body: string, c: PostContext): string => {
  const extra = [c.names.length ? `첨부 종목 ${c.names.join(", ")}` : "", c.sectors.length ? `분야 ${c.sectors.join(", ")}` : ""].filter(Boolean).join(" / ");
  return extra ? `${body}\n[${extra}]` : body;
};
export const sectorsOf = (p: SPost): string[] => (p.attach?.kind === "sector" ? p.attach.buckets.map((b) => b.key) : []);
const aiCommentId = async (pid: string) => `c-${(await sha256Hex(`ai-first|${pid}`)).slice(0, 12)}`;

/** 사람 글의 AI 첫 댓글 1개(없을 때만). 글이 삭제·숨김이면 만들지 않는다 */
export async function runFirstComment(deps: AiDeps, postId: string, budget: Budget = { calls: 0 }): Promise<boolean> {
  const snap = await readSnapshot(deps.st, deps.ns);
  const p = snap.posts.find((x) => x.id === postId);
  if (!p || p.st !== "shown" || p.ai || !p.body || isHidden(snap, p.id, deps.now(), deps.ops)) return false;
  const id = await aiCommentId(p.id);
  if (!budget.dry && snap.comments.some((c) => c.id === id)) return false;
  const kind: TargetKind = p.attach?.kind === "sector" || p.attach?.kind === "holdings" ? p.attach.kind : "none";
  const persona = personaForKind(kind);
  const min = personaMax(snap.posts, persona);
  const ctx = postContext(p.body, p.attach);
  const base = buildFirstInput(p.topic, sectorsOf(p), p.body, kind);
  const input = { ...base, 자료: { ...base.자료, 첨부종목: ctx.names, 첨부분야: ctx.sectors, ...(ctx.period ? { 보유기간: ctx.period } : {}) }, 글의물음: ctx.asks ? "있음" : "없음", ...(min && !timeAxis(p.body) ? { 내최대비중: `${min}%` } : {}), ...axisGuide(p.body) };
  const drafted = await makeDraft(deps, "first", persona, input, [p.body], budget, [...sectorsOf(p), ...ctx.sectors, ...ctx.names], min, ctx);
  // 첫 댓글은 반드시 단다 — 쓸 후보가 없거나 판정에서 모두 탈락하면 코드가 쓴 답
  const ai: AiBody = drafted ?? { p: persona, issue: "", pros: [], cons: [], question: "", voice: { t: "reply", tp: "", mo: 0, text: fallbackReply(p.body, [], p.id, min, ctx, true)! } };
  if (!drafted) budget.trace?.push({ kind: "first", stage: "ok", code: "fallback" });
  // 첨부 종목·분야와 태그가 맞는 오늘 이슈가 있을 때만 출처를 붙인 한 줄을 덧붙인다(캐시만 읽는다)
  const att = p.attach;
  const held = att?.kind === "holdings" ? att.items.map((i) => ({ name: STOCK_META[i.ticker] && !STOCK_META[i.ticker].etf ? displayName(i.ticker, "gaon") : "", sector: STOCK_META[i.ticker]?.sector ?? "", pct: i.pct5 ?? 1 })) : att?.kind === "sector" ? att.buckets.map((b) => ({ name: "", sector: b.key, pct: b.pct5 })) : [];
  const news = held.length ? matchIssue(await loadIssues(deps, budget, false), held) : undefined;
  if (news && ai.voice) ai.voice.text = `${endDot(ai.voice.text)} ${commentLine(news.issue)}`;
  if (budget.dry) { budget.trace?.push({ kind: "first", stage: "ok", code: drafted ? "llm" : "fallback", text: ai.voice?.text }); return true; }
  return mutateSnapshot(deps.st, deps.ns, deps.now(), (s) => {
    const cur = s.posts.find((x) => x.id === postId);
    if (!cur || cur.st !== "shown" || s.comments.some((c) => c.id === id)) return false;
    s.comments.push({ id, pid: postId, h: "ai", ai, at: deps.now(), st: "shown" });
    return true;
  });
}

export const kstDate = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
const ANCHOR = Date.parse("2026-01-01T00:00:00Z");
export function businessDayNo(date: string): number {
  let n = 0;
  for (let t = ANCHOR; t <= Date.parse(`${date}T00:00:00Z`); t += 86_400_000) if (isKrBusinessDay(new Date(t))) n += 1;
  return n;
}

/** 사람 댓글 ≥3인 글의 AI 종합(하루 1회 갱신). 입력 = 공개·검사 통과 본문과 사람 댓글(AI 댓글 제외) */
export async function runSummaries(deps: AiDeps, budget: Budget = { calls: 0 }, deadlineAt?: number): Promise<number> {
  const now = deps.now();
  const today = kstDate(now);
  const snap = await readSnapshot(deps.st, deps.ns);
  let done = 0;
  for (const p of snap.posts) {
    if (done >= 20) break;
    if (deadlineAt && deadlineAt - deps.now() < ATTEMPT_MIN_MS) break; // 60초 함수 시간 보호 — 남은 시간이 적으면 종합은 다음 실행으로
    if (p.st !== "shown" || !p.body || p.ai || isHidden(snap, p.id, now, deps.ops)) continue;
    const humans = snap.comments.filter((c) => c.pid === p.id && c.st === "shown" && c.body && !c.ai && !isHidden(snap, c.id, now, deps.ops)).sort((a, b) => a.at - b.at);
    if (humans.length < SUMMARY_MIN_COMMENTS) continue;
    const cur = snap.summaries[p.id];
    const basis = humans.slice(-20).map((c) => c.id);
    if (cur && kstDate(cur.at) === today) continue; // 하루 1회 — 오늘 이미 만들었으면 건너뛴다(삭제로 비노출된 종합은 cur가 지워져 있어 다음 실행에서 다시 만든다)
    const kind: TargetKind = p.attach?.kind === "sector" || p.attach?.kind === "holdings" ? p.attach.kind : "none";
    const input = buildSummaryInput(p.topic, sectorsOf(p), p.body, humans.map((c) => c.body as string), kind);
    const texts = [p.body, ...humans.map((c) => c.body as string)];
    const ai = await makeDraft(deps, "summary", personaForKind(kind), input, texts, budget, sectorsOf(p));
    if (!ai) continue;
    const ok = await mutateSnapshot(deps.st, deps.ns, deps.now(), (s) => {
      const live = new Set(s.comments.filter((c) => c.pid === p.id && c.st === "shown").map((c) => c.id));
      const post = s.posts.find((x) => x.id === p.id);
      if (!post || post.st !== "shown" || !basis.every((id) => live.has(id))) return false; // 그 사이 삭제된 댓글이 있으면 폐기
      s.summaries[p.id] = { pid: p.id, ai, at: deps.now(), basis };
      return true;
    });
    if (ok) done += 1;
  }
  return done;
}

const ADD_MAX = 12;
const RECENT_TOPICS = 40; // 같은 소식을 다시 쓰지 않는 최근 글 수
const RECENT_TEXTS = 6; // 반복 회피용으로 모델에 넘기는 최근 글 수
export const sigOf = (deps: AiDeps, deadlineAt?: number): AbortSignal | undefined => (deadlineAt ? AbortSignal.timeout(Math.max(2_000, Math.min(20_000, deadlineAt - deps.now() - 3_000))) : undefined); // LLM 호출이 남은 시간을 넘기지 않게
const ATTEMPT_MIN_MS = 15_000; // 남은 시간이 이보다 적으면(60초 함수에서 45초 경과) 새 시도를 하지 않는다
/** 끝 문장부호 보정 */
const endDot = (t: string): string => (/[.?!？…~]$/.test(t.trim()) || !t.trim() ? t.trim() : `${t.trim()}.`);
/** 1인칭 겸양 치환 — '내가'→'제가', '내 포트폴리오·구성·자산·비중'→'제 …' */
export const honorific = (t: string): string => askPhrase(t).replace(/(?<![가-힣])내가(?![가-힣])/g, "제가").replace(/(?<![가-힣])내\s(포트폴리오|구성|자산|비중)/g, "제 $1");
/** 'N이/가 궁금한 게 있어요' → 'N에 대해 궁금한 게 있어요'(대표 지적 말투). '제가·내가 궁금한'은 그대로 — 받침과 조사가 맞을 때만 고친다 */
export const askPhrase = (t: string): string => t.replace(/([가-힣A-Za-z0-9]+?)(이|가)(?=\s궁금한\s?(?:게|것이|점이)\s?있)/g, (m: string, noun: string, josa: string) => {
  if (/^(?:제|내|네|저|누|뭐|누군)$/.test(noun)) return m;
  const c = noun.charCodeAt(noun.length - 1) - 0xac00;
  return c >= 0 && c <= 11171 && (c % 28 !== 0) !== (josa === "이") ? m : `${noun}에 대해`;
});
const issueKey = (ns: Ns, day: string) => `forum:${ns}:issues:v2:${day}`;
/** 오늘의 이슈 — 날짜 키 캐시, 하루 1회 수집(실패도 빈 목록으로 기록해 다시 부르지 않는다). collect=false면 캐시만 읽는다 */
export async function loadIssues(deps: AiDeps, budget: Budget, collect: boolean, force = false): Promise<Issue[]> {
  const day = kstDate(deps.now());
  try {
    const cached = await deps.st.forumGet<Issue[]>(issueKey(deps.ns, day));
    if (cached && !force) return cached;
    const search = deps.search;
    if (!collect || !search || !(await deps.reserve())) return cached ?? [];
    budget.calls += 1;
    const gather = async (prompt: string, tag: string, pick: typeof pickIssues): Promise<Issue[]> => {
      try {
        const found = await search(prompt, AbortSignal.timeout(ISSUE_TIMEOUT_MS));
        const uris = [...new Set(found.chunks.map((c) => c.uri).filter((u): u is string => !!u))].slice(0, ISSUE_LINKS_MAX);
        const articles = deps.article ? await Promise.all(uris.map(deps.article)) : [];
        const list = pick(articles, deps.now(), (why, line) => bump(budget.detail, `${tag}.${why}:${line.slice(0, 90)}`)); // 공개 기사 제목만(사용자 값 0)
        bump(budget.detail, `${tag}.raw:links ${uris.length}/kept ${list.length}`);
        return list;
      } catch (e) { note(budget, tag, "error", e instanceof Error ? e.name : undefined); return []; }
    };
    const macroOk = await deps.reserve(); // 거시 검색은 별도 1회 — 예약이 안 되면 기업 소식만
    if (macroOk) budget.calls += 1;
    const [company, macro] = await Promise.all([gather(issuePrompt(deps.now()), "issue", pickIssues), macroOk ? gather(macroPrompt(deps.now()), "macro", pickMacroIssues) : Promise.resolve([])]);
    const list = [...company, ...macro];
    await deps.st.forumSet(issueKey(deps.ns, day), list, 2 * 86_400);
    return list;
  } catch { return []; }
}
const ISSUE_TIMEOUT_MS = 12_000;
const ISSUE_MIN_MS = 40_000; // 남은 시간이 이보다 적으면 수집하지 않는다(정기 글 우선)
export type FeedCollector = (now: number, dropped: (why: string) => void, stage: AbortSignal) => Promise<Topic[]>;
const feedsKey = (ns: Ns, day: string) => `forum:${ns}:feeds:v1:${day}`;
const FEEDS_MAX = 30;
/** 같은 소식은 앞의 것만 */
const dedupe = (all: Topic[]): Topic[] => all.reduce<Topic[]>((acc, t) => (acc.some((x) => x.fact === t.fact || sameSubject(x.fact, t.fact)) ? acc : [...acc, t]), []);
const named = (t: Topic): Topic => { const kind = companyKind(t.fact) ?? t.kind; return kind ? { ...t, kind } : t; };
/** 오늘과 전날의 제목 캐시 중 발행 48시간 이내 */
const readFeeds = async (deps: AiDeps): Promise<Topic[]> => {
  try {
    const now = deps.now();
    const lists = await Promise.all([now, now - 86_400_000].map((t) => deps.st.forumGet<Topic[]>(feedsKey(deps.ns, kstDate(t)))));
    return dedupe(lists.flatMap((l) => l ?? []).filter((t) => isFresh(t.at, now)));
  } catch { return []; }
};

/** 제목 소스 수집 — 글쓰기와 따로 전체 35초 안에서 모으고 영어 제목은 한 번에 번역해 하루 캐시에 둔다. 글쓰기는 캐시만 읽는다 */
export async function collectFeeds(deps: AiDeps, budget: Budget, until = deps.now() + COLLECT_STAGE_MS): Promise<number> {
  const ms = Math.min(COLLECT_STAGE_MS, until - deps.now());
  if (!deps.feeds || ms <= 0) return 0;
  const stage = AbortSignal.timeout(ms);
  const late = new Promise<never>((_, reject) => stage.addEventListener("abort", () => reject(new Error("stage-timeout")), { once: true }));
  late.catch(() => {});
  const failed = (what: string, e: unknown) => { const why = (e as Error).message.slice(0, 40) || (e as Error).name; bump(budget.detail, `topics.${what}:${why}`); if (deps.ns === "pv") console.log(`[story] 재료 수집 실패 ${what}: ${why}`); };
  let raw: Topic[];
  try { raw = await Promise.race([deps.feeds(deps.now(), (why) => bump(budget.detail, `title.feed:${why}`), AbortSignal.timeout(Math.min(ms, FEED_STAGE_MS))), late]); }
  catch (e) { failed("feeds", e); return 0; }
  // 영어 제목은 한 번에 번역한다(실행당 1회). 실패하면 영어 제목만 빼고 계속
  const en = raw.filter((t) => t.en).slice(0, TRANSLATE_MAX);
  let translated: Topic[] = [];
  if (en.length) try {
    if (budget.calls >= MAX_LLM_CALLS_PER_RUN || !(await deps.reserve())) throw new Error("budget");
    budget.calls += 1;
    const out = await Promise.race([deps.draft("translate", { 제목: en.map((t, i) => ({ 번호: i, 제목: t.fact })) }, AbortSignal.timeout(ISSUE_TIMEOUT_MS)), late]);
    translated = applyTranslation(en, out, (why) => bump(budget.detail, `translate.${why}`));
    bump(budget.detail, `translate.sent ${en.length}/kept ${translated.length}`);
  } catch (e) { failed("translate", e); }
  const fresh = [...raw.filter((t) => !t.en), ...translated].map(named);
  bump(budget.detail, `feeds.kept ${fresh.length}`);
  if (fresh.length) try { await deps.st.forumSet(feedsKey(deps.ns, kstDate(deps.now())), dedupe([...fresh, ...(await readFeeds(deps))]).slice(0, FEEDS_MAX), 2 * 86_400); } catch (e) { failed("feeds-cache", e); }
  return fresh.length;
}

/** 작성 단계의 재료 — 수집 단계가 둔 제목 캐시를 앞에 두고 나머지(공식 거시·검색)를 잇는다 */
export async function loadTopics(deps: AiDeps, budget: Budget, collect: boolean, force = false): Promise<Topic[]> {
  const base = await loadSearched(deps, budget, collect, force);
  const feeds = await readFeeds(deps);
  bump(budget.detail, `topics.feeds-cached ${feeds.length}`); // 수집 단계가 둔 제목 수(QA 확인용)
  // 동향 줄로 나가는 모든 제목에서 매수·매도·세금 말을 뺀다
  return dedupe([...feeds, ...base]).filter((t) => { const bad = wordReject(t.fact); if (bad) bump(budget.detail, `title.merged:${bad}`); return !bad; });
}

/** 오늘의 재료 — 날짜 키 캐시. 실패가 섞인 수집(partial)은 30분 뒤 다시 모은다. collect=false면 캐시만 */
const topicsKey = (ns: Ns, day: string) => `forum:${ns}:topics:v4:${day}`;
interface TopicCache { at: number; partial: boolean; list: Topic[] }
async function loadSearched(deps: AiDeps, budget: Budget, collect: boolean, force: boolean): Promise<Topic[]> {
  const day = kstDate(deps.now());
  try {
    const cached = await deps.st.forumGet<TopicCache>(topicsKey(deps.ns, day));
    const fresh = !!cached && !force && (!cached.partial || deps.now() - cached.at < PARTIAL_RETRY_MS);
    if (cached && (fresh || !collect)) return cached.list;
    if (!collect) return [];
    let partial = false;
    const failed = (what: string, why: string) => { partial = true; bump(budget.detail, `topics.${what}:${why}`); if (deps.ns === "pv") console.log(`[story] 재료 수집 실패 ${what}: ${why}`); };
    const search = async (what: string, prompt: string): Promise<Topic[]> => {
      if (!deps.search || !(await deps.reserve())) { failed(what, deps.search ? "budget" : "no-search"); return []; }
      budget.calls += 1;
      const found = await deps.search(prompt, AbortSignal.timeout(ISSUE_TIMEOUT_MS));
      const uris = [...new Set(found.chunks.map((c) => c.uri).filter((u): u is string => !!u))].slice(0, ISSUE_LINKS_MAX);
      const list = pickInterest(deps.article ? await Promise.all(uris.map(deps.article)) : [], deps.now(), (why, line) => { bump(budget.detail, `interest.${why}:${line.slice(0, 90)}`); if (why !== "fetch" && why !== "source") bump(budget.detail, `title.interest:${why}`); });
      bump(budget.detail, `${what}.links ${found.chunks.length}/kept ${list.length}`); // 수집 단계별 건수(QA 확인용)
      if (!list.length) failed(what, `links ${uris.length}/kept 0`);
      return list;
    };
    const fed = async (): Promise<Topic[]> => {
      const pick = await deps.trend?.(deps.now());
      const t = pick ? await makeTrend(deps, pick, budget) : null;
      return t ? [{ fact: t.text, src: t.src, date: t.date, region: "global", group: "news", kind: "시장", ...(pick?.item.url ? { url: pick.item.url } : {}) }] : [];
    };
    // 4xx는 다시 불러도 같은 결과라 partial로 두지 않는다(하루 캐시)
    // 재료 단계 전체 12초 — 넘긴 수집은 버린다
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("stage-timeout")), STAGE_TIMEOUT_MS); });
    late.catch(() => {});
    const safe = async (what: string, run: () => Promise<Topic[]>): Promise<Topic[]> => {
      try { return await Promise.race([run(), late]); } catch (e) {
        const why = (e as Error).message.slice(0, 40) || (e as Error).name, before = partial;
        failed(what, why);
        if (/http-4\d\d/.test(why)) partial = before;
        return [];
      }
    };
    // 60초 함수 안에서 글 쓸 시간이 남도록 수집은 모두 나란히. 제목은 그대로 쓴다(요약 단계 0)
    const [holding, interest, fedList, issueList, ...official] = await Promise.all([
      safe("holding", () => search("holding", holdingPrompt(deps.now()))),
      safe("interest", () => search("interest", interestPrompt(deps.now()))),
      safe("fed", fed),
      safe("issues", async () => issueTopics(await loadIssues(deps, budget, true, force), (why) => bump(budget.detail, `title.issue:${why}`))),
      ...(deps.sources ?? []).map((src, i) => safe(`source${i}`, () => src(deps.now()))),
    ]);
    clearTimeout(timer);
    // 같은 소식은 하나만
    const officials = official.flat();
    // 검색 경로는 원문 링크·날짜가 있는 것만(동향 줄에서 확인할 수 있어야 한다)
    const linked = [...holding, ...interest, ...issueList].filter((t) => { const ok = !!t.url && !!t.date; if (!ok) bump(budget.detail, "title.search:no-link"); return ok; });
    const list = dedupe([...fedList, ...officials, ...linked].map(named));
    bump(budget.detail, `topics.stage:holding ${holding.length}/interest ${interest.length}/issues ${issueList.length}/official ${fedList.length + officials.length}/kept ${list.length}/company ${list.filter(isCompany).length}`);
    await deps.st.forumSet(topicsKey(deps.ns, day), { at: deps.now(), partial, list } satisfies TopicCache, 2 * 86_400);
    return list;
  } catch { return []; }
}

/** pv 확인용 — 오늘 재료 캐시를 지워 새로 모으게 한다 */
export async function clearMaterial(st: AiDeps["st"], ns: Ns, now: number): Promise<void> {
  await Promise.all([topicsKey(ns, kstDate(now)), issueKey(ns, kstDate(now))].map((k) => st.forumDel(k)));
}

const WRITE_TRIES = 3;
/** 정기 글 1번 시도 — 작성 1회(후보 3개) → 코드의 안전·사실 검사 → 판정 1회. 통과 글만 게시(고정 대체 글 0), 판정 호출이 실패해도 게시하지 않는다. why는 탈락 코드, stop은 시간·예산이 없음 */
async function writePost(deps: AiDeps, input: WriterInput, ctx: WriteContext, budget: Budget, deadlineAt: number, hint?: string): Promise<{ post: Written | null; why: string[]; stop?: boolean }> {
  const why: string[] = [];
  const no = (stop?: boolean) => ({ post: null, why, ...(stop ? { stop } : {}) });
  if (deadlineAt - deps.now() < ATTEMPT_MIN_MS || budget.calls >= MAX_LLM_CALLS_PER_RUN || !(await deps.reserve())) return no(true);
  budget.calls += 1;
  try {
    const out = (await deps.draft("voice", input, sigOf(deps, deadlineAt), hint)) as { candidates?: unknown[] } | null;
    const passed: Written[] = [];
    for (const cand of (out?.candidates ?? []).slice(0, 3)) {
      const r = checkPost(cand, ctx);
      if (r.ok) { passed.push({ text: honorific(r.value.text), question: honorific(r.value.question) }); continue; }
      why.push(r.code);
      note(budget, "voice", r.code, r.hit);
      budget.trace?.push({ kind: "voice", stage: "rule", code: r.code, text: String((cand as { text?: unknown })?.text ?? "") });
    }
    if (!passed.length) return no();
    if (budget.calls >= MAX_LLM_CALLS_PER_RUN || !(await deps.reserve())) return no(true);
    budget.calls += 1;
    const ask: PostJudgeInput = { 보유: input.보유배경.map((h) => `${h.이름} ${h.비중}`), 소식: ctx.topic ? [ctx.topic.fact] : [], 최근글: ctx.recent, 후보: passed.map((p, i) => ({ 번호: i, 글: p.text, 물음: p.question })) };
    const verdict = (await deps.draft("postjudge", ask, sigOf(deps, deadlineAt))) as { 판정?: Record<string, unknown>[] } | null;
    const ok = (verdict?.판정 ?? []).find((v) => POST_JUDGE_KEYS.every((k) => v[k] === true) && passed[Number(v.번호)]);
    if (ok) return { post: passed[Number(ok.번호)], why };
    const bad = POST_JUDGE_KEYS.filter((k) => (verdict?.판정 ?? []).some((v) => v[k] !== true));
    why.push(...bad);
    note(budget, "voice", "judge", bad.join(","));
  } catch (e) { note(budget, "voice", "error", (e as Error).name); }
  return no();
}

/** 오후 회차 뒤에도 오늘(KST) 정기 글이 최소 목표보다 적은 영업일이면 오늘 글 수, 아니면 null */
export function dayShortfall(posts: SPost[], now: number): number | null {
  const today = kstDate(now);
  if (new Date(now + 9 * 3600_000).getUTCHours() < 16 || !isKrBusinessDay(new Date(`${today}T00:00:00Z`))) return null;
  const n = posts.filter((p) => p.ai?.voice && kstDate(p.at) === today).length;
  return n < MIN_POSTS_PER_DAY ? n : null;
}

export async function runInvestorPosts(deps: AiDeps, deadlineAt: number, budget: Budget = { calls: 0 }, opts: { ignoreBusinessDay?: boolean; /** 이번 회차의 모자란 글만 채운다(운영 읽기 틱) */ fillOnly?: boolean; /** preview(pv) 전용 — 기존 글을 두고 N건 더(하루·회차 제한 없음). 다른 이름공간에서는 무시 */ add?: number } = {}): Promise<number> {
  const now = deps.now();
  const today = kstDate(now);
  const add = deps.ns === "pv" ? Math.min(ADD_MAX, Math.max(0, Math.floor(opts.add ?? 0) || 0)) : 0;
  if (!opts.ignoreBusinessDay && !isKrBusinessDay(new Date(`${today}T00:00:00Z`))) return 0; // preview 수동 실행만 영업일을 무시한다
  const slot = new Date(now + 9 * 3600_000).getUTCHours() < 16 ? "am" : "pm"; // 하루 2회(09:00·16:00 KST cron)
  const snap = await readSnapshot(deps.st, deps.ns);
  // 같은 회차: 정기 글이 목표(2)보다 적으면 1회만 더 실행해 채운다. 기록이 없는 이전 실행분은 채우지 않는다(구간 없음 = 오전)
  const fill = snap.aiDay === today && (snap.aiSlot ?? "am") === slot;
  if (!add && fill && ((snap.aiN ?? MAX_POSTS_PER_RUN) >= MAX_POSTS_PER_RUN || (snap.aiTry ?? 1) >= 2)) return 0;
  if (!add && opts.fillOnly && !fill) return 0;
  const who = snap.aiDay === today ? (snap.aiWho ?? []) : [];
  const rand = deps.rand ?? Math.random;
  const hist = historyOf(snap.posts);
  const todays = hist.filter((h) => kstDate(h.at) === today);
  const made: SPost[] = [];
  const aiPosts = [...snap.posts].filter((p) => p.ai?.voice).sort((x, y) => y.at - x.at);
  const pastKeys = aiPosts.slice(0, RECENT_TOPICS).map((p) => p.ai?.trend?.k ?? "").filter(Boolean);
  let prevTopic: Topic | undefined;
  const runFacts: string[] = []; // 이번 회차에 글이 된(또는 두 번 탈락한) 소식
  const fails = new Map<string, number>();
  const plainBy = new Set<PersonaId>(aiPosts.filter((p) => !p.ai?.trend && kstDate(p.at) === today).map((p) => p.ai!.p)); // 오늘 보유만 쓴 글
  const tops = new Set<string>(todays.map((h) => h.top)); // 오늘 글들의 최대 비중 종목(서로 달라야 한다)
  const kinds = new Set<string>(todays.map((h) => h.topic));
  const rest = restingPersona(new Date(`${today}T00:00:00Z`).getUTCDay()); // 요일별 1명은 맨 뒤 순서(오후 실행 몫)
  const topics = await loadTopics(deps, budget, deadlineAt - deps.now() >= ISSUE_MIN_MS);
  let voiced = fill && !add ? (snap.aiN ?? 0) : 0;
  const before = voiced;
  const limit = add || MAX_POSTS_PER_RUN;
  const tried = new Set<PersonaId>();
  const blocked = new Set<PersonaId>(); // 줄 재료가 없는 투자자
  // 통과 글만 게시 — 실행당 1~2건(하루 2~4건), 하루에 같은 투자자는 1글. 글이 적은 투자자부터, 쉬는 투자자는 맨 뒤
  const count = (p: PersonaId) => [...snap.posts, ...made].filter((x) => x.ai?.voice && x.ai.p === p).length;
  for (let n = 0; voiced < limit && n < limit + 4; n++) {
    if (deadlineAt - deps.now() < MIN_TIME_BUDGET_MS) break;
    const open = PERSONA_ORDER.filter((p) => !blocked.has(p) && (add || (!who.includes(p) && !tried.has(p))));
    const persona = [...open].sort((a, b) => (add ? 0 : Number(a === rest) - Number(b === rest)) || count(a) - count(b))[0];
    if (!persona) break;
    tried.add(persona);
    const past = [...made, ...snap.posts];
    const comp = drawComposition(persona, historyOf(past), tops, rand, kinds);
    const recent = [...made].reverse().concat(aiPosts).slice(0, RECENT_TEXTS).map((p) => p.ai!.voice!.text);
    const usedTax = [...made, ...aiPosts].slice(0, RECENT_TEXTS).flatMap((p) => p.ai?.voice?.tax ?? []);
    const holdings = comp.weights.map((w) => ({ key: w.key, name: displayName(w.key, persona), pct: w.pct5 }));
    const own = aiPosts.filter((p) => p.ai?.p === persona).map((p) => p.ai?.trend?.k ?? "").filter(Boolean);
    const topic = pickTopic(topics, { run: runFacts, past: pastKeys, own, holds: holdings.map((h) => h.name), recent, prev: prevTopic, rand });
    // 보유만 쓴 글은 하루 1건. 재료가 2건 미만인 날은 투자자마다 1건(하루 2~4건을 채운다)
    if (!topic && (topics.length < 2 ? plainBy.has(persona) : plainBy.size > 0)) { blocked.add(persona); continue; }
    if (topic) prevTopic = topic;
    // 절세 메모는 다섯 글에 두 번(코드가 '확인' 등급 원문 1건을 붙인다)
    const memo = [0, 2].includes((aiPosts.length + made.length) % 5) ? pickTaxFacts(usedTax, rand, holdings)[0]?.id : undefined;
    const { input, ctx } = buildWriterInput({
      persona, months: comp.months, monthsText: monthsLabel(comp.months), loss: VIRTUAL_PORTFOLIOS[persona].status === "loss",
      holdings, topic, memo, recent,
    });
    // 투자자마다 최대 3번 — 탈락 사유를 다음 시도에 알려 준다
    const why = new Set<string>();
    let got: Written | null = null;
    for (let t = 0; t < WRITE_TRIES && !got; t++) {
      const r = await writePost(deps, input, ctx, budget, deadlineAt, [...why].join(",") || undefined);
      if (r.stop) break;
      got = r.post;
      r.why.forEach((c) => why.add(c));
    }
    if (!got) { // 못 쓴 소식은 다른 투자자에게 다시 줄 수 있다(두 번 탈락하면 이번 회차에서 뺀다)
      if (topic) { fails.set(topic.fact, (fails.get(topic.fact) ?? 0) + 1); if (fails.get(topic.fact)! >= 2) runFacts.push(topic.fact); }
      continue;
    }
    if (topic) runFacts.push(topic.fact); else plainBy.add(persona);
    // 동향 줄 = 배정한 소식 제목(출처 표기)
    const ai: AiBody = { p: persona, issue: "", pros: [], cons: [], question: got.question, ...(topic ? { trend: { text: topic.fact, src: topic.en ? `원문: 영어 · ${topic.src}` : topic.src, date: topic.date, k: topicKey(topic), ...(topic.url ? { url: topic.url } : {}) } } : {}), voice: { t: topic ? "news" : "talk", tp: comp.topic, mo: comp.months, text: got.text, ...(memo ? { tax: [memo] } : {}) } };
    tops.add(comp.top); kinds.add(comp.topic);
    const id = (await sha256Hex(add ? `ai-add|${now}|${made.length}|${persona}` : `ai-post|${today}|${persona}`)).slice(0, 32);
    const sector = persona === "doam" ? comp.top : STOCK_META[comp.top]?.sector;
    const post: SPost = { id, h: "ai", topic: TOPIC_OF[comp.topic] ?? "sector", ai, ...(sector ? { sector } : {}), attach: toAttach(comp), at: now + made.length, st: "shown" };
    made.push(post); voiced += 1;
    // 글마다 즉시 저장 — 뒤 글에서 시간이 끊겨도 앞 글은 남는다. 추가분(add)은 오늘 회차 기록을 건드리지 않는다
    await mutateSnapshot(deps.st, deps.ns, deps.now(), (s: StorySnapshot) => {
      if (!s.posts.some((x) => x.id === post.id)) s.posts.push(post);
      if (add) return;
      if (s.aiDay !== today) s.aiWho = [];
      if (s.aiDay !== today || s.aiSlot !== slot) s.aiN = 0;
      s.aiDay = today; s.aiSlot = slot; s.aiTry = fill ? 2 : 1;
      s.aiWho = [...(s.aiWho ?? []), persona]; s.aiN = (s.aiN ?? 0) + 1;
    });
  }
  if (!add && fill && voiced === before) await mutateSnapshot(deps.st, deps.ns, deps.now(), (s: StorySnapshot) => { s.aiTry = 2; });
  return made.length;
}

/** 첫 댓글이 빠진 최근 사람 글을 보충(가장 오래된 순 ≤5) — 쓰기 직후 after()가 실패했을 때의 재시도 */
export async function runBackfill(deps: AiDeps, budget: Budget = { calls: 0 }, deadlineAt?: number): Promise<number> {
  const now = deps.now();
  const snap = await readSnapshot(deps.st, deps.ns);
  const ids = new Set(snap.comments.filter((c) => c.ai).map((c) => c.pid));
  const todo = snap.posts.filter((p) => p.st === "shown" && !p.ai && p.body && !ids.has(p.id) && now - p.at < 2 * 86_400_000 && now - p.at > 3 * 60_000).slice(0, 5);
  let n = 0;
  for (const p of todo) { if (deadlineAt && deadlineAt - deps.now() < ATTEMPT_MIN_MS) break; if (await runFirstComment(deps, p.id, budget)) n += 1; }
  return n;
}
export type { SComment };
