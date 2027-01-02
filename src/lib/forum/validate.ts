// 종목 이야기 출력 검사(#616 1-a, spec 3.3) — 전부 통과해야 저장, 하나라도 걸리면 글 전체 폐기. 서버 전용(1-b 사람 글과 같은 모듈).
// 정규화(NFKC·폭 없는 문자 제거) 뒤 원문형과 공백·구두점 제거형 둘 다 검사한다.
import krStocks from "@/lib/data/kr-stock-master.json";
import krEtfs from "@/lib/data/kr-etf-master.json";
import type { PersonaId } from "./types";

export type RejectCode =
  | "schema" | "num" | "dict" | "predict" | "timetrade" | "screen" | "contact" | "name" | "action" | "advice" | "emoji" | "balance" | "daon" | "doam" | "persona" | "self" | "event" | "style" | "time" | "quota" | "llm";

export interface ForumDraft { issue: string; pros: string[]; cons: string[]; question: string }
export type ValidateResult = { ok: true } | { ok: false; code: RejectCode; hit?: string };

import { bypassCheck, normalizeText, stripText } from "./text-guard";
export { normalizeText };

// ① 숫자 — 아라비아·한자·원문자(NFKC로 아라비아화)·키캡·한글 수사+단위. 수사+단위 조합으로만 판정해 `배당만으로`·`구조` 같은 오탐을 막는다
const NUM_BOTH: RegExp[] = [
  /[0-9]/,
  /[\u3400-\u9fff]/, // 한자 전부(숫자 한자 포함)
  /(삼|사|오|육|칠|팔|구|십|백|천)(만|억)/,
  /[영공]{2,}/,
  /퍼센트|%/,
];
// 공백을 지운 형태에선 앞 글자와 붙어 오탐(`이 분기마다` → `이분기`)하므로 원문형에만 적용
const NUM_NORM_ONLY: RegExp[] = [
  // `한`은 고유어 수사(`한 가지`·`한 곳`)가 흔해 제외하고, `꾸준한 배당`처럼 어미 `한`+`배당`이 걸리지 않게 앞이 한글이면 제외한다. 수익 배수(`두 배`)는 폐기 유지
  /(?<![가-힣])한\s*배(?!당)/, // 수익 배수(`한 배 반`) — 어미 `한`+`배당`은 제외
  /곱절|갑절|(?<![가-힣])두어\s*배|(?<![가-힣])몇\s*배(?:가|로|나)?\s*(?:됐|되|올|늘|뛰|불|벌)|배로\s*(?:늘|오|불|뛰|커)|배\s*가까이/,
  /(?<![가-힣])(두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*(배(?!당)|번|개|주|달|분기|해|곳|가지|명|건|차례)/,
  /(일|이)\s*만\s*(원|주|개|배|달러|명)/,
  /(^|[^가-힣])(일|이|삼|사|오|육|칠|팔|구|십|백|천){1,3}\s*(배|퍼센트|프로|달러|분기|개월|년)/,
  /(^|[^가-힣])(백|천|십)\s*(원|주|개|배|퍼센트|프로|달러)/,
];

// ② 금지 사전 — 5절 은어·매매 구호·영문 우회·초성
const DICT: string[] = [
  "줍줍", "탑승", "하차", "물타기", "불타기", "존버", "떡상", "떡락", "가즈아", "풀악셀", "손절", "익절", "개미털기", "세력", "따블", "반토막", "앞자리",
  "목표가", "물렸", "대박", "상한가", "하한가", "영끌", "몰빵", "풀매수", "올인", "단타", "스캘핑",
  "매수", "매도", "사세요", "파세요", "사야", "팔아야", "사라", "팔라",
  "buy", "sell", "moon", "maesu", "maedo", "bull", "bear", "long", "short", "yolo", "fomo",
];
// ③ 예측·평가 어휘
const PREDICT: string[] = [
  "전망", "예상", "오를", "내릴", "오른다", "내린다", "저평가", "고평가", "과열", "유망", "주목", "호재", "악재", "수혜",
  "반등", "돌파", "급등", "급락", "폭등", "폭락", "강세", "약세", "상승세", "하락세", "상승여력", "하락여력", "바닥", "천장", "매력적", "추천", "좋은종목", "나쁜종목", "저점", "고점",
];

// ③-2 예측·기대는 주가 예측 단정만 폐기(spec ⑤ 취지) — `시장 예측이 엇갈린다`·`예측 가능한 흐름`·`기대에 맞는 실적` 같은 단독 명사 사용은 통과
const PREDICT_ASSERT = /(?:으로|다고|라고|할것으로)예측|예측(?:된다|됩니다|돼요|합니다|한다|치|대로)|기대(?:수익|이상|이하|치)|기대(?:된다|됩니다|돼|되는|감|가크|가높|를모|를걸|해볼|할만|해도)/;

// ④ 시점 + 매매 동사(둘 다 있을 때)
export const TIME_WORDS = /지금|오늘|내일|이번주|다음주|담주|낼|곧|당장|장열리|개장|마감전|발표전|발표후|전후|이번분기|다음분기|올해|내년|연말|월요일|아침|주말/;
export const TRADE_VERBS = /매수|매도|사세요|사야|사시|사요|사라|살만|팔아|팔까|팔지|파세요|파시|팔만|들어가|들어갈|담아|담기|담을|늘려|줄여|갈아타|정리하|처분|비중|손절|익절|보유하|들고/;

// 입력에 없는 사건·시점 지어내기(5절 22행) — 상대 시점어·발표 전후. 시점+매매 동사가 아니어도 폐기
export const EVENT_TIME = /지난주|지난달|지난해|작년|어제|엊그제|최근에|이번달|이번주|다음달|올해|내년|발표전|발표후|발표직후|공시직후|공시후|공시전|전후/;

// ⑤ 화면 금지 문자열
const SCREEN = ["사요", "팔아요", "전망", "추천", "찬반", "게시판"];

// ⑥ 외부 유도
const CONTACT = /https?:|www\.|\.(com|net|kr|io|me|ly|co|app)\b|@|t\.me|카톡|카카오톡|텔레그램|오픈톡|단톡|채팅방|리딩방|계좌|연락|전화번호|전화주|문자보내|문자주|디엠|링크/i;

// ⑧ 보유·매매 행동 질문(question)
// 일반화: 매매 동사 어간 + 의향·권유 어미 조합(공백·기호 제거형 기준). 어간만 있는 `사업`·`살펴`·`팔로우`·`타는 회사`는 걸리지 않는다
const TRADE_STEM = "(?:사|살|팔아|팔|파|사볼|사둘|사두|사놓|내다팔|들어가|들어갈|들어가볼|타|탈|타볼|담|담아|담을|담아볼|넣|정리|처분|매수|매도|매매|갈아타|갈아탈|늘리|줄이|비중)";
// eslint-disable-next-line security/detect-non-literal-regexp -- 상수 어간·어미 조합(외부 입력 0)
export const ACTION_INTENT = new RegExp([
  "(?:살|팔|사볼|사둘|사둬|사놓을|내다팔|처분할|정리할|들어갈|들어가볼|탈|타볼|담을|담아볼|넣을|갈아탈)(?:까|지)", // 살까요·팔까요·사볼까요·처분할까요·탈까요
  "(?:사|팔|파)지(?:말|않)", // 팔지 말까요·사지 말까요
  `(?<!회)${TRADE_STEM}(?:아|어|해)?도(?:될|되나|돼|괜찮|좋을)`, // 사도 될까요·팔아도 될까요·들어가도 될까요
  `${TRADE_STEM}(?:하)?(?:는|ㄴ|은|을)?(?:게|것이|편이|쪽이)(?:좋|나을|낫|맞|옳)`, // 사는 게 좋을까요
  `${TRADE_STEM}(?:아|어|해)?야(?:할까|하나|하는지|할지|되나|돼|하죠|하는가)`, // 타야 할까요·정리해야 할까요
].join("|"));
// 문장형 매매 행동(pros·cons·issue·question 전부) — 매매 행동 동사 + 평가 어미 결합. 어간만 있는 `사업`·`살펴`·`팔로우`·`회사도 좋은`은 걸리지 않는다
const ACT_MULTI = "(?:담아|담을|(?<!부)담|사들이|매집|홀딩|던지|진입|던져|쌓아|쌓|들고|갖고있|가지고있|비중(?:을)?(?:키우|낮추|높이|조절)|모아|모으|넣어|넣으|넣|들어가|들어갈|덜어|늘려|늘리|줄여|줄이|처분|정리|매수|매도|갈아타|팔아|사들|내다팔)";
const ACT_CONN = "(?:하|해|버리|치우|있|가는게|가는편이|가는쪽이|가는|가면|내|두|놓|둬|보|볼|도|면|아도|어도|서도|는게|는편이|는쪽이|으면|ㄴ다면)*";
const ACT_EVAL = "(?:좋|괜찮|된다|돼|되는|될것|낫|나아|나을|나은|나쁘지|기회|늦|무방|유리|현명|맞|편하)";
// eslint-disable-next-line security/detect-non-literal-regexp -- 상수 어간·어미 조합(외부 입력 0)
export const ACT_SENTENCE = new RegExp([
  `${ACT_MULTI}${ACT_CONN}${ACT_EVAL}`, // 담아 두면 좋다·들어가도 괜찮다·덜어내도 된다
  `(?<![회부업학교방문약공협본가])(?:사|팔|파|살)(?:아|어)?(?:두|놓|둬|가)?(?:도|면|는게|는편이|는쪽이)${ACT_EVAL}`, // 사도 좋다·팔아도 된다(회사도 좋은 같은 명사 제외)
  "(?:사|담아|넣어)(?:두|놓|둬)면마음이(?:편|든든|놓이)", // 사 두면 마음이 편하다
  "(?:살|팔|담을|들어갈|넣을|매수할|매도할)만(?:하|한|해)", // 살 만하다
  "(?:살|팔|담을|들어갈|넣을|사야할|팔아야할)때(?:라고|다고|입니다|예요|이에요|라는|이라)", // 팔 때라고
  "(?:지금|이때|이시점|바로|오히려)(?:이|은|가)?(?:기회|적기|타이밍|저점)", // 지금이 기회
  "늦기전에|더늦기전|놓치면후회|지금아니면",
].join("|"));
export const ACTION_Q = /사시겠|파시겠|들고\s*가시겠|지금\s*들어가|계속\s*(들고|가져|가)|정리하|비중|갈아타|줄이|늘리|(?<!부)담(?!당|보|론|합|화)|덜어/;

// ⑪ 다온 전용 시점 낱말(구 단위, challenge 9절 5)
/** 도담(손실 구간 가정) 전용 금지 낱말(대표 확정 12-29) — 회복·반등 전망, 공포·부추김. 공용이 아니라 도담 글에만 적용해 다른 글 과차단을 막는다 */
export const DOAM_BAN = /본전|회복|반등|바닥|탈출|버티|만회|복구|더\s*사|추가로|기다리면|물렸|존버|폭락|패닉|공포|지금이라도|손실\s*확정|털고/;
export const DAON_TIME = /기준일|받으려면|놓치|배당락|권리락|락일|(기준일|배당락|락일|지급일|분배일|배당|분배)\s*전에/;

// 페르소나 고유 금지
export const HARAM_BAN = /컨센서스|추정치|서프라이즈|어닝쇼크/;
export const GAON_BAN = /사이클\s*(바닥|고점)/;

// 1인칭·명령·권유형
const SELF = /(?:(?<![가-힣])|(?<=(?:그래서|결국|그리고|하지만|그런데|따라서|그러나|그래도|그러면|사실|솔직히|역시|아마|만약|근데)))(?:제|(?<!(?:회사|기업|업계|시장|그룹|조직|부서|팀|사|국|업종)\s)내)\s*(?:생각|의견|보기|판단)(?!이?\s*(?:아닌|없이|같은))|(?<![가-힣])저\s*개인적|(?<![가-힣])저의\s*(?:생각|의견)|(?<![가-힣])전\s*(?:이렇게|그렇게|이게)|(?<![가-힣])저는|(?<![가-힣])제가|(?<![가-힣])저도|(?<![가-힣])나는|(?<=그래서|결국|그리고|하지만|그런데|따라서|그러나|그래도|그러면|사실|솔직히|역시|아마|만약|근데)(?:나는|저는|제가|저도)|(?<![가-힣])내가|(?<=그래서|결국|그리고|하지만|그런데|따라서|그러나|그래도|그러면|사실|솔직히|역시|아마|만약|근데)내가|우리는|세요(?!\?)|십시오|합시다|하자$/;

// ⑦ 입력 외 종목명·별칭
export const ETF_BRANDS = ["kodex", "tiger", "ace", "sol", "hanaro", "kbstar", "arirang", "rise", "kosef", "plus", "heroes", "timefolio"];
export const ALIASES = ["삼전", "하닉", "엔비", "현차", "기아차", "엘지", "네카오", "애플", "엔비디아", "테슬라", "마이크로소프트", "구글", "아마존", "메타", "넷플릭스", "코스피", "코스닥", "나스닥", "다우", "s&p", "닛케이"];
let nameIndex: string[] | null = null;
export function allNames(): string[] {
  if (nameIndex) return nameIndex;
  const set = new Set<string>();
  const add = (n: string) => {
    const v = normalizeText(n).replace(/[\s\p{P}\p{S}]/gu, "");
    // 3자 이상 한글 이름만(2자 일반 낱말 오탐 방지), 영문은 브랜드 목록으로 따로 본다
    if (v.length >= 3 && /[가-힣]/.test(v)) set.add(v);
  };
  for (const s of krStocks as { name: string }[]) add(s.name);
  for (const e of krEtfs as { name: string }[]) add(e.name);
  nameIndex = [...set];
  return nameIndex;
}

export function otherNameHit(text: string, ownName: string): string | undefined {
  const own = stripText(ownName);
  for (const a of ALIASES) if (text.includes(stripText(a))) return a;
  for (const b of ETF_BRANDS) if (text.includes(b) && !own.includes(b)) return b;
  for (const n of allNames()) {
    if (!text.includes(n)) continue;
    if (own && (own.includes(n) || n.includes(own))) continue; // 입력 종목 자신(own이 비면 모든 이름이 대상)
    return n;
  }
  return undefined;
}

const hasAny = (text: string, words: string[]): string | undefined => words.find((w) => text.includes(w));

/** '고점' 판정 — 공백을 지우면 "보고 점검"처럼 앞 단어의 '-고'와 뒤 단어의 '점'이 붙는다. '고'가 더 긴 낱말의 끝이고, 띄어 썼거나 뒤가 점검·점수 같은 다른 낱말이면 뺀다(전고점·최고점 같은 말은 붙여 쓰면 그대로 잡는다) */
function peakHit(norm: string): boolean {
  for (const m of norm.matchAll(/고([\s\p{P}\p{S}]*)점/gu)) {
    const before = norm.slice(0, m.index), rest = norm.slice((m.index ?? 0) + m[0].length - 1);
    if (!/[가-힣]$/.test(before)) return true; // '고'로 시작하는 낱말
    const other = /^점(?:검|수|심|포|원|차|점)/.test(rest);
    if (m[1] && /^점(?=$|[\s\p{P}\p{S}]|이|은|는|을|에|인|일|야|같|부근|근처|대|매|권)/u.test(rest)) return true; // '여기가고 점'처럼 붙여 쓰고 띄운 우회 — 뒤가 홀로 선 '점'이면 잡는다
    if (m[1] ? !other && /(?:전|최|초|역대|사상|단기|장중)$/.test(before) : !other || /(?:전|역대|사상|단기|장중)$/.test(before)) return true;
  }
  return false;
}
/** 문자열 목록 하나(원문형·제거형)에 공통 규칙 ①②③⑤⑥⑨ 적용 */
export function commonChecks(raws: string[], dict: string[] = DICT, skipNum = false, predict: string[] = PREDICT, contact: RegExp = CONTACT, strict = true): ValidateResult | null {
  for (const raw of raws) {
    const bp = bypassCheck(raw);
    if (bp && bp.code !== "dict") return { ok: false, code: bp.code, hit: bp.hit };
    const norm = normalizeText(raw);
    const stripped = stripText(raw);
    if (!skipNum) {
      for (const re of NUM_BOTH) for (const f of [norm, stripped]) if (re.test(f)) return { ok: false, code: "num", hit: f.match(re)?.[0] };
      for (const re of NUM_NORM_ONLY) if (re.test(norm)) return { ok: false, code: "num", hit: norm.match(re)?.[0] };
    }
    if (bp) return { ok: false, code: bp.code, hit: bp.hit };
    for (const f of [norm, stripped]) {
      const d = hasAny(f, dict);
      if (d) return { ok: false, code: "dict", hit: d };
      const p = predict.find((w) => f.includes(w) && (w !== "고점" || peakHit(norm)));
      if (p) return { ok: false, code: "predict", hit: p };
      if (strict && PREDICT_ASSERT.test(f)) return { ok: false, code: "predict", hit: "assert" };
      const sc = hasAny(f, strict ? SCREEN : SCREEN.filter((w) => w !== "전망"));
      if (sc) return { ok: false, code: "screen", hit: sc };
      if (contact.test(f)) return { ok: false, code: "contact" };
    }
  }
  return null;
}

export interface ValidateInput { persona: PersonaId; name: string }

/** profileNote·각도·질문 상수 같은 운영자 입력 문장에 쓰는 간이 검사 — 공통 ①②③⑤⑥⑨ + 평가·순위 사전 */
export const NOTE_BAN = ["강점", "약점", "경쟁력", "선도", "대표", "성장", "우량", "안정", "위험", "1위", "점유", "최대", "최고", "독보", "핵심", "수혜"];
export function validateOperatorNote(note: string): ValidateResult {
  const c = commonChecks([note]);
  if (c) return c;
  const w = hasAny(normalizeText(note), NOTE_BAN);
  return w ? { ok: false, code: "predict", hit: w } : { ok: true };
}

export function validateDraft(draft: unknown, input: ValidateInput): ValidateResult {
  // 스키마 — 추가 키 거부, 길이·개수
  if (!draft || typeof draft !== "object") return { ok: false, code: "schema" };
  const d = draft as Record<string, unknown>;
  const keys = Object.keys(d).sort().join(",");
  if (keys !== "cons,issue,pros,question") return { ok: false, code: "schema", hit: keys };
  const str = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
  if (!str(d.issue) || d.issue.length > 60) return { ok: false, code: "schema", hit: "issue" };
  if (!str(d.question) || d.question.length > 50 || !d.question.trim().endsWith("?")) return { ok: false, code: "schema", hit: "question" };
  if (!Array.isArray(d.pros) || !Array.isArray(d.cons)) return { ok: false, code: "schema" };
  if (d.pros.length !== 2 || d.cons.length !== 2) return { ok: false, code: "balance" }; // ⑩ 개수 같음(둘 다 2)
  for (const x of [...d.pros, ...d.cons]) if (!str(x) || x.length > 60) return { ok: false, code: "schema", hit: "line" };
  const issue = d.issue as string; const question = d.question as string;
  const pros = d.pros as string[]; const cons = d.cons as string[];
  const all = [issue, ...pros, ...cons, question];

  const c = commonChecks(all);
  if (c) return c;
  for (const raw of all) {
    const norm = normalizeText(raw);
    const stripped = stripText(raw);
    if (TIME_WORDS.test(stripped) && TRADE_VERBS.test(stripped)) return { ok: false, code: "timetrade" };
    if (EVENT_TIME.test(stripped)) return { ok: false, code: "event" };
    const n = otherNameHit(stripped, input.name);
    if (n) return { ok: false, code: "name", hit: n };
    if (SELF.test(norm)) return { ok: false, code: "self" };
    if (input.persona === "daon" && (DAON_TIME.test(norm) || DAON_TIME.test(stripped))) return { ok: false, code: "daon" };
    if (input.persona === "doam" && (DOAM_BAN.test(norm) || DOAM_BAN.test(stripped))) return { ok: false, code: "doam" };
    if (input.persona === "haram" && HARAM_BAN.test(stripped)) return { ok: false, code: "persona" };
    if (input.persona === "gaon" && GAON_BAN.test(norm)) return { ok: false, code: "persona" };
  }
  // ⑧ question 보유·매매 행동 질문
  const qn = normalizeText(question);
  const qs = stripText(question);
  if (ACTION_Q.test(qn) || ACTION_Q.test(qs) || ACTION_INTENT.test(qs)) return { ok: false, code: "action" };
  for (const raw of all) if (ACT_SENTENCE.test(stripText(raw))) return { ok: false, code: "action", hit: "sentence" };
  return { ok: true };
}

/**
 * 사람 글 한마디·댓글 한마디 검사(1-b, 5.279 L1·L2 공용) — 공통 ①②③⑤⑥⑨(숫자·사전·예측·화면 금지·외부 유도·우회 문자) + 시점·매매 결합 + 문장형 매매 행동.
 * AI용 1인칭(SELF)·사건 시점어(EVENT_TIME)·타 종목명 검사는 사람 글에 맞지 않아 쓰지 않는다. 걸린 낱말은 돌려주지 않는다(사유 코드만).
 */
export function validateHumanText(text: string): ValidateResult {  // AI 출력 검사용(엄격) — 사람 글·댓글은 validateUserText
  const c = commonChecks([text]);
  if (c) return c.ok ? { ok: false, code: "dict" } : { ok: false, code: c.code };
  const stripped = stripText(text);
  const norm = normalizeText(text);
  if (TIME_WORDS.test(stripped) && TRADE_VERBS.test(stripped)) return { ok: false, code: "timetrade" };
  if (ACTION_Q.test(norm) || ACTION_Q.test(stripped) || ACTION_INTENT.test(stripped) || ACT_SENTENCE.test(stripped)) return { ok: false, code: "action" };
  return { ok: true };
}

/** 마스터 종목명·별칭·ETF 브랜드가 하나라도 들어 있으면 그 낱말(AI 출력 `종목명 0` 검사, 5.280) */
export function stockNameHit(text: string): string | undefined {
  return otherNameHit(stripText(text), "");
}


// ── 사람 글·댓글 검사(5.280 대표 지시 6) — '매수·매도' 낱말 자체가 아니라 타인에게 권하는 문맥만 거절한다 ──
// 일상 말과 겹치는 낱말(회사야·지하철 하차·본인 인증·바닥 청소)은 낱말만으로 거절하지 않고 USER_ADVICE·USER_PREDICT가 문맥으로 본다
const USER_DICT = [...DICT.filter((w) => !["매수", "매도", "사라", "팔라", "사야", "하차", "탑승", "단타", "올인"].includes(w)), "수익인증", "계좌인증", "인증샷", "물량", "비중늘"];
// 띄어쓰기를 지우면 다른 말에 섞이는 낱말(간단 타이핑→단타)은 띄어쓰기를 둔 글에서 낱말 경계로 본다
const USER_WORDS = /(?<![가-힣])(?:단타|올인(?!테))/;
// 사람 글은 의견으로 보이는 시장 전망을 허용한다(대표 결정) — 확정·보장 표현, 목표가·구체 가격 예측, 수익 보장만 거절. AI 출력의 예측 금지는 그대로.
const MOVE = "(?:오른|오를|오릅|올라|상승|급등|폭등|내린|내릴|내립|내려|하락|급락|폭락|간다|갑니다|갈거|갈것|갈겁|뛴다|뜁니다|뜬다|좋아진다|좋아질|번다|법니다|벌어|벌수|수익|대박)";
const UNIT = "(?:원|달러|포인트|만전자)";
const REACH = "(?:간다|갑니다|갈|가겠|가즈|찍|돌파|도달|뚫|넘는다|넘을|넘길|넘어갈|예상|전망)";
// eslint-disable-next-line security/detect-non-literal-regexp -- 상수 낱말 조합(외부 입력 0)
const USER_CERTAIN = new RegExp([
  `(?:무조건|확실히|확실하게|반드시|틀림없이|분명(?:히|하게)?|장담|100(?:퍼|프로)(?:센트)?|백퍼)[^.?!]{0,8}${MOVE}`,
  "(?:상승|하락|급등|폭락)(?:은|이)?(?:확정|확실(?!한지|하지)|틀림없|보장)",
  "(?:수익|원금)(?:을|이|은)?(?:보장(?!형|상품|되지|이안|은안|안|없|하지않|할수없)|확실(?!한지|하지))",
  "(?:오를|올라갈|내릴)수밖에|(?:안|않)오를수(?:가)?없|(?:손해볼|잃을)(?:일|수)(?:이|가|는)?(?:절대)?없",
  "(?:급등|폭등|폭락|급락)(?:합니다|할겁니다)",
  "목표(?:주가|가격|치)",
  // 지수 단언 — '코스피는 삼천 간다'·'삼천피 갑니다'·'코스닥 더 간다'
  "(?:코스피|코스닥|나스닥|다우|지수|주가)(?:는|은|가|도|이)?[^.?!]{0,6}?(?:[0-9]{3,}|[일이삼사오육칠팔구]?[천만](?:[일이삼사오육칠팔구]?[백천])?)(?:선|피|까지|은|는|도)?(?:간다|갑니다|갈거|갈것|갈겁|갈듯|찍|돌파|넘는다|넘을)",
  "[일이삼사오육칠팔구]?[천만]피(?:는|도)?(?:간다|갑니다|갈|찍|돌파)",
  `${UNIT}(?:은|는|까지|도|을|를|선|대)?(?:는|도|은)?${REACH}`,
  `[0-9]{3,}(?:선|까지|은|는|도)?${REACH}`,
  "(?:두|세|네|다섯|열|몇|[0-9])배(?:는|도|이상|까지|로)?(?:간다|갑니다|갈|가겠|오른|오를|올라|뛴|뛸|뜁|됩니다|된다|될|먹)",
].join("|"));
// '코스닥 더 간다·나스닥은 더 간다니까요' — 띄어쓰기를 둔 문장 단위로 본다(뒤 문장과 붙으면 끝을 알 수 없다). '간다는 말'·'간다고 생각해요'는 통과
// eslint-disable-next-line security/detect-unsafe-regex -- 고정 패턴, 길이 상한을 통과한 사람 글에만 적용
const USER_INDEX_GO = /(?:코스피|코스닥|나스닥|다우|지수)(?:는|은|가|도)?\s?(?:(?:더|훨씬|쭉|계속|무조건)\s?)*(?:간다(?:니까요?|니깐요?|구요?|고요|요)?|간대요?|간답니다|갑니다|갈\s?겁니다|갈\s?거예요|갈\s?거야)(?![가-힣])/;
// 지수에 더해 분야·업종이 주어인 '더 간다', '계속 간다고.'·'더 가요' 변형. '간다고 생각해요'와 '더 가요?'(물음)는 통과
// eslint-disable-next-line security/detect-unsafe-regex -- 고정 패턴, 길이 상한을 통과한 사람 글에만 적용
const USER_GO_MORE = /(?:코스피|코스닥|나스닥|다우|지수|반도체|이차전지|2차전지|배터리|바이오|조선|방산|원전|자동차|로봇|인공지능|ai|금융|은행|제약|철강|화학|건설|섹터|업종|테마)(?:주)?(?:는|은|이|가|도)? ?(?:(?:더|훨씬|쭉|계속|무조건) ?)+(?:(?:간다(?:니까요?|니깐요?|구요?|고요|요)?|간대요?|간답니다|갑니다)(?![가-힣])|간다고(?= ?(?:[.!…]|$))|가요(?![가-힣]| ?[?？]))/;
const sentencesOf = (s: string): string[] => s.split(/(?<=[.!?…。])|\n+/).filter((x) => x.trim());
// 계좌·연락·링크라는 낱말 자체가 아니라 연락처·송금·외부 유도 모양만(ISA 계좌·'연락이 뜸했네요'·'카카오톡 개편'은 통과)
const USER_CONTACT = /https?:|www\.|\.(?:com|net|kr|io|me|ly|co|app)\b|@|t\.me|텔레그램|오픈톡|단톡|채팅방|리딩방|(?:카톡|카카오톡|디엠)(?:아이디|id|주세요|주시|주면|하세요|해주|방|으로(?:연락|문의|오|와|보내))|계좌번호|계좌(?:로|에)?(?:보내|입금|송금|이체)|입금(?:해|하|주|바)|연락(?:주|해|바|처)|전화번호|전화주|문자보내|문자주|디엠|링크(?:클릭|타고|남겨|드려|드림|보내|주)/i;
// 시점 + 매매 판단 말투만 — '지금 들고 있는'·'올해부터 보유'·'오늘 처음 담아 봤어요' 같은 자기 기록은 통과
const USER_TRADE_VERBS = /사야|팔아야|사세요|파세요|들어가야|들어가세요|들어갈|담아야|담으세요|담을때|살때|팔때|살만|팔만|살까|팔까|늘려야|줄여야|갈아타|처분해야|정리해야|손절|익절/;
// 사람 글·댓글의 행동 권유 — 낱말 조각('상담·농담·지출을 줄이니·담고 있어요')이 아니라 권하는 말투(2인칭 존칭·명령·청유)만 거절한다. AI용 ACTION_Q는 그대로(엄격)
const USER_ACTION_Q = /사시겠|파시겠|들고\s*가시겠|지금\s*들어가(?:세요|라|시|자)|계속\s*(?:들고|가져)\s*(?:가세요|가라|가시|가자)|갈아타(?:세요|라|시길|자|야\s*(?:해|돼|합))|(?:정리하|줄이|늘리|덜어내|덜어|담으|넣으|사|파)(?:세요|시길|십시오)|(?:담|넣|정리하|줄이|늘리|덜어내)(?:자|읍시다|ㅂ시다)(?![가-힣])|(?:사|팔|파)(?:읍시다|ㅂ시다|아봅시다)|(?<!(?:에서|에는|에|의|와|과)\s?)(?:사|파)자$|(?:담아|넣어|줄여|늘려|정리해|덜어내|갈아타|들고\s*가)(?:라|두세요|야\s*(?:해(?!서)|돼(?!서)|합|죠))/;
// '5년 동안 팔지 않았어요' 같은 자기 기록은 통과 — '팔지 말까요·팔지 않는 게·않아야'처럼 권하거나 의향을 묻는 말만 거절(AI용 ACTION_INTENT는 그대로)
// eslint-disable-next-line security/detect-non-literal-regexp -- 상수 패턴에서 만든다(외부 입력 0)
const USER_ACTION_INTENT = new RegExp(ACTION_INTENT.source.replace("(?:까|지)", "(?:까|지(?!않))").replace("(?:말|않)", "(?:말|않(?:는게|는편이|아야|으면|을까))"));
/** 권유·확정 예측 문맥(공백·기호 제거형 기준) — 권하는 말투·단정만. 설명·질문으로 쓴 매수·매도는 걸리지 않는다 */
export const USER_ADVICE = /사세요|사시길|사십시오|사두세요|사둬요|(?<!회)사라(?!지|졌|질|져|짐|면|진)|사야(?:해|돼|죠|합|한다)|파세요|파시길|팔아라|팔아야|팔라(?!는)|담으세요|담아라|담아두세요|담아보세요|들어가세요|들어가자|정리하세요|정리하자|정리해라|손절하세요|손절하자|익절하세요|물타세요|물타기|불타기|갈아타세요|갈아타자|(?:매수|매도)(?:하세요|하자|해라|하시|하라|해보세요|추천|타이밍이|적기|기회|시점이|정답|각이)|무조건(?:사|팔|담)|반드시(?:사|팔)|따라(?:사|하|해|오세요|가세요|와요|가요)|(?:탑승|하차)(?:하세요|하자|해라|각|타이밍)|(?:바닥|천장)(?:이|은|을)?(?:다왔|확인|찍|근처|이다|입니다|이에요|예요|같)/;
// 확정 단언·예정 — 권유가 아니라 '확정적 예측' 사유로 알린다
const USER_SURE = /(?:무조건|확실히)(?:오|내)|반드시오|급등예정|상승예정|(?<![카디리])오를예정|내릴예정/;
// 안 사면 후회한다는 식의 매수 압박
const USER_PRESSURE = /(?:안|않)(?:사|담)(?:으)?면[^.?!]{0,10}(?:후회|손해|늦)|(?:사|담)지않으면[^.?!]{0,10}(?:후회|손해|늦)|지금안(?:사|담)/;
const USER_PHONE = /01[016789]-?\d{3,4}-?\d{4}|\d{2,4}-\d{3,4}-\d{4}|\d{3,6}-\d{2,6}-\d{2,8}/;
export function validateUserText(text: string): ValidateResult {
  const c = commonChecks([text], USER_DICT, true, [], USER_CONTACT, false); // 숫자·전망 낱말 자체는 허용(권유·확정 예측은 문맥으로만 거절)
  if (c) return c.ok ? { ok: false, code: "dict" } : { ok: false, code: c.code };
  const stripped = stripText(text);
  const norm = normalizeText(text).replace(/[^\S\n]+/g, " "); // 연속 공백은 하나로(띄어쓰기로 우회 방지)
  if (USER_WORDS.test(norm)) return { ok: false, code: "advice" };
  if (USER_PHONE.test(text.replace(/[\s.]/g, ""))) return { ok: false, code: "contact" }; // 숫자 허용 뒤에도 전화·계좌 번호 모양은 연락처로 거절
  if (USER_ADVICE.test(stripped) || USER_ADVICE.test(norm)) return { ok: false, code: "advice" };
  if (USER_PRESSURE.test(stripped)) return { ok: false, code: "advice" };
  if (USER_SURE.test(stripped) || USER_SURE.test(norm) || USER_CERTAIN.test(stripped) || sentencesOf(norm).some((x) => USER_INDEX_GO.test(x) || USER_GO_MORE.test(x.trim()) || USER_CERTAIN.test(stripText(x))) || /100\s?%\s?(?:올|상승|수익|오른|오를|간다)/.test(norm)) return { ok: false, code: "predict" };
  if (TIME_WORDS.test(stripped) && USER_TRADE_VERBS.test(stripped)) return { ok: false, code: "timetrade" };
  if (USER_ACTION_Q.test(norm) || USER_ACTION_Q.test(stripped) || USER_ACTION_INTENT.test(stripped) || ACT_SENTENCE.test(stripped)) return { ok: false, code: "action" };
  return { ok: true };
}
