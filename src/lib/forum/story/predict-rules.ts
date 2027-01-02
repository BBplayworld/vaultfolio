// 결과·방향 예측·권유·평가 검사(5.280 QA 재검 4~6) — 구 형식(pros·cons)과 새 1인칭 본문이 함께 쓴다
import { stripText } from "../text-guard";
import { normalizeText } from "../validate";
const strip = (s: string) => stripText(s);
const DIR_WORDS = "상승|하락|오르|오른|내리|내린|성장|부진|호조|개선|악화|증가|감소";
// eslint-disable-next-line security/detect-non-literal-regexp -- 고정 상수 낱말로만 조립(사용자 입력 0)
const rx = (src: string) => new RegExp(src);
/** 패턴 이름별 검사 — 이름은 preview story-run 응답의 폐기 상세(`post.predict:<이름>`)에 쓴다 */
export const PREDICT_RULES: ReadonlyArray<{ name: string; re: RegExp }> = [
  { name: "dir-subject", re: rx(`(?:주가|가격|시세|수익|실적|업황|경기)(?:이|가|은|는|을|를|도|의)?\\s*(?:${DIR_WORDS})`) },
  { name: "dir-object", re: rx(`(?:${DIR_WORDS})(?:하는|한|할|된|될)?\\s*(?:주가|가격|시세|실적|업황|경기)`) },
  // 권유·당위 — 권유 동사로 한정(따져 봐야 한다는 시각 같은 점검 서술은 허용)
  { name: "advice", re: rx("투자하는\\s*것이|투자해야|사야|팔아야|담아야|줄여야|늘려야|해야\\s*한다는\\s*(?:의견|시각|쪽)|하는\\s*것이\\s*좋|좋다는|좋다고|바탕으로\\s*투자") },
  { name: "weak", re: rx("늘어난다|늘어날|커진다|커질|떨어진다|떨어질|좋아진다|좋아질|줄어든다|줄어들|원금을?\\s*지킬|타이밍이?\\s*좋") },
  { name: "assert", re: rx("요인|유발|이끈다|이끌|가져올|가져온|높일\\s*것|낮출\\s*것|할\\s*것|될\\s*것|일\\s*것|긍정적|부정적|(?<!에\\s?(?:크게|많이|너무|주로|더)?\\s?)기대|기대(?![는고며서지게])|수익(?!원)|투자\\s*매력|중요하지\\s*않|개선시|악화시") },
];

/** 걸린 규칙 이름과 매칭 낱말(AI 출력의 낱말뿐) — 없으면 null */
export function predictMatch(t: string): { name: string; word: string } | null {
  for (const h of [normalizeText(t), strip(t)]) for (const r of PREDICT_RULES) { const m = r.re.exec(h); if (m) return { name: r.name, word: m[0] }; }
  return null;
}
export const predictHit = (t: string): boolean => predictMatch(t) !== null;
