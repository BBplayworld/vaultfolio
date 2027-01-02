// AI 정기 글의 오늘 재료(5.280) — 한국 투자자 관심사(검색 그라운딩 기사 제목)·제도 발표(정책브리핑 RSS)·거시·기업 소식. 주제·업종 목록을 코드에 두지 않는다.
// 사실 한 줄은 출처의 제목 그대로(연준처럼 영어 제목만 요약 검사를 거친다). 보내는 값은 코드 상수와 날짜뿐(사용자 데이터 0), 커뮤니티 크롤링 0.
// data.krx.co.kr 화면 수집은 약관 위반 소지로 쓰지 않는다. 공공데이터포털 주식시세는 대표 결정 뒤 `TopicSource`를 하나 더 넘기면 붙는다(지금은 키·호출 0).
import { MACRO_BAN, VIOLENCE, FORECAST, HYPE, cleanTitle, type Article, type Issue } from "./issues";
import { predictMatch } from "./predict-rules";
import { STOCK_META, DISPLAY_ALIAS } from "./portfolio";
import { fetchInst, parseFeed, trendKey, type FetchFn, type TrendStats } from "./trend";

export interface Topic { /** 출처의 사실 한 줄 */ fact: string; /** 출처(매체·기관) */ src: string; date: string; region: "kr" | "global"; group: "interest" | "news" }
export type TopicSource = (now: number) => Promise<Topic[]>;

export const TOPIC_TEXT_MAX = 80;
export const INTEREST_MAX = 8;
const PICK_INTEREST = 3, PICK_NEWS = 2;
const POLICY_RSS = { url: "https://www.korea.kr/rss/policy.xml", host: "www.korea.kr", name: "정책브리핑" };
/** 정책브리핑 발표 가운데 투자·절세에 닿는 것만(업종 목록 아님) */
const POLICY_RELEVANT = /ISA|IRP|연금|세법|세제|세금|과세|배당|증시|증권|ETF|펀드|공매도|투자|금융소득|건강보험료|환율|주식/;
const ADVICE = /추천|사야|팔아야|담아야|매수\s?(?:하라|해야)|목표가|유망|급등|급락|폭락|폭등|대박|레버리지|인버스/;
const ymd = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
const GLOBAL = /미국|중국|일본|유럽|글로벌|해외|연준|FOMC|ECB|뉴욕|나스닥|S&P|OPEC/;

