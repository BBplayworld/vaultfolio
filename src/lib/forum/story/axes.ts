// AI 정기 글의 이야기 축(5.280, QA 재확인 13) — 최근에 안 쓴 축이 먼저 나오게 돌리고, 그 축을 말할 수 있는 투자자·보유를 맞춘다.
// 여는 말·끝 물음은 코드가 쓰고(반복 방지) 가운데 이유 문장만 모델 글을 쓴다. 숫자·권유·예측·상품 홍보 0.
import type { PersonaId } from "../types";
import { drawComposition, feasibleContent, newsLink, reasonContent, type Composition, type History, type VoiceType } from "./compose-ai";
import { MENTORS, type ContentPick } from "./content-pack";
import { STOCK_META } from "./portfolio";
import { bodyOf, splitSentences } from "./text";
import type { AiTrend, SPost } from "./types";

export const AXES = ["news", "direct", "covered", "loss", "highdiv", "tax", "pension", "divgrowth", "isa", "mentor", "single", "fund", "why"] as const;
export type AxisId = (typeof AXES)[number];

export const AXIS_PERSONAS: Record<AxisId, PersonaId[]> = {
  direct: ["haram", "gaon"], covered: ["gaon"], loss: ["doam"], highdiv: ["daon"], tax: ["haram", "daon"], pension: ["daon"], divgrowth: ["daon"],
  news: ["gaon", "daon", "haram"], isa: ["gaon"], mentor: ["gaon", "haram", "daon"], single: ["haram"], fund: ["daon"], why: ["haram", "gaon", "daon", "doam"],
};
/** 그 축을 말하려면 있어야 하는 보유 */
const NEED: Partial<Record<AxisId, Partial<Record<PersonaId, string>>>> = {
  direct: { haram: "NVDA", gaon: "GOOGL" }, covered: { gaon: "JEPI" }, highdiv: { daon: "SCHD" }, tax: { haram: "NVDA", daon: "SCHD" },
  pension: { daon: "360750" }, divgrowth: { daon: "458730" }, isa: { gaon: "069500" },
};
const FIXED: Partial<Record<AxisId, { topic: string; content: ContentPick }>> = {
  direct: { topic: "account", content: { account: "direct" } }, covered: { topic: "strategy", content: { strategy: "covered" } },
  highdiv: { topic: "strategy", content: { strategy: "highdiv" } }, pension: { topic: "account", content: { account: "pension" } },
  divgrowth: { topic: "strategy", content: { strategy: "divgrowth" } }, isa: { topic: "account", content: { account: "isa" } },
  single: { topic: "single", content: { strategy: "concentrated" } }, fund: { topic: "mentor", content: { mentor: "nps" } },
};

/** 보유에 need가 없으면 지수 상품이 아닌 마지막 항목과 바꾼다(비중은 그대로) */
function withHolding(c: Composition, need: string): Composition {
  if (c.weights.some((w) => w.key === need)) return c;
  let at = c.weights.length - 1;
  while (at > 0 && STOCK_META[c.weights[at].key]?.index) at -= 1;
  const weights = c.weights.map((w, i) => (i === at ? { ...w, key: need } : w));
  return { ...c, weights, top: [...weights].sort((a, b) => b.pct5 - a.pct5)[0].key };
}

export function composeForAxis(ax: AxisId, persona: PersonaId, hist: History[], tops: ReadonlySet<string>, rand: () => number, topics: ReadonlySet<string>, newsText = ""): Composition | null {
  for (let k = 0; k < 20; k++) {
    let c = drawComposition(persona, hist, tops, rand, topics);
    const need = NEED[ax]?.[persona];
    if (need) c = withHolding(c, need);
    const fixed = FIXED[ax];
    if (fixed) { // 이유는 실제 구성과 맞을 때만
      const ok = feasibleContent(persona, c.weights), { account, strategy } = fixed.content;
      if ((account && !ok.account.includes(account)) || (strategy && !ok.strategy.includes(strategy))) continue;
      return { ...c, topic: fixed.topic, content: fixed.content };
    }
    if (ax === "news") { // 소식과 이어지는 보유가 있는 구성만
      if (!newsLink(c, newsText)) continue;
      return { ...c, topic: "why", content: { reason: true, rk: "plain" } };
    }
    if (ax === "loss") return { ...c, topic: "wait", content: { reason: true, rk: "cond" } };
    if (ax === "mentor") {
      const m = feasibleContent(persona, c.weights).mentor.filter((x) => x !== "nps");
      if (!m.length) continue;
      return { ...c, topic: "mentor", content: { mentor: m[Math.floor(rand() * m.length)] } };
    }
    if (ax === "why" || ax === "tax") return { ...c, topic: "why", content: reasonContent("why", persona, c.weights, rand) };
    return c;
  }
  return null;
}

