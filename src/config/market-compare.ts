/**
 * config/market-compare.ts — '시장과 비교' 화면 끄기 플래그(#587, 5.263).
 * 코드 상수(환경 변수·저장값 아님). false면 진입점(탭·타일·안내·새 소식·팁)을 모두 숨기고 `#activity/change-market`은 자산 변화로 보낸다.
 * 서버 `/api/finance/market-index`는 이 플래그와 무관하게 daily만 응답한다(구 번들 대비). 코드 삭제는 2단계(별도 릴리스).
 * 되돌리기 = true 1줄(+ 서버 방어 revert). 홈 '오늘 시장' 줄·시장 알림은 이 플래그의 대상이 아니다.
 */
export const MARKET_COMPARE_ENABLED = false;
