// 스크린샷에서 읽은 값의 비정상 배수 검사(5.257 #574, 순수). 모델이 매입금액·평가금액(총액)을 평단·현재가·수량 칸에 넣은 오독을 걸러낸다.
// 근거: 같은 종목의 평단은 현재가·기존 평단과 수익률 범위(실제로 -90%~+900% 안)로만 달라지고, 총액은 1주당 값의 수량 배(보통 수십~수천 배)라
// 10배 이상 또는 1/10 이하면 오독으로 본다. 정상 값의 최대 변동(레버리지 ETF 폭락 -90% = 0.1배, 10배 상승 = 10배)보다 바깥이다.
export const ABNORMAL_RATIO = 10;

/** value가 ref 대비 10배 이상 또는 1/10 이하인가. 둘 다 양수일 때만 판정 */
export function isAbnormalRatio(value: number, ref: number | undefined): boolean {
  if (!(value > 0) || !((ref ?? 0) > 0)) return false;
  const r = value / ref!;
  return r >= ABNORMAL_RATIO || r <= 1 / ABNORMAL_RATIO;
}

/** 평단 후보가 기준값들(기존 평단·현재 시세·같은 행 1주당 값) 중 하나와 비정상 배수인가 */
export const isSuspectAverage = (avg: number, refs: (number | undefined)[]): boolean => refs.some((r) => isAbnormalRatio(avg, r));

/** 수량 후보가 기존 수량과 비정상 배수인가 */
export const isSuspectQuantity = (qty: number, existingQty: number | undefined): boolean => isAbnormalRatio(qty, existingQty);
