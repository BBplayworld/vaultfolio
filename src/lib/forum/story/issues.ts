// 오늘의 이슈(5.280, 대표 지시 01-01) — Gemini google_search 그라운딩은 기사 주소를 찾는 데만 쓴다. 보내는 값은 코드 상수(대상 이름)와 오늘 날짜뿐(사용자 데이터 0).
// 게시하는 소식은 모델 문장이 아니라 기사 페이지의 제목(또는 설명 첫 문장) 그대로다. 발행일 오늘·어제, 주체 고유명사, 전망·평가·시세 수치·민감 소식 0. 실패하면 이슈 없이 기존 흐름.
import { STOCK_META, DISPLAY_ALIAS } from "./portfolio";
import { tickerName } from "./attach";
import { predictMatch } from "./predict-rules";

export type MacroKind = "rate" | "fx" | "cycle";
export interface Issue { text: string; src: string; date: string; tags: string[]; /** 기사 원 제목(대조용) */ title: string; /** 거시 이슈 분류 — 있으면 tags는 비고 보유 일치 대신 주제로 붙인다 */ macro?: MacroKind }
export interface Grounded { chunks: { uri?: string }[] }
export type Searcher = (prompt: string, signal?: AbortSignal) => Promise<Grounded>;
export interface Article { title: string; desc: string; date: string | null; host: string }
export type ArticleReader = (uri: string) => Promise<Article | null>;

export const ISSUE_MAX = 5;
export const ISSUE_TEXT_MAX = 80;
export const ISSUE_LINKS_MAX = 12;
/** 분야 태그 — 문장에 이 낱말이 있어야 한다 */
export const SECTOR_WORDS: Record<string, RegExp> = {
  "AI 및 반도체": /반도체|메모리|파운드리|D램|HBM/,
  "AI 및 소프트웨어": /AI|인공지능|소프트웨어|클라우드/,
  "방산 및 우주항공": /방산|방위산업|우주|항공우주|위성|전투기/,
  "자율주행 및 모빌리티": /자율주행|전기차|모빌리티|로보택시/,
};
export const companyTags = (): string[] => [...new Set(Object.entries(STOCK_META).filter(([, m]) => !m.etf).map(([k]) => DISPLAY_ALIAS[k] ?? tickerName(k)))];
const ALIAS: Record<string, RegExp> = { 알파벳: /알파벳|구글/, 마이크로소프트: /마이크로소프트|\bMS(?![A-Za-z])/ };
const named = (text: string, name: string): boolean => (ALIAS[name] ? ALIAS[name].test(text) : text.includes(name));
// 주체가 될 수 있는 회사·기관 — 이 가운데 하나도 없으면 일반론으로 보고 버린다
const OTHER_ENTITY = /TSMC|ASML|마이크론|인텔|AMD|퀄컴|브로드컴|오라클|IBM|아마존|메타|테슬라|오픈AI|앤트로픽|팔란티어|현대차|현대모비스|기아|LG|SK|삼성|네이버|카카오|한화|LIG|KAI|한국항공우주|현대로템|스페이스X|블루오리진|보잉|록히드|웨이모|모빌아이|BYD|CATL/;
export const hasSubject = (text: string): boolean => OTHER_ENTITY.test(text) || companyTags().some((n) => named(text, n));
const SENSITIVE = /선거|대통령|정당|국회|정부|전쟁|공습|군사|사망|사고|재난|지진|화재|테러|시위|파업|범죄|수사|재판|소송|탄핵|제재|해킹|유출|해고|감원|부상|숨[져진졌]|추락|붕괴|폭발|중상|경상|산재|중대재해|감전|끼임|질식|논란|갑질|횡령|배임|압수|구속|기소|적발|과징금|리콜|결함|피해|사기|비리|징계|갈등|분쟁/;
const FORECAST = /전망|예상|예측|기대|가능성|우려|것으로|할\s?것|될\s?것|보인다|수혜|호재|악재|추진할|예정|되나|할까|될까|바라본|바라봐|내다|넘본|눈앞|목표|노린다|간다|(?:올|될|할|날)\s?수(?:도|\s?있)/;
const PRICE = /주가|가격|급등|급락|상승|하락|올랐|내렸|수익률|시세|목표가|시가총액|시총|매수|매도|주식|종목|증시|투자자/;
const HYPE = /대박|폭발|충격|쇼크|질주|돌풍|훨훨|웃었|울었|[?？!！]/;
const ymd = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);

