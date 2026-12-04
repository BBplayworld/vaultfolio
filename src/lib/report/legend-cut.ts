// 상세·주식 비중 바·범례 컷 계산(5.171 모바일 / 5.204 PC) — 순수 함수. 호출부가 폭(lg 1024px)을 판정해 넘긴다.
// 반환 = 개별 표시할 상위 종목 수(나머지는 `그 외 N종목`). undefined = 컷 없음(전부 표시).

/** PC에서 2% 미만 종목은 순위 안이어도 `그 외`로 합산한다 */
export const LEGEND_MIN_PCT = 2;
/** PC 최대 칸 수(상위 7 + 그 외) */
export const LEGEND_MAX_WIDE = 8;

/** values = 평가금 내림차순(목록 순서). 모바일(wide=false)은 5.171 규칙(legendMax 초과 시 legendMax−1)을 그대로 쓴다 */
export function legendCutCount(values: number[], total: number, opts: { wide: boolean; legendMax?: number; legendMaxWide?: number }): number | undefined {
  const n = values.length;
  if (opts.wide && opts.legendMaxWide && total > 0) {
    const topN = Math.min(n, opts.legendMaxWide - 1);
    // 순위 안에서 2% 이상인 앞쪽 연속 구간만 개별 표시
    let keep = 0;
    while (keep < topN && (values[keep] / total) * 100 >= LEGEND_MIN_PCT) keep++;
    // 8칸 이하이고 전부 2% 이상이면 그 외 없이 전부 표시(8번째 종목 포함)
    if (n <= opts.legendMaxWide && values.every((x) => (x / total) * 100 >= LEGEND_MIN_PCT)) return undefined;
    return keep;
  }
  return opts.legendMax && n > opts.legendMax ? opts.legendMax - 1 : undefined;
}
