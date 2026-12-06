/**
 * 자산 관리 통합 색상 테마
 * 
 * 모든 자산 관련 페이지에서 사용하는 색상을 중앙에서 관리합니다.
 * 색상을 변경하려면 이 파일의 값만 수정하면 됩니다.
 */

/** 페이지 제목 공용(#215) — 상세·성과 하위 화면과 세금 관리가 같은 크기를 쓴다(모바일 18 / 태블릿 22 / PC 24) */
export const PAGE_TITLE = "text-lg md:text-xl font-bold text-foreground text-balance";

export const ASSET_THEME = {
  // ===== 기본 색상 =====
  text: {
    default: "text-foreground",
    muted: "text-muted-foreground",
  },
  primary: {
    text: "text-primary",
    // 라벨 배지 글자(bg-primary/10 면 위) — 라이트 text-primary(indigo-500)는 4.01~4.08로 미달 → indigo-700(7.07), 다크 현행(5.192 C4·E9)
    badgeText: "text-indigo-700 dark:text-primary",
    bgLight: "bg-primary/10",
    border: "border-indigo-600",
  },

  // ===== 중요 =========
  important: "text-orange-600 dark:text-orange-400",
  // 본문 크기 순자산 금액 글자(5.191 C6·C7) — orange-600은 라이트 흰 카드 위 3.59라 본문 4.5 미달 → 한 단계 진하게
  importantText: "text-orange-700 dark:text-orange-400",
  importantHex: "#ff8904",
  // ===== 부채 및 손실 (Liability / Loss) =====
  liability: "text-rose-600 dark:text-rose-400",
  liabilityBg: "bg-rose-600",
  // ===== 수익/손실 =====
  // 라이트 rose-700·blue-700(5.192 R3) — 600은 캔버스·Hero 틴트·muted 면 위 4.5 미달. 다크 400 유지
  profit: "text-rose-700 dark:text-rose-400",
  loss: "text-blue-700 dark:text-blue-400",

  // ===== 자산 탭 요약 헤더 (총 평가금액 박스) =====
  summaryHeader: "rounded-lg bg-primary/5 px-4 py-3 flex items-center justify-between",

  // 본문 최상위 카드 — border/배경/그림자 제거, 풀블리드
  contentCard: "border-0 bg-transparent shadow-none dark:border-0 dark:shadow-none py-0 gap-3",
  // 본문 좌우 거터 — 전 페이지 공통. 페이지 컨테이너 px-3가 TopBar 버튼 거터와 동일 라인이므로 내부 추가 패딩은 0
  contentPad: "px-0 sm:px-0",

  // ===== 자산 관리 카드 공통 스타일 =====
  // 라이트=흰 패널+그림자(그레이 캔버스 위 부상), 다크=현행(투명·그림자 없음) 보존
  cardWrapper: "rounded-lg overflow-hidden border-0 bg-transparent",
  // cardHeader: "flex flex-wrap items-center gap-1 sm:gap-2 px-3 sm:px-4 py-2.5 bg-primary/10 transition-colors hover:bg-primary/20",
  cardHeader: "flex flex-wrap items-center gap-3 sm:gap-4 py-2.5 dark:px-4 dark:py-3 dark:hover:bg-muted/20 transition-colors",
  cardActions: "flex justify-end gap-2 px-3 py-2 bg-muted/40 dark:bg-transparent dark:px-4",
  // ===== 표면 계층 토큰 (라이트 강화 + dark: 현행 보존) =====
  cardSection: "bg-muted/40 dark:bg-transparent", // 섹션 strip(name/ticker 등)
  cardSectionMeta: "bg-muted/20 dark:bg-transparent dark:pb-3", // 메타 strip(보유·매수일)
  cardExpandBox: "divide-y divide-border dark:divide-border/30 border-t border-border dark:border-t-0 dark:bg-transparent", // 확장부 래퍼: 라이트=헤어라인, 다크=listBox card 면 위(상단선 없음, 행 사이 헤어라인 border/30)
  subItemsWell: "bg-muted/20 dark:bg-transparent dark:px-3 dark:pb-3 dark:pt-1 dark:space-y-2 dark:divide-y-0", // 증권사별 항목 컨테이너(라이트 회색 well)
  subCard: "rounded-lg overflow-hidden bg-card dark:bg-[oklch(0.275_0.014_265)] dark:rounded-lg", // 서브카드 외피
  dividerAccent: "border-t border-amber-400/25", // 논리 그룹·섹션 경계 강조 구분선(별점 text-amber-400 톤 통일). 중립 헤어라인과 구별해 '큰 단락' 분리에만.
  subCardHeader: "bg-muted/30 hover:bg-muted/40 dark:bg-transparent dark:hover:bg-muted/30", // 서브카드 헤더(라이트=중립 회색, 다크=슬레이트)
  // 다크 리스트 box(#4.44): 항목 배경 없이 리스트 전체를 card 면 1장+둥근 모서리로 감싸고 항목은 헤어라인으로만 구분. 라이트 불변
  listBox: "dark:rounded-xl dark:bg-card dark:shadow-sm dark:overflow-hidden dark:space-y-0",
  // 펼친 항목(마지막 제외) 하단 구분선 — 닫힌 항목은 비중 바가 구분 역할(#4.44 v3). 카드 루트 Collapsible에 부여
  cardOpenDivider: "dark:not-last:data-[state=open]:border-b dark:border-border/40",
  // 다크 요약 박스(#4.44): 리스트 box와 같은 card 면
  summaryBoxDark: "dark:bg-card dark:rounded-xl dark:shadow-sm",
  cardActionButton: "size-7.5 sm:size-8.5",
  cardTriggerButton: "flex items-center gap-2 sm:gap-4 flex-1 min-w-0 text-left",
  cardInfoLeft: "flex-1",
  cardInfoTitle: "flex items-baseline gap-1 flex-wrap",
  cardInfoMeta: "flex items-center gap-1 mt-0.5",
  cardInfoName: "font-semibold text-sm leading-tight break-keep line-clamp-2 [overflow-wrap:anywhere]",
  cardInfoRight: "text-right flex-shrink-0",
  cardAmountMain: "text-sm font-bold tabular-nums leading-tight",
  cardAmountProfitRow: "flex flex-row items-center gap-1 mt-0.5",
  cardAmountSub: "text-sm font-bold tabular-nums",
  cardAmountRate: "text-sm font-bold tabular-nums",
  categoryBox: "rounded bg-primary/10 px-2 py-1 text-xs text-indigo-700 dark:text-primary font-medium font-semibold",
  todayBox: "inline-flex items-center gap-0.5 rounded bg-muted/60 px-1.5 py-0.5 font-semibold tabular-nums shrink-0",
  inputHeader: "flex items-center justify-between gap-2 px-4 py-2.5 border-primary/30 bg-primary/15 dark:bg-primary/5 border-b-0",
  liabilityBadge: "flex items-center justify-between text-sm rounded-md bg-rose-500/5 border border-rose-200/30 dark:border-rose-900/30 px-2.5 py-1.5",

  // ===== 카드 상세 영역 (CollapsibleContent) =====
  cardDetailLabel: "text-sm text-muted-foreground",
  cardDetailValue: "text-sm font-semibold tabular-nums",
  cardDetailValueBold: "text-sm font-bold",
  cardDetailPriceKRW: "mt-0.5 text-sm text-foreground",
  cardDetailMeta: "text-sm text-muted-foreground",
  // 담보대출 섹션
  cardLoanSection: "px-4 py-2.5 space-y-1.5 bg-destructive/5 border-t border-destructive/15",
  cardLoanTitle: "text-sm font-bold text-destructive/70 flex items-center gap-1",
  cardLoanItem: "flex items-center justify-between rounded-md bg-destructive/8 border border-destructive/20 px-2.5 py-1.5 text-sm",
  cardLoanName: "text-foreground font-medium truncate text-sm",
  cardLoanRate: "text-muted-foreground bg-muted rounded px-1.5 py-0.5 text-sm font-medium",
  tabActive: "data-[state=active]:border-2 data-[state=active]:border-primary data-[state=active]:text-foreground data-[state=active]:shadow-sm data-[state=active]:font-semibold",

  // ===== 탭 공통 스타일 =====
  // 1단계: 페이지 메인 탭
  tabList1: "flex items-center gap-2 p-1.5 sm:p-2 rounded-xl bg-muted/50 border border-border w-full sm:w-fit overflow-hidden",
  tabTrigger1: "rounded-md px-3 py-2 sm:py-2.5 text-sm font-medium flex items-center justify-center gap-1.5 flex-1 sm:flex-initial text-muted-foreground bg-transparent shadow-none hover:bg-muted hover:text-foreground transition-[color,background-color,box-shadow] data-[state=active]:bg-primary/15 data-[state=active]:text-primary data-[state=active]:shadow-sm data-[state=active]:font-semibold",
  // 3단계 래핑(두 줄) 변형 — 카테고리 항목 많을 때 (부동산/현금/대출). 라운드 + border-2
  tabList3Wrap: "flex flex-wrap gap-0.5 p-1 rounded-lg border border-border bg-muted/30 w-full mb-2 h-fit",
  tabTrigger3Wrap: "rounded-md px-2 py-1 text-xs font-medium text-center text-muted-foreground hover:bg-muted hover:text-foreground transition-[color,background-color,box-shadow] data-[state=active]:border-2 data-[state=active]:border-primary data-[state=active]:text-foreground data-[state=active]:shadow-sm data-[state=active]:font-semibold",

  // ===== 자산 분포 카드 테마 토큰 =====
  distributionCard: {
    bg: "bg-primary/15 dark:bg-primary/5",
    border: "border-zinc-500 dark:border-zinc-500",
    title: "text-zinc-900 dark:text-white",
    description: "text-zinc-500 dark:text-zinc-400",
    sectionBg: "bg-zinc-200/60 dark:bg-zinc-800/60",
    sectionBorder: "border-zinc-300 dark:border-zinc-700",
    itemBg: "bg-zinc-100/50 dark:bg-zinc-900/50",
    itemHover: "hover:bg-zinc-200/50 dark:hover:bg-zinc-800/50",
    muted: "text-zinc-500 dark:text-zinc-400",
    separatorPill: "bg-zinc-200/80 text-zinc-700 dark:bg-zinc-700/80 dark:text-zinc-200",
  },
} as const;

