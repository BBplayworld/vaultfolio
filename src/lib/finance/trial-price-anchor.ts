// 체험 데모 전용(5.276 #617) — 체험은 시세 갱신을 하지 않아 보유 현재가가 데모 고정값인데 종목 한 장·인라인 차트의
// 가격 흐름은 실제 시세 응답이다. 그대로 그리면 눈금(실가격)과 현재가·평단(데모 값)이 어긋난다(예: 눈금 20만~30만에 현재가 7만).
// 5.189 D5(`anchorProfitRefToHeldPrices`)와 같은 방식 — 배율 k = 보유 현재가 ÷ 마지막 종가를 모든 점에 곱해 끝값 = 데모 현재가로 옮긴다.
// 순수 함수, 입력 불변. 호출처는 체험(isTrialMode)에서만 쓴다 — 운영·preview(실시간 시세)는 무변경. 서버 전송·저장 0.
import type { PriceHistory } from "./price-history";

export function anchorPriceHistoryToHeldPrice(history: PriceHistory, heldPrice: number | undefined): PriceHistory {
  const pts = history.points;
  if (!pts.length || !heldPrice || !(heldPrice > 0)) return history;
  const last = pts[pts.length - 1].c;
  if (!(last > 0)) return history;
  const k = heldPrice / last;
  const won = history.currency === "KRW"; // 원화는 원 단위로 반올림(막대·눈금 값이 소수로 흐르지 않게)
  const scale = (v: number) => (won ? Math.round(v * k) : v * k);
  const points = pts.map((p, i) => ({ ...p, c: i === pts.length - 1 ? heldPrice : scale(p.c) }));
  return { ...history, points };
}
