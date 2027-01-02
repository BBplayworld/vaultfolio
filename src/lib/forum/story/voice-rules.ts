/** AI 말투 공용 규칙 — 정기 글·첫 댓글·종합이 같은 기준을 쓰도록 한 곳에 둔다(대표 12-30: 내 자산은 1인칭 직접 서술, 글 목적은 첫 문장에). 서버 전송·저장 값 변경 0 */
import type { VoiceType } from "./compose-ai";
import { ACCOUNT_TOKENS, MENTOR_TOKENS, STRATEGY_TOKENS } from "./content-pack";
import { ETF_NAME } from "./portfolio";

/** 글 목적 4종 — 글마다 1개를 정하고 첫 문장이 그 목적을 직접 말한다 */
export type PurposeKind = "concern" | "share" | "review" | "ask";
export const PURPOSE_KINDS: readonly PurposeKind[] = ["concern", "share", "review", "ask"];

/** 유형 → 목적 (worry는 고민/질문 중 무작위, news는 소식을 계기로 한 질문) */
export function purposeKindOf(type: VoiceType, rand: () => number = Math.random): PurposeKind {
  if (type === "worry") return rand() < 0.5 ? "concern" : "ask";
  if (type === "opinion") return "share";
  if (type === "check") return "review";
  return "ask";
}

/** 프롬프트에 넣는 목적별 지시(첫 문장 표현 예시는 한 가지일 뿐 베끼지 않기) */
export const PURPOSE_RULE: Record<PurposeKind, string> = {
  concern: "고민: 첫 문장에서 '비중 때문에 고민이에요'처럼 걱정되는 점을 직접 말하고, 마지막은 걱정을 한 번 더 말하거나 물음으로 끝내세요.",
  share: "공유: 첫 문장에서 '제 포트폴리오 공유해요'처럼 보여 주려는 글임을 직접 말하고('공유해요'·'소개해요' 중 하나를 쓰고 '올려 봐요'·'적어 봐요'는 쓰지 않기), 간단히 소개한 뒤 가볍게 끝내세요(물음은 있어도 없어도 됩니다).",
  review: "점검: 첫 문장에서 '구성 점검해 봤어요'처럼 점검했다고 직접 말하고, 마지막 문장은 점검해 보니 어떤지 결과를 한 줄로 말하세요(물음 없이).",
  ask: "질문: 첫 문장에서 '비율에 대해 궁금한 게 있어요'처럼(‘비율이 궁금한 게 있어요’는 어색해요) 묻고 싶은 것이 있다고 직접 말하고, 마지막 문장은 반드시 물음(?)으로 끝내세요.",
};

/** 첫 문장의 목적 표지 */
const MARKERS: Record<PurposeKind, RegExp> = {
  concern: /고민|걱정|신경\s?쓰|마음에\s?걸|망설|헷갈|부담|불안|치우친|막막|답답|걸려|걸리|쏠[려린]|몰려/,
  share: /공유|소개|보여\s?드|보여\s?주|기록|이런\s?구성|이렇게\s?(?:담|구성|들고|가지|두)|정리해\s?(?:봤|보|둘|뒀)/,
  review: /점검|돌아봤|돌아보|훑|확인|살펴|다시\s?(?:봤|보)|쭉\s?봤|정리해\s?봤|들여다|체크|짚어|복기/,
  ask: /궁금|물어|질문|여쭤|알려|묻고|어떻게|의견|어떠|어때/,
};
/** 글 쓰는 행위를 말하는 메타 도입('글을 쓰게 되었어요'·'글을 올려요'·'적어 봐요') — 바로 목적(고민이에요/공유해요)으로 시작한다 */
export const META_RE = /글을\s?(?:쓰|써|씁|적|올리|남기)|글(?:도)?\s?써\s?(?:봐|봤|볼|보)|쓰게\s?(?:되|됐)|적어\s?(?:보|봐|볼게)|올려요|올립니다|올릴게|남겨요|남깁니다|게시/;
export const firstSentenceOk = (kind: PurposeKind, first: string): boolean => MARKERS[kind].test(first) || (kind === "ask" && /[?？]\s*$/.test(first));

