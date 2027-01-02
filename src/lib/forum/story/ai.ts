// AI 참여(5.280 spec 4절) — 가상 투자자 글·첫 댓글·종합의 출력 검사와 실행. 모든 실행은 호출 쪽 try/catch로 격리한다(푸시·쓰기 응답에 영향 0).
// 출력 검사 = 1-a ①~⑪(validateDraft) + 종목명 0 + 조정 동사 0 + 집계 0 + 작성자 지칭 0 + 입력과 12자 이상 연속 일치 0 + validateHumanText.
import { predictHit, predictMatch } from "./predict-rules";
export { predictHit, predictMatch, PREDICT_RULES } from "./predict-rules";
import { sha256Hex } from "@/lib/cloud-sync/crypto";
import { isKrBusinessDay } from "@/lib/finance/kr-holidays";
import { MAX_LLM_CALLS_PER_DAY, MIN_TIME_BUDGET_MS, PERSONA_ORDER, PERSONA_SECTORS, PERSONA_TOPICS, ANGLES, pickIndexes, restingPersona } from "../constants";
import type { PersonaId } from "../types";
import { stripText } from "../text-guard";
import { normalizeText, stockNameHit, validateDraft, validateHumanText } from "../validate";
import { splitSentences } from "./text";
import { missesContext, postContext, type PostContext } from "./post-context";
import { AI_OVERLAP_CHARS, MAX_POSTS_PER_RUN, SUMMARY_MIN_COMMENTS, type Ns, type Topic } from "./constants";
import { ISSUE_FALLBACK, ISSUE_INTRO, ISSUE_LINKS_MAX, MACRO_INTRO, checkReaction, commentLine, issuePrompt, macroPrompt, matchIssue, pickIssues, pickMacroIssues, type ArticleReader, type Issue, type Searcher } from "./issues";
import { buildFirstInput, buildPostInput, buildSummaryInput, buildTrendInput, buildVoiceInput, personaForKind, VOICE_TYPE_RULE, type AiKind, type ReplyKind, type TargetKind } from "./ai-prompt";
import { SECTOR_KEYS } from "./attach";
import { purposeKindOf, shortenRepeats, PURPOSE_RULE, type ReasonKind } from "./voice-rules";
import { factSentence, josaEunNeun, josaEulReul } from "./compose-ai";
import { ACCOUNT_TOKENS, ACCOUNTS, ACCOUNT_ELIGIBLE, MENTOR_TOKENS, STRATEGY_TOKENS, allowedTokens, contentLines, reasonTokens, targetTypeOf, taxLineFor, whyFor } from "./content-pack";
import { STOCK_META, TOPIC_HINT, TOPIC_OF, displayName, drawComposition, historyOf, topicFits, isLopsided, pointsOf, newsLink, type Fact, purposeOf, toAttach, trendNoun, type Composition, type VoiceType } from "./compose-ai";
import { checkVoice, type VoiceCtx } from "./voice-check";
import { axisGuide, belowOwn, fallbackReply, personaMax, replyProblem, selfRulePcts, timeAxis } from "./reply-shape";
import { VIRTUAL_PORTFOLIOS } from "./portfolio";
import { mentionsTrend, newsFamily, newsMention, newsText, newsTopic } from "./compose-ai";
import { composeForAxis, nextAxis, nextType, shapeVoice, type AxisId } from "./axes";
import { TREND_AVOID_DOAM, TREND_SOURCES, trendKey, checkTrendText, toTrend, type TrendPick } from "./trend";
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
/** 검토자 집계(본문 0) — called 호출, picked 고른 번호가 유효, adopted 수정안 채택, rejected 수정안 거절(재검증 실패), failed 호출·응답 실패(원안 사용) */
export interface ReviewStats { called: number; picked: number; adopted: number; rejected: number; failed: number }
/** 구제 집계(본문 0) — called 3회 모두 하드에 걸려 수정 요청, adopted 하드 전부 통과해 채택, failed 거절·실패 */
export interface RescueStats { called: number; adopted: number; failed: number }
/** preview 수동 실행 진단 — 후보별 결과(AI 출력과 코드뿐). stage: rule 규칙 폐기 · judge 판정 탈락 · judge-error 판정 호출·형식 오류 · call-error 초안 호출 오류 */
export interface Trace { kind: string; stage: "rule" | "judge" | "judge-error" | "call-error" | "ok" | "giveup"; code?: string; text?: string }
export interface Budget { trace?: Trace[]; force?: boolean; /** preview 진단 — 저장하지 않고 첫 댓글 후보만 만든다 */ dry?: boolean; calls: number; reasons?: Record<string, number>; detail?: Record<string, number>; review?: ReviewStats; rescue?: RescueStats }
const bump = (m: Record<string, number> | undefined, k: string) => { if (m) m[k] = (m[k] ?? 0) + 1; };
export const note = (b: Budget, kind: string, code: string, hit?: string) => { bump(b.reasons, `${kind}.${code}`); if (hit) bump(b.detail, `${kind}.${code}:${hit}`); };

