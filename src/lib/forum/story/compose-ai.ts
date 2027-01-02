// AI 가상 투자자 글의 구성 뽑기(5.280 재설계, 대표 확정 12-30) — 글마다 종목 풀에서 4~6종목·비중 5% 단위(10~40%)를 코드 난수로 정한다.
// 비중·보유 기간·주제·글 유형은 전부 코드가 정하고 LLM은 말만 한다(시세·시장 데이터 0, 수익률·가격·수량 절대값 0).
// 이 모듈은 자산 데이터·네트워크를 import하지 않는다.
import { qbOf } from "./qty-band";
import type { PersonaId } from "../types";
import { VIRTUAL_PORTFOLIOS, DISPLAY_ALIAS, STOCK_META } from "./portfolio";
export { STOCK_META };
import type { Attach, SPost } from "./types";
import { tickerName } from "./attach";
import { ACCOUNT_ELIGIBLE, PERSONA_CONTENT, type AccountId, type ContentPick, type MentorId, type StrategyId } from "./content-pack";

export const POOL: readonly string[] = Object.keys(STOCK_META);
const INDEX_ETFS = POOL.filter((t) => STOCK_META[t].index);
const SINGLES = POOL.filter((t) => !STOCK_META[t].etf);
const INCOME_ETFS = POOL.filter((t) => !!STOCK_META[t].kind); // 소득형·테마 ETF(배당성장·커버드콜·고배당·반도체)
export const DOAM_SECTORS: readonly string[] = VIRTUAL_PORTFOLIOS.doam.sectors ?? [];

export type Rand = () => number;
const pickN = <T,>(arr: readonly T[], n: number, rand: Rand): T[] => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, n);
};
/** 비중 무늬 — n개, 5% 단위, 합 100, 각 10~40 */
export function drawWeights(n: number, rand: Rand): number[] {
  const w = Array.from({ length: n }, () => 10);
  let units = (100 - 10 * n) / 5;
  while (units > 0) {
    const i = Math.floor(rand() * n);
    if (w[i] >= 40) continue;
    w[i] += 5; units -= 1;
  }
  return w;
}
const int = (lo: number, hi: number, rand: Rand) => lo + Math.floor(rand() * (hi - lo + 1));

/** 성향별 고르기 규칙 — 다온: 지수 ETF 2개 이상 / 하람: 개별 기업만 / 가온: 국내+해외 섞기 / 도담: 분야 카드 */
export function drawTickers(persona: PersonaId, rand: Rand): string[] {
  if (persona === "doam") return pickN(DOAM_SECTORS, int(4, 5, rand), rand);
  const n = int(4, 6, rand);
  if (persona === "daon") {
    const idx = pickN(INDEX_ETFS, int(2, 3, rand), rand);
    return [...idx, ...pickN([...SINGLES, ...INCOME_ETFS], n - idx.length, rand)];
  }
  if (persona === "haram") return pickN(SINGLES, n, rand);
  // gaon: 국내·해외를 모두 포함
  for (let k = 0; k < 20; k++) {
    const t = pickN(POOL, n, rand);
    if (t.some((x) => STOCK_META[x].region === "kr") && t.some((x) => STOCK_META[x].region === "us")) return t;
  }
  return ["360750", "069500", "GOOGL", "012450"];
}

/** 가상 보유 기간(개월) — 시세와 무관한 난수. 3~60개월 */
export const drawMonths = (rand: Rand): number => int(3, 60, rand);
export const monthsLabel = (mo: number): string => (mo < 12 ? `${mo}개월` : mo % 12 === 0 ? `${mo / 12}년` : `${Math.floor(mo / 12)}년 ${mo % 12}개월`);

export type VoiceType = "worry" | "opinion" | "check" | "news";
export const VOICE_TYPE_LABEL: Record<VoiceType, string> = { worry: "고민 털어놓기", opinion: "내 생각 말하기", check: "내 가상 포트폴리오 점검", news: "최근 동향에 대한 생각" };
export const VOICE_TYPES: readonly VoiceType[] = ["worry", "opinion", "check", "news"];

export interface Composition {
  persona: PersonaId;
  /** holdings: ticker·pct5 / sector(도담): key·pct5 */
  weights: { key: string; pct5: number; vq?: number }[];
  months: number;
  topic: string;
  /** 새 주제(계좌·전략·대가)가 고른 소재 — 글 1개당 계좌 1·전략 1·대가 1까지. 저장하지 않는다(본문 생성 입력에만 쓴다) */
  content?: ContentPick;
  /** 가장 큰 비중의 키(같은 날·연속 글 겹침 방지용) */
  top: string;
}
const share = (c: { key: string; pct5: number }[], f: (k: string) => boolean) => c.filter((x) => f(x.key)).reduce((s, x) => s + x.pct5, 0);

