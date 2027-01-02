// 최신 동향(5.280, 대표 결정 12-29) — 공식 기관(연준·한국은행·금융위) 보도자료 목록을 서버가 공개 RSS로 수집한다. 비밀값·사용자 데이터 0, 허용 호스트 고정, 실패하면 동향 줄만 생략한다.
// 수집한 제목은 LLM에 `자료`(데이터 블록)로만 넘기고, 출력(과거형 사실 1문장 ≤60자·숫자/URL/전망 0·원문 12자 연속 일치 폐기)이 검사를 통과해야 글에 붙는다. date·src는 시스템이 채운다(LLM 0).
import type { PersonaId } from "../types";
import { AI_OVERLAP_CHARS } from "./constants";
import { stripText } from "../text-guard";
import { normalizeText } from "../validate";
import type { AiTrend } from "./types";

export type TrendInst = "fed" | "bok" | "fsc";
export interface TrendSource { inst: TrendInst; name: string; url: string | null; host: string }
/** 허용 출처(고정). url null = 아직 공식 피드 주소를 확인하지 못한 기관 — 확인되면 값만 채운다(그동안 건너뜀) */
export const TREND_SOURCES: Record<TrendInst, TrendSource> = {
  fed: { inst: "fed", name: "미국 연준", url: "https://www.federalreserve.gov/feeds/press_all.xml", host: "www.federalreserve.gov" },
  bok: { inst: "bok", name: "한국은행", url: "https://www.bok.or.kr/portal/bbs/P0000559/news.rss?menuNo=200690", host: "www.bok.or.kr" }, // 주소 미검증(샌드박스에서 호스트 차단)
  // 금융위 보도자료 RSS(안내 https://www.fsc.go.kr/ut060101, 원문 http://www.fsc.go.kr/about/fsc_bbs_rss/?fid=0111)는 서버가 503 '현재 RSS 서비스 점검 중입니다'를 돌려줘(5.280 QA·직접 호출 확인) 호출하지 않는다 — 점검이 끝나면 url에 https 주소를 넣는다(redirect:"error")
  fsc: { inst: "fsc", name: "금융위원회", url: null, host: "www.fsc.go.kr" },
};
/** 페르소나별 기관 우선순위 — 첫 번째로 유효한 최근 발표 1건을 쓴다 */
export const TREND_PREF: Record<PersonaId, readonly TrendInst[]> = { daon: ["fsc", "bok", "fed"], haram: ["bok", "fsc", "fed"], gaon: ["fed", "bok", "fsc"], doam: ["fsc", "bok", "fed"] };

export const TREND_MAX_AGE_DAYS = 14;
export const TREND_MAX_CHARS = 60;
const MAX_BYTES = 512 * 1024;
const FETCH_TIMEOUT_MS = 4000;

export interface TrendItem { title: string; date: string } // date = KST YYYY-MM-DD

const decode = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const TAGS = ["title", "pubDate", "published", "updated", "dc:date"] as const;
const tag = (block: string, name: (typeof TAGS)[number]): string | null => {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i")); // eslint-disable-line security/detect-non-literal-regexp -- 고정 태그 이름
  return m ? decode(m[1]) : null;
};
const kstDate = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);

/** RSS 2.0(`item/pubDate`)·Atom(`entry/updated|published`) 공통 파서 — 제목과 KST 날짜만 남긴다(본문·링크 버림) */
export function parseFeed(xml: string): TrendItem[] {
  const out: TrendItem[] = [];
  // eslint-disable-next-line security/detect-unsafe-regex -- 입력은 512KB 상한·고정 패턴
  const blocks = [...xml.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)].map((m) => m[2]);
  for (const b of blocks) {
    const title = tag(b, "title");
    const raw = tag(b, "pubDate") ?? tag(b, "published") ?? tag(b, "updated") ?? tag(b, "dc:date");
    const ms = raw ? Date.parse(raw) : NaN;
    if (!title || !Number.isFinite(ms)) continue;
    out.push({ title: title.slice(0, 300), date: kstDate(ms) });
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** 가장 최근(≤14일) 발표 1건 — 없으면 null */
export const trendKey = (i: TrendItem): string => `${i.date}|${i.title}`;
/** exclude: 오늘 이미 다른 글이 쓴 동향 키 — 같은 날 같은 동향이 반복되지 않도록 다음 발표를 고른다 */
export function pickRecent(items: TrendItem[], now: number, exclude?: ReadonlySet<string>): TrendItem | null {
  const min = kstDate(now - TREND_MAX_AGE_DAYS * 86_400_000), max = kstDate(now);
  return items.find((i) => i.date >= min && i.date <= max && !exclude?.has(trendKey(i))) ?? null;
}

export type FetchFn = (url: string, init: { signal: AbortSignal; headers: Record<string, string>; redirect: "error" }) => Promise<{ ok: boolean; text: () => Promise<string> }>;

/** 원천별 수집 결과 건수(본문 0) — preview story-run 응답으로 BOK·FSC 실제 응답 확인용 */
export type TrendStats = Record<TrendInst, { ok: number; empty: number; fail: number; skip: number }>;
export const newTrendStats = (): TrendStats => ({ fed: { ok: 0, empty: 0, fail: 0, skip: 0 }, bok: { ok: 0, empty: 0, fail: 0, skip: 0 }, fsc: { ok: 0, empty: 0, fail: 0, skip: 0 } });

/** 기관 피드 1개 수집 — 허용 호스트·https·크기 상한·타임아웃. 실패는 null(동향 줄 생략) */
export async function fetchInst(inst: TrendInst, fetchFn: FetchFn, now: number, stats?: TrendStats, exclude?: ReadonlySet<string>): Promise<{ inst: TrendInst; item: TrendItem } | null> {
  const src = TREND_SOURCES[inst];
  const st = stats?.[inst];
  if (!src.url) { if (st) st.skip++; return null; }
  try {
    const u = new URL(src.url);
    if (u.protocol !== "https:" || u.hostname !== src.host) { if (st) st.fail++; return null; }
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetchFn(src.url, { signal: ctl.signal, headers: { accept: "application/rss+xml, application/xml, text/xml" }, redirect: "error" });
      if (!res.ok) { if (st) st.fail++; return null; }
      const text = (await res.text()).slice(0, MAX_BYTES);
      const item = pickRecent(parseFeed(text), now, exclude);
      if (st) { if (item) st.ok++; else st.empty++; }
      return item ? { inst, item } : null;
    } finally { clearTimeout(timer); }
  } catch { if (st) st.fail++; return null; }
}