export const topicKey = (t: Pick<Topic, "date" | "fact">): string => trendKey({ date: t.date, title: t.fact });
export function checkTopicText(t: string): boolean {
  const n = [...t].length;
  return n >= 8 && n <= TOPIC_TEXT_MAX && /[가-힣]/.test(t) && !ADVICE.test(t) && !VIOLENCE.test(t) && !MACRO_BAN.test(t) && !FORECAST.test(t) && !HYPE.test(t) && !predictMatch(t);
}
export function interestPrompt(now: number): string {
  return [
    `${ymd(now)}(KST) 오늘과 어제, 한국 개인투자자가 많이 이야기하는 투자 관심사를 Google 검색으로 찾으세요.`,
    "예: 개인 순매수·거래대금이 몰린 종목과 ETF, 화제가 된 ETF 출시·분배금, 절세·연금 제도 변경, 환율, 해외 기업 실적. 어떤 업종이든 그날 실제로 화제인 것을 고르고, 서로 다른 주제로 6개 안팎을 찾으세요.",
    "언론 기사·공공기관 보도자료만 근거로 하고, 커뮤니티 글·광고·종목 추천 기사·전망 기사는 빼세요.",
    "주제마다 한 줄씩 '주제: 기사 내용' 형식으로 적으세요. 검색으로 확인하지 못한 주제는 적지 마세요.",
  ].join("\n");
}
/** 검색 근거 기사 → 관심사(출처·날짜 없는 것은 버린다). 사실 한 줄 = 기사 제목 */
export function pickInterest(articles: (Article | null)[], now: number, dropped: (why: string, line: string) => void = () => {}): Topic[] {
  const ok = new Set([ymd(now), ymd(now - 86_400_000)]);
  const out: Topic[] = [];
  for (const a of articles) {
    if (!a) { dropped("fetch", "열지 못함"); continue; }
    const fact = cleanTitle(a.title);
    if (!a.host || !a.date || !ok.has(a.date)) { dropped("source", `${a.date ?? "날짜 없음"} ${a.host} ${fact}`); continue; }
    if (!checkTopicText(fact)) { dropped("text", `${a.host} ${fact}`); continue; }
    if (out.some((o) => o.fact === fact)) continue;
    out.push({ fact, src: a.host.replace(/^www\./, ""), date: a.date, region: GLOBAL.test(fact) ? "global" : "kr", group: "interest" });
    if (out.length >= INTEREST_MAX) break;
  }
  return out;
}
/** 정책브리핑 RSS — 최근 7일 발표 가운데 투자·절세 관련 제목 */
export async function policyTopics(fetchFn: FetchFn, now: number): Promise<Topic[]> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 4_000);
  try {
    const res = await fetchFn(POLICY_RSS.url, { signal: ctl.signal, headers: { accept: "application/rss+xml, application/xml, text/xml" }, redirect: "error" });
    if (!res.ok) throw new Error("policy-http");
    const min = ymd(now - 7 * 86_400_000), max = ymd(now);
    return parseFeed((await res.text()).slice(0, 512 * 1024))
      .filter((i) => i.date >= min && i.date <= max && POLICY_RELEVANT.test(i.title) && checkTopicText(cleanTitle(i.title)))
      .slice(0, 3)
      .map((i) => ({ fact: cleanTitle(i.title), src: POLICY_RSS.name, date: i.date, region: "kr" as const, group: "news" as const }));
  } finally { clearTimeout(timer); }
}
/** 한은 보도자료 1건(제목 그대로) — 연준은 영어라 호출 쪽이 요약한다 */
export async function bokTopics(fetchFn: FetchFn, now: number, stats?: TrendStats): Promise<Topic[]> {
  const r = await fetchInst("bok", fetchFn, now, stats);
  return r && checkTopicText(r.item.title) ? [{ fact: r.item.title, src: "한국은행", date: r.item.date, region: "kr", group: "news" }] : [];
}
export const issueTopics = (issues: Issue[]): Topic[] => issues.map((i) => {
  const us = Object.entries(STOCK_META).some(([k, m]) => m.region === "us" && !m.etf && i.tags.includes(DISPLAY_ALIAS[k] ?? ""));
  return { fact: i.text.replace(/\.$/, ""), src: i.src, date: i.date, region: us || GLOBAL.test(i.text) ? "global" : "kr", group: "news" };
});

const words = (t: string): string[] => [...new Set((t.match(/[가-힣A-Za-z]{2,}/g) ?? []).map((w) => (w.length > 2 ? w.replace(/(?:은|는|이|가|을|를|의|에|와|과|도|로)$/, "") : w)))];
/** 한 글에 넘길 주제 — 쓴 주제는 빼고, 최근 글과 말이 덜 겹치는 것부터(업종 분산), 국내·해외가 있으면 둘 다 넣는다 */
export function pickTopics(all: Topic[], used: ReadonlySet<string>, recent: string[], rand: () => number): { interest: Topic[]; news: Topic[] } {
  const seen = recent.join(" ");
  const ranked = all.filter((t) => t.src && t.date && !used.has(topicKey(t)))
    .map((t) => ({ t, score: words(t.fact).filter((w) => seen.includes(w)).length + rand() }))
    .sort((a, b) => a.score - b.score).map((x) => x.t);
  const interest = ranked.filter((t) => t.group === "interest").slice(0, PICK_INTEREST);
  const news = ranked.filter((t) => t.group === "news").slice(0, PICK_NEWS);
  for (const region of ["kr", "global"] as const) {
    if ([...interest, ...news].some((t) => t.region === region)) continue;
    const hit = ranked.find((t) => t.region === region);
    const list = hit?.group === "interest" ? interest : news;
    if (hit) list.splice(Math.max(0, list.length - 1), 1, hit);
  }
  return { interest, news };
}
