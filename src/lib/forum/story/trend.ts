// 재료 소스(5.280) — 공식 기관 RSS(연준·한국은행)와 기사·공시 제목(GDELT, 조건부 SEC·OpenDART). 모든 외부 호출은 guardedGet 한 곳을 지난다. 사용자 데이터 0, 허용 호스트 고정, 실패한 소스는 건너뛴다.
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
export const TREND_MAX_CHARS = 60;

/** 서버가 부를 수 있는 호스트(이 밖은 호출 0) */
export const ALLOWED_HOSTS: readonly string[] = ["api.gdeltproject.org", "www.federalreserve.gov", "www.bok.or.kr", "data.sec.gov", "www.sec.gov", "opendart.fss.or.kr"];
export const CALL_TIMEOUT_MS = 4000;
/** GDELT는 느려 4초 안에 답하지 못하는 일이 흔하다 */
export const GDELT_TIMEOUT_MS = 30_000;
export const GDELT_MAX_RECORDS = 50;
/** 작성 경로의 재료 단계 상한(함수 60초 중) */
export const STAGE_TIMEOUT_MS = 15_000;
/** 작성과 떨어진 제목 수집 단계 — 전체 45초, 그중 소스 호출 40초(남은 5초는 영어 제목 번역) */
export const COLLECT_STAGE_MS = 45_000;
export const FEED_STAGE_MS = 40_000;
export const MAX_BYTES = 256 * 1024;
export const MAX_ITEMS = 20;
export const MAX_AGE_MS = 48 * 3600_000;
export const LINK_MAX = 300;

export interface TrendItem { title: string; date: string; /** 발행 시각(ms) */ at?: number; url?: string } // date = KST YYYY-MM-DD

/** https이고 출처 호스트(또는 그 하위)일 때만 링크로 쓴다 */
export function linkOf(url: string | null | undefined, host: string): string | undefined {
  try {
    const u = new URL(url ?? "");
    const h = host.replace(/^www\./, "");
    return u.protocol === "https:" && !u.username && u.href.length <= LINK_MAX && (u.hostname === h || u.hostname.endsWith(`.${h}`)) ? u.href : undefined;
  } catch { return undefined; }
}
/** 발행 시각이 48시간 이내(시계 오차 1시간) — 시각이 없으면 버린다 */
export const isFresh = (at: number | undefined, now: number): boolean => at !== undefined && Number.isFinite(at) && now - at <= MAX_AGE_MS && at - now <= 3600_000;

export const decode = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const TAGS = ["title", "pubDate", "published", "updated", "dc:date"] as const;
const tag = (block: string, name: (typeof TAGS)[number]): string | null => {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i")); // eslint-disable-line security/detect-non-literal-regexp -- 고정 태그 이름
  return m ? decode(m[1]) : null;
};
const kstDate = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);

/** RSS 2.0(`item/pubDate`)·Atom(`entry/updated|published`) 공통 파서 — 제목·발행 시각·링크만 남긴다(본문 버림), 최신 20건 */
export function parseFeed(xml: string): TrendItem[] {
  const out: TrendItem[] = [];
  // eslint-disable-next-line security/detect-unsafe-regex -- 입력은 256KB 상한·고정 패턴
  const blocks = [...xml.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)].map((m) => m[2]);
  for (const b of blocks) {
    const title = tag(b, "title");
    const raw = tag(b, "pubDate") ?? tag(b, "published") ?? tag(b, "updated") ?? tag(b, "dc:date");
    const ms = raw ? Date.parse(raw) : NaN;
    if (!title || !Number.isFinite(ms)) continue;
    const link = tag(b, "link" as (typeof TAGS)[number]) || /<link\s[^>]*href="([^"]+)"/i.exec(b)?.[1];
    out.push({ title: title.slice(0, 300), date: kstDate(ms), at: ms, ...(link ? { url: decode(link) } : {}) });
  }
  return out.sort((x, y) => y.at! - x.at!).slice(0, MAX_ITEMS);
}

