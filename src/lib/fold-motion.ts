// 단일 패널 펼침 길이·곡선(5.271 #603, CEO 확정) — 열림 240ms 감속 / 닫힘 180ms 더 짧게(빨리 원래 자리로).
// 홈 원인 패널·내 종목 슬롯·증권사/거래소 합계·체험 배너·성적표 접힘 5곳만. 목록 카드(Radix)는 즉시 유지.
// `transition: all` 금지 — 호출부가 grid-rows·opacity 전환 속성만 지정하고 길이·곡선은 이 상수로.
export const FOLD_OPEN_MS = 240;
export const FOLD_CLOSE_MS = 180;
export const foldMotion = (open: boolean): string =>
  open
    ? "motion-safe:duration-[240ms] motion-safe:ease-[cubic-bezier(.2,.8,.2,1)]"
    : "motion-safe:duration-[180ms] motion-safe:ease-[cubic-bezier(.4,0,.6,1)]";
