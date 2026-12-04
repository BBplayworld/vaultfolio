# developer 코드 점검 (2026-12-04, origin/main 63e9b313, 읽기 전용)

방법: origin/main 분리 worktree에서 npm ci 후 코드 읽기와 vitest 스크래치 재현(스크래치는 저장소 밖, 코드 수정·커밋 0).
기준선: `npx vitest run` 364파일 5290개 전부 통과. `npm run build` 성공. `npm run lint` 오류 0, 경고 202건.
경고 상위: security/detect-non-literal-fs-filename 143, detect-non-literal-regexp 34, detect-unsafe-regex 15, no-img-element 4, react-hooks/exhaustive-deps 3, no-explicit-any 2. 보안 규칙은 대부분 테스트·스크립트 오탐으로 보이며 사용자 숫자와 무관. 정리 가치는 exhaustive-deps 3건, 그 밖은 낮음.

## 후보 표

| # | 영역 | 결함/정리 내용 | 재현 근거 | 영향 사용자 | 수정 범위 | risk | 크기 |
|---|---|---|---|---|---|---|---|
| 1 | 동기화 pull, 일별 스냅샷 | pull은 월 스냅샷만 합집합 병합하고, 일별은 수신분이 있으면 통째 교체한다. 일별 이력이 짧은 기기(새로 연결, 이력 짧은 기기)가 push한 뒤 긴 이력 기기가 pull하면 로컬 일별 이력이 사라진다. | `src/lib/asset/asset-storage.ts:430-445`(`if (dailySnapshot?.length) setItem(... dailySnapshot)`). 스크래치: 로컬 일별 30건 + 수신 2건 + `keepLocalSnapshots:true` → pull 뒤 로컬 2건, 보관소 null(`C daily after 2`). 월은 `mergeMonthlySnapshots`가 보호하지만 일별은 같은 보호가 없다. | 2기기 이상 동기화 사용자(현재 약 4기기). 일·주 결산, 연속 기록, 일별 차트 | pull 경로에서 일별도 날짜 합집합(같은 날짜는 수신값 우선, 보관 한도 적용). 스키마·payload 변경 0. 파일 가져오기(교체 의도)는 그대로 | medium(데이터 손실 경로. 저장 형식 변경은 없음) | S |
| 2 | 번들·LCP | 종목 마스터 JSON(US 1.5MB, KR 0.66MB 청크)이 `(main)/layout`의 첫 로드 청크 목록에 들어 있다. gzip 약 318KB + 110KB. | 빌드 산출 `.next/server/app/(main)/page_client-reference-manifest.js`의 layout entryJS에 `2irgmd1a5pvai.js`(US 마스터), `2n0qbmxsd5w1p.js`(KR 마스터) 포함. 원인 import: 클라이언트 훅 `src/hooks/use-logo-src.ts` → `src/lib/finance/logo-source.ts:8-9`(`US_TICKER_TO_NAME`, `ticker-map`), `src/lib/finance/finance-service.ts:21`(`kr-master`)를 클라이언트 컴포넌트 다수가 import. | 모든 사용자(첫 로드, 저사양·모바일) | 클라이언트에서 쓰는 소량(로고 도메인 맵·이름 조회)만 분리 모듈로 빼고, 마스터 전체는 서버(API 라우트)·동적 import로. 서버 전송 값 증가 없음 | low~medium(검색·로고 회귀 범위가 넓어 qa 필요) | M |
| 3 | 결산 월·연 합계 | 10원 미만 원인은 숨기면서 그 금액을 '기록 안 된 변화'에 합치지 않아, 화면 항목 합이 Δ순자산과 어긋난다(여러 항목이면 최대 수십 원). 대기 큐의 '1원 차 가능성'은 실제로 존재. | `src/lib/report/settlement.ts:366-377`(`unrecorded` 계산 뒤 `filter(Math.abs>=NOISE_WON)`). 스크래치: price 100000 + fx 9 + valuation 9 + income 9, Δ=100027 → 표시 항목 합 100000(`B2`). 연 3묶음 `year-settlement.ts:133-142`도 하위 행 합이 같은 방식. | 월·연 결산을 열어 합을 검산하는 사용자 | 숨긴 소액 합을 기록 안 된 변화로 넘기고 Δ 합 일치 보장(구현 몇 줄 + 테스트). 대출 분리 `splitLoanCause`와 순서만 확인 | low | S |
| 4 | 기간 손익(주·월·연) | 기간 수익은 지금 수량 × 기간 시작 종가다. 기간 중 일부 매도·추가 매수 행은 수량이 소급 적용되고, 기간 중 매수 판정은 행의 첫 매수일뿐이라 추가 매수분은 구분하지 못한다. 설계 한계일 수 있어 spec 확인 필요. | `src/lib/finance/profit-utils.ts:95-127`(`totalQty`·`heldQty`는 stock.quantity, 거래 로그 미사용). 배당은 거래로 지급일 수량을 역산(`dividend-calc.ts heldQtyAt`)해 두 계산이 다른 수량 기준. | 기간 중 매매한 보유자(성과 탭 Hero·종목 행) | 거래 반영 수량 역산을 `computePeriodStockValues`에 쓰는 것은 큰 변경. 최소안: 해당 행에 '기간 중 매매 포함' 표시 | medium(계산 변경이면) | L |
| 5 | 죽은 코드 | 비테스트 참조 0인 export: `fetchKrStockDailyCloses`·`fetchOverseasDailyCloses`(`finance-service.ts:945,968`), `formatPriceDecimalByMode`(`number-utils.ts:192`), `getMyEvents`(`tax-utils.ts:362`), `getInitials`(`utils.ts`), `updateThemePreset`(`theme-utils.ts`), `hasRemembered`(`sync-state.ts`), `loanTypeOrder`(`asset-options.ts`), `clearClassifications`·`upsertClassification`(`xray/classification-store.ts`), 미사용 파일 `components/ui/level-meter.tsx`. 테스트에서만 쓰는 것: `isForeignTaxSeason`·`shouldShowTaxNotice`. | 전수 grep(export 이름이 비테스트 소스 전체에서 1회). 삭제 전 개별 확인 필요(동적 사용·fixture 이름 섞임 약 102개 중 위 항목만 실제 후보) | 없음(유지보수) | 해당 함수·파일 삭제와 관련 테스트 정리 | low | S |
| 6 | 보유일수·연환산 | `calculateHoldingDays`가 `Math.abs`라 미래 매수일(오타)도 양수 일수. 1년 넘게 미래면 연환산 수익률이 값으로 나온다. `formatShortCurrency(-0.4)`는 `-0원`. | `src/lib/number-utils.ts:103-108,134-140,27-47` | 매수일 오입력·미세 음수 | 음수면 0/null 처리 2줄 | low | S |
| 7 | 스크린샷 체결일 | 연도 포함 날짜는 범위·미래 검증 없이 신뢰(모델이 `2026-13-45` 또는 미래 날짜를 내면 그대로 거래일로 저장 후보) | `src/app/api/parse-screenshot/route.ts:529-535` | 스크린샷 거래 가져오기 | 월·일 범위·미래 보정 몇 줄(+테스트) | low | S |
| 8 | lint | react-hooks/exhaustive-deps 3건·no-img-element 4건 정리 | `npm run lint` | 없음 | 파일별 확인 | low | S |