export interface AiDeps {
  st: StoryStorage;
  ns: Ns;
  draft: Drafter;
  reserve: () => Promise<boolean>;
  ops: OpsSets;
  now: () => number;
  /** 가상 투자자 정기 글의 동향 원재료 수집기(공식 기관 RSS) — 없거나 실패하면 동향 줄만 생략 */
  trend?: (persona: PersonaId, now: number, exclude?: ReadonlySet<string>) => Promise<TrendPick | null>;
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
    if (budget.calls >= MAX_LLM_CALLS_PER_DAY * 10) return null; // 한 번의 실행당 상한(전역은 forum 풀이 막는다)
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
async function makeTrend(deps: AiDeps, pick: TrendPick, budget: Budget, persona: PersonaId) {
  let hint: string | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (budget.calls >= MAX_LLM_CALLS_PER_DAY * 10) return null;
    if (!(await deps.reserve())) return null;
    budget.calls += 1;
    try {
      const out = (await deps.draft("trend", buildTrendInput(TREND_SOURCES[pick.inst].name, pick.item.title), undefined, hint)) as { text?: unknown } | null;
      const r = checkTrendText(out?.text, pick.item.title, persona === "doam" ? TREND_AVOID_DOAM : undefined);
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

/** 가상 투자자 글 — 영업일 1회, 하루 ≤3글. 입력은 {페르소나·주제·관심 분야 1개·날짜·각도}뿐(사용자 데이터 0) */
/** 새 정기 글 본문 1건 — 최대 3회, 재시도에는 직전에 걸린 낱말만 알려 준다. 실패는 null(그 투자자의 오늘 글 없음) */
/** 정기 글 시도 횟수 — 5회. 일 호출 최악 3글×5 + 동향 3×2 + 첫 댓글·종합 ≤12 ≈ 33회로 운영 u gemini 300·실행당 상한(MAX_LLM_CALLS_PER_DAY×10=60) 안 */
const ADD_MAX = 12;
const RECENT_NEWS = 40; // 같은 소식을 다시 쓰지 않는 최근 글 수
const VOICE_TRIES = 3; // 검토자(고르기+최소 수정)와 소프트 규칙 덕에 통과 후보가 늘어 5→3(시간 예산: 푸시와 60초 공유)
const REVIEW_MIN_MS = 10_000; // 남은 시간이 이보다 적으면 검토 없이 원안
export const sigOf = (deps: AiDeps, deadlineAt?: number): AbortSignal | undefined => (deadlineAt ? AbortSignal.timeout(Math.max(2_000, Math.min(20_000, deadlineAt - deps.now() - 3_000))) : undefined); // LLM 호출이 남은 시간을 넘기지 않게
const ATTEMPT_MIN_MS = 15_000; // 남은 시간이 이보다 적으면(60초 함수에서 45초 경과) 새 시도를 하지 않는다
const MIN_BODY = 3; // 정기 글 가운데 문장 최소 수(여는 말·끝 물음 제외)
/** 구성·논리와 어긋나는 말 — 단점을 담은 이유로, 없는 국내 배당, 분야 카드의 '이 상품', 작은 비중의 쏠림, 정리하겠다는 말 */
export function bannedFor(comp: Composition, persona: PersonaId): RegExp[] {
  const krDiv = comp.weights.some((w) => STOCK_META[w.key]?.region === "kr" && ["divgrowth", "highdiv"].includes(STOCK_META[w.key]?.kind ?? ""));
  return [
    /(?:덜\s?따라|원금에서|지루|겹치는\s?(?:게|것|점)|불편|마음에\s?걸)[^.?!]*(?:담았|골랐|넣었|골라|담게|넣게)/,
    /정리할\s?필요/,
    /끼워\s?맞|억지로\s?(?:잇|연결|끼)|지시(?:대로|문|에\s?따)|작성\s?(?:지시|규칙)|프롬프트|조언대로/, // 작성 지시가 새어 나온 말·대가가 조언한 것처럼 읽히는 말
    ...(krDiv ? [] : [/국내\s?(?:고)?배당/]),
    ...(persona === "doam" ? [/이\s?(?:상품|종목|ETF|회사)/] : []),
    ...(Math.max(...comp.weights.map((w) => w.pct5)) <= 20 ? [/(?:몰려|쏠려|치우쳐)\s?있/] : []),
  ];
}
const CONCRETE_ITEMS = ["분야", "국내", "해외", "지수", "개별", "처음", "이유", "비중"]; // 점검·기록 글이 직접 말해야 하는 항목 말
async function makeVoice(deps: AiDeps, comp: Composition, type: VoiceType, trend: AiTrend | undefined, budget: Budget, recent: string[], deadlineAt?: number, todayFirsts: string[] = [], axis?: AxisId, noPct = false): Promise<{ text: string; question: string } | null> {
  const persona = comp.persona;
  const items = comp.weights.map((w) => ({ key: w.key, name: displayName(w.key, persona), pct: w.pct5 }));
  const pt = pointsOf(comp);
  const link = trend ? newsLink(comp, newsText(trend)) : null; // 소식은 news 축에서만 넘어온다 — 말투와 무관
  const family = trend ? newsFamily(newsText(trend), comp.weights, persona) : null;
  if (link) { pt.points = [`소식과 연결된 항목: ${link.label} — ${link.pct}%`, ...pt.points].slice(0, 5); pt.nums = [...new Set([...pt.nums, String(link.pct)])]; }
  const pk0 = purposeKindOf(type, () => (comp.top.length % 2 ? 0.2 : 0.8)); // 고민/질문은 구성에서 정해 같은 구성이면 같은 목적
  const pk = pk0 === "concern" && !pt.points.some((x) => /\d%/.test(x)) ? "ask" : pk0; // 고민 글은 카드 %를 말해야 하는데 짚을지점에 %가 없으면(동률 구성) 질문 글로
  const names = items.map((i) => i.name).sort((x, y) => x.localeCompare(y, "ko")); // 순서로 크기가 새지 않게 가나다순
  // 계좌 이유는 그 계좌에 넣은 대상 문장({계좌})이 있을 때만 — 넣을 대상이 없는 계좌 소재는 뺀다
  const wantAcct = comp.content?.account;
  if (wantAcct && wantAcct !== "dca" && (persona === "doam" || !items.some((i) => ACCOUNT_ELIGIBLE[wantAcct](i.key, !!STOCK_META[i.key]?.etf)))) comp = { ...comp, content: { ...comp.content, account: undefined } };
  const acctId = comp.content?.account;
  const elig = (i: { key: string }): boolean => !!acctId && persona !== "doam" && ACCOUNT_ELIGIBLE[acctId](i.key, !!STOCK_META[i.key]?.etf);
  const acctNames = acctId ? items.filter(elig).map((i) => i.name) : [];
  const eligEtf = items.filter(elig).map((i) => !!STOCK_META[i.key]?.etf);
  const directKind = acctId === "direct" && eligEtf.length ? (eligEtf.every(Boolean) ? "etf" : eligEtf.some(Boolean) ? "both" : "stock") as "etf" | "both" | "stock" : undefined;
  // 사실 문장은 코드가 만든다(대표 지시 직접형) — 모델은 {사실1}·{사실2}·{계좌} 자리표시만 쓰고 숫자·%는 쓰지 않는다
  const rnd = deps.rand ?? Math.random;
  const facts = [...(link ? [{ subj: link.subj, pct: link.pct, single: false }] : []), ...pt.facts];
  // 사실 문장의 대상을 글의 주제·계좌에 맞춘다(환율 주제 → 해외 쪽, 계좌 글 → 그 계좌에 넣은 대상) — 첫 문장·사실·물음이 처음부터 한 대상이 되게
  const acctItem = acctId && acctId !== "dca" && persona !== "doam" && acctNames.length ? (() => { const fit = items.filter((i) => elig(i) && topicFits(comp.topic, i.key)).map((i) => i.name); const pool = fit.length ? fit : acctNames; const nm = pool[Math.floor(rnd() * pool.length)]; return items.find((i) => i.name === nm)!; })() : undefined;
  const wanted = acctItem ? null : reasonKindOf(comp);
  // 세금 축은 세금 문장이 붙는 대상을 첫 사실로 — 세금 문장은 세금 축 글에만
  const taxLead = axis === "tax" && persona !== "doam" ? items.find((i) => taxLineFor("none", targetTypeOf(i.key, STOCK_META[i.key]), recent)) : undefined;
  const lead = link ? undefined : taxLead ? { subj: taxLead.name, pct: taxLead.pct, single: true } : acctItem ? { subj: acctItem.name, pct: acctItem.pct, single: true } : leadFact(comp, pt.all, items);
  if (lead) facts.splice(0, facts.length, lead, ...facts.filter((f) => f.subj !== lead.subj));
  // 직전 글이 비중(%)을 말했으면 이번에는 모델 입력에서부터 숫자를 뺀다(문장을 사후에 바꾸지 않는다)
  if (noPct) { facts.length = 0; pt.points = pt.points.map((x) => x.replace(/\s*[—:(,]?\s*\d+\s?%\)?/g, "")); pt.nums = []; }
  const f1 = facts[0], f2 = facts.find((f, i) => i > 0 && f1 && f.pct !== f1.pct && f.subj !== f1.subj && (!wanted || fitsReason(wanted, f, items)));
  const slots: Slot[] = [
    ...(f1 ? [{ tag: "{사실1}", subj: f1.subj, sentence: factSentence(f1, rnd), desc: `${f1.subj} 비중을 말하는 한 문장` }] : []),
    ...(f2 ? [{ tag: "{사실2}", subj: f2.subj, sentence: factSentence(f2, rnd), desc: `${f2.subj} 비중을 말하는 한 문장` }] : []),
    ...(acctItem && acctId ? [{ tag: "{계좌}", subj: acctItem.name, token: ACCOUNTS[acctId].token, sentence: `${acctItem.name}${josaEunNeun(acctItem.name)} ${ACCOUNTS[acctId].token}에 넣었어요`, desc: `${ACCOUNTS[acctId].label}에 넣은 대상을 말하는 한 문장` }] : []),
  ];
  // 세금 이유 문장(코드 고정 문구) — 계좌·대상 유형에 맞는 것만. 계좌 글은 그 계좌 대상, 아니면 첫 사실의 개별 종목
  const taxItem = persona === "doam" || (axis && axis !== "tax") ? undefined : taxLead ?? acctItem ?? (acctId ? undefined : items.find((i) => i.name === f1?.subj));
  const tax = taxItem ? taxLineFor(acctItem && acctId ? acctId : "none", targetTypeOf(taxItem.key, STOCK_META[taxItem.key]), recent) : undefined;
  if (tax) slots.push({ tag: "{세금}", sentence: tax, desc: "세금까지 따져 본 것을 말하는 한 문장" });
  // 종목·분야를 고른 이유 — 대상 유형에 맞는 소재 하나(참고한 사람·전략·계좌 글은 각자 이유가 있다)
  const whyKey = persona === "doam" ? undefined : items.find((i) => i.name === (f1?.subj ?? lead?.subj))?.key;
  const whyType = persona === "doam" ? "sector" : whyKey ? targetTypeOf(whyKey, STOCK_META[whyKey]) : undefined;
  const why = whyType && !acctItem && !comp.content?.account && !comp.content?.mentor && !comp.content?.strategy ? whyFor(whyType, recent.length + (f1?.pct ?? 0) / 5, recent) : undefined;
  const lines = [...contentLines(comp.content, persona, acctNames, directKind, acctItem && STOCK_META[acctItem.key]?.etf ? "etf" : "stock", comp.weights.map((w) => w.key)), ...(why ? [`고른 이유(${f1?.subj ?? "구성"}): ${why}`] : [])];
  // 축 글은 머리말·끝 물음을 코드가 쓰므로 목적 문형(첫 문장 표지·마무리 물음) 대신 평서문 분량만 요청한다
  const aim = `${VOICE_TYPE_RULE[type]} 이 글의 목적 — ${axis ? `${{ worry: "고민", opinion: "공유", check: "점검" }[type as "worry"] ?? "공유"}. 여는 말과 끝 물음은 따로 붙어요. 머리말(소개·공유·궁금하다)과 물음 없이 내 얘기 평서문만 3문장 이상 4문장 이하로 쓰세요(문장 수 규칙보다 이 지시가 먼저).${noPct ? " 비중 숫자는 말하지 말고 `대상` 이름을 한 문장에 한 번 말하세요." : ""}` : PURPOSE_RULE[pk]}`;
  const base = buildVoiceInput(persona, `${aim}${trend ? ` 글감은 \`동향\` 소식입니다. 그 문장은 화면에 따로 보이니 그대로 옮기지 마세요. ${family && link ? `소식을 보고 든 생각을 '${family.word}'라는 말이 든 % 없는 한 문장으로 꼭 말하세요` : `소식을 본 뒤 분산이나 비중을 점검하는 관점의 의견을 쓰세요. 소식 속 말(${newsMention(comp, trend).source.split("|").slice(0, 3).join(", ")}) 하나가 든 % 없는 한 문장을 꼭 넣으세요`}(영향·전망 금지). 내 보유나 분산에 대한 구체적인 생각도 % 없는 문장으로 하나 이상 쓰세요.` : ""}`, TOPIC_HINT[comp.topic], names, f1 ? [f1, ...(f2 ? [f2] : [])].map((f) => f.subj) : pt.points, purposeOf(comp.topic, type), trend ? (trendNoun(trend.text) ?? trend.text) : undefined, lines, Object.fromEntries(slots.map((x) => [x.tag, x.desc ?? ""])));
  const must = acctItem ? [] : reasonTokens(comp.content).slice(0, 1); // 참고한 사람·전략 이름은 처음부터 쓰게 알려 준다(계좌 이름은 {계좌} 문장이 담당)
  const input = { ...base, ...(f1 ?? lead ? { 대상: (f1 ?? lead)!.subj } : {}), ...(must.length ? { 필수단어: must } : {}), ...(todayFirsts.length ? { 오늘첫문장: todayFirsts } : {}) };
  const heldTokens: string[] = [];
  for (const w of comp.weights) { const k = STOCK_META[w.key]?.kind; if (k === "covered") heldTokens.push("커버드콜"); else if (k === "divgrowth") heldTokens.push("배당성장"); else if (k === "highdiv") heldTokens.push("고배당"); }
  const ctx = { target: true, taxLines: tax ? [tax] : [], lopsided: persona !== "doam" && isLopsided(comp.weights), todayFirsts, allow: allowedTokens(comp.content, heldTokens), reason: { tokens: reasonTokens(comp.content) }, ...(acctId && acctId !== "dca" && persona !== "doam" ? { acct: { token: ACCOUNTS[acctId].token, okNames: acctNames, badNames: items.filter((i) => !elig(i)).map((i) => i.name), ...(acctId === "isa" ? { taxOk: !!acctItem && !!STOCK_META[acctItem.key]?.etf } : {}) } } : {}), material: contentLines(comp.content, persona).map((l) => l.slice(l.indexOf(" — ") >= 0 ? l.indexOf(" — ") + 3 : l.indexOf(": ") + 2)), persona, names: items.map((i) => i.name), nums: pt.nums, periods: [], ratio: [], qKeys: pt.qKeys, topOk: pt.topOk, maxPct: Math.max(...items.map((i) => i.pct)), entities: pt.entities, recent, ...(axis ? {} : { purposeKind: pk, needPct: pt.points.some((x) => /\d%/.test(x)) }), ...(link ? { mustPct: link.pct } : {}), ...(trend ? { newsRe: newsMention(comp, trend), noCopy: trend.text, thought: [...items.map((i) => i.name), "미국", "해외", "국내", "지수", "분산", "비중", "달러"] } : {}), banned: [...bannedFor(comp, persona), ...(link ? [/거리가\s?(?:있|멀|먼)/] : [])], ...(axis ? { minBody: MIN_BODY, targets: [...items.map((i) => i.name), ...facts.map((f) => f.subj), "분야", "지수", "국내", "해외", "배당", "커버드콜"] } : {}), ...(type === "check" || comp.topic === "aged" ? { concrete: CONCRETE_ITEMS } : {}) };
  let hint: string | undefined;
  let rescue: { text: string; code: string; hit?: string; ctx: typeof ctx } | undefined; // 3회 모두 하드에 걸릴 때 구제할 후보(구제 가능 코드 중 첫 후보)
  for (let attempt = 0; attempt < VOICE_TRIES; attempt++) {
    if (budget.calls >= MAX_LLM_CALLS_PER_DAY * 10) return null;
    if (deadlineAt && attempt > 0 && deadlineAt - deps.now() < ATTEMPT_MIN_MS) return null;
    if (!(await deps.reserve())) return null;
    budget.calls += 1;
    try {
      const out = await deps.draft("voice", input, sigOf(deps, deadlineAt), hint);
      // 후보 3개(배열) — 단일 객체도 받는다(구 형식·테스트). 하드 규칙을 통과한 후보를 모아(소프트 규칙은 폐기하지 않고 검토자 힌트로) 검토자 1회에 넘긴다
      const cands = Array.isArray((out as { candidates?: unknown })?.candidates) ? ((out as { candidates: unknown[] }).candidates).slice(0, 3) : [out];
      const hints: string[] = [];
      const passed: Passed[] = [];
      for (const cand0 of cands) {
        const fl = fillSlots(cand0, slots, ctx.names);
        if (!fl.ok) { note(budget, "voice", fl.code, fl.hit); if (!hints.some((h) => h.startsWith(`${fl.code}|`))) hints.push(`${fl.code}|${slots.map((x) => x.tag).join(" ")}`); continue; }
        const cand = fl.cand;
        const cctx: typeof ctx = fl.noAcct ? { ...ctx, acct: undefined, reason: { tokens: [] }, allow: { ...ctx.allow, account: [] } } : ctx; // 계좌 문장을 뺀 글은 계좌 소재 없는 글로 검사
        const softOut: string[] = [];
        const r = checkVoice(cand, { ...cctx, softOut });
        if (r.ok) { passed.push({ text: r.text, question: r.question, soft: [...new Set(softOut)], ctx: cctx }); for (const c of new Set(softOut)) bump(budget.detail, `soft.${c}`); continue; }
        note(budget, "voice", r.code, r.hit);
        const raw = (cand as { text?: unknown })?.text;
        if (!rescue && RESCUABLE[r.code] && typeof raw === "string") rescue = { text: raw, code: r.code, hit: r.hit, ctx: cctx };
        const w = r.word ?? r.hit ?? "";
        const sen0 = typeof raw === "string" ? raw.split(/(?<=[.!?])\s*/).find((x) => w && x.includes(w)) ?? "" : "";
        const sen = r.code === "acct" && acctNames[0] && ctx.acct ? `${acctNames[0]}은 ${ctx.acct.token}에 넣었어요` : sen0; // 계좌 폐기는 넣은 대상 이름이 든 문장 틀로 안내
        if (!hints.some((h) => h.startsWith(`${r.code}|`))) hints.push(`${r.code}|${sen}`);
      }
      if (passed.length) {
        const rv = await reviewPick(deps, passed, items.map((i) => `${i.name} ${i.pct}%`), aim, budget, deadlineAt, slots.map((x) => x.sentence).filter((x) => passed.every((c) => c.text.includes(x))));
        if (rv) { // 최종 본문(검토 뒤)을 하드 규칙(대상 일치 포함)으로 다시 검사
          const fin = { text: endDot(mergeAccountFact(placeTax(shortenRepeats(tidy(honorific(rv.text), rv.ctx.names), rv.ctx.names), slots), slots)), question: honorific(rv.question) };
          const tmp: string[] = [];
          const r2 = checkVoice({ text: fin.text }, { ...rv.ctx, softOut: tmp });
          if (r2.ok && !tmp.includes("meta")) return fin;
          bump(budget.detail, `finalrej.${r2.ok ? "meta" : r2.code}`);
          const tmp2: string[] = [];
          if (checkVoice({ text: rv.text }, { ...rv.ctx, softOut: tmp2 }).ok && !tmp2.includes("meta")) return { text: rv.text, question: rv.question };
        }
        hints.push("why0|내 이유 한 문장(~하려고/~해서)을 넣기");
      }
      hint = hints.length ? hints.join("\n") : undefined;
    } catch { note(budget, "voice", "error"); hint = undefined; }
  }
  if (!rescue || (deadlineAt && deadlineAt - deps.now() < REVIEW_MIN_MS)) return null;
  // 구제 1회: 3회 모두 하드에 걸린 글 — 구제 가능한 후보 1개와 위반 사유를 검토자에게 넘겨 수정 요청, checkVoice 하드 전부 통과 시만 채택(아니면 그 글 생략)
  const st = (budget.rescue ??= { called: 0, adopted: 0, failed: 0 });
  try {
    if (!(await deps.reserve())) return null;
    budget.calls += 1; st.called += 1;
    const need = `${RESCUABLE[rescue.code]}${rescue.code === "target" && f1 ? ` (대상: ${f1.subj})` : ""}${rescue.code === "acct" && acctNames[0] && ctx.acct ? ` (예: ${acctNames[0]}은 ${ctx.acct.token}에 넣었어요)` : ""}${rescue.code === "why0" && ctx.reason?.tokens[0] ? ` (필요한 이름: ${ctx.reason.tokens[0]})` : ""}`;
    const out = (await deps.draft("review", { 목적: aim, 구성: items.map((i) => `${i.name} ${i.pct}%`), 후보: [{ 번호: 0, 본문: rescue.text, 문체참고: [] }], 수정요청: need, ...(slots.length ? { 고정문장: slots.map((x) => x.sentence).filter((x) => rescue!.text.includes(x)) } : {}) }, sigOf(deps, deadlineAt))) as { fixed?: unknown } | null;
    const fixed = typeof out?.fixed === "string" ? out.fixed.trim() : "";
    const softOut: string[] = [];
    const r = fixed ? checkVoice({ text: honorific(fixed) }, { ...rescue.ctx, softOut }) : null;
    if (r && r.ok && !softOut.includes("why0m") && !softOut.includes("meta") && slots.every((x) => !rescue!.text.includes(x.sentence) || fixed.includes(x.sentence))) { st.adopted += 1; return { text: honorific(r.text), question: honorific(r.question) }; }
    st.failed += 1; bump(budget.detail, `rescuerej.${r ? (r.ok ? "why0m" : r.code) : "empty"}`);
  } catch { st.failed += 1; }
  return null;
}

/** 계좌 이야기를 하는 글인지(이유 문장 등) */
const ACCT_RELATED = /계좌|ISA|IRP|연금|직투|해외\s?주식|세금|노후|환전/;
/** 같은 말을 하는 이웃 문장은 하나로 — 둘 다 비중 느낌이거나 글자 쌍이 절반 넘게 겹치면 뒤 문장을 뺀다(사실·계좌·물음·이유 문장은 그대로) */
export function dedupeNeighbors(text: string): string {
  const parts = text.match(/[^.?!]+[.?!]*\s*/g);
  if (!parts) return text;
  const plain = (x: string) => !/\d+\s?%|[?？]|넣었|려고|싶어서|라서|세금|과세|양도세|소득세/.test(x);
  const grams = (x: string) => { const t = x.replace(/[\s.,!]/g, ""); return Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2)); };
  for (let i = parts.length - 1; i > 0; i--) {
    const x = parts[i - 1], y = parts[i];
    if (!plain(x) || !plain(y)) continue;
    const gx = new Set(grams(x)), gy = grams(y);
    if ((/비중/.test(x) && /비중/.test(y)) || (gy.length && gy.filter((g) => gx.has(g)).length / gy.length >= 0.5)) parts.splice(i, 1);
  }
  return parts.join("").trim();
}
/** 겹말('걱정돼서 고민')을 줄이고, 이름보다 먼저 나온 '이 기업·이 종목·이 ETF'는 이름으로 바꾼다(조사는 뒤에서 바로잡는다) */
export function tidy(text: string, names: string[], subj?: string): string {
  let out = text.replace(/(?:걱정|고민)(?:이\s)?(?:돼서|되어서|이라서|이어서|스러워서)\s?(?=고민|걱정)/g, "");
  const ref = out.match(/이 (?:기업|회사|종목|ETF)(?!들|마다|끼리)/);
  if (ref) {
    const etf = ref[0] === "이 ETF";
    const fits = (n: string) => !!n && (etf ? /ETF$/.test(n) : !/ETF|및/.test(n)); // 분야 이름은 기업·종목이 아니다
    const seen = names.filter((n) => fits(n) && out.includes(n)).sort((x, y) => out.indexOf(x) - out.indexOf(y))[0];
    const name = seen ?? (subj && names.includes(subj) && fits(subj) ? subj : undefined);
    const at = ref.index as number;
    if (name && (!seen || at < out.indexOf(seen))) out = out.slice(0, at) + name + out.slice(at + ref[0].length);
  }
  return out;
}
/** 계좌 이야기가 두 번이면 하나로 — 첫 계좌 문장(코드 문장이 있으면 그것)만 계좌를 말하고, 나머지 이유 문장에서는 계좌 말을 뺀다.
 *  코드 문장과 이유 문장이 함께 있으면 코드 문장을 남긴다(대상이 정확함) */
export function oneAccount(text: string, token: string, code: string): string {
  const parts = text.match(/[^.?!]+[.?!]*\s*/g);
  if (!parts) return text;
  const has = parts.map((x, i) => (x.includes(token) ? i : -1)).filter((i) => i >= 0);
  if (has.length < 2) return text;
  const coded = has.find((i) => parts[i].includes(code));
  const keep = coded ?? has[0];
  // eslint-disable-next-line security/detect-non-literal-regexp -- 코드 상수 계좌 이름을 이스케이프해 만든 식(사용자 입력 0)
  const drop = new RegExp(`${esc(token)}(?: 계좌)?(?:에는|에서|에|으로|로) `, "g");
  for (const i of has) if (i !== keep) parts[i] = parts[i].replace(drop, "");
  return parts.join("").trim();
}
export interface Slot { tag: string; sentence: string; desc?: string; /** 말하는 대상 */ subj?: string; /** 계좌 이름 */ token?: string }
const esc = (x: string): string => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** 모델이 사실 대상의 %를 직접 쓴 순수 사실 문장은 자리표시로 바꾼다(숫자는 코드 값) — 자리표시가 이미 있으면 지운다. 다른 말이 섞인 문장은 그대로 두어 num으로 폐기 */
function ownFacts(text: string, slots: Slot[]): string {
  let out = text;
  for (const s of slots) {
    if (!s.subj || s.token) continue;
    // eslint-disable-next-line security/detect-non-literal-regexp -- 코드 상수 이름을 이스케이프해 만든 식(사용자 입력 0)
    const pure = new RegExp(`^${esc(s.subj)}(?:은|는|을|를| 비중은)?\\s?\\d{1,3}\\s?%(?:예요|이에요| 담고 있어요)[.]?$`);
    const parts = out.match(/[^.?!]+[.?!]*\s*/g) ?? [out];
    const i = parts.findIndex((x) => pure.test(x.trim()));
    if (i < 0) continue;
    parts.splice(i, 1, ...(out.includes(s.tag) ? [] : [`${s.tag}. `]));
    out = parts.join("").trim();
  }
  return out;
}
/** 계좌 문장을 직접 썼지만 코드 문장과 같은 대상·계좌를 말하는 긍정문인지 */
const ownAccount = (text: string, s: Slot): boolean => !!s.subj && !!s.token && text.split(/(?<=[.!?])\s*/).some((x) => x.includes(s.subj!) && x.includes(s.token!) && /(?:넣었|담았|담고|모았|모으|뒀|두고)/.test(x) && !/않|(?<![가-힣])(?:안|못)\s|[?？]/.test(x));
/** 자리표시({사실1}·{사실2}·{계좌}) 치환 — 입력의 자리표시를 모두 정확히 한 번씩, 한 문장으로만 쓰고 숫자는 쓰지 않아야 한다(어기면 하드 폐기: num·slot). 치환 결과는 일반 검사(checkVoice)를 다시 거친다 */
/** 같은 대상을 계좌 문장과 비중 문장으로 두 번 말하면 한 문장으로 — 'S는 30% 비중으로 ISA에 넣었어요' */
export function mergeAccountFact(text: string, slots: Slot[]): string {
  const acct = slots.find((x) => x.tag === "{계좌}");
  if (!acct?.subj || !acct.token) return text;
  const parts = (text.match(/[^.?!]+[.?!]*\s*/g) ?? [text]).map((x) => x.trim()).filter(Boolean);
  const subj = esc(acct.subj);
  // eslint-disable-next-line security/detect-non-literal-regexp -- 코드 상수 이름을 이스케이프해 만든 식(사용자 입력 0)
  const fact = new RegExp(`^${subj}(?:(?:은|는|을|를)| 비중은)\\s?(\\d{1,3})%(?:예요| 담고 있어요)[.]?$`);
  const a = parts.findIndex((x) => x.replace(/[.]$/, "") === acct.sentence);
  const b = parts.findIndex((x) => fact.test(x));
  if (a < 0 || b < 0) return text;
  const merged = `${acct.subj}${josaEunNeun(acct.subj)} ${fact.exec(parts[b])![1]}% 비중으로 ${acct.token}에 넣었어요.`;
  parts[Math.min(a, b)] = merged;
  parts.splice(Math.max(a, b), 1);
  return parts.join(" ");
}
/** 끝 문장부호 보정 */
export const endDot = (t: string): string => (/[.?!？…~]$/.test(t.trim()) || !t.trim() ? t.trim() : `${t.trim()}.`);
/** 세금 문장은 그 대상의 사실(%·계좌) 문장 바로 뒤에만 — 사실 문장이 없으면 뺀다 */
export function placeTax(text: string, slots: Slot[]): string {
  const tax = slots.find((x) => x.tag === "{세금}")?.sentence;
  if (!tax || !text.includes(tax)) return text;
  const parts = (text.match(/[^.?!]+[.?!]*\s*/g) ?? [text]).map((x) => x.trim()).filter(Boolean);
  const rest = parts.filter((x) => !x.includes(tax));
  const facts = slots.filter((x) => x.tag === "{사실1}" || x.tag === "{계좌}").map((x) => x.sentence);
  const at = rest.reduce((last, x, i) => (facts.some((f) => x.includes(f)) ? i : last), -1);
  if (at >= 0) rest.splice(at + 1, 0, `${tax}.`);
  return rest.join(" ");
}
export function fillSlots(cand: unknown, slots: Slot[], names: string[]): { ok: true; cand: unknown; noAcct?: boolean } | { ok: false; code: string; hit?: string } {
  const t0 = (cand as { text?: unknown } | null)?.text;
  if (typeof t0 !== "string") return { ok: true, cand }; // 형식 오류는 checkVoice가 schema로 센다
  // 자리표시 대신 설명 문구를 그대로 쓰면 그 자리표시로 되돌린다(문장은 어차피 코드가 만든다)
  const t1 = slots.reduce((acc, x) => (x.desc && !acc.includes(x.tag) ? acc.split(`{${x.desc}}`).join(x.tag).split(x.desc).join(x.tag) : acc), t0);
  const t = ownFacts(t1, slots);
  const noTags = t.replace(/\{(?:사실[12]|계좌|세금)\}/g, "");
  const noNames = [...names].sort((a, b) => b.length - a.length).reduce((acc, nm) => (nm ? acc.split(nm).join("") : acc), noTags).replace(/(?:S&P|나스닥|코스피)\s?\d{2,3}/g, "");
  if (/[0-9]/.test(noNames) || /[{}]/.test(noNames)) return { ok: false, code: "num", hit: `slot${noNames.match(/\d+\s?[%년개월주배]?/)?.[0] ?? "{}"}` }; // 모델은 숫자·%를 쓰지 않는다
  if (/비중을 말하는 한 문장|한 문장/.test(t)) return { ok: false, code: "slot", hit: "설명복사" }; // 자리표시 설명을 그대로 베낀 글
  let out = t, noAcct = false;
  for (const s of slots) {
    const cnt = t.split(s.tag).length - 1;
    if (cnt === 0 && s.tag === "{사실2}") continue; // 두 번째 사실은 선택(0~1회)
    if (cnt === 0 && s.tag === "{계좌}" && !ACCT_RELATED.test(t)) { noAcct = true; continue; } // 글이 계좌 이야기를 하지 않으면 계좌 문장을 끼워 넣지 않는다
    if (cnt === 0 && s.tag === "{계좌}" && ownAccount(t, s)) continue; // 모델이 쓴 계좌 문장이 코드 문장과 같은 사실이면 그대로 둔다(acct 검사는 그대로)
    if (cnt === 0 && !(s.tag === "{계좌}" && /(?:계좌|ISA|IRP|연금저축|직투|해외 주식)[^.?!]*(?:넣|담|모)/.test(t))) { // 자리표시를 빠뜨리면 코드가 문장 뒤(사실1은 첫 문장 뒤, 계좌는 사실1 뒤)에 직접 넣는다
      const parts = out.match(/[^.?!]+[.?!]?\s*/g) ?? [out];
      const prev = s.tag === "{세금}" ? slots.find((x) => x.tag === "{계좌}" && out.includes(x.sentence)) ?? slots[0] : slots[0];
      const at = s.tag === "{계좌}" || s.tag === "{세금}" ? Math.max(0, parts.findIndex((x) => x.includes(prev?.sentence ?? "\u0000"))) : 0;
      parts.splice(at + 1, 0, `${s.sentence}. `);
      out = parts.join("").trim();
      continue;
    }
    if (cnt !== 1) return { ok: false, code: "slot", hit: s.tag + String(cnt) };
    const sen = t.split(/(?<=[.!?])\s*/).find((x) => x.includes(s.tag)) ?? "";
    if (sen.replace(/[.!?\s]+$/, "") !== s.tag) return { ok: false, code: "slot", hit: `${s.tag}문장` }; // 자리표시는 한 문장으로만
    out = out.replace(s.tag, s.sentence);
  }
  if (/[{}]/.test(out)) return { ok: false, code: "slot", hit: "미지정" }; // 입력에 없는 자리표시
  for (const s of slots) if (s.token) out = oneAccount(out, s.token, s.sentence);
  // 사실 문장 2개 연속(목록형) 방지 — {사실2}가 {사실1} 바로 앞뒤에 붙으면 뺀다
  const s1 = slots.find((x) => x.tag === "{사실1}")?.sentence, s2 = slots.find((x) => x.tag === "{사실2}")?.sentence;
  if (s1 && s2) {
    const parts = out.match(/[^.?!]+[.?!]*\s*/g) ?? [out];
    const i1 = parts.findIndex((x) => x.includes(s1)), i2 = parts.findIndex((x) => x.includes(s2));
    if (i1 >= 0 && i2 >= 0 && Math.abs(i1 - i2) === 1) { parts.splice(i2, 1); out = parts.join("").trim(); }
  }
  out = tidy(dedupeNeighbors(out), names, slots.find((x) => x.tag === "{사실1}")?.subj);
  // 세금 문장이 더해져 5문장을 넘으면 모델이 덧붙인 가운데 문장을 덜어낸다(첫·끝·코드 문장 유지)
  if (slots.some((x) => x.tag === "{세금}")) {
    const parts = out.match(/[^.?!]+[.?!]*\s*/g) ?? [out];
    for (let i = parts.length - 2; i > 0 && parts.length > 5; i--) if (!slots.some((x) => parts[i].includes(x.sentence))) parts.splice(i, 1);
    out = parts.join("").trim();
  }
  // 모델이 쓴 이름 뒤 조사 오류('엔비디아을')는 코드가 바로잡는다
  for (const nm of names) {
    if (!nm) continue;
    // eslint-disable-next-line security/detect-non-literal-regexp -- 코드 상수 이름을 이스케이프해 만든 식(사용자 입력 0)
    out = out.replace(new RegExp(`${esc(nm)}(은|는|을|를|이|가)(?![가-힣])`, "g"), (_m, j: string) => nm + (j === "은" || j === "는" ? josaEunNeun(nm) : j === "을" || j === "를" ? josaEulReul(nm) : josaEunNeun(nm) === "은" ? "이" : "가"));
  }
  out = out.replace(/([.?!])(?=[가-힣A-Za-z])/g, "$1 "); // 코드가 끼운 문장 뒤 띄어쓰기
  out = shortenRepeats(out, [...names, ...slots.flatMap((x) => (x.subj && / 쪽$/.test(x.subj) ? [x.subj] : []))]);
  out = endDot(mergeAccountFact(placeTax(out, slots), slots));
  return { ok: true, cand: { ...(cand as object), text: out }, ...(noAcct ? { noAcct } : {}) };
}
/** 1인칭 겸양 결정적 치환(검토 뒤 최종 본문) — '내가'→'제가', '내 포트폴리오·구성·자산·비중'→'제 …' */
/** 'N이/가 궁금한 게 있어요' → 'N에 대해 궁금한 게 있어요'(대표 지적 말투). '제가·내가 궁금한'은 그대로 — 받침과 조사가 맞을 때만 고친다 */
export const askPhrase = (t: string): string => t.replace(/([가-힣A-Za-z0-9]+?)(이|가)(?=\s궁금한\s?(?:게|것이|점이)\s?있)/g, (m: string, noun: string, josa: string) => {
  if (/^(?:제|내|네|저|누|뭐|누군)$/.test(noun)) return m;
  const c = noun.charCodeAt(noun.length - 1) - 0xac00;
  return c >= 0 && c <= 11171 && (c % 28 !== 0) !== (josa === "이") ? m : `${noun}에 대해`;
});
export const honorific = (t: string): string => askPhrase(t).replace(/(?<![가-힣])내가(?![가-힣])/g, "제가").replace(/(?<![가-힣])내\s(포트폴리오|구성|자산|비중)/g, "제 $1");
/** 구제 대상 하드 코드(대표 지시·표현 계열) — 안전·사실 규칙(predict·eval·act·num·name·spell·absent·ratio·top·link 등)은 구제하지 않는다 */
const RESCUABLE: Record<string, string> = {
  speech: "대표 반려 말투('눈에 밟혀요'·'차분히 훑어'·'마음이 묶이')를 쉬운 말로",
  dangle: "'~는데요.'로 끝내지 말고 할 말을 마저 하기",
  dup: "같은 %는 글 전체에서 한 번만 말하기",
  nofeel: "점검 글은 사실 문장 뒤에 점검 결과 한 줄(숫자 없이)로 끝내기",
  same0: "첫 문장을 오늘 다른 글과 다른 방식으로 시작하기",
  whyfact: "이유를 사실 문장의 대상에 맞게 고치기(개별 종목이면 '시장 전체·여러 나라' 이유를 쓰지 않기)",
  target: "마지막 물음·고민의 대상을 비중(%)을 말한 대상과 같게 하거나 대상 이름 없는 물음으로",
  acct: "계좌 문장에 넣은 대상 이름과 계좌를 같이 말하기(예: '<대상>은 <계좌>에 넣었어요'), 자격 없는 보유 이름은 빼기",
  why0: "내 이유 한 문장(~하려고/~해서/~싶어서)을 넣고 필요한 소재 이름(계좌·전략·참고한 사람)을 본문에 쓰기",
  obs: "사실 문장 끝을 '~예요/~이에요/~담고 있어요/~넣었어요'로(~네요·~나타났어요·~들어 있어요 금지)",
  pend: "목적에 맞는 마무리(고민·질문 글은 물음이나 마음 표현, 점검 글은 %가 든 결과)와 물음 대상이 첫 문장 대상과 같게",
  purpose0: "첫 문장에서 글의 목적(고민이에요/공유해요/점검해 봤어요/궁금해요)을 바로 말하기",
  nopct: "카드 %를 본문에 한 번 말하기",
  qvague: "마지막 물음이 카드의 종목·분야·비중을 가리키게",
};
type Passed = { text: string; question: string; soft: string[]; ctx: VoiceCtx };
/** 이 글의 이유 소재가 말하는 대상 종류(voice-rules의 reasonMismatch와 같은 분류) */
export function reasonKindOf(comp: Composition): ReasonKind | null {
  const c = comp.content;
  if (!c || comp.persona === "doam") return null;
  if (c.mentor) return c.mentor === "bogle" ? "index" : c.mentor === "norway" || c.mentor === "nps" || c.mentor === "dalio" ? "broad" : "single"; // lynch·buffett = 아는 회사
  if (c.strategy) return c.strategy === "indexdca" ? "index" : c.strategy === "concentrated" ? "single" : null;
  if (c.reason) return c.rk !== "cond" ? (comp.persona === "gaon" || comp.persona === "haram" ? "single" : null) : comp.persona === "daon" ? "index" : comp.persona === "gaon" ? "broad" : "single";
  return null;
}
const fitsReason = (kind: ReasonKind, f: Fact, items: { key: string; name: string }[]): boolean => {
  const m = STOCK_META[items.find((i) => i.name === f.subj)?.key ?? ""];
  if (kind === "single") return !!m && !m.etf;
  return m ? !!m.index : f.subj === "지수 상품 쪽" || (kind === "broad" && /^(?:해외|국내|ETF 합계) 쪽$/.test(f.subj));
};
/** 주제에 맞는 첫 사실 대상 — 없으면 기본 순서(가장 큰 비중) */
export function leadFact(comp: Composition, facts: Fact[], items: { key: string; name: string; pct: number }[]): Fact | undefined {
  const by = (subj: string) => facts.find((f) => f.subj === subj);
  const item = (ok: (i: { key: string; pct: number }) => boolean): Fact | undefined => { const i = [...items].filter(ok).sort((a, b) => b.pct - a.pct)[0]; return i ? { subj: i.name, pct: i.pct, single: comp.persona !== "doam" } : undefined; };
  const st = comp.content?.strategy;
  const kind = reasonKindOf(comp);
  if (kind === "index" || kind === "broad") { // 시장 전체·분산 이유는 그에 맞는 지점으로
    const order = kind === "index" ? ["지수 상품 쪽"] : ["지수 상품 쪽", "해외 쪽", "국내 쪽", "ETF 합계 쪽"];
    return order.map(by).find(Boolean) ?? item((i) => !!STOCK_META[i.key]?.index);
  }
  if (kind === "single") return item((i) => !!STOCK_META[i.key] && !STOCK_META[i.key].etf);
  if (comp.topic === "fx") return by("해외 쪽");
  if (comp.topic === "index") return by("지수 상품 쪽");
  if (comp.topic === "concentration") return facts.find((f) => / 쪽$/.test(f.subj) && !/^(?:국내|해외|지수 상품|ETF 합계) 쪽$/.test(f.subj) && f.pct >= 40);
  if (comp.topic === "single") return item((i) => !STOCK_META[i.key]?.etf && !!STOCK_META[i.key]);
  if (st === "covered" || st === "divgrowth" || st === "highdiv" || st === "semi") return item((i) => STOCK_META[i.key]?.kind === st);
  return undefined;
}
/** 검토자 1회: 통과 후보 중 하나를 고르고(폐기 권한 0) 최소 수정안은 코드 검증기를 다시 통과할 때만 쓴다. 호출·응답 실패는 원안(소프트 걸림이 가장 적은 후보) */
async function reviewPick(deps: AiDeps, passed: Passed[], card: string[], purpose: string, budget: Budget, deadlineAt?: number, fixedSentences: string[] = []): Promise<{ text: string; question: string; ctx: VoiceCtx } | null> {
  const base = [...passed].sort((a, b) => a.soft.length - b.soft.length)[0]; // 원안: 소프트 걸림이 가장 적은 후보
  const badFinal = (c: { soft: string[] }): boolean => c.soft.includes("why0m") || c.soft.includes("meta"); // 최종 본문 하드 게이트: 이유 문장 없음·글 쓰는 행위 소개(meta)는 내보내지 않는다
  const keep = (c: Passed): { text: string; question: string; ctx: VoiceCtx } | null => { const ok = badFinal(c) ? [...passed].filter((x) => !badFinal(x)).sort((a, b) => a.soft.length - b.soft.length)[0] : c; return ok ? { text: ok.text, question: ok.question, ctx: ok.ctx } : null; }; // 이유 문장이 없는 채로는 쓰지 않는다(대표 지시)
  const st = (budget.review ??= { called: 0, picked: 0, adopted: 0, rejected: 0, failed: 0 });
  if (budget.calls >= MAX_LLM_CALLS_PER_DAY * 10 || (deadlineAt && deadlineAt - deps.now() < REVIEW_MIN_MS)) return keep(base);
  try {
    if (!(await deps.reserve())) return keep(base);
    budget.calls += 1; st.called += 1;
    const out = await deps.draft("review", { 목적: purpose, 구성: card, 후보: passed.map((c, i) => ({ 번호: i, 본문: c.text, 문체참고: c.soft })), ...(fixedSentences.length ? { 고정문장: fixedSentences } : {}) }, sigOf(deps, deadlineAt));
    const o = out as { pick?: unknown; fixed?: unknown } | null;
    const idx = typeof o?.pick === "number" && Number.isInteger(o.pick) && o.pick >= 0 && o.pick < passed.length ? o.pick : -1;
    if (idx < 0) { st.failed += 1; return keep(base); }
    st.picked += 1;
    const chosen = passed[idx];
    const fixed = typeof o?.fixed === "string" ? o.fixed.trim() : "";
    if (!fixed || fixed === chosen.text) return keep(chosen);
    const softOut: string[] = [];
    const r = checkVoice({ text: fixed }, { ...chosen.ctx, softOut });
    if (r.ok && new Set(softOut).size <= chosen.soft.length && !softOut.includes("meta") && !softOut.includes("why0m") && fixedSentences.every((fs) => fixed.includes(fs))) { st.adopted += 1; return { text: r.text, question: r.question, ctx: chosen.ctx }; } // 하드 통과 + 소프트 걸림이 늘지 않을 때만
    st.rejected += 1;
    bump(budget.detail, `fixrej.${r.ok ? "soft+" : r.code}`); // 수정안 거절 사유(본문 0)
    return keep(chosen);
  } catch { st.failed += 1; return keep(base); }
}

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
/** 이슈 이야기 1글 — 소식 요약은 카드 위 '참고한 소식' 줄, 도입·비중 문장은 코드, 느낌 한 문장만 모델. 2회 안에 통과 못 하면 고정 문구 */
async function makeIssueText(deps: AiDeps, hit: IssueHit, budget: Budget, rand: () => number, deadlineAt: number): Promise<string> {
  const fact = factSentence({ subj: hit.subj, pct: hit.pct, single: hit.single }, rand);
  const intro = hit.issue.macro ? MACRO_INTRO[hit.issue.macro] : ISSUE_INTRO[Math.floor(rand() * ISSUE_INTRO.length)];
  const say = (feel: string) => `${intro} ${fact}. ${feel}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (deadlineAt - deps.now() < ATTEMPT_MIN_MS || !(await deps.reserve())) break;
    budget.calls += 1;
    try {
      const out = (await deps.draft("issue", { 소식: hit.issue.text, 대상: hit.subj }, sigOf(deps, deadlineAt))) as { candidates?: { text?: unknown }[] } | null;
      for (const c of out?.candidates ?? []) {
        const t = typeof c.text === "string" ? honorific(c.text.trim()) : "";
        if (checkReaction(t, hit.issue.text)) return say(endDot(t));
        note(budget, "issue", "reaction", t.slice(0, 24));
      }
    } catch { note(budget, "issue", "error"); }
  }
  return say(ISSUE_FALLBACK[Math.floor(rand() * ISSUE_FALLBACK.length)]); // 통과 문장이 없으면 고정 문구(글 수 유지)
}

type IssueHit = NonNullable<ReturnType<typeof matchIssue>>;
type IssueKind = "co" | "mac";
/** 거시 소식과 구성 연결 — 환율은 해외 비중(없으면 건너뜀), 금리·경기는 가장 큰 비중 */
function macroHit(issue: Issue, comp: Composition): IssueHit | undefined {
  const facts = pointsOf(comp).facts;
  const f = issue.macro === "fx" ? facts.find((x) => x.subj === "해외 쪽") : [...facts].sort((a, b) => b.pct - a.pct)[0];
  return f ? { issue, subj: f.subj, pct: f.pct, single: f.single } : undefined;
}
/** 이슈 글 1개 — 오전 실행은 거시, 오후는 기업 소식을 먼저 고르고 없으면 다른 쪽. 종류별 하루 1글 */
async function postIssue(deps: AiDeps, issues: Issue[], done: IssueKind[], first: IssueKind, hist: ReturnType<typeof historyOf>, budget: Budget, deadlineAt: number, save: (post: SPost, kind: IssueKind) => Promise<void>): Promise<SPost | undefined> {
  const rand = deps.rand ?? Math.random;
  for (const kind of first === "mac" ? (["mac", "co"] as const) : (["co", "mac"] as const)) {
    if (done.includes(kind) || deadlineAt - deps.now() < ATTEMPT_MIN_MS) continue;
    const list = issues.filter((i) => !!i.macro === (kind === "mac"));
    if (!list.length) continue;
    // 거시는 금리·환율·경기를 다루는 투자자(관심 주제 일치), 기업 소식은 그 종목·분야를 가상 보유한 투자자
    const personas = PERSONA_ORDER.filter((p) => (kind === "mac" ? list.some((i) => PERSONA_TOPICS[p].includes(i.macro as string)) : p !== "doam"));
    for (const persona of personas) {
      const comp = drawComposition(persona, hist, new Set(), rand, new Set());
      const hit = kind === "mac"
        ? list.filter((i) => PERSONA_TOPICS[persona].includes(i.macro as string)).map((i) => macroHit(i, comp)).find(Boolean)
        : matchIssue(list, comp.weights.map((w) => ({ name: displayName(w.key, persona), sector: STOCK_META[w.key]?.sector ?? "", pct: w.pct5 })));
      if (!hit) continue;
      const text = await makeIssueText(deps, hit, budget, rand, deadlineAt);
      const today = kstDate(deps.now());
      const post: SPost = { id: (await sha256Hex(`ai-issue|${today}|${kind}`)).slice(0, 32), h: "ai", topic: TOPIC_OF[comp.topic] ?? "sector", ai: { p: persona, issue: "", pros: [], cons: [], question: "", trend: { text: hit.issue.text, src: hit.issue.src, date: hit.issue.date }, voice: { t: "news", tp: hit.issue.macro ?? comp.topic, mo: comp.months, text, ax: "news" } }, ...(STOCK_META[comp.top]?.sector ? { sector: STOCK_META[comp.top]?.sector } : {}), attach: toAttach(comp), at: deps.now(), st: "shown" };
      await save(post, kind);
      return post;
    }
  }
  return undefined;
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
  const issueDone = (snap.aiDay === today ? (snap.aiIss ?? []) : []) as IssueKind[];
  const rand = deps.rand ?? Math.random;
  const hist = historyOf(snap.posts);
  const todays = hist.filter((h) => kstDate(h.at) === today);
  const made: SPost[] = [];
  const usedTrend = new Set<string>([...snap.posts].sort((x, y) => y.at - x.at).slice(0, RECENT_NEWS).map((p) => p.ai?.trend?.k ?? "").filter(Boolean)); // 최근 글과 이번 실행에서 쓴 소식은 다시 쓰지 않는다
  const topics = new Set<string>(todays.map((h) => h.topic)); // 오늘 글들의 주제(서로 달라야 한다)
  const tops = new Set<string>(todays.map((h) => h.top)); // 오늘 글들의 최대 비중 종목(서로 달라야 한다, E4)
  const rest = restingPersona(new Date(`${today}T00:00:00Z`).getUTCDay()); // 요일별 1명은 맨 뒤 순서(오후 실행 몫)
  const issues = deadlineAt - deps.now() >= ISSUE_MIN_MS ? await loadIssues(deps, budget, true) : await loadIssues(deps, budget, false);
  // 글마다 즉시 저장 — 뒤 글에서 시간이 끊겨도(60초 함수 종료) 앞 글은 남는다
  const save = (post: SPost, mark: (s: StorySnapshot) => void) => mutateSnapshot(deps.st, deps.ns, deps.now(), (s: StorySnapshot) => {
    if (!s.posts.some((x) => x.id === post.id)) s.posts.push(post);
    if (s.aiDay !== today) { s.aiWho = []; s.aiIss = []; }
    if (s.aiDay !== today || s.aiSlot !== slot) s.aiN = 0;
    s.aiDay = today; s.aiSlot = slot; s.aiTry = fill ? 2 : 1; mark(s);
  });
  const news = fill || add ? undefined : await postIssue(deps, issues, issueDone, slot === "am" ? "mac" : "co", hist, budget, deadlineAt, (post, kind) => save(post, (s) => { s.aiIss = [...(s.aiIss ?? []), kind]; }));
  let voiced = fill && !add ? (snap.aiN ?? 0) : 0;
  const before = voiced;
  // 통과 글만 게시 — 실행당 정기 글 ≤2, 하루에 같은 투자자는 1글. 이야기 축은 안 쓴 것부터 돌리고, 쉬는 투자자는 맨 뒤
  const limit = add || MAX_POSTS_PER_RUN;
  const skip = new Set<string>(); // 이번 실행에서 못 만든 축
  const tried = new Set<PersonaId>();
  for (let n = 0; voiced < limit && n < limit + 8; n++) {
    if (deadlineAt - deps.now() < MIN_TIME_BUDGET_MS) break;
    const past = [...made, ...snap.posts, ...(news ? [news] : [])];
    const open = PERSONA_ORDER.filter((p) => add || (!who.includes(p) && !tried.has(p)));
    const next = (add ? null : nextAxis(past, open.filter((p) => p !== rest), skip)) ?? nextAxis(past, open, skip);
    if (!next) break;
    const { ax, persona } = next;
    let trend: AiTrend | undefined; let pick: TrendPick | null = null;
    const newsSkip = (why: string) => { skip.add("news"); bump(budget.detail, `news.skip.${why}`); if (deps.ns === "pv") console.log(`[story] 소식 축 건너뜀: ${why}`); };
    if (ax === "news") { // 동향은 소식 축에만
      try {
        pick = (await deps.trend?.(persona, deps.now(), usedTrend)) ?? null;
        trend = (pick ? await makeTrend(deps, pick, budget, persona) : null) ?? undefined;
      } catch { /* 소식 축 생략 */ }
      if (!trend) { newsSkip(pick ? "summary-rejected" : "no-news"); continue; }
    }
    let comp = composeForAxis(ax, persona, historyOf(past), tops, rand, topics, trend ? newsText(trend) : undefined);
    if (!comp && ax === "news") comp = composeForAxis("why", persona, historyOf(past), tops, rand, topics); // 이을 보유가 없는 소식
    if (!comp) { skip.add(ax); continue; }
    const noun = trend ? newsTopic(trend) : undefined;
    tried.add(persona);
    const type = nextType(past);
    const recent = [...made].reverse().concat([...snap.posts].filter((p) => p.ai?.voice).sort((x, y) => y.at - x.at)).map((p) => splitSentences(p.ai?.voice?.text ?? "").slice(1, -1).join(" ")).filter(Boolean).slice(0, 5); // 최근 5글의 가운데 문장(코드가 쓴 여는 말·끝 물음 제외)
    const about = trend ? newsMention(comp, trend) : undefined;
    const last = [...past].filter((p) => p.ai?.voice).sort((x, y) => y.at - x.at)[0];
    const noPct = ax !== "news" && ax !== "tax" && /\d\s?%/.test(last?.ai?.voice?.text ?? "");
    const voice = await makeVoice(deps, comp, type, trend, budget, recent, deadlineAt, made.map((m) => (m.ai?.voice?.text ?? "").split(/(?<=[.!?])\s+/)[0]).filter(Boolean), ax, noPct);
    let shaped = voice ? shapeVoice(endDot(voice.text), { ax, type, persona, content: comp.content, noun, keep: about, targets: comp.weights.map((w) => displayName(w.key, persona)) }, past) : null;
    // 동향 줄은 본문(코드가 쓴 여는 말·끝 물음 제외)이 그 소식을 다룰 때만 — 못 다루면 글을 만들지 않는다
    if (shaped && about && !splitSentences(shaped.text).slice(1, -1).some((x) => about.test(x) && !/\d/.test(x))) { note(budget, "voice", "news"); shaped = null; }
    if (!shaped) { if (ax === "news") newsSkip(voice ? "body-no-news" : "voice-failed"); else skip.add(ax); continue; }
    const ai: AiBody = { p: persona, issue: "", pros: [], cons: [], question: shaped.question, ...(trend ? { trend } : {}), voice: { t: trend ? "news" : type, tp: comp.topic, mo: comp.months, text: shaped.text, ax } };
    if (trend && pick) usedTrend.add(trendKey(pick.item));
    tops.add(comp.top); topics.add(comp.topic);
    const id = (await sha256Hex(add ? `ai-add|${now}|${made.length}|${persona}` : `ai-post|${today}|${persona}`)).slice(0, 32);
    const sector = persona === "doam" ? comp.top : STOCK_META[comp.top]?.sector;
    const post: SPost = { id, h: "ai", topic: TOPIC_OF[comp.topic] ?? "sector", ai, ...(sector ? { sector } : {}), attach: toAttach(comp), at: now + made.length, st: "shown" };
    made.push(post); voiced += 1;
    if (add) await mutateSnapshot(deps.st, deps.ns, deps.now(), (s: StorySnapshot) => { s.posts.push(post); }); // 추가분은 오늘 회차 기록을 건드리지 않는다
    else await save(post, (s) => { s.aiWho = [...(s.aiWho ?? []), persona]; s.aiN = (s.aiN ?? 0) + 1; });
  }
  if (!add && fill && voiced === before) await mutateSnapshot(deps.st, deps.ns, deps.now(), (s: StorySnapshot) => { s.aiTry = 2; });
  return made.length + (news ? 1 : 0);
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