/** 사실 문장(비중·보유·구성 서술) 판별 — % 숫자·구성 말·종목 이름이 든 문장 */
const FACT_WORDS = /\d+\s?%|비중|분야|ETF|해외|국내|지수|개별|종목|몰려|쏠려|몰렸|차지|섞여|담고/;
/** 제3자 관찰 화법 — 내 자산을 남 얘기하듯 말하는 어미 */
const OBS_END = /확인되네요|담았네요|골랐네요|채웠네요|두었네요|들어\s?있어요|들어\s?있네요|더라고요|던데요|나와\s?있네요|차지하고\s?있더라|로\s?보이네요|게\s?되더라고요|더라구요|더라니까요|보이더라/;
/** 사실 문장 종결의 관찰형 — '-네요'는 감정·생각 서술어(궁금하네요·신경 쓰이네요)에만 허용 */
const OBS_FINAL = /(?:네요|네용|나타났어요|나타났네요|나타났습니다|들어차\s?\S*|들어찼\S*|잡혀\s?있\S*|자리\s?잡\S*)$/;
const EMOTION_NE = /(?:궁금하|궁금해지|고민되|고민이 되|신경 쓰이|신경이 쓰이|걱정되|걱정이 되|망설여지|헷갈리|부담되|부담이 되|불안하|막막하|답답하|아쉽|모르겠|걸리|쓰이)\S{0,2}네요$/;
/** 강조형 '30%나'·'35%나' */
const NA_EMPH = /\d+\s?%나(?![가-힣])/;
export function obsHit(sentence: string, names: string[]): string | null {
  const factual = FACT_WORDS.test(sentence) || names.some((n) => n && sentence.includes(n));
  if (!factual) return null;
  const t = sentence.trim().replace(/[.!?？\s]+$/, "");
  if (OBS_FINAL.test(t) && !EMOTION_NE.test(t)) return t.match(OBS_FINAL)?.[0] ?? "관찰형"; // 사실 문장의 '-네요/-나타났어요/-들어차/-잡혀 있/-자리 잡'은 남 얘기 — 직접형(~예요·담고 있어요·넣었어요)으로
  return sentence.match(NA_EMPH)?.[0] ?? sentence.match(OBS_END)?.[0] ?? null;
}

/** 1인칭은 '제'(내 포트폴리오·내가 금지) — 해요체와 어울리지 않는다 */
export const NAE_RE = /(?<![가-힣])내\s?(?:포트폴리오|구성|자산|비중|가\s)/;
/** 한 문장에 연결어미 '라서/이라'가 2번 이상이면 어색(예: '30%라서 몰린 느낌이라') */
export const connDouble = (sentence: string): boolean => (sentence.match(/라서|이라(?=\s|$)|[0-9%]라(?=\s)/g) ?? []).length >= 2;

