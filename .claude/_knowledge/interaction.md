# 인터랙션 모션 규칙 (단일 출처, 5.238 #517)

> 누름·선택·화면 전환 모션의 **유일한 규칙 문서**. 신규 상호작용 요소는 아래 등급을 반드시 지정한다. 값은 `globals.css`의 "5.238 #516·#517" 블록이 정본이고, 이 문서는 어떤 클래스를 쓰는지·왜 그 값인지를 정한다. 시안은 memory 브랜치의 5.238-517 이슈 폴더에 있었고, 이 문서에 값이 모두 옮겨져 있다.

## 1. 원칙
1. 체감의 대부분은 scale 값이 아니라 **스프링 복귀**(오버슈트)에서 나온다. 값은 요소 크기에 반비례(작을수록 크게 줄임).
2. 전부 **transform·opacity(scale·translate·rotate)만**. layout 애니메이션 0. 연타·중간 해제는 transition이 현재 값에서 반전.
3. 모든 모션은 `@media (prefers-reduced-motion: no-preference)` 안(Tailwind `motion-safe:`). reduced-motion이면 모션 0, **상태(색·채움·값)는 즉시** 바뀐다.
4. 금액 숫자는 불가침(아래 5). 히트영역 ≥40×40px.

## 2. 누름 등급 (`.tap` + `--tap`)
공통: 누름 90ms `cubic-bezier(.2,0,0,1)`, 복귀 **300ms `cubic-bezier(.34,1.56,.64,1)`**(오버슈트 1.56 고정, 그 이상 금지), 색·그림자 150ms. 주의: Tailwind v4 `active:scale-*`는 CSS `scale` 속성이라 `transition-[…transform]`에는 걸리지 않는다(스냅) — 반드시 `.tap`을 쓴다.

