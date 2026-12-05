# developer 코드 점검 — 2026-12-05 19:00 (origin/main a5b6664, 코드 수정 0)

제외 준수: 판독 보호 화면, 5.210 파일(floating-add-button·crypto-tx-input·맞추기/resync·tool-menu 간편 공유), 상세 주식 4박스, ceo-d-* 기선정·탈락 후보(미래 매입일 formatHoldingPeriod, rose 버튼, 죽은 export, 로고 재시도, 저장 보호 거부, 세법 수치). 모든 후보는 저장 스키마·저장 키·서버 전송 변경 0이면 risk:low. 줄 번호는 a5b6664 기준.

## 5줄 요약
1. 사용자에게 틀린 값이 보이는 것: ① AI 분석 프롬프트의 외화 현금 금액 오표기(A1) ② 보유·경과 일수가 KST 오전 9시 이후 +1일(A4) ③ 기간 필터·성적표 6개월 창 월말 날짜 밀림(A2). 셋 다 vitest 시계 고정으로 재현된다.
2. 같은 UTC-날짜 문제가 PNG 저장 파일명(A3)에 있다. 0~9시 KST에 저장하면 어제 날짜가 붙는다.
3. 접근성: 시세·부동산·현금·대출·코인 카드의 수정·삭제 아이콘 버튼은 30px 히트영역에 aria-label이 없다(title만). 절세 시뮬 -/+ 버튼은 28px에 라벨 0(A6). 자산 삭제는 브라우저 기본 confirm 7곳이라 대상 이름이 없고 인앱 브라우저에서 막힐 수 있다(A5).
4. 중복: 기간 프리셋 4복제(A2), KST '오늘' 문자열 약 25곳 복제(공용 `kstTodayString` 이미 있음)·stockMarkets 병합 블록 2복제(A7).
5. 5.210 파일 겹침 0. 상세 주식 영역과 겹치는 부분은 A4(asset-detail-tabs:209)·A5/A6의 stock-tab 줄이며, 해당 줄은 범위에서 빼고 나머지만 권고한다. 착수 순서 권고: A1 → A2+A3 → A4(의도 확인 후) → A5·A6.

## 후보