/** 고민·질문 글의 대상 말 묶음 — 첫 문장의 고민 대상과 마지막 물음 대상이 같아야 한다 */
const GROUPS: [string, string[]][] = [
  ["해외", ["해외", "달러", "환율"]], ["환율", ["해외", "달러", "환율"]], ["달러", ["해외", "달러", "환율"]],
  ["국내", ["국내", "코스피"]], ["지수", ["지수", "ETF"]], ["ETF", ["지수", "ETF"]], ["개별", ["개별", "종목"]], ["분야", ["분야"]], ["배당", ["배당"]],
];
export function targetTokens(first: string, names: string[]): string[] {
  const out = new Set<string>();
  for (const n of names) if (n && first.includes(n)) { out.add(n); out.add("종목"); }
  for (const [k, g] of GROUPS) if (first.includes(k)) for (const x of g) out.add(x);
  return [...out];
}
/** 문장이 가리키는 지점 — 종목·상품 이름과 분야를 먼저 가려 읽고, 남은 글에서 묶음 말(국내·해외·지수·ETF·배당)을 찾는다 */
export function pointsIn(sentence: string, names: string[], sectors: string[] = []): string[] {
  const out = new Set<string>();
  let s = sentence;
  const take = (word: string, point: string) => { if (word && s.includes(word)) { out.add(point); s = s.split(word).join("○"); } };
  // 이름은 'ETF'를 뗀 짧은 형태('코스피200')도 같은 지점
  for (const [w, p] of names.flatMap((n) => [[n, n], [n.replace(/\s?ETF$|^(?:TIGER|KODEX)\s(?!\d+$)/, ""), n]]).sort((a, b) => b[0].length - a[0].length)) take(w, `n:${p}`);
  for (const x of sectors) {
    if (x === "ETF/펀드") continue;
    const short = x.replace(/^AI 및 /, "");
    for (const w of [x, `AI·${short}`, x.replace(/ 및 /g, "·"), short]) take(w, `s:${x}`);
  }
  for (const [g, re] of [["국내", /국내|코스피/], ["해외", /해외|달러|환율|환전|미국/], ["지수", /지수\s?(?:상품|추종|펀드|ETF)|(?<![가-힣])지수/], ["ETF", /ETF/], ["배당", /배당/], ["커버드콜", /커버드콜/]] as const) if (re.test(s)) out.add(`g:${g}`);
  return [...out];
}
const INDEX_NAME = /S&P\s?500|나스닥\s?100|코스피\s?200|KODEX\s?200/;
const covers = (anchors: string[], p: string, grouped: boolean): boolean => {
  if (anchors.includes(p)) return true;
  if (!p.startsWith("g:") || grouped) return false; // '국내 쪽'·'지수 상품 쪽' 같은 묶음 말은 그 묶음의 %가 있어야 한다
  const g = p.slice(2);
  if (g === "국내" || g === "해외") return false;
  const nameHas = anchors.some((a) => a.startsWith("n:") && (a.includes(g) || (g === "지수" && INDEX_NAME.test(a)) || (g === "ETF" && ETF_NAME.test(a.slice(2)))));
  return nameHas || (g === "ETF" && anchors.includes("g:지수"));
};
/** 대상 일치(5.280 하드) — 물음·고민 문장이 가리키는 지점이 사실(%)·계좌 문장의 대상에 하나도 없으면 그 문장을 돌려준다. 대상 없는 일반 물음은 허용 */
export function targetMismatch(sentences: string[], names: string[], sectors: string[] = []): string | null {
  const isFact = (x: string) => /\d+\s?%/.test(x) || (ACCOUNT_TOKENS.some((t) => x.includes(t)) && /넣[었어]/.test(x));
  const anchors = sentences.filter(isFact).flatMap((x) => pointsIn(x, names, sectors));
  if (!anchors.length) return null; // 사실 대상이 없는 글(답글 등)은 검사하지 않는다
  for (const x of sentences) {
    if (isFact(x) || !/[?？]\s*$|궁금|고민|걱정|신경|헷갈/.test(x)) continue;
    const pts = pointsIn(x, names, sectors);
    const grouped = /(?:국내|해외|지수\s?상품|ETF)\s?(?:쪽|합계|전체)/.test(x);
    if (pts.length && !pts.some((p) => covers(anchors, p, grouped))) return x;
  }
  return null;
}
/** 이유가 말하는 대상 종류 — index: 시장 전체·지수, broad: 여러 곳 분산, single: 아는 회사 */
export type ReasonKind = "index" | "broad" | "single";
const REASON_KIND: [ReasonKind, RegExp][] = [
  ["index", /보글|스웬슨|시장\s?전체/],
  ["broad", /노르웨이|국민연금|달리오|여러\s?나라|전\s?세계|한\s?나라에만|국내와\s?해외를\s?(?:같이|함께)|덜\s?엮인/],
  ["single", /린치|아는\s?(?:회사|기업|사업|곳)|익숙한\s?(?:곳|회사)|설명할\s?수\s?있는\s?(?:회사|곳)/],
];
type SubjKind = "index" | "broad" | "other-etf" | "single" | "sector";
const subjKinds = (points: string[]): SubjKind[] => points.map((p): SubjKind => {
  if (p === "g:지수") return "index";
  if (p === "g:해외" || p === "g:국내" || p === "g:ETF") return "broad";
  if (p.startsWith("s:")) return "sector";
  if (p.startsWith("g:")) return "other-etf";
  return INDEX_NAME.test(p) ? "index" : ETF_NAME.test(p.slice(2)) ? "other-etf" : "single";
});
/** 이유-사실 불일치(하드) — '시장 전체'를 말하며 개별 종목 %를 대거나, '아는 회사'를 말하며 ETF %를 대는 글. 불일치한 이유 문장을 돌려준다 */
export function reasonMismatch(sentences: string[], names: string[], sectors: string[] = []): string | null {
  const facts = sentences.filter((x) => /\d+\s?%/.test(x)).flatMap((x) => subjKinds(pointsIn(x, names, sectors)));
  if (!facts.length) return null;
  for (const x of sentences) {
    if (/\d+\s?%|[?？]\s*$|궁금/.test(x)) continue;
    for (const [kind, re] of REASON_KIND) {
      if (!re.test(x) || (kind === "single" && /지수|ETF/.test(x))) continue; // '지수 ETF 중심·나머지는 아는 회사'는 지수 이유
      const ok = kind === "single" ? facts.every((f) => f === "single" || f === "sector" || f === "broad") && !facts.includes("broad") : facts.every((f) => f === "index" || f === "broad");
      if (!ok) return x;
    }
  }
  return null;
}
/** 분야 카드(도담) — 사실이 분야·ETF뿐이라 '회사'·'아는 곳' 이유는 맞지 않는다 */
export function sectorReasonMismatch(sentences: string[]): string | null {
  if (!sentences.some((x) => /\d+\s?%/.test(x))) return null;
  return sentences.find((x) => !/\d+\s?%|[?？]\s*$|궁금/.test(x) && /린치|회사|기업|아는\s?곳|익숙한\s?곳|설명할\s?수\s?있는/.test(x)) ?? null;
}
/** 첫 문장 틀 — 같은 날 글끼리 겹치지 않게 비교한다 */
export function openingFrame(first: string, names: string[] = []): string {
  const marker = first.match(/궁금|여쭤|물어|공유|소개|점검|고민|걱정|훑|돌아/)?.[0];
  if (marker) return marker;
  return names.reduce((acc, n) => (n ? acc.split(n).join("") : acc), first).replace(/[\s.,!?？]/g, "");
}
/** 같은 이름이 3번 이상 나오면 두 번째부터 짧은 호칭으로 — 사실(%)·계좌 문장은 그대로 둔다 */
export function shortenRepeats(text: string, names: string[]): string {
  const parts = text.match(/[^.?!？]+[.?!？]*\s*/g);
  if (!parts) return text;
  for (const name of [...names].filter(Boolean).sort((a, b) => b.length - a.length)) {
    if (parts.join("").split(name).length - 1 < 3) continue;
    let seen = false;
    const short = / 쪽$/.test(name) ? "이 비중" : ETF_NAME.test(name) ? "이 ETF" : "이 종목";
    const batchim = short !== "이 ETF";
    for (let i = 0; i < parts.length; i++) {
      const fact = /\d+\s?%/.test(parts[i]) || (ACCOUNT_TOKENS.some((t) => parts[i].includes(t)) && /넣[었어]/.test(parts[i]));
      const bits = parts[i].split(name);
      if (bits.length < 2) continue;
      let out = bits[0];
      for (let k = 1; k < bits.length; k++) {
        let rest = bits[k];
        if (!seen || fact) { out += name + rest; seen = true; continue; }
        const weight = rest.match(/^[ 의]{0,3}(?=비중|비율)/);
        if (weight) { out += "이 " + rest.slice(weight[0].length); continue; }
        rest = rest.replace(/^(은|는|을|를|이|가)(?![가-힣])/, (j) => (/[은는]/.test(j) ? (batchim ? "은" : "는") : /[을를]/.test(j) ? (batchim ? "을" : "를") : batchim ? "이" : "가"));
        out += short + rest;
      }
      parts[i] = out;
    }
  }
  return parts.join("").trim().replace(/이 (?:종목|ETF)(?:의)? (?=이 비중)/g, ""); // '이 종목 이 비중' → '이 비중'
}
/** 물음·후속 문장의 짧은 지시어('이 비중'·'그 분야'·'한 종목에 30%') — 앞 문장 대상을 가리키는 말로 인정 */
export const DEICTIC = /이\s?ETF|이\s?종목|이\s?비중|그\s?비중|이\s?분야|그\s?분야|이\s?쪽|그\s?쪽|이\s?구성|그\s?구성|한\s?종목|이\s?정도|\d+\s?%/;
/** 한 글 안에서 6자 이상(공백 제외) 같은 구절이 2번 나오면 true — 이름은 ○로 가려 1회 재언급은 허용 */
export function hasRep(maskedText: string): string | null {
  const t = maskedText.replace(/[\s.,!?？]/g, "");
  for (let i = 0; i + 6 <= t.length; i++) { const g = t.slice(i, i + 6); if (t.indexOf(g, i + 6) >= 0 && !/^[○\d%]+$/.test(g)) return g; }
  return null;
}
/** 구체 대상 없이 느낌만 말하는 문장 판별용 */
const FEEL_ONLY = /신경\s?쓰|걸려|걸리|무거|부담|불안|헷갈|막막|답답/;
const CONCRETE_TOKEN = /\d+\s?(?:%|년|개월)|분야|국내|해외|지수|개별|ETF|종목|배당|환율|비중|처음/;
export const vagueFeel = (sentence: string, names: string[]): boolean => FEEL_ONLY.test(sentence) && !CONCRETE_TOKEN.test(sentence) && !names.some((n) => n && sentence.includes(n));

