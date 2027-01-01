// 오늘의 이슈(5.280, 대표 지시 01-01) — Gemini google_search 그라운딩으로 경제·산업·기업 소식을 하루 1회 모은다. 보내는 값은 코드 상수(대상 이름)와 오늘 날짜뿐(사용자 데이터 0).
// 출처(그라운딩 메타데이터)·오늘/어제 날짜·대상 태그가 확인되고 전망·평가·숫자·민감 소식이 없는 요약만 남긴다. 실패하면 이슈 없이 기존 흐름.
import { STOCK_META, DISPLAY_ALIAS } from "./portfolio";
import { tickerName } from "./attach";
import { predictMatch } from "./predict-rules";

export interface Issue { text: string; src: string; date: string; tags: string[] }
export interface Grounded { text: string; chunks: { title?: string; uri?: string }[]; supports: { text: string; chunks: number[] }[] }
export type Searcher = (prompt: string, signal?: AbortSignal) => Promise<Grounded>;

export const ISSUE_MAX = 5;
export const ISSUE_TEXT_MAX = 80;
/** 분야 태그와 요약에 있어야 하는 낱말 */
export const SECTOR_WORDS: Record<string, RegExp> = {
  "AI 및 반도체": /반도체|메모리|파운드리|칩/,
  "AI 및 소프트웨어": /AI|인공지능|소프트웨어|클라우드|플랫폼/,
  "방산 및 우주항공": /방산|방위|우주|항공|위성/,
  "자율주행 및 모빌리티": /자율주행|전기차|자동차|모빌리티|로보택시/,
};
export const companyTags = (): string[] => [...new Set(Object.entries(STOCK_META).filter(([, m]) => !m.etf).map(([k]) => DISPLAY_ALIAS[k] ?? tickerName(k)))];
const SENSITIVE = /선거|대통령|정당|국회|정부|전쟁|공습|군사|사망|사고|재난|지진|화재|테러|시위|파업|범죄|수사|재판|소송|탄핵|제재/;
const FORECAST = /전망|예상|예측|기대|가능성|우려|것으로|할\s?것|될\s?것|보인다|수혜|호재|악재|추진할|예정/;
const PRICE = /주가|가격|급등|급락|상승|하락|올랐|내렸|수익률|시세|목표가|시가총액|매수|매도/;
const PAST = /(?:았|었|였|했|됐|렸|혔|겼|냈|왔|갔|랐|웠|켰|섰)(?:어요|다고 해요)\.?$/;

