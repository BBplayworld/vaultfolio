# qa 재현 — 1만원 미만 배당 입금이 홈·주에 안 보임 (C165 선행 재현)

기준: origin/main 06dba6b(v5.190), 읽기 전용. 방법: origin/main 임시 워크트리에서 vitest 임시 테스트 1건(소스 미반영, 실행 후 워크트리 삭제). 쓰기 경로 = `putDividendTag` → `saveAssetData` → `readDividendTags` 재읽기(월), 주·일·홈은 화면과 같은 `computeAttributionView`(+`mapWeekCauses`)에 배당 id 집합 전달. 운영 Playwright는 쓰지 않음(단위 재현으로 원인까지 실측, C146 요청 절제). 서버·브라우저 미기동.

## 판정
- **홈 Hero 펼침: 의도(결함 아님).** 만원 단위 행이라 1만 미만 원인은 따로 두지 않는 기존 규칙(`CAUSE_DISPLAY_MIN`, "+0만원 노이즈 방지"). 5.190 qa O-1·decision-brief에서 CEO가 비차단 관찰로 수용. 원인 기록 목록에는 `배당 입금 9,000`으로 보임.
- **주·일 원인 줄: 결함 확정(표시 전용, 데이터 손실 없음).** 주·일 줄은 원 단위(`WEEK_LINE_MIN`=10원)인데 배당 줄을 홈 Hero 항목(1만 필터 통과분)에서만 만들어, 9,000원 배당이 `기록 안 된 변화 +9,000`(단독) 또는 `순유입`에 섞여(다른 입금 있을 때) 보임. 근거: F-* 254행 "10원 미만…줄 없음"(= 10원 이상은 주·일 7줄에 보임), 5.190 spec §4 "주·일 7줄, 같은 D 함수"·§6 "반영 배당 입금 ≥10원 보임"·수용 기준 3(화면마다 같은 이름), C133. 기록한 배당이 '기록 안 된 변화'로 표기되는 것은 이름이 틀린 것.
- 5.190 qa O-1은 "주에서는 분리되지 않음"까지만 적고 '기록 안 된 변화'로 바뀌는 점은 놓침.

## 원인 위치 (origin/main)
- `src/lib/report/asset-report.ts:166` `CAUSE_DISPLAY_MIN = 10000`
- `asset-report.ts:630-633` `pickTopCauses` restCauses 1만 필터 → `getAttributionItemsBase`(374-401) 잔차 1만 미만은 어디에도 안 얹음
- `asset-report.ts:1186-1191` `splitDividendItem` — D < 1만이면 그대로 반환
- `src/app/(main)/_components/views/activity/week-attribution.ts:43` 홈·주·일 공용 항목 = splitDividendItem 결과
- `week-attribution.ts:64,99-118` `mapWeekCauses` — 줄 기준 10원이지만 배당 줄은 `weekLineOf("dividend")` 항목 있을 때만, 나머지는 `unrecorded` = deltaNet − 줄 합으로 흡수
- 월·연: `src/lib/report/settlement.ts:302,356-363` `NOISE_WON = 10`, `hasDividend = D ≥ 10` → 정상

## 기간별 표 (vitest 실측, 원)
| 시나리오 | 홈 펼침(만원) | 주 줄 | 일 줄 | 월 줄 | 원인 기록 목록 |
|---|---|---|---|---|---|
| A 배당 9,000 단독(11/9) | 시세·환율만, 배당 행 없음 | 시세 1,309,840 · 환율 162,400 · **기록 안 된 변화 9,000** | 구간 밖 | — | 배당 입금 9,000 |
| B 일반 입금 3,000,000 + 배당 9,000 | **현금 입금 +301만**(배당 포함) | **순유입 3,009,000**(배당 줄 없음) | 구간 밖 | — | 현금 입금 3,000,000 · 배당 입금 9,000 |
| C 배당 9,000 오늘(11/12) | 배당 행 없음 | 기록 안 된 변화 9,000 | **기록 안 된 변화 9,000** | — | 배당 입금 9,000 |
| D 대조 배당 15,000 | **배당 입금 +2만** | **배당 입금 15,000** | 구간 밖 | — | 배당 입금 15,000 |
| 월 배당 9,000(10/15, 재읽기 id) | — | — | — | 시세 300,000 · **배당 입금 9,000** | — |
합계는 모든 경우 Hero와 같음(합 불변). 태그 없는 9,000원 입금도 주·일에서 `기록 안 된 변화`로 가는 것은 4.79 이후 기존 동작(1만 미만 일반 기록 전체에 해당) — 이번 판정은 5.190이 약속한 배당 줄에 한정.

## 영향 범위
배당을 1만 미만으로 기록한 사용자의 주·일 탭 원인 표기만. 저장·동기화·스냅샷 변경 0, 합계·Hero 불변, 기록 손실 없음. 홈·월·연·AI 영향 없음.

## 수정 범위 제안 (risk:low, 표시 단계만)
- `computeAttributionView`가 D(`dividendInflowOf` 결과, 원)를 view에 함께 돌려주고, `mapWeekCauses`가 배당 줄을 Hero 항목이 아니라 D로 만든다: `dividend = round(D)`(≥ `WEEK_LINE_MIN`일 때), 순유입 줄에서는 같은 부호 한도 `min(dividend, max(0, 순유입 합))`만 빼고, 나머지는 기존 항등식(`unrecorded = deltaNet − 줄 합`)이 기록 안 된 변화에서 자동으로 줄인다. D ≥ 1만 경로는 지금 결과와 바이트 동일해야 함.
- 홈 `splitDividendItem` 1만 기준은 유지(의도).
- 테스트: `dividend-cause-5190.test.ts`에 위 A·B·C(9,000) 추가 — 주·일 `dividend: 9000`, A에서 unrecorded 0, B에서 순유입 3,000,000, 합 = deltaNet, D(15,000)·태그 없음 바이트 동일.
- 순유입 주·일 도움말(`WEEK_INCOME_HINT_WITH_DIVIDEND`)은 배당 줄 있을 때 기존 분기 그대로 따라감.

재현 테스트 사본: /tmp/claude-0/-home-user-vaultfolio/35b35548-5942-5886-b0bd-2d4a3cbe1dd9/scratchpad/zz-qa-small-dividend.test.ts (휘발 경로). 종료 방식: 브라우저·서버 미기동, 임시 워크트리 `git worktree remove`.
