// 국내 배당 연도 경계(#382, 5.267) — KIS 국내 배당 조회는 기준일(record_date) 기준 연도 범위라, 작년 기준일 결산배당(예: 005930 기준일 2025-12-31, 지급 2026-04-17)은
// 올해 조회에 없고 작년 조회에만 있다. 작년 조회분 중 지급일이 올해인 행을 올해 행에 합치고, 지급일이 올해가 아닌 행(내년 지급 등)은 올해 목록에서 뺀다.
// 순수 함수. KIS 호출·저장 0. 빈도·추정 판정은 이 합치기 전 행으로 그대로 한다(월 간격 역산이 4월+5월 인접으로 흔들리지 않게).
import type { DividendPayoutResult } from "./finance-service";

const inYear = (r: DividendPayoutResult, year: number) => r.payoutDate.startsWith(`${year}-`);

/** 올해 지급일인 행만(작년 조회분 포함), 같은 지급일·같은 주당 금액은 1건으로 */
export function mergeDomesticYearPayouts(
  thisYear: readonly DividendPayoutResult[],
  prevYear: readonly DividendPayoutResult[],
  year: number,
): DividendPayoutResult[] {
  const seen = new Set<string>();
  const out: DividendPayoutResult[] = [];
  for (const r of [...thisYear, ...prevYear]) {
    if (r.isEstimated || !inYear(r, year)) continue;
    const key = `${r.payoutDate}|${r.amountPerShare}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
  }
  return out; // 올해 조회 행 순서 그대로, 작년 조회에서 온 행은 뒤에(응답 행 순서 diff 최소)
}

/** 확정 행이 있는 달의 추정은 버린다 */
export function dropEstimatesInConfirmedMonths(
  confirmed: readonly DividendPayoutResult[],
  estimated: readonly DividendPayoutResult[],
): DividendPayoutResult[] {
  const months = new Set(confirmed.map((r) => r.payoutDate.slice(0, 7)));
  return estimated.filter((e) => !months.has(e.payoutDate.slice(0, 7)));
}
