// 시세 동기화 사슬 타이밍 상수(5.274 #612) — 주식 배치 사이 대기·코인 지터 상한을 한곳에서 정한다.
// 근거: 서버가 KIS 호출을 티커 350ms 직렬로 잇고(전역 예산 900/분)·시간 슬롯 캐시를 공유하며, 업비트는 락·500ms 최소 간격으로 흡수한다.
// 배치 크기(3)와 시작 지연(1s)은 바꾸지 않는다.

/** 주식 배치(3종목) 사이 대기(ms). 사용자당 약 27~36 req/분 — IP 미스 경로 한도 60/분 아래 */
export const STOCK_BATCH_DELAY_MS = 500;
/** 코인 정각 몰림 분산 지터 상한(ms) */
export const CRYPTO_JITTER_MAX_MS = 1500;

/** 코인 시세 호출 전 지터(0 이상 상한 미만). random 주입으로 테스트 가능 */
export function cryptoJitterMs(random: () => number = Math.random): number {
  return random() * CRYPTO_JITTER_MAX_MS;
}
