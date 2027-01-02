// 이야기 피드 스크롤 복원(5.280) — 글 상세에서 뒤로 오면 열었던 글(id) 위치로 되돌린다. 새 글이 로드돼 높이가 바뀌어도 id 기준이라 같은 글에 맞는다.
// 글이 사라졌으면(삭제·가려짐) 열기 직전 scrollY로 대신한다. 순수 함수 — DOM 조회는 호출 쪽이 넘긴 rect로.
export const FEED_SCROLL_TOP_GAP = 72; // 고정 날짜 머리글·상단 바에 가리지 않을 여유(px)
export function feedScrollTarget(rectTop: number | null, scrollY: number, savedY: number, gap = FEED_SCROLL_TOP_GAP): number {
  if (rectTop === null) return Math.max(0, savedY);
  return Math.max(0, Math.round(scrollY + rectTop - gap));
}
