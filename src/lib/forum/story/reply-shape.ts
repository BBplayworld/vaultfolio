// AI 댓글(첫 댓글·이어 댓글)의 알맹이 검사 — 답 1~2문장 + 되묻는 물음 1문장, 빈말·하지 않은 행동·예시 베끼기 폐기
import { claimsPeriod, periodOf, shareLines, topicOfContext, type PostContext } from "./post-context";
import { splitSentences } from "./text";
import type { PersonaId } from "../types";
import type { SPost } from "./types";

// 답의 모양 — 답·보탬 1~2문장 + 되묻는 물음 1문장. 하지 않은 행동·빈 공감은 폐기
const ACTING = /(?:비교|찾아|지켜|살펴|알아|확인|공부|들여다|읽어)[가-힣]{0,3}\s?(?:보)?는\s?중|(?:하는|보는)\s?중이|자꾸\s?(?:보게|찾게|생각)|(?:고민해|생각해|살펴|찾아|알아|따져)\s?보게\s?(?:돼|되)|(?:비교해|찾아|살펴|알아|읽어)\s?봤|(?:해|아|어|려|켜|워|와|써|봐)\s?(?:봤|보았)|(?:매일|날마다|아침마다|틈틈이)[^.?!]{0,25}(?:확인|챙겨|들여다|체크)/;
const ONGOING = /(?:보|읽|찾아보|살펴보|챙겨보|살피|챙기|확인하|비교하|공부하|들여다보|지켜보|알아보|따라가|정리하|기록하|점검하)고\s?있/;
const EMPTY = /관심(?:이|을)?\s?(?:많|가요|갑니다|가네|가져|생|있)|알고\s?싶|흥미(?:롭|가)|눈길|눈여겨|(?:저도|저\s?역시)[^.!?]{0,30}(?:궁금|고민|모르|생각)|잘\s?모르|모르겠|궁금(?:해요|하네요|해지네요|했어요)[.!]?$|생각하게\s?(?:돼|되)|^(?:좋은\s?(?:말씀|질문|지적)|공감|맞아요|그렇군요)[^.!]{0,10}[.!]$/;
// 알맹이 없는 답('제 생각을 먼저 살펴봐요·장기 관점을 유지해요')과 이상한 되물음
// eslint-disable-next-line security/detect-unsafe-regex -- 고정 패턴, 500자 이하 AI 댓글에만 적용
const HOLLOW = /제\s?생각을|(?:방식|관점|부분|흐름)을?\s?(?:먼저\s?)?(?:살펴|유지|생각|고려)|살피며|궁금해하시는/;
// 기준 물음의 답에 있어야 하는 구체적인 기준 — 한 곳의 상한, 나누는 방식, 들고 갈 기간·쓸 돈, 겹침. '시기를 먼저 봐요'처럼 항목 이름만 대는 답은 통과하지 못한다
const CRITERION = /상한|(?:한\s?(?:종목|곳|분야|업종|회사|쪽)|가장\s?큰\s?(?:곳|종목|것|분야|쪽))[^.?!]{0,20}(?:넘|이하|안에서|까지|정도|몰)|(?:지수|묶음)[^.?!]{0,20}(?:개별|회사|종목)|(?:개별|회사)[^.?!]{0,20}(?:지수|묶음)|보유\s?기간|(?:들고|가져|묶어)\s?(?:갈|둘)\s?(?:수\s?있|기간)|(?:몇|여러)\s?해|오래\s?(?:들고|가져|둘|갈)|(?:쓸|필요한)\s?(?:돈|시점|때|일)|(?:돈|자금)[^.?!]{0,10}(?:쓸|쓰|필요)|겹치|몰리|치우치|(?:흔들|내려|떨어)[^.?!]{0,20}(?:버틸|견딜|감당|잠)|배당[^.?!]{0,15}(?:꾸준|유지|이어|줄지)|이해(?:할\s?수\s?있|하는|되는)[^.?!]{0,10}(?:회사|사업|곳|상품)|사업[^.?!]{0,20}이해|기간[^.?!]{0,12}(?:길|짧|따라)|현금\s?흐름|변동[^.?!]{0,10}(?:크|작|감당)/;
// 비중·크기를 '어느 정도'로 묻는 말
const SIZE_ASK = /^(?=[\s\S]*(?:비중|비율|퍼|프로|담|두는|두세|둘|까지))[\s\S]*(?:어느 정도|얼마나(?!\s?자주)|어디까지|몇\s?(?:퍼|프로))/;
// 때를 묻는 두 축 — 보유 기간(얼마나 오래)과 점검 주기(얼마나 자주). 물음 문장에서만 본다
const QUESTION_END = /[?？]$|(?:까요|나요|세요|가요|죠|니까)[.~!]*$/;
// eslint-disable-next-line security/detect-unsafe-regex -- 고정 패턴, 500자 이하 댓글에만 적용
const HOLD_STRONG = /얼마나\s?(?:더\s?)?오래|언제까지|몇\s?(?:년|해)|보유\s?기간/;
const HOLD_WEAK = /장기|들고\s?(?:가|갈|계)/;
const OTHER_ASK = /어떤|무슨|어떻게|무엇|뭘|왜|어디|어느|비중|기준|얼마/; // 약한 신호는 다른 것을 묻는 말이 없을 때만
// eslint-disable-next-line security/detect-unsafe-regex -- 고정 패턴, 500자 이하 댓글에만 적용
const FREQ_ASK = /얼마나\s?자주|몇\s?번|주기|자주\s?(?:확인|보|열|들여다)|확인(?:을\s?)?(?:하|해)/;
export function timeAxis(asked: string): "hold" | "freq" | null {
  const q = splitSentences(asked).filter((s) => QUESTION_END.test(s));
  const hold = q.some((s) => HOLD_STRONG.test(s) || (HOLD_WEAK.test(s) && !OTHER_ASK.test(s) && !FREQ_ASK.test(s)));
  const freq = q.some((s) => FREQ_ASK.test(s));
  return hold === freq ? null : hold ? "hold" : "freq";
}
/** 때를 묻는 글이면 모델 입력에 답하는 축을 알려 준다 — 없으면 % 규칙으로만 답해 전부 폐기된다 */
export function axisGuide(asked: string): { 답하는법: string } | Record<string, never> {
  const axis = timeAxis(asked);
  if (!axis) return {};
  return { 답하는법: axis === "hold"
    ? "보유 기간을 묻습니다. 첫 문장은 '저는 몇 해는 두고 보려고 해요'·'쓸 일이 생길 때까지 두려고 해요'처럼 얼마나 오래 둘지로만 답하고 %·상한·점검 주기(한 번·마다·자주)는 말하지 마세요. 예시 문장을 그대로 베끼지 마세요."
    : "점검 주기를 묻습니다. 첫 문장은 '저는 한 달에 한 번쯤 봐요'처럼 얼마나 자주 보는지로만 답하고 %·상한·보유 기간은 말하지 마세요. 예시 문장을 그대로 베끼지 마세요." };
}
// 주기 표현('일 년에 한 번·해마다')은 기간이 아니다 — 지운 뒤에 기간 말을 찾는다
// eslint-disable-next-line security/detect-unsafe-regex -- 고정 패턴, 500자 이하 댓글에만 적용
const CADENCE = /(?:(?:[일한두세]|\d+)\s?)?(?:년|해|달|주|분기|개월)(?:에\s?(?:[한두세]|\d+)\s?번|마다)(?:쯤|씩|은|만)?|매(?:년|달|주|일|해)/g;
const HOLD_SAY = /(?:\d+|[일이삼오십]|몇|여러|수)\s?(?:년|해(?![야서도])|개월)|[한두세네]\s?해|평생|은퇴|(?:쓸|필요할|필요해질|생길)\s?[^.?!]{0,8}때까지|(?:돈|자금|일)[^.?!]{0,12}전까지|오래|장기|길게/;
const FREQ_SAY = /(?:[한두세]|\d+)\s?번|번[쯤씩]|마다|자주|매(?:일|주|달|년)|분기|가끔|때만|거의\s?안|날에/;
const axisOk = (asked: string, first: string): boolean => {
  const axis = timeAxis(asked);
  return axis === "hold" ? HOLD_SAY.test(first.replace(CADENCE, " ")) : axis === "freq" ? FREQ_SAY.test(first) : true;
};
// 물음 종류별로 답에 있어야 하는 말 — 주기는 때, 정도는 크기, 기준은 구체적인 조건
const ANSWERS: [RegExp, RegExp][] = [
  [/주기|얼마나 자주|얼마나 오래|몇\s?년|언제/, /해|년|동안|오래|분기|한 달|매달|달에|개월|해에|해마다|일 년|년에|주에|주마다|때마다|때만|때\s|번/],
  [SIZE_ASK, /\d+\s?(?:%|퍼센트)/], // 크기를 물었으면 자기 규칙을 %로 답한다('넘기지 않게'만으로는 답이 아니다)
  [/기준/, CRITERION],
];
// '상한'·'규칙'을 말하면 어떻게 적용하는지까지
const LIMIT_WORD = /상한|하한|규칙/;
// '기준' 물음의 낱말 확인은 참고용 — 낱말이 없어도 판정이 통과시키면 쓴다(weak). 크기·때를 물은 경우는 낱말이 없으면 폐기
const APPLIED = /넘(?:기)?지|않게|않도록|넘으면|넘기면|안에서|이하로|까지만|나머지|보다\s?(?:커|크|많)/;
export const answers = (comment: string, first: string): boolean =>
  axisOk(comment, first) && ANSWERS.every(([q, a], i) => (i < 2 && timeAxis(comment)) || !q.test(comment) || a.test(first)) && (!/기준/.test(comment) || !LIMIT_WORD.test(first) || APPLIED.test(first));
