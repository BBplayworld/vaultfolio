# 시크릿에셋 디자인 시스템 (단일 출처)

> **이 문서는 시크릿에셋 UI/디자인의 단일 출처(source of truth)다.**
> 모든 신규·수정 UI 작업은 이 문서의 토큰·간격·컴포넌트 규약·모션 폴리시를 따른다.
> 정보 설계 휴리스틱(위계·집중도 "왜")은 §11, 디테일 폴리시 체크리스트는 §6을 본다.
> 색 토큰 출처: [globals.css](../../src/app/globals.css) · 컴포넌트 토큰: [config/theme.ts](../../src/config/theme.ts) `ASSET_THEME`/`MAIN_PALETTE`.

---

## 0. 디자인 철학

1. **다크 우선·블랙 기반.** 배경=블랙, 전경=화이트의 고대비 위에 의미색만 절제해서 얹는다. 라이트 모드도 동일 토큰으로 자동 대응(하드코딩 색 금지).
2. **핵심 데이터에 집중.** 화면당 시선 1순위는 Hero 지표(순자산·수익). 부차 정보는 접거나 약화.
3. **보더리스 플랫.** 테두리보다 **배경 톤차·그림자**로 면을 나눈다. 라이트는 카드 외곽선·그림자 없이 **배경 톤차가 1순위**(#4.42). 보조 액션은 `outline`(테두리) 대신 `secondary`(은은한 배경).
4. **토큰만 사용.** `text-black`/`bg-white`/원시 `#hex` className 금지 → 시맨틱 토큰(`text-foreground`/`bg-background`/`bg-card`…).

---

## 1. 색상 토큰

### 1.1 표면·전경 (시맨틱, 라이트/다크 자동)
| 용도 | 토큰 | 라이트 | 다크 |
|---|---|---|---|
| 배경 | `bg-background`/`text-foreground` | `oklch(0.96 0.004 250)` #F0F2F4 / 블랙 | `oklch(0.16 0.010 265)` #0B0D12 / foreground `oklch(0.965 0.004 265)` |
| 카드 | `bg-card` `text-card-foreground` | 화이트 | `oklch(0.225 0.012 265)` #191C22 |
| 팝오버·시트·다이얼로그 | `bg-popover` (다크 한정 Dialog·AlertDialog·Sheet·Drawer·FAB 시트 `dark:bg-popover`. 예외: 인증카드 대화상자 틀은 다크 `bg-background`, 외곽 `border` 유지(5.185). 5.195 #404 r2-1: 다크만 제어 바 위·아래 선·띠 제거(`dark:border-y-0 dark:bg-transparent`), 프리뷰 카드는 틀 안에 들인 안쪽 카드 `dark:bg-card`·테두리 없음 — 모바일 래퍼 4px + 카드 패딩 4px(합 8px = 내용 폭 변경 전과 같음, qa D-1)·모서리 12px(`dark:rounded-lg`), sm 래퍼 16px(위 4px)·카드 패딩 12px·모서리 8px(`sm:dark:rounded-sm`, 바깥 틀 이하 동심). 워터마크 다크 모바일 `top-3 right-3`. 라이트·저장 PNG(#000) 불변) | 화이트 | `oklch(0.275 0.014 265)` #24282F (불투명) |
| 약화 면/텍스트 | `bg-muted` `text-muted-foreground` | — | muted·secondary `oklch(0.31 0.014 265)` / mf `oklch(0.74 0.016 265)` / accent(hover) `oklch(0.33 0.014 265)` |
| 보조 액션 | `bg-secondary` / `variant="secondary"` | — | — |
| 보더 | `border-border` (다크는 `white/10`) | `oklch(0.91)` 장식 헤어라인(인터랙티브 경계는 `--input` .58) | white 10% |
| 포커스 링 | 전역 `outline-ring/50` (globals.css base) | — | — |

다크 고도(#4.42 후속): bg < card < popover < muted < accent, 청남색 hue 265·채도 0.010~0.016(초과 금지). 다크 카드·다이얼로그·시트는 테두리 없이 톤차로 분리하고, Input·Select 트리거만 `border-input` 경계를 유지한다(WCAG 1.4.11). 새 색 토큰 없이 값만 교체.

- **레이어 면 3단 (5.238 #513, 다크 한정·라이트 불변)**: Sheet·Dialog·AlertDialog·Popover·Select·ModalShell 푸터·토스트·종목 검색 드롭다운·차트 툴팁 면 = `--popover` = `--card`(#191c22, `oklch(.225 .012 265)`). ① 면 → ② 내부 그룹 `LAYER_ACTION_DARK`(`config/theme.ts`: `--foreground` 4% + inset 헤어라인 white/6% + 상단 하이라이트 white/5%, hover 7%, 4%가 상한) → ③ hover/눌림. 3단 초과 중첩 금지(그룹 안 그룹은 면 없이 구분선 white/7%). 레이어 내부에서 `dark:bg-muted`·`dark:bg-foreground/10|15` 직접 사용 금지(정보 박스 포함 `LAYER_ACTION_DARK` 참조). 칩·취소·보조 버튼 = 고스트 `LAYER_GHOST_DARK`(투명 + inset ring white/12%, 누름 white/8%). (자산군 색 아이콘 타일은 5.242 #525에서 폐지 — 단색 라인 아이콘) 경계: Dialog·Sheet `dark:shadow` 헤어라인(white/8%), 부유형 `dark:ring-1 ring-white/10 + shadow-lg`, 토스트 globals.css `.dark [data-sonner-toast]`, ModalShell 헤더·푸터 `border-white/7`·취소 고스트. 입력 칸(Input·Textarea·SelectTrigger) 다크 = white 3% + inset ring white/12%. `ASSET_THEME.subCard`는 비레이어(상세 증권사별 타일)라 구 `--popover` 값을 토큰 대신 리터럴 `dark:bg-[oklch(0.275_0.014_265)]`(= oklch(0.275 0.014 265))로 고정 보존한다 — `--popover`가 `--card`로 통일되며 상세 화면 다크가 바뀌지 않게 하기 위함(비레이어 diff 0). 새 사용처 금지. 그룹 안 보조 글자는 `LAYER_ACTION_DARK`가 `.text-muted-foreground`를 foreground/70으로 올려 그룹 위 ≥7:1(전역 `--muted-foreground` 불변, 측정 테스트 `dark-layer-513-fix`). 레이어 안 `button.bg-secondary`(AlertDialogCancel·빠른 칩·토글 포함)·`[role=radiogroup]` 세그먼트는 globals.css 레이어 한정 규칙이 고스트(투명 + ring white/12%)·선택=brand 12% 면 + ring 40%로 덮는다(공용 컴포넌트 클래스는 비레이어 diff 0 위해 불변). 스크린샷 가져오기 선택 행 = 면 + `dark:ring-brand/40`. SelectItem focus 다크 = white 7%. `Button` secondary·일반 배경 위에는 쓰지 않는다.
- **설정형 목록 (5.242 #525, 5.241 동심 radius 항목 대체)**: 자산 업데이트 시트 1·2depth·매수·매도 목록은 박스·색 타일 없이 시트 면 위에 직접 — 행 `px-4 gap-4 min-h-[52px]`(1depth `min-h-16`), 단색 라인 아이콘 `text-muted-foreground` 20px(1depth 큰 행만 `text-foreground` 24px), 라벨 `text-base font-medium`, 메타·부제 `text-xs`(타입 스케일 토큰), 행 사이 헤어라인은 라벨 시작선(52px, 1depth 56px)부터. 누름 = `tap-row` 면이 시트 전폭(모서리 0, scale 금지 — `tap` 토큰 혼용 금지). 색은 상태만(30일 이상 주황·오늘 ✓ brand). `LAYER_TILE_*`·`ASSET_TILE_COLOR` 삭제
- **세그먼트 사용처 확대 (5.242 #525 ①)**: 입금/출금·상환/추가 대출·공통/개별 적용·중복 거래 처리도 `InlineSelector`(SEGMENT 토큰)만 쓴다 — `Button brand/secondary` 쌍·`bg-brand text-primary-foreground` 채움 토글 금지(의미색인 매수/매도 토글은 예외)
- **폼·가져오기 본문 박스 0 (5.242 #525)**: 입력 폼·스크린샷 가져오기·holdings-resync 본문 안에 `bg-muted/*`·`LAYER_ACTION_DARK`·`bg-primary/5`·`bg-amber/destructive 면`·점선 영역을 쓰지 않는다. 구분은 간격(`gap-5`)·헤어라인(`border-border/40`), 경고는 의미색 텍스트(+아이콘), 업로드는 `ScreenshotUploadRow` 한 줄 행. 선택 표시는 brand ring 대신 중립 면 10%·체크
- **입력 레이어(ModalShell) 모바일 (5.241 #523)**: 비PC에서 레이어 상한 `100dvh-24px`(기존 48px), 푸터(취소/기록)는 sticky 해제로 본문 끝에 이어 붙고 스크롤 주체는 본문 1개(스크린샷 가져오기 목록의 자체 `max-h overflow` 스크롤도 모바일에서 해제). 끝 여유 = `max(홈 바 인셋, 34px) + 12px`. 머리는 고정, PC는 sticky·기존 높이 그대로
- **세그먼트·고스트 단일 규약 (5.238 #515, 다크 한정·라이트 불변)**: #513 레이어 한정 CSS 오버라이드(`globals.css`의 `button.bg-secondary`·`[role=radiogroup]` 블록)는 **삭제**하고 컴포넌트 클래스로 흡수 — 레이어 안·밖 구분 없음. ① 세그먼트 = `theme.ts` `SEGMENT_TRACK_DARK`(트랙 foreground 4% + ring 10%)·`SEGMENT_ON_FILL_DARK`(brand 12%)·`SEGMENT_ON_DARK`(+ brand ring 1px 100%)·`SEGMENT_TABS_ON_DARK`(Radix tabs). 선택 ring은 트랙 대비 3:1(#191c22·#0e1116)이라 brand 40%·55%(1.7~2.2:1)가 미달 → 100%(3.3:1 이상). 사용처: InlineSelector 기본·fullWidth(설정 thumb 포함)·report-tabs·prompt 탭·`tabs.tsx`, GrowKindTabs는 fill만. ② Button `secondary` 다크 = `LAYER_GHOST_DARK`(투명 + ring 12% + hover/active white 8%), 직접 `bg-secondary`를 쓰는 버튼 역할 6곳도 같은 토큰(면·배지·스켈레톤은 유지). ③ 상단 보조 아이콘(더보기·설치) = `HEADER_ENTRY_BTN_GHOST`(라이트 bg-secondary, 다크 `HEADER_GHOST_DARK` = 면 white 6% + ring 40%: 12%는 배경 #0e1116·#000 위 1.3:1이라 3:1 미달). 한 막대 brand 채움은 인증카드 진입 1개. 신규 레이어 슬롯·회색 `dark:bg-muted|foreground/15` 직접 사용 금지. **아이콘 전용 보조 = ring 40%(상단 막대 `HEADER_GHOST_DARK`), 텍스트 보조 = ring 12%(`LAYER_GHOST_DARK`)**; 단 대화상자·시트 안 아이콘 보조 버튼은 #513 값(12%)을 우선한다(CEO 조건 ②). 레이어 안 secondary Button에 `LAYER_ACTION_DARK`를 함께 쓰지 않는다(cn이 뒤 클래스로 고스트를 덮음). 세그먼트 기본 경로 다크 반경 = 트랙 lg·칸 md(fullWidth와 동일).
- **팝업 안 행·박스 = 다크 `bg-muted`(#383, 5.186)**: 대화상자·시트(틀 popover .275) 안의 선택 행·정보 박스는 라이트 `bg-card` 그대로 두고 다크만 `dark:bg-muted`(.31)를 덧붙여 틀보다 위로 띄운다(FAB 시트 선례, hover는 `hover:bg-accent dark:hover:bg-accent`). 적용: tool-menu 대화상자 행(공유·동기화 선택·도움말 선택)·cloud-sync 박스·거래 삭제 롤백 박스·스크린샷 미리보기 선택 행 6파일(해제 행 `bg-muted/30 opacity-60`보다 위 — 라이트와 판독 순서 같음). 알림 켜기 `예시 알림` 상자(#5.192 F3, 안의 알림 카드는 그보다 위 `dark:bg-accent`). 차트 툴팁 면도 `bg-popover shadow-md`(다크 `border-0`, 배당 차트 #5.192 F1) — `bg-background` 툴팁은 다크에서 카드보다 낮다. 예외(대상 아님): 더보기 **페이지** 행(bg 위 card라 정상), 인증카드 대화상자(틀 5.185 `dark:bg-background`, 안쪽 프리뷰 카드 5.195 `dark:bg-card` — §1.1 표), 공용 `dialog.tsx`·`--popover` 값.

### 1.2 의미색 (이것만 색을 쓴다)
| 의미 | 토큰 | 값 |
|---|---|---|
| **브랜드(확인·제출·선택)** | `variant="brand"` / `--brand` / `MAIN_PALETTE[0]` | **#5b6fbf 인디고** (라이트·다크 동일, foreground #fff) |
| **중요·강조(순자산·경고성 배지·주의 유도)** | `ASSET_THEME.important` / `importantHex` | **주황 `text-orange-600 dark:text-orange-400` / #ff8904** |
| **본문 크기 순자산 금액 글자(#5.191)** | `ASSET_THEME.importantText` | **`text-orange-700 dark:text-orange-400`** — `text-sm` 금액(상세 패널·Hero 끝 값)은 important(라이트 3.59)로 4.5 미달이라 이 토큰. 대표 결정 2026-11-30 "상세·성과 전반 순자산은 주황" |
| 이익 / 매수 / 입금·상환 | `ASSET_THEME.profit` (`getProfitLossColor(v)`) | **빨강** `text-rose-700 dark:text-rose-400` (#5.192 R3: 라이트 600은 캔버스 4.03·Hero 틴트 3.57로 미달 → 700 = 5.37·4.75) |
| 손실 / 매도 / 출금·차입 | `ASSET_THEME.loss` | **파랑** `text-blue-700 dark:text-blue-400` (#5.192 R3, Hero 틴트 5.38) |
| 부채·임차보증금 차감 | `ASSET_THEME.liability` | rose 계열 |
| 삭제·위험 | `variant="destructive"` / `--destructive` | oklch 레드 |
| 삭제·위험 채움(버튼·배지 배경, 흰 글자) | `bg-destructive-fill` (`--destructive-fill`) | 5.221: 다크 `oklch(.56 .23 27.325)` 흰 글자 5.2:1(기존 `destructive/60` 합성 4.3:1), 라이트는 `--destructive`와 같은 값. 글자·테두리색은 계속 `--destructive` |
| 라벨 배지 글자(`bg-primary/10` 면: `GROUP_BADGE`·`categoryBox`·`이번 달`·결산 배지·세금 태그) | `ASSET_THEME.primary.badgeText` | `text-indigo-700 dark:text-primary` (#5.192 C4·E9: 라이트 text-primary 4.01~4.08 미달 → 7.07). 비중 %·일반 강조 글자에 `text-primary` 금지 → `text-foreground font-semibold` |
| 정보 아이콘류 | sky(아이콘 한정) | `text-sky-600 dark:text-sky-400/70` (#5.192: 라이트 /70은 캔버스 2.45로 그래픽 3:1 미달 → 불투명 3.65·흰 4.10) |

**불변 규칙**
- **손익=한국 관습**: 이익=빨강·손실=파랑. 직접 하드코딩 금지(`text-red-500`·`text-blue-500` 등 금지), `getProfitLossColor()`·`ASSET_THEME.profit`/`loss` 사용.
- **손익색 예외(손익이 아니어도 빨강·파랑을 쓰는 곳)는 아래뿐이다** (#5.192 R2 대표 결정 A안 2026-11-30): ① 매수=빨강·매도=파랑 ② 현금 **입금=빨강·출금=파랑** ③ 대출 **상환=빨강·차입(추가 대출)=파랑**. 값은 위 profit/loss 토큰 그대로. 그 밖(PIN 필수 표시·정보 문구 등)에 손익색 금지 — 주의 유도는 `importantText`.
- **파랑은 손익 전용.** 정보성 텍스트(환율 등)는 파랑 금지 → 중립 `text-muted-foreground`. (정보 "아이콘"만 sky 허용 — 형태로 구분됨)
- **순자산/중요 수치는 주황(`important`)** 으로 1순위 강조. 브랜드 인디고는 "액션·선택"에만. 적용처(#5.192): 홈 Hero 금액 `importantText`(라이트 Hero 틴트 위 important 2.82 미달), 홈 도넛 중앙 순자산 `fill-orange-700 dark:fill-orange-400`, 홈 7일 추이 막대 important + `bg-current` 불투명(오늘은 x 라벨 굵게), 성적표 가계 비교 내 구간 칸 `bg-orange-600 dark:bg-orange-400`. 주황 배지(`bg-orange-500/10`) 위 글자도 `importantText`. **경계: `importantText`(orange-700)=순자산·핵심 수치·정보성 강조 배지(숫자·`새` 칩), `warningText`(amber-800 라이트/orange-400 다크)=상태·오류성 안내 문장(인식 실패·가져오기 경고·중복·조회 실패·오래된 백업·권한 거부·필수 선택, `text-sm` 이하 글자·배지 글자), `destructive`=삭제·한도 소진·저장 실패.** 금지 글자 클래스: `text-amber-500/600/700`·`text-orange-600/800`(흰·muted 면 대비 미달, rose와 혼동). 예외(유지): 아이콘(`importantHex`·`AlertTriangle`·`ShieldAlert`), 배지 테두리 `border-amber-*`, 큰 글자, `theme.ts important`·별점·메달·세금 아이콘, `정기` 배지. 인식 실패 제목도 `warningText`(orange-800 폐기). 라벨 배지(`bg-primary/10`) 글자는 `primary.badgeText`.
- **주황(`important`)은 "순자산" 전용이 아니라 화면 전체의 범용 강조색이다** — 검정 배경·흰 전경·회색 제목이라는 기본 톤 위에서 **사용자가 눈여겨봐야 할 항목**(마감 임박·미백업·높은 심각도 배지 등)을 튀지 않게 부각시킬 때 1순위로 쓴다. 삭제·위험(`destructive`)만큼 강하지 않되 `text-muted-foreground`보다 확실히 눈에 띄어야 하는 "주의 유도" 톤에 적합. 예: 세금 캘린더 `severity==="high"` 배지(`bg-orange-500/10 text-orange-600 dark:text-orange-400`), 백업 미실시 경고(`backup-nudge.tsx`), 오래된 백업 안내(`tool-menu.tsx`). 새로운 강조·경고성 UI를 만들 때 색을 새로 고르지 말고 이 토큰부터 검토한다.
- CSS 클래스 UI = `--brand`/`variant="brand"`, 차트·캔버스 등 JS/인라인 = `MAIN_PALETTE[0]`.
- **진행률·달성도 시각화는 주황 대신 세그먼트 레벨미터를 우선 검토한다** — 주황(`important`)은 순자산 금액 등 핵심 수치 강조 전용으로 아끼고, 진행률 바에까지 재사용하면 중복된다. (과거 `LevelMeter` 컴포넌트는 5.210에서 적용처 0으로 삭제 — 필요하면 `SHARE_SAFE_PALETTE`(§1.3)로 새로 만든다). 설치 단계 등 선형 `Progress` 사용처는 기본 브랜드색 유지.

### 1.3 차트 팔레트 (`MAIN_PALETTE`, 12색)
`[0]` 인디고=최대 비율 고정 · `[1]` 빨강=대출 고정 · `[2]` 주황=임차보증금 고정 · `[3~10]` 자산 항목 순차 · `[11]` `#4e5763` 무채색 버튼. `assignColors`에서 **최댓값=`MAIN_PALETTE[0]`** 규칙 유지. (CSS `--chart-1~6`은 라이트=teal/다크=indigo 계열)

**`SHARE_SAFE_PALETTE` / `SHARE_PIN_COLOR` / `SHARE_ETC_COLOR` / `pickOnColor()`** (theme.ts, 5.238 #512 개정) — 인증카드 팔레트는 `MAIN_PALETTE` 인덱스 [0,3,1,5,4,8,9] 참조 **7색**(6자리 정규화, 신규 hex 0, 핑크·보라·형광 배제, 앞 3색 = 홈 도넛 3색 인디고·황금·빨강, 하늘 [9]은 7번째 — 원형이라 3~6항목에서 인디고와 이웃하지 않음, #515). 구 `PORTFOLIO_PALETTE` 고채도 10색은 폐기. 압정 `SHARE_PIN_COLOR`=`MAIN_PALETTE[1]`, '그 외' `#8E8E93` 불변. 도넛 라벨 7색 모두 ≥4.5:1(vitest 전수). 아래 "고채도 10색" 설명은 대체됨
- "그 외"/미분류는 `SHARE_ETC_COLOR`(`#8E8E93`).
- **팔레트 색을 글자색으로 쓰지 않는다(5.174 실측).** 다크(배경·팝오버)에서는 4.0~10.6:1이지만 **라이트에서는 10색 전부 4.5:1 미달**(프리뷰 배경 #F0F2F4 대비 1.76~3.53, 저장 PNG 흰 배경 대비 1.98~3.96). 이전 문구 "라이트에서 문제되면 2색만 조정"은 실측과 달라 폐기.
- **범례 % 규칙**: 범례·도넛 라벨의 비중 % 글자는 `text-foreground font-bold tabular-nums`, 식별색은 점·막대·조각 면만 담당한다(홈 도넛 범례(#5.192 C3), 주식 현황·상세 주식 범례, 상세 현금·암호화폐·부동산·대출 범례 `ShareBarLegend`(#5.176), 분야·보유 유형 막대 범례, 포트폴리오 도넛 라벨). 주식 범례의 `그 외 N종목`·4탭 범례의 `그 외 N개` % 는 `text-muted-foreground` 유지.
- **상세 자산 탭 항목 색 = 지금 탭 목록의 `assignColors`(#5.176)**: 현금·암호화폐·부동산·대출·주식 모두 지금 보고 있는 분류 탭 목록에 순위색을 매긴다(최대 항목 `MAIN_PALETTE[0]`). 종류별 고정색(옛 `CASH_TYPE_COLORS`·`LOAN_TYPE_COLORS`)은 같은 종류 계좌가 같은 색이 돼서 폐지했다. 바·범례·카드 점·카드 하단 막대가 같은 색을 쓴다.
- 팔레트 색 **면 위 글자**(해시태그 쪽지 등)는 `pickDonutLabelColor`(흰/검정 중 대비 큰 쪽)를 쓴다 — `pickOnColor`(휘도 0.45 컷)는 에메랄드·시안·오렌지·라임·앰버에서 흰 글자를 골라 2.0~2.6:1이 된다.
- `pickOnColor(hex)` = 배경 상대휘도로 흰/검정 글자색 선택(조각색 위 ETF 브랜드 배지 텍스트용). 6·8자리(`#RRGGBBAA`) hex를 모두 받도록 방어적으로 구현(현재 `MAIN_PALETTE`엔 8자리 값 없음, 과거 호환용).
- `darkenColor(hex, factor=0.55)` = hex를 검정 쪽으로 `factor`만큼 혼합(2026-09, ETF 배지 원형 배경용) — 조각색 그대로(밋밋)나 `pickOnColor` 흰/검정 2톤 고정(팔레트 대부분이 흰색으로 수렴)의 대안. `SHARE_SAFE_PALETTE` 10색 전체가 기본값 0.55에서 상대휘도 0.45 미만(=밝은 텍스트로 충분히 대비)까지 낮아지도록 실측 검증됨. 조각마다 색조를 유지한 채 어두워져 "다양하면서도 항상 대비되는" 배지 배경에 재사용.

**`--ring-divider`** (globals.css) — 인증카드 포트폴리오 도넛 **조각 구분선**. **라이트 `#ffffff` / 다크 `#000000`** 고정. 웨지 `stroke` **5px**(`GAP_DEG=0`, 인접 조각의 stroke가 공유 모서리에서 겹쳐 한 줄이 됨). **도넛 외곽 링은 없다** — 별도 테두리 없이 조각 색면만으로 마감(#4.24).

**`ASSET_THEME_SHOT`** (theme.ts) — **인증카드 프리뷰 전용 토큰**(캡처 저장 PNG는 별도 `ASSET_THEME_SHOT_BIG`, 아래 참조). **뷰포트 반응형 접두 금지는 캡처 인스턴스(`ASSET_THEME_SHOT_BIG`·`big`/`shotBig` 분기)에만 해당**한다 — 저장 PNG가 PC/모바일에서 달라지는 버그 방지(qa-full-test-plan **R32**). 프리뷰 세트(`ASSET_THEME_SHOT`)는 화면 표시 전용이라 sm 경계 접두를 허용한다(현행 코드, 5.174 문서 정정). 타이포 토큰은 두 래퍼의 `type-fixed`가 모바일 값으로 고정한다. 그래서 `cardHeader`·`cardTriggerButton`·`cardInfoName`·`cardAmountMain`·`icon`·`iconInitial`·`badge`·`summaryValue`(`text-[17px]`)·`profitAmount`·`profitRate`·`legendGrid`(`grid-cols-2` 고정)·`legendText`(`text-xs` 고정)를 값으로 고정해 둔 세트다. 2026-09부터 상세>주식 탭 모바일보다 ~2px 작게 의도 조정(포트폴리오 도넛 라벨과 밀도 정렬). `screenshotMode`인 컴포넌트만 `ASSET_THEME` 대신 이 값을 쓴다(`StockCard`/`StockRowHeader`/`StockIcon`/`StockCategorySection`/`DetailSummaryHeader`/`ProfitMetric`). **캡처 DOM에 새 클래스를 넣을 때 반응형이 필요하면 SHOT 토큰에 고정값을 추가한다 — 캡처 분기에 반응형 접두를 직접 쓰지 않는다.**

---

## 2. 타이포 스케일 — 환경별 토큰 값 (#5.114 #215, 타이포 정본)

**크기 이름(`text-2xs`~`text-4xl`)은 그대로 쓰고, 값은 환경에 따라 `globals.css` 토큰이 바꾼다.** 모바일 값은 Tailwind 기본, 태블릿 +1px, PC +2px. 화면마다 `sm:`·`lg:` 크기 쌍이나 임의 px를 붙이지 않는다.

| 토큰 | 모바일 ~767 | 태블릿 768~1279 | PC 1280~ | 역할 |
|---|---|---|---|---|
| `text-2xs` | 11 | 12 | 12 | 메타 캡션(기준·시각·티커), 상태 배지(`기록만`·`완납`·종목 유형·`새`) |
| `text-xs` | 12 | 13 | 14 | 라벨 칩(`GROUP_BADGE` 류), 조밀한 표·달력 셀, 차트 옆 라벨, 조밀 세그먼트(`size="sm"`) |
| `text-sm` | 14 | 15 | 16 | 본문·라벨·금액·목록·버튼·설명 문장·세그먼트 기본 |
| `text-base` | 16 | 17 | 18 | 섹션(카드) 제목, Hero 보조 금액, 메뉴 행 제목, 뒤로 라벨 |
| `text-lg` | 18 | 19 | 20 | 페이지 제목(모바일), 다이얼로그 제목(shadcn 기본) |
| `text-xl` | 20 | 22 | 24 | 카드 Hero(모바일), 페이지 제목(태블릿·PC) |
| `text-2xl` | 24 | 27 | 30 | 페이지 Hero, 홈 Display(모바일), 카드 Hero(태블릿·PC) |
| `text-3xl` | 30 | 33 | 36 | 홈 Display(태블릿·PC) |
| `text-4xl` | 36 | 40 | 44 | 웰컴 제목 |

역할 → 클래스(일괄 적용 규칙):

| 역할 | 클래스 |
|---|---|
| 홈 Display(순자산) | `text-2xl md:text-3xl font-bold` |
| 페이지 Hero | `text-2xl font-bold` |
| 카드 Hero(허브 카드·성적표 합계) | `text-xl md:text-2xl font-bold` |
| Hero 보조 | 금액 `text-base font-bold` + 수익률 `text-sm font-bold` |
| 페이지 제목 | `PAGE_TITLE`(`@/config/theme` = `text-lg md:text-xl font-bold text-foreground text-balance`) |
| 1차 네비(홈 상단 상세·성과, PC 브라우저 1280+ 하위 화면 홈·상세·성과 #5.196) | `InlineSelector size="xl"`(`text-lg md:text-xl font-bold`). 하위 화면은 로고 + 선택기 + 세로 `Separator h-6` + `‹ 뒤로`, 현재 영역 `aria-current=page`, 설치 앱 `.pwa-hide-actions` 숨김 |
| TopBar 뒤로 라벨 | `text-base font-semibold` |
| 섹션(카드) 제목 | `text-base font-bold` |
| 섹션 라벨(홈 카드 `순자산`, 도구 타일 이름) | `text-sm font-semibold` |
| 메뉴 행 제목 | `MENU_LABEL`(`text-base font-medium`) — 크기를 상속에 맡기지 않는다 |
| 본문·금액·목록·버튼 / 설명 문장 | `text-sm` / `text-sm text-muted-foreground` |
| 메타 캡션 / 상태 배지 | `text-2xs text-muted-foreground` / `text-2xs font-semibold` |
| 라벨 칩 | `text-xs font-semibold` |
| 세그먼트 | `InlineSelector` 기본·fullWidth `text-sm`, `size="sm"` `text-xs`, `size="lg"` `text-sm md:text-base` |
| 표 숫자 | 일반 `text-sm tabular-nums`, 조밀(배당 표·가계 통계·달력 셀) `text-xs tabular-nums`(달력 셀 금액 `text-2xs md:text-xs`) |
| 다이얼로그 제목 | `DialogTitle` 기본(`text-lg font-semibold`) — 크기 덮어쓰기 금지 |
| 입력 | `Input`/`Textarea`의 `text-base md:text-sm` 유지(모바일 16px = iOS 확대 방지) |

규칙:
- **타입 경계는 `md`(48rem = 768)와 `xl`(80rem = 1280) 두 개뿐.** 토큰 값은 `globals.css` `@layer base`의 `@media (min-width: 48rem)`·`(min-width: 80rem)`에서만 바꾼다(`@theme inline`에 `--text-*`를 넣지 않는다 — 값이 클래스에 박혀 덮어쓰기가 듣지 않음). 줄높이 변수는 단위 없는 비율이라 덮어쓰지 않는다.
- **크기 클래스에 `sm:`·`lg:` 접두 금지, 임의 px(`text-[Npx]`) 금지.** 한 단계 올려야 할 때만 `md:text-*`를 쓴다. 예외: 인증카드(`ASSET_THEME_SHOT`·`SHOT_BIG`, `header-menu/share/*`), PWA 안내 삽화, 아이콘 원 안 이니셜 2곳(`text-[10px]`, 그림 요소). `type-scale-guard.test.ts`가 재유입을 막는다.
- **화면 글자는 어느 환경에서도 11px 미만 금지**(이니셜 제외). 9·10px 대신 `text-2xs`.
- **크기 없는 글자 금지**: 행 제목·시트 제목처럼 `body` 16px을 상속하던 글자는 `text-base`를 명시한다(상속 글자는 토큰을 따라가지 않아 PC에서 본문과 같아진다). `SheetTitle` 기본값이 `text-base`.
- **캡처 문장 줄바꿈(#373, 5.182 '넘칠 때만 분할')** — 캡처 DOM에서 한 줄 수용 글자수를 넘는 문장은 브라우저 줄바꿈에 맡기지 않는다(html-to-image와 DOM의 접힘이 0~4px 경계에서 달라 꼬리 줄·빈 줄이 생김). 캡처 블록 안에서 nowrap 폭을 실측해(`useCaptureLineFit`, `document.fonts.ready` 뒤 `useLayoutEffect`) **`w ≤ 블록 폭`(레이아웃 px, 여유 0 — 한 줄은 nowrap이라 다시 접히지 않음)이면 한 줄**, 넘치면 `splitLongDescriptionLine` 2줄로 정하고, 어느 쪽이든 줄마다 고정 높이 + nowrap을 준다. 판정 전·측정 실패는 2줄(넘침 0 쪽) 폴백이고 캡처는 `data-desc-fit="done"` 뒤에만 한다. 글자수만으로 나누면 한 줄에 들어가던 문장까지 2줄이 된다(5.181 f248ee13 카드 38.9%, 5.182 1차 여유 17px 카드 9.7% +31px로 반려). 측정은 조상 transform(대화상자 열림 scale) 배율을 빼고 레이아웃 px로 비교한다. 분할은 1자 어절 뒤(`홈 ⏎ 화면`)에서 자르지 않는다. 수용 글자수 이하 줄은 건드리지 않는다.
- **뷰포트와 무관하게 모바일 값으로 고정해야 하면 `type-fixed`**(인증카드 프리뷰·캡처 래퍼 2곳, R32). 그 요소 아래에만 듣고 Radix Portal 안쪽은 고정되지 않는다. 다이얼로그가 좁아 깨지면 `type-fixed`가 아니라 폭(`max-w`)을 늘린다.
- `html` 글자 크기(16px)는 건드리지 않는다 — 간격·아이콘·히트영역은 환경과 무관하게 같다.
- **`tailwind-merge` 순서**: `cn()` 안에서 크기 클래스는 줄높이 클래스(`leading-*`)보다 앞에 둔다(뒤에 오는 크기가 앞의 줄높이를 지운다). `text-2xs`는 크기로 인식돼 색 클래스와 서로 지우지 않는다(`type-scale-cn.test.ts`).
- 한글은 획이 많아 같은 px에서 라틴보다 작게 읽힌다 — 설명 문장은 캡션·`text-xs`가 아니라 `text-sm`. `text-xs`는 위 표의 칩·조밀 표·차트 옆 라벨로 한정한다.
- **웨이트는 3종만**: `font-medium`(보조 라벨) · `font-semibold`(강조·라벨) · `font-bold`(Hero·금액·제목). **`font-extrabold` 미사용**(인증카드 1곳 제외). shadcn 프리미티브의 `font-medium`은 그대로 둔다.
- **줄높이**: 여러 줄 산문(설명·안내·캡션)은 **line-height ≥1.5**(`leading-relaxed`/`leading-normal`/`leading-7`). 단일 줄 숫자·Hero 금액은 `leading-tight` 허용.
- Hero 내부도 1순위(금액) > 2순위(수익률) **반 단계** 차등.
- 숫자·수량·환율·건수·금액 등 **자릿수 흔들리는 표기는 전부 `tabular-nums`**. 제목 `text-balance`, 본문/설명 `text-pretty`, 한글 문장은 `break-keep`(어절 중간 줄바꿈 금지, C25). **공용 `DialogDescription`·`AlertDialogDescription`은 기본값이 `text-pretty break-keep`(5.223)이므로 호출부에 다시 쓰지 않는다. 어절 단위 꺾임이 맞지 않는 설치 카드만 `break-normal`.**
- SVG 차트 글자(`fontSize` 속성)는 토큰이 닿지 않는다 — 환경별 확대 대상이 아니다(별도 과제).
- **main(v5.113)보다 작아지는 값(조건 A와 그 예외, 이 목록 밖 감소 금지)**: ① 뒤로 라벨(전 폭) ② 태블릿 페이지 Hero 30 → 27 ③ 태블릿 1차 네비 24 → 22 ④ 조밀 표 14 → 13(배당 표·일 달력 셀) ⑤ 차트 옆 라벨 14 → 13(홈 추이 막대 값·날짜, 768~1279) ⑥ 상세 주식 범례 16 → 15(768~1279, 키우면 1024에서 종목명 말줄임) ⑦ **767 이하는 모바일 값** — 640~767은 1열 모바일 배치라 `sm:`로 커지던 글자가 휴대폰과 같은 값이 된다 ⑧ 1024~1279는 태블릿 값 — `lg:`로 커지던 글자가 1~3px 작다.
- 목록 행 라벨(성적표 5축 이름 등)은 섹션 제목이 아니다 — `text-sm md:text-base font-bold`. 대상 라벨(세금 일정 `who`)은 설명 문장이 아니라 `text-xs`.
- 고정 높이 배지(`h-4`)에 `text-xs`를 쓰면 태블릿·PC 글자(13·14px)가 들어가도록 `h-4 md:h-5`.
- 검수 폭: 360·390·430·768·1024·1280·1440과 경계 쌍 767↔768·1279↔1280.

---

## 3. 간격 · 반경 · 고도

### 3.1 간격 스케일 (4px 그리드)
`gap-1`(4) · `gap-1.5`(6) · `gap-2`(8) · `gap-3`(12) · `gap-4`(16) · `gap-5`(20) · `gap-6`(24).
- **섹션 간** `gap-5` · **카드 내부** `gap-3`/`space-y-3` · **카드 액션 행** `gap-2` · 인라인 라벨 `gap-1~1.5`.
- 페이지 컨테이너 좌우 거터 `px-3`(TopBar 버튼 라인과 일치) → 본문 카드 추가 패딩 0 (`ASSET_THEME.contentPad = "px-0"`).

### 3.2 반경(radius) — 동심 정렬
`--radius: 0.75rem`(12px) 기준. `rounded-sm`(8) `rounded-md`(10) `rounded-lg`(12) `rounded-xl`(16) `rounded-2xl`(20, `--radius-2xl` 신규).
- **동심 radius**: 바깥 컨테이너가 둥글면 안쪽 요소는 더 작은 radius로 정렬(바깥 `rounded-xl` → 안쪽 `rounded-lg`).
- 역할표: 카드 `xl` / 내부박스·컨트롤(Button·Input·Select) `lg` / 다이얼로그·시트·배너·Drawer 상단 `2xl` / 칩·배지·점·키패드 `full`. 세그먼트 트랙(`tabList1` xl, p-1.5) 안 트리거는 `md`. Select content `lg`(p-1 안 item `sm`), Popover `xl`.
- 장식용 색 그림자·그라데이션 금지(그림자는 중립 검정 저불투명). **예외(5.198 #410, 웰컴 한정·다른 화면 확산 금지)**: 웰컴 홈 미리보기 폰 프레임 — radius 32/26px(역할표 최대 2xl=20 초과, PWA 안내 삽화와 같은 그림 요소 예외), 뒤 `--brand` 28% radial 빛, 모바일 버튼 쪽 `--background` 20px 흐림. 컬러 아이콘 칩 금지 — 아이콘은 단색, 의미는 색·굵기로. 폰트는 시스템 스택 `--font-sans`(Inter 제거, 외부 폰트 로드 0).

### 3.3 고도(elevation) — 테두리보다 그림자
- 면 분리는 **배경 톤차(`bg-muted/40`, `bg-card/50`) → 그림자** 순으로. 테두리는 최후.
- **[필수] 보더리스 박스**: 박스·카드·의미색 콜아웃 컨테이너는 **테두리 없이 배경 톤차(+`shadow-xs`)로 표현**한다(팝업 내부 포함 전 영역). `border`(전방위 테두리)는 다음에만 허용 — hairline 구분선(`border-t`/`border-b`), 기능성(선택상태 표시·업로드 `border-dashed` 드롭존·segmented 트랙·인라인 코드/키캡 칩·`Badge`·단계 점 컨트롤), 다이얼로그/시트 프레임 외곽. 예: `border bg-card` → `bg-card shadow-xs`, `border border-amber-500/20 bg-amber-500/10` → `bg-amber-500/10`.
- 팝오버·시트·드롭다운 `shadow-2xl`, 활성 탭·작은 떠오름 `shadow-sm`.
- **[필수] 라이트 박스 분리(#4.42)**: 카드·SECTION·ROW·KPI는 `border`·`shadow` 없이 `bg-card` 톤차(다크만 `dark:border`/`dark:shadow-*`). 헤어라인 구분선은 `border-border dark:border-border/NN`(`/NN` 알파 단독 금지 — 라이트에서 사라짐). 점검: 카드 vs 캔버스 상대 대비 ≥1.10:1, 중첩 박스 ≥1.08:1(흰 부모 위 최소 `bg-muted/30`), 같은 색끼리 겹치는 Popover·Sheet는 헤어라인 border 또는 `shadow-md` 이상 유지. `--input` 경계(≥3:1)는 불변.
- **[필수] 라이트 뉴트럴 계조**(보더리스와 짝): 라이트는 순백 단일톤 금지 → **캔버스 `bg-background`(`oklch 0.96 0.004 250`) < 리세스 `bg-muted`(`0.88`) < 부상 `bg-card`(화이트)** 3단 + `shadow-xs/sm` 소프트 섀도우로 박스 분리. 다크는 card(`.205`)>background(`.145`) 톤차 유지. 토큰 출처 [globals.css](../../src/app/globals.css) `:root`/`.dark`. 소프트 섀도우는 `--shadow-2xs/xs/sm`(불투명도 .03~.06) + `:root:not(.dark) .shadow-*` 오버라이드(프리셋 미설정 상태에서도 적용).
- **[필수] 자산 카드 표면 계층**([theme.ts](../../src/config/theme.ts) `ASSET_THEME`): 라이트 모드는 다크 모드와 동일 구조(미러링)를 적용하되, 대조를 높이고 은은한 경계선을 두어 영역을 명확히 구분합니다. 자산 상세 콘텐츠(cardWrapper·섹션·subCard)는 캔버스와 통일(투명/faint 톤, 양 모드 동일 클래스 구조)하여 불필요한 레이어를 없애되, 상세 구분 영역(cardSection/subItemsWell 등)에는 불투명도를 높인 faint 톤(`bg-muted/40` 및 `/20`)과 아주 부드러운 소프트 보더(`border-border/10`, `divide-border/10`)를 적용하여 시각적 구분을 명확히 합니다. 허브·메뉴 카드만 `bg-card`(화이트)+은은한 보더(`border-border/10`)로 명도 pop을 구현합니다. 다크 모드는 현행 디자인(borderless 또는 기존 다크 전용 보더/디바이더)을 그대로 보존합니다.
- **[필수] 자산 상세 다크 BOX 구조(#4.44, 3단계 면 폐기)**: 다크에서 리스트 영역 전체=`ASSET_THEME.listBox`(`rounded-xl bg-card shadow-sm overflow-hidden`, 항목 사이 `divide-border/40`) 1장, 항목·펼침부(`cardExpandBox`)·`cardSection`/`Meta`/`cardActions`는 배경 투명(마지막 줄 `dark:pb-3`). 증권사별 타일(`subCard`)만 `dark:bg-popover rounded-lg`, `subItemsWell`은 투명 컨테이너(`background` 검정 well 금지). 항목 하단 비중 바는 `mx-4` 인셋이며 닫힌 항목의 구분 역할을 맡는다(listBox에 divide-y 없음, 펼친 항목만 `cardOpenDivider`). 주식 행 보유 비중 %는 **모든 폭에서** 메타 줄 dot-wrap 조각으로 보인다(`stock-row-share`, `수량 · 비중 · 점검 차례`, 조각 nowrap — 5.171, 옛 모바일 `max-sm:hidden` 폐지). 비중 범례는 일반 화면 최대 4칸(상위 3 + `그 외 N종목`, 비중 바도 같은 4구간, 누름 없음), 범례~목록 간격 16px(`mt-4`, 인증카드는 40px `mt-10` 그대로). 현금·암호화폐·부동산·대출 탭도 같은 규칙의 공용 `ShareBarLegend`(최대 4칸, 상위 3 + `그 외 N개`)를 쓰고, 머리 합계·카드 %·바·범례가 모두 **지금 탭 목록과 그 합계** 하나를 분모로 쓴다(#5.176, 범례~목록 간격은 각 탭 현행 유지). 상단 요약(`summaryBoxDark`)·거래내역·거래 화면·X-Ray도 같은 card 면. 인증카드(screenshotMode)·`cardWrapper`·SHOT 상수·라이트는 불변(`theme-shot.test.ts`로 고정).
- **구분선 2종**: **중립 헤어라인** `border-border/40`·`h-px bg-border/40`(§5.1) = 일반 행·헤더 분리 / **강조(accent) 구분선** `ASSET_THEME.dividerAccent`(=`border-t border-amber-400/25`, §1 별점 amber 톤) = 논리 그룹·섹션 경계('큰 단락')만. 강조 구분선도 위 "hairline 구분선(`border-t`/`border-b`)" 허용 범위 내 장식 구분선이며 박스 전방위 보더가 아니다. 색 하드코딩 금지 — 반드시 토큰 사용.
- **[필수] 인터랙티브 경계 대비(WCAG 1.4.11)**: 입력 필드·체크박스 등 조작 요소의 경계는 **3:1 이상**. 라이트는 헤드룸이 좁아 `border-input`(=`--input` `oklch(0.58)`)로 가시 경계를 준다(`Input`은 `border border-input dark:border-0`, `Checkbox`는 `border-input`). **다크는 보더리스 fill 유지**(`dark:border-0`, `--input` 별도 pin). 장식용 구분선(`--border`)은 1.4.11 대상이 아니므로 헤어라인을 무겁게 하지 않는다.

### 3.4 z-index 레이어 스케일 [필수]
겹침 순서의 단일 출처는 [theme.ts](../../src/config/theme.ts)의 **`Z_LAYER`** 상수다. **임의의 `z-*` 클래스를 새로 만들지 말고 반드시 이 상수를 `style={{ zIndex: Z_LAYER.x }}`로 주입**한다.

| 레이어 | 값 | 용도 |
| --- | --- | --- |
| `base` / `raised` | 10 / 20 | 카드 내 오버레이(로딩 가림막), 리사이저 |
| `floating` | 40 | FAB, PWA 연결 프롬프트 |
| `nav` | 50 | 하단 네비, 스크롤 투 톱 |
| `hint` | 60 | InfoHint·Tooltip — **nav보다 위** |
| `modal` / `modalContent` | 10001 / 10002 | Dialog·Sheet 오버레이/콘텐츠 |
| `modalHint` | 10003 | **모달 내부**에서 열리는 InfoHint |
| `gate` / `lock` | 10100 / 10200 | 인앱 브라우저 게이트, 앱 잠금 |

- **[금지] 동률 배치**: 같은 층에 두 오버레이를 두면 DOM 순서로 승부가 갈려 예측 불가다(과거 InfoHint와 하단 네비가 모두 `z-50`이라 힌트가 가려짐).
- **Popover는 Portal로 body에 붙어** 부모의 stacking context를 벗어난다. 따라서 다이얼로그 안에서 힌트를 쓰면 `hint`(60)로는 모달 콘텐츠(10002)에 반드시 가려진다 → `InfoHint`에 **`inModal`을 켜서 `modalHint`로 올린다.**

---

## 4. 레이아웃 구조

- **단일 컨테이너 + drill-down**: `home / detail/{tab} / activity/{tab}` (NavigationProvider, hash 동기화). `back()`은 항상 홈 복귀, `navigate()` 시 `scrollTo(0,0)`.
- **위계 순서**: Hero → 필터/컨트롤(항상 노출) → 리스트. 컨트롤은 접힘 밖.
- **본문 최상위 카드**: `ASSET_THEME.contentCard`(border-0·bg-transparent·shadow-none·풀블리드).
- **PWA 세이프에어리어**(globals.css `@media (display-mode: standalone)`): 모바일 하단 nav + `padding-top: max(1.5rem, env(safe-area-inset-top))`, PC 상단 nav. 일반 웹은 `nav.pwa-nav-container` 숨김. **5.238 #514**: 모바일 설치 앱 하단 nav는 플로팅 알약(64px·좌우16·인디케이터 위 max(12,safe)·다크 blur 금지/불투명 card·reduced-transparency 폴백), 본문 하단 여백 7.5rem·scroll-to-top 8rem+safe·토스트 = 알약 상단+12px(모달 푸터 규칙이 우선). **5.244 #529 토스트 오프셋 규칙 4종(globals.css, 순서 푸터→R4→R2→R1, `:has()`·`!important`)**: 푸터 슬롯 `calc(64px+…)` / R4 브라우저 FAB 바 `calc(61px + max(12.8px, inset))` / R2 holdings `resync-start` `max(145px, 50dvh-188px)`(중앙 정렬 대화상자 — 667·812 모두 12px 이상 여유), R4는 `:where()`로 특이도 (0,1,1)(푸터·R1·R2 (0,2,1)가 이김) / R1 FAB 시트 `fab-resync-done` 130px. 상단 이동 금지. 숫자 입력에서 소수점·부호·상한을 어기면 값을 지우지 않고 변경을 거부하고 입력 아래 접힘 행(`NumberInputHint`, `AlertCircle`+`text-destructive`, `aria-live`)으로 이유를 알린다(5.246). 같은 정보를 인라인(`role=status`)이 이미 보이는 흐름에서는 성공 토스트를 생략한다(FAB 복귀 저장, 5.245) — 실패·되돌리기 토스트는 유지. **`primary.badgeText` 다크 = `dark:text-indigo-300`**(선택 행 회색 면 위 4.19 → 약 5.3).
- **반응형**: `sm:`/`lg:` 분기 일관. 가로 넘침은 `overflow-x-auto`+`min-w-0` 체인, 스크롤바는 `.scrollbar-themed`. `useIsMobile()`의 `undefined`(hydration 전) 처리.

---

## 5. 컴포넌트 규약

- **웰컴 주 CTA(5.198 #410, 웰컴 한정)**: 첫 화면 단일 주 행동 = `Button variant="brand" size="lg"` + `WELCOME_PRIMARY_CTA`(`h-12 w-full gap-2 text-base font-semibold shadow-lg`, 끝 `ArrowRight`), 묶음 `max-w-sm`. 보조는 `secondary` 40px 1개. Button 사이즈에 48px를 추가하지 않는다 — 다른 화면에 쓰지 않는다. 같은 자리의 체험 복귀 화면은 등록이 이 토큰을 쓰고, 둘러보기는 `min-h-10` 글자 버튼.
- **버튼**: 확인·제출 = `variant="brand"`. 보조·취소·리스트 내 아이콘(수정/삭제/나누기) = `variant="secondary"`(테두리 없는 플랫). `outline` 신규 사용 지양. 카드 액션 아이콘 버튼 = `size="icon" variant="secondary"` + `ASSET_THEME.cardActionButton`(size-7.5 sm:size-8.5). `Button`은 누름 피드백 `active:not-disabled:scale-[0.96]` 내장(link·`static` 제외).
- **헤더 아이콘 진입 버튼(인증카드)** = brand 인디고 채움 `bg-brand text-white`(공용 상수 `HEADER_ENTRY_BTN_BRAND`, `MAIN_PALETTE[0]` = 하단 업데이트 버튼과 같은 색 — 대표 결정 #4.66 R8, R7 foreground 반전 폐기). hover `opacity-85`·누름 `scale-[0.96]`·40/44px 히트영역.
- **키패드(잠금 화면)**: 테두리·배경 없는 72px 숫자(`text-2xl font-medium`), 눌림만 `active:bg-muted` 원형. 낮은 화면(`max-height:620px`) 64px.
- **체크박스**: 기본 `Checkbox`(checked 시 자동 brand). 별도 색 금지.
- **스위치**: 공용 `Switch` checked 색은 `bg-brand`(#5.192 B2, Checkbox와 같은 규칙 — 이전 `primary`는 라이트 indigo-500·다크 회청으로 액션색이 갈렸다). 인증카드 `금액 표시`의 사용처 className `bg-brand`(5.174)는 같은 값이라 그대로 둔다. 스위치 행은 보이는 높이를 그대로 두고 Label `after:` 확장으로 행 전체 40px 누름 영역, `scale-*` 축소 금지.
- **다크 활성 칸 = `bg-foreground/15`**(5.148 #290 B6, 자체 세그먼트인 `PromptPreviewDialog` 탭 칸도 5.186 #383부터 같은 클래스 + 다크 글자 `dark:text-foreground` — 라이트는 `bg-background`·`text-brand` 그대로): InlineSelector 비-fullWidth 활성 칸은 라이트 `bg-background`, 다크 `dark:bg-foreground/15` + `dark:ring-1 dark:ring-inset dark:ring-foreground/50`(면 알파만으로는 트랙 대비 3:1 불가 — 테두리로 ≥3:1 확보, 활성 글자 ≥4.5 유지). 다크 대비 감사 기준 = 본문 4.5·큰 글자/조작 요소 3:1, `.dark` 변수 값은 건드리지 않고 요소 클래스만 교체(예: 손익 `dark:text-rose-400/blue-400`, 상장폐지 `text-destructive`, `새` 칩 면 `dark:bg-orange-500/5`)
- **탭/세그먼트**: InlineSelector로 전 차수 통일(`tabList2/3` 토큰은 #4.34에 삭제, `tabList1`·`tabList3Wrap`만 legacy 잔존). 화면 폭을 채우는 1차 선택(자산 변화 범위·기간)은 `InlineSelector fullWidth` — 같은 폭 칸·채운 썸+굵은 글자(외곽선 없음)·썸 `motion-safe:transition-[transform] duration-200`·칸 `min-h-10 text-sm active:scale-[0.96]`·화살표 키 이동.
- **상세 카테고리 줄(#5.177)**: 칸이 넘칠 수 있는 카테고리 줄은 줄바꿈 대신 내부 가로 스크롤(높이 변화 0) — 부동산·현금·대출·주식 모두 `CategoryScrollRow`(주식은 5.178 이관). 스크롤바 숨김, **넘치는 쪽 끝에만 24px `mask-image` 페이드**(정적 클래스 3종 — 끝만·시작만·양쪽, 스크롤·리사이즈마다 `scrollLeft > 1`·`scrollLeft + clientWidth < scrollWidth − 1`로 계산, 전환 없음, 넘치지 않거나 넘침 4px 이하면 `mask-image: none` — 숨은 칸 없이 끝 글자만 흐려지고 큰 넘침을 암시하므로, 5.180) + 컨테이너 `scroll-px-6`(선택·포커스로 옮긴 칸이 페이드 밖, 다음 칸이 일부 보여 힌트) — 잘린 칸만으로는 칸 사이 간격·둥근 끝에서 잘릴 때 숨은 칸 단서가 없다(5.177 D-1). 6칸 이상 `[&>button]:px-1.5`, 칸 히트 40px는 `after:-inset-y-1` + 컨테이너 `py-0.5`/`-my-0.5`(확장 영역이 스크롤 클립에 잘리지 않게), 컨테이너 radius `rounded-lg`(트랙 10 + 여백 2). 선택 칸·키보드(`:focus-visible`) 포커스 칸·이미 선택된 칸을 다시 탭한 경우(5.178 O-4, click 시점)는 `scrollIntoView` nearest 즉시 이동(smooth 금지, 마우스 포커스에 스크롤을 걸면 mousedown 중 줄이 움직여 클릭이 사라짐). 음수 마진을 `space-y` 자식에 직접 두지 않는다(간격을 덮음) — 한 겹 감싼다.
- **5.206 정리**: 하위 화면 뒤로가기·X-Ray 프롬프트·빈 상태 추가 버튼 히트 40, 라이트 보조 글자는 `text-foreground/70`·칩 글자 `text-indigo-700`, 2칸 세그먼트(성적표)는 트랙 `bg-muted/70`·선택 칸 `bg-card shadow-sm`, `transition-all` 금지는 theme·ui 공용까지 확장, X-Ray 축 줄도 `CategoryScrollRow`.
- **카드 접힘행 금액 열 넘침(5.178 O-2)**: 금액 열을 `flex-shrink-0` + 손익 한 줄 고정으로 두면 이름 최소폭 + 금액 열이 버튼보다 넓을 때 버튼이 넘치고 `cardWrapper overflow-hidden`이 펼침 `˅`를 자른다. 부동산은 금액 열 `min-w-0`, 손익 줄 `flex-wrap justify-end gap-y-0`(넘칠 때만 수익률 다음 줄), 금액 조각 `whitespace-nowrap` — 폭 경계 클래스 없이 넘치는 행만 줄바꿈(그 행만 높이 증가, 나머지 0). 코인(5.180 #369)은 왼쪽 메타(소수 수량)가 길어 줄이는 순서를 정한다: ① 금액 열 `shrink-[100]`(최소 = 금액 한 줄, 수익률만 다음 줄) ② 메타 줄을 조각 사이에서만 꺾음(DotLead) ③ 그래도 모자랄 때만 수량 줄바꿈(`[overflow-wrap:anywhere]`). **수량·금액 숫자는 말줄임·고정 % 상한 금지**(1차 수정의 `truncate`·`max-w-[50%]`는 `10…`처럼 다른 값으로 읽혀 qa FAIL). 왼쪽 열은 `flex-auto`(기준 폭 = 메타 한 줄, 이름 줄은 `w-0 min-w-full`로 폭 계산 제외), 메타 줄 폭은 왼쪽 열 + 당김 8px + 여유 2px — ①에서 왼쪽 열이 서브픽셀만큼 함께 줄어도 꺾이지 않게. 거래소별 하위 행은 640 미만에서 거래소명 위·수량 아래 2줄.
- **카드**: 접힘행 왼쪽=핵심 식별(이름·비중%), 상세(종류·금리·매입가 등)는 펼침(Collapsible)에. 비종목 자산도 주식 카드와 동일 패턴. 토큰: `cardWrapper`/`cardHeader`/`cardInfoName`/`cardAmountMain`…
- **다이얼로그**: 설명형(공유·동기화·가이드)은 `<DialogHeader className="text-left">`(모바일 중앙 정렬 방지). 짧은 확인 모달만 중앙 허용.
- **팝업 취소/닫기 버튼(통일 규약)**: ① 색 = `variant="secondary"`(테두리 없는 플랫, `outline` 금지). `AlertDialogCancel`도 secondary 기본. ② 순서 = DOM은 `[주요 버튼, 취소/닫기]` 순 → 모바일 취소 하단·PC 취소 우측(`DialogFooter`/`AlertDialogFooter` 기본 `flex-col ... sm:flex-row sm:justify-end`, 개별 오버라이드·`flex-col-reverse` 금지). ③ 텍스트 = 맥락별: 폼·설정·실행형(입력/제출/삭제/연결/앱잠금 등)은 **"취소"**, 읽기전용 정보(공지·미리보기·가이드 등)는 **"닫기"**.
- **드롭다운/Select**: 한국어 짤림 방지 — `min-w-[180px]`/`sm:max-w-[220px]` 여유. 항목 多 = 적응형 그리드 `grid-cols-2 sm:grid-cols-4`.
  - **목록 정렬 트리거(#4.73 상세·주식)** — 카테고리 줄 오른쪽 글자 버튼형 `SelectTrigger size="sm"`: 면·테두리 없음(`bg-transparent dark:bg-transparent dark:border-0`), `h-8 px-1.5 text-sm`, 히트 40px `after:absolute after:-inset-y-1`, 화살표 `size-3.5`(기본 `text-primary`), 기본값이 아닌 선택이면 `font-semibold text-foreground`. **아이콘형(`ArrowDownWideNarrow size-4`, 라벨 sr-only, 화살표 숨김, 히트 `after:-inset-1` 40×40)은 기본 정렬일 때만, 360px 미만 또는 7칸이면서 400px 미만**(r2 — 아이콘 색만으로는 선택 상태가 안 읽힘). 기본이 아닌 정렬을 고른 동안은 폭과 무관하게 라벨(좁으면 카테고리 쪽이 가로 스크롤, 정렬 변경 뒤 선택 칸 `scrollIntoView`). 반응형 조건 클래스는 정적 문자열로 둔다. 6칸 이상이면 `InlineSelector [&>button]:px-1.5` 조밀. 항목 `min-h-10`, 내용 `align="end"`.
- **부수 설명(InfoHint) [필수]**: 본문에 펼치지 말고 **아이콘+Popover**(hover+터치 동시지원, radix Tooltip ✗). 구현체는 [info-hint.tsx](../../src/app/(main)/_components/layout/ui/info-hint.tsx) **하나뿐이며 로컬 재정의 금지**(과거 profit-chart가 중복 정의해 규격이 갈렸음).
  - **`summary` 필수**: 팝오버 최상단에 **한 줄 요약**이 항상 먼저 온다. 상세는 `children`(선택)으로 그 아래. 요약 없이 장문만 넣지 않는다 — 열어봐도 결론을 모르는 힌트를 막기 위함.
  - 본문 폰트는 `text-sm`(§2 — `text-xs` 이하 지양). 레이어는 §3.4, 모달 내부에서는 `inModal`.
- **보안·사실 나열 체크 목록(#5.197)**: 면·테두리 없이 `Check size-4 text-primary`(아이콘 칸 `h-[1lh]`로 첫 줄 중앙) + `text-sm text-muted-foreground break-keep text-pretty`, 항목 간 `space-y-2`(제자리 펼침)·`space-y-3`(다이얼로그). 구현체 `SecurityFactList` 하나(로컬 재정의 금지). `text-brand`는 선택 표시와 헷갈려 쓰지 않는다
- **입력**: 날짜/시간 input은 globals.css 전역 리셋(appearance-none·min-w-0·max-w-100%)로 모바일 넘침 차단 — 폼별 `max-w` 임시방편 금지.

### 5.1 데이터 뷰 재사용 패턴 (레퍼런스: [asset-report-view.tsx](../../src/app/(main)/_components/views/activity/asset-report-view.tsx) 로컬 `SECTION`/`SectionHeader`/`GROUP_BADGE`/`SpecRow`·비교 그리드)

> 긴 데이터 화면(성적표·허브·상세 등)에서 위계·구분·정렬을 통일하는 레시피. 소비처 2곳 이상 되면 shared 컴포넌트로 추출.

- **대주제 섹션 구분** — 긴 뷰의 큰 항목 경계를 명확히: 외피 `rounded-xl bg-card p-4 space-y-3 dark:shadow-sm`(라이트 톤차 §3.3) + 헤더 = **칩 없는 단색 아이콘 `size-5`** + 굵은 제목(`text-base font-bold`, 톤과 무관하게 `text-foreground` 고정) + 선택 뱃지/InfoHint. 섹션 내부 서브박스는 `bg-muted/30`으로 한 단계 낮춰 중첩을 표현.
  - **아이콘 색 톤 구분(2026-08, #4.42에 칩 제거)** — 한 화면에 여러 대주제 섹션이 나란히 있을 때(`asset-report-view.tsx` `SectionHeader`의 `tone` prop) 제목 텍스트는 그대로 두고 아이콘 글자색만 섹션별로 달리해 은은하게 구분한다. 임의의 새 색을 만들지 않고 이미 의미가 정해진 토큰만 재사용: `brand`(`text-primary`, 기본) · `important`(`text-orange-600 dark:text-orange-400`, §1.2 순자산 강조 토큰) · `gold`(`text-amber-600 dark:text-amber-400`, 별점·등급 톤과 통일) · `info`(`text-sky-600 dark:text-sky-400`, 정보/보조 도구 성격). 섹션이 3~4개를 넘거나 새 의미가 필요하면 이 팔레트 안에서 먼저 고르고, 부족할 때만 새 토큰을 design-system.md에 추가한다.
- **소그룹 뱃지 라벨** — 섹션 안에서 산식 체인·목록 카테고리 등 하위 묶음의 시작을 표시: `inline-block rounded bg-primary/10 px-1.5 py-0.5 text-xs font-semibold text-primary`. muted 텍스트 라벨 대신 brand 톤 뱃지를 쓴다(§1.2 info 아이콘 sky와 구분 — 이건 라벨).
- **비교 표(그리드)** — 여러 기준을 컬럼 정렬로 대조: `overflow-x-auto` 래퍼(모바일 가로 넘침 보호) + `grid grid-cols-[1fr_auto_…] items-baseline gap-x-… gap-y-…` + 헤더행 + `col-span-N h-px bg-border/40` 구분선. 라벨 좌측, 값 우측(`text-right tabular-nums`), 폭 압축은 `formatShortCurrency`, `min-w-[…]`로 하한. 강조 컬럼만 `font-bold` + 부호색(`getProfitLossColor`).
  - **상태 배지는 글자 대신 모양으로(#5.184 #377, 레퍼런스 `monthly-dividend-stocks.tsx` 배당월 배지)** — 같은 글자(`N월`)에 상태를 접미어로 붙이지 않고 채운 면(확정·지급) / 점선 테두리(예상) / 무테 muted 글자(해당 없음)로 구분한다. 흑백에서도 구분되고 폭이 늘지 않는다. 선택 상태는 모양을 유지한 채 색만 brand(채움 → `bg-brand text-brand-foreground`, 점선 → `border-brand` + 글자 라이트 `text-indigo-600`·다크 `text-indigo-300`)로, `variant="default"` 흰 면 금지. 읽기는 sr-only 접미, 범례는 같은 모양 배지에 뜻 낱말(`지급`·`예상`·`보유 전`)을 넣어 표 위 1회, 화면에 있는 상태가 2개 이상일 때만. 팔레트색 인라인 style·`opacity-25` 흐림 금지(대비 미달). Hero 상태 배지도 '점선 = 예상'을 같이 쓴다. 상태 밖의 부가 성격(예: 특별배당, #5.187)은 배지 모양을 늘리지 않고 sr-only 접미 + 행 끝 muted 1줄(`text-xs text-muted-foreground tabular-nums break-keep`)로 알린다
  - **좁은 폭 표는 열 재배분 대신 행 2단(#5.163 #326, 적용 폭 **sm 미만(640px 미만)** #5.165 #332, 레퍼런스 `monthly-dividend-stocks.tsx`)** — 고정 폭 열 합이 안쪽 폭을 넘으면 열을 줄이지 않고 행을 나눈다: 식별(이름·메타·뱃지) 1단 전폭 + 숫자 2단 3열(`minmax(0,1fr)` + 고정 2열, 우측 정렬). DOM 한 벌·배치 클래스만 바꾸고(`max-sm:` = 폭 < 640, `sm:`와 맞물림), 숨기는 머리글은 `sr-only`(display:none 금지). 360~639도 고정 폭 5열은 열 폭이 뷰포트와 무관해 겹침이 줄지 않으므로 중간 경계(390·430)를 두지 않는다.
  - **'359px 이하' 접두는 `max-[360px]:`만(#5.165 #332)** — Tailwind 4의 `max-[N]`은 `width < N`이라 `max-[359px]:`는 359px 뷰포트에 걸리지 않는다. 짝은 `min-[360px]:`. `max-[359px]:` 재유입은 `type-scale-guard.test.ts`가 막는다.
  - **`auto` 값 열은 모바일에서 `1fr` 라벨 열을 0으로 붕괴시킨다**(라벨이 한 글자씩 세로로 깨짐). `min-w-[…]`는 반드시 **모든 열의 자연 폭 합 이상**이어야 가로 스크롤이 실제로 동작한다. 그 폭을 잡을 수 없으면 **모바일은 기준별 세로 스택(`sm:hidden`, 라벨-값 쌍 블록) + `hidden sm:grid`로 표**를 쓴다. 두 레이아웃은 반드시 같은 행 배열 소스를 map 해 JSX 중복을 만들지 않는다(예: `asset-report-view.tsx`의 `perfRows`).
  - 한 표 안에서 금액 포맷을 섞지 않는다(`formatShortCurrency` 억/만 표기 vs `formatPriceByMode`가 `full-only`일 때의 9자리 전체 표기 → 열 폭이 2배 이상 벌어짐).
- **기간 기록 막대(#5.191 `PeriodBars`, 자산 변화 일·주·월·연 공용)** — 막대 높이 = **순자산 수준**(손익색 아님, `BAR_FILL` = important + bg-current), 막대 위 숫자 = **앞 기록 대비 증감**(만원, 손익색). 높이를 증감으로 그리면 '높이 = 수준'으로 오독된다(대표 r3). 축을 자를 땐 **범례 `높이 = 순자산(N억부터)` + 모든 막대 아래 카드색 물결 틈** 두 장치 필수, 최솟값 < 최댓값 50%면 0부터. 정확 금액(원)은 아래 상세 패널에만(`PeriodDetail`, 항상 마운트·글자만 바뀜). 진행 중 칸 = 면 40% + 점선 테두리(Hero 점선 `진행 중` 배지와 같은 뜻). 선택 = `ring-2 ring-inset ring-brand` + x 라벨 bold. 최소 높이 152(보조 라벨 있으면 159, 5.224), 칸 52(md 64), 넘치면 내부 가로 스크롤 오른쪽 끝부터·페이드.
- **변화 원인 막대 행(#5.191 `CauseBars`)** — 기간마다 다른 원인 블록 금지: 행 `[이름 7rem(360 미만 5.5rem·md 이상 9rem, 5.194)][가로 막대 1fr(md 상한 24rem)][원 단위 금액][1rem]`, 이름은 괄호 묶음·마지막 어절(`기록 전`은 2어절 한 묶음)에서만 꺾고 꼬리+ⓘ nowrap(`splitCauseLabel`, C114), 막대 길이 = |값| ÷ 보이는 행 최댓값(최소 3%), \|금액\| 큰 순, 4줄 이상 상위 2 + `외 N개`(막대 `bg-foreground/45` — /30은 3:1 미달). 결론 문장(`넣은 돈 N%`) 없음.
- **Hero 이름 줄(#5.191)** — `[이름 굵게][상태 배지][구간 muted]`, 날짜 구간만으로 된 이름 금지(`10/28 → 11/30 변화` ✗ → `11월` + `진행 중` + `10/28 → 오늘`). 진행 중 배지 = `PROGRESS_BADGE`(면 없는 점선).
- **월 하단 통합 카드(#5.191)** — 부가 기능 카드를 여러 장 쌓지 않고 머리 없는 카드 1장의 `min-h-11` 행 목록(헤어라인 구분, 아이콘 단색 muted, 오른쪽 값 + `›`/`⌄`). 오래된 값 배지는 Hero 배지와 같은 `STALE_BADGE`로 도착지를 눈으로 잇는다.
- **월별 변화 리스트(인라인 카드, #4.67 R3 월별 기록 — 5.191에서 월별 막대로 대체)** — 여러 달 금액은 표·시트·가로 스크롤 대신 `SECTION` 카드 안 세로 리스트로 보인다. 줄 = 좌(월 `font-semibold`·이번 달 `GROUP_BADGE`·기록일 `text-sm muted`, 좌측만 줄바꿈) / 우(`tabular-nums whitespace-nowrap` 2줄: 순자산 원 단위 `text-sm font-semibold` 위, **앞 기록 대비 변화** 아래 — `getProfitLossColor` + `+`/U+2212, 0은 `0원` muted, 건너뛴 달 뒤 `· N월 대비` muted, 첫 기록 `첫 기록` muted) + 끝 `ChevronDown`(펼침 불가 줄은 같은 폭 빈 span). 줄 구분 `border-b border-border dark:border-border/40 last:border-b-0`. 펼칠 수 있는 줄은 줄 전체 `button`(min-h-14, `hover:bg-muted/40`+포커스 링, press scale 금지 — 가장자리 잘림) → 패널 `rounded-lg bg-muted/50 px-3 py-2`(카드 12 → 패널 8 동심), 자산군 금액·**순자산 기여 변화**(부채 증가 = 파랑 −, 변화 = 표시값 차), `sm↑` 금액·변화 한 줄(변화 열 `sm:min-w-28 sm:text-right sm:shrink-0` — 10억 이상 변화는 열이 늘어남·금액 `sm:text-right` → 우측 끝 줄마다 일치, <sm 폭 고정 없음). 펼침 모션은 항상 마운트 `grid-rows-[0fr↔1fr]` `motion-safe:transition-[grid-template-rows] duration-200` + 접힘 `inert`. 긴 목록은 처음 6줄 + `이전 N개월 더 보기`(40px). 짧은 표기(억·만) 금지 — 정확 금액. 레퍼런스 `monthly-log-block.tsx`.
- **새 소식 시트(#4.82, `WhatsNewHost`)** — 신규 토큰·패턴 0: FAB 시트 규칙 재사용(모바일 bottom + 그랩 핸들 스와이프 / PC right), 머리·`닫기`(brand) 고정, 목록만 스크롤. 항목은 카드·박스 없이 `divide-y divide-border dark:divide-border/40` 헤어라인 목록(제목 `text-sm font-semibold` · 본문 muted · 날짜 `text-[11px] tabular-nums`). `새` chip = 홈 팁 배지와 같은 주황 계열(`bg-orange-500/10`, 라이트 `text-orange-700`·다크 `text-orange-400`, 대비 4.5:1). `바로 가기 ›`는 `text-primary` 텍스트 버튼(`after:` 히트 확장 40px, press scale 0.96). 홈 팁 강조는 순위·Sparkles 아이콘·설명 줄에 실제 소식 노출만 — 배지 펄스·빨간 점 금지.
- **장부형 비교 표(#4.73 시장과 비교, 레퍼런스 `market-compare-view.tsx`)** — 기간 여러 개 × 값 행 2개 + 차이 행: `grid grid-cols-[minmax(3.75rem,1fr)_repeat(3,minmax(0,5rem))] sm:max-w-md sm:grid-cols-[minmax(5rem,1fr)_repeat(3,5.5rem)] items-baseline gap-x-1.5 gap-y-2`, `role=table`(행 `contents`+`role=row`). 기준 구간은 열 머리 아래 `text-[11px] leading-4 tabular-nums` `M/D→M/D`(공백·연도 없음, 375 미만 끝 날짜 `max-[374px]:block` 2줄 고정). 주인공 행 `text-base font-bold`+손익색, 비교 행 `text-sm font-medium`+손익색, 구분 `col-span-4 h-px bg-border dark:bg-border/40`, **차이 행은 손익색 금지 `text-foreground`**(평가처럼 읽히지 않게). 0.0은 부호 없이 muted, 값이 없으면 `—`(0% 금지). 조회 중은 표 틀 유지 + 값 칸만 `h-4 w-10~12 rounded` + `SKELETON_FILL`(4.84).
- **순위 목록 속 기준 줄(면 줄, #4.73)** — 종목 줄 `li flex justify-between py-2.5`(사이 헤어라인) 사이에 기준(시장) 줄을 같은 열·같은 오른쪽 끝으로 끼우고 면만 다르게: `-mx-2 my-1 rounded-md bg-muted/40 px-2 py-2`, 이름 muted. 앞뒤 헤어라인은 그리지 않는다. 줄은 `li`(버튼 아님, hover·press 없음).
- **진입 글줄(E1) → 4.88 폐지**: 자산 변화 › 주식의 시장과 비교 입구는 Hero 카드 안 글줄이 아니라 카드 바로 아래 형제 도구 타일(`MarketTile`, `ToolTile` 재사용, gap-3, `sm:max-w-md`). 다크에서 타일 면(`bg-card`)이 Hero 카드 면과 같아 카드 안에 두지 않는다.
  - **상세·주식의 E1(요약 안 글줄)은 4.83에서 삭제** — 아래 '도구 타일'로 대체. E1은 자산 변화 › 주식 Hero 아래(hero)에만 남는다.
- **도구 타일(#4.83 `StockToolTiles`)** — 요약 박스 바로 아래 입구 묶음: **(5.171) X-Ray 1개 전체 폭**(`grid grid-cols-1 gap-2`, 요약 카드와 좌우 끝 맞춤, 2줄 ToolTile 그대로 — 1줄 행 변형은 첫 화면 행 수 이득 0이라 기각). 5.170 시장·세금, 5.171 내 자산 점검 타일 제거(입구: 성과 허브 셋째 카드·홈 점검 차례 팁·차례 행 펼침·종목 한 장 머리). 타일 = `min-h-16 rounded-lg dark:rounded-xl bg-muted/50 dark:bg-card dark:shadow-sm px-3 py-3`(옛 X-Ray 스트립과 같은 면 토큰 — 새 색·토큰 0). 1줄 = 단색 아이콘 `size-4 text-primary` + 이름 `text-sm font-semibold` + `ChevronRight size-4 muted`(`ml-auto`), 2줄 = 미리보기 `text-sm muted`(값 `font-semibold text-foreground tabular-nums`, 숫자는 그 기능 화면의 정본 1개, 금액·투자 판단 없음). 타일 전체가 버튼, hover `bg-muted/70`, press `scale-[0.98]`(카드류). 도구가 4개를 넘으면 목록 카드(행 3+)로 전환 검토. 같은 목적지 입구가 다른 화면에 있으면 타일을 더하지 않는다(5.170 시장·세금 타일 제거).
- **이름 줄 입구(#4.83 `StockPageEntry`)** — 리스트 행 안에서 행 전체를 입구로 만들 때: 줄 전체 `button`(`min-h-14`), 왼쪽 이름 줄 + 둘째 줄 숫자 1개, `›` + (4.84) 아래 전폭 밴드 `h-20`(80px, 1년 종가 손익색 1.75px + 평단 점선 `stroke-foreground/40` 4-3 대시 + 눈금·현재가 태그 — 아래 `차트 가격 눈금`). **줄 전체 버튼은 press scale 금지**(hover/active 배경만, 월별 기록 줄과 같음). 로딩·실패에서 높이 불변(둘째 줄 `min-h-5`·밴드 80px 칸 예약).
- **카드 안 행 목록(#4.83 `KpiCard rows`/`HubChangeRows`)** — 허브 카드 머리(제목·금액) 아래 `border-t` 헤어라인 목록: 행 `min-h-11` = 이름 `text-sm font-medium`(왼쪽) + 값 `ml-auto text-sm muted tabular-nums`(손익 값만 손익색 semibold) + `ChevronRight size-4`. 머리 버튼과 행은 형제(중첩 금지), 행은 hover/active 배경만(scale 없음), 값 로딩 `h-4 w-16 rounded` + `SKELETON_FILL`. 1280은 `자산 변화`를 `lg:row-span-2`로 둔다. 행 버튼은 `-mx`로 넓히지 않고(구분선·쉐브론 4px 어긋남) 히트영역만 `after:-inset-x-1`로 넓힌다(4.85).
- **0건 카드(#4.85 `DetailHub`)** — 눌러도 반응 없는 카드 금지: 0건 보조 줄은 `추가하기`(`text-brand dark:text-indigo-300`)로, 누르면 `open-add-asset-sheet {category}`(실물은 0건 숨김 유지).
- **차트 위 문구는 칩(#4.85)** — 곡선·격자 위에 놓는 로딩 문구는 `LoadingNote chip`(배경 칩), 평단 칩은 가격 칸 라벨과 6px 이상·격자선 회피, 막대 값 라벨은 겹치면 생략·Y축은 둥근 눈금(`dividend-axis.ts`).
- **`새` 표시(#4.83 `NewChip`)** — 새 소식 시트 `whats-new-item-new`와 같은 모양(`rounded bg-orange-500/10 px-1.5 py-0.5 text-2xs font-bold text-orange-700 dark:text-orange-400`)을 이름 뒤 `ml-1.5`에. 점·숫자·펄스·모션·닫기 없음, 한 화면 1개, 게시일~30일·방문 시 꺼짐, 체험·캡처 0.
- **명세 행(SpecRow)** — 값 + 짧은 설명을 한 캡션에 욱여넣지 말고 라벨/값 분리: 라벨(좌, `text-sm text-muted-foreground text-pretty break-keep`, 선택 `· hint`는 `text-muted-foreground/70`) + 값(우, `text-sm text-foreground font-semibold tabular-nums shrink-0 ml-auto`). 컨테이너는 `flex flex-wrap`으로 두어, 한 줄에 안 들어가면 라벨을 부수는 대신 값을 다음 줄 우측으로 내린다. 위계·집중도 판단은 §11 참조.
- **공통 sticky 표시(#5.131 `TrialBanner`)** — 전 화면 위에 붙는 한 줄 표시는 가림 면(하단 탭과 같은 `bg-background/95 backdrop-blur-md`, 본문 여백까지 `-mx-3 px-3 md:-mx-12 md:px-12`) + 카드(`rounded-xl bg-card`)로, z는 `Z_LAYER.raised`. 설치 앱 top은 CSS 변수(`--trial-bar-top`: safe-area / PC 74px), 다른 sticky는 `--trial-bar-h` 만큼 내린다(표시가 없으면 0 — `html:has([data-trial-bar])`). 새 토큰 0.
- **한글 줄바꿈** — 한글은 기본 `word-break`에서 **음절 단위로 쪼개진다**. 좁은 컬럼·카드에 들어가는 한글 라벨·캡션은 `text-pretty`와 함께 **`break-keep`**(word-break: keep-all)을 붙인다. 전역 상수에는 넣지 말고 폭이 좁은 지점에만 적용(결산 `CAPTION`·change-hero 캡션은 5.151에서 예외로 적용).
- **연 Hero 자동 기록 캡션 대상(5.251 #547)** — 닫힌 결산(1/1~1/10)=끝값(그해 말), 열린 해=시작값(직전 해 말). Hero `note` 슬롯 1줄·캡션은 항상 1개(`yearly-auto-caption`, muted `text-xs leading-5 break-keep`, `· 고치기`는 `whitespace-nowrap` 묶음), 추가 강조(색·아이콘) 금지.
- **320 우측 열 규칙(#5.151)** — 금액+손익 우측 열은 `max-[360px]:max-w-[45%]` + 손익 행 `max-sm:flex-wrap max-sm:justify-end` + `<p>` `whitespace-nowrap`(주식·코인·실물 공용). 좌측 메타는 `max-[360px]:flex-wrap`.
- **상세 행 이름(#5.150)** — `ASSET_THEME.cardInfoName`이 `break-keep line-clamp-2 [overflow-wrap:anywhere]`를 갖는다(어절 단위·최대 2줄·긴 낱말 넘침 방지, 6탭 공용). 이름 `title`은 10자 초과일 때만. 한 줄 범례 칩(stock-tab 범례)은 `truncate !line-clamp-1`. **SHOT 토큰은 별 상수라 변경 0**(`theme-shot` 스냅숏). 금액은 숫자·`원` 분리 금지(`whitespace-nowrap`), 거래 행 날짜도 nowrap, 음수 부호는 U+2212. 순자산 증감률(%)은 `formatHeroPct`로만 표기하고 시작값 ≤ 0이면 숨긴다(5.234, `heroPct`).
  - **가운뎃점(`·`, U+00B7)은 keep-all에서도 줄바꿈 기회**다(#4.38). 문장 속 "저장·전송"처럼 묶여야 하는 어구는 상수 문자열에 `\u2060`(WORD JOINER)을 앞뒤로 넣고(`security-copy.ts`), JSX 제목의 "Chrome·Safari"처럼 짧은 묶음은 `whitespace-nowrap` span으로 감싼다. nowrap 묶음 여러 개를 나열한 줄(웰컴 신뢰 한 줄)에는 `text-balance`를 쓰지 않는다 — 묶음을 1/2로 나눠 첫 줄에 구분자만 남긴다.
  - 공용 컴포넌트 안 문구의 줄바꿈이 한 소비처에서만 문제면 공용을 고치지 말고 그 소비처 래퍼에 `break-keep`(상속)을 붙인다(#4.38 웰컴 인앱 가이드).
- **행 안의 부가 뱃지** — `truncate`는 잘려도 되는 텍스트(이름)에만 걸고, 뒤따르는 상태 뱃지·어포던스 라벨(`비교 제외`, `부동산 연결` 등)은 `shrink-0` + 컨테이너 `flex-wrap`으로 둘째 줄에 내려가게 한다. 래퍼 전체에 `truncate`를 걸면 뱃지가 말줄임에 먹혀 **기능 자체가 보이지 않는다**.

---

- **사용자가 정하는 목록(#5.125 이름표 블록)**: 앱이 고르지 않는 목록은 모든 행을 같은 뼈대·같은 색으로 그린다. 손익색·주황·경고색·배지로 특정 행을 튀게 하지 않고(`-18%`도 `text-foreground`), 선택 표시는 썸(면)과 굵기뿐이다. 줄 수는 값 길이가 아니라 폭으로 정한다(`@container` + `@min-[…]`, 묶음은 `whitespace-nowrap`) — `flex-wrap`에 맡기면 값이 긴 행만 2줄이 되어 그 행이 강조된다. 순서는 화면 진입과 기준 변경 때만 다시 정한다(누른 행이 손가락 아래에서 움직이지 않게). 목록 안 반복 버튼은 `secondary`.

- **세그먼트 아래 2차 보기 전환 = 트랙 없는 알약 줄(#5.127 `GrowKindTabs`)**: 세그먼트·기준 칸과 겹쳐 보이지 않게 트랙을 두지 않는다. 칸 `min-h-8 rounded-2xl px-2 sm:px-3` + 히트 `after:-inset-y-1`(40px), 선택 = `bg-muted` + `font-semibold`, 비선택 = `text-muted-foreground`. 알림은 색이 아니라 낱말 꼬리(`text-2xs` 의미색)로, 숫자는 넣지 않는다. 좁으면 꼬리가 이름 아래로 자연 줄바꿈(중단점 없음).
- **건수 비교는 칸 막대 먼저(#5.127 `PickPanel` Tally)**: 칸 1개 = 1건, 무채색 2단(빈 칸 `bg-foreground/14`, 채운 칸 `bg-foreground/60`), 높이 8·radius 2·간격 2, 눈금·숫자 없음. 왼쪽 수·오른쪽 낱말과 칸 수가 맞아 합이 눈으로 검산된다. 칸 폭이 4px 아래면 같은 자리에 이어진 막대(길이 = 건수 몫, 채움 = 채운 몫). 색 순환 세그먼트 바와 달리 색을 쓰지 않는다. 결과가 좋은 쪽만 굵게·색으로 강조하지 않는다(굵은 것은 숫자뿐).
- **버튼 안에 둘째 줄을 넣지 않는다(#5.127)**: 3칸 버튼(320 글자 영역 73px)에 날짜 같은 보조 값은 들어가지 않는다 — 버튼 줄 바로 아래 muted 1줄(`mt-1.5 text-2xs`, nowrap 조각 + `flex-wrap`)로 내리고 버튼에 `aria-describedby`.
- **좁은 이름 열에 참고값을 인라인으로 붙이지 않는다(#5.167 증권사별 `현금 N원`)**: 이름 열이 64~110px인 합계 행에 세 번째 메타 조각을 넣으면 열 밖으로 넘쳐 금액 열과 겹친다 — 참고값은 행 아래 독립 1줄(`col-span-full`, muted·`tabular-nums`·nowrap, 접두 `·` 없음)로 두고, 값이 있는 행만 grid로 그려 없는 행 마크업은 그대로 둔다. 높이 증가(+22px)는 의도된 증가로 기록(C160).
- **입력·가져오기 창 공용 셸(5.238, `ModalShell`)**: 머리(제목 + 닫기 X `size-10`) 고정 · 본문만 스크롤 · 푸터 sticky(`h-10` 버튼, 저장 `brand`·취소 `secondary`, 테두리 버튼 0) · 높이 `calc(100dvh-48px)` 이하 · 하단 인셋 `var(--sa-bottom, env(safe-area-inset-bottom))`(측정 훅). 작은 화면·키보드(375×377)에서도 스크롤 없이 저장 버튼이 보여야 한다. FAB 시트도 같은 규칙(머리 고정·본문 스크롤·모바일 X 40px). `dialog.tsx` 기본값은 건드리지 않는다
- **장식 강조 3색 단색(5.238 #512)**: `--accent-blue/sky/yellow/red` = `MAIN_PALETTE` [0][9][3][1] 동일 값(vitest 동기화). 다크 한정·단색 면만(그라데이션·blur 0): 순자산 Hero 상단 2px 막대, 잠금 링·PIN 점. 빨강은 잠금 화면 한정(금액 화면 0), 베이스·의미색·도넛 조각 diff 0

### 5.2 성적표 모션 패턴 (5.268 #595 v5 — 코드 `views/activity/performance-summary.tsx`·`trend-card.tsx`·`grade-bars.tsx`·`perf-motion-kit.ts`)

> 결과가 주인공인 카운트업 + 흐름 막대. Motion(`motion`)은 이 화면 한정·동적 import. 정보는 항상 텍스트·`role="img"` `aria-label`이 정본, 장식은 `aria-hidden`. 이익 `ASSET_THEME.profit`·손실 `ASSET_THEME.loss`, 주황 0, 5축 막대 채움 `MAIN_PALETTE[0]` 단색.

- **투입 대비 성과(`PerformanceSummary`)** — 모드 탭(모든 자산·주식, 주식 없음/주식만 보유는 탭 없음) → 영웅 숫자(카운트업 1.1s, tabular-nums, 자릿수 롤링 0) + 28px % 알약 → 사실 문장 → 흐름 막대(32px 트랙: 넣은 돈 → 평가손익 → 이자(빗금) → 남긴 돈, 두 기준 공용 눈금 S = 100 + max(8, 최대 이익률)) → 원장 행(탭하면 그 단계까지 재생) → `흐름 다시 보기`. 손실은 넣은 돈 막대의 오른쪽 끝이 줄어든다.
- **B′ 원장(5.269, 대표 수정 2차)** — `넣은 돈` → `+ 평가손익`(손실이면 `− 평가손익`) → `= 지금 자산`(소계, 빚 0이면 행 없음) → `− 대출` → `− 받은 보증금`(0원 행 숨김) → `= 순자산`. 소계·순자산 행 위 구분선은 `border-foreground/20`(나머지 `border-border/40`). 막대는 넣은 돈 → 평가손익 2단계만 움직이고 이후 행은 행만 순차 등장(스태거 120/260ms, 순자산 행 값 0.9s 카운트업). `넣은 돈` 눈금(.55)·라벨은 항상 보임(재생에서 opacity 0 금지). **주황(`importantText`)은 `= 순자산` 숫자 글자뿐**(원장·접힘 같은 값 2곳, 막대·배지·큰 금액·점 0). % 배지 옆 낱말 `넣은 돈 대비`(접힘 안은 `내 돈 대비`, 분모 없는 % 0). 모든 자산 탭 히어로 아래 문장 0줄(안내는 ⓘ), 주식·병합만 `판 종목·배당 제외 · 해외는 환율 포함` 1줄. 접힘 `내 돈 기준으로 보기`·5축 투자 대출 4행은 같은 행 모양의 정적 행(설명 문장 0). 5축 펼침 숫자+조사는 줄바꿈 불가(`splitNoBreak` → `whitespace-nowrap` span).
- **월 결산 추이(`TrendCard`)** — 큰 금액 + % 알약 + 월, SVG 선(단조 곡선, `pathLength=1` 그려지기)·y축 % 눈금(범위/5 → 1-2-2.5-5 올림)·0% 점선·위 빨강/아래 파랑 영역. 달을 누르면 그 달이 **고정**(끌면 따라가고 떼도 유지, 마우스는 올리면 미리 보기). 월 금액 = breakdown 합 − cost.total.
- **5축(`AxisBar`·`AxisScore`·`TierEntrance`)** — 10px 트랙 + 20·40·60·80% 눈금, 막대 `scaleX(점수/5)`, 줄마다 0.09s 지연, 점수 카운트업, 등급 scale .92→1. 측정불가 = 점선 트랙 + 글자.
- **스프링** — 등장 `visualDuration .45 / bounce .1`, 막대 조각 `.65/.12`, 변환 `.6/.14`, 5축 `.8/.15`, 등급 `.45/.3`. 값 카운트업 ease `[.16,1,.3,1]`.
- **재생 규칙** — 화면에 들어올 때(`inView`) 1회. 같은 값 재마운트·탭 복귀·접힘 토글에서 다시 재생하지 않는다(모듈 메모리 `playedRegistry`, 저장 키 0, qa D1). 막대·알약·원장 등 명령형 값은 React가 다시 쓰지 않는다. reduced-motion = duration 0·카운트업 없음. 연타는 세대 카운터로 이전 재생을 취소.

## 6. 모션 · 인터랙션 폴리시 (UI 디테일 폴리시 체크리스트)

> **Motion(`motion` 패키지)은 자산 성적표 화면에 한해 허용(대표 승인 2026-12-19)** — 동적 import(성적표가 그려질 때만 번들 로드)·reduced-motion이면 duration 0·카운트업 없이 최종값. 그 외 화면은 **CSS 전환 + `tw-animate-css`**, **`motion-safe`로 reduced-motion 대응**.
> **핵심 금액 카운트업·펼침 길이(5.271 #603, CEO 확정)** — 카운트업은 홈 순자산 + 상세 6화면 Hero(`DetailSummaryHeader countUp`) + 종목 평가금액 8곳만, 화면당 1개·`cubic-bezier(.16,1,.3,1)`(성적표와 같은 곡선). 5.272 #607: 값이 바뀔 때마다 대기→flush(시세 사슬 완료 | 2.5s 무변화 | 4s)로 현재 표시값→최신값 굴림(세션 첫 0.8s·이후 0.6s·굴림 중엔 이어서), Hero 숫자 opacity 갱신 폐지(번쩍임 0), 폭은 구간 최장 문자열로 고정, 정의 전환·캡처·reduced-motion·화면 밖은 즉시 교체, 숨김 소진 없음(복귀 시 굴림). 시작값은 실제 기준값만(홈 = `netAsset − deltaNet`, 상세 = 오늘 이전 마지막 일별 스냅샷 같은 항목, 필터 중·실물·종목 = 세션 직전 값), 없으면 모션 0. 캡처·공유·금액 숨김·reduced-motion은 첫 렌더가 최종값(래퍼 0). 단일 패널 펼침(홈 원인 패널·내 종목 슬롯·증권사/거래소 합계·체험 배너·성적표 접힘)은 `foldMotion(open)` = 열림 240ms `(.2,.8,.2,1)` / 닫힘 180ms `(.4,0,.6,1)` + opacity, 목록 카드(Radix)는 즉시·쉐브론 `tap-chev`. 비중 막대 `transition-[width]`·첫 방문 막대 `animate-pulse`는 제거.
> 정적 사전 페인트 조각은 서버/클라 공용 조각을 재사용하고 ENTER는 생략한다(`welcome-intro.tsx`, #4.61) — 조각→본 화면 교체 시 같은 위치·불투명 1.0, 아래 새로 붙는 요소만 ENTER.

- **`transition: all` 금지** → `transition-[color,box-shadow,transform]` 등 **변하는 속성만 명시**(레이아웃 thrash 방지).
- **누름 피드백**: 등급(G1 .88~.90 · G2 .92 · G3 .975 · G4 scale 없음)은 `interaction.md` 단일 출처(`.tap`, 복귀 300ms 스프링).
- **Tailwind 4.1 `scale-*`·`active:scale-*`는 CSS `scale` 속성**이다 — 전환 목록에 `transform`이 아니라 `scale`을 넣는다(`transition-[background-color,scale]`, 또는 v4 `transition-transform`은 scale 포함). `transform`만 적으면 보간 없이 즉시 바뀐다(#4.37 조사: 공용 `Button` 포함 9곳 해당, 수정은 별도 과제).
- **진입(enter)**: 뷰 컨테이너 `motion-safe:animate-in fade-in slide-in-from-bottom-*`, 리스트는 `animationDelay`로 **stagger** 분산(예: 40ms 간격). **인터럽터블**(중간 조작 시 부드럽게 가로채기).
- **퇴장(exit)은 절제** — subtle하게.
- **순환 단계 애니메이션**: 공용 `StepAnimationPlayer`(설치/동기화 가이드). 활성 컷 1개만 `key={active}` remount 렌더(구형 Safari opacity repaint 회피), 진입 페이드 `motion-safe`, 멈춤/시작·단계 점 컨트롤은 `pointer-events-auto`.
- **높이 펼침(재마운트 없음, #4.35)**: 조건부 렌더(`{open && …}`) 대신 **항상 마운트**하고 바깥 `grid motion-safe:transition-[grid-template-rows,opacity,visibility] motion-safe:duration-300 ease-out` + 닫힘 `grid-rows-[0fr] opacity-0 invisible` + `inert` / 열림 `grid-rows-[1fr] opacity-100 visible`, 안쪽 `min-h-0 overflow-hidden`. 전환 중 재탭은 CSS가 현재 값에서 역전(인터럽터블), reduced-motion은 즉시. 토글은 `aria-expanded`·`aria-controls`. 접힌 상세가 부모 `space-y-*` 여백을 남기지 않게 토글과 같은 블록 안에 둔다. 예: `welcome-guide.tsx` 보안 상세
  - **변형(#4.90 홈 B 줄·패널)**: 포커스를 옮겨야 하는 펼침은 `visibility` 전환을 빼고 `inert`+`opacity`+`grid-rows`만 쓴다(열린 직후 프레임에 `visibility:hidden`이 남아 `focus()`가 안 들어감). 줄 쪽 히트 40px는 `py-2.5`+음수 마진(`-mt-1.5 -mb-2.5`)으로 레이아웃 높이 20px 유지, 접힘 시 마진도 같이 전환.
- **폭 부족 시 항목 숨김은 컨테이너 쿼리(#4.90 `MarketLine`)**: 버튼에 `@container`, 둘째 항목에 `@max-[Npx]:hidden`(임계값 = 전체 문구+쉐브론 실측 폭 + 여유, 줄 `whitespace-nowrap overflow-hidden`, 2줄·JS 측정 금지). 컨테이너 폭 = 버튼 content box(패딩 제외).
- **`will-change` 절제**, 불필요한 합성 레이어 금지.
- 세그먼트 선택: 면(다크 foreground 10%)과 글자 굵기로만 표시. 파란 언더라인 없음(#518).
- **인터랙션 모션(누름 등급 G1~G4·세그먼트·하단 알약·상단 아이콘·화면 전환·시트·대화상자)은 [`interaction.md`](interaction.md)가 단일 출처** — 값·클래스·체크리스트는 그 문서를 따른다(5.238 #516·#517).
- **광학 정렬**: 아이콘·텍스트는 수치가 아니라 눈으로 맞춘다(시각 중심).
- **이미지 outline**: 이미지에 `outline`(1px, 토큰색)으로 경계 또렷하게.

---

> 5.215: 카드 아이콘 버튼 히트 40px는 인접 버튼과 겹치지 않게 비대칭 `after:-inset-*`(components.md 접근성 항목). 이름 포함 aria-label 필수.
> 5.231: 보이는 크기를 유지한 채 히트 40x40 확장 = 버튼 `relative` + `after:absolute after:-inset-N after:content-['']`(N = (40-보이는 크기)/2, 24→`-inset-2`, 28→`-inset-1.5`, 30→`-inset-[5px]`, 32→`-inset-1`). 이웃 버튼·입력과 겹치지 않는지 간격을 확인하고, 아이콘 전용 버튼은 대상 포함 aria-label 필수. 적용: 거래 삭제 3종·주식 항목 삭제·주소검색 닫기·동기화 코드 복사.

- **이야기 화면 전용(5.280 #616, `views/detail/story/`)**: ① 글 카드 = 소프트 카드(테두리 0·radius 20·소프트 그림자, 다크 7% 링), AI 글은 `AI 투자자` 반전 알약(이니셜 원 0) + 주제색 틴트·글로우, AI 종합은 gold 글로우 ② 스크롤 연동(>64px 헤더 `글 쓰기` 숨김·떠 있는 `글 쓰기`·sticky 날짜 헤더 `top-14`·카드 stagger 40ms, 전부 `motion-safe`) ③ 블록 선택(주제 8·구성 3, `aria-pressed`/`radiogroup`, 선택 = brand 면). 색은 `MAIN_PALETTE`·`SHARE_ETC_COLOR`·성적표 amber(gold `#f59e0b`, 글자 amber-700/400)만, 신규 hex 0, 확인·제출 버튼은 brand 유지.

## 7. 접근성 · 터치

- 클릭 가능 요소는 `<button>`/`<a>` (onClick만 단 `<div>/<span>` 금지 — 키보드·스크린리더 불가).
- 아이콘 전용 버튼에 `aria-label`/`title`. `<img>`에 `alt`(의미 없으면 `alt=""`). 폼 입력에 `<Label>`.
- **최소 히트영역 40×40px**: 작은 닫기/dismiss·단계 점은 `after:absolute after:-inset-*`로 터치영역 확장(또는 측정 박스 자체를 40으로 — 홈 팁 X `-m-3 p-3`, 공용 `Sheet` X `after:-inset-2.5 sm:after:-inset-2`, 4.84. 검수 측정은 `elementFromPoint` 기준). 아이콘 버튼 `size-7.5`(≈30px) 이상, 헤더 아이콘 `h-10 sm:h-11`.
  - **카드 맨 끝 누름 줄(#5.134 홈 내 종목 줄)**: 히트 40px를 `after:` 확장 대신 **버튼 상자 자체**로 잡고 카드 아래·좌우 끝에 붙인다 — 래퍼 `-mx-4 -mb-4`(카드 `px-4 py-4` 상쇄) + 버튼 `h-10 pt-1 pb-4 px-4 rounded-b-lg`(글줄 20px 고정, 글자 아래 ~ 카드 끝 16px 유지). 앞 줄 히트가 아래로 10px 확장돼 있으면 래퍼 `mt-2.5`로 그 끝에서 시작(겹침 0). qa는 버튼 rect로 바로 잰다.
  - **`pointer-coarse:` 변형(#4.49)**: 시각 크기를 바꾸지 않는 작은 인라인 버튼(InfoHint 14~16px)은 래퍼 없이 버튼에 `relative pointer-coarse:after:absolute pointer-coarse:after:content-[''] pointer-coarse:after:-inset-[13px] sm:pointer-coarse:after:-inset-3`로 터치 기기에서만 40×40 확장(마우스 hover 영역 불변). 확장 영역이 이웃 인터랙티브 요소를 덮으면 그 이웃에 `relative z-10`(예: 설정 InlineSelector, 배당 월 배지). 월 배지처럼 상시 노출 버튼은 `h-6 after:-inset-y-2`(=40px).
- hover 전용 노출 금지(터치 도달 불가). 전역 `cursor: pointer`(인터랙티브)·`not-allowed`(disabled)는 globals.css base에서 처리.
- 환경 감지는 `detectBrowserEnv()` 단일 소스(iPad 데스크톱 위장 UA는 `maxTouchPoints>1` 보정).

---

## 8. 다크모드 · 토큰 사용 규칙

- 모든 색은 시맨틱 토큰. 부득이한 의미색도 `text-orange-600 dark:text-orange-400`처럼 **라이트/다크 쌍**으로.
- `--brand`(globals.css)와 `MAIN_PALETTE[0]`(theme.ts)는 **동일 hex(#5b6fbf) 동기화 유지** — 한쪽만 바꾸지 말 것. 하드코딩된 사본(`pwa-guide-illustrations.tsx`의 `BRAND` 상수 등; FAB은 #4.42에 `bg-brand/10`으로 토큰화)도 함께 바꿔야 한다.
- 공유/동기화 링크 진입 시 송신 테마(`&theme=`)를 hydration 이전 단계부터 적용해 깜빡임(FOUC) 방지.
- **라이트/다크 비대칭 pin**: 라이트에서만 인지성이 부족한 조합(예: `text-muted-foreground/NN`)은 라이트 값을 교정하고 다크는 `dark:text-muted-foreground/NN`로 기존 모습 그대로 고정한다(§11 참고).
- **가로 스크롤바 전역 금지**(R33): `globals.css`의 `body { overflow-x: hidden }` + `html { touch-action: pan-y }`로 페이지 레벨 가로 스크롤을 원천 차단한다. 어떤 컴포넌트도 뷰포트를 가로로 넘겨선 안 되며, 넘칠 위험이 있으면 스크롤바로 해결하지 말고 그 컴포넌트를 `min-w-0`/`max-w-full`/`truncate`로 수렴시킨다(날짜 input R10, 인증카드 미리보기 fit-to-width와 동일 원칙). 의도적 가로 스크롤(넓은 표·코드블록·X-Ray)은 **내부 `overflow-x-auto` 컨테이너**로만 — `body` 규칙은 이걸 막지 않는다.

---

## 9. 작업 전 체크리스트

- [ ] 색을 시맨틱 토큰으로 썼는가? 하드코딩 색·원시 hex className 없는가?
- [ ] 손익=빨강/파랑(`getProfitLossColor`)·순자산=주황(`important`)·액션=brand 규칙을 지켰는가? 파랑을 정보성 텍스트에 안 썼는가?
- [ ] 텍스트가 4단계 위계 안에 있는가? 숫자에 `tabular-nums`, 제목 `text-balance`/본문 `text-pretty`?
- [ ] 간격(섹션 gap-5·카드 gap-3)·동심 radius·테두리보다 그림자 우선을 따랐는가?
- [ ] 확인·제출=`variant="brand"`, 보조=`secondary`(보더리스), 체크박스 기본?
- [ ] 설명형 다이얼로그 `DialogHeader className="text-left"`?
- [ ] 부수 설명은 아이콘+Popover(hover+터치)로 접었는가?
- [ ] `transition-all` 없이 변하는 속성만 명시? 누름 `scale-[0.96]`·진입 stagger·`motion-safe`?
- [ ] 클릭요소 `<button>/<a>`·`aria-label`·최소 히트영역 40×40?
- [ ] 모바일 가로 넘침(`overflow-x-auto`+`min-w-0`)·날짜 input 전역 리셋 의존?

---

## 10. 부족분 보완 가이드(점진 적용)

현 UI에서 아직 일관되지 않은 부분은 작업하며 이 기준으로 수렴한다.
- **고도 일관화**: 면 분리에 테두리가 남아 있으면 `bg-muted/40`+`shadow`로 교체(보더리스 플랫 강화). **팝업(다이얼로그·시트·배너) 내부 정보/콜아웃 박스는 §3.3 [필수] 규약으로 즉시 적용**(점진 아님).
- **간격 스케일 수렴**: 비표준 px/gap은 §3.1 4px 그리드 값으로 흡수.
- **의미색 오용 점검**: 정보성 텍스트의 파랑/sky 잔존을 `text-muted-foreground`로 교정(§1.2·§11).
- **모션 누락 보완**: 신규/수정 인터랙션에 누름 scale·진입 stagger·`transition` 속성 명시를 기본 포함.

---

## 11. 정보 설계 휴리스틱 (위계·정보 처리·집중도)

> §1~§7이 "무엇을 쓸지(토큰·규약)"라면, 여기는 "어떻게 판단할지(디자인 사고)". 토스/애플 시니어 디자이너 관점.

**위계**
- 단계가 촘촘하면(9·10·11·13·14 혼재) 위계가 무너진다 — §2의 4단계로 흡수, 새 px는 추가 전 검토.
- Hero 내부도 1순위(금액) > 2순위(수익률) **반 단계** 차등. 보조(티커 11) < 주(종목명 14).

**색 — 상태·정보**
- 활성/선택은 **배경+굵기**로 강조(`bg-muted … font-semibold`), 비활성은 `text-muted-foreground`.
- **선택 카드(목록 중 1개 고르기)** — 선택 = `bg-card shadow-sm ring-2 ring-brand` + 우측 `Check`(`text-brand`), 비선택 = `bg-muted/40 hover:bg-muted/70`(다크 `/25`·`/40`), 최소 높이 `min-h-10`, `aria-pressed`, press `scale-[0.96]`. 체크박스 대신 카드 전체가 히트영역(예: `StockTargetPicker`, #4.29).
- 정보성 텍스트는 파랑 금지(손익 전용) → 중립 회색. **info 아이콘만 sky** 허용(`text-sky-600 dark:text-sky-400/70`, 라이트 불투명 — 5.192, hover sky-700/300) — 형태로 손익 숫자와 구분.

**정보 처리**
- 캡션이 muted면 굵기를 과하게 주지 않는다(muted+semibold는 모순) → `text-2xs text-muted-foreground` 수준.
- **`text-muted-foreground` 위 추가 투명도(`/NN`) 사용 제한**: 라이트는 배경이 밝아 대비 헤드룸이 적어 투명도 중첩 시 AA 미만으로 쉽게 떨어진다(다크는 배경이 어두워 헤드룸이 넉넉해 문제없음). 캡션 장식·placeholder·empty-state·구분자에만 허용하고, 실제 안내 문장(고지·프라이버시 설명 등 사용자가 읽어야 하는 문장)에는 라이트에서 투명도 금지 — `text-muted-foreground dark:text-muted-foreground/NN`로 다크만 pin(예: `copyright-footer.tsx`, `tool-menu.tsx` 공유 다이얼로그 안내문).
- **중복 정보 금지**: 같은 값이 두 셀에 반복되면(예: 비교표 시작=종료 환율 동일) 1회만.
- 시점·시장별 **고정 메타(마감 시각 등)는 행마다 반복하지 말고 표 하단 공통 1줄**로 일원화.

**집중도**
- Hero(핵심 지표) 최상단·최대 → **핵심 액션 리스트(종목별 손익 등)로 시선이 빨리 닿게**. 사이를 막는 부차 정보(비교표 등)는 **접이식(기본 접힘)** 또는 압축.
- **단, 사용자 컨트롤(토글·필터)은 접힘 밖 항상 노출** — 조작 요소를 숨기지 않는다.
- 반올림으로 변화가 안 보이는 부가 줄 등 **저가치 정보는 덜어낸다.**
- **한 줄 문장이 폭이 모자랄 때(#5.134)**: 꼬리(개수 `외 N종목`) → 이름 말줄임 순서로 줄이고 **값·기준(라벨·%)은 줄이지 않는다**. 구현은 JS 측정·컨테이너 쿼리 고정값 대신 꼬리 칸 `flex h-5 min-w-4 flex-1 flex-row-reverse flex-wrap content-start justify-end overflow-hidden`(DOM 순서 쉐브론 → 꼬리) — 남은 폭에 꼬리가 안 들어가면 둘째 줄로 넘어가 잘리고 쉐브론만 남는다. 이름은 `min-w-0 truncate`, 라벨·값은 `shrink-0`. (이름 길이가 고정인 원인 줄 `@max-[260px]:hidden`은 그대로)
- **보조 설명은 짧은 명사구 한 줄로 [필수]**: 카드·허브·섹션의 부가 설명(KpiCard `description`·섹션 부제 등)은 짧은 명사구로 간결하게 둔다(예: "기간별 수익", "이자 뺀 실수익 · AI 진단"). **문장형 장문 설명이 필요하면 반드시 `InfoHint`(아이콘+Popover, §5.5)로 내리고** 보조 설명 줄에 긴 문장을 늘어놓지 않는다. **hub·신규 페이지 제작에도 공통 적용.**

**지표·성적표 화면 — UI 방향 기준** (4.18 자산 성적표에서 확립, 이후 동일 방향 유지)
- **등급·티어 시각화는 그림자로**: 테두리 대신 드롭섀도로 등급을 표현하고, **레벨이 높을수록 채도·글로우를 강화**(bronze 은은 → platinum 강한 블룸). **`TIER_STYLE.color`는 트로피·별 아이콘과 그림자 전용 — 등급 이름·점수 글자는 `text-foreground`**(#5.192 E6: gold 흰 위 2.13·silver 미달). §3 "테두리보다 그림자 우선"의 지표 적용. (참고: `asset-report-view.tsx` `TIER_STYLE`)
- **참고 지표는 결론(Hero) 먼저**: 종합 등급·핵심 결론을 최상단 최대로, 근거·상세는 **접이식 기본 접힘**(위 집중도 원칙의 지표판). 단 사용자 컨트롤(기간 선택 등)은 접힘 밖 노출.
- **분모/기준이 다른 두 값이 한 화면에 있으면 각 블록에 기준 뱃지**: `모든 자산` vs `금융자산만`, `1년 기준` 등으로 분모를 못박고 검산용 캡션(예: `금융 투자 원가 N원 대비 42%`)을 붙인다. 같은 화면의 두 수치가 다른 분모를 쓰면 사용자는 불일치로 오인한다.
- **측정 불가·비동기 대기 값은 숨기지 말고 명시**: 빈칸 대신 회색 별("측정불가")·잠정("pending") 표기 + "기록이 쌓이면 자동 정밀화" 안내. 데이터 부족을 침묵으로 처리하지 않는다.
- **장문 InfoHint 금지**: 힌트는 3문단 상한, 초과 설명은 접기 본문으로 내린다.

**참고 지표·채점 기능 설계 원칙** (§11의 "무엇을 쓸지"가 아닌 "어떻게 채점을 설계할지". 4.18에서 확립, 신규 지표·채점 기능은 이 방향을 따른다)
- **측정 가능한 것만으로 산출**: 데이터 부족 항목은 `null`(측정불가)로 두고, 종합은 **측정 가능한 축만 가중 재정규화**한다. 데이터가 없다고 신규 사용자를 배제하지 않는다. (참고: `asset-grade.ts` `computeAssetGrade`)
- **임계값(컷)은 단일 상수에 모으고 근거를 주석으로**: `GRADE_THRESHOLDS`처럼 컷을 한곳에 집약하고 각 컷의 근거(통념·시장 기준)를 코드 주석에 남긴다. 매직넘버를 로직 곳곳에 흩지 않는다.
- **같은 개념 값은 단일 소스에서 1회 계산 후 공유**: 화면 표시값과 지표 입력이 같은 값을 쓰게 해 **화면-등급 불일치를 구조적으로 차단**(예: `netLeverage`를 Hero와 등급 `coverage`가 공유). 조회는 기존 쿼리 키를 재사용해 캐시를 공유한다(성과 허브·배당 차트와 동일 키, tickerList는 R1대로 `.sort()`).
- **파생·비동기 값은 pending, 확정 후에만 이력화**: 비동기 대기 축은 잠정 표기하고, 전 축 확정 시에만 스냅샷에 기록하되 **동일 값 재기록은 스킵(멱등)**·과거 스냅샷은 소급 변경하지 않는다.
- **지표는 참고용임을 고지하고 관점을 분명히**: "투자 조언이 아닌 참고 지표"임을 명시한다. 축의 관점을 명확히 정의한다(예: 레버리지 축은 활용도가 아니라 **건전성/리스크** → 무부채 = 리스크 0 = 만점).

**공용 패턴 — hover + 터치 Popover 힌트** (radix Tooltip은 hover 전용 → Popover + `pointerType` 필터로 데스크톱 hover·모바일 탭 동시지원)
```tsx
function Hint({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="설명 보기"
          onPointerEnter={(e) => { if (e.pointerType === "mouse") setOpen(true); }}
          onPointerLeave={(e) => { if (e.pointerType === "mouse") setOpen(false); }}
          className="text-sky-600 hover:text-sky-700 dark:text-sky-400/70 dark:hover:text-sky-300"
        >
          <Info className="size-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent side="bottom" sideOffset={4} className="w-72 p-2.5 text-left text-[11px] leading-relaxed">
        {children}
      </PopoverContent>
    </Popover>
  );
}
```
- `pointerType === "mouse"` 필터로 터치의 mouseenter 오작동(즉시 열렸다 닫힘) 방지. 터치는 PopoverTrigger 기본 탭 토글 + 바깥 탭 닫힘.
- 참고 구현: `profit-chart.tsx`의 `InfoHint`·`FxBreakdown`.

- **줄바꿈되는 메타 줄의 가운뎃점(#5.130)**: `flex-wrap` 메타 줄에 조각을 덧붙일 때 가운뎃점은 앞 조각 뒤가 아니라 **뒤 조각의 머리**(왼쪽 여백 자리)에 두고 줄 왼쪽을 잘라, 조각이 다음 줄로 내려가도 줄 머리·줄 끝에 `·`가 남지 않게 한다(`layout/ui/dot-wrap.tsx` — 상세·주식 행 메타 줄 `수량 · 비중(stock-row-share, 5.171) · stock-row-decision`, 종목 한 장 머리 문장, 증권사별 행 `N종목 · M/D 맞춤`(5.179 — 날짜는 강조·색 없이 메타 줄과 같은 muted, 조건이 안 맞으면 조각·점 DOM 0)). 조건·범위처럼 한 조각 안에서 값을 나열할 때는 가운뎃점 대신 낱말(`또는`)을 쓴다 — 가운뎃점은 조각 구분에만.

### 금리 국면 표기(투자 탭, #5.137 #263)
- 금리 방향은 색이 아니라 **모양**으로 구분한다: 올라감 = 면, 내려감 = 빗금, 거의 그대로 = 짧은 선. 침체 띠 = 중립 면 + 위 2px 막대, 하락 구간 면(C2) = brand 옅은 면(위 막대 없음, 행 펼침·해 선택 때만). 선택선은 글자 구간에서 끊고 글자에 카드색 후광(C3). 금리차 음수는 부호(−)만(강조 0)
- 차트 캡션 줄 오른쪽 알약+목록(listbox) 컨트롤, 접힘 표(`grid-rows` 0fr→1fr + `inert`)를 규약으로 등록


### 좁은 폭 라벨·구분점 규약(투자 탭 R3-1, #5.141)
- 4칸 선택기(`InlineSelector fullWidth tight`)는 라벨이 잘리면 <360px에서만 약칭(`ShortLabel` = `max-[360px]:sr-only` 정식 + `min-[360px]:hidden aria-hidden` 약칭, 접근 이름은 항상 정식). JS 측정 0
- 줄바꿈에서 `·`이 줄 끝에 매달리지 않게: 구분점을 뒤 어구에 붙여 한 덩어리(`whitespace-nowrap`)로 묶는다(읽기 줄·A4). 링크 줄(`관련 글`)은 점을 항목 앞 여백에 두고 바깥 `overflow-hidden`이 줄 머리의 점을 잘라 낸다

## 12. 공개 문서 페이지 규약 (가이드, #4.45)
- `(main)` 밖 정적 글 페이지는 `/ratio` 껍데기(480px 컬럼·헤더 복사·홈 링크 없음)를 따른다. 단계 번호는 단색 `tabular-nums` 숫자(`aria-hidden`, 칩·아이콘 배경 금지), 단계 구분은 헤어라인(`border-border dark:border-border/40`), 카드는 "시크릿에셋으로 하면" 면 1장만. 행동 블록은 brand 주 버튼 + secondary 보조 버튼 `h-11`, 본문 링크는 `text-primary` + 밑줄 + `min-h-10`. 슬래시 어구(국내/해외)는 nowrap, 모든 한글 블록 `break-keep`.
- 상단바 1회 안내 카드: 헤더 `overflow-x-clip`(세로 허용) 안 `absolute right-3 top-full`, `bg-card rounded-xl shadow-lg`, 확인=brand·취소=ghost. 한 줄 안내 스트립(세금 시즌)은 X-Ray 스트립과 같은 클래스 복제.

## 13. 메뉴 행 화면 · 차트 라벨 규약 (#4.46)

- **긴 체크 목록 Dialog 소형 높이 규칙(#4.93)**: `DialogContent max-h-[calc(100dvh-2rem)] overflow-y-auto`, 높이 ≥700이면 목록만 내부 스크롤, 미만(`[@media(max-height:700px)]`)이면 목록 `max-h-none`(중첩 스크롤 금지)+푸터 sticky. 예: 설정 알림 대상 Dialog.

- **복원 미리보기 화면(5.249 #538)**: 비교 표시는 화면 전체에서 `지금 → 그 상태` 순서(순자산 두 칸·합계 표 열·항목 행). 순자산 두 숫자 = `ASSET_THEME.importantText` text-base(375 반폭에서 text-xl은 줄바꿈), 아래 기준 표기 text-2xs. 차 숫자·화살표 색 없음. 사라져요/생겨요/값이 달라요 상태 라벨·요약 칩은 **중립색**(손익 빨강·파랑·경고색 금지, `warningText`는 읽지 못함·밀림 문장에만). 접힘은 `FoldPanel` 재사용. 하단 고정 바(`sticky bottom-0`, `zClass("hint")`)에 [이 내용으로 바꾸기] `Button brand lg h-11` + 보관본이면 secondary. 확인창 [바꾸기]도 brand(파괴 아님 — 보관으로 되돌릴 수 있음)
- **최소 노출 비중(#148, 4.77)**: 도넛·비중 바는 항목(양수) 5개 이하일 때 `displayShareWidths`로 표시 폭(각도)만 최소 보장하고 %·금액·라벨은 실제 값을 쓴다. 6개 이상·0% 항목은 현행(0%는 그리지 않음). 라벨 표시 기준은 실제 % 기준.
- 더보기·설정 메뉴: 섹션 제목 `text-muted-foreground`(라이트·다크 같은 위계, 인디고 금지), 행 아이콘 단색 muted(삭제 행만 rose), 최대 폭 `max-w-2xl` 좌정렬, 상태는 ON/OFF 배지(`menuBadge`) — 다크 ON 배지 전용 `dark:bg-brand/15 dark:text-indigo-300`(대비 8.44:1(실측), 팔레트 직접 사용이라 다른 곳에 재사용하려면 토큰화). 한 줄 안내가 길면 단위 구간을 `whitespace-nowrap`으로 묶는다.
- 차트 조각 라벨 글자색은 조각색 대비 4.5:1 이상인 흰/검정(`pickDonutLabelColor`), 투명 카드 위 조각 경계는 `--card`가 아니라 `--background`. 조각 안에 들어가지 않는 라벨은 숨기고 범례로 대체한다(`DONUT_LABEL_MIN_PCT`).
- **잘린 축 막대(#5.191)**: 막대 축을 0이 아닌 값에서 시작하면 범례에 시작값(`N억부터`)을 굵게 적고 모든 막대 아래 물결 틈(≈)을 그린다. 증감처럼 0 기준 값은 막대 높이로 그리지 않는다(숫자 라벨로). 홈 7일 막대(`WeekTrendCard`, 5.273)도 같은 규칙 — 범례는 `높이 = 순자산(N억부터)`만(`숫자 = 앞 기록 대비` 제외), 최솟값 막대 14px.
- 구성 비교 막대(#4.51): 자산군 고정 색(부동산 `MAIN_PALETTE[0]`·주식 `[4]`·암호화폐 `[3]`·현금성 `[5]`, 실물 `[8]`은 4.49), 선형 폭·막대 안 11%↑만 %, 구분선은 `shadow-[-2px_0_0_0_var(--card)]`로 폭 소비 없음. 증감은 손익색 대신 전경색+부호(+, U+2212). 신규 토큰 0.
- **차트 가격 눈금(#4.84, 행 밴드·종목 한 장 공통)**: 라벨은 플롯 안이 아니라 오른쪽 **가격 칸(gutter 46~76px)** 에 모은다 — 눈금 라벨 `text-[10px] tabular-nums fill-muted-foreground`, 현재가 태그 2줄(위 가격 `11px semibold foreground` + 아래 `현재가` 10px muted, 점 r3.5 선 색+`--card` 2px 외곽). 눈금 2~3줄 = 간격 {1,2,5}×10^k(`niceTicks`), 눈금선 `foreground` 12% 실선 1px(평단 점선과 구별, 라이트·다크 같은 값), 평단선·태그와 겹치는 눈금 제거. 표기 `formatAxisPrice`(KRW 만·억, 원 생략 / USD `$`), 정밀값(태그·칩·호버)은 축약 안 함. 라벨은 **`오늘`이 아니라 `현재가`**(해외는 전일 종가일 수 있음). 차트 SVG는 `preserveAspectRatio="none"` 금지 — `useBoxSize` 실측 픽셀 좌표(글자 찌그러짐 방지). 도메인은 원본 데이터 + 현재가 기준.
- **매수·매도 점·범례(#4.84)**: 매수 = 빨강 원 r5(`fill-rose-500`), 매도 = 파랑 마름모(`fill-blue-500`, 반대각 반경 6.5) — 색+모양 이중 구분, `--card` 외곽 2.5px. 범례 `● 매수 ◆ 매도`(12px muted)는 한 차트에 둘 다 있을 때만. 평단 칩은 겹침 0인 곳만(`placeAvgChip` 폴백 3단).
- **로딩 패턴(#4.84)**: 막대 `SKELETON_FILL`(`bg-foreground/[0.13] motion-safe:animate-pulse`) + 영역 맨 위 `LoadingNote`(0.5초 뒤·5초 뒤 지연 문구, 자리 예약, 값 자리에 큰 문구 금지) + 완료 시 높이 점프 0. 로딩 중 문구는 `시세를 불러오는 중…`·`가격 흐름을 불러오는 중…`·`배당 정보를 불러오는 중…`. 신규 keyframe(shimmer)은 만들지 않는다.
- **차트 기준선 라벨 칩 · 차트 매수 점(#4.81 종목 한 장)**: 평단 같은 '내 기준값' 선은 중립 점선(`text-foreground/70`, `4 3`, 1.25px — 범위 밖 고정이면 `/40`)에 card 면 칩(`fill var(--card)` 85%·rx 6·높이 20·11px `tabular-nums`)로 `내 평단 {가격}`(`↑`/`↓`)을 적는다. 주황(순자산 전용)·brand(액션)·손익색 금지. 매수 점 = 빨강(`fill-rose-500`) r4 + card 고리 2px, 선택 = brand 고리(r9)·점 r6, 히트 반경 10~20(이웃 거리 반분). 진입 텍스트 링크 색 = 흰 카드 위 라이트 `text-brand`·다크 `dark:text-indigo-300`(링크 한정). **톤차 회색 펼침 면(#e6e7e8) 위 라이트는 `text-indigo-600`**(brand는 3.79:1로 4.5 미달, 실측). 차트 평단 칩은 면 없이 글자 외곽선(`paint-order: stroke`, card색 3px)만 쓰고 가격선과 덜 겹치는 4후보 위치를 고른다. 선 색 = 구간 등락 부호(`getProfitLossColor`), '내 수익'(매입 대비)과 독립이라 라벨은 `N년 주가 등락`.

## 14. 브랜드 로고 (#4.66 logo-spec·대표 R6·R8)
- **구성**: 심볼 `BrandSymbol`(Leckerli One "S" 글리프 아웃라인 — 파비콘·앱 아이콘과 같은 서체, R8) + 워드마크 `BrandWordmark`(Pretendard Variable wght 750 아웃라인, 자간 +110/2048em + 쌍별 커닝) = 가로 락업 `BrandLockup`. 앱 안 홈 상단 왼쪽 전용(PWA = 락업, 브라우저 = 심볼만 32px 박스).
- **색 토큰 `--brand-logo`(신규, 로고 전용 단일색)**: 라이트 `#111111` / 다크 `#F2F3F6`(= 다크 foreground 계열). 심볼·워드마크 같은 값, 톤 차·그라데이션 없음(톤 차는 밝은 면이 커 보여 상하 균형을 깸). 로고 밖 용도로 쓰지 않는다.
- **크기·정렬(375 기준)**: S 잉크 높이 15.25px(박스 18.21px, R8 후보 14.5/15.25/16 중 선택 — 기울어진 필기체라 같은 높이면 기하형보다 가볍게 보여 R7 14.5보다 약간 크게) · 워드마크 잉크 높이 13px · 잉크 간격 = S 잉크 높이 × 0.3124(4.76px, S 오른쪽 끝 기준) · S 잉크 좌측(아래 볼) = 카드 외곽 − 0.4px(기울기 광학 보정: 위쪽 몸통이 2.7px 안쪽) · 세로 = 두 잉크 중심 일치 + 워드마크 0.25px 하향(무게중심). lg는 15/13배(S 잉크 17.6 · 박스 21.01 · 워드마크 15 · 간격 5.49 · 보정 0.46 · 0.3px 하향).
- **클리어 스페이스·최소 크기**: 사방 S 잉크 높이 × 0.33. 최소 락업 S 잉크 14px·워드마크 10.5px, 심볼 단독 16px 박스. 틈이 없는 글리프라 해상도별 path 분기 없음(R8에서 `bs-hi`/`bs-lo` 제거).
- **금지**: 헤더에 타일·배경, 브랜드 인디고·그라데이션 재채색, 그림자·외곽선, 비율 변형, 워드마크를 시스템 폰트로 대체, 심볼과 워드마크 다른 색, 같은 화면에 S 글리프를 다른 역할로 두 번(하단 홈 탭은 lucide `Home`).
- 앱 아이콘·파비콘·`Logo`(next/font Leckerli One)와 심볼이 같은 서체로 통일(R8). 심볼은 폰트 로딩 없이 SVG path, 서체 출처는 `brand-symbol.tsx` 주석(SIL OFL).

- 투자 탭(#5.138): 정보 글자 최소 12px(투자 폴더 `text-xs`·SVG fontSize 12, 전역 `text-2xs` 불변), 시각 24 아이콘 버튼은 버튼 자체를 40×40으로(`InfoDot`), 각주는 `FoldNote` 접힘으로 길이 예산 확보(블록 제거 금지).

---

_최종 정의: 2026-06-25 · 색 토큰(블랙/화이트/순자산 주황·브랜드 인디고)·간격/반경/고도·컴포넌트 규약·모션 폴리시(UI 디테일)·정보 설계 휴리스틱(구 ui-design-guidelines.md 흡수)·접근성 종합. **단일 출처**._


### 이야기 AI 카드 규약(5.280)
- 가상 보유·종목 목록은 새 레이아웃을 만들지 않고 상세·주식 행 토큰(`ASSET_THEME.cardInfo*`·`StockIcon`)을 재사용한다. 수량은 구간(`10~49주`)만, 가격·평가·손익 열은 두지 않는다.
- 참고·면책 문구는 본문 아래 1줄(작은 muted) + `자세히` 펼침, 본문과 위 여백(`mt-2`)으로 구분한다. 승인된 문장은 지우지 않고 펼침 안으로 옮긴다.
- 글자 수 상한은 입력창 아래 `n / 최대` 카운터로 명시한다(숫자 입력 검사와 별개). 입력은 IME 안전 절단(`useCappedText`).

- 이야기 하위 규약(5.280 v8): 작성형 전면 다이얼로그 — <768 전체 화면·≥768 상단 중앙 640, 주 버튼은 머리(다음/올리기), 하단 푸터 0. 홈 소개 줄 `HomeStoryLine` = `bg-muted/50` 48px 줄, brand 면·주황 0, 닫기 40px. 글 카드 간격 gap-5·카드 안 gap-3.
- 이야기 HOT 배지: 머리줄 끝의 `bg-orange-500/10 text-orange-700 dark:text-orange-400` 작은 알약(`새` 칩 규약과 같음), hot 글에만.
- 이야기 종목 칩(보유·수익률 범위): `flex-wrap max-w-full rounded-2xl`, 조각은 `whitespace-nowrap`(이름만 긴 경우 줄바꿈), 보유·수익률 범위는 한 묶음. 범위는 muted 글자만(손익색·부호·화살표 0). 해외주식은 이름 대신 티커(`holdingLabel`, 쓰기 화면·AI 가상 보유 행 공통), 전체 이름은 `title`.

- 이야기 규약(v9): 상시 ring 0(비선택 `bg-muted/45`, 선택 골드 면, 초점 ring-2 brand), brand 버튼은 pill+인디고 그림자·비활성 면색, 글쓰기 대상 카드 `SOFT_CARD`+선택 `ring-2 ring-amber-500`.