/**
 * 인증카드 화면 프리뷰(screenshotMode + !shotBig) 전용 토큰.
 *
 * R32(캡처 결정성: `CARD_WIDTH` 680px 고정폭 PNG가 PC/모바일 무관 항상 동일)는 저장 PNG를 만드는
 * **캡처 인스턴스**(`shotBig=true` → 아래 `ASSET_THEME_SHOT_BIG`)에만 적용된다. 이 세트는 화면에만
 * 보이고 캡처엔 전혀 관여하지 않으므로 `sm:` 반응형이 안전하다(2026-09부터 PC 프리뷰만 본문 텍스트를
 * text-sm로 한 단계 ↑ — 모바일은 기존 text-xs 유지).
 *
 * base(모바일 프리뷰) 크기 = 상세>주식 탭 모바일보다 **의도적으로 ~2px 작다**(2026-09 조정 —
 * 인증카드 프리뷰에서 "주식 현황"이 "포트폴리오"(도넛 라벨 실효 ~12px)보다 커 보여, 본문
 * 14→12px·히어로 20→17px로 낮춰 두 타입의 시각 밀도를 맞춤). 상세 탭·저장 PNG는 무관.
 * (`cardHeader` `py-2`·`cardTriggerButton` `gap-4`는 카드 전용 컴팩트 레이아웃이라 의도적 예외.)
 * `screenshotMode`인 컴포넌트가 프리뷰(작은 값)면 이 세트, 저장 PNG 캡처면 아래 `ASSET_THEME_SHOT_BIG`.
 */