// 답글에 쓰지 않는 말(금액·수량)과, 상대 글·댓글에 나온 적이 있어야 되물을 수 있는 대상
const AMOUNT = /금액|액수|수량|원금|투자금|몇\s?주(?![가-힣])|얼마(?:씩|어치)/;
const SUBJECTS = ["환율", "금리", "배당", "세금", "채권", "현금", "실적", "계좌", "지수", "매수", "매도", "수익", "손실", "해외", "국내"];
export function offTarget(text: string, ground: string): boolean {
  const back = splitSentences(text).at(-1) ?? "";
  return AMOUNT.test(text) || SUBJECTS.some((w) => back.includes(w) && !ground.includes(w));
}
export function followShape(text: string): "acting" | "empty" | "shape" | null {
  const s = splitSentences(text);
  if (ACTING.test(text) || s.some((x) => !/[?？]$/.test(x) && ONGOING.test(x))) return "acting";
  if (s.length < 2 || s.length > 3 || !/[?？]$/.test(s[s.length - 1]) || /[?？]$/.test(s[0])) return "shape";
  return s.slice(0, -1).some((x) => EMPTY.test(x)) || HOLLOW.test(text) ? "empty" : null;
}

// 되묻는 물음이 사람이 이미 물은 것과 같은 뜻인지 — 물음 종류(기준·정도·주기)가 겹치거나 글자가 절반 넘게 같다
// eslint-disable-next-line security/detect-unsafe-regex -- 고정 패턴, 500자 이하 댓글에만 적용
const ASKS: RegExp[] = [/기준|(?:어떤|무슨)\s?(?:점|것|걸)(?:을|를)?\s?(?:(?:주로|먼저|가장)\s?)?(?:중요|보|살피|따지)|(?:주로|먼저)\s?(?:보|살피|따지)|(?:무엇|뭘)\s?(?:을\s?)?(?:보|살피|따지)|보는\s?점|(?:어떤|무슨)\s?(?:방식|방법|원칙|잣대)|어떻게\s?(?:정하|정해|나누|나눠|맞추|맞춰)/, /어느\s?정도|얼마나(?!\s?자주)|어디까지|몇\s?(?:퍼|프로)/, /주기|얼마나\s?자주|언제/];
export function echoes(text: string, asked: string): boolean {
  const back = splitSentences(text).at(-1) ?? "";
  if (ASKS.some((q) => q.test(asked) && q.test(back))) return true;
  const a = grams(back);
  return splitSentences(asked).some((s) => overlap(a, grams(s)) >= 0.6);
}
// 숫자를 말로 푼 비율('열에 하나'·'네 개 중 하나'·'10분의 1') — %로 쓰게 한다
const WORD_RATIO = /(?:열|스무|백|다섯|여섯|일곱|여덟|아홉|네|넷|세|셋)\s?(?:칸|조각|개|곳)?\s?(?:에|중에?|가운데)\s?(?:하나|한|둘|두|셋|세|넷|아홉)|두\s?(?:칸|조각|개)\s?(?:중에?|가운데)|[0-9일이삼사오십]\s?분의\s?[0-9일이삼]|[이삼사]\s?할(?:까지|정도|만큼|을|이하|로)/;
// AI가 %를 쓸 수 있는 곳은 자기 가상 구성의 규칙 문장뿐 — 5% 단위, 물음·권유·수익 이야기와 섞이면 폐기
const PCT = /(\d[\d.]*)\s?(?:%|퍼센트)/g;
const RULE_SAY = /넘기(?:지|면)|넘(?:지|으면)|까지|이하|안에서|안쪽|상한|정도/;
// % 문장에는 무엇의 크기인지가 있어야 한다('저는 35%까지만 둬요' 폐기)
const RULE_TARGET = /종목|분야|업종|회사|상품|ETF|주식|배당|지수|채권|현금|리츠|한\s?(?:곳|쪽)|큰\s?(?:곳|쪽|것)/;
const NOT_OWN_RULE = /두세요|하세요|보세요|가세요|시길|시는\s?게|해야|해\s?보|좋아|좋겠|좋습|추천|권(?:해|하|장)|낫|적당|바람직|드려|다들|보통|여러분|수익|손실|이익|오르|오를|내리|내릴|빠지|하락|상승|목표|금리|환율|세금|세율|배당률|분배율/;
export function selfRulePcts(text: string): { nums: string[]; bad?: string } {
  const nums: string[] = [];
  for (const s of splitSentences(text)) {
    for (const m of s.matchAll(PCT)) {
      const n = Number(m[1]);
      if (!Number.isInteger(n) || n < 5 || n > 95 || n % 5 !== 0 || /[?？]$/.test(s) || !RULE_SAY.test(s) || !RULE_TARGET.test(s) || NOT_OWN_RULE.test(s)) return { nums, bad: m[0] };
      nums.push(String(n));
    }
  }
  return { nums };
}
const SIZE_TOPIC = /비중|비율|어느\s?정도|어디까지|몇\s?(?:퍼|프로)|기준|상한|^(?=[\s\S]*(?:몫|%|어떻게))[\s\S]*(?:나누|나눠|나눌)/;
// 분야를 물었으면 분야로, 종목을 물었으면 종목으로 크기를 답한다
const asksSector = (asked: string) => /분야|업종/.test(asked) && !/종목|회사/.test(asked);
export function wrongUnit(asked: string, text: string): boolean {
  const said = splitSentences(text).filter((s) => /\d\s?(?:%|퍼센트)/.test(s)).join(" ");
  if (!said) return false;
  if (!SIZE_TOPIC.test(asked)) return true; // 크기·기준을 묻지 않았는데 % 규칙을 꺼내면 딴 이야기
  if (asksSector(asked)) return !/분야|업종/.test(said);
  return /종목/.test(asked) && !/분야|업종/.test(asked) && /분야|업종/.test(said) && !/종목|회사/.test(said);
}
// 고정 답의 대상을 물음의 말(분야)로 바꾼다
const TO_SECTOR: [string, string][] = [["한 종목이", "한 분야가"], ["한 곳이", "한 분야가"], ["한 곳을", "한 분야를"], ["한곳을", "한 분야를"], ["한곳에", "한 분야에"], ["가장 큰 곳도", "가장 큰 분야도"]];
const bySector = (t: string) => TO_SECTOR.reduce((x, [a, b]) => x.split(a).join(b), t);
/** 답글(첫 댓글·이어 댓글)의 알맹이 문제 코드 — 없으면 null */
export function replyProblem(text: string, asked: string, ground = asked, theirs = asked): "acting" | "empty" | "shape" | "copy" | "echo" | "target" | "ratio" | "weak" | null {
  const first = splitSentences(text)[0] ?? "";
  const hard = followShape(text) ?? (WORD_RATIO.test(text) ? "ratio" : null) ?? (copied(text) ? "copy" : !axisOk(asked, first) || (!timeAxis(asked) && ANSWERS.slice(0, 2).some(([q, a]) => q.test(asked) && !a.test(first))) ? "empty" : echoes(text, asked) ? "echo" : offTarget(text, ground) || wrongUnit(asked, text) || claimsPeriod(text, periodOf(theirs)) ? "target" : null);
  return hard ?? (answers(asked, first) ? null : "weak");
}