/** 구성과 맞는 계좌·전략·대가 후보(자료집 5절 매핑 ∩ 구성) — 맞는 게 없으면 그 주제는 뽑지 않는다 */
export function feasibleContent(persona: PersonaId, weights: { key: string; pct5: number }[]): { account: AccountId[]; strategy: StrategyId[]; mentor: MentorId[] } {
  const m = PERSONA_CONTENT[persona];
  if (persona === "doam") { // 분야 카드 — 계좌·전략은 제약 없음, 대가 인용은 분야 비중으로 같은 조건(개별 종목·국내외 비중은 알 수 없어 그 조건이 필요한 인용은 안 쓴다)
    const tech = share(weights, (k) => k.startsWith("AI")), idx = share(weights, (k) => k === "ETF/펀드");
    const ok: Record<MentorId, boolean> = { dalio: tech <= 40, norway: false, bogle: idx >= 50, swensen: idx >= 50, lynch: false, buffett: false, nps: true };
    return { account: [...m.account], strategy: m.strategy.filter((x) => x !== "concentrated"), mentor: m.mentor.filter((x) => ok[x]) };
  }
  const kinds = new Set(weights.map((w) => STOCK_META[w.key]?.kind).filter(Boolean));
  const kr = share(weights, (k) => STOCK_META[k]?.region === "kr"), us = share(weights, (k) => STOCK_META[k]?.region === "us");
  const single = share(weights, (k) => !STOCK_META[k]?.etf), idx = share(weights, (k) => !!STOCK_META[k]?.index);
  const strategyOk: Record<StrategyId, boolean> = { covered: kinds.has("covered"), divgrowth: kinds.has("divgrowth"), highdiv: kinds.has("highdiv"), semi: kinds.has("semi"), concentrated: single >= 50, indexdca: idx >= 50 };
  const accOk = (x: AccountId): boolean => (x === "dca" ? idx > 0 : (x === "pension" ? idx > 0 : true) && weights.some((w) => ACCOUNT_ELIGIBLE[x](w.key, !!STOCK_META[w.key]?.etf))); // 그 계좌에 넣을 수 있는 보유가 카드에 있을 때만
  // 대가·기관 이유는 실제 구성과 맞을 때만 — '덜 엮인 수익원·여러 나라'를 기술·반도체 위주 구성에 붙이지 않는다
  const tech = share(weights, (k) => !!STOCK_META[k]?.sector.startsWith("AI") || STOCK_META[k]?.kind === "semi");
  const mentorOk: Record<MentorId, boolean> = { dalio: tech <= 40, norway: tech <= 40 && kr >= 30 && us >= 30, bogle: idx >= 50, swensen: idx >= 50, lynch: single >= 40, buffett: single > 0, nps: true };
  return { account: kr > 0 && us > 0 ? m.account.filter(accOk) : [], strategy: m.strategy.filter((x) => strategyOk[x]), mentor: m.mentor.filter((x) => mentorOk[x]) };
}
/** 구성에서 규칙으로 뽑는 주제 키 — 구성과 주제가 어긋나지 않는다 */
export function topicOf(persona: PersonaId, weights: { key: string; pct5: number }[], rand: Rand): string {
  const f = feasibleContent(persona, weights);
  if (persona === "doam") {
    const c = ["reason", "spread", "wait", "anchor", "why", "strategy", "mentor"];
    return c[int(0, c.length - 1, rand)];
  }
  const bySector = new Map<string, number>();
  for (const w of weights) bySector.set(STOCK_META[w.key].sector, (bySector.get(STOCK_META[w.key].sector) ?? 0) + w.pct5);
  const cands: string[] = [];
  if ([...bySector.entries()].some(([k, v]) => k !== "ETF/펀드" && v >= 40)) cands.push("concentration"); // ETF 합계는 분야가 아니라 지수/개별 주제로만
  if (share(weights, (k) => STOCK_META[k].region === "us") >= 50) cands.push("fx");
  if (share(weights, (k) => !!STOCK_META[k].index) >= 50) cands.push("index");
  if (share(weights, (k) => !STOCK_META[k].etf) >= 50) cands.push("single");
  cands.push("aged", "why");
  if (f.account.length) cands.push("account");
  if (f.strategy.length) cands.push("strategy");
  if (f.mentor.length) cands.push("mentor");
  return cands[int(0, cands.length - 1, rand)];
}
/** 글 주제와 계좌 대상이 맞는지 — 환율은 해외 상장, 지수는 지수 ETF, 개별 회사 주제는 개별 종목 */
export const topicFits = (topic: string, key: string): boolean => {
  const m = STOCK_META[key];
  if (!m) return true;
  return topic === "fx" ? m.region === "us" : topic === "index" ? !!m.index : topic === "single" ? !m.etf : true;
};
/** 주제와 모순되지 않는 계좌인지(적립식은 계좌 문장이 없어 환율 주제만 제외) */
const accountFits = (topic: string, a: AccountId, weights: { key: string }[]): boolean =>
  a === "dca" ? topic !== "fx" : weights.some((w) => ACCOUNT_ELIGIBLE[a](w.key, !!STOCK_META[w.key]?.etf) && topicFits(topic, w.key));