확인했으나 결함 아님: 파일 가져오기가 스냅샷 없는 파일일 때 로컬 스냅샷을 비우는 것(`asset-storage.ts:340-350` 주석의 의도된 설계), E2EE 암복호·서명(`crypto.ts`), 증권사·거래소 합계 반올림 흡수(`apportionUnits`), 해외 양도세 계산(`tax-utils.ts` 환율 단위·공제 250만·22%), 서버 전송 값 증가 경로 0.

## 결함 우선 상위 3
1. **#1 pull의 일별 스냅샷 통째 교체**: 재현 완료(30건 → 2건). 사용자 이력 손실이라 최우선이며, 월 병합과 같은 방식으로 날짜 합집합. 스키마·payload 변경 0이나 데이터 손실 경로라 qa 데이터 안전 점검 필수(risk:medium).
2. **#3 결산 소액 숨김으로 항목 합 ≠ Δ순자산**: 재현 완료(27원 차). 대기 큐 '1원 차'의 실체이며 수정이 작다(risk:low, 크기 S).
3. **#2 마스터 JSON의 첫 로드 번들 유입**: 사용자 숫자는 아니지만 모든 사용자에게 약 430KB(gzip) 추가. LCP·저사양 영향이 가장 크고 정리 효과도 크다(결함 항목 중 숫자 오류는 #4 확인 필요가 4순위).
