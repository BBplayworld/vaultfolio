// 글·댓글에서 AI 댓글이 짚을 대상(종목·분야·보유 기간·주제 낱말)을 뽑는다 — 공개로 올라간 본문·첨부만 쓴다(수량·금액 없음)
import { tickerName } from "./attach";
import { displayName, STOCK_META } from "./compose-ai";
import type { Attach } from "./types";

export interface PostContext { names: string[]; sectors: string[]; period?: string; word?: string; asks: boolean; /** 검사에서 허용하는 종목 표기 */ allow: string[] }

const ASKING = /[?？]|까요|궁금|어떨까|어때|어떻게|알려|고민/;
const PERIOD = /(?<![\d.])(\d{1,2})\s?(년|개월|달)\s?(째|차|동안|간)?(?![\d])/;
const WORDS = /커버드콜|배당|반도체|리밸런싱|연금|지수|ETF|환율|현금|채권|분산|장투|장기\s?투자|적립|포트폴리오|비중/;
const shortSector = (s: string) => s.replace(/^AI 및 /, "").replace("/펀드", "");

export function postContext(body: string, attach?: Attach): PostContext {
  const tickers = attach?.kind === "holdings" ? attach.items.map((i) => i.ticker) : [];
  const mentioned = Object.keys(STOCK_META).filter((t) => !STOCK_META[t].etf && [displayName(t, "gaon"), tickerName(t)].some((n) => body.includes(n)));
  const all = [...new Set([...tickers, ...mentioned])];
  const names = [...new Set(all.map((t) => displayName(t, "gaon")))];
  const allow = [...new Set(all.flatMap((t) => [displayName(t, "gaon"), tickerName(t)]))];
  const sectors = [...new Set([...(attach?.kind === "sector" ? attach.buckets.map((b) => b.key) : []), ...tickers.flatMap((t) => (STOCK_META[t] ? [STOCK_META[t].sector] : []))].map(shortSector))].filter((s) => s !== "기타");
  const m = body.match(PERIOD);
  const word = body.match(WORDS)?.[0];
  return { names, sectors, ...(m ? { period: `${m[1]}${m[2]}${m[3] ?? ""}` } : {}), ...(word ? { word } : {}), asks: ASKING.test(body), allow };
}

/** 종목·분야·기간처럼 짚을 것이 분명한 글인데 댓글이 하나도 짚지 않았는가 */
export function missesContext(text: string, c: PostContext): boolean {
  const terms = [...c.names, ...c.allow, ...c.sectors, ...(c.period ? [c.period.replace(/(째|차|동안|간)$/, "")] : [])];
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
  return [];
}
