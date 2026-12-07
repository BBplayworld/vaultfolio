# 진단 — P2-1 / P2-2 (코드 변경 0, 기준 origin/main e1906434)

## P2-1 허브 vs 주식 상세 평가손익 (확정, 결함)
- ① 재현: 데모 시드(`src/lib/preview/demo-data.json`: Apple 매입환율 1335, NVIDIA 1340) 종목에 vitest로 두 경로를 직접 호출. 환율 USD 1300/1380/1450에서 허브값-상세값 = 225,800 / -270,200 / -704,200이고 항상 `-stockCurrencyGain`과 일치(확인됨). QA의 +125,360은 USD가 매입환율보다 낮은 환율에서 나오는 같은 현상(환차 -125,360).
- ② 경로
  - 허브: `detail-hub.tsx:85` `s.stockProfit`/`s.stockCost` ← `asset-data-context.tsx:2051` `stockValue - stockCost`, `stockCost`는 `:447-450`에서 해외도 **현재 환율**로 환산한 원가(매입환율 미사용). 환차는 `stockCurrencyGain`(`:451-457`)에 따로 있고 허브는 더하지 않음(`stockFxProfit`은 `:2052`에서 만들지만 화면은 `ai-prompts.ts:191`만 사용).
  - 상세·성적표 이름표: `computeStockTotals` → `computeStockMetrics`(`asset-detail-tabs.tsx:175-211`) 해외는 `getPurchaseRatePerUnit`(매입환율)로 원가.
- ③ 정의상 맞는 값: 상세 주식 헤더(원화 보기)가 정본. 근거 qa-full-test-plan F-* "매입환율 섞인 합산(#5.173 #348): 헤더 = 증권사별 합 = 종목 한 장 머리 = 성적표 이름표 수익률 = 절세 시뮬"과 `asset-detail-tabs.tsx:175` 주석(해외는 매입환율 원가). 허브가 이 불변식에서 빠져 있다(허브 = 환차 제외 손익이라는 정의는 어디에도 문서화돼 있지 않음).
- ④ 원인·수정: 원인 = 요약(`computeAssetCost`)의 stockCost가 현재환율 원가라 환차가 손익에서 빠짐. 수정 1줄(최소): `detail-hub.tsx` 주식 줄을 `computeStockTotals(assetData.stocks, exchangeRates)`의 `totalProfit/totalProfitRate`로 교체(상세 헤더와 같은 함수 재사용, 저장·요약 구조 변경 0). 더 넓게는 `getAssetSummary.stockProfit`을 환차 포함으로 바꾸는 안이 있으나 totalProfit·성적표 영향이 커서 비권장.
- ⑤ 영향: 매입환율이 있는 해외 주식 보유자 전원, 환율이 매입환율과 다른 만큼(수 천~수십만 원, 수익률 0.1~0.5%p) 허브 숫자가 어긋남. 같은 `stockProfit/stockCost`를 쓰는 곳: 성적표 종류별 손익(`asset-report.ts:71`), AI 프롬프트(`ai-prompts.ts:246`), 홈·전체 totalProfit(`:2057`)은 환차 제외 정의로 일관돼 있어 이번 수정 대상 아님(별도 판단 필요). 국내·원화 보유자는 차이 0.

## P2-2 성과 '연' 끝값 ≠ 홈 순자산 (구조 확인, 크기는 가능성)
- ① 재현: 데모 시드 + qa 캡처(`bug-change-375.png`). 연 끝값이 저장된 올해 '자동' 항목이라는 코드 경로는 확정(확인됨). 3,528,400원이 종가 대 실시간 차인지는 샌드박스에서 시세 호출이 막혀 수치 분해 못 함(가능성).
- ② 경로
  - 연: `net-asset-chart.tsx:341-343` `heroEnd = latest?.netAsset`(= `yearlyNetAssets` 마지막 항목), 증감·%도 같은 값(`:339-340`). 올해 항목은 `asset-data-context.tsx:918-926`(saveSnapshots)에서만 갱신되며 `computeSnapshotRow`(주식 **종가(ref)** 기준, 실패 시 currentPrice 폴백)의 `netAsset`. 세션당 1회 동기화 때 저장되고 이후 시세·환율이 움직여도 갱신되지 않음.
  - 일: `use-day-hero.ts:35-45` `summary.netAsset`(실시간). 주: `asset-change-view.tsx` `useWeekHero().end`(실시간). 홈: `getAssetSummary().netAsset`.
- ③ 맞는 값: 연 Hero 문구가 `2025년 말 → 오늘`(`net-asset-chart.tsx:341`)이므로 끝은 오늘 = 홈 순자산(실시간). 현재 저장 기록(종가 기준)은 막대·기록 용도이지 '오늘' 값이 아님. 체험은 `withDisplayCurrentYear`가 실시간 순자산을 넣어 일치 → 운영·체험 동작 불일치이기도 함.
- ④ 원인·수정: 원인 = 연 Hero 끝값이 저장 스냅샷. 수정 1줄: 마지막 항목이 올해(`latest.year === kstYear()`)면 `heroEnd = summary.netAsset`, `diff`·`diffPct`도 그 값으로 계산(저장 값·막대 기록은 그대로). 월은 결산 구간이라 의도(수정 없음).
- ⑤ 영향: 시세가 변하는 모든 사용자의 연 탭 Hero(장중·주식 비중 클수록 큼, 종가와 실시간 격차만큼). 연 막대 마지막(올해) 칸과 `연 결산` 합계(`:355-`)도 같은 저장값을 쓰므로 Hero만 바꾸면 Hero≠막대가 될 수 있다 → 수정 시 올해 칸도 같은 값으로 맞추는지 qa 판정 필요. 저장 스키마·동기화 변경 0, 표시 계산만.

## 판정 요약
- P2-1: 결함. 허브를 상세와 같은 계산(`computeStockTotals`)으로 맞춘다. 묶음 A 합류 가능(표시 계산, 저장 0).
- P2-2: 결함(표시 정의 불일치). 연 Hero 끝값을 실시간 순자산으로. 묶음 A 합류 가능, 올해 막대 칸 정합 확인 필요.