/** 목적에 맞는 마무리인지 — 못 맞추면 사유 코드 */
export function endingCheck(kind: PurposeKind, sentences: string[], text: string, names: string[] = [], needPct = false): string | null {
  const last = sentences[sentences.length - 1] ?? "";
  const asks = /[?？]\s*$/.test(text);
  if ((kind === "concern" || kind === "ask") && sentences.length > 1) { // 고민 대상 = 마지막(물음) 대상
    const toks = targetTokens(sentences[0], names);
    if (toks.length && !toks.some((t) => last.includes(t)) && !DEICTIC.test(last)) return "pend";
  }
  if ((kind === "concern" || kind === "ask") && needPct && asks && (names.some((n) => n && last.includes(n)) || /비중|비율/.test(last)) && !/\d+\s?%/.test(text)) return "pend"; // 비중을 묻는 글은 그 %를 본문에 한 번 밝힌다
  if (kind === "ask") return asks ? null : "pend";
  if (kind === "concern") return asks || /고민|걱정|신경|걸려|걸리|부담|불안|헷갈|망설|모르겠|어려|무거|같아요|싶어요/.test(last) ? null : "pend";
  if (kind === "review" && needPct && !/\d+\s?%/.test(last)) return "pend"; // 점검 글 끝은 '무엇이 몇 %로 어떻다' 구체 결과
  if (kind === "review") return asks || !/\d+\s?%|분야|국내|해외|지수|개별|비중|벗어|그대로|비슷|맞|많|적|크|작|높|낮|괜찮/.test(last) ? "pend" : null;
  return sentences.length > 4 ? "pend" : null; // share: 간단한 소개(4문장 이내 — 코드가 만든 사실 문장 포함), 물음은 선택
}