export const ASSET_THEME_SHOT = {
  cardHeader: "flex flex-wrap items-center gap-4 py-2 transition-colors",
  cardTriggerButton: "flex items-center gap-4 flex-1 min-w-0 text-left",
  // sm:(PC 프리뷰)은 text-sm으로 한 단계 ↑ — R32(캡처 결정성)는 ASSET_THEME_SHOT_BIG에만 적용되고
  // 이 프리뷰 전용 세트는 화면 표시일 뿐 저장 PNG에 영향 없어 뷰포트 반응형이 안전하다.
  cardInfoName: "font-semibold text-xs sm:text-sm leading-tight",
  cardAmountMain: "text-xs sm:text-sm font-bold tabular-nums leading-tight",
  icon: "size-5",
  iconInitial: "text-[8px]",
  badge: "text-[9px] px-1 py-0 ml-1 leading-tight",
  summaryValue: "text-[17px] font-bold tabular-nums break-all leading-tight",
  profitAmount: "text-sm font-bold tabular-nums whitespace-nowrap",
  profitRate: "text-xs sm:text-sm font-bold tabular-nums whitespace-nowrap",
  legendGrid: "grid grid-cols-2 gap-x-4 gap-y-2 px-2",
  legendText: "text-xs sm:text-sm",
  bodyText: "text-xs sm:text-sm", // 토큰 미경유 본문(수량·"그 외 N종목"·헤더 라벨 등) 공용
} as const;

