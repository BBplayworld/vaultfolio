// 더보기·설정 메뉴 행 공용 스타일(#4.46 #81) — 두 화면이 같은 값을 쓴다.
export const MENU_COLUMN = "flex w-full max-w-2xl flex-col gap-5";
export const MENU_ROW =
  "w-full flex items-center gap-3 px-4 py-3.5 rounded-xl bg-card dark:shadow-xs hover:bg-accent dark:hover:bg-accent/60 transition-colors tap-row text-left disabled:opacity-50 disabled:cursor-not-allowed";
export const MENU_ROW_DESTRUCTIVE =
  "mt-2 w-full flex items-center gap-3 px-4 py-3.5 rounded-xl bg-rose-500/5 border border-rose-500/10 dark:border-0 shadow-xs hover:bg-rose-500/10 transition-colors text-left text-rose-600 dark:text-rose-400 disabled:opacity-50 disabled:cursor-not-allowed";
export const MENU_SECTION_LABEL = "mb-2 mt-1 px-1 text-sm font-semibold text-muted-foreground";
export const MENU_ICON = "size-5 shrink-0 text-muted-foreground";
export const MENU_LABEL = "text-base font-medium break-keep";
export const MENU_DESC = "mt-0.5 text-sm text-muted-foreground text-pretty break-keep";
/** ON/OFF 배지(앱 잠금·다크 모드 공용) */
export const menuBadge = (on: boolean) =>
  `text-sm font-semibold px-2 py-0.5 rounded shrink-0 ${on ? "bg-primary/15 text-indigo-700 dark:bg-brand/15 dark:text-indigo-300" : "bg-muted text-muted-foreground"}`;

// 상단 아이콘 버튼(더보기·설치·인증카드, 5.238 #516 I-1) — 박스(배경·ring) 없이 아이콘 24px만, 히트 40px(sm 44) 원형. 누름·hover 때만 원형 면 foreground 8% + 아이콘 scale .88(globals.css .hdr-icon-btn).
// top-bar·PWA 설치 버튼·PWA 허브 인증카드 발송 버튼 공용 — Logo(next/font) 의존을 피하려 순수 상수 파일에 둔다.
export const HEADER_ICON_BTN = "hdr-icon-btn relative inline-flex items-center justify-center h-10 sm:h-11 w-10 sm:w-11 rounded-full shrink-0";
// 인증카드 = 아이콘만 brand(MAIN_PALETTE[0] = --brand). 누르는 동안 안쪽 채움(.hdr-fill, ShareCardIcon)
export const HEADER_ENTRY_BTN_BRAND = "text-brand";
// 더보기·설치 = foreground 70%(hover·눌림 100%)
export const HEADER_ENTRY_BTN_GHOST = "text-foreground/70 hover:text-foreground active:text-foreground";