// 지시문에 예시로 쓰였던 답 — 모델이 그대로 베껴 스레드마다 같은 말이 달리는 것을 막는다
const EXAMPLES = [
  "업종이 서로 겹치지 않는지를 기준으로 봐요", "가장 큰 곳이 전체 반을 넘지 않게 두는 편이에요", "분기에 한 번쯤 다시 보는 편이에요",
  "한 종목이 크게 흔들려도 괜찮은지를 기준으로 봐요", "가장 큰 것이 절반을 넘지 않게 두는 편이에요",
];
const grams = (x: string): Set<string> => { const t = x.replace(/[^가-힣A-Za-z]/g, ""); return new Set(Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2))); };
const overlap = (a: Set<string>, b: Set<string>): number => (a.size + b.size ? (2 * [...a].filter((g) => b.has(g)).length) / (a.size + b.size) : 0);
/** 문장 중 하나가 예시와 거의 같은가(글자 두 개 묶음 겹침 0.75 이상) */
export function copied(text: string): boolean {
  return splitSentences(text).some((s) => {
    const a = grams(s);
    return EXAMPLES.some((e) => overlap(a, grams(e)) >= 0.75);
  });
}

/** 그 AI가 글에 붙인 가상 구성들의 가장 큰 보유 % — 이보다 작은 상한을 말하면 자기 구성과 어긋난다 */
export const personaMax = (posts: SPost[], persona: PersonaId): number =>
  Math.max(0, ...posts.flatMap((p) => (p.ai?.p !== persona || !p.attach ? [] : p.attach.kind === "holdings" ? p.attach.items.map((i) => i.pct5 ?? 0) : p.attach.buckets.map((b) => b.pct5))));