/**
 * 캡처(저장 PNG) 전용 — `ASSET_THEME_SHOT`의 폰트·아이콘 키를 **`SHOT_BIG_SCALE`배 한 결과**를
 * 하드코딩한 것. 680px 아트보드에서 프리뷰(~374px)와 비슷한 시각 비율. `sm:` 없음(R32).
 *
 * ⚠ Tailwind JIT가 `text-[Npx]`를 소스 문자열로 스캔하므로 런타임 계산·CSS 변수로 못 만든다.
 *    **`SHOT_BIG_SCALE`을 바꾸면 아래 값들을 `base × SCALE`(반올림)로 다시 계산해 교체할 것.**
 *    여기 `base`는 캡처 기준 고정 참조값이며, 2026-09부터 `ASSET_THEME_SHOT`(프리뷰) 실제
 *    값과는 분리됐다(프리뷰만 ~2px 낮춤 — 캡처 PNG 크기는 불변).
 *    base: cardInfoName/cardAmountMain 14, iconInitial 9, badge 10, summaryValue 20, profitAmount 16,
 *          profitRate 14, icon 24, legendText/bodyText 14.
 */
export const SHOT_BIG_SCALE = 1.46;

export const ASSET_THEME_SHOT_BIG = {
  cardHeader: ASSET_THEME_SHOT.cardHeader,
  cardTriggerButton: ASSET_THEME_SHOT.cardTriggerButton,
  cardInfoName: "font-semibold text-[20px] leading-tight",
  cardAmountMain: "text-[20px] font-bold tabular-nums leading-tight",
  icon: "size-[35px]",
  iconInitial: "text-[13px]",
  badge: "text-[15px] px-1 py-0 ml-1 leading-tight",
  summaryValue: "text-[29px] font-bold tabular-nums break-all leading-tight",
  profitAmount: "text-[23px] font-bold tabular-nums whitespace-nowrap",
  profitRate: "text-[20px] font-bold tabular-nums whitespace-nowrap",
  legendGrid: ASSET_THEME_SHOT.legendGrid,
  legendText: "text-[20px]",
  bodyText: "text-[20px]",
} as const;

/**
 * 수익/손실에 따른 색상 클래스 반환
 */
export function getProfitLossColor(value: number): string {
  return value >= 0 ? ASSET_THEME.profit : ASSET_THEME.loss;
}

