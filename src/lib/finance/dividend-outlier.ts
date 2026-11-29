// 국내 특별배당 표시(#386, 5.187) — 직전 정기 회차보다 훨씬 큰 국내 확정 회차에 special:true를 붙인다.
// 금액·합계는 그대로 둔다(대표 결정 2026-11-29: 특별배당은 표시하고 합계에 넣는다). '최근 1주당'·서버 예상 금액만 정기 회차를 쓴다.
import type { DividendPayoutResult } from "./finance-service";

/** 기준 대비 이 배수를 넘으면 특별 회차. 정상 결산 최대 ≈5배(000660 04월 1,875/375)·특별 12.3배·53.3배 사이(CEO 판정 2026-11-29) */
export const DOMESTIC_SPECIAL_RATIO = 8;

const median = (arr: number[]) => {
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[m - 1] + s[m]) / 2 : s[m];
};

/**
 * 올해 확정 회차를 날짜순으로 보며, 기준 = 직전 정기(특별 아님) 확정 회차(없으면 작년 확정 중앙값, 그것도 없으면 판정 안 함)의 8배 초과면 special:true.
 * 특별 회차는 다음 기준에 쓰지 않는다. 추정·0원 행은 판정하지 않는다. 행 수·순서·금액은 그대로.
 */
export function markDomesticSpecials(
  thisYear: readonly DividendPayoutResult[],
  prevYear: readonly DividendPayoutResult[],
  ratio = DOMESTIC_SPECIAL_RATIO,
): DividendPayoutResult[] {
  const prevAmounts = prevYear.filter((r) => !r.isEstimated && r.amountPerShare > 0).map((r) => r.amountPerShare);
  let ref: number | null = prevAmounts.length > 0 ? median(prevAmounts) : null;
  const order = thisYear
    .map((r, i) => ({ r, i }))
    .sort((a, b) => a.r.payoutDate.localeCompare(b.r.payoutDate) || a.i - b.i);
  const special = new Set<number>();
  for (const { r, i } of order) {
    if (r.isEstimated || !(r.amountPerShare > 0)) continue;
    if (ref !== null && ref > 0 && r.amountPerShare > ref * ratio) {
      special.add(i);
      continue;
    }
    ref = r.amountPerShare;
  }
  return thisYear.map((r, i) => (special.has(i) ? { ...r, special: true } : r));
}
