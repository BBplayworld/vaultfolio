# QA — /api 장애 크래시 재현 (2026-12-06, 코드 변경 0)

환경: origin/main 48ab6f6, `next build --webpack` → `next start -p 3370`, Playwright 375px, 시계 2026-12-20 KST 고정, route 모의. 스크립트는 scratchpad(`/tmp/claude-0/w/t.js`, 비영구). 스크린샷: `qa-api503-crash.jpg`.
상태: real-krw(KRW 2자산, USD 없음) / real-usd(데모 payload, USD 종목 포함) / trial(?trial=1).

## 결과표 (크래시 = "This page couldn't load")
| 경우 | 환율 API 응답 | 시세 API 응답 | real-krw | real-usd | 체험 |
|---|---|---|---|---|---|
| ① 503 + {"error":"x"} | 503 json error | 동일 | 정상 | 정상 | 정상 |
| ② 503 HTML | 503 html | `{}`(홈 외 호출 없음) | 정상 | 정상 | 정상 |
| ③ 네트워크 abort | abort | - | 정상 | 정상 | 정상 |
| ④ 200 + {} | 200 `{}` | - | **크래시(홈 로드 직후)** | **크래시** | 정상(환율 조회 안 함) |
| ④' 503 + {} (trial.js 조건) | 503 `{}` | - | **크래시** | **크래시** | 정상 |
| ⑤a 환율만 실패(error json 503), 시세 `{}` | 503 error | 200 `{}` | 정상 | 정상 | 정상 |
| ⑤b 시세만 실패(503 error), 환율 정상 | 200 정상 | 503 error | 정상 | 정상 | 정상 |

- 크래시 시 홈 자체가 죽음(FAB·자산 변화·세금 화면 모두 진입 불가). 환율 표시부와 무관하게 USD 없는 사용자도 동일 → USD 자산 유무 무관.
- 콘솔 스택: `TypeError: Cannot read properties of undefined (reading 'toLocaleString')` at 홈 page 청크(minified, 소스 매핑 없음). 소스상 호출 지점: `floating-add-button.tsx:404`(`exchangeRates.USD.toLocaleString()`), `tax-year-end-simulator.tsx:85`. 홈 렌더에서 즉시 발생하므로 FAB 패널 마운트가 원인 지점.
- localStorage 오염: `secretasset_exchange_rate={"JPY":930}`(USD 없음) + `exchange_last_sync_date=오늘` + history `{"JPY":930}`. 재조회 차단됨.
- 새로고침: 같은 mock 유지 상태에서도 복구됨(`parsed.USD || 1380`, asset-data-context.tsx:577). 즉 1회성 크래시 + 이후 환율 1380 대체값(실제 환율과 어긋난 채 그날 유지, 조용한 오표시).

## 원인 위치
`src/contexts/asset-data-context.tsx` syncTodayExchangeRate(~587-593): `res.ok` 미확인 + `data && !data.error`만 검사 → `{}`면 `updateExchangeRate("USD", undefined, ...)`(548-560)가 `{...prev, USD: undefined}`를 state·localStorage에 반영. `updateExchangeRate`에 값 검증 없음.

## 서버 라우트 실패 본문 (코드 확인)
`src/app/api/finance/route.ts` 환율 실패: 74행 503 `{error:"환율 조회 실패"}`, 96행 500 `{error:"환율 조회 실패"}`, 잘못된 요청 400/240행도 모두 `error` 필드 포함 → ①형으로 걸러져 안전(위 표 ① 정상). 앱 라우트가 `{}`를 돌려주는 경로는 확인되지 않음.

## 현실 가능성
- ①②③ 현실 가능(앱 라우트 실패·플랫폼 5xx HTML·오프라인) → 크래시 없음, 확인 완료.
- ④(200+{}, 503+{})는 앱 라우트가 만들지 않음. 남는 현실 경로: 중간 프록시·CDN·통신사 캐시·확장 프로그램이 빈 JSON을 주는 극히 드문 경우, 또는 향후 라우트 변경/KIS 응답이 USD 없는 200을 반환하도록 코드가 바뀌는 경우(라우트가 USD 필드 없이 error 없이 성공 반환하는 분기는 이번 확인 범위에서 못 찾음).
- 결론: CEO 판정(모의 특유 조건) 확정. 현실 경로 크래시 0건.

## 판정
결함 확정(잠재 견고성, 모의 조건 한정). 영향: 현재 기존 사용자 영향 사례 없음. 심각도 제안: 낮음(risk:low), 다음 릴리스 동승. 수정안은 CEO 판정 §조치 2(`res.ok` + `typeof data.USD==="number"` 검사)와 일치, 추가로 `updateExchangeRate` 입구에서 비유한수 거부하면 localStorage 오염까지 차단.
