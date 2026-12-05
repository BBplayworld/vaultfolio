# A9 사전 측정 — 부동산 시세 순차 요청 (2026-12-05, 코드 수정 0)

대상: preview issue-5217 (HTTP 200, x-vercel-mitigated 없음). 부동산 관련 코드는 main과 동일 (`git diff origin/main...origin/issue-5.217 --name-only`에 부동산·API 파일 없음).

## 판정 표
| 항목 | 결과 | 근거 |
|---|---|---|
| 데모 데이터 부동산 건수 | 1건 (`demo_re_1`, 아파트) | `src/lib/preview/demo-data.json` realEstate 배열 |
| 2건 이상 상태 측정 가능 여부 | 불가 | 데모 1건. 체험·데모 모드는 `isBackgroundWorkBlocked()`(isTrialMode 포함)로 `/api/realestate` 자동 갱신 자체가 차단 |
| 데모 3회 실측: `/api/realestate` 요청 수 | 3회 모두 0건 | Playwright 375px, 데모 진입 후 부동산 탭 + 8초 대기 (요청 이벤트 감시) |
| 직렬 여부(코드) | 직렬 확정 | `asset-data-context.tsx` L1458~1549: 접속 시 1회 `for (const r of eligible)` 안에서 물건마다 `await fetch(resolve)` → `await fetch(estimate)` 순차. 물건 N건이면 요청 2N개 직렬 |
| 로딩 표시 | 없음 | 백그라운드 effect. 화면 스피너·스켈레톤 없고, 전체 완료 후 `setAssetData` 1회로 일괄 반영 (그 전까지 기존 저장값 표시) |
| 체감 지연(1초 이상) | 측정 불가, 구조상 영향 낮음 | 사용자를 막는 로딩이 아님(저장된 추정가를 먼저 표시, 갱신은 접속 1회 백그라운드). 지연은 "갱신값 반영 시점"만 늦춤 |

## 한계
- 실사용 2건 이상 시간은 운영 API 호출·사용자 자산 입력이 필요해 실측하지 않음(요청 최소 원칙, 실제 주소 입력 금지). 대략 요청 1건당 지연×2N (N=보유 부동산 수, 통상 1~3).

## 권고
종결 (p3 이슈 불필요). 사유: 데모·체험은 요청 0건, 실사용도 사용자가 기다리는 로딩이 없는 접속 시 1회 백그라운드 갱신이며 보유 건수가 적다. 재개 조건: 부동산 4건 이상 보유자 비중이 높다는 지표가 생기거나, 갱신 지연 불만이 접수될 때(그때 `Promise.all` 병렬화 + 건별 반영을 p3로).