/**
 * z-index 레이어 스케일 — 겹침 순서의 단일 출처(single source of truth)
 *
 * 규칙: 새 오버레이는 반드시 이 표의 값을 쓰고, 임의의 z-* 를 만들지 않는다.
 * 같은 층에 두 요소를 두면 DOM 순서에 따라 가려지므로 **동률 배치 금지**.
 *
 * - hint 가 nav 보다 위: 하단 네비·스크롤 버튼 위에서도 설명 팝오버가 보여야 한다.
 * - modalHint 가 modal 보다 위: 다이얼로그 안에서 연 InfoHint 가 가려지면 안 된다.
 *   (Popover 는 Portal 로 body 에 붙어 모달의 stacking context 밖에 놓인다)
 */
export const Z_LAYER = {
  base: 10,        // 카드 내 오버레이(로딩 가림막 등)
  raised: 20,      // 리사이저·겹침 컨트롤
  floating: 40,    // FAB, PWA 연결 프롬프트
  nav: 50,         // 하단 네비, 스크롤 투 톱
  hint: 60,        // InfoHint·Tooltip (nav 위)
  modal: 10001,    // Dialog·Sheet 오버레이
  modalContent: 10002,
  modalHint: 10003, // 모달 내부에서 열리는 InfoHint
  gate: 10100,     // 인앱 브라우저 게이트
  lock: 10200,     // 앱 잠금 화면
} as const;

/** Tailwind 임의값 클래스로 변환 (예: Z_LAYER.hint → "z-[60]") */
export function zClass(layer: keyof typeof Z_LAYER): string {
  return `z-[${Z_LAYER[layer]}]`;
}

/**
 * 공통 차트 팔레트 — 서로 뚜렷이 구분되는 10색
 * [0] 최대 비율 고정용, [1] 부채 대출 고정, [2] 부채 임차보증금 고정
 * [3~9] 나머지 자산 항목 순차 배정
 */
export const MAIN_PALETTE = [
  "#5b6fbf", // [0] 인디고  ← 최대 비율 고정
  "#c0625a", // [1] 빨강    ← 부채(대출) 고정
  "#c8854a", // [2] 주황    ← 부채(임차보증금) 고정
  "#d6b72eff", // [3] 황금
  "#3a9e6e", // [4] 초록
  "#2a9db5", // [5] 청록
  "#8860a8", // [6] 보라
  "#c45e8a", // [7] 분홍
  "#7a6236", // [8] 황토
  "#4a7ab5", // [9] 하늘파랑
  "#00BCD4", // [10] 쨍한 청록
  "#4e5763ff", // [11] 버튼
] as const;

/**
 * 인증카드(주식 현황 비중바·포트폴리오 도넛·분야 막대·해시태그 쪽지) 팔레트 — 홈과 같은 계열(5.238 #512).
 * `MAIN_PALETTE` 인덱스 [0,3,1,5,4,8,9] 참조 7색(신규 hex 0). [3]은 8자리 hex라 6자리로 정규화한다.
 * 순서 = 앞 3색이 홈 도넛 3색(인디고·황금·빨강), 하늘은 7번째(원형 이웃 인디고 회피). 핑크·보라·형광 계열은 쓰지 않는다.
 * 구 `PORTFOLIO_PALETTE`(고채도 10색)는 폐기 — 색 조정은 이 인덱스 목록만 손본다.
 */
export const SHARE_SAFE_PALETTE: readonly string[] = ([0, 3, 1, 5, 4, 8, 9] as const).map((i) => MAIN_PALETTE[i].slice(0, 7));

/** 해시태그 쪽지 압정 색 — 홈 도넛 빨강 [1] */
export const SHARE_PIN_COLOR: string = MAIN_PALETTE[1].slice(0, 7);

/**
 * 배경색 위에 얹을 글자색(흰/검정)을 상대휘도로 고른다 — 조각색 위 브랜드 텍스트 배지용.
 * `MAIN_PALETTE`에 `#RRGGBBAA` 8자리 hex가 섞여 있으므로 6·8자리를 모두 받는다.
 */
export function pickOnColor(hex: string): string {
  const h = hex.replace("#", "").slice(0, 6);
  if (h.length < 6) return "#FFFFFF";
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const luminance = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return luminance > 0.45 ? "#111111" : "#FFFFFF";
}