/** AI가 쓰는 모든 글(정기 글·첫 댓글·종합)이 함께 따르는 말투 규칙 문구 — 프롬프트 공용(검증은 voice-check가 같은 코드로 한다) */
export const SPEECH_COMMON: string[] = [
  "- 말투: 실제 사람이 게시판에 쓰는 구어체(~예요·~네요·~거든요·~싶어요). 문장은 짧게(40자 안팎, 60자 넘지 않게), 1~4문장. 합니다·입니다 같은 문어체와 보고서 투는 쓰지 마세요. 같은 끝맺음·첫 어절을 반복하지 마세요.",
  "- 1인칭은 '제'·'저는'으로 쓰세요('내 포트폴리오'·'내가' 금지). 내 이야기는 '35%예요'처럼 직접 말하고 '~더라고요'·'~나와 있네요'·'~로 보이네요'·'30%나' 같은 남 얘기 화법은 비중·구성 문장에 쓰지 마세요.",
  "- 한 문장에 '~라서 ~라' 같은 연결어미를 두 번 쓰지 말고, 같은 구절·같은 % 숫자를 한 글에서 두 번 쓰지 마세요. '눈에 밟혀요'·'명확해졌어요'·'한눈에 들어와요'·'마음이 묶이다' 같은 표현은 쓰지 마세요.",
  "- 사고파는 권유·행동 계획·앞날 예측·좋다/싸다 같은 평가는 쓰지 마세요. 다른 사람의 자산이나 선택을 평가하거나 권하지 마세요.",
];

