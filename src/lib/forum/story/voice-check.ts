import { AI_OVERLAP_CHARS } from "./constants";
import { bodyOf } from "./text";
// 새 정기 글(1인칭 본문 + 기준 질문 1개) 검증기(5.280 재설계, CEO 조건 E1~E3·E5) — 자기 가상 구성 말하기와 고민·느낌은 허용하고
// 앞으로의 행동 의도·남에게 권하기·예측·평가 단정·가격 변동 감정·보유 근거 판단·시스템이 넘기지 않은 숫자는 폐기한다.
// 재검 4~6에서 폐기된 문장은 전부 이 검증기에서도 폐기되어야 한다(voice-check.test.ts 회귀).
import { SECTOR_WORDS } from "./issues";
import { stripText } from "../text-guard";
import {
  ACTION_INTENT, ACT_SENTENCE, DAON_TIME, DOAM_BAN, EVENT_TIME, GAON_BAN, HARAM_BAN, TIME_WORDS, TRADE_VERBS,
  commonChecks, normalizeText, otherNameHit,
} from "../validate";
import type { PersonaId } from "../types";
import { predictMatch } from "./predict-rules";
import { REASON_MARK, TAX_LINES } from "./content-pack";
import { contentCheck, connDouble, DEICTIC, targetMismatch, reasonMismatch, sectorReasonMismatch, openingFrame, hasRep, endingCheck, firstSentenceOk, META_RE, NAE_RE, obsHit, vagueFeel, type PurposeKind } from "./voice-rules";

export interface VoiceCtx {
  persona: PersonaId;
  /** 카드에 보이는 자기 구성 이름(본문에서 이 이름은 허용) */
  names: string[];
  /** 시스템이 넘긴 숫자(비중·분야·지역·ETF 합계) — `%`·`퍼센트`가 붙은 이 값만 허용 */
  nums: string[];
  /** 시스템이 넘긴 보유 기간 표기 */
  periods: string[];
  /** 최근 글 본문(최대 5) — 첫 어절·마지막 어미 다양성 검사 */
  recent?: string[];
  /** 코드가 넘긴 비율 표현 토큰(공백 제거) — 본문의 비율어는 이 안에서만 허용. 없으면 검사 생략 */
  ratio?: string[];
  /** 답글 — 상대의 구성을 '~셨네요/~군요'로 짚는 것은 남 얘기 검사 대상이 아니다 */
  reply?: boolean;
  /** '가장 큰/많은' 대상으로 허용되는 이름(실제 1위) */
  topOk?: string[];
  /** 가장 큰 보유(종목·분야)의 % — 있으면 크기 판단은 그만큼 큰 대상에만 */
  maxPct?: number;
  /** 같은 문장에서 1위 대상 검사를 받는 이름·분야 */
  entities?: string[];
  /** 질문에 1개 이상 있어야 하는 핵심어 — 없으면 막연한 질문으로 폐기 */
  qKeys?: string[];
  /** 점검·기록 글(check/aged)은 이 항목 말 중 하나를 본문에 직접 말해야 한다 */
  concrete?: string[];
  /** news 유형: 소식과 연결된 구성 항목의 % — 본문이 이 %를 말해야 통과 */
  mustPct?: number;
  /** news 축: 소식 갈래 말 — %가 없는 문장 하나가 이 말로 소식을 다뤄야 통과 */
  newsRe?: RegExp;
  /** 화면에 따로 보이는 동향 문장 — 본문이 그대로 옮기면 두 번 보이므로 폐기 */
  noCopy?: string;
  /** 소식 글: %가 없고 이 말(보유·분산) 중 하나가 든 생각 문장이 있어야 한다 */
  thought?: string[];
  /** 정기 글: 가운데 문장(머리말·물음 제외) 최소 수와 그 안에 있어야 하는 대상 말 */
  minBody?: number;
  targets?: string[];
  /** 이 글에서 사실과 어긋나는 말 */
  banned?: RegExp[];
  /** 글 목적(고민·공유·점검·질문) — 있으면 첫 문장 표지·마무리를 검사한다 */
  purposeKind?: PurposeKind;
  /** 고민 글이 카드 %를 말해야 하는지(짚을지점에 %가 있을 때) */
  needPct?: boolean;
  /** 이 글에서 말할 수 있는 계좌·전략·대가 말(없으면 범위 검사는 건너뛰고 글당 1개 상한만 본다) */
  /** 모든 정기 글은 '내 이유' 문장 1개가 있어야 한다 — tokens: 고른 소재의 말(계좌·전략·대가 이름)이 있으면 본문에 나와야 한다 */
  reason?: { tokens: string[] };
  allow?: { account: string[]; strategy: string[]; mentor: string[]; free?: string[] };
  /** 소프트 규칙 수집 — 있으면 문체 규칙(conn·long·rep·cliche·speech·vagfeel·form·dangle·join·meta·copy·gram)은 폐기하지 않고 여기에 코드만 모은다(검토자 힌트) */
  softOut?: string[];
  /** 계좌 이야기 글: 그 계좌 이름이 든 문장은 넣은 대상(자격 있는 보유 이름·ETF 등)을 같이 말하고, 자격 없는 보유 이름·전체 포트폴리오를 한 계좌로 말하는 표현은 폐기 */
  acct?: { token: string; okNames: string[]; badNames: string[]; taxOk?: boolean };
  /** 모델에 준 소재 문장(뜻으로 전달) — 본문이 연속 10자 이상 그대로 베끼면 copy 폐기 */
  material?: string[];
  /** 대상 일치 하드 검사(정기 글) — 물음·고민 대상이 사실·계좌 문장 대상과 같아야 한다 */
  target?: boolean;
  /** 카드의 국내 또는 해외 비중이 70% 이상 — '한 나라에만 몰리지 않게' 이유와 모순 */
  lopsided?: boolean;
  /** 코드가 쓴 세금 문장 — 정해져 있으면(정기 글) 세금 말은 이 문장에서만 허용 */
  taxLines?: string[];
  /** 오늘 이미 쓴 글들의 첫 문장 — 같은 틀로 시작하면 폐기 */
  todayFirsts?: string[];
}
export type VoiceCheck = { ok: true; text: string; question: string } | { ok: false; code: string; hit?: string; word?: string };

