// 5.240 #520·5.241 — 하단 알약 축소 판정(순수 함수). 아래로 스크롤하면 축소·위로 스크롤하면 복귀(정지 복귀 없음)
const EDGE_PX = 8;

/** iOS 관성·rubber band가 만드는 음수/문서 끝 초과 값 보정 */
export const clampScroll = (y: number, max: number) => Math.min(Math.max(y, 0), Math.max(max, 0));

/** 키보드 열림 판정 — iOS 툴바·홈 바 변화(작은 감소)는 제외하고 높이가 크게 줄 때만 */
export const KEYBOARD_MIN_PX = 120;
export const isKeyboardResize = (innerHeight: number, vvHeight: number) => innerHeight - vvHeight >= KEYBOARD_MIN_PX;

export const SHRINK_DOWN_PX = 24;
export const RESTORE_UP_PX = 8;

export interface PillScrollState {
  anchor: number; // 방향이 바뀐 지점의 스크롤 위치
  dir: 1 | -1 | 0;
  lastY: number;
  shrunk: boolean;
}
export const initialPillState = (y: number): PillScrollState => ({ anchor: y, dir: 0, lastY: y, shrunk: false });

/** 아래로 24px 누적 → 축소, 위로 8px 누적 → 즉시 복귀(히스테리시스). 정지해도 유지. 끝 도달·키보드/시트면 복귀 */
export function stepPill(s: PillScrollState, a: { y: number; max: number; blocked: boolean }): PillScrollState {
  const { y } = a;
  if (a.blocked || y < EDGE_PX || a.max - y < EDGE_PX) return initialPillState(y);
  if (y === s.lastY) return s;
  const dir = y > s.lastY ? 1 : -1;
  const anchor = dir !== s.dir ? s.lastY : s.anchor;
  let shrunk = s.shrunk;
  if (dir === 1 && !shrunk && y - anchor >= SHRINK_DOWN_PX && y > 40) shrunk = true;
  if (dir === -1 && shrunk && anchor - y >= RESTORE_UP_PX) shrunk = false;
  return { anchor, dir, lastY: y, shrunk };
}