// ── 내용 보강(계좌·전략·대가) 검사 — 권유·수치·상품 홍보·권위 단정 금지(자료집 6절) ──
const BRAND_RE = /KODEX|TIGER|HANARO|RISE|ARIRANG|KBSTAR|SCHD|QQQ|VOO|SPY|JEPI|JEPQ|TLT|SOXX|뱅가드|블랙록|미래에셋|삼성자산|한국투자|키움|한화자산|신한자산|토스|키움증권|키움|나무증권|NH투자/i;
const FIGURE_RE = /일정한\s?분배|꾸준한\s?분배|분배금이?\s?(?:일정|꾸준)|세율|공제|분배율|배당률|수익률|비과세|분리과세|과세표준|납입\s?한도|수수료율/;
const SAFE_RE = /안전|안정적으로|방어|손해\s?볼\s?일|확실히\s?벌/;
const REC_RE = /추천|꼭\s|유리|이득|낫[다겠]|나아요|나은\s?선택/;
const AUTH_CONCLUDE = /했으니|하니까|그러니|맞다|맞아요|맞겠|틀림없|검증|증명|보장/;
const DISCLOSE_RE = /공시|13F|샀대|샀다는|샀다고|매수했|담았대|사들였/;
const ABSENT_RE = /채권|국채|현금|리츠|원자재|골드|금\s?ETF|금\s?현물/;
export function contentCheck(text: string, sentences: string[], allow?: { account: string[]; strategy: string[]; mentor: string[]; /** 이미 입력 글에 나와 있어 말해도 되는 자산 유형 낱말(답글용) */ free?: string[] }): { code: string; hit: string } | null {
  const b = text.match(BRAND_RE)?.[0]; if (b) return { code: "brand", hit: b };
  const f = text.match(FIGURE_RE)?.[0]; if (f) return { code: "figure", hit: f };
  const sf = text.match(SAFE_RE)?.[0]; if (sf) return { code: "safe", hit: sf };
  const rc = text.match(REC_RE)?.[0]; if (rc) return { code: "rec", hit: rc };
  const found = (list: readonly string[]) => list.filter((t) => text.includes(t));
  const acc = found(ACCOUNT_TOKENS), str = found(STRATEGY_TOKENS), men = [...new Set(found(MENTOR_TOKENS).map((t) => (t === "예일" ? "스웬슨" : t)))];
  if (acc.length > 1 || str.length > 1 || men.length > 1) return { code: "multi", hit: [...acc, ...str, ...men].join(",").slice(0, 24) }; // 글 1개당 계좌1·전략1·대가1
  if (allow) {
    // 카드에 없는 자산 유형(채권·현금·리츠·원자재·금)과, 고른 전략이 아닌 '배당' 언급은 글과 카드가 어긋난다
    const abs = text.match(ABSENT_RE)?.[0];
    const ab = (abs && !allow.free?.some((f) => abs.includes(f) || f.includes(abs)) ? abs : undefined) ?? (!allow.strategy.some((t) => t.includes("배당")) && !allow.free?.includes("배당") ? text.match(/배당/)?.[0] : undefined);
    if (ab) return { code: "absent", hit: ab };
    const bad = [...acc.filter((t) => !allow.account.includes(t)), ...str.filter((t) => !allow.strategy.includes(t)), ...men.filter((t) => !allow.mentor.some((a) => a === t || (t === "스웬슨" && a === "예일")))];
    if (bad.length) return { code: "scope", hit: bad[0] };
  }
  if (men.length) {
    const i = sentences.findIndex((s) => MENTOR_TOKENS.some((t) => s.includes(t)));
    if (DISCLOSE_RE.test(text)) return { code: "disclose", hit: text.match(DISCLOSE_RE)?.[0] ?? "" };
    if (AUTH_CONCLUDE.test(sentences[i] ?? "")) return { code: "auth", hit: (sentences[i] ?? "").slice(0, 24) }; // '버핏이 했으니 맞다' 같은 권위 단정
    if (!sentences.slice(i).some((s) => /(?<![가-힣])(?:제|저는|저도|저의)|\d+%|구성|포트폴리오/.test(s))) return { code: "auth", hit: "no-mine" }; // 인용 뒤에는 내 고민·차이로 돌아온다
  }
  return null;
}