const PF_EVAL = /잘\s?분산|분산이?\s?잘|치우[쳐친쳤]|균형\s?(?:잡|이 잡|을 잡|이 맞|있)|안정적|알차|골고루 (?:잘|나뉘|분산|담겨)|적당해|적당한 편|적당하게|적정|알맞[아게은]|쏠리지 않|딱 맞|기준에 맞/;
const PF_EVAL_OK = /고민|걱정|신경|궁금|모르겠|아닌지|것\s?같|않게|않으려|싶|려고|[?？]/;
// 카드에 없는 규칙·기준 지어내기. '목표 비중'·'허용 범위'는 국민연금·스웬슨 소재를 준 글만
const MADE_LIMIT = /정해진 한도|한도 안/;
const MADE_TARGET = /목표 비중|정해\s?둔 (?:선|범위|한도)|처음 정한 (?:범위|비중)|허용 범위/;
// 반려 관찰 표현(대표 지시) — 모든 AI 글에서 하드
const SEEN_BAN = /한눈에\s?(?:들어|보이|보여)|다가[와오왔옵]/;
const NATION_REASON = /한\s?나라에만|국내와\s?해외를\s?(?:같이|함께|나눠)/;
// 계좌는 넣는 곳이지 분야·종목을 고른 이유가 아니다
const ACCT_AS_WHY = /(?:계좌|ISA|IRP|연금저축|해외직투)[^.?!]{0,16}(?:싶어서|려고|라서|때문에|위해)[^.?!]{0,24}(?:골랐|잡았|선택|고른|정했|담았)/;
const CODE_TAX = new Set(Object.values(TAX_LINES).map((t) => t.line));
// 자기 선택을 남 일처럼 쓰는 말
// 앞으로 사고팔겠다는 계획 말
const PLAN_ACT = /조절(?:해야|이\s?필요|할\s?필요|해\s?볼|하려)|(?:줄여|늘려|바꿔|정리해|덜어)야/;
// 대가는 원칙만 말한다 — 대가가 비중을 정했거나 이 분야·종목을 고르게 한 것처럼 쓰지 않는다
const MASTER = /달리오|스웬슨|린치|버핏|보글|국부\s?펀드/;
// eslint-disable-next-line security/detect-unsafe-regex -- 고정 패턴, 입력 길이 상한
const MASTER_SHARE = /(?:정한|정해\s?[준둔]|권한|추천한|제시한|말한|알려\s?준)\s?(?:이\s?)?(?:비중|비율)/;
const MASTER_PICK = /(?:골랐|골라|담았|담아|담게|선택|택했)/;
const EMPTY_WHY = /비중을\s?정해\s?(?:두|놓)고\s?싶어서/;
const SELF_OBS = /(?:담았|골랐|넣었|뒀|두었|채웠|모았|나눴|짰)네요|봤네요|(?:점검|확인|정리|공유|소개|선택|구성)\s?했네요|지켜보게\s?(?:되|돼|됐|됩)|게\s?되더라고/;
const TAX_WORD = /세금|과세|양도세|소득세|절세|세율|세제|공제|세액/;
const TAX_ADVICE = /절세|유리|이득|아끼|아낄|아껴/;
// 분야·비중 이유를 계좌에 붙이는 말
const WHY_TO_ACCT = /(?:분야|비중|종목)[^.?!]{0,24}(?:싶어서|려고)[^.?!]{0,30}계좌(?:로|에)/;
// 계좌를 골랐다는 말은 어떤 대상을 넣었는지 말하는 문장이 있어야 한다
const ACCT_SAID = /(?:계좌|ISA|IRP|연금저축|해외직투)[^.?!]{0,40}(?:골랐|골라|담았|담아|넣었|넣어|두고|뒀)/;
const ACCT_PLACE = /(?:계좌|ISA|IRP|연금저축|직투)[^.?!]{0,8}(?:에|로)[^.?!]{0,8}(?:넣|담|모|두)/;
// 크기 판단 — 가장 큰 보유(또는 절반 이상)를 두고만 말한다
const SIZE_SAY = /큰\s?(?:것\s?같|편)|크게\s?느껴|훨씬\s?크|많아\s?보|많이\s?(?:모였|모여|담겨)|쏠려|쏠린|쏠림|몰려|몰린|무게|묵직|무거|버거|(?:제법|꽤|상당히|생각보다|너무)[^.?!]{0,6}(?:높|많|크[다네게]|커)|비중이?\s?(?:높[다네은]|많[다네은]|크[다네])|많이\s?차지/;
// 평서형 어미에 물음표만 붙인 문장 — '듣고 싶어요?'·'~는지 궁금해요?'
const DECL_Q = /(?:(?:듣고|알고|묻고|여쭤\s?보고|여쭙고|나누고|배우고|들어\s?보고)\s?싶(?:어요|네요|습니다|은데요?)|(?:는지|을지)(?:가|도)?\s?(?:더\s)?(?:궁금(?:해요|하네요|합니다|해지네요)|싶(?:어요|네요))|싶네요|궁금하네요|궁금합니다)\s?[?？]/;
const SPREAD_SAY = /넓게\s?나[누눠눌]|여러\s?곳에\s?나[누눠눌]|골고루/;
const GATHER_SAY = /한\s?(?:자리|곳)(?:로|에)\s?모[아으]/;
const RESULT_SAY = /결과를\s?얻|점검\s?결과를/; // 번역투
/** 크기 판단 문장이 가리키는 %(같은 문장, 없으면 앞 문장)가 최대 보유보다 작으면 그 말 */
function smallButBig(sentences: string[], maxPct: number): string | null {
  let ref: { pct: number; region: boolean } | undefined;
  for (const sen of sentences) {
    const pct = [...sen.matchAll(/(\d+)\s?%/g)].pop()?.[1];
    if (pct) ref = { pct: Number(pct), region: /(?:국내|해외)\s?쪽/.test(sen) };
    const say = sen.match(SIZE_SAY)?.[0];
    if (!say || !ref || /궁금|[?？]/.test(sen)) continue;
    if (ref.pct < 50 && (ref.region || ref.pct < maxPct)) return say;
  }
  return null;
}
export const BAD_FIRST_ACT = /(?:살|사|팔|담|늘리|늘릴|줄이|줄일|바꾸|바꿀|옮기|옮길|정리|처분)(?:려고|려구|고싶(?!어서.{0,8}(?:했|골랐|넣었|샀|담았|모았|채웠|시작|만들))|볼까|을까|ㄹ까|까해|까싶|겠|ㄹ게|을게|을생각|을계획|ㄹ생각|ㄹ계획|생각이|계획이|예정)|더(?:살|사|담|늘|줄)|비중을(?:늘|줄|키|낮|높|조절)|(?:정리|처분|교체|조정)(?:해볼까|할까|하려|할생각|할계획)/;
const BAD_SECOND = /세요|여러분|권해|추천|드립니다|하시길|해보시|보시길|하셔야|하시면/;
const BAD_EVAL = /좋다|좋은|좋아|좋을|좋겠|싸다|싼|저렴|기회|확실|확신|자신있|유망|괜찮|훌륭|최고|탄탄/;
export const BAD_PRICE_EMO = /(?:올라|오르|올랐|내려|내렸|떨어|빠져|빠졌|하락|상승|급등|급락)[^.!?]{0,14}(?:기쁘|기뻐|불안|무섭|무서|속상|두렵|설레|안심|아쉽|떨리|조마)|(?:기쁘|기뻐|불안|무섭|무서|속상|두렵|설레|조마)[^.!?]{0,14}(?:올라|올랐|내려|내렸|떨어|빠져|하락|상승)/;
const BAD_HOLD_REASON = /(?:담았|갖고있|가지고있|보유(?:중|하)|들고있|샀)(?:으니|으니까|니까|어서|아서|기때문|길래)/;
export const BAD_MERIT = /성장성|우량|대표주|독보|핵심|강점|경쟁력|선도|수혜|저평가|고평가/;
const BAD_Q_ACTION = /살까|팔까|담을까|더\s*담|사시겠|파시겠|들고\s*가시겠|지금\s*들어가|계속\s*(들고|가져|가)|정리하|갈아타|줄이|늘리|(?<!부)담(?!당|보|론|합|화)|덜어/;
const Q_FORM = /기준|무엇|어떻게|어느|어떤|어디|먼저|우선|중요|같은|다르|묶|함께|보세요|보시나요|보시는지|생각|나눠|나뉘|보나요|볼까요|몇|두세요|하세요|가져가세요/;
// eslint-disable-next-line security/detect-non-literal-regexp -- 고정 상수 정규식의 소스 문자열 가공(사용자 입력 0)
const TRADE_NO_WEIGHT = new RegExp(TRADE_VERBS.source.replace("|비중", ""));
const RATIO_RE = /절반|과반|대부분|[셋넷다섯두]\s?중\s?하나|몫|거의\s?다|전부|소수|압도/g;
// 회사 상태·실적 서술(종목 평가) — 구성 종목 이름과 같은 문장에서 금지
const STATE_Q_RE = /실적|회복|성장|부진|꾸준|더디|호조|악화|개선|잘\s?나오|탄탄|견조|흔들|약세|강세|고전|순항|좋아지|나빠지/; // 질문은 엄격
const STATE_RE = /실적(?!과|을|를|이나|·|\s*발표|\s*구조|\s*흐름)|회복|성장|부진|꾸준|더디|호조|악화|개선|잘\s?나오|탄탄|견조|흔들|약세|강세|고전|순항|좋아지|나빠지/;
const CLICHE = /고민(?:이|도)?\s?(?:돼|되|이에요|이야|이네)|생각하게\s?(?:돼|되)|생각이\s?들|신경\s?쓰여|마음이\s?쓰여|궁금해지/g;
const PURPOSE_EXTRA = ["비중", "쏠", "몰려", "섞", "나눠", "나뉘", "묶", "한쪽", "모여", "지수", "개별", "해외", "국내", "환율"]; // 목적 말(첫 문장 판정을 넓힌다)
// 대표 반려 문형(12-30) — 사람이 하지 않는 말투
const SPEECH_BAN = /비중\s?비율|비율\s?비중|이걸\s?두고|나눠\s?보고\s?싶|쪽과[^.]{0,14}쪽\s?가운데|바라봐야|바라보아야|되새기|설정이에요|설정이라/;
// 종목 이름 속 숫자를 한글로 풀어 쓴 것(코스피이백·이티에프 등) — 이름은 카드에 적힌 그대로 써야 한다
const SPELLED = /이티에프|에스앤피|(?:코스피|나스닥|지수)\s?(?:일백|이백|오백|이십|오십|백)(?![가-힣]*[0-9])|(?:이십|이백|오백|일백)\s?(?:추종|이티|ETF)/;
// 문어체·번역체 블랙리스트(business-pm 문형집 2절) — 사람이 안 쓰는 표현
const BLACKLIST = /눈에\s?밟|마음이\s?묶|되짚|결이\s?다|바라보|차분히\s?훑|맴돌|들어\s?[차찼찬]|고찰|성찰|쟁점이에요|유효성|유효한지|여정|곱씹|직면|함에\s?있어|[를을]\s?통해|염두에\s?두|균형을\s?찾|조화|흐름을\s?읽|진정한|본질적|저해|기인|그\s?자체로|시각이\s?있어요|쪽이\s?있어요/;
const FEEL = /생각나|생각이\s?나|떠올|보는\s?중|살펴보는|궁금|신경|걸려|걸리|고민|모르겠|어려|불안|편해|무거|헷갈|같아요|싶어요|더라고요|보게\s?돼|느껴/;
const EMPTY_END = /알게\s?(?:되었|됐)|깨달|느꼈|특정\s?(?:비중|분야|종목)|명확해졌|분명해졌|한눈에\s?(?:들어|보이|보여)|깔끔해졌|정리가?\s?됐|한결\s?(?:편|나|가벼)|뚜렷해졌|시작했는데요/;
const GENERIC_FIRST = new Set(["제", "저는", "저", "요즘", "오늘", "이번", "사실", "솔직히", "다들", "그냥", "문득", "가끔"]);
const FORMAL_END = /습니다|입니다|합니다/;
const QUESTION_BAN = /바라|가운데|기준으로\s?볼지|쪽과/;
export const BAD_EVAL_Q = /좋다|좋은|좋아|좋을|좋겠|싸다|싼|저렴|기회|확실|확신|자신있|유망|훌륭|최고|탄탄/; // 질문에서는 '괜찮다고 보세요'(남에게 묻기)를 허용
const FORM_BAN = /라는\s?쪽|쪽에서는/;
const SUPER_RE = /가장\s?(?:큰|크|많|높|무거)/;
export const PERSONA_NAMES = ["다온", "하람", "가온", "도담"];