const newestFirst = (posts: SPost[]): SPost[] => posts.filter((p) => p.ai?.voice).sort((a, b) => b.at - a.at);
/** 안 쓴 축(목록 순) → 가장 오래전에 쓴 축 순. 그 축을 말할 수 있는 투자자가 allowed에 있어야 하고, 그중 최근에 덜 쓴 투자자 */
export function nextAxis(posts: SPost[], allowed: readonly PersonaId[], skip: ReadonlySet<string> = new Set()): { ax: AxisId; persona: PersonaId } | null {
  const past = newestFirst(posts);
  const age = (ax: AxisId) => { const i = past.findIndex((p) => p.ai!.voice!.ax === ax); return i < 0 ? Number.MAX_SAFE_INTEGER : i; };
  const used = (p: PersonaId) => past.slice(0, 8).filter((x) => x.ai!.p === p).length;
  for (const ax of [...AXES].sort((a, b) => age(b) - age(a))) {
    if (skip.has(ax)) continue;
    const persona = AXIS_PERSONAS[ax].filter((p) => allowed.includes(p)).sort((a, b) => used(a) - used(b))[0];
    if (persona) return { ax, persona };
  }
  return null;
}
const TYPES: VoiceType[] = ["worry", "opinion", "check"];
/** 말투(고민·의견·점검)는 가장 오래전에 쓴 것 */
export function nextType(posts: SPost[]): VoiceType {
  const past = newestFirst(posts);
  const age = (t: VoiceType) => { const i = past.findIndex((p) => p.ai!.voice!.t === t); return i < 0 ? Number.MAX_SAFE_INTEGER : i; };
  return [...TYPES].sort((a, b) => age(b) - age(a))[0];
}

