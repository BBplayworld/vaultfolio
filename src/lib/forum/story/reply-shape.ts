// AI 댓글(첫 댓글·이어 댓글)의 알맹이 검사 — 답 1~2문장 + 되묻는 물음 1문장, 빈말·하지 않은 행동·예시 베끼기 폐기
import { splitSentences } from "./text";

// 답의 모양 — 답·보탬 1~2문장 + 되묻는 물음 1문장. 하지 않은 행동·빈 공감은 폐기
const ACTING = /(?:비교|찾아|지켜|살펴|알아|확인|공부|들여다|읽어)[가-힣]{0,3}\s?(?:보)?는\s?중|(?:하는|보는)\s?중이|자꾸\s?(?:보게|찾게|생각)|(?:고민해|생각해|살펴|찾아|알아|따져)\s?보게\s?(?:돼|되)|(?:비교해|찾아|살펴|알아|읽어)\s?봤|(?:해|아|어|려|켜|워|와|써|봐)\s?(?:봤|보았)|(?:매일|날마다|아침마다|틈틈이)[^.?!]{0,25}(?:확인|챙겨|들여다|체크)/;
const EMPTY = /관심(?:이|을)?\s?(?:많|가요|갑니다|가네|가져|생|있)|알고\s?싶|흥미(?:롭|가)|눈길|눈여겨|(?:저도|저\s?역시)[^.!?]{0,30}(?:궁금|고민|모르|생각)|잘\s?모르|모르겠|궁금(?:해요|하네요|해지네요|했어요)[.!]?$|생각하게\s?(?:돼|되)|^(?:좋은\s?(?:말씀|질문|지적)|공감|맞아요|그렇군요)[^.!]{0,10}[.!]$/;
// 알맹이 없는 답('제 생각을 먼저 살펴봐요·장기 관점을 유지해요')과 이상한 되물음
// eslint-disable-next-line security/detect-unsafe-regex -- 고정 패턴, 500자 이하 AI 댓글에만 적용
const HOLLOW = /제\s?생각을|(?:방식|관점|부분|흐름)을?\s?(?:먼저\s?)?(?:살펴|유지|생각|고려)|살피며|궁금해하시는/;
// 기준 물음의 답에 있어야 하는 구체적인 기준 — 한 곳의 상한, 나누는 방식, 들고 갈 기간·쓸 돈, 겹침. '시기를 먼저 봐요'처럼 항목 이름만 대는 답은 통과하지 못한다
const CRITERION = /상한|(?:한\s?(?:종목|곳|분야|업종|회사|쪽)|가장\s?큰\s?(?:곳|종목|것|분야|쪽))[^.?!]{0,20}(?:넘|이하|안에서|까지|정도|몰)|(?:지수|묶음)[^.?!]{0,20}(?:개별|회사|종목)|(?:개별|회사)[^.?!]{0,20}(?:지수|묶음)|보유\s?기간|(?:들고|가져|묶어)\s?(?:갈|둘)\s?(?:수\s?있|기간)|(?:몇|여러)\s?해|오래\s?(?:들고|가져|둘|갈)|(?:쓸|필요한)\s?(?:돈|시점|때|일)|(?:돈|자금)[^.?!]{0,10}(?:쓸|쓰|필요)|겹치|몰리|치우치|(?:흔들|내려|떨어)[^.?!]{0,20}(?:버틸|견딜|감당|잠)/;
// 물음 종류별로 답에 있어야 하는 말 — 주기는 때, 정도는 크기, 기준은 구체적인 조건
const ANSWERS: [RegExp, RegExp][] = [
  [/주기|얼마나 자주|언제/, /년|동안|오래|분기|한 달|매달|달에|개월|해에|해마다|일 년|년에|주에|주마다|때마다|때만|때\s|번/],
  [/어느 정도|얼마|어디까지|몇/, /절반|반\s|넘지|넘으면|안에서|이하|까지|정도|만큼|하나|두|세\s|몇/],
  [/기준/, CRITERION],
];
export const answers = (comment: string, first: string): boolean => ANSWERS.every(([q, a]) => !q.test(comment) || a.test(first));
export function followShape(text: string): "acting" | "empty" | "shape" | null {
  const s = splitSentences(text);
  if (ACTING.test(text)) return "acting";
  if (s.length < 2 || s.length > 3 || !/[?？]$/.test(s[s.length - 1]) || /[?？]$/.test(s[0])) return "shape";
  return s.slice(0, -1).some((x) => EMPTY.test(x)) || HOLLOW.test(text) ? "empty" : null;
}

// 되묻는 물음이 사람이 이미 물은 것과 같은 뜻인지 — 물음 종류(기준·정도·주기)가 겹치거나 글자가 절반 넘게 같다
// eslint-disable-next-line security/detect-unsafe-regex -- 고정 패턴, 500자 이하 댓글에만 적용
const ASKS: RegExp[] = [/기준|어떤\s?(?:점|것|걸)|(?:주로|먼저)\s?(?:보|살피|따지)|(?:무엇|뭘)\s?(?:을\s?)?(?:보|살피|따지)|보는\s?점/, /어느\s?정도|얼마나(?!\s?자주)|어디까지|몇\s?(?:퍼|프로)/, /주기|얼마나\s?자주|언제/];
export function echoes(text: string, asked: string): boolean {
  const back = splitSentences(text).at(-1) ?? "";
  if (ASKS.some((q) => q.test(asked) && q.test(back))) return true;
  const a = grams(back);
  return splitSentences(asked).some((s) => overlap(a, grams(s)) >= 0.6);
}
/** 답글(첫 댓글·이어 댓글)의 알맹이 문제 코드 — 없으면 null */
export function replyProblem(text: string, asked: string): "acting" | "empty" | "shape" | "copy" | "echo" | null {
  return followShape(text) ?? (copied(text) ? "copy" : !answers(asked, splitSentences(text)[0]) ? "empty" : echoes(text, asked) ? "echo" : null);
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
