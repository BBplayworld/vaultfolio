// 글·댓글에서 AI 댓글이 짚을 대상(종목·분야·보유 기간·주제 낱말)을 뽑는다 — 공개로 올라간 본문·첨부만 쓴다(수량·금액 없음)
import { tickerName } from "./attach";
import { displayName, STOCK_META } from "./compose-ai";
import { splitSentences } from "./text";
import type { Attach } from "./types";

export interface PostContext { names: string[]; sectors: string[]; period?: string; word?: string; asks: boolean; /** 검사에서 허용하는 종목 표기 */ allow: string[] }

const ASKING = /[?？]|까요|궁금|어떨까|어때|어떻게|알려|고민/;
// 보유 기간은 '5년째·6개월 차'이거나, '3년 동안 모았어요'처럼 이미 해 온 행동이 바로 이어지거나, 바로 뒤가 투자·보유·모으기일 때뿐.
// '30년 국채·10년 뒤·2년 전·5년 동안 많이 오른'은 내 보유 기간이 아니다
// eslint-disable-next-line security/detect-unsafe-regex -- 고정 패턴, 글자 수 상한이 있는 본문에만 적용
const PERIOD = /(?<![\d.])(?<!(?:만기|목표)\s?)(\d{1,2})\s?(년|개월|달)(?:\s?(째|차)|\s?(동안|간)(?=\s?(?:(?:꾸준히|계속|쭉)\s?)?(?:투자해\s?왔|모았|모아\s?왔|들고\s?있|보유\s?중|적립해\s?왔|장투\s?중))|(?=\s?(?:투자|장기\s?투자|장투|보유|모으|모아|모은|들고|적립)))/g;
const NOT_MINE = /(?:앞으로|지난|최근)[^.?!,]{0,6}$/;
const GOAL = /^[^.?!,]{0,8}목표/;
const FUTURE = /^[^.?!,]{0,14}(?:갈|예정|계획|려고|려\s|하려|할\s?(?:생각|거|예정)|싶)/;
export function periodOf(body: string): string | undefined {
  for (const m of body.matchAll(PERIOD)) {
    const after = body.slice(m.index + m[0].length);
    if (NOT_MINE.test(body.slice(0, m.index)) || GOAL.test(after) || (!m[3] && !m[4] && FUTURE.test(after))) continue; // 남의 기간·앞으로의 계획
    return `${m[1]}${m[2]}${m[3] ?? (m[4] === "동안" ? " 동안" : m[4] ?? "")}`;
  }
  return undefined;
}
// 상대의 보유 기간·지속 단정 = 상대를 높이는 과거·지속 말(셨·시네·계시) + 기간 말. AI 자신의 말('저는 오래 두는 편이에요')은 높임이 없어 걸리지 않고,
// 묻는 말('얼마나 들고 계셨어요?')은 허용한다 — 단 '…오셨는데·들고 계시다니'처럼 전제로 깔면 단정이다
const HONOR = /셨|시네|시는[군데]|시군|계시|오시|(?:긴|오랜)\s?(?:시간|기간|세월)[^.?!]{0,8}(?:이네|이었|이군|였|겠)/;
const DURATION = /이어|꾸준|오래|오랫동안|오랜|긴\s?(?:시간|기간|세월)|길게|장투|장기|꽤\s?(?:되|됐)|계속|쭉|해\s?동안|\d+\s?(?:년|개월|달)/;
const PREMISE = /^.*(?:셨|시)(?:는데|으니|다니|던데)/;
const SPAN = /(\d+)\s?(년|개월|달)/g;
const spans = (t: string): string[] => [...t.matchAll(SPAN)].map((m) => `${m[1]}${m[2]}`);
/** period: 글에서 뽑은 상대의 보유 기간. 없으면 단정 자체를, 있으면 그 기간과 다른 숫자를 말한 단정을 잡는다 */
export function claimsPeriod(text: string, period?: string): boolean {
  return splitSentences(text).some((s) => {
    const said = /[?？]$/.test(s) ? s.match(PREMISE)?.[0] : s;
    if (!said || !HONOR.test(said) || !DURATION.test(said)) return false;
    return !period || spans(said).some((n) => !spans(period).includes(n));
  });
}
// 종목명은 낱말 경계로 — '카카오뱅크'는 '카카오'가 아니다(뒤에는 조사만)
const JOSA = "(?:은|는|이|가|을|를|도|만|의|에|와|과|랑|로|으로|하고|부터|까지|처럼|보다|나|이나|이랑|들|좀|요|인|이란|이고|입|였|주)";
const hasName = (body: string, name: string): boolean =>
  // eslint-disable-next-line security/detect-non-literal-regexp -- 고정 종목 풀 이름만(특수문자 이스케이프)
  new RegExp(`(?<![가-힣A-Za-z])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=$|[^가-힣A-Za-z0-9]|${JOSA})`).test(body);