// 주가·등락률·수익률·환율 수치 — 제목에 있으면 버린다(투자 금액·연도 같은 숫자는 제목 그대로 인용)
const MARKET = /%|퍼센트|프로\s?(?:↑|↓)|환율|등락|신고가|최고가|최저가|돌파|폭등|폭락|껑충|[↑↓▲▼]/;
/** 게시해도 되는 소식 문장 */
export function checkIssueText(t: string): boolean {
  const n = [...t].length;
  return n >= 12 && n <= ISSUE_TEXT_MAX && /[가-힣]/.test(t) && !MARKET.test(t) && !SENSITIVE.test(t) && !FORECAST.test(t) && !PRICE.test(t) && !HYPE.test(t) && !predictMatch(t);
}
const ENT: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", middot: "·", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”" };
const decodeEntities = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => (e[0] === "#" ? String.fromCodePoint(Number(e[1] === "x" || e[1] === "X" ? `0x${e.slice(2)}` : e.slice(1)) || 32) : (ENT[e.toLowerCase()] ?? m)));
const oneLine = (s: string) => decodeEntities(decodeEntities(s)) /* 이중 인코딩(&amp;quot;) 대응 */.replace(/\s+/g, " ").trim();
/** 말머리·매체 이름 꼬리를 뗀 제목 */
// eslint-disable-next-line security/detect-unsafe-regex -- 고정 패턴, 입력 길이 상한
export const cleanTitle = (t: string): string => t.replace(/^(?:\s*[[【(<][^\]】)>]{0,20}[\]】)>])+/, "").split(/\s(?:\||<|-|–|—|::)\s/)[0].trim();
/** 설명 첫 문장 — '다.'로 끝난 온전한 문장만 */
// eslint-disable-next-line security/detect-unsafe-regex -- 고정 패턴, 입력 길이 상한
export const firstSentence = (d: string): string => /^.*?다\./.exec(d.replace(/^.{0,40}?(?:기자|특파원)\s?=\s?/, "").replace(/^(?:\s*[[【(][^\]】)]{0,30}[\]】)])+\s*/, ""))?.[0] ?? "";

