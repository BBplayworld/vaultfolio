// AI 댓글(첫 댓글·이어 댓글)의 알맹이 검사 — 답 1~2문장 + 되묻는 물음 1문장, 빈말·하지 않은 행동·예시 베끼기 폐기
import { splitSentences } from "./text";

// 답의 모양 — 답·보탬 1~2문장 + 되묻는 물음 1문장. 하지 않은 행동·빈 공감은 폐기
const ACTING = /(?:비교|찾아|지켜|살펴|알아|확인|공부|들여다|읽어)[가-힣]{0,3}\s?(?:보)?는\s?중|(?:하는|보는)\s?중이|자꾸\s?(?:보게|찾게|생각)|(?:고민해|생각해|살펴|찾아|알아|따져)\s?보게\s?(?:돼|되)|(?:비교해|찾아|살펴|알아|읽어)\s?봤/;
const EMPTY = /관심(?:이|을)?\s?(?:많|가요|갑니다|가네|가져|생|있)|알고\s?싶|흥미(?:롭|가)|눈길|눈여겨|(?:저도|저\s?역시)[^.!?]{0,30}(?:궁금|고민|모르|생각)|잘\s?모르|모르겠|궁금(?:해요|하네요|해지네요|했어요)[.!]?$|생각하게\s?(?:돼|되)|^(?:좋은\s?(?:말씀|질문|지적)|공감|맞아요|그렇군요)[^.!]{0,10}[.!]$/;
// 알맹이 없는 답('제 생각을 먼저 살펴봐요·장기 관점을 유지해요')과 이상한 되물음
// eslint-disable-next-line security/detect-unsafe-regex -- 고정 패턴, 500자 이하 AI 댓글에만 적용
const HOLLOW = /제\s?생각을|(?:방식|관점|부분|흐름)을?\s?(?:먼저\s?)?(?:살펴|유지|생각|고려)|살피며|궁금해하시는/;
// 물음 종류별로 답에 있어야 하는 말 — 주기는 때, 정도는 크기, 기준은 조건
const ANSWERS: [RegExp, RegExp][] = [
  [/주기|얼마나 자주|언제/, /년|동안|오래|분기|한 달|매달|달에|개월|해에|해마다|일 년|년에|주에|주마다|때마다|때만|때\s|번/],
  [/어느 정도|얼마|어디까지|몇/, /절반|반\s|넘지|넘으면|안에서|이하|까지|정도|만큼|하나|두|세\s|몇/],
  [/기준/, /기준|는지|인지|는가|이면|라면|지 않|보다|위주|먼저/],
];
export const answers = (comment: string, first: string): boolean => ANSWERS.every(([q, a]) => !q.test(comment) || a.test(first));
export function followShape(text: string): "acting" | "empty" | "shape" | null {
  const s = splitSentences(text);
  if (ACTING.test(text)) return "acting";
  if (s.length < 2 || s.length > 3 || !/[?？]$/.test(s[s.length - 1]) || /[?？]$/.test(s[0])) return "shape";
  return s.slice(0, -1).some((x) => EMPTY.test(x)) || HOLLOW.test(text) ? "empty" : null;
}

// 지시문에 예시로 쓰였던 답 — 모델이 그대로 베껴 스레드마다 같은 말이 달리는 것을 막는다
const EXAMPLES = [
  "업종이 서로 겹치지 않는지를 기준으로 봐요", "가장 큰 곳이 전체 반을 넘지 않게 두는 편이에요", "분기에 한 번쯤 다시 보는 편이에요",
  "한 종목이 크게 흔들려도 괜찮은지를 기준으로 봐요", "가장 큰 것이 절반을 넘지 않게 두는 편이에요",
];
const grams = (x: string): Set<string> => { const t = x.replace(/[^가-힣A-Za-z]/g, ""); return new Set(Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2))); };
/** 문장 중 하나가 예시와 거의 같은가(글자 두 개 묶음 겹침 0.75 이상) */
export function copied(text: string): boolean {
  return splitSentences(text).some((s) => {
    const a = grams(s);
    return EXAMPLES.some((e) => { const b = grams(e); return (2 * [...a].filter((g) => b.has(g)).length) / (a.size + b.size) >= 0.75; });
  });
}