const WORDS = /커버드콜|배당|반도체|리밸런싱|연금|지수|ETF|환율|현금|채권|분산|장투|장기\s?투자|적립|포트폴리오|비중/;
const shortSector = (s: string) => s.replace(/^AI 및 /, "").replace("/펀드", "");

export function postContext(body: string, attach?: Attach): PostContext {
  const tickers = attach?.kind === "holdings" ? attach.items.map((i) => i.ticker) : [];
  const mentioned = Object.keys(STOCK_META).filter((t) => !STOCK_META[t].etf && [displayName(t, "gaon"), tickerName(t)].some((n) => hasName(body, n)));
  const all = [...new Set([...tickers, ...mentioned])];
  const names = [...new Set(all.map((t) => displayName(t, "gaon")))];
  const allow = [...new Set(all.flatMap((t) => [displayName(t, "gaon"), tickerName(t)]))];
  const sectors = [...new Set([...(attach?.kind === "sector" ? attach.buckets.map((b) => b.key) : []), ...tickers.flatMap((t) => (STOCK_META[t] ? [STOCK_META[t].sector] : []))].map(shortSector))].filter((s) => s !== "기타");
  const period = periodOf(body);
  const word = body.match(WORDS)?.[0];
  return { names, sectors, ...(period ? { period } : {}), ...(word ? { word } : {}), asks: ASKING.test(body), allow };
}

/** 종목·분야·기간처럼 짚을 것이 분명한 글인데 댓글이 하나도 짚지 않았는가 */
export function missesContext(text: string, c: PostContext): boolean {
  const terms = [...c.names, ...c.allow, ...c.sectors, ...(c.period ? [c.period.replace(/\s?(째|차|동안|간)$/, "")] : [])];
  return terms.length > 0 && !terms.some((t) => text.includes(t)) && !(c.period && /오래|장기|장투/.test(text));
}

const list = (a: string[]) => a.slice(0, 3).join(", ");
/** 코드가 쓰는 답에 끼워 넣을 대상 말 — 없으면 undefined */
export const topicOfContext = (c: PostContext): string | undefined => (c.names.length ? list(c.names) : c.sectors.length ? list(c.sectors) : c.period ? `${c.period} 이어 온` : c.word);

/** 물음 없는 글(공유)의 첫 댓글 틀 — 본문·첨부에 있는 것만 말한다(평가·권유·숫자 추가 0) */
export function shareLines(c: PostContext): string[] {
  const since = c.period ? `${c.period} 투자를 이어 오셨군요.` : undefined;
  if (c.names.length) {
    const n = list(c.names);
    return [
      ...(since ? [`${since} 올려 주신 ${n} 중에 처음 고른 곳은 어디예요?`, `${since} ${n} 조합은 어떤 점을 보고 고르셨어요?`] : []),
      `${n} 조합으로 올려 주셨네요. 처음 고를 때 어떤 점을 보셨어요?`,
      `${n} 구성을 나눠 주셨네요. 이 중에 요즘 가장 눈이 가는 곳은 어디예요?`,
    ];
  }
  if (c.sectors.length) {
    const s = list(c.sectors);
    return [...(since ? [`${since} ${s} 분야는 어떤 계기로 고르셨어요?`] : []), `${s} 분야가 담긴 구성이네요. 어떤 계기로 이 분야를 고르셨어요?`, `${s} 분야를 나눠 주셨네요. 요즘 가장 눈이 가는 분야는 어디예요?`];
  }
  if (c.period) return [`${since} 그동안 생각이 가장 달라진 건 어떤 점이에요?`, `${since} 처음과 지금은 어떤 점이 달라졌어요?`];
  if (c.word) return [`${c.word} 이야기를 꺼내 주셨네요. 어떤 계기로 생각하게 되셨어요?`, `${c.word} 이야기를 나눠 주셨네요. 요즘 어떤 점을 가장 살펴보세요?`];
  return ["저는 이렇게 나눠 주시는 이야기가 반가워요. 어떤 계기로 올리게 되셨어요?", "저는 이런 공유 글이 반가워요. 요즘 가장 마음이 가는 점은 어떤 거예요?"]; // 짚을 대상이 없는 공유 글
}