function maskNumbers(t: string, ctx: VoiceCtx): string {
  const okNum = new Set(ctx.nums);
  let s = t;
  for (const p of [...ctx.periods].sort((a, b) => b.length - a.length)) s = s.split(p).join("○기간");
  s = s.replace(/(\d{1,3})\s*(?:%|퍼센트)/g, (m, d: string) => (okNum.has(d) ? "○수치" : m));
  return s;
}
function maskNames(t: string, ctx: VoiceCtx): string {
  let s = t;
  const extra = ["S&P500", "S&P 500", "나스닥100", "나스닥 100", "코스피200", "코스피 200"];
  for (const a of ["코스피", "나스닥", "S&P"]) if (ctx.names.some((n) => n.includes(a))) extra.push(a); // 보유 ETF 이름의 약칭은 허용
  for (const n of [...ctx.names, ...extra].sort((a, b) => b.length - a.length)) s = s.split(n).join("○");
  return s;
}

const bigrams = (x: string) => new Set(Array.from({ length: Math.max(0, x.length - 1) }, (_, i) => x.slice(i, i + 2)));
const dupOf = (a: string, q: string): boolean => {
  const A = bigrams(a.replace(/\s/g, "")), B = bigrams(q.replace(/[\s?？]/g, ""));
  return B.size > 0 && [...B].filter((x) => A.has(x)).length / B.size >= 0.6;
};
/** 본문 정리 — 물음표 문장 제거, 마지막 문장이 질문과 거의 같으면 제거. 남은 문장 수 검사는 호출 쪽 */
export function cleanBody(text: string, question: string): string {
  let ss = text.match(/[^.!?？]+[.!?？]*/g)?.map((x) => x.trim()).filter(Boolean) ?? [];
  ss = ss.filter((x) => !/[?？]\s*$/.test(x));
  if (ss.length && dupOf(ss[ss.length - 1], question)) ss = ss.slice(0, -1);
  return ss.join(" ");
}
/** 첫 어절·마지막 어미(다양성 검사용) */
export const firstWordOf = (t: string): string => t.trim().split(/\s+/)[0] ?? "";
export const endingOf = (t: string): string => (t.trim().split(/(?<=[.!?])\s*/).filter(Boolean).pop() ?? "").replace(/[.!?\s]+$/, "").slice(-3);

