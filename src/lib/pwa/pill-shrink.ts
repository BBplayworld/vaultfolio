// 5.240 #520 — 하단 알약 축소 판정(순수 함수). 스크롤 중이면 방향 무관 축소, 끝 도달·키보드/시트면 복귀
export const PILL_IDLE_MS = 450;
const EDGE_PX = 8;

export function decidePillShrink(a: { y: number; lastY: number; max: number; blocked: boolean }): "shrink" | "restore" | "keep" {
  if (a.blocked) return "restore";
  if (a.y < EDGE_PX || a.max - a.y < EDGE_PX) return "restore";
  if (a.y === a.lastY) return "keep";
  return "shrink";
}