| # | 후보 | 파일:줄 | 사용자 증상 | 재현 | 크기 | risk | 5.210 겹침 |
|---|---|---|---|---|---|---|---|
| A1 | AI 분석 프롬프트가 외화 현금을 원화로 표기 | `lib/ai-prompts.ts:130-135` `buildCashList`가 `formatShortCurrency(item.balance)`만 쓴다(환율 인자 없음). 주식(:86-113)은 환율로 환산한다 | USD 1,000 예금이 `(USD) … 1,000원`(천 원)으로 프롬프트에 들어가 AI가 외화 현금 비중을 수천 배 작게 본다. 대출 연계 예금(:156·:218)도 같은 식 | vitest 가능: 외화 현금 1건 + 환율로 `buildCashList` 호출 | S | low (복사용 문자열, 서버 전송 0) | 0 |
| A2 | 기간 필터가 UTC 날짜·월말 오버플로, 4곳 복제 | `views/detail/{cash-tx/cash-tx-view.tsx:35-41, crypto-tx/crypto-tx-view.tsx:38-44, loan-tx/loan-tx-view.tsx:33-39, trades/stock-trades-view.tsx:43-49}` `presetFrom`, `views/activity/asset-report-view.tsx:287-290`(저축 규칙성 6개월 창) | ① `toISOString()`이 UTC라 KST 0~9시엔 시작일이 하루 앞당겨진다 ② `setMonth(-1)`이 31일에 넘친다: 3/31의 '1개월'은 3/3부터(28일), 12/31의 '3개월'은 10/1부터, 7/29~31 성적표 '최근 6개월'이 5개월로 줄어 꾸준함 근거 개월 수가 틀린다 | vitest 가능(`vi.setSystemTime`): 12-31·3-31·7-31 | S~M (공용 헬퍼 1개 + 4곳 교체) | low | 0 (`crypto-tx-view`는 5.210 파일 아님) |
| A3 | PNG 저장·공유 파일명 날짜가 UTC | `header-menu/share/share-menu.tsx:183·233·261` `new Date().toISOString().slice(0,10)` | KST 0~9시에 저장하면 `secretasset-…-어제.png`. 정오 이후엔 정상이라 눈에 안 띄지만 아침 사용자(푸시 진입)에게 보인다 | vitest 가능(날짜 헬퍼 분리 시 시계 고정). 현재는 컴포넌트 내부라 헬퍼 추출 필요 | S | low | 0 (`tool-menu.tsx` 아님) |
| A4 | 보유·경과 일수가 KST 09시 이후 +1일 | `lib/number-utils.ts:105-112` `calculateHoldingDays`(`new Date("YYYY-MM-DD")`=UTC 00시 → KST 09시 기준 `ceil`). 기존 테스트 `lib/__tests__/number-utils-5206.test.ts:13`이 "어제 매입 = 2일"을 고정한다 | 어제 대출을 받으면 `2일 경과`(loan-tab.tsx:103·256), 같은 날은 09시 이후 `1일`·이전 `0일`. 코인·실물의 `formatHoldingPeriod`(:114)는 어제=`1일`, 오늘=`0일`로 두 표기가 서로 다르다. `annualizeReturnRate`(:134~)도 이 일수를 쓴다 | vitest 가능: 시계 12-05 12:00 KST, 매입 12-05·12-04 | S | low (표시·연환산 경계 1년 근처 1일) | 0. 단 `views/detail/asset-detail-tabs.tsx:209`(상세 주식 보유일수)는 상세 주식 영역이라 함수만 고칠 때 글자가 바뀔 수 있다 -> CEO 확인 필요. **의도(매입일=1일째)인지 먼저 판정 필요, 근거 중간** |
| A5 | 자산 삭제 확인이 브라우저 기본 `confirm`, 대상 이름 없음 | `tabs/physical-tab.tsx:118`, `crypto-tab.tsx:89·197`, `loan-tab.tsx:249`, `cash-tab.tsx:181`, `real-estate-tab.tsx:287`, `activity/net-asset-chart.tsx:281`(window.confirm). 거래 삭제는 이미 AlertDialog(`cash-tx-view.tsx` `deleteTarget`) | 모든 자산이 `정말 삭제하시겠습니까?`로 같아 무엇을 지우는지 안 보인다. 카카오 등 인앱 브라우저·일부 PWA에서 `confirm`이 억제되면 삭제가 아무 반응 없이 안 된다(가설, preview 실기기 확인 필요). 디자인 시스템(AlertDialog 규약)과도 불일치 | 단위: 컴포넌트 테스트 가능(확인 다이얼로그 문구에 이름 포함). 인앱 브라우저 동작은 재현 필요 | M | low | 0. `stock-tab.tsx:766·903`은 상세 주식 영역이라 제외 권고 |
| A6 | 아이콘 버튼 히트영역·라벨 | `config/theme.ts:66` `cardActionButton: "size-7.5 sm:size-8.5"`(30px) — cash/loan/real-estate/crypto/physical 탭 수정·삭제 버튼은 `title`만 있고 `aria-label` 없음. `views/tax/tax-year-end-simulator.tsx:195-203` 수량 -/+ 버튼 `size-7`(28px, 라벨 없음). 거래 삭제 버튼(`cash-tx-view.tsx:174` 등 `size-7.5`)은 라벨은 있고 30px | 스크린리더는 `title`을 이름으로 읽는 기기도 있지만 -/+ 는 이름이 없다. 모바일에서 오조작(수정↔삭제 인접) 가능. 최소 40px 규약(design-system §6) 미달 | 라벨은 단위 테스트(`getByRole('button',{name})`) 가능. 히트영역은 `after:-inset-*` 확장(share-menu.tsx:386이 쓰는 패턴 재사용)으로 레이아웃 변화 없이 해결 | S (라벨) / M (히트영역 전체) | low | 0. `stock-tab.tsx:564·762-765·896-902`는 상세 주식 영역이라 제외 |
| A7 | 중복 코드 2건 | ① KST '오늘' 문자열 `new Date(Date.now()+9*60*60*1000).toISOString().split("T")[0]`가 약 25곳(`asset-data-context.tsx:555·957·1108`, `dashboard.tsx:712`, `performance-hub.tsx:75`, `settlement-view.tsx:31`, `asset-report-view.tsx:276`, `net-asset-chart.tsx:215·235·350`, `holdings-resync-dialog.tsx:104`(5.210 겹침) 등). 공용 `lib/asset/import-inherit.ts:12 kstTodayString`이 이미 있다. ② `asset-data-context.tsx:670-680`과 `:716-726` stockMarkets 병합 블록 동일 복제 | 사용자 증상 직접 없음. 한 곳만 고치고 다른 곳이 틀어지는 위험(A2·A3가 그 사례) | 동작 보존 리팩터: 기존 테스트로 회귀 확인, 신규는 헬퍼 단위 1건 | M (파일 많음, 기계적). 5.210과 같은 파일(`holdings-resync-dialog`)은 빼고 진행 | low | 부분 겹침 1파일(제외 가능) |
| A8 | 연도 경계에서 로컬 연도와 KST 연도 혼용 | `net-asset-chart.tsx:106-107·298`(`new Date().getFullYear()`), `lib/cloud-sync/overwrite-guard.ts:68`. 같은 파일 `:63 kstYear()`와 `saveSnapshots`(`asset-data-context.tsx:814-816`)는 KST 기준 | KST 기기는 영향 0. 해외 체류 기기에서 12/31~1/1에 '올해 순자산 자동 항목'을 서로 다른 해로 보고 덮어쓰기 경고가 잘못 뜨거나 빠질 수 있다. 연말연초가 가까워 지금 고치는 가치는 있으나 사용자 수가 작다 | vitest 가능: `TZ=America/New_York` + 시계 고정 | S | low | 0 |
| A9 | 부동산 시세 갱신이 접속마다 물건당 순차 요청 2회 | `contexts/asset-data-context.tsx:1460-1520`(resolve 1회 + estimate 1회, for 순차, 접속당 1번 가드만). `app/api/realestate/route.ts`에 `Cache-Control` 없음(서버 메모리 `tradeCache`만) | 부동산 3채 보유자는 앱 열 때마다 6요청이 직렬로 나가 시세 반영·저장(`saveAssetDataNotify`)이 늦다. 체감 증상은 **측정 필요** | 재현: preview에서 부동산 3건으로 네트워크 탭 측정(vitest 불가). 해결안: resolve 결과(주소별 jibun·lawd)를 세션 메모리 캐시, 두 요청 병렬화 | M | low (저장 필드 신규 0이면). 캐시를 localStorage에 두면 새 저장 키 = high이므로 금지 | 0 |

## 뺀 것(근거 약함)
- `ai-prompts.ts:408-410` 연이자 식과 `asset-report.ts:48-56`·`settlement.ts:395-399` 중복: 결과 차이 0이라 A1 수정 때 같이 보는 정도.
- `calculateHoldingDays`의 매입 당일 `1일째` 정책 자체는 A4에 흡수(의도 확인 전 단독 이슈화 금지).
- `config/app.ts:7` `copyright` 연도 빌드 시점 고정: 사용처 0(푸터는 런타임 `getFullYear`)이라 결함 아님.
- 환율·시세 요청 재시도 로직(`profit-utils.ts:560-620`, `asset-data-context.tsx:575`): 중복 요청 방지·abort·재시도 1회 상한이 이미 있다.
- 실질 단위(토스트·빈 상태) 확인은 코드만으로 확정 못 한 항목이라 넣지 않았다.

## 권고 묶음(CEO 판정용)
- 한 릴리스 묶음 후보(전부 low, 5.210과 파일 겹침 0): **A1 + A2 + A3**(날짜·금액 표기 정확성, vitest 3종, 파일 6~8개). A4는 의도 확인 후 별도 판정, A5·A6은 UI 변경이라 ui-designer 사양 필요.