| 등급 | 클래스 | scale | 대상 |
|---|---|---|---|
| G1 소형 | `tap tap-icon` / `tap tap-ctl` / `tap tap-box` | .88 / .90 / .86 | 아이콘 버튼(`Button size=icon*` 자동)·칩·토글 / 체크박스 박스 |
| G2 버튼 | `tap tap-btn` | .92 | `Button` 전 variant(자동, `static`·`link` 제외)·Select 트리거·직접 만든 버튼형 |
| G3 카드 | `tap tap-card` | .975 | 탭 가능한 큰 면(KpiCard·ToolTile·홈 팁 박스) |
| G4 행 | `tap-row` | scale 없음, 눌림 면 foreground 6% | 목록 행·표 셀·긴 목록·`MENU_ROW`·등급 미지정 raw `<button>` 기본값 |
| 금액 숫자 | — | 불가침(예외: 핵심 금액 Hero 8곳 값 갱신 시 굴림, 5.271 #603·5.272 #607) | 숫자 요소 자체에 scale·translate·pop 금지. 카운트업은 홈 순자산·상세 6화면 Hero·종목 평가금액만(rAF `CountUp`, 0.8s) |

기준: 한 화면에 G1·G2가 20개 넘는 밀집 목록은 G4로 낮춘다 · 금액이 주 내용인 카드는 G3만 · 비상호작용 `Card`·폼 입력·`disabled` 제외 · **텍스트 링크·행·접기 행 = G4(`tap-row`)**.
**tap-row는 행 전용.** 등급 미지정 raw `<button>`의 임시 기본값일 뿐이며, 소형 아이콘·칩·카드형은 G1~G3 필수(눌리는 면이 작으면 면만 변해서는 반응이 안 보이고, 각진 눌림 면이 생긴다). 아이콘·닫기·ⓘ = `tap tap-icon`, 칩·토글 = `tap tap-ctl`, 체크형 선택 = `tap tap-box`, 카드형 = `tap tap-card`.
자동 반영: `Button`·`Toggle`·`Checkbox`·`Select` 트리거·`FoldPanel`. 새 코드는 직접 `active:scale-*`를 쓰지 않는다(codemod로 0 유지, `tap-codemod-517.test.ts`가 잔존 0 검사).

## 3. 개별 컨트롤
| 대상 | 값 |
|---|---|
| 세그먼트(`InlineSelector`·`SEGMENT_*`) | 칸 `.seg-press` .92(90ms→280ms 스프링), 선택 글자 pop `.9→1.1→1` 240ms, 선택 면 다크 foreground 10%(파란 언더라인 없음, #518) |
| 하단 알약(모바일 설치 앱) | `.nav-press` .87(해제 320ms), 활성 `.nav-pop` 1.22 420ms(탭 시만), 채움 `.nav-rise` clipPath 차오름 380ms(해제 160ms) |
| 상단 아이콘 | `.hdr-icon-btn` 원형 면 foreground 8%(누름 60ms/해제 200ms), 아이콘 scale .88, 인증카드만 `.hdr-fill` opacity 채움 |
| 체크박스 | 박스 `tap-box` .86, 체크 표시 `.chk-ind` scale .4→1 + opacity 300ms 스프링 |
| 스위치 | thumb `.sw-thumb` translate 320ms 스프링, 누르는 동안 scaleX 1.18 |
| 아코디언 | chevron `.tap-chev` rotate 300ms 스프링, 내용 `.tap-enter` fade + 6px 240ms(**높이는 즉시**) |

## 4. 화면 영역
| 대상 | 값 |
|---|---|
| 화면 전환 | `ENTER_VIEW`(`view-enter`): fade + translateY 6px, 280ms `cubic-bezier(.2,.8,.2,1)`. **앞으로 이동(push)일 때만** — `navigation-context`의 `navKind`(push/back/none, 메모리·저장 0). 뒤로·재진입·첫 로드 0. 좌우 1차 메뉴 슬라이드(`slideDir`)는 기존 유지 |
| 홈 도넛 가운데 순자산 | 가운데 라벨은 `button`("전체 보기", 히트 ≥40×40, `tap-row` 면만 눌림·금액 scale 없음), 이미 전체면 무동작 |
| 하단 알약 스크롤 축소 | 설치 앱 모바일 알약만. 아래로 24px 누적 스크롤하면 scale .75 축소·위로 8px 누적이면 즉시 복귀(5.241 대표 지시, 방향 무관·정지 450ms 복귀 폐기: 정지해도 유지)(하단 중앙 기준, 라벨 유지), 축소 240ms `(.2,0,0,1)`·복귀 300ms 스프링. 추가 복귀: 맨 위/아래 8px 이내·알약 터치·입력 포커스·키보드(visualViewport)·시트 열림. reduced-motion이면 기능 끔, 칸 `button::before` inset -2px 0으로 히트 ≥40(nav ::before 금지: 칸 탭 가로챔), passive scroll+rAF, `data-shrunk` 속성 토글(리렌더 0, `will-change` 0). iOS 대응(5.241 #523): 훅 enabled에 웰컴가이드 여부 포함(nav 늦은 마운트 시 재부착), scroll capture로 내부 컨테이너 스크롤도 수신, 키보드 판정은 높이 감소 ≥120px, 스크롤 값 [0,max] 클램프 |
| 자산 업데이트 시트(FAB) | 1depth↔2depth 전환은 본문만 `tap-enter` 계열 fade+6px, 머리·시트 높이 고정, `+ 자산 추가` 펼침 `view-enter` 280ms, 행 `tap-row`(면만). 마지막 2depth 재진입은 모듈 변수(저장 0) |
| 시트·입력 창 하단 여유(5.241) | 모바일(비PC, `html:not([data-device=pc])`) 본문·푸터 하단 = max(홈 바 인셋, 34px) + 40px(최소 74px)(viewport-fit 미설정으로 iOS env()가 0이어도 보장), PC는 기존 16/12px 그대로 |
| 자산 업데이트 시트 터치 | 시트 안은 `select-none`+`-webkit-touch-callout:none`(입력 필드는 선택 가능). 5.242 #525: 박스 없는 설정형 목록이라 눌림 면(`tap-row`)이 시트 전폭 직사각형(모서리 0)으로 깔린다. `tap-row`는 면만 — 같은 요소에 `tap`(scale)을 함께 붙이지 않는다(vitest로 전수 검사) |
| 입력 레이어(ModalShell) 모바일(5.241) | 푸터 sticky 해제·본문과 한 스크롤, 레이어 상한 100dvh-24px, 끝 여유 max(인셋,34px)+12px. 키보드는 `keepFocusVisible`(포커스 입력칸 scrollIntoView)로 스크롤 도달 |
| 홈 카드 | 히어로(첫 카드) 즉시(LCP), 2~6번째 `.stagger-in` + `--i` 40ms 간격, 앱 시작 후 첫 홈 1회(`homeEntered`) |
| 시트 | 열림 360ms `cubic-bezier(.32,.72,0,1)`(오버슈트 없음), 닫힘 240ms ease-in |
| 대화상자·AlertDialog | 열림 `zoom .94→1` + fade 280ms `cubic-bezier(.34,1.3,.64,1)`, 닫힘 `.97` 150ms ease-in |
| Popover | `zoom .95→1` 180ms `cubic-bezier(.34,1.3,.64,1)`, 슬라이드 4px |
| 토스트 | sonner 기본 유지 |

## 5. 금지
- **채움 모션은 하단 알약·인증카드 전용**이다. 신규 화면에 새로 만들지 않는다.
- **홈 stagger 대상 추가는 이 문서에 먼저 기록**한다(현재: 도넛·범례 1 / 세부 분포 2 / 팁 박스 3, 홈 도넛 위 세그먼트는 #518에서 제거, 히어로 즉시, 총 지연 ≤240ms). 모듈 변수 `homeEntered`로 앱 시작 후 첫 홈 1회.
- 진입 애니메이션(`view-enter`·`stagger-in`·`tap-enter`)은 fill-mode **backwards**만 쓴다. `both`·`forwards`는 끝난 뒤에도 부모에 transform 효과를 남겨 `position:fixed` 자손(맨 위로 가기 등)의 기준 박스를 바꾼다(5.238 qa C64).
- **금액 숫자 불가침**: scale·pop 금지, 카운트업은 핵심 금액 Hero 8곳(홈 순자산·상세 6·종목 평가금액)의 값 갱신 굴림만 예외(5.271 #603·5.272 #607, 대표 지시 12/20·CEO 확정; 몰린 변화는 1.2s·4s 안에 하나로 합쳐 굴림, opacity 갱신 없음). 행·비중·보조 숫자 카운트업 금지. 값이 바뀔 때 opacity 150~180ms만 허용(결산·스크린샷·인증카드 제외).
- `transition: all`·`will-change`·framer-motion·신규 hex 금지. 오버슈트 1.56 초과 금지. 레이아웃(높이·폭) 애니메이션 금지.

## 6. 신규 UI 적용 체크리스트
1. 탭 가능한 요소인가 → 등급(G1~G4) 하나 지정(`Button`이면 자동). 금액이 주 내용이면 G3 이하.
2. 직접 `active:scale-*`·`transition-[…transform]` 쓰지 않는다. `tap`/`tap-row`만.
3. 선택·토글 상태가 바뀌면 상태는 즉시, 모션은 pop·스프링만(reduced-motion 0).
4. 화면 진입은 `ENTER_VIEW` 또는 `navKind`에 맡긴다(개별 `slide-in-from-*` 신설 금지).
5. 히트영역 40px 미만이면 `after:-inset-*`로 확장.
6. 대화상자·시트·팝오버는 공용 `ui/` 컴포넌트를 쓴다(값 내장).