/** 가장 최근(≤48시간) 발표 1건 — 없으면 null */
export const trendKey = (i: TrendItem): string => `${i.date}|${i.title}`;
/** exclude: 오늘 이미 다른 글이 쓴 동향 키 — 같은 날 같은 동향이 반복되지 않도록 다음 발표를 고른다 */
export function pickRecent(items: TrendItem[], now: number, exclude?: ReadonlySet<string>): TrendItem | null {
  return items.find((i) => isFresh(i.at, now) && !exclude?.has(trendKey(i))) ?? null;
}

export type FetchFn = (url: string, init: { signal: AbortSignal; headers: Record<string, string>; redirect: "error" }) => Promise<{ ok: boolean; status?: number; text: () => Promise<string> }>;

export type SourceId = "gdelt" | "sec" | "dart";
/** 원천별 수집 결과 건수(본문 0) — story-run 응답·cron 로그에 남긴다 */
export type TrendStats = Record<TrendInst | SourceId, { ok: number; empty: number; fail: number; skip: number; why?: Record<string, number>; /** 호출별 걸린 시간·응답 헤더 수신·상태 코드(본문·주소 0) */ calls?: CallMeta[] }>;
export interface CallMeta { ms: number; headers: boolean; status: number | null; /** 연결 오류 코드(ENOTFOUND·ECONNRESET·CERT_* 등, 본문·주소 0) */ cause?: string }
const causeOf = (e: unknown): string | undefined => {
  const x = e as { code?: unknown; cause?: { code?: unknown; errors?: { code?: unknown }[] }; errors?: { code?: unknown }[] };
  const c = x?.cause?.code ?? x?.cause?.errors?.[0]?.code ?? x?.errors?.[0]?.code ?? x?.code;
  return typeof c === "string" && /^[A-Z0-9_]{2,60}$/.test(c) ? c : undefined;
};
const zero = () => ({ ok: 0, empty: 0, fail: 0, skip: 0 });
type Counts = TrendStats[TrendInst];
/** 사유 코드(timeout·http-상태·too-large·parse·redirect·network·blocked·empty·stale) — 본문·주소·키는 남기지 않는다 */
const why = (st: Counts | undefined, code: string): void => { if (st) { st.why ??= {}; st.why[code] = (st.why[code] ?? 0) + 1; } };
export const newTrendStats = (): TrendStats => ({ fed: zero(), bok: zero(), fsc: zero(), gdelt: zero(), sec: zero(), dart: zero() });

/** 외부 호출 단일 통로 — 허용 호스트·https만, 리다이렉트 거부, 기본 4초(단계 신호로 더 일찍), 256KB. 실패는 null(예외 0) + 사유 코드 */
export async function guardedGet(url: string, fetchFn: FetchFn, headers: Record<string, string>, stage?: AbortSignal, o: { timeoutMs?: number; fail?: (code: string) => void; meta?: (m: CallMeta) => void } = {}): Promise<string | null> {
  const ctl = new AbortController();
  const stop = () => ctl.abort();
  const timer = setTimeout(stop, o.timeoutMs ?? CALL_TIMEOUT_MS);
  stage?.addEventListener("abort", stop, { once: true });
  const fail = (code: string): null => { o.fail?.(code); return null; };
  const t0 = Date.now();
  let status: number | null = null, got = false, sent = false, cause: string | undefined;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.username || u.port || !ALLOWED_HOSTS.includes(u.hostname)) return fail("blocked");
    if (stage?.aborted) return fail("timeout");
    const aborted = new Promise<null>((done) => ctl.signal.addEventListener("abort", () => done(fail("timeout")), { once: true }));
    const read = async () => {
      sent = true;
      const res = await fetchFn(url, { signal: ctl.signal, headers, redirect: "error" });
      got = true; status = res.status ?? null;
      if (!res.ok) return fail(status !== null && status >= 300 && status < 400 ? "redirect" : `http-${res.status ?? 0}`);
      const text = (await res.text()).slice(0, MAX_BYTES);
      return text.trim() ? text : fail("empty");
    };
    return await Promise.race([read(), aborted]);
  } catch (e) {
    cause = causeOf(e);
    const err = e as { name?: string; message?: string; cause?: { message?: string } };
    return ctl.signal.aborted ? fail("timeout") : fail(/redirect/i.test(`${err.message} ${err.cause?.message}`) ? "redirect" : "network");
  } finally {
    clearTimeout(timer); stage?.removeEventListener("abort", stop);
    if (sent) o.meta?.({ ms: Date.now() - t0, headers: got, status, ...(cause ? { cause } : {}) });
  }
}