/**
 * 도넛 조각 라벨 글자색 — 조각색 위에서 흰색/검정 중 WCAG 대비가 큰 쪽(#4.46 #82).
 * `pickOnColor`는 휘도 0.45 컷이라 빨강·초록 조각에서 4.5:1을 못 넘겨 별도로 둔다.
 */
export function pickDonutLabelColor(hex: string): string {
  const h = hex.replace("#", "").slice(0, 6);
  if (h.length < 6) return "#FFFFFF";
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const whiteContrast = 1.05 / (lum + 0.05);
  const blackContrast = (lum + 0.05) / 0.05;
  return whiteContrast >= blackContrast ? "#FFFFFF" : "#000000";
}

/** "그 외"/미분류 롤업 색 — 램프 밖 중립 그레이(fill·텍스트 공용) */
export const SHARE_ETC_COLOR = "#8E8E93";

/**
 * hex 색상을 검정 쪽으로 `factor`만큼 혼합해 어둡게 — 인증카드 ETF 배지 원형처럼 "원래 색과
 * 같은 색조를 유지하되 흰/검정 고정 2톤보다 다양하고, 항상 밝은 텍스트와 대비되는 어두운 배경"이
 * 필요할 때 재사용. 기본 0.55는 `SHARE_SAFE_PALETTE` 7색 전체를 어떤 값이든
 * 상대휘도 0.45 미만(=밝은 텍스트로 충분히 대비)까지 낮추도록 실측 검증된 값.
 */
export function darkenColor(hex: string, factor = 0.55): string {
  const h = hex.replace("#", "").slice(0, 6);
  if (h.length < 6) return hex;
  const mix = (c: number) => Math.round(c * (1 - factor));
  const toHex = (c: number) => c.toString(16).padStart(2, "0");
  return `#${[0, 2, 4].map((i) => toHex(mix(parseInt(h.slice(i, i + 2), 16)))).join("")}`;
}

/**
 * CSS 클래스 조합 헬퍼
 */
export function cn(...classes: (string | undefined | false)[]): string {
  return classes.filter(Boolean).join(' ');
}

/**
 * 레이어(팝업·시트·대화상자) 안 내부 그룹 면 — 5.238 #513 전 레이어 통일. 면(#191c22) 위 `--foreground` 4% + 헤어라인·상단 하이라이트 inset, hover 7%.
 * 그룹 안 보조 글자(.text-muted-foreground)는 foreground/70(hover 면 위는 /80)으로 올려 그룹 위 ≥7:1(전역 --muted-foreground 불변). 3단(면 → 그룹 → hover)을 넘겨 중첩 금지(그룹 안 그룹은 면 없이 구분선만). 알파 4%가 상한(Safari P3 밝게 보임). 레이어 내부 `dark:bg-muted`·`dark:bg-foreground/10|15` 직접 사용 금지
 */
export const LAYER_ACTION_DARK =
  "dark:bg-foreground/[0.04] dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/.06),inset_0_1px_0_rgb(255_255_255/.05)] dark:hover:bg-foreground/[0.07] dark:[&_.text-muted-foreground]:text-foreground/70 dark:hover:[&_.text-muted-foreground]:text-foreground/80";
/**
 * 세그먼트 컨트롤 다크 단일 규약(5.238 #515 → #516 C안) — InlineSelector(기본·fullWidth)·report-tabs·prompt 탭·GrowKindTabs·tabs.tsx 공용. 라이트는 각 사용처 현행 유지(다크 접두만).
 * 트랙 = foreground 4% + ring 10%, 선택 칸 = 중립 면 foreground 10%(ring 없음) + 글자 semibold + brand 2×16 언더라인(트랙 대비 페이지 3.85·시트 3.27 ≥3:1, segment-c-516 테스트가 계산).
 */