/** 새 주제가 쓸 소재 1개씩 뽑기 — 계좌·전략·대가 중 그 주제 것만(글 1개당 각 1개 상한) */
export function contentOf(topic: string, persona: PersonaId, weights: { key: string; pct5: number }[], rand: Rand): ContentPick | undefined {
  const f = feasibleContent(persona, weights);
  const one = <T,>(a: T[]): T | undefined => (a.length ? a[int(0, a.length - 1, rand)] : undefined);
  if (topic === "account") { const a = one(f.account); return a ? { account: a } : undefined; }
  if (topic === "strategy") { const a = one(f.strategy); return a ? { strategy: a } : undefined; }
  if (topic === "mentor") { const a = one(f.mentor); return a ? { mentor: a } : undefined; }
  return undefined;
}
/** 국내 또는 해외 비중이 70% 이상인 구성 */
export const isLopsided = (w: { key: string; pct5: number }[]): boolean => share(w, (k) => STOCK_META[k]?.region === "kr") >= 70 || share(w, (k) => STOCK_META[k]?.region === "us") >= 70;
/** 모든 정기 글은 '내 이유' 소재 1개를 가진다 — 새 주제 밖 글은 구성 이유·계좌·전략·대가 중 구성에 맞는 것 하나(글당 각 1개 상한) */
export function reasonContent(topic: string, persona: PersonaId, weights: { key: string; pct5: number }[], rand: Rand): ContentPick {
  const kr = share(weights, (k) => STOCK_META[k]?.region === "kr"), us = share(weights, (k) => STOCK_META[k]?.region === "us");
  const condOk = persona === "daon" ? share(weights, (k) => !!STOCK_META[k]?.index) >= 50 : persona === "haram" ? share(weights, (k) => !STOCK_META[k]?.etf) >= 50 : persona === "gaon" ? kr > 0 && us > 0 && !isLopsided(weights) : persona === "doam";
  const why: ContentPick = { reason: true, rk: condOk ? "cond" : "plain" }; // 이유가 구성을 전제하면 그 조건을 만족할 때만
  if (topic === "why") return why;
  const f = feasibleContent(persona, weights);
  const opts: ContentPick[] = [why, ...f.account.filter((a) => persona === "doam" || accountFits(topic, a, weights)).map((account) => ({ account })), ...f.strategy.map((strategy) => ({ strategy })), ...f.mentor.map((mentor) => ({ mentor }))];
  return opts[int(0, opts.length - 1, rand)];
}
/** 새 주제 → 글 유형(기존 목적 고민·공유·점검·질문과 연결): why·account=공유(계좌는 가끔 질문), strategy=고민·질문, mentor=점검 */
export function typeOfContentTopic(topic: string, rand: Rand): VoiceType | undefined {
  if (topic === "why") return "opinion";
  if (topic === "account") return rand() < 0.7 ? "opinion" : "worry";
  if (topic === "strategy") return "worry";
  if (topic === "mentor") return "check";
  return undefined;
}
export const TOPIC_HINT: Record<string, string> = {
  concentration: "한 분야에 비중이 모인 정도",
  fx: "해외 자산 비중이 크면 환율을 어떻게 볼지",
  index: "지수 상품과 개별 회사를 함께 두는 방식",
  single: "개별 회사 위주 구성에서 살피는 항목",
  aged: "오래 가져간 구성을 어떤 항목으로 다시 점검할지",
  reason: "처음 이 분야들을 고른 이유를 어떻게 다시 볼지",
  spread: "분야가 나뉜 정도를 어떻게 볼지",
  wait: "기다리는 기간과 그 비용을 어떻게 볼지",
  anchor: "처음 가격에 묶이는 마음을 어떻게 볼지",
  why: "내 구성을 이렇게 짠 이유",
  account: "계좌를 나눠 쓰는 이유",
  strategy: "요즘 많이 하는 투자 방식(전략)을 내 구성에 쓰는 이유와 고민",
  mentor: "공개된 투자 원칙(대가·기관)을 참고해 내 구성을 점검한 이야기",
};
/** 주제 → 이야기 주제 칩(Topic) */
export const TOPIC_OF: Record<string, "sector" | "region" | "fx" | "cycle" | "industry" | "etf"> = {
  concentration: "sector", fx: "fx", index: "etf", single: "industry", aged: "cycle", reason: "industry", spread: "sector", wait: "cycle", anchor: "cycle", why: "sector", account: "region", strategy: "etf", mentor: "cycle",
};