/** 기사들 → 게시 가능한 소식(발행일 오늘·어제, 제목 먼저·아니면 설명 첫 문장 그대로) */
export function pickIssues(articles: (Article | null)[], now: number, dropped: (why: string, line: string) => void = () => {}): Issue[] {
  const ok = new Set([ymd(now), ymd(now - 86_400_000)]);
  const out: Issue[] = [];
  for (const a of articles) {
    if (!a) { dropped("fetch", "열지 못함"); continue; }
    const title = cleanTitle(a.title);
    if (!a.date || !ok.has(a.date)) { dropped("date", `${a.date ?? "미확인"} ${a.host} ${title}`); continue; }
    const text = [title, firstSentence(a.desc)].find((x) => checkIssueText(x) && hasSubject(x));
    if (!text) { dropped("text", `${a.host} ${title}`); continue; }
    const tags = [...companyTags().filter((n) => named(text, n)), ...Object.keys(SECTOR_WORDS).filter((k) => SECTOR_WORDS[k].test(text))];
    if (!tags.length) { dropped("tag", `${a.host} ${title}`); continue; }
    if (out.some((o) => o.text === text)) continue;
    out.push({ text, src: a.host, date: a.date, tags, title: a.title });
    if (out.length >= ISSUE_MAX) break;
  }
  return out;
}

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
function metaContent(html: string, key: string): string {
  const tag = (html.match(/<meta\b[^>]{0,2000}>/gi) ?? []).find((x) => x.includes(`"${key}"`) || x.includes(`'${key}'`));
  const m = tag ? /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag) : null;
  return oneLine(m?.[1] ?? m?.[2] ?? "");
}
export function articleFromHtml(html: string, host: string): Article | null {
  const title = metaContent(html, "og:title") || oneLine(/<title[^>]{0,200}>([^<]{0,400})<\/title>/i.exec(html)?.[1] ?? "");
  return title ? { title, desc: metaContent(html, "og:description") || metaContent(html, "description"), date: publishedFromHtml(html), host: host.replace(/^www\./, "") } : null;
}
/** 그라운딩 링크만 연다 */
export const fetchArticle: ArticleReader = async (uri) => {
  try {
    const u = new URL(uri);
    if (u.protocol !== "https:" || u.hostname !== GROUND_HOST) return null;
    const res = await fetch(uri, { redirect: "follow", signal: AbortSignal.timeout(4_000), headers: { accept: "text/html" } });
    if (!res.ok || !res.url.startsWith("https://") || !res.body) return null;
    const reader = res.body.getReader();
    const parts: Uint8Array[] = [];
    let size = 0;
    while (size < 400_000) { const { done, value } = await reader.read(); if (done || !value) break; parts.push(value); size += value.length; }
    await reader.cancel().catch(() => {});
    const bytes = Buffer.concat(parts);
    const charset = /charset=["']?([\w-]+)/i.exec(`${res.headers.get("content-type") ?? ""} ${bytes.subarray(0, 4_000).toString("latin1")}`)?.[1] ?? "utf-8";
    return articleFromHtml(new TextDecoder(charset).decode(bytes), new URL(res.url).hostname);
  } catch { return null; }
};

export function issuePrompt(now: number): string {
  const targets = [...companyTags(), "반도체", "AI 소프트웨어", "방산·우주항공", "자율주행·전기차"];
  return [
    `오늘은 ${ymd(now)}(한국 시간)입니다. 아래 대상마다 따로 Google 검색을 해서(예: "대상 이름 오늘 뉴스") 오늘 또는 어제 보도된 한국어 기업·산업 기사를 찾으세요.`,
    `대상: ${targets.join(", ")}`,
    "회사가 실제로 한 일(출시·계약·투자·협력·생산 등)을 다룬 기사만 고르세요. 주가·증시·전망·정치·전쟁·사고·범죄·소송 기사는 빼세요.",
    "대상마다 한 줄씩 '대상: 기사 내용' 형식으로 적으세요. 검색으로 확인하지 못한 대상은 건너뛰세요.",
  ].join("\n");
}

// ── 거시 이슈(금리·물가·고용·중앙은행·환율·유가·공급망·제재) — 원문 인용·출처·날짜·주체 필수는 같고, 전쟁·정부·제재 같은 경제 측면은 허용한다 ──
export function macroPrompt(now: number): string {
  return [
    `오늘은 ${ymd(now)}(한국 시간)입니다. 아래 주제마다 따로 Google 검색을 해서 오늘 또는 어제 보도된 한국어 경제 기사를 찾으세요.`,
    "주제: 중앙은행 기준금리 결정, 소비자물가 지표, 고용 지표, 환율 제도·외환시장, 국제 유가와 산유국 결정, 글로벌 공급망, 경제 제재·관세",
    "주제마다 검색을 한 번 이상 하고 기사 2건씩 찾으세요. 통계 기관·중앙은행이 공식 발표한 수치(기준금리, 물가·고용 지표)는 괜찮아요. 시세(주가·지수·환율·유가)와 전망치를 다룬 기사는 빼세요.",
    "발표된 지표나 결정처럼 이미 일어난 일을 다룬 기사만 고르세요. 전망·주가·증시·국내 정치·선거·전투·사상자·사고·범죄 기사는 빼세요.",
    "주제마다 한 줄씩 '주제: 기사 내용' 형식으로 적으세요. 검색으로 확인하지 못한 주제는 건너뛰세요.",
  ].join("\n");
}
/** 사상자·폭력 묘사 — 제목·설명 어디에든 있으면 기사를 버린다 */
const VIOLENCE = /사망|사상자|부상|숨[져진졌]|희생|학살|살해|참사|시신|유혈|공습|폭격|폭발|피격|테러|미사일|드론\s?공격|전사자|교전|포격|살상|붕괴|추락|사고|재난|지진|화재|전투/;
const MACRO_BAN = /선거|대통령|정당|국회|탄핵|시위|범죄|수사|재판|소송|논란|비리|횡령|압수|구속|기소/;
// 공식 발표된 지표·결정 수치(기준금리·물가·고용·수출입·관세)는 허용(팀 결정 01-01). 시장 가격(주가·지수·환율·유가 시세)·등락률·수익률·목표가·전망치는 폐기
const MACRO_MARKET = /주가|주식|종목|증시|코스피|코스닥|나스닥|다우|(?<!물가|생산|심리)지수|(?:환율|유가)[^.]{0,20}\d|원유\s?가격|배럴|휘발유|경유|금값|시세|국채|채권\s?금리|수익률|목표가|시총|시가총액|투자자|매수|매도|급등|급락|폭등|폭락|돌파|신고가|최고가|최저가|껑충|[↑↓▲▼]|\d\s?(?:포인트|선(?![가-힣]))|컨센서스|추정치/;
const MACRO_AMOUNT = /\d[\d,.]*\s?(?:조|억|만)?\s?(?:달러|원(?![가-힣])|엔(?![가-힣])|위안|유로)|\$\s?\d/;
const MACRO_RATE = /\d\s?(?:%|퍼센트|bp)/;
const TRADE_STAT = /수출|수입|무역|경상수지|GDP|국내총생산/;
const OFFICIAL_STAT = /기준금리|정책금리|물가|CPI|PPI|고용|실업|취업자|일자리|GDP|국내총생산|성장률|수출|수입|무역|경상수지|산업생산|소매판매|관세/;
/** 숫자가 공식 지표·결정 수치일 때만 — 금액은 수출입·GDP 통계만, 비율은 공식 지표 말이 함께 있을 때만 */
const officialNumberOk = (t: string): boolean => (!MACRO_AMOUNT.test(t) || TRADE_STAT.test(t)) && (!MACRO_RATE.test(t) || OFFICIAL_STAT.test(t));
// 공식 통계 이름(소비자물가·경상수지 등)은 그 자체가 주체다 — 통계 기사 제목에는 기관 이름이 없는 경우가 많다
export const MACRO_SUBJECT = /소비자물가|생산자물가|경상수지|무역수지|고용동향|산업활동동향|한국은행|한은|금통위|금융통화위원회|연준|연방준비|FOMC|ECB|유럽중앙은행|일본은행|BOJ|영란은행|인민은행|통계청|데이터처|기획재정부|재정경제부|기재부|재경부|관세청|산업(?:통상)?(?:자원)?부|고용노동부|노동부|상무부|재무부|OPEC|IMF|OECD|세계은행|WTO|한국|미국|중국|일본|유럽|EU|러시아|우크라이나|이란|이스라엘|중동|홍해|호르무즈/;
const MACRO_KINDS: [MacroKind, RegExp][] = [
  ["rate", /금리|통화정책|금통위|FOMC|중앙은행|연준/],
  ["fx", /환율|외환|원화|엔화|달러화|위안화/],
  ["cycle", /물가|CPI|고용|실업|일자리|GDP|성장률|수출|수입|무역|유가|원유|산유|공급망|제재|관세|경기|산업생산|소비/],
];
export const macroKind = (t: string): MacroKind | undefined => MACRO_KINDS.find(([, re]) => re.test(t))?.[0];
export function checkMacroText(t: string): boolean {
  const n = [...t].length;
  return n >= 12 && n <= ISSUE_TEXT_MAX && /[가-힣]/.test(t) && !MACRO_MARKET.test(t) && officialNumberOk(t) && !VIOLENCE.test(t) && !MACRO_BAN.test(t) && !FORECAST.test(t) && !HYPE.test(t) && !predictMatch(t);
}
export function pickMacroIssues(articles: (Article | null)[], now: number, dropped: (why: string, line: string) => void = () => {}): Issue[] {
  const ok = new Set([ymd(now), ymd(now - 86_400_000)]);
  const out: Issue[] = [];
  for (const a of articles) {
    if (!a) { dropped("fetch", "열지 못함"); continue; }
    const title = cleanTitle(a.title);
    if (!a.date || !ok.has(a.date)) { dropped("date", `${a.date ?? "미확인"} ${a.host} ${title}`); continue; }
    if (VIOLENCE.test(`${a.title} ${a.desc}`)) { dropped("violence", `${a.host} ${title}`); continue; }
    const text = [title, firstSentence(a.desc)].find((x) => checkMacroText(x) && MACRO_SUBJECT.test(x) && !!macroKind(x));
    if (!text) { dropped("text", `${a.host} ${title}`); continue; }
    if (out.some((i) => i.text === text)) continue;
    out.push({ text, src: a.host.replace(/^www\./, ""), date: a.date, tags: [], title, macro: macroKind(text) });
    if (out.length >= ISSUE_MAX) break;
  }
  return out;
}
/** 거시 글의 도입 — 구성 연결 문장(비중)은 이 뒤에 코드가 붙인다 */
export const MACRO_INTRO: Record<MacroKind, string> = {
  rate: "금리 소식이라 제 구성부터 다시 열어 봤어요.",
  fx: "환율 소식을 보고 제 해외 비중이 먼저 떠올랐어요.",
  cycle: "경제 지표 쪽 소식이라 제 구성을 다시 살펴봤어요.",
};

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
const REACTION_BAN = /오를|내릴|올라|내려|떨어|반등|지켜보게|좋[아은을]|나쁘|기회|위험|사세요|파세요|담아야|늘려|줄여|늘릴|줄일|더\s?담|살까|팔까|사야|팔아|추천|더라고|던데|습니다|합니다/;
// 비중·숫자는 코드 문장이 말한다
const NO_SHARE = /비중|비율|퍼센트|프로\b|뼛|잘나가|잘\s?나가|대단|[일이삼사오육칠팔구]십/;
// 느낌 문장은 궁금 어미로만 끝난다
const QUESTION_END = /궁금(?:해요|하네요)[.?？]?$/;
// 1인칭은 보유·구성을 말할 때만 — 그 밖의 '저는·제·내'(내 작업·제 회사 같은 생활 지어내기)는 폐기
// eslint-disable-next-line security/detect-unsafe-regex -- 고정 패턴, 60자 이하 문장에만 적용
const HOLD_SELF = /(?:제가|저도|저는)\s?(?:가진|담은|담고\s?있는|보유(?:한|하고\s?있는|\s?중인))|(?<![가-힣])제\s?(?:보유(?:\s?종목)?|구성)/g;
// '제가 가진·담은' 뒤에는 보유 대상(종목·회사·분야)만 — '제가 가진 소프트웨어 개발' 같은 지어내기 폐기
// eslint-disable-next-line security/detect-unsafe-regex -- 고정 패턴, 60자 이하 문장에만 적용
const HELD_NEXT = /^(?:\S+\s)?(?:종목|주식|회사|기업|분야|구성)/;
const holdsOther = (s: string): boolean => [...s.matchAll(HOLD_SELF)].some((m) => !/구성|종목/.test(m[0]) && !((rest) => HELD_NEXT.test(rest) || companyTags().some((n) => rest.startsWith(n)))(s.slice(m.index + m[0].length).trimStart()));
const SELF_WORD = /(?<![가-힣])(?:저는|저도|제가|내가|나는|저|제|내|나)(?![가-힣])/;
const NOUN_STOP = /^(?:위해|통해|대한|관련|새로|올해|내년|이번|오늘|어제|함께|지난|최초|처음|있는|없는|것을|것이)|(?:다|했|한|된|하는|해요|어요)$/;
const JOSA = /(?:에서|에게|으로|까지|부터|은|는|이|가|을|를|의|에|와|과|로|도|만)$/;
/** 기사 문장의 주체 이름·핵심 낱말 */
export function issueNouns(text: string): string[] {
  const words = (text.match(/[가-힣A-Za-z]{2,}/g) ?? []).map((w) => (w.length > 2 ? w.replace(JOSA, "") : w)).filter((w) => w.length >= 2 && !NOUN_STOP.test(w));
  return [...new Set([...companyTags().filter((n) => named(text, n)), ...words])];
}
export const ISSUE_FALLBACK = ["이 소식이 제 구성에는 어떻게 닿을지 궁금해요.", "앞으로 어떤 이야기가 더 나올지 궁금해요.", "다른 분들은 이 소식을 어떻게 보셨는지 궁금해요."];
const FEEL_HYPE = /(?<![가-힣])내\s|작업|업무|직장|차분|대상|흐름|뭉클|감동|자랑|반갑|반가|설레|뿌듯|세상|우리/;
const FACT_ADD = /발표|출시|인수|합병|계약|수주|실적|매출|이익|증가|감소|확대|축소|규제|관세|금리|환율|공장|투자/;
export function checkReaction(t: string, issueText: string): boolean {
  const s = t.trim();
  if (!s || [...s].length > 60 || (s.match(/[.?!？](?=\s|$)/g)?.length ?? 0) > 1 || /\d|%/.test(s.replace(/[A-Za-z]+\d+[A-Za-z0-9]*/g, (w) => (issueText.includes(w) ? "" : w)))) return false; // 기사에 있는 제품 이름(K9A2·HBM4)의 숫자는 이름이다
  if (NO_SHARE.test(s) || !QUESTION_END.test(s) || SELF_WORD.test(s.replace(HOLD_SELF, "")) || holdsOther(s) || !issueNouns(issueText).some((n) => s.includes(n)) || FEEL_HYPE.test(s) || REACTION_BAN.test(s) || FORECAST.test(s) || PRICE.test(s) || SENSITIVE.test(s) || predictMatch(s)) return false;
  const add = s.match(FACT_ADD)?.[0];
  if (add && !issueText.includes(add)) return false;
  return !companyTags().some((n) => s.includes(n) && !issueText.includes(n));
}
export const ISSUE_INTRO = ["이 소식을 보고 제 구성을 다시 봤어요.", "이 소식을 읽고 제 보유 구성이 떠올랐어요.", "소식을 보다가 제 구성도 한번 열어 봤어요."];
export const commentLine = (i: Issue): string => { const [, m, d] = i.date.split("-"); return `참고한 기사예요. 「${i.text.replace(/\.$/, "")}」 (${i.src}, ${Number(m)}/${Number(d)})`; };