export const SEGMENT_TRACK_DARK = "dark:bg-foreground/[0.04] dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/.10)]";
export const SEGMENT_ON_FILL_DARK = "dark:bg-foreground/10";
export const SEGMENT_ON_DARK = `${SEGMENT_ON_FILL_DARK} dark:shadow-none`;
/** Radix Tabs(components/ui/tabs.tsx)용 — data-state 변형 */
export const SEGMENT_TABS_ON_DARK = "dark:data-[state=active]:bg-foreground/10 dark:data-[state=active]:shadow-none";
/** 선택 칸 하단 언더라인(16×2, 칸 하단 5px 위 가운데, 다크 한정) — 칸 안 정적 `<span aria-hidden className={SEGMENT_UL_DARK}/>`(칸은 relative). InlineSelector는 이동 막대(SegmentUnderline)가 같은 모양 */
export const SEGMENT_UL_DARK = "pointer-events-none absolute bottom-[5px] left-1/2 h-0.5 w-4 -translate-x-1/2 rounded-sm bg-brand hidden dark:block";
/** Radix Tabs 활성 칸 언더라인(::after) */
export const SEGMENT_TABS_UL_DARK = "relative dark:data-[state=active]:after:pointer-events-none dark:data-[state=active]:after:absolute dark:data-[state=active]:after:bottom-[5px] dark:data-[state=active]:after:left-1/2 dark:data-[state=active]:after:h-0.5 dark:data-[state=active]:after:w-4 dark:data-[state=active]:after:-translate-x-1/2 dark:data-[state=active]:after:rounded-sm dark:data-[state=active]:after:bg-brand dark:data-[state=active]:after:content-['']";
/** 세그먼트 칸 누름(.92, 90ms → 해제 280ms 스프링) — globals.css `.seg-press`, motion-safe(reduced-motion이면 색 전환만) */
export const SEGMENT_PRESS = "seg-press";
/** 다크 고스트(앱 전체, 5.238 #515: Button secondary 다크·직접 bg-secondary 버튼 공용) — 투명 + inset ring white/12%, 누름 white/8% (색 없음) */
export const LAYER_GHOST_DARK =
  "dark:bg-transparent dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/.12)] dark:hover:bg-white/8 dark:active:bg-white/8";
/**
 * 상단 막대 아이콘 고스트(더보기·설치, 5.238 #515) — 배경(#0e1116·#000) 위 경계 3:1(WCAG 1.4.11)을 위해 ring white 40%(12%는 1.3:1) + 면 white 6%, hover 10%.
 * foreground 알파만 사용(신규 hex 0). 일반 고스트(LAYER_GHOST_DARK)는 카드·시트 면 위라 12% 유지.
 */
export const HEADER_GHOST_DARK =
  "dark:bg-white/[0.06] dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/.40)] dark:hover:bg-white/10 dark:active:bg-white/10";
/**
 * 레이어 안 아이콘 타일(5.238 #513) — 자산군별 고정 색(순환 아님, 화면 간 일관). MAIN_PALETTE 4색만: 주식·과거=파랑[0], 현금·실물=하늘[9], 코인·부동산=노랑[3], 대출·매수매도=빨강[1].
 * 빨강은 타일에만 쓴다(버튼 채움·글자 금지). 사용: style={{ "--tile": ASSET_TILE_COLOR.stock }} + className={LAYER_TILE_DARK}. 라이트는 기존 아이콘 단색 유지(다크 한정)
 */
export const ASSET_TILE_COLOR = {
  stock: MAIN_PALETTE[0],
  yearly: MAIN_PALETTE[0],
  cash: MAIN_PALETTE[9],
  physical: MAIN_PALETTE[9],
  crypto: MAIN_PALETTE[3].slice(0, 7),
  realEstate: MAIN_PALETTE[3].slice(0, 7),
  loan: MAIN_PALETTE[1],
  trade: MAIN_PALETTE[1],
} as const;
/** 32px 타일·동심 radius 10·색 12% 틴트·아이콘은 색+white 20%(대비 ≥4:1). `--tile` 변수 필요 */
export const LAYER_TILE_DARK =
  "dark:flex dark:size-8 dark:items-center dark:justify-center dark:rounded-[10px] dark:bg-[color-mix(in_srgb,var(--tile)_12%,transparent)] dark:text-[color-mix(in_srgb,var(--tile)_80%,white)]";