/** 여는 말 — 말투별 [고민, 의견, 점검] 2개씩 */
type Opens = [string[], string[], string[]];
export const OPENERS: Record<Exclude<AxisId, "news" | "mentor">, Opens> = {
  direct: [["해외직투는 환전을 언제 할지가 늘 고민이에요.", "해외직투는 챙길 게 많아서 아직 망설일 때가 있어요."], ["저는 해외 상장 종목을 직접 담는 쪽이 맞더라고요.", "저한테는 해외직투가 생각보다 잘 맞았어요."], ["해외직투로 담은 부분부터 다시 살펴봤어요.", "해외직투 계좌를 오랜만에 열어 확인했어요."]],
  covered: [["커버드콜은 분배금과 덜 오르는 점 사이에서 아직 고민이에요.", "커버드콜을 계속 같은 크기로 둘지 요즘 생각이 많아요."], ["저는 커버드콜을 구성 한쪽에 두는 편이에요.", "저한테 커버드콜은 성격이 다른 자리예요."], ["커버드콜 분배금이 어디서 나오는지 다시 확인해 봤어요.", "커버드콜을 왜 두었는지 이번에 다시 따져 봤어요."]],
  loss: [["산 시점 때문에 지금은 손실 구간이라 마음이 편하지 않아요.", "손실 구간이 길어지니 처음 생각이 자꾸 흔들려요."], ["손실 구간일수록 저는 처음 이유를 더 붙들게 돼요.", "손실 구간이어도 저는 성급하게 결론 내지 않으려는 편이에요."], ["손실 구간에서 처음 이유가 아직 맞는지 적어 봤어요.", "손실 구간이라 무엇이 달라졌는지 차분히 확인했어요."]],
  highdiv: [["배당이 들어올 때마다 마음이 흔들리는 게 요즘 고민이에요.", "고배당을 어디까지 믿어도 될지 아직 헷갈려요."], ["저는 배당이 꾸준히 들어오는 쪽이 마음 편해요.", "저한테는 배당이 버티게 해 주는 힘이에요."], ["배당을 보고 담은 부분을 다시 들여다봤어요.", "배당 내역을 모아 놓고 다시 읽어 봤어요."]],
  tax: [["세금을 어디까지 따져야 할지가 요즘 고민이에요.", "세금 생각만 하면 계좌 고르기가 어려워져요."], ["저는 담기 전에 세금부터 따져 보는 편이에요.", "저는 세금이 생각보다 중요하다고 느껴요."], ["세금이 어떻게 붙는지 다시 정리해 봤어요.", "세금 쪽을 놓친 게 없는지 확인해 봤어요."]],
  pension: [["연금저축은 중간에 빼기 어렵다는 점이 아직 고민이에요.", "연금저축에 얼마나 묶어 둘지 생각이 많아요."], ["노후 몫은 연금저축에 따로 두는 게 저한테 맞았어요.", "저는 연금저축만큼은 단순하게 두는 편이에요."], ["연금저축에 둔 몫을 오랜만에 살펴봤어요.", "연금저축에 넣은 이유를 다시 확인했어요."]],
  divgrowth: [["배당성장은 화끈한 맛이 없어 지루한 게 고민이에요.", "배당성장을 얼마나 기다려야 하는지 가끔 답답해요."], ["저는 배당이 해마다 느는 쪽이 좋더라고요.", "저한테 배당성장은 천천히 가는 재미가 있어요."], ["배당성장 쪽이 지수와 얼마나 겹치는지 살펴봤어요.", "배당성장으로 둔 몫의 이유를 다시 읽어 봤어요."]],
  isa: [["ISA는 몇 년 묶이는 점이 아직 고민이에요.", "ISA에 무엇부터 채울지 늘 헷갈려요."], ["국내 상장은 ISA에 모아 두는 게 저는 편해요.", "저한테는 ISA가 정리하기 제일 좋은 자리였어요."], ["ISA에 모아 둔 국내 상장 몫을 다시 살펴봤어요.", "ISA 안에 겹치는 게 없는지 확인해 봤어요."]],
  single: [["회사 몇 곳에 모아 두니 크게 흔들릴 때가 고민이에요.", "개별 회사를 따라가는 게 가끔은 벅차요."], ["저는 아는 회사 몇 곳에 모으는 쪽이 편해요.", "저한테는 개별 회사를 고르는 재미가 커요."], ["모아 둔 회사들의 사업을 다시 살펴봤어요.", "고른 회사들을 한 곳씩 다시 읽어 봤어요."]],
  fund: [["국민연금처럼 비율을 정해 두는 게 저한테도 맞을지 고민이에요.", "국민연금 같은 규칙을 혼자 지킬 수 있을지 자신이 없어요."], ["저는 국민연금처럼 목표 비율을 정해 두는 쪽이에요.", "저한테는 국민연금식으로 큰 틀을 잡는 게 편해요."], ["국민연금처럼 정해 둔 비율에서 벗어났는지 살펴봤어요.", "국민연금의 방식을 떠올리며 제 틀을 확인했어요."]],
  why: [["처음 이렇게 담은 이유가 아직 맞는지 고민이에요.", "왜 이렇게 골랐는지 가끔 스스로도 헷갈려요."], ["저는 왜 담았는지 말할 수 있는 것만 두려고 해요.", "저한테는 고른 이유가 분명한 게 제일 중요해요."], ["처음 담은 이유를 다시 꺼내 읽어 봤어요.", "구성을 고른 이유를 하나씩 확인해 봤어요."]],
};
const mentorOpeners = (name: string): Opens => [
  [`${name} 원칙을 그대로 따라도 될지 고민이에요.`, `${name} 원칙이 제 상황에도 맞는지 헷갈려요.`],
  [`저는 ${name} 이야기를 기준 삼아 보는 편이에요.`, `저한테는 ${name} 원칙이 생각을 잡아 줘요.`],
  [`${name} 원칙에 제 구성을 비춰 봤어요.`, `${name} 이야기를 다시 읽고 제 틀을 확인했어요.`],
];
export const newsOpeners = (noun: string): Opens => [
  [`${noun} 소식을 보고 어떻게 받아들일지 고민이에요.`, `${noun} 소식이 나와서 생각이 많아졌어요.`],
  [`${noun} 소식을 계기로 제 생각을 남겨요.`, `저는 ${noun} 소식을 눈여겨보는 편이에요.`],
  [`${noun} 소식을 보고 담은 이유를 다시 살펴봤어요.`, `${noun} 소식을 읽고 제 구성을 확인했어요.`],
];
export const ASKS: Record<AxisId, string[]> = {
  direct: ["환전은 언제 하는 편이세요?", "해외직투는 어떤 점이 제일 번거로우세요?", "해외직투를 시작할 때 무엇이 제일 궁금하셨어요?", "환율은 얼마나 신경 쓰세요?", "해외 종목은 얼마나 자주 확인하세요?"],
  covered: ["분배금과 상승 폭 중에 어느 쪽을 더 보세요?", "커버드콜은 얼마나 길게 두실 생각이세요?", "분배금은 어디에 두세요?", "커버드콜을 고를 때 무엇을 먼저 보셨어요?", "커버드콜을 두고 아쉬웠던 적 있으세요?"],
  loss: ["손실 구간에서는 무엇을 붙들고 버티세요?", "처음 이유가 흔들릴 때는 어떻게 하세요?", "손실 구간에는 얼마나 자주 들여다보세요?", "비슷한 때를 지나 본 적 있으세요?", "마음이 불편할 때 먼저 확인하는 게 있으세요?"],
  highdiv: ["배당 들어온 돈은 어떻게 두세요?", "배당 소식에 마음이 흔들린 적 있으세요?", "고배당은 어떤 점을 확인하고 담으세요?", "배당 날짜를 챙기시는 편이세요?", "배당과 성장 중에 어느 쪽에 마음이 가세요?"],
  tax: ["세금까지 따져서 계좌를 고르시는 편이세요?", "세금 때문에 망설였던 적 있으세요?", "세금 정리는 언제 하세요?", "세금에서 뒤늦게 알게 된 게 있으세요?", "세금은 어디서 확인하세요?"],
  pension: ["연금 계좌에는 무엇부터 담으셨어요?", "묶이는 기간은 어떻게 받아들이세요?", "연금저축은 얼마나 자주 확인하세요?", "연금 계좌를 만든 계기가 있으세요?", "연금 계좌는 단순하게 두시는 편이세요?"],
  divgrowth: ["배당성장과 지수를 같이 두는 분 계세요?", "기다리는 동안에는 어떤 걸 확인하세요?", "배당성장을 고른 계기가 있으세요?", "지루할 때는 어떻게 하세요?", "배당이 느는지는 어디서 보세요?"],
  news: ["이 소식은 어떻게 읽으셨어요?", "이런 발표가 나오면 무엇부터 확인하세요?", "발표 소식은 원문까지 보시는 편이세요?", "이런 소식에 마음이 흔들리는 편이세요?", "소식을 볼 때 어디를 먼저 보세요?"],
  isa: ["ISA에는 어떤 것부터 넣으셨어요?", "만기 뒤에 할 일은 미리 정해 두셨어요?", "ISA를 고른 이유가 있으세요?", "ISA는 얼마나 자주 확인하세요?", "ISA에서 헷갈렸던 점이 있으세요?"],
  mentor: ["참고하는 투자자가 있으세요?", "원칙과 마음이 어긋날 때는 어떻게 하세요?", "원칙을 글로 적어 두시는 편이세요?", "따라 하다 안 맞았던 원칙이 있으세요?", "원칙은 얼마나 자주 돌아보세요?"],
  single: ["한 회사에 마음이 쏠릴 때는 어떻게 하세요?", "회사를 고를 때 무엇부터 보세요?", "회사 소식은 어디서 확인하세요?", "고른 이유를 회사마다 적어 두세요?", "몇 곳까지 챙길 수 있다고 느끼세요?"],
  fund: ["비율을 정해 두고 지키시는 편이세요?", "정한 비율에서 벗어나면 어떻게 하세요?", "비율은 얼마나 자주 확인하세요?", "비율을 처음 정할 때 무엇을 보셨어요?", "정해 둔 틀이 답답했던 적 있으세요?"],
  why: ["처음 담은 이유를 적어 두시는 편이세요?", "담은 이유가 바뀐 적 있으세요?", "구성을 고를 때 무엇이 제일 컸어요?", "고른 이유를 다시 확인하는 때가 있으세요?", "설명하기 어려운 보유가 있으면 어떻게 하세요?"],
};
const leastUsed = (list: readonly string[], used: string[], prefer = 0): string => {
  const n = (x: string) => used.filter((u) => u === x).length;
  return [list[prefer % list.length], ...list].sort((a, b) => n(a) - n(b))[0];
};
export interface VoiceShape { ax: AxisId; type: VoiceType; persona: PersonaId; content?: ContentPick; noun?: string; keep?: RegExp }
/** 비중 문장에서 %만 빼고 대상은 남긴다 */
const noPct = (x: string): string => x.replace(/\s?\d+%\s?비중으로/, "").replace(/^(.+?)(?:(?:은|는|을|를)| 비중은)\s?\d{1,3}%(?:예요| 담고 있어요)([.!]?)$/, "$1도 담고 있어요$2");
/** 모델 글의 여는 말·끝 물음을 축에 맞는 문장으로 바꾼다. 직전 글에 %가 있었으면 이번에는 %를 뺀다(대상은 남긴다) */
export function shapeVoice(text: string, s: VoiceShape, posts: SPost[]): { text: string; question: string } {
  const past = newestFirst(posts).slice(0, 12).map((p) => splitSentences(p.ai!.voice!.text));
  const dropPct = s.ax !== "news" && /\d\s?%/.test((past[0] ?? []).join(" "));
  const body = bodyOf(text, s.keep).map((x) => (dropPct ? noPct(x) : x));
  const open = s.ax === "news" && s.noun ? newsOpeners(s.noun) : s.ax === "mentor" && s.content?.mentor ? mentorOpeners(MENTORS[s.content.mentor].label) : OPENERS[s.ax === "news" || s.ax === "mentor" ? "why" : s.ax];
  const first = leastUsed(open[Math.max(0, TYPES.indexOf(s.type))], past.map((p) => p[0]));
  const question = leastUsed(ASKS[s.ax], past.map((p) => p.at(-1) ?? ""), past.length);
  return { text: [first, ...body.slice(0, 5), question].join(" "), question };
}

