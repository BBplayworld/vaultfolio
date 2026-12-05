# CEO 판정 — /api 503 시 "This page couldn't load" 크래시 (2026-12-06, 5.225 qa 발견)

## 판정: 운영 이상 빠른 경로 아님. 심각도 낮음(잠재 견고성 결함), risk:low. 5.226 즉시 착수 안 함 — 다음 열린 릴리스에 작은 수정 1건으로 동승

## 근거 (코드 grep, origin/main aa58118 — 결함 확정은 qa 몫)
- 재현 조건: `rehearsal/trial.js`가 모든 `/api/**`를 **503 + 본문 `{}`**(error 필드 없음)로 모의. 같은 리허설의 `run.js`는 503 + `{"error":"offline"}`로 모의했고 크래시 없이 72셀 점검 완료.
- 결함 의심: `src/contexts/asset-data-context.tsx` 환율 조회(약 587~593행)가 `res.ok`를 보지 않고 `data && !data.error`만 확인 → `{}`면 `updateExchangeRate("USD", undefined)` → `exchangeRates.USD`가 undefined → `exchangeRates.USD.toLocaleString()`(floating-add-button.tsx:404, tax-year-end-simulator.tsx:85)에서 TypeError. 같은 날짜로 `exchangeSyncDate`도 기록됨(재조회 차단, 새로고침 시 `parsed.USD || 1380`로 복구).
- 실제 운영 실패 경로는 이 조건에 거의 안 걸림: 서버 라우트 실패 응답은 모두 `{ error: "환율 조회 실패" }`(route.ts:74·96, `!data.error`로 걸러짐), 플랫폼 장애(HTML 5xx·네트워크 끊김)는 `res.json()` 예외 → catch. 시세(`fetchProfitRef`)는 `res.ok`를 확인. 즉 "시세 서버 장애 = 사용자 화면 전체 사망"이 아니라 "503인데 error 없는 JSON"이라는 모의 특유 조건에서만 재현될 가능성이 높음.
- 운영 이상 신호(사용자 보고·스모크 실패) 없음.

## 조치
1. qa 확인 요청(다음 실행): trial.js를 본문 `{"error":"x"}`(profit 포함 전 `/api/**`)와 HTML 503 두 가지로 다시 돌려 크래시가 없는지 확인 → 없으면 위 의심 확정, 있으면 다른 원인이라 이 판정을 다시 연다(그 경우 빠른 경로 재판정).
2. 수정 범위(다음 열린 릴리스에 동승, 단독 릴리스 만들지 않음): 환율 응답에서 `res.ok`와 `typeof data.USD === "number"`(JPY 동일)일 때만 반영. 표시부 `toLocaleString` 일괄 방어나 오류 경계 추가는 하지 않음(더 작게). 저장 스키마 변경 0, risk:low.
3. 테스트: 503 `{}`·200 `{}` 응답 시 환율 상태·localStorage 불변 단위 테스트 1건.
4. CHECKLIST 후보(qa 확정 후 CEO 추가): "외부 응답을 상태·저장에 반영하기 전 `res.ok`와 값 타입을 확인한다 — 503·빈 JSON 모의로 화면이 죽지 않는가."