const called = (st: Counts | undefined) => (m: CallMeta): void => { if (st) (st.calls ??= []).push(m); };
/** 기관 피드 1개 수집 — 허용 호스트·https·크기 상한·타임아웃. 실패는 null(동향 줄 생략) */
export async function fetchInst(inst: TrendInst, fetchFn: FetchFn, now: number, stats?: TrendStats, exclude?: ReadonlySet<string>): Promise<{ inst: TrendInst; item: TrendItem } | null> {
  const src = TREND_SOURCES[inst];
  const st = stats?.[inst];
  if (!src.url) { if (st) st.skip++; return null; }
  let code = "blocked";
  const text = new URL(src.url).hostname === src.host ? await guardedGet(src.url, fetchFn, { accept: "application/rss+xml, application/xml, text/xml" }, undefined, { fail: (c) => { code = c; }, meta: called(st) }) : null;
  if (text === null) { why(st, code); if (st) { if (code === "empty") st.empty++; else st.fail++; } return null; }
  const items = parseFeed(text);
  if (!items.length && !/<(?:rss|feed|rdf)/i.test(text)) { why(st, "parse"); if (st) st.fail++; return null; }
  const item = pickRecent(items, now, exclude);
  if (st) { if (item) st.ok++; else st.empty++; }
  if (!item) why(st, items.length ? "stale" : "empty"); // stale: 발표는 있으나 48시간 이내가 없음(주말·연휴)
  return item ? { inst, item: { ...item, url: linkOf(item.url, src.host) } } : null;
}

export interface TrendPick { inst: TrendInst; item: TrendItem }
/** 정기 글 재료(연준) 수집기(전역 fetch) — 테스트는 FetchFn을 주입한다 */
export const makeTrendFetcher = (stats?: TrendStats) => (now: number): Promise<TrendPick | null> =>
  fetchInst("fed", (url, init) => fetch(url, init), now, stats);