const FAR_OPEN = (src: string): string[] => [`${src} 발표를 하나 봤어요.`, `오늘은 ${src} 소식을 적어 둬요.`, `${src}에서 나온 소식이 눈에 들어왔어요.`];
const FAR_MID = ["제 포트폴리오와는 거리가 있지만 알아 두려고 남겨요.", "제가 담은 것과 바로 이어지는 이야기는 아닌 것 같아요.", "내 구성과는 거리가 있어도 이런 흐름은 챙겨 두는 편이에요."];
const FAR_TAIL = ["괜히 제 구성에 끼워 맞추지는 않으려고 해요.", "아는 만큼만 적고 더 얹지는 않을게요.", "원문은 시간 날 때 한 번 더 읽어 보려고요."];
/** 보유와 이을 수 없는 소식 — 검사를 통과한 소식 한 문장 밖의 사실을 만들지 않는 코드 글 */
export function farNews(trend: AiTrend, posts: SPost[]): { text: string; question: string } {
  const past = newestFirst(posts).slice(0, 12).map((p) => splitSentences(p.ai!.voice!.text));
  const used = past.flat();
  const question = leastUsed(ASKS.news, past.map((p) => p.at(-1) ?? ""), past.length);
  return { text: [leastUsed(FAR_OPEN(trend.src), used), `${trend.text}.`, leastUsed(FAR_MID, used), leastUsed(FAR_TAIL, used), question].join(" "), question };
}
