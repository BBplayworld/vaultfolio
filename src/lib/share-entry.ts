// 5.236 B — 공유 링크 진입 분기(순수 함수). 토큰은 GET하는 순간 소진되므로 확인은 반드시 GET 전에 한다.
// entry = 초기 진입, hashchange = 마운트 이후 해시 변경. 판정만 하고 부수 효과는 호출부.
export type ShareEntryAction = "none" | "ignore" | "confirm" | "process";

export function decideShareEntry(o: {
  source: "entry" | "hashchange";
  hasToken: boolean;
  standalone: boolean;
  hasLocalAssets: boolean;
}): ShareEntryAction {
  if (!o.hasToken) return "none";
  // 설치 앱 초기 진입 + 로컬 자산 있음 → 기존 무시 동작 유지
  if (o.source === "entry" && o.standalone && o.hasLocalAssets) return "ignore";
  // 브라우저 + 로컬 자산 있음 → 덮어쓰기 전 확인(GET 전)
  if (!o.standalone && o.hasLocalAssets) return "confirm";
  return "process";
}