/** '~어요' 앞 음절 받침이 ㅆ이면 과거형(왔·됐·갔 포함) — '있·겠'은 과거가 아니다 */
const pastEnd = (t: string): boolean => { const m = /([가-힣])어요\.?$/.exec(t); return !!m && (m[1].charCodeAt(0) - 0xac00) % 28 === 20 && m[1] !== "있" && m[1] !== "겠"; };
const FORECAST = /전망|예상|예정|기대|것으로|할\s*것|될\s*것|보인다|전해|우려|가능성|예측/;
/** 동향 text 검사 — 과거형 사실 1문장 ≤60자, 숫자·URL·전망·권유 0, 원문 제목과 12자 연속 일치 0 */
export function checkTrendText(text: unknown, sourceTitle: string): { ok: true; text: string } | { ok: false; code: string } {
  if (typeof text !== "string") return { ok: false, code: "schema" };
  const t = text.normalize("NFC").trim();
  if (!t || [...t].length > TREND_MAX_CHARS) return { ok: false, code: "length" };
  const n = normalizeText(t);
  // 회차·연월일 숫자(제1차·12월)는 허용 — 금액·퍼센트·지수값 등 그 밖의 숫자는 금지
  if (/\d|%/.test(n.replace(/\d{1,4}\s*(?:년|월|일|차|회|기|분기|호|번째)(?!\s*(?:퍼센트|원|달러))/g, "")) || /[일이삼사오육칠팔구십백천만억]\s*(?:퍼센트|원|달러|조|명|개|분기|번)/.test(n)) return { ok: false, code: "number" };
  if (/https?:|www\.|\.com|\.kr|\/\//i.test(t)) return { ok: false, code: "url" };
  if (/[.!?]\s*\S/.test(t.replace(/[.!?]$/, ""))) return { ok: false, code: "multi" };
  if (!pastEnd(t)) return { ok: false, code: "tense" };
  // 목적어가 있는데 주어 조사가 없으면 비문('연준 의사록을 공개했어요')
  if (/[가-힣A-Za-z][을를]\s/.test(t) && !/[가-힣A-Za-z)](?:이|가|은|는|에서|께서|도)(?=\s)/.test(t)) return { ok: false, code: "subject" };
  if (FORECAST.test(n)) return { ok: false, code: "forecast" };
  const hay = stripText(sourceTitle), o = stripText(t);
  for (let i = 0; i + AI_OVERLAP_CHARS <= o.length; i++) if (hay.includes(o.slice(i, i + AI_OVERLAP_CHARS))) return { ok: false, code: "overlap" };
  return { ok: true, text: t.replace(/\.$/, "") };
}

export const toTrend = (text: string, p: TrendPick): AiTrend => ({ text, src: TREND_SOURCES[p.inst].name, date: p.item.date, k: trendKey(p.item) });

// ── 기사·공시 제목 소스 — 제목·발행 시각·매체·링크만 받는다 ──
export interface FeedItem { title: string; at: number; outlet: string; url?: string; /** 보유 종목 제목인가(아니면 관심 제목) */ held: boolean }
export type SourceEnv = Record<string, string | undefined>;
export interface SourceRequest { url: string; headers: Record<string, string>; parse: (body: string, dropped?: (why: string) => void) => FeedItem[] }
export interface SourceDef { id: SourceId; host: string; enabled: (env: SourceEnv) => boolean; gapMs: number; timeoutMs?: number; /** 429면 간격만큼 쉬고 한 번 더 */ retry429?: boolean; /** 소스당 항목 상한(기본 MAX_ITEMS) */ maxItems?: number; requests: (now: number, env: SourceEnv) => SourceRequest[] }

