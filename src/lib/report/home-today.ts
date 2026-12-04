// 홈 '오늘'(4.90 #175) 순수 함수 — 가장 큰 원인 1개 선택, 7일 카드 제목. 저장·서버 호출 0.
import type { AttributionDisplayItem } from "./asset-report";

// 원인 중 |amount| 최대 1개. 동률은 앞 항목(= sortCausesByDate 순서) 유지. 비면 null
export function pickTopCause(causes: readonly AttributionDisplayItem[]): AttributionDisplayItem | null {
  let top: AttributionDisplayItem | null = null;
  for (const c of causes) if (!top || Math.abs(c.amount) > Math.abs(top.amount)) top = c;
  return top;
}

const dayNumber = (ymd: string) => Math.round(Date.parse(`${ymd}T00:00:00.000Z`) / 86_400_000);

// 7일 카드 제목 — N개 기록이 연속된 날짜(첫~끝 = N-1일)면 `최근 N일`, 띄엄띄엄이면 `최근 기록 N일`(N은 기록 개수, C84). 날짜 오름차순 입력
export function weekTrendTitle(snapshots: readonly { date: string }[]): string {
  const n = snapshots.length;
  const consecutive = n < 2 || dayNumber(snapshots[n - 1].date) - dayNumber(snapshots[0].date) === n - 1;
  return `순자산 추이 (최근 ${consecutive ? "" : "기록 "}${n}일)`;
}

// 7일 카드 오늘 칸 표시값(5.202 #421, C65) — 마지막 기록이 오늘(KST)이면 그 칸만 Hero와 같은 실시간 순자산으로 그린다.
// 저장 행은 종가 기준이라 장중엔 Hero와 달라진다. 저장값은 바꾸지 않고 표시용 사본만 만든다.
// 마지막이 오늘이 아니면(일요일·저장 스킵) 저장값 그대로 — 대체 금지. 과거 칸은 항상 저장값
export function weekTrendDisplay<T extends { date: string; netAsset: number }>(snapshots: readonly T[], today: string, liveNetAsset: number): T[] {
  const n = snapshots.length;
  if (n === 0 || snapshots[n - 1].date !== today) return [...snapshots];
  return [...snapshots.slice(0, n - 1), { ...snapshots[n - 1], netAsset: liveNetAsset }];
}