/** 최근 글 이력 — 같은 성향의 최근 10글과 구성(종목 집합+비중)이 같거나, 5글과 주제가 같으면 다시 뽑는다. 같은 날 최대 비중 종목 중복·연속 2글 같은 최대 비중도 다시 뽑는다(E4) */
export interface History { persona: PersonaId; sig: string; topic: string; top: string; at: number }
export const sigOf = (w: { key: string; pct5: number }[]): string => [...w].sort((a, b) => a.key.localeCompare(b.key)).map((x) => `${x.key}:${x.pct5}`).join("|");
export function historyOf(posts: SPost[]): History[] {
  return posts.filter((p) => p.ai?.voice && p.attach).map((p) => {
    const a = p.attach as Attach;
    const w = a.kind === "holdings" ? a.items.map((i) => ({ key: i.ticker, pct5: i.pct5 ?? 0 })) : a.buckets.map((b) => ({ key: b.key, pct5: b.pct5 }));
    return { persona: p.ai!.p, sig: sigOf(w), topic: p.ai!.voice!.tp, top: [...w].sort((x, y) => y.pct5 - x.pct5)[0]?.key ?? "", at: p.at };
  }).sort((a, b) => b.at - a.at);
}

export function drawComposition(persona: PersonaId, hist: History[], todayTops: ReadonlySet<string>, rand: Rand, todayTopics: ReadonlySet<string> = new Set()): Composition {
  const mine = hist.filter((h) => h.persona === persona);
  let last: Composition | null = null;
  for (let k = 0; k < 40; k++) {
    const keys = drawTickers(persona, rand);
    const w = drawWeights(keys.length, rand);
    const weights = keys.map((key, i) => ({ key, pct5: w[i], ...(persona === "doam" ? {} : { vq: int(3, 480, rand) }) }));
    const top = [...weights].sort((a, b) => b.pct5 - a.pct5)[0].key;
    const topic = topicOf(persona, weights, rand);
    const content = contentOf(topic, persona, weights, rand) ?? (topic === "account" || topic === "strategy" || topic === "mentor" ? undefined : reasonContent(topic, persona, weights, rand));
    if ((topic === "account" || topic === "strategy" || topic === "mentor") && !content) continue; // 구성과 맞는 소재가 없으면 다시 뽑는다
    const c: Composition = { persona, weights, months: drawMonths(rand), topic, top, ...(content ? { content } : {}) };
    last = c;
    const sig = sigOf(weights);
    if (mine.slice(0, 10).some((h) => h.sig === sig)) continue;
    if (mine.slice(0, 5).some((h) => h.topic === topic)) continue;
    if (todayTops.has(top) || todayTopics.has(topic)) continue;
    if (mine[0] && mine[0].top === top) continue;
    return c;
  }
  return last as Composition; // 40번 안에 못 찾으면 마지막 뽑기(조건 완화)
}