export function checkIssueText(t: string): boolean {
  return !!t && [...t].length <= ISSUE_TEXT_MAX && PAST.test(t) && !/[\d%]/.test(t) && !SENSITIVE.test(t) && !FORECAST.test(t) && !PRICE.test(t) && !predictMatch(t);
}
const squash = (s: string) => s.replace(/[\s*`"'.]/g, "");
const ymd = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
const DOMAIN = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i; // eslint-disable-line security/detect-unsafe-regex -- 짧은 그라운딩 제목에만 적용

/** 응답 한 줄 `날짜|대상,대상|요약` — 근거 구간이 겹치는 출처가 없으면 버린다 */
export function parseIssues(g: Grounded, now: number, dropped: (why: string, line: string) => void = () => {}, links?: Map<string, string>): Issue[] {
  const ok = new Set([ymd(now), ymd(now - 86_400_000)]);
  const companies = new Set(companyTags());
  const out: Issue[] = [];
  for (const line of g.text.split("\n")) {
    const [date, tagPart, ...rest] = line.replace(/^[\s*\-•]+/, "").split("|").map((x) => x.trim());
    const text = rest.join("|").replace(/\s*\[[\d,\s]+\]/g, "").trim();
    if (!line.trim()) continue;
    if (!text) { dropped("format", line); continue; }
    if (!ok.has(date)) { dropped("date", line); continue; }
    if (!checkIssueText(text)) { dropped("text", line); continue; }
    const tags = (tagPart ?? "").split(",").map((x) => x.trim()).filter((x) => (companies.has(x) ? text.includes(x) : !!SECTOR_WORDS[x]?.test(text)));
    if (!tags.length) { dropped("tag", line); continue; }
    const key = squash(text).slice(0, 14);
    const sup = g.supports.find((s) => { const a = squash(s.text); return a.includes(key) || (a.length >= 14 && squash(text).includes(a.slice(0, 14))); });
    const src = sup?.chunks.map((i) => g.chunks[i]?.title ?? "").find((x) => DOMAIN.test(x));
    if (!src) { dropped("src", `${g.chunks.length}/${g.supports.length} ${line}`); continue; }
    if (out.some((o) => o.text === text)) continue;
    const uri = sup?.chunks.map((n) => g.chunks[n]?.uri).find(Boolean);
    if (uri) links?.set(text, uri);
    out.push({ text, src: src.replace(/^www\./, ""), date, tags });
    if (out.length >= ISSUE_MAX) break;
  }
  return out;
}

/** 근거 기사의 발행일(KST) — 모델이 적은 날짜는 믿지 않는다. 그라운딩 링크만 열고, 날짜 표기가 없으면 null */
export type Published = (uri: string) => Promise<string | null>;
const GROUND_HOST = "vertexaisearch.cloud.google.com";
// eslint-disable-next-line security/detect-unsafe-regex -- 길이 상한 있는 고정 패턴, 입력 300KB 상한
const PUB_META = /(?:article:published_time|datePublished|article_date_original|og:regDate|pubdate)["']?[^>]{0,40}?(?:content=|:\s*)["'](\d{4})[-./]?(\d{2})[-./]?(\d{2})(T[\d:.+\-Z]+)?/i;
export function publishedFromHtml(html: string): string | null {
  const m = PUB_META.exec(html);
  if (!m) return null;
  const [, y, mo, d, time] = m;
  const ms = time && /(?:Z|[+-]\d{2}:?\d{2})$/.test(time) ? Date.parse(`${y}-${mo}-${d}${time}`) : NaN;
  return Number.isFinite(ms) ? ymd(ms) : `${y}-${mo}-${d}`;
}
export const fetchPublished: Published = async (uri) => {
  try {
    const u = new URL(uri);
    if (u.protocol !== "https:" || u.hostname !== GROUND_HOST) return null;
    const res = await fetch(uri, { redirect: "follow", signal: AbortSignal.timeout(4_000), headers: { accept: "text/html" } });
    if (!res.ok || !res.url.startsWith("https://") || !res.body) return null;
    const reader = res.body.getReader(), dec = new TextDecoder();
    let html = "";
    while (html.length < 300_000) { const { done, value } = await reader.read(); if (done) break; html += dec.decode(value, { stream: true }); }
    await reader.cancel().catch(() => {});
    return publishedFromHtml(html);
  } catch { return null; }
};
/** 발행일이 오늘·어제로 확인된 것만(표시 날짜도 확인값으로) */
export async function verifyIssues(list: Issue[], links: Map<string, string>, published: Published, now: number, dropped: (why: string, line: string) => void = () => {}): Promise<Issue[]> {
  const ok = new Set([ymd(now), ymd(now - 86_400_000)]);
  const dates = await Promise.all(list.map((x) => { const uri = links.get(x.text); return uri ? published(uri) : Promise.resolve(null); }));
  return list.flatMap((x, n) => {
    const d = dates[n];
    if (d && ok.has(d)) return [{ ...x, date: d }];
    dropped("pub", `${d ?? "미확인"} ${x.src} ${x.text}`);
    return [];
  });
}

export function issuePrompt(now: number): string {
  return [
    `오늘은 ${ymd(now)}(한국 시간)입니다. Google 검색으로 오늘 또는 어제 보도된 국제 경제·산업·기업 뉴스를 최대 ${ISSUE_MAX}건 찾으세요.`,
    `대상(이 중 하나와 관련된 것만): ${[...companyTags(), ...Object.keys(SECTOR_WORDS)].join(", ")}`,
    "한 건은 한 줄, 형식은 `YYYY-MM-DD|대상|요약`. 날짜는 보도 날짜, 대상은 위 목록의 표기 그대로.",
    "요약은 한국어 과거형 한 문장(70자 이하, '~했어요'로 끝남). 일어난 사실만 쓰세요. 대상이 회사면 요약 문장에 그 회사 이름을 목록 표기 그대로 주어로 넣고, 분야면 분야 낱말(반도체·AI·방산·우주·자율주행 등)을 넣으세요. 가능하면 서로 다른 대상으로 3건 이상 찾으세요.",
    "숫자·금액·퍼센트·주가·전망·평가·권유는 쓰지 마세요. 정치·선거·전쟁·사고·재난·범죄·소송 소식은 빼세요.",
    "검색으로 확인하지 못한 것은 쓰지 말고, 다른 설명 없이 해당 줄만 출력하세요.",
  ].join("\n");
}

/** 구성에 맞는 이슈 1건 — 종목 태그 우선, 없으면 분야 합계 */
export function matchIssue(issues: Issue[], items: { name: string; sector: string; pct: number }[]): { issue: Issue; subj: string; pct: number; single: boolean } | undefined {
  for (const issue of issues) {
    const it = items.find((i) => issue.tags.includes(i.name));
    if (it) return { issue, subj: it.name, pct: it.pct, single: true };
  }
  for (const issue of issues) {
    for (const tag of issue.tags) {
      const pct = items.filter((i) => i.sector === tag).reduce((s, i) => s + i.pct, 0);
      if (pct > 0) return { issue, subj: `${tag} 분야`, pct, single: false };
    }
  }
  return undefined;
}

// 모델의 느낌 한 문장 검사 — 사실 추가·전망·평가·권유·행동 계획 0
const FEEL_MARK = /저|제\s|궁금|생각|살펴|신경|지켜|눈[이에]|마음|보게|싶|[?？]/;
const REACTION_BAN = /오를|내릴|올라|내려|떨어|반등|좋[아은을]|나쁘|기회|위험|사세요|파세요|담아야|늘려|줄여|늘릴|줄일|더\s?담|살까|팔까|사야|팔아|추천|더라고|던데|습니다|합니다/;
// 비중·숫자는 코드 문장이 말한다
const NO_SHARE = /비중|비율|퍼센트|프로\b|뼛|잘나가|잘\s?나가|대단|[일이삼사오육칠팔구]십/;
const FACT_ADD = /발표|출시|인수|합병|계약|수주|실적|매출|이익|증가|감소|확대|축소|규제|관세|금리|환율|공장|투자/;
export function checkReaction(t: string, issueText: string): boolean {
  const s = t.trim();
  if (!s || [...s].length > 60 || (s.match(/[.?!？](?=\s|$)/g)?.length ?? 0) > 1 || /\d|%/.test(s)) return false;
  if (!FEEL_MARK.test(s) || NO_SHARE.test(s) || !/(?:요|까|죠)[.?!？]?$/.test(s) || REACTION_BAN.test(s) || FORECAST.test(s) || PRICE.test(s) || SENSITIVE.test(s) || predictMatch(s)) return false;
  const add = s.match(FACT_ADD)?.[0];
  if (add && !issueText.includes(add)) return false;
  return !companyTags().some((n) => s.includes(n) && !issueText.includes(n));
}
export const ISSUE_INTRO = ["이 소식을 보고 제 구성을 다시 봤어요.", "이 소식을 읽고 제 보유 구성이 떠올랐어요.", "소식을 보다가 제 구성도 한번 열어 봤어요."];
export const commentLine = (i: Issue): string => { const [, m, d] = i.date.split("-"); return `참고로 ${i.text.replace(/\.$/, "")}. (${i.src}, ${Number(m)}/${Number(d)})`; };
