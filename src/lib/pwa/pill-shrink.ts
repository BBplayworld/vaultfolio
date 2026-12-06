// 5.240 #520 — 하단 알약 축소 판정(순수 함수). 스크롤 중이면 방향 무관 축소, 끝 도달·키보드/시트면 복귀
export const PILL_IDLE_MS = 450;
const EDGE_PX = 8;

/** iOS 관성·rubber band가 만드는 음수/문서 끝 초과 값 보정 */
export const clampScroll = (y: number, max: number) => Math.min(Math.max(y, 0), Math.max(max, 0));

/** 키보드 열림 판정 — iOS 툴바·홈 바 변화(작은 감소)는 제외하고 높이가 크게 줄 때만 */
export const KEYBOARD_MIN_PX = 120;
export const isKeyboardResize = (innerHeight: number, vvHeight: number) => innerHeight - vvHeight >= KEYBOARD_MIN_PX;

export function decidePillShrink(a: { y: number; lastY: number; max: number; blocked: boolean }): "shrink" | "restore" | "keep" {
  if (a.blocked) return "restore";
  if (a.y < EDGE_PX || a.max - a.y < EDGE_PX) return "restore";
  if (a.y === a.lastY) return "keep";
  return "shrink";
}