const TOPIC_Q: Record<string, string[]> = {
  concentration: ["분야", "한쪽", "모여"], fx: ["환율", "해외"], index: ["지수", "개별"], single: ["개별", "회사"], aged: ["오래", "점검"],
  reason: ["이유", "처음"], spread: ["분야", "나뉘"], wait: ["기다", "기간", "비용"], anchor: ["처음"],
  why: ["이유", "구성"], account: ["계좌", "국내", "해외"], strategy: ["배당", "커버드콜", "ETF", "지수", "비중"], mentor: ["원칙", "분산", "지수", "종목", "비중"],
};
const secShort = (l: string): string => l.replace(/^AI 및 /, "");
/** 사실 문장 재료 — 코드가 `<대상>은 N%예요`로 직접 만든다(모델은 숫자를 쓰지 않는다) */
export interface Fact { subj: string; pct: number; single: boolean }
const hasBatchim = (w: string): boolean => { const ch = w.trim().slice(-1); const code = ch.charCodeAt(0); if (/[0-9]/.test(ch)) return /[0136-8]/.test(ch) || /00$/.test(w.trim()) || /0$/.test(w.trim()); /* 숫자 끝: 200(이백)·영·일·삼·육·칠·팔은 받침 있음 */ return code >= 0xac00 && code <= 0xd7a3 ? (code - 0xac00) % 28 !== 0 : false; };
export const josaEunNeun = (w: string): string => (hasBatchim(w) ? "은" : "는");
export const josaEulReul = (w: string): string => (hasBatchim(w) ? "을" : "를");
/** 사실 문장(마침표 없음) — 대표 지시 1인칭 직접형('N%예요'·'N% 담고 있어요'), 변형은 rand로 */
export function factSentence(f: Fact, rand: () => number): string {
  const v = Math.floor(rand() * (f.single ? 3 : 2));
  if (v === 0) return `${f.subj}${josaEunNeun(f.subj)} ${f.pct}%예요`;
  if (v === 1) return f.single ? `${f.subj}${josaEulReul(f.subj)} ${f.pct}% 담고 있어요` : `${f.subj} 비중은 ${f.pct}%예요`;
  return `${f.subj} 비중은 ${f.pct}%예요`;
}
export interface Points {
  /** 사실 문장 재료(최대 4) — 첫 항목이 가장 큰 비중 */
  facts: Fact[];
  /** 자르지 않은 전체 사실 재료(이유에 맞는 대상 고르기용) */
  all: Fact[];
  /** 모델에 넘기는 '짚을 지점'(사실 문장 + 괄호 안 정성 표현) */
  points: string[];
  /** 본문에서 `N%`로 쓸 수 있는 숫자(카드 비중 값·언급 대상 합) — 이 밖의 숫자·비율 표현어는 폐기 */
  nums: string[];
  /** '가장 큰/많은'의 대상으로 허용되는 이름(실제 1위) */
  topOk: string[];
  /** 본문에서 '가장 큰/많은'과 같은 문장에 나오면 1위인지 검사할 이름·분야 */
  entities: string[];
  /** 질문에 1개 이상 들어가야 하는 핵심어 */
  qKeys: string[];
}
/** 구성에서 사실 문장을 코드가 계산한다 — 1위·분야 합계·지역 몫 */
export function pointsOf(c: Composition): Points {
  const nm = (k: string) => displayName(k, c.persona);
  const w = c.weights;
  const max = Math.max(...w.map((x) => x.pct5));
  const tops = w.filter((x) => x.pct5 === max);
  const points: string[] = [], nums = new Set<string>(w.map((x) => String(x.pct5))), facts: Fact[] = [];
  const conc = c.topic === "concentration"; // 쏠림 주제는 실제 쏠린 항목(가장 큰 것 또는 합계 40% 이상)만 짚는다
  const aliases = new Set<string>(); // 긴 라벨의 줄임 말 — 본문·물음에서 이 말로 짧게 이어 쓴다
  const add = (t: string, pct: number, isTop = false, alias?: string, subj?: string) => { if (conc && !isTop && pct < 40) return; facts.push({ subj: subj ?? alias ?? t, pct, single: !alias && !!subj }); points.push(`${t} — ${pct}%${alias ? ` (줄여서 ${alias})` : ""}`); nums.add(String(pct)); if (alias) { aliases.add(alias); aliases.add(alias.replace(/\s?쪽$/, "")); } };
  const entities = new Set<string>(w.map((x) => nm(x.key)));
  const topOk = new Set<string>(tops.map((x) => nm(x.key)));
  if (tops.length === 1) add(c.persona === "doam" ? `가장 큰 분야: ${nm(tops[0].key)}` : `가장 큰 비중: ${nm(tops[0].key)}`, max, true, undefined, nm(tops[0].key));
  else if (!conc) add(nm(tops[0].key), max, true, undefined, nm(tops[0].key)); // 비중이 같은 항목이 여럿이면 하나를 이름과 %로만 짚는다(크기 비교 말은 쓰지 않음)
  if (c.persona !== "doam") {
    const bySec = new Map<string, { sum: number; n: number }>();
    for (const x of w) { const sc = STOCK_META[x.key].sector; const o = bySec.get(sc) ?? { sum: 0, n: 0 }; bySec.set(sc, { sum: o.sum + x.pct5, n: o.n + 1 }); }
    for (const sc of bySec.keys()) { entities.add(sc); entities.add(secShort(sc)); }
    const maxSec = Math.max(...[...bySec.values()].map((v) => v.sum));
    for (const [sc, v] of bySec) if (v.sum === maxSec) { topOk.add(sc); topOk.add(secShort(sc)); }
    const multi = [...bySec.entries()].filter(([k, v]) => v.n >= 2 && k !== "ETF/펀드").sort((a, b) => b[1].sum - a[1].sum)[0];
    if (multi) add(`${multi[0]} 분야 종목들을 합친 비중`, multi[1].sum, false, `${multi[0].replace(/^AI 및 /, "AI·").replace(/ 및 /g, "·")} 쪽`);
    const idxSum = share(w, (k) => !!STOCK_META[k].index), etfSum = share(w, (k) => !!STOCK_META[k].etf);
    if (idxSum >= 25) add("지수 추종 ETF(S&P500·나스닥100·코스피200)를 합친 비중", idxSum, false, "지수 상품 쪽"); // '지수 상품' = 지수 추종 ETF만(커버드콜·배당·업종 ETF 제외)
    if (etfSum >= 25 && etfSum > idxSum) add("ETF를 모두 합친 비중", etfSum, false, "ETF 합계 쪽");
    const us = share(w, (k) => STOCK_META[k].region === "us"), kr = share(w, (k) => STOCK_META[k].region === "kr");
    if (us >= 25 && us >= kr) add("해외에 투자하는 자산을 합친 비중", us, false, "해외 쪽");
    else if (kr >= 25) add("국내에 투자하는 자산을 합친 비중", kr, false, "국내 쪽");
  }
  for (const x of w) if (STOCK_META[x.key]?.kind && c.persona !== "doam") add(nm(x.key), x.pct5, false, undefined, nm(x.key)); // 소득형·테마 ETF는 전략 이야기용으로 이름과 %를 짚는다
  if (points.length === 0) points.push("여러 항목으로 나뉜 구성");
  const qKeys = [...entities, ...aliases, ...(TOPIC_Q[c.topic] ?? []), ...(c.persona === "doam" ? [] : ["해외", "국내", "지수", "개별"].filter((k) => points.some((p) => p.includes(k)) || (k === "지수" && w.some((x) => STOCK_META[x.key]?.index)) || (k === "개별" && w.some((x) => !STOCK_META[x.key]?.etf))))];
  const norm = (f: Fact): Fact => (c.persona === "doam" ? { ...f, single: false } : f);
  return { all: facts.map(norm), facts: facts.slice(0, 4).map(norm), points: points.slice(0, 4), nums: [...nums], topOk: [...topOk], entities: [...entities], qKeys: [...new Set(qKeys)] };
}
/** 본문 허용 기간 표기 — `N개월`·`N년`·`N년 M개월` */
export const allowedPeriods = (c: Composition): string[] => [monthsLabel(c.months), `${c.months}개월`];