export interface TrendPick { inst: TrendInst; item: TrendItem }
/** 페르소나에 맞는 동향 원재료 1건 */
export async function pickTrendSource(persona: PersonaId, fetchFn: FetchFn, now: number, stats?: TrendStats, exclude?: ReadonlySet<string>): Promise<TrendPick | null> {
  for (const inst of TREND_PREF[persona]) {
    const r = await fetchInst(inst, fetchFn, now, stats, exclude);
    if (r) return r;
  }
  return null;
}
/** 기본 수집기(전역 fetch) — 테스트는 FetchFn을 주입한다 */
export const makeTrendFetcher = (stats?: TrendStats) => (persona: PersonaId, now: number, exclude?: ReadonlySet<string>): Promise<TrendPick | null> =>
  pickTrendSource(persona, (url, init) => fetch(url, init), now, stats, exclude);
export const defaultTrendFetcher = makeTrendFetcher();

const PAST_END = /(?:았|었|였|했|렸|혔|겼|냈)어요\.?$/;
const FORECAST = /전망|예상|예정|기대|것으로|할\s*것|될\s*것|보인다|전해|우려|가능성|예측/;
/** 동향 text 검사 — 과거형 사실 1문장 ≤60자, 숫자·URL·전망·권유 0, 원문 제목과 12자 연속 일치 0 */
/** 도담 동향은 분야·종목·시장 이야기를 붙이지 않는다(제도·일정 사실만) */
export const TREND_AVOID_DOAM = /반도체|소프트웨어|ETF|펀드|방산|우주|자율주행|모빌리티|증시|주식|주가|코스피|나스닥/;
export function checkTrendText(text: unknown, sourceTitle: string, avoid?: RegExp): { ok: true; text: string } | { ok: false; code: string } {
  if (typeof text !== "string") return { ok: false, code: "schema" };
  const t = text.normalize("NFC").trim();
  if (!t || [...t].length > TREND_MAX_CHARS) return { ok: false, code: "length" };
  const n = normalizeText(t);
  // 회차·연월일 숫자(제1차·12월)는 허용 — 금액·퍼센트·지수값 등 그 밖의 숫자는 금지
  if (/\d|%/.test(n.replace(/\d{1,4}\s*(?:년|월|일|차|회|기|분기|호|번째)(?!\s*(?:퍼센트|원|달러))/g, "")) || /[일이삼사오육칠팔구십백천만억]\s*(?:퍼센트|원|달러|조|명|개|분기|번)/.test(n)) return { ok: false, code: "number" };
  if (/https?:|www\.|\.com|\.kr|\/\//i.test(t)) return { ok: false, code: "url" };
  if (/[.!?]\s*\S/.test(t.replace(/[.!?]$/, ""))) return { ok: false, code: "multi" };
  if (!PAST_END.test(t)) return { ok: false, code: "tense" };
  if (FORECAST.test(n)) return { ok: false, code: "forecast" };
  if (avoid?.test(t)) return { ok: false, code: "scope" };
  const hay = stripText(sourceTitle), o = stripText(t);
  for (let i = 0; i + AI_OVERLAP_CHARS <= o.length; i++) if (hay.includes(o.slice(i, i + AI_OVERLAP_CHARS))) return { ok: false, code: "overlap" };
  return { ok: true, text: t.replace(/\.$/, "") };
}

export const toTrend = (text: string, p: TrendPick): AiTrend => ({ text, src: TREND_SOURCES[p.inst].name, date: p.item.date, k: trendKey(p.item) });
