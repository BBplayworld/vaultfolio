# 코드 정적 감사 (2026-12-07)

기준 origin/main e1906434(운영 v5.243). 코드 수정 없음. 결함 3건 확정(확인됨 3), 최근 머지(v5.236~243) 회귀는 0건.
on-hold #382(국내 배당 연도 경계)·#355·#358과 겹치는 항목 없음. #354(전량 매도 평단 0)는 아래 2번과 다른 경로다.

## 1. [P1·확인됨] 저장 데이터에 항목 1건이라도 스키마에 안 맞으면 전체가 빈 데이터로 읽히고, 다음 저장이 원본을 덮어씀
- 위치: `src/lib/asset/asset-storage.ts:124-172`(getAssetData catch → EMPTY_ASSET_DATA), `:175-189`(saveAssetData), `src/contexts/asset-data-context.tsx:1406`(saveData)
- 재현: localStorage `secretasset_asset_data`에 현금 1건 + 알 수 없는 type("hotel")의 부동산 1건을 넣고 getAssetData() 호출 → ZodError 후 현금 0건 반환. 이어 자산 1건을 추가 저장하면 키에 현금 1건(새 것)만 남는다. 기존 현금은 영구 소실. node 테스트로 실행해 확인.
- 발생 조건: 신버전이 enum을 늘린 뒤(예: officetel·villa 추가 때) 롤백/구버전 캐시 PWA가 같은 기기 데이터를 읽는 경우, 엄격 스키마(`>0`, `min(1)`)를 위반하는 항목이 한 번이라도 생긴 경우. 실물 자산만 이 위험을 막는 분리 키·`normalizePhysical`이 있고 나머지 자산군은 없다.
- 영향: 발생 빈도는 낮으나 발생 시 전 자산 기록 손실(구버전 혼재·롤백 시나리오 직결).
- 수정 방향: 읽기 실패 시 항목 단위 완화 파싱(실물과 동일 방식)으로 읽거나, 실패 시 원본 JSON을 별도 키에 보존하고 저장을 막는다.

## 2. [P1·확인됨] 전량 매도 후 재매수 이력이 있는 종목의 거래 삭제(롤백)가 평단을 조용히 틀리게 만듦
- 위치: `src/lib/trade/trade-utils.ts:120-130`(computeNewPosition 매도: 잔량 0이면 평단 0), `:166-181`(reverseTransaction), `:187-205`(deriveBaseSnapshot) → `src/lib/trade/trade-form.ts:56-70`(rollbackStockTrade)
- 재현(단위 테스트 실행): 기준 10주@100 → 매수 10@200 → 매도 20(전량, 평단 0으로 초기화) → 매수 5@300. 가운데 전량 매도 기록을 삭제하면 역산 기준이 10주@-200(음수)이 되고, 재계산 결과가 25주 평단 60원으로 나온다. 정답은 25주 평단 180원.
- 방어 공백: #354 가드(`needsRollbackAvgInput`)는 평단 ≤ 0일 때만 확인창을 띄운다. 이 경우 결과가 양수(60)라 가드를 통과해 그대로 저장된다. 세금 계산(tax-utils)은 음수 기준을 걸러내는 sane 검사가 있어 영향 없다.
- 영향: 전량 매도 후 재진입한 종목에서 거래 기록을 지우는 사용자만. 평단·수익률이 틀려도 오류 표시가 없다.
- 수정 방향: deriveBaseSnapshot이 음수·비정상 평단을 만들면 롤백 결과를 "평단 미상"으로 취급해 기존 확인창(평단 입력)으로 보낸다.

## 3. [P3·확인됨] 대출·보유 기간 `formatPeriodBetween`이 월말 시작일에서 일수를 버려 기간이 틀림
- 위치: `src/lib/number-utils.ts:119-137`(사용처 `.../detail/tabs/loan-tab.tsx:97,108,111`: 경과·만기 지남·남음 문구)
- 재현(실행 확인): 1/31 → 3/1, 3/2, 3/3 모두 "1개월"로 표시된다(3/1은 1개월 1일 안팎). 일수가 음수가 되면 조건 `days > 0`에 걸려 조용히 사라진다. 1/31 → 2/28은 "28일"이라 1/31 → 3/1보다 길게 느껴지는 역전도 있다.
- 영향: 월말(29~31일)에 시작한 대출·보유가 있는 사용자의 경과·남음 문구만 최대 며칠 어긋남. 금액 영향 없음.
- 수정 방향: 일수 차를 음수가 되지 않게 시작 월의 말일 기준으로 보정(월말 클램프 후 일수 계산).

## 점검했으나 결함 아님(요약)
- v5.236~243: update-sheet(refreshStatus·rememberDepth), pill-shrink(stepPill 히스테리시스·리스너 정리), ScreenshotUploadRow, ModalShell(MutationObserver가 속성은 관찰하지 않아 루프 없음), consumeSheetResumed(markCategoryRefreshed가 매번 초기화해 stale true 불가), FAB 이벤트 구독 정리: 이상 없음.
- 클라우드 동기화: push/pull이 busyRef로 직렬화돼 baseVersion과 payload 불일치 경로 없음. 서버 PUT은 원자적 CAS. pull 실패 시 로컬 보존.
- 날짜: KST 변환(+9h) 방식이 일관됨. `setDate` 로컬 사용(asset-data-context.tsx:862, dashboard.tsx:749)은 DST 시간대 기기에서만 1시간 오차라 실사용 영향 없음.
- 공유 토큰(packV7)의 텍스트가 기관 사전어를 포함하면 사전 항목으로 치환됨(sTxt, asset-storage.ts:789): 공유 뷰 표시 전용(저장 데이터 무관)이라 제외.
- 퍼센트 계산은 분모 0 가드가 대부분 존재(heroPct 등).