/** 이름(카드 표시명) — 본문에서 자기 구성 종목 이름은 허용한다 */
export const displayName = (key: string, persona: PersonaId): string => (persona === "doam" ? key : DISPLAY_ALIAS[key] ?? tickerName(key));

/** 저장용 attach */
export function toAttach(c: Composition): Attach {
  return c.persona === "doam"
    ? { kind: "sector", buckets: c.weights.map((w) => ({ key: w.key, pct5: w.pct5 })), otherPct5: 0 }
    : { kind: "holdings", items: c.weights.map((w) => ({ ticker: w.key, pct5: w.pct5, ...(w.vq && qbOf(w.vq) ? { qb: qbOf(w.vq) } : {}) })), otherPct5: 0 };
}

/** 글 목적 한 줄 — 코드가 정한다(유형 × 주제). 본문 첫 문장에 이 목적이 드러나야 하고, 질문은 이 목적에 대한 양자택일·구체 질문이다 */
const PURPOSE: Record<string, { ask: string; share: string; check: string }> = {
  concentration: { ask: "한 분야가 큰 구성을 분야로 나눠 볼지 회사로 볼지 묻기", share: "한 분야가 큰 구성을 내가 어떻게 보는지 공유", check: "한 분야에 모인 정도를 다시 볼 항목 기록" },
  fx: { ask: "해외 자산이 큰 구성에서 환율을 어떤 항목으로 볼지 묻기", share: "해외 자산이 섞인 구성을 환율 쪽에서 보는 내 방식 공유", check: "해외 쪽 비중과 환율를 다시 볼 항목 기록" },
  index: { ask: "지수 상품과 개별 회사를 따로 볼지 합쳐 볼지 묻기", share: "지수와 개별 회사를 섞어 둔 이유 공유", check: "지수와 개별 회사를 나눠 다시 볼 항목 기록" },
  single: { ask: "개별 회사 위주 구성에서 어떤 항목을 먼저 살필지 묻기", share: "개별 회사 위주로 구성한 이유 공유", check: "개별 회사 구성을 다시 볼 항목 기록" },
  aged: { ask: "오래 가져간 구성을 어떤 항목으로 다시 볼지 묻기", share: "오래 가져간 구성을 보는 내 방식 공유", check: "오래 둔 구성을 다시 볼 항목 기록" },
  reason: { ask: "처음 고른 이유와 지금 모습 중 무엇을 기준으로 볼지 묻기", share: "처음 이 분야들을 고른 이유 공유", check: "처음 이유를 다시 확인할 항목 기록" },
  spread: { ask: "분야가 나뉜 정도를 어떤 기준으로 볼지 묻기", share: "분야를 나눠 둔 방식에 대한 내 생각 공유", check: "분야가 나뉜 정도를 다시 볼 항목 기록" },
  wait: { ask: "기다리는 기간과 그 비용을 어떻게 볼지 묻기", share: "기다리는 기간을 대하는 내 방식 공유", check: "기다리는 기간과 비용을 다시 볼 항목 기록" },
  why: { ask: "내 구성을 이렇게 짠 이유가 맞는지 묻기", share: "내 구성을 이렇게 짠 이유 공유", check: "구성을 짠 이유를 다시 확인한 결과 기록" },
  account: { ask: "계좌를 나눠 쓰는 방식이 괜찮은지 묻기", share: "계좌를 나눠 쓰는 이유 공유", check: "계좌별로 나눠 둔 구성을 다시 확인한 결과 기록" },
  strategy: { ask: "요즘 많이 하는 투자 방식을 내 구성에서 어디까지 둘지 묻기", share: "이 투자 방식을 내 구성에 둔 이유 공유", check: "이 투자 방식의 비중을 다시 확인한 결과 기록" },
  mentor: { ask: "공개된 투자 원칙과 내 구성의 차이를 어떻게 볼지 묻기", share: "참고한 투자 원칙과 내 구성 이야기 공유", check: "참고한 투자 원칙에 비춰 내 구성을 점검한 결과 기록" },
  anchor: { ask: "처음 가격에 묶이는 마음을 어떤 기준으로 다룰지 묻기", share: "처음 가격에 묶이는 마음을 대하는 내 방식 공유", check: "처음 가격에 묶이는 마음을 다시 볼 항목 기록" },
};
export const PURPOSE_LABEL: Record<VoiceType, string> = { worry: "의견 구하기", opinion: "내 생각 공유", check: "점검 기록", news: "동향 이야기" };
export function purposeOf(topic: string, type: VoiceType): string {
  const p = PURPOSE[topic] ?? PURPOSE.concentration;
  const text = type === "worry" ? p.ask : type === "check" ? p.check : p.share;
  return `${PURPOSE_LABEL[type]} — ${text}${type === "news" ? " (최근 동향 한 줄과 이어서)" : ""}`;
}