export const belowOwn = (text: string, min: number): boolean => selfRulePcts(text).nums.some((n) => Number(n) < min);
/** 두 글에 거의 같은 문장이 있는가(글자 두 개 묶음 겹침). 답 문장(물음 아님)은 말머리·핵심이 같고 끝만 바꾼 것도 같은 말로 본다 */
export const saidAlready = (text: string, said: string[], min = 0.85): boolean =>
  splitSentences(text).some((a) => said.some((x) => splitSentences(x).some((b) => overlap(grams(a), grams(b)) >= (/[?？]$/.test(a) || /[?？]$/.test(b) ? min : Math.min(min, 0.6)))));

/** 검사를 통과한 후보가 없거나 판정에서 모두 탈락했을 때 코드가 쓰는 답 — 물음 종류별 여러 문장. %는 자기 규칙 5% 단위뿐 */
const FALLBACK: [RegExp, string[]][] = [
  [/주기|얼마나\s?자주|얼마나\s?오래|몇\s?년|언제/, [
    "저라면 다시 볼 날을 미리 정해 두고 그때 비중을 살필 것 같아요. 보통 어떤 때 다시 들여다보게 되세요?",
    "저는 달이 바뀔 때 한 번 몰아서 보는 편이에요. 중간에 다시 열어 보는 건 어떤 때세요?",
    "제 경우에는 석 달에 한 번쯤을 정해 두고 봐요. 그 사이에 궁금해질 때는 어떻게 하세요?",
    "저는 새로 돈을 넣는 날에 같이 살펴보는 편이에요. 어떤 날을 기준으로 삼으세요?",
  ]],
  [SIZE_ASK, [
    "저는 한 종목이 전체의 20%를 넘기지 않게 두는 편이에요. 지금은 어느 쪽이 가장 신경 쓰이세요?",
    "제 경우에는 한 곳을 25%까지만 두려고 해요. 비중이 커졌다고 느낄 때는 어떻게 하세요?",
    "저는 가장 큰 곳도 30% 안에서 두는 편이에요. 어떤 때 지키기 어려우셨어요?",
    "저는 한곳을 40% 안에서만 두려고 해요. 요즘 마음이 가는 곳은 어디세요?",
    "제 상한은 한곳에 50%까지예요. 어떤 계기로 그 선을 고민하게 되셨어요?",
  ]],
  // '나눠 봐요·나눌게요'는 공유한다는 뜻 — 비중 나누기는 몫·%·어떻게와 함께일 때만(비중·기준은 그 말만으로)
  [/기준|비중|비율|^(?=[\s\S]*(?:몫|%|어떻게))[\s\S]*(?:나누|나눠|나눌)/, [
    "저라면 한 곳이 크게 내려가도 전체를 버틸 수 있는지를 기준으로 볼 것 같아요. 어떤 부분이 가장 고민되세요?",
    "저는 그 돈을 언제 쓸지부터 따져서 나누는 편이에요. 돈을 쓸 때는 어떻게 잡아 두셨어요?",
    "제 경우에는 왜 담았는지 한 줄로 말할 수 있는지를 먼저 봐요. 그때 가장 끌린 점은 무엇이었어요?",
    "저는 겹치는 회사가 많은지부터 확인하고 나눠요. 겹친다고 느낀 곳은 어떤 쪽이었어요?",
  ]],
  [/.?/, [
    "저라면 왜 이렇게 골랐는지부터 한 줄 적어 두고 천천히 볼 것 같아요. 처음 이 생각을 하게 된 계기는 어떤 거였어요?",
    "저는 오래 둘 기간을 먼저 정해 두는 편이에요. 어떤 기간을 생각하고 계세요?",
    "제 경우에는 마음이 불편해지는 때를 적어 두고 다시 읽어요. 어떤 순간이 가장 신경 쓰였어요?",
    "저는 새 이야기를 들으면 담은 이유와 맞는지부터 맞춰 봐요. 요즘 눈여겨보는 부분은 어디세요?",
  ]],
];
const TIME_FALLBACK: Record<"hold" | "freq", string[]> = {
  hold: [
    "저는 적어도 몇 해는 두고 보려고 해요. 중간에 마음이 흔들리는 건 어떤 때세요?",
    "저는 담을 때 십 년쯤 길게 보는 편이에요. 오래 가져가기로 한 계기가 있으셨어요?",
    "저는 그 돈을 쓸 일이 생길 때까지 두는 편이에요. 쓸 계획은 따로 잡아 두셨어요?",
    "제 경우에는 은퇴할 때까지 오래 가져갈 생각이에요. 그 사이에 지키고 싶은 원칙이 있으세요?",
  ],
  freq: [
    "저는 달마다 한 번 몰아서 보는 편이에요. 중간에 다시 열어 보는 건 어떤 때세요?",
    "제 경우에는 석 달에 한 번쯤을 정해 두고 봐요. 그 사이에 궁금해질 때는 어떻게 하세요?",
    "저는 새로 돈을 넣는 날마다 같이 살펴보는 편이에요. 어떤 날을 기준으로 삼으세요?",
    "저는 큰 소식이 있을 때만 다시 보는 편이에요. 평소에는 어떤 때 열어 보세요?",
  ],
};
/** 같은 글에 이미 있는 문장(said)을 피해 고른다. min: 글쓴 AI의 가장 큰 보유 % — 그보다 작은 상한은 말하지 않는다. 남는 문장이 없으면 null */
// ctx: 글·댓글에서 뽑은 대상. share: 물음 없는 글의 첫 댓글(대상 틀), 그 밖은 "○○ 이야기네요."를 앞에 붙인다. 대상이 없거나 이미 쓴 말이면 일반 문장
export function fallbackReply(asked: string, said: string[] = [], seed = "", min = 0, ctx?: PostContext, share = false): string | null {
  const axis = timeAxis(asked);
  const list = axis ? TIME_FALLBACK[axis] : FALLBACK.find(([q]) => q.test(asked))![1];
  const from = [...seed].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 0) % list.length;
  const all = [...list.slice(from), ...list.slice(0, from)];
  if (min > 0 && min <= 95 && all.some((t) => selfRulePcts(t).nums.length)) all.push(`저는 가장 큰 곳도 ${min}% 안에서만 두려고 해요. 그 선은 어떻게 보이세요?`); // 보유가 커서 남는 문장이 없을 때
  const general = asksSector(asked) ? all.map(bySector) : all;
  const topic = ctx ? topicOfContext(ctx) : undefined;
  const targeted = !ctx ? [] : share && !ctx.asks ? shareLines(ctx) : !topic ? [] : general.map((t) => `${topic} 이야기네요. ${t}`);
  const usable = (t: string) => !saidAlready(t, said, 0.75) && !belowOwn(t, min);
  const turn = targeted.length ? from % targeted.length : 0;
  return [...targeted.slice(turn), ...targeted.slice(0, turn)].find(usable) ?? general.find(usable) ?? null;
}
