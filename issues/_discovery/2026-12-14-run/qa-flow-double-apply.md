# QA 결함 확인: 돈의 흐름 `반영` 이중 반영 의심 (운영 v5.257, main 6b449c4)

판정: **재현 안 됨** (실제 입력 경로 4종 모두 1회만 반영). 단, 코드에 재진입 가드가 없어 한 JS 태스크 안의 인위적 연속 click에서는 이중 반영·되돌리기 누락이 재현됨(사람 입력으로는 불가, 잠재 결함 수준).

## 1) 코드 경로
- flow-confirm-card.tsx `apply()`(146-152): 재진입 가드 없음. `onApply(items)` 호출만 한다. 버튼 `disabled`는 `!anyLive || anyError`뿐이라 반영 뒤에도 풀려 있다.
- holdings-resync-dialog.tsx `handleFlowApply`(549-562): 호출마다 `applyFlowItems(getAssetData(), ...)` + `saveData` 후 `undoRef.current.flow = r.created`로 덮어쓴다. 두 번 불리면 잔액·기록이 두 번 들어가고 첫 묶음 `created`가 사라져 되돌리기에서 빠진다(의심 내용과 일치).
- 그러나 첫 click 처리 끝에 `setFlowOpen(false)`가 이산 이벤트로 동기 flush되어 카드가 `inert`(flow-confirm-card.tsx 237)가 된다. 브라우저는 inert 하위로 가는 사용자 click을 막으므로 두 번째 사용자 click은 핸들러에 닿지 않는다. 이전 CEO 검토의 '접히며 inert' 판단은 사람 입력 기준으로 맞다.

## 2) 운영 재현 (새 빈 컨텍스트, 375px, 가상 현금 5,000,000원 + 가상 삼성전자 10주, /api/parse-screenshot 가상 응답 20주)
흐름: 업데이트 > 주식 > 스크린샷 가져오기 > 인식 > 미리보기 > 맞추기 > 돈의 흐름 `반영`. 좌표 기반 raw 입력(Playwright mouse·touchscreen)이라 actionability 대기 없이 두 번째 입력이 실제로 전달된다.

| 시도 | 반영 직후 현금 | 흐름 기록(cashTx) | 되돌리기 후 현금 / 기록 |
|---|---|---|---|
| 단일 click(기준) | 4,260,000 | 1 | 5,000,000 / 0 |
| dblclick | 4,260,000 | 1 | 5,000,000 / 0 |
| click 2회 지연 0ms(연속 await) | 4,260,000 | 1 | 5,000,000 / 0 |
| click 2회 지연 50ms | 4,260,000 | 1 | 5,000,000 / 0 |
| 터치 탭 2회(hasTouch) | 4,260,000 | 1 | 5,000,000 / 0 |
| (참고) 한 evaluate 안 `el.click()` 2회 동기 | 3,520,000 | 2 | 4,260,000 / 1 (첫 묶음 누락) |

- 5종 모두 기준과 동일(1회 반영, 되돌리기 정상, 카드 inert 확인). 마지막 행은 두 click 사이에 렌더가 없는 비현실 경로라 확정 근거로 쓰지 않는다. 프로그램 호출·확장프로그램 등 비사용자 경로에서만 가능.
- 이중 반영이 드러난 뒤 되돌리기는 마지막 묶음만 되돌려 첫 기록이 남는다 = 의심 중 "첫 묶음 제외" 부분은 가드 없는 경로에서 코드상 성립.

## 3) GA·콘솔
- C229 준수: addInitScript로 `ga-optout=1`, 첫 URL `/?ga-optout=1`. GA collect 요청 0건(전 시도). `gtag/js` 스크립트 로드 1건은 있었으나 collect 아님(프록시 403).
- 콘솔 오류: ERR_TUNNEL_CONNECTION_FAILED(프록시 차단된 외부 리소스) 1건뿐, 앱 오류 없음.
- 브라우저는 browser.close()로만 종료, 소스 수정 없음, 사용자 실데이터 미사용.

## 영향·권고
- 기존 사용자 영향: 현재 사람 입력으로는 없음. 조치 불필요 또는 낮은 우선순위.
- 방어적 개선 여지(선택, 요청 아님): `handleFlowApply` 진입 시 `flowOpen` 또는 ref 가드로 재진입 차단.