/** 동향 문장(과거형 종결) → 명사형 — "금융통화위원회 의사록을 공개했어요" → "금융통화위원회 의사록 공개". 바꿀 수 없으면 undefined(동향 유형을 쓰지 않는다) */
export function trendNoun(text: string): string | undefined {
  const t = text.trim().replace(/[.!]+$/, "");
  const m = t.match(/^(.+?)(?:을|를)\s*([가-힣]{1,6}?)(?:했어요|했습니다|했다|하였어요)$/);
  if (!m) return undefined;
  const noun = `${m[1].trim()} ${m[2]}`.replace(/\s+/g, " ");
  return noun.length >= 4 && noun.length <= 60 ? noun : undefined;
}

/** 보유와 잇지 못한 소식 — 본문이 다뤘는지는 소식 문장의 낱말(조사를 뗀 2자 이상)로 본다 */
export function newsWords(text: string): RegExp {
  const words = text.replace(/[.!?,'"·()]/g, " ").split(/\s+/).filter(Boolean).slice(0, -1) // 끝 낱말은 서술어
    .map((w) => w.replace(/(?:으로|에서|에게|까지|부터|에|을|를|은|는|이|가|의|과|와|로|도)$/, ""))
    .filter((w) => w.length >= 2 && !/^(?:관련|대한|대해|위한|위해|이번|올해|새로|및)$/.test(w));
  return words.length ? new RegExp(words.map(escapeRe).join("|")) : /발표/; // eslint-disable-line security/detect-non-literal-regexp -- 검사를 통과한 소식 문장 낱말(이스케이프)
}
/** 소식 판정에는 발표 기관도 본다 */
export const newsText = (t: { src: string; text: string }): string => `${t.src} ${t.text}`;
/** 본문이 다뤄야 하는 말 — 소식 문장의 낱말, 보유와 이어지면 갈래 말도 */
export const newsMention = (c: Composition, t: { src: string; text: string }): RegExp =>
  new RegExp([...(newsLink(c, newsText(t)) ? NEWS_FAMILIES.filter((f) => f.re.test(newsText(t))).map((f) => f.re.source) : []), newsWords(t.text).source].join("|")); // eslint-disable-line security/detect-non-literal-regexp -- 코드 상수·이스케이프한 낱말
/** 여는 말에 쓰는 짧은 주제어 — 동향 문장을 옮기지 않는다 */
export function newsTopic(t: { src: string; text: string }): string {
  const who = /연준/.test(t.src) ? "연준" : /한국은행/.test(t.src) ? "한은" : "금융위";
  const word = ["의사록", "금리", "환율", "배당", "연금", "반도체", "세제", "관세", "유가"].find((w) => t.text.includes(w)) ?? "발표";
  return `${who} ${word}`;
}
/** 본문이 동향(명사형) 소식을 실제로 말했는지 — 소식 첫 낱말(기관·정책 이름)이 본문에 있어야 한다 */
export function mentionsTrend(text: string, noun: string): boolean {
  const first = noun.trim().split(/\s+/)[0] ?? "";
  return first.length >= 2 && text.includes(first);
}

/** 소식 갈래 — word는 모델에 알려 줄 말, re는 본문이 그 소식을 다뤘는지 보는 말, has는 그 소식과 이어지는 보유(없으면 잇지 않는다) */
const NEWS_FAMILIES: { word: string; re: RegExp; subj?: string; label?: string; has?: (k: string) => boolean }[] = [
  { word: "반도체", re: /반도체/, subj: "AI·반도체 쪽", label: "AI 및 반도체 분야를 합친 비중", has: (k) => STOCK_META[k]?.sector === "AI 및 반도체" },
  { word: "AI", re: /AI|인공지능|빅테크/, subj: "AI 분야 쪽", label: "AI 관련 분야를 합친 비중", has: (k) => !!STOCK_META[k]?.sector.startsWith("AI") },
  { word: "배당", re: /배당/, subj: "배당 ETF 쪽", label: "배당·분배금 ETF를 합친 비중", has: (k) => ["divgrowth", "highdiv", "covered"].includes(STOCK_META[k]?.kind ?? "") },
  { word: "방산", re: /방산|방위산업|우주/, subj: "방산 쪽", label: "방산 및 우주항공 분야를 합친 비중", has: (k) => STOCK_META[k]?.sector === "방산 및 우주항공" },
  { word: "연금", re: /연금|퇴직/, subj: "지수 상품 쪽", label: "지수 상품을 합친 비중", has: (k) => !!STOCK_META[k]?.index },
  { word: "연준", re: /연준|FOMC|연방공개|연방준비/, subj: "미국 자산 쪽", label: "미국 자산을 합친 비중", has: (k) => STOCK_META[k]?.region === "us" },
  { word: "한은", re: /한국은행|한은|금융통화|금통위/, subj: "국내 쪽", label: "국내에 투자하는 자산을 합친 비중", has: (k) => STOCK_META[k]?.region === "kr" },
  { word: "환율", re: /환율|외환|외국환|달러/, subj: "해외 쪽", label: "해외에 투자하는 자산을 합친 비중", has: (k) => STOCK_META[k]?.region === "us" },
  { word: "금리", re: /금리|통화정책|통화신용|물가/, subj: "국내 쪽", label: "국내에 투자하는 자산을 합친 비중", has: (k) => STOCK_META[k]?.region === "kr" },
  { word: "세제", re: /세제|세법|세금|과세|세율/ }, { word: "유가", re: /유가|원유/ }, { word: "관세", re: /관세|무역/ },
];
export interface NewsFamily { word: string; re: RegExp; subj?: string; label?: string; has?: (k: string) => boolean }
const escapeRe = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** 보유 종목 이름이 소식에 직접 나오면 그 종목, 아니면 갈래 말. 갈래가 없으면 null */
export function newsFamily(text: string, weights: { key: string }[] = [], persona: PersonaId = "gaon"): NewsFamily | null {
  for (const w of weights) {
    const name = displayName(w.key, persona);
    if (name.length >= 2 && text.includes(name)) return { word: name, re: new RegExp(escapeRe(name)), subj: name, label: name, has: (k) => k === w.key }; // eslint-disable-line security/detect-non-literal-regexp -- 코드 상수 종목명
  }
  const hit = NEWS_FAMILIES.filter((f) => f.re.test(text));
  return hit.find((f) => f.has && weights.some((w) => f.has!(w.key))) ?? hit[0] ?? null;
}
/** 소식 성격 ↔ 구성 항목 연결(news 축은 이 연결이 있으면 모델이 쓰고, 없으면 '거리가 있지만' 코드 글). 연결 항목 %가 0이면 null */
export function newsLink(c: Composition, noun: string): { label: string; pct: number; subj: string } | null {
  if (c.persona === "doam") return null;
  const f = newsFamily(noun, c.weights, c.persona);
  if (!f?.has || !f.label) return null;
  const pct = share(c.weights, f.has);
  return pct > 0 ? { label: f.label, pct, subj: f.subj ?? f.label } : null;
}
