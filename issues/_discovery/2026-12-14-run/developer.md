# developer 코드 관점 후보 (2026-12-14, 운영 v5.257 main 6b449c4, 읽기 전용)
범위: flow-record, resync, 스크린샷 맞추기, sold-out. 수정 0. 아래는 코드 읽기 근거이며 재현은 하지 않았다(qa 확인 필요 표시).

## 후보
1. **[의심·데이터 중복] 돈의 흐름 `반영` 이중 실행 가드 없음 — p1 후보, qa 재현 필요**
   - 근거: `holdings-resync-dialog.tsx:549-562` handleFlowApply는 호출마다 `getAssetData()`를 새로 읽고 `applyFlowItems`(flow-record.ts:346-399)로 새 stamp 기록을 만든다. `flow-confirm-card.tsx:146-152` apply·버튼(237)에 진행 중 플래그가 없고 닫힘은 `setFlowOpen(false)`(state 반영 후)뿐이다.
   - 영향: 빠른 더블탭이 `saveData`가 동기 반영되는 경로면 출금·입금·대출 기록과 잔액이 2배로 들어간다. `undoRef.current.flow = r.created`(556)가 덮어써져 첫 묶음은 되돌리기 대상에서 빠진다(수동 삭제만 가능). 현금·대출 잔액에만 영향, 서버 전송 변화 0.
   - 줄이는 방법: 반영 직후 ref 플래그 1개 또는 `flow.applied` 가드, vitest로 `handleFlowApply` 2회 호출 재현.
2. **[정리·오탐 표시] 거래 삭제 확인창의 flow 한 줄 판정이 날짜+이름 접두 일치 휴리스틱**
   - 근거: `flow-record.ts:199-204` flowNoteApplies — 같은 날 `trade.name`으로 시작하는 flow 기록이면 참(이름 "삼성"이 "삼성전자"에도 일치, 같은 종목 같은 날 다건 구분 불가).
   - 영향: 안내 한 줄이 틀리게 뜨거나 안 뜸. 데이터는 그대로(표시만). 짝 id(`linkedTradeIdOf`)처럼 id 기반 연결이 없어 구조적 한계. 우선순위 낮음(p3).
3. **[조용한 실패 위험·낮음] 되돌리기 항목 일치 판정이 JSON.stringify 키 순서에 의존**
   - 근거: `flow-record.ts:405` sameRec, 423·431. 그 사이 동기화 병합·zod 파싱·복원으로 키 순서가 바뀐 기록은 "직접 고친 항목"으로 skipped 처리되어(안전 방향) 잔액·기록이 되돌려지지 않는다.
   - 영향: 데이터 손실 아님, 되돌리기가 부분 적용되며 문구가 "직접 고친"으로 오해를 준다. 키 정렬 비교 또는 필드 비교로 교체하면 1곳 수정. 재현 확인 후 p3.
4. **[기술 부채] `holdings-resync-dialog.tsx` 1649줄(스크린샷 폴더 최대, 다음이 stock-screenshot-import 755줄)**
   - 근거: 업로드·미리보기·적용·되돌리기·흐름 카드·대조·GA가 한 컴포넌트(상태 `undoRef`·`flow`·`reconcile` 등). 5.255·5.256·5.257이 연속으로 이 파일을 건드림.
   - 영향: 다음 변경마다 회귀 위험. 정리(훅 분리: apply/undo/flow)는 동작 변경 0이어야 하며 신규 기능과 동승하지 말고 단독 p3.

## 확인했으나 이상 없음
- sold-out.ts: 판정이 `sameQty(1e-6)` 하나로 통일, 상장폐지·거래정지는 제외, 저장값 불변(visibleSubItems는 표시만, 수정·삭제는 groupItems 사용). 칩 키(`ticker:category`)와 목록 키(전체 탭은 `t:ticker`)가 달라도 칩 용도라 문제 없음.
- flow-record: 부족분 입금→buildLink 가드 순서, 가드 실패 시 data 미적용(원자적), 매도 후 상환 검증(129-131), batch 매도 선적용(189) 정상. KRW 외 환산은 estimate에만 쓰이고 금액은 사용자 확인 후 반영.
- 주석 오탈자 소견: sold-out.ts 1행 "5.258"(운영은 5.257, 5.258 릴리스 작업 중 문구면 무시).