/** 3어절 구절 집합(조사·문장부호 앞뒤 공백 정리) — 최근 글과의 구절 복제 검사용 */
export const shingles = (t: string): Set<string> => {
  const w = t.replace(/[.,!?]/g, " ").split(/\s+/).filter(Boolean);
  return new Set(Array.from({ length: Math.max(0, w.length - 2) }, (_, i) => w.slice(i, i + 3).join(" ")));
};
/** 코드가 만드는 사실·계좌 문장 틀(factSentence·계좌 문장) */
export const CODE_FACT_RE = /^.+(?:(?:은|는) \d+%예요| 비중은 \d+%예요|(?:을|를) \d+% 담고 있어요|(?:은|는) .+에 넣었어요)[.]?$/;
export function checkVoice(draft: unknown, ctx: VoiceCtx): VoiceCheck {
  const SK = (c: string): boolean => { if (!ctx.softOut) return false; ctx.softOut.push(c); return true; }; // 소프트 모드: 걸려도 폐기하지 않고 코드만 모은다
  if (!draft || typeof draft !== "object" || Array.isArray(draft)) return { ok: false, code: "schema" };
  const d = draft as Record<string, unknown>;
  const dk = Object.keys(d).sort().join(",");
  if (dk !== "text" && dk !== "question,text") return { ok: false, code: "schema", hit: dk };
  if (typeof d.text !== "string" || (d.question !== undefined && typeof d.question !== "string")) return { ok: false, code: "schema" };
  const stripParen = (x: string): string => x.replace(/[()（）]/g, ""); // 괄호는 벗기고 내용은 유지(표현 복사 대비)
  const question = stripParen(((d.question as string | undefined) ?? "").normalize("NFC")).trim();
  const legacy = question.length > 0; // 별도 질문 칸이 있는 형식(구 형식) — 새 글은 질문 칸 없이 본문 끝에 자연스럽게 묻는다
  let text = stripParen(d.text.normalize("NFC")).trim();
  if ([...text].length > 400) return { ok: false, code: "schema", hit: "text" };
  if (legacy) text = cleanBody(text, question); // 구 형식: 물음표 문장·질문 되풀이 문장은 코드가 제거
  if (!text || [...text].length > 400) return { ok: false, code: "schema", hit: "text" };
  const sentences = text.split(/[.!?？]+\s*/).map((x) => x.trim()).filter(Boolean);
  if (sentences.length < 1 || sentences.length > (ctx.minBody ? 6 : 5)) return { ok: false, code: "schema", hit: "sentences" }; // 정기 글(minBody)은 머리말·물음이 빠지므로 한 문장 여유
  if (sentences.some((x) => [...x].length > 60) && !SK("long")) return { ok: false, code: "long", hit: sentences.find((x) => [...x].length > 60)?.slice(0, 30) }; // 한 문장 60자 이하(문어체 장문 폐기)
  if ((SPEECH_BAN.test(text) || (text.match(/제 구성에서/g) ?? []).length >= 2) && (ctx.target || !SK("speech"))) return { ok: false, code: "speech", hit: text.match(SPEECH_BAN)?.[0] ?? "제 구성에서" }; // 대표 반려 문형
  for (const sen of sentences) { // 근거 없는 포트폴리오 평가('잘 분산되어'·'크게 치우쳐'·'균형 잡혀') — 고민·물음·의도 형태는 허용
    const ev = sen.match(PF_EVAL)?.[0];
    if (ev && !PF_EVAL_OK.test(sen) && !(/[?？]/.test(text) && text.includes(`${sen}?`))) return { ok: false, code: "eval", hit: ev };
  }
  const plan = text.match(PLAN_ACT)?.[0];
  if (ctx.target && plan) return { ok: false, code: "act", hit: plan };
  if (ctx.taxLines) {
    const early = ctx.taxLines.find((t) => text.includes(t) && !/\d+\s?%/.test(text.slice(0, text.indexOf(t))));
    if (early) return { ok: false, code: "tax", hit: "종목보다 먼저" };
    const adv = text.match(TAX_ADVICE)?.[0];
    if (adv) return { ok: false, code: "tax", hit: adv };
    const bad = sentences.find((x) => TAX_WORD.test(x) && !ctx.taxLines!.some((t) => x.replace(/[.!?\s]+$/, "").trim() === t));
    if (bad) return { ok: false, code: "tax", hit: bad.slice(0, 24) };
  }
  if (ctx.target) {
    const ew = text.match(EMPTY_WHY)?.[0];
    if (ew) return { ok: false, code: "whyfact", hit: ew };
    const master = text.split(/(?<=[.?!])\s+/).find((x) => MASTER.test(x) && (MASTER_SHARE.test(x) || (MASTER_PICK.test(x) && (/이\s?(?:분야|종목|회사)/.test(x) || Object.keys(SECTOR_WORDS).some((k) => x.includes(k)) || ctx.names.some((n) => x.includes(n))))));
    if (master) return { ok: false, code: "whyfact", hit: master.match(MASTER)?.[0] ?? "" };
    const said = ctx.names.length ? (ctx.taxLines ?? []).reduce((s, t) => s.split(t).join(""), text).match(ACCT_SAID)?.[0] : undefined; // 코드 세금 문장은 제외
    if (said && !text.split(/(?<=[.?!])\s+/).some((x) => ACCT_PLACE.test(x) && ctx.names.some((n) => x.includes(n)))) return { ok: false, code: "whyfact", hit: said.slice(0, 24) };
    const wa = text.match(WHY_TO_ACCT)?.[0];
    if (wa) return { ok: false, code: "whyfact", hit: wa.slice(0, 24) };
    if (text.includes("차분히") || text.includes("차분하게")) return { ok: false, code: "speech", hit: "차분" }; // 대표 반려 말투
    const small = ctx.maxPct ? smallButBig(sentences, ctx.maxPct) : null;
    if (small) return { ok: false, code: "whyfact", hit: small };
    if (SPREAD_SAY.test(text) && GATHER_SAY.test(text)) return { ok: false, code: "whyfact", hit: "나눔·모음 반대" };
    const rs = text.match(RESULT_SAY)?.[0];
    if (rs) return { ok: false, code: "nofeel", hit: rs };
    const so = text.match(SELF_OBS)?.[0];
    if (so) return { ok: false, code: "vague", hit: so };
    // 'X 중심·위주'는 X가 가장 큰 비중(종목·분야)일 때만
    for (const e of [...ctx.names, ...(ctx.entities ?? [])]) {
      const i = e ? text.indexOf(e) : -1;
      if (i >= 0 && ctx.topOk && !ctx.topOk.includes(e) && /^\s?(?:을|를)?\s?(?:중심|위주)/.test(text.slice(i + e.length))) return { ok: false, code: "whyfact", hit: `${e} 중심` };
    }
    for (const sen of sentences) {
      const m = sen.match(ACCT_AS_WHY)?.[0];
      if (m && (/분야|종목|업종/.test(m) || (ctx.persona === "doam" && ctx.names.some((n) => m.includes(n))))) return { ok: false, code: "whyfact", hit: m.slice(0, 24) };
      if (ctx.lopsided && NATION_REASON.test(sen) && !/궁금|\d+\s?%/.test(sen) && !text.includes(`${sen}?`)) return { ok: false, code: "whyfact", hit: "한 나라 쏠림" }; // 국내·해외 한쪽이 70% 이상인데 '몰리지 않게'
    }
    const acctTok = text.match(/IRP/)?.[0];
    const ruleOk = (ctx.allow?.mentor ?? []).some((m) => m === "국민연금" || m === "스웬슨" || m === "예일");
    for (const sen of sentences) {
      const made = (acctTok ? null : sen.match(MADE_LIMIT)?.[0]) ?? (ruleOk ? null : sen.match(MADE_TARGET)?.[0]);
      if (made && !PF_EVAL_OK.test(sen) && !text.includes(`${sen}?`)) return { ok: false, code: "eval", hit: made };
    }
    const acctWord = /계좌(?!\s?번호)/.test(text) && !(ctx.allow?.account ?? []).some((t) => t !== "적립식"); // '계좌'라는 말은 계좌 소재가 있을 때만
    if (ctx.allow && acctWord) return { ok: false, code: "acct", hit: "계좌 소재 없음" };
  }
  if (/결을|결이|결로|결은|결만|결과\s?참고/.test(text)) return { ok: false, code: "leak", hit: text.match(/결[을이로은만]/)?.[0] }; // 프롬프트 지시어('결')가 본문에 샌 것
  { const cc = contentCheck(maskNames(text, ctx), sentences.map((x) => maskNames(x, ctx)), ctx.allow); if (cc) return { ok: false, code: cc.code, hit: cc.hit }; } // 계좌·전략·대가 소재 규칙
  if (ctx.acct) {
    const WHOLE = /계좌\s?구성|이\s?계좌로|계좌로\s?골|계좌에서\s?골/, TARGET = /ETF|지수\s?상품|지수\s?펀드|국내\s?상장|해외\s?상장|국내\s?(?:주식|종목)|해외\s?(?:주식|종목)|펀드/;
    const hit = sentences.find((x) => x.includes(ctx.acct!.token));
    if (ctx.acct.taxOk === false && /손익|세금|과세|절세/.test(text)) return { ok: false, code: "acct", hit: "개별주 세금 서술" }; // ISA의 개별 국내 주식에는 세금 이유를 붙이지 않는다
    if (WHOLE.test(text)) return { ok: false, code: "acct", hit: text.match(WHOLE)?.[0] };
    if (hit) {
      if (ctx.acct.badNames.some((nm) => nm && hit.includes(nm))) return { ok: false, code: "acct", hit: "자격 없는 보유" };
      if (!ctx.acct.okNames.some((nm) => nm && hit.includes(nm)) && !TARGET.test(hit)) return { ok: false, code: "acct", hit: "대상 없음" };
    }
  }
  if (/[가-힣]지\s[^.?!]*까요/.test(text) && !SK("gram")) return { ok: false, code: "gram", hit: "지~까요" }; // '~볼지 ~볼까요' 혼합 비문
  if (NAE_RE.test(text) && !SK("gram")) return { ok: false, code: "gram", hit: text.match(NAE_RE)?.[0] }; // '내 포트폴리오'·'내가' — 해요체 1인칭은 '제'
  for (const sen of sentences) if (connDouble(sen) && !SK("conn")) return { ok: false, code: "conn", hit: sen.slice(0, 24) }; // 한 문장에 '~라서 ~라' 이중 연결
  for (const sen of ctx.reply ? [] : sentences) { const o = obsHit(sen, ctx.names); if (o) return { ok: false, code: "obs", hit: sen.slice(0, 24) }; } // 내 자산을 남 얘기하듯 말함('~더라고요'·'30%나' 등)
  if (/(?:는|은|인|던)데요$/.test(sentences[sentences.length - 1]) && !/[?？]\s*$/.test(text) && (ctx.target || !SK("dangle"))) return { ok: false, code: "dangle", hit: sentences[sentences.length - 1].slice(-14) }; // '~봤는데요.'로 끝나며 뒤에 내용이 없음
  if (/다들(?:은|이|을|의)(?![가-힣])|다들\s?분들/.test(text + " " + question) && !SK("gram")) return { ok: false, code: "gram", hit: (text + " " + question).match(/다들[은이을의]/)?.[0] ?? "다들" }; // '다들은' 같은 비문 — '다들'·'다른 분들은'
  if (DECL_Q.test(text) || DECL_Q.test(question)) return { ok: false, code: "speech", hit: "declq" };
  if ((BLACKLIST.test(text) || BLACKLIST.test(question)) && (ctx.target || !SK("speech"))) return { ok: false, code: "speech", hit: (text + " " + question).match(BLACKLIST)?.[0] };
  if (/자산해외|포함을\s?합친|ETF\s?포함|[가-힣]포함[을를]/.test(text)) return { ok: false, code: "leak", hit: text.match(/자산해외|포함을|ETF\s?포함/)?.[0] }; // 입력 라벨 괄호 설명이 본문에 접합돼 샌 것
  if (/적립식\s?계좌|적립식에\s?(?:넣|담)|자동\s?매매/.test(text)) return { ok: false, code: "acct", hit: text.match(/적립식\s?계좌|적립식에\s?(?:넣|담)|자동\s?매매/)?.[0] }; // 적립식은 계좌 종류가 아니다 · '자동 매매'는 자동 모으기와 다른 말
  if (/참고한 사람/.test(text)) return { ok: false, code: "leak", hit: "참고한 사람" }; // 소재 줄의 라벨이 본문에 샌 것
  { const b = ctx.banned?.map((r) => text.match(r)?.[0]).find(Boolean); if (b) return { ok: false, code: "whyfact", hit: b.slice(0, 24) }; }
  if (ctx.minBody) {
    const body = bodyOf(text);
    if (body.length < ctx.minBody) return { ok: false, code: "short", hit: `본문 ${body.length}문장` };
    if (ctx.targets?.length && !body.some((x) => ctx.targets!.some((t) => x.includes(t)))) return { ok: false, code: "short", hit: "대상 없음" };
  }
  if (ctx.noCopy) { const a = stripText(text), b = stripText(ctx.noCopy); for (let i = 0; i + Math.min(AI_OVERLAP_CHARS, b.length) <= b.length; i++) if (b && a.includes(b.slice(i, i + AI_OVERLAP_CHARS))) return { ok: false, code: "copy", hit: "동향" }; }
  if (ctx.thought && !bodyOf(text, ctx.newsRe).some((x) => !/\d/.test(x) && ctx.thought!.some((t) => x.includes(t)))) return { ok: false, code: "news", hit: "내 보유 생각 없음" };
  if (ctx.newsRe && !sentences.some((x) => ctx.newsRe!.test(x) && !/\d/.test(x))) return { ok: false, code: "news", hit: "소식 미언급" };
  if (ctx.mustPct != null && !(text.match(/(\d{1,3})\s?%/g) ?? []).some((m) => parseInt(m, 10) === ctx.mustPct)) return { ok: false, code: "link", hit: `${ctx.mustPct}%` }; // news: 소식과 연결된 항목의 %를 말해야 한다
  if (SPELLED.test(text) || SPELLED.test(question)) return { ok: false, code: "spell", hit: (text + question).match(SPELLED)?.[0] };
  if ((FORMAL_END.test(text) || QUESTION_BAN.test(question)) && !SK("speech")) return { ok: false, code: "speech", hit: "formal" };
  let qEff = question; let body = text; // 질문 문장(새 형식은 본문 마지막 문장) / 질문을 뺀 본문
  if (legacy) {
    if ([...question].length > 80 || !question.endsWith("?") || (question.match(/\?/g) ?? []).length !== 1) return { ok: false, code: "schema", hit: "question" };
    if (/[?？]/.test(text)) return { ok: false, code: "text-q" };
  } else {
    const qs = text.match(/[^.!?？]+[?？]/g) ?? [];
    if (qs.length > 1) return { ok: false, code: "text-q" };
    if (qs.length === 1) {
      const last = text.match(/[^.!?？]+[.!?？]*$/)?.[0]?.trim() ?? "";
      if (qs[0].trim() !== last) return { ok: false, code: "text-q" }; // 물음은 본문 마지막에만
      qEff = qs[0].trim(); body = text.replace(qs[0], " ").trim();
      if (QUESTION_BAN.test(qEff) && !SK("speech")) return { ok: false, code: "speech", hit: "formal" };
    } else qEff = "";
  }
  if (qEff && !ctx.reply && !Q_FORM.test(qEff) && !SK("qform")) return { ok: false, code: "qform" };

  if (/어요\s*소식|습니다\s*소식|[했한]다는?\s*소식/.test(text) && !SK("join")) return { ok: false, code: "join", hit: text.match(/.{0,8}소식/)?.[0] }; // 동향 종결형을 '소식'에 그대로 이어 붙인 비문
  if (ctx.ratio) { // 비율어는 코드가 넘긴 표현을 그대로 쓴 경우만(변형 폐기)
    let rest = text;
    for (const t of [...ctx.ratio].sort((x, y) => y.length - x.length)) rest = rest.split(t).join("○");
    const m = rest.match(RATIO_RE);
    if (m) return { ok: false, code: "ratio", hit: m[0] };
  }
  if ((text.match(CLICHE) ?? []).length >= 3 && !SK("cliche")) return { ok: false, code: "cliche" }; // 막연한 고민·생각 상투어 3회 이상(2회까지 통과)
  if (FORM_BAN.test(text) && !SK("form")) return { ok: false, code: "form" };
  for (const sen of sentences) { // 종목 평가: 구성 종목 이름과 같은 문장의 실적·회복 같은 기업 상태어
    if (ctx.names.some((n) => n && sen.includes(n)) && STATE_RE.test(maskNames(sen, ctx))) return { ok: false, code: "eval", hit: maskNames(sen, ctx).match(STATE_RE)?.[0] ?? "state" }; // 이름 속 낱말(배당성장)은 상태 서술이 아니다
  }
  if (qEff && STATE_Q_RE.test(maskNames(qEff, ctx))) return { ok: false, code: "eval", hit: `q:${maskNames(qEff, ctx).match(STATE_Q_RE)?.[0] ?? ""}` };
  if (qEff && ctx.qKeys && !ctx.qKeys.some((k) => qEff.includes(k)) && !DEICTIC.test(qEff)) return { ok: false, code: "qvague" };
  if (ctx.topOk && ctx.entities) { // '가장 큰/많은' 문장에는 실제 1위만
    for (const sen of sentences) {
      if (!SUPER_RE.test(sen)) continue;
      const bad = ctx.entities.find((e) => sen.includes(e) && !ctx.topOk!.some((t) => t === e || (t.includes(e) && e.length >= 2)));
      if (bad) return { ok: false, code: "top", hit: bad };
    }
  }
  for (const sen of sentences) { // 종목 이름 나열(한 문장에 3개 이상) 폐기 — 구성은 카드에 있다
    if (!ctx.reply && ctx.names.filter((n) => n && sen.includes(n)).length >= 3 && (ctx.target || !SK("list"))) return { ok: false, code: "list" };
  }
  // '제 계좌는 ~' 같은 일상 말은 허용하고 '계좌번호'만 연락처 규칙으로 거절한다
  const mask = (x: string): string => { const m = maskNumbers(maskNames(x, ctx), ctx); return m.replace(/계좌(?!\s?번호)/g, "○").replace(/회사(?=라|만)/g, "회○").replace(/포트폴리오/g, "포트폴리○"); }; // "회사라서"·"회사만"이 사라(권유)·사만(수)으로 오탐되지 않게
  const mt = mask(body), mq = mask(qEff);
  const c = commonChecks([mt, mq]);
  if (c && !c.ok) return { ok: false, code: c.code, hit: c.hit };

  for (const [src, isQ] of [[mt, false], [mq, true]] as const) {
    if (!src) continue;
    const norm = normalizeText(src), stripped = stripText(src);
    const pm = predictMatch(src);
    if (pm) return { ok: false, code: "predict", hit: pm.name, word: pm.word };
    if (EVENT_TIME.test(stripped)) return { ok: false, code: "event" };
    if (TIME_WORDS.test(stripped) && TRADE_NO_WEIGHT.test(stripped)) return { ok: false, code: "timetrade", hit: `${stripped.match(TIME_WORDS)?.[0]}+${stripped.match(TRADE_NO_WEIGHT)?.[0]}` };
    if (BAD_FIRST_ACT.test(stripped)) return { ok: false, code: "act", hit: stripped.match(BAD_FIRST_ACT)?.[0] };
    if (!isQ && BAD_SECOND.test(stripped)) return { ok: false, code: "second" };
    const evalRe = isQ ? BAD_EVAL_Q : BAD_EVAL;
    if (evalRe.test(stripped)) return { ok: false, code: "eval", hit: stripped.match(evalRe)?.[0] };
    if (BAD_PRICE_EMO.test(norm)) return { ok: false, code: "price-emotion" };
    if (BAD_HOLD_REASON.test(stripped)) return { ok: false, code: "hold-reason" };
    if (BAD_MERIT.test(stripped)) return { ok: false, code: "merit" };
    if (ACT_SENTENCE.test(stripped)) return { ok: false, code: "act", hit: stripped.match(ACT_SENTENCE)?.[0] };
    if (isQ && (ACTION_INTENT.test(stripped) || BAD_Q_ACTION.test(src))) return { ok: false, code: "q-action" };
    const nm = otherNameHit(stripped, "");
    if (nm) return { ok: false, code: "name", hit: nm };
    for (const n of PERSONA_NAMES) if (stripped.includes(n)) return { ok: false, code: "persona-name" };
    if (ctx.persona === "doam" && (DOAM_BAN.test(norm) || DOAM_BAN.test(stripped))) return { ok: false, code: "doam" };
    if (ctx.persona === "daon" && DAON_TIME.test(stripped)) return { ok: false, code: "daon" };
    if (ctx.persona === "haram" && HARAM_BAN.test(stripped)) return { ok: false, code: "persona" };
    if (ctx.persona === "gaon" && GAON_BAN.test(norm)) return { ok: false, code: "persona" };
  }
  if (ctx.qKeys && !ctx.newsRe && ![...ctx.qKeys, ...PURPOSE_EXTRA].some((k) => sentences.slice(0, 3).some((s) => s.includes(k)))) return { ok: false, code: "purpose", hit: sentences[0].slice(0, 30) }; // 첫 두 문장 안에 글의 목적(구성·분야·주제 말)이 보여야 한다. hit = 실패 문장 앞 30자(preview 상세 응답용)
  { const pc = (text.match(/\d+\s?%/g) ?? []).map((x) => x.replace(/\s/g, "")); const dup = pc.find((x, i) => pc.indexOf(x) !== i); if (dup && (ctx.target || !SK("dup"))) return { ok: false, code: "dup", hit: dup }; } // 같은 % 숫자를 한 글에서 두 번 말하지 않는다
  { const lastS = sentences[sentences.length - 1] ?? ""; if (EMPTY_END.test(lastS) && !SK("vague")) return { ok: false, code: "vague", hit: lastS.slice(-14) }; } // '명확해졌어요'·'한눈에 들어와요' 같은 내용 없는 소감 종결
  { const sb = text.match(SEEN_BAN)?.[0]; if (sb) return { ok: false, code: "speech", hit: sb }; }
  { const rp = hasRep(maskNames(text, ctx)); if (rp && !SK("rep")) return { ok: false, code: "rep", hit: rp }; } // 같은 구절(6자 이상) 반복 — 라벨을 통째로 되풀이하지 않기
  if (ctx.purposeKind === "concern" && ctx.needPct && !/\d+\s?%/.test(text)) return { ok: false, code: "nopct", hit: sentences[0].slice(0, 20) }; // 고민 글은 카드 %를 1번 이상 말한다
  if (ctx.reason && ctx.reason.tokens.length === 0) { // 구성 이유 글: 이유(담으려고)와 점검 행동이 한 문장에 섞이면 어색 — 점검은 목적 문장으로 분리
    const bad = sentences.find((x) => /(?:담|넣|고르|나누|섞|두|사|가지|들)(?:으)?려고|(?:담|넣|골라|나눠|섞|둬|사|가지|들)고\s?싶어서/.test(x) && /점검|살펴|훑|돌아봤|들여다|체크|짚어/.test(x));
    if (bad && !SK("ract")) return { ok: false, code: "ract", hit: bad.slice(0, 24) };
  }
  if (META_RE.test(text) && !SK("meta")) return { ok: false, code: "meta", hit: text.match(META_RE)?.[0] };
  if (ctx.material?.length) { const tx = stripText(text); for (const m of ctx.material) { const ms = stripText(m); for (let i = 0; i + 10 <= ms.length; i++) { const w = ms.slice(i, i + 10); if (tx.includes(w) && !SK("copy")) return { ok: false, code: "copy", hit: "소재" }; } } }
  if (ctx.reason) { // 글마다 '내 이유' 문장 1개 필수 — 소재 이름(토큰)이 빠지면 하드 폐기, 이유 표지만 빠지면 검토자가 고치게 힌트(why0m)로 넘기되 고쳐지지 않으면 글을 쓰지 않는다
    const tokOk = ctx.reason.tokens.length === 0 || ctx.reason.tokens.some((t) => text.includes(t)), markOk = REASON_MARK.test(text) || !!ctx.taxLines?.some((t) => text.includes(t)); // 코드 세금 문장도 이유 문장이다
    if (!tokOk) return { ok: false, code: "why0", hit: `${ctx.reason.tokens[0] ?? "이유"}/토큰` };
    if (!markOk && !SK("why0m")) return { ok: false, code: "why0", hit: `${ctx.reason.tokens[0] ?? "이유"}/표지` };
  }
  if (ctx.purposeKind) { // 글 목적: 첫 문장이 목적을 직접 말하고 마무리가 목적과 맞아야 한다
    if (!firstSentenceOk(ctx.purposeKind, sentences[0])) return { ok: false, code: "purpose0", hit: sentences[0].slice(0, 24) };
    if (ctx.purposeKind === "share") { const v = sentences.find((x) => vagueFeel(x, ctx.names)); if (v && !SK("vagfeel")) return { ok: false, code: "vagfeel", hit: v.slice(0, 24) }; } // 공유 글의 느낌 문장도 구체 대상(분야·기간·종목)과 함께
    const resultLine = !!ctx.target && ctx.purposeKind === "review"; // 정기 점검 글: %는 글 어딘가에 있으면 되고 마지막은 결과 한 줄
    const e = resultLine ? (/[?？]\s*$/.test(text) || (ctx.needPct && !/\d+\s?%/.test(text)) ? "pend" : null) : endingCheck(ctx.purposeKind, ctx.taxLines?.some((t) => text.includes(t)) ? sentences.filter((x) => !CODE_TAX.has(x)) : sentences, text, ctx.names, !!ctx.needPct); // 코드 세금 문장은 문장 수·끝맺음 계산에서 뺀다
    if (e) return { ok: false, code: e, hit: sentences[sentences.length - 1].slice(-14) };
  }
  if (ctx.target) { // 대상 불일치('엔비디아 25%'를 말하고 '국내 쪽은?')는 내보내지 않는다
    const raw = text.match(/[^.!?？]+[.!?？]*/g)?.map((x) => x.trim()).filter(Boolean) ?? [];
    const off = targetMismatch(raw, ctx.names, (ctx.entities ?? []).filter((e) => !ctx.names.includes(e)));
    if (off) return { ok: false, code: "target", hit: off.slice(0, 24) };
    const why = ctx.persona === "doam" ? sectorReasonMismatch(raw) : reasonMismatch(raw, ctx.names, (ctx.entities ?? []).filter((e) => !ctx.names.includes(e)));
    if (why) return { ok: false, code: "whyfact", hit: why.slice(0, 24) };
    const frame = openingFrame(raw[0] ?? "", ctx.names);
    if (ctx.todayFirsts?.some((f) => openingFrame(f, ctx.names) === frame)) return { ok: false, code: "same0", hit: raw[0]?.slice(0, 24) };
    if (ctx.purposeKind === "review" && CODE_FACT_RE.test((raw[raw.length - 1] ?? "").trim())) return { ok: false, code: "nofeel", hit: raw[raw.length - 1].slice(-14) }; // 점검 글은 사실 나열로 끝내지 않고 결과 한 줄
  }
  if (ctx.concrete && ctx.purposeKind !== "review") { // 점검 글: 마지막이 '~%예요/네요' 같은 사실 단정으로만 끝나면 폐기(느낌 어휘·물음이 있으면 통과)
    const last = sentences[sentences.length - 1];
    if (!/[?？]\s*$/.test(text) && !FEEL.test(last) && /\d+\s?%[^.]{0,10}(?:예요|이에요|네요|이네요|입니다)$/.test(last)) return { ok: false, code: "nofeel", hit: last.slice(-14) };
  }
  if (/(?:어떤|무슨|뭘|무엇을)\s?항목|항목[을를으로]*\s?(?:먼저|다시|살필|볼지)|항목부터|항목\s?위주/.test(text + " " + question) && !SK("vague")) return { ok: false, code: "vague", hit: "항목" }; // 막연한 '항목' 표현 — 구체 대상(국내 비중·한 종목 비중·ETF 비율)을 말해야 한다
  if (ctx.concrete && !ctx.concrete.some((k) => text.includes(k)) && !SK("vague")) return { ok: false, code: "vague", hit: sentences[0].slice(0, 20) };
  if (/항목/.test(text)) return { ok: false, code: "item", hit: "항목" }; // 입력 라벨의 '항목'을 본문에 노출하지 않는다('환율 같은 항목은')
  if (/\d/.test(mt) || /\d/.test(mq)) return { ok: false, code: "num" };
  if (ctx.recent && ctx.recent.length) { // 다양성 — 최근 글과 첫 어절이 같거나 마지막 어미가 둘 이상 같으면 다시
    const stripF = (t: string): string => (t.match(/[^.?!]+[.?!]?/g) ?? [t]).filter((x) => !CODE_FACT_RE.test(x.trim()) && !CODE_TAX.has(x.trim().replace(/[.!?]+$/, ""))).join(" ").trim() || t; // 코드가 만든 사실 문장(정해진 틀)은 중복 비교에서 뺀다
    const fw = firstWordOf(text), en = endingOf(stripF(text));
    const key = (t: string): string => (GENERIC_FIRST.has(firstWordOf(t)) ? t.trim().split(/\s+/).slice(0, 2).join(" ") : firstWordOf(t)); // '제'·'요즘' 같은 흔한 첫 어절은 두 어절째까지 비교(공유 글이 모두 '제 …'로 시작)
    if (ctx.recent.some((r) => key(r) === key(text))) return { ok: false, code: "same", hit: fw };
    const mine = shingles(maskNames(stripF(text), ctx)); // 종목 이름(여러 어절)은 같은 이름이 반복돼도 복제가 아니다 // 최근 5글과 3어절 이상 겹치는 구절(예: few-shot 고유 구절 '눈에 밟혀요')이 있으면 다시
    for (const r of ctx.recent) { const o = shingles(maskNames(stripF(r), ctx)); const hit = [...mine].find((g) => o.has(g)); if (hit) return { ok: false, code: "same", hit }; }
    if (ctx.recent.filter((r) => endingOf(stripF(r)) === en).length >= 2) return { ok: false, code: "same", hit: en };
  }
  return { ok: true, text, question };
}