// 검색어 — 코드 상수만(AI 인물 보유 종목·ETF와 공용 인기 낱말). 사용자 글·보유·닉네임 0
export const HELD_KO: readonly string[] = ["삼성전자", "SK하이닉스", "카카오", "네이버", "한화에어로스페이스", "KODEX 200", "TIGER 미국S&P500", "TIGER 미국나스닥100", "엔비디아", "애플", "마이크로소프트", "알파벳"];
export const HELD_EN: readonly string[] = ["Nvidia", "Apple", "Microsoft", "Alphabet"];
export const POPULAR_KO: readonly string[] = ["코스피", "ETF", "배당"];
const US_HELD: readonly [string, string][] = [["NVDA", "엔비디아"], ["AAPL", "애플"], ["MSFT", "마이크로소프트"], ["GOOGL", "알파벳"]];
const KR_CORP: readonly string[] = ["삼성전자", "SK하이닉스", "카카오", "NAVER", "한화에어로스페이스"];
export const GDELT_GAP_MS = 5000;
/** 제목 대조용 별칭(검색어 아님) — 보유·인기 종목의 영문명과 국문 약칭 */
export const ALIAS_HELD: readonly string[] = ["Samsung", "SK Hynix", "Hynix", "Google", "Kakao", "Naver", "Hanwha Aerospace", "삼전", "하닉", "구글"];
export const ALIAS_POPULAR: readonly string[] = ["KOSPI", "Tesla", "테슬라"];
// GDELT DOC 2.0은 모든 언어 기사를 영어로 기계 번역해 검색한다 — 한국어 매체도 검색어는 영어, 돌려주는 제목은 원문.
// OR 묶음은 괄호, 여러 낱말만 따옴표(짧은 따옴표 구절·짧은 낱말은 거절된다)
export const SEARCH_KR: readonly string[] = ["Samsung Electronics", "SK Hynix", "Kakao", "Naver", "Hanwha Aerospace", "Nvidia", "Apple", "Microsoft", "Alphabet", "KOSPI", "dividend"];
const term = (t: string): string => (t.includes(" ") ? `"${t}"` : t);
export const gdeltQueries = (): string[] => [
  `(${SEARCH_KR.map(term).join(" OR ")}) sourcelang:korean`,
  `(${HELD_EN.map(term).join(" OR ")}) sourcelang:english`,
];
const has = (title: string, terms: readonly string[]) => terms.some((t) => title.toLowerCase().includes(t.toLowerCase()));
/** GDELT 시각(YYYYMMDDTHHMMSSZ) — 형식이 아니면 NaN */
const gdeltTime = (v: unknown): number => { const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(String(v)); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : NaN; };
export function parseGdelt(body: string, dropped: (why: string) => void = () => {}): FeedItem[] {
  const list = (JSON.parse(body) as { articles?: { url?: unknown; title?: unknown; seendate?: unknown; domain?: unknown }[] }).articles ?? [];
  return list.flatMap((a) => {
    const title = decode(String(a.title ?? "")).slice(0, 300), outlet = String(a.domain ?? "").replace(/^www\./, "").slice(0, 60);
    const held = has(title, HELD_KO) || has(title, HELD_EN) || has(title, ALIAS_HELD);
    if (!(title && outlet && (held || has(title, POPULAR_KO) || has(title, ALIAS_POPULAR)))) { dropped("no-term"); return []; } // 제목에 보유·인기 낱말이 없음
    return [{ title, at: gdeltTime(a.seendate), outlet, url: linkOf(String(a.url ?? ""), outlet), held }];
  });
}
/** SEC 8-K Atom — 공시 제목이 양식 이름뿐이라 회사 이름과 양식을 코드가 한 줄로 만든다 */
export function parseSec(xml: string, name: string): FeedItem[] {
  return parseFeed(xml).map((i) => ({ title: `${name}, 미국 증권거래위원회에 8-K 수시 공시 제출`, at: i.at!, outlet: "SEC", url: linkOf(i.url, "sec.gov"), held: true }));
}
/** OpenDART 당일 공시 — 보유 국내 종목만. 접수 시각이 없어 접수일 00:00(KST)로 본다 */
export function parseDart(body: string): FeedItem[] {
  const out = JSON.parse(body) as { status?: string; list?: { corp_name?: string; report_nm?: string; rcept_dt?: string; rcept_no?: string }[] };
  if (out.status === "013") return []; // 조회 결과 없음
  if (out.status !== "000") throw new Error("dart-status");
  return (out.list ?? []).filter((d) => KR_CORP.includes(d.corp_name ?? "")).map((d) => {
    const day = /^(\d{4})(\d{2})(\d{2})$/.exec(d.rcept_dt ?? "");
    return { title: decode(`${d.corp_name} ${d.report_nm ?? ""}`).trim(), at: day ? Date.parse(`${day[1]}-${day[2]}-${day[3]}T00:00:00+09:00`) : NaN, outlet: "DART", url: linkOf(`https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${encodeURIComponent(d.rcept_no ?? "")}`, "dart.fss.or.kr"), held: true };
  });
}
/** GDELT 기본값 — Vercel에서 닿지 않는 것으로 확정되면 false. 환경변수 `FORUM_GDELT`=on·off가 우선한다 */
export const GDELT_DEFAULT_ON = true;
export const FEED_SOURCES: readonly SourceDef[] = [
  { id: "gdelt", host: "api.gdeltproject.org", enabled: (env) => (env.FORUM_GDELT ? env.FORUM_GDELT === "on" : GDELT_DEFAULT_ON), gapMs: GDELT_GAP_MS, timeoutMs: GDELT_TIMEOUT_MS, retry429: true, maxItems: GDELT_MAX_RECORDS * 2,
    requests: () => gdeltQueries().map((q) => ({ url: `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(q)}&mode=ArtList&format=json&timespan=48h&maxrecords=${GDELT_MAX_RECORDS}&sort=DateDesc`, headers: { accept: "application/json" }, parse: parseGdelt })) },
  { id: "sec", host: "www.sec.gov", enabled: (env) => !!env.SEC_UA_CONTACT, gapMs: 200,
    requests: (_now, env) => US_HELD.map(([ticker, name]) => ({ url: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${ticker}&type=8-K&output=atom&count=5`, headers: { accept: "application/atom+xml", "user-agent": `SecretAsset ${env.SEC_UA_CONTACT}` }, parse: (x: string) => parseSec(x, name) })) },
  { id: "dart", host: "opendart.fss.or.kr", enabled: (env) => !!env.OPENDART_API_KEY, gapMs: 0,
    requests: (now, env) => { const ymd = kstDate(now).replace(/-/g, ""); return [{ url: `https://opendart.fss.or.kr/api/list.json?crtfc_key=${encodeURIComponent(env.OPENDART_API_KEY!)}&bgn_de=${ymd}&end_de=${ymd}&page_count=100`, headers: { accept: "application/json" }, parse: parseDart }]; } },
];
export interface SourceRun { fetchFn: FetchFn; now: number; env: SourceEnv; stats?: TrendStats; stage?: AbortSignal; sleep?: (ms: number) => Promise<void>; /** 제목 검사 탈락 사유(건수만) */ dropped?: (why: string) => void }
/** 소스 1개 — 꺼져 있으면 호출 0, 실패한 요청은 건너뛴다. 48시간 이내, 소스당 20항목 */
export async function fetchSource(def: SourceDef, o: SourceRun): Promise<{ items: FeedItem[]; failed: boolean }> {
  const st = o.stats?.[def.id];
  if (!def.enabled(o.env)) { if (st) st.skip++; return { items: [], failed: false }; }
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  const requests = def.requests(o.now, o.env);
  const max = def.maxItems ?? MAX_ITEMS, per = Math.ceil(max / requests.length);
  let limited = false; // 429를 받으면 이번 실행에서는 더 부르지 않는다
  const results = await Promise.all(requests.map(async (r, i): Promise<{ items: FeedItem[]; code?: string }> => {
    if (i && def.gapMs) await sleep(def.gapMs * i); // 요청 시작 간격
    if (limited) return { items: [] };
    let code = "network";
    const call = () => guardedGet(r.url, o.fetchFn, r.headers, o.stage, { timeoutMs: def.timeoutMs, fail: (c) => { code = c; }, meta: called(st) });
    let body = await call();
    if (body === null && code === "http-429" && def.retry429) { await sleep(def.gapMs); body = await call(); } // 429는 한 번만 다시
    if (body === null) { if (code === "http-429") limited = true; return { items: [], code }; }
    try {
      const all = r.parse(body, o.dropped), recent = all.filter((x) => isFresh(x.at, o.now)), fresh = recent.slice(0, per);
      for (let n = recent.length; n < all.length; n++) o.dropped?.("stale");
      return fresh.length ? { items: fresh } : { items: [], code: all.length ? "stale" : "empty" };
    } catch { return { items: [], code: body.length >= MAX_BYTES ? "too-large" : "parse" }; }
  }));
  const items = results.flatMap((x) => x.items).slice(0, max);
  const failed = results.some((x) => x.code && x.code !== "empty" && x.code !== "stale");
  results.forEach((x) => x.code && why(st, x.code));
  if (st) { if (items.length) st.ok++; else if (!failed) st.empty++; if (failed) st.fail++; }
  return { items, failed };
}
