# qa 코드 추적: 오래된 백업 가져오기(A) → push → 기기 B (2026-12-05, 코드 수정 0·동기화 연결 0)

기준: origin/main 25f9e59를 `git show`로만 읽음. 약칭: UAI=`src/hooks/use-asset-import.ts`, AS=`src/lib/asset/asset-storage.ts`, PR=`src/lib/cloud-sync/cloud-sync-provider.tsx`, SC=`src/lib/cloud-sync/sync-client.ts`, OG=`src/lib/cloud-sync/overwrite-guard.ts`, CS=`src/lib/cache-storage.ts`.

## 공통 사실(A 쪽)
- 가져오기는 교체. `applyImportedPayload(parsed)`는 syncedIds 없이 호출 → 병합 0, `clearAssetData()` 후 파일 값으로 저장(AS:442-445). 파일에 스냅샷이 없으면 로컬 일별·월별도 비워진다. keepLocalSnapshots=false라 폴백 없음(AS:438,460-468).
- 확인창 없음. 즉시 `notifyAssetUserEdit()`로 push 트리거(UAI:33). 되돌리기 없음. A의 overwrite-guard는 가져오기를 '내 편집'으로 알리지 않는다.
- 서버는 금고당 봉투 1개만 보관한다. 이력·이전 버전은 없고 baseVersion이 같으면 통째로 교체한다(CS:463-480, route.ts:122-133). push가 성공하면 클라우드의 최신 기록은 파일 기준으로 영구 대체된다.
- A의 version이 서버와 같을 때만 push가 성공한다. 어긋나면 409 → force pull(PR:242-250). 이때 A의 가져오기는 원격 항목이 되살아나 부분 무효가 된다. B에는 영향 없음(참고).
- 자산 데이터는 암호화 payload로만 나간다. 평문 자산 값 전송 0.

## B 3경우 (A push 성공 후, B가 version 확인 시점에 pull)
| | (a) B 편집 없음 | (b) B가 같은 실행 안에서 편집 | (c) B가 오프라인에서 편집 |
|---|---|---|---|
| 진입 | 폴링·포커스 `autoPullIfNewer`: remote>local이면 `runPull(true)` (PR:326-338) | 편집 10초(HOLD) 이내면 pull 보류(PR:334). push는 2.5초 디바운스 뒤 baseVersion 구버전 → 409 → `runPush` conflict 분기 `autoPullRef({force:true})`(PR:242-250). 보류 풀린 폴링 pull도 동일 | 오프라인 중엔 push·pull 실패, 편집은 `userEditRef`에 남음. 복귀 후 (b)와 같은 conflict→force pull. 앱을 닫았다 열면 baseline이 사라진 상태 = (c2) |
| B 데이터 결과 | `pullAsset(merge=true)`: 파일에 없는 B 항목 중 B의 syncedIds에 있던 것은 '원격 삭제'로 존중되어 **삭제**(AS:283). 값은 원격(파일) 우선. 일별·월별은 B 로컬 전용 날짜 보존, 같은 날짜는 파일 값이 이김(AS:387-399). 닉네임·종가기준은 파일 값 | 같은 병합. B가 이번 실행에서 **새로 추가한 항목**(syncedIds 밖)은 보존되고 `mergedAdditions`로 즉시 재-push(PR:308). B가 **고친 기존 항목**은 파일 값으로 덮이고, B가 지운 항목은 파일에 있으면 부활 | (c1) 같은 실행이면 (b)와 동일. (c2) 재시작 후: 새 항목만 보존, 고친 항목·삭제는 파일 값으로 덮이고 알림·되돌리기 없음(sync-overwrite.test "재시작 후(기준 없음) 알림 0"이 이 동작을 고정) |
| 사용자에게 보이는 것 | 토스트 "다른 기기의 변경을 반영했습니다."만(PR:302-304). 없어진 항목 목록·이유 없음 | 덮인 건수가 있으면 토스트 "다른 기기 변경을 반영했어요 / 이 기기에서 고친 N건이 바뀌었어요 … 되돌릴 수 있어요"(PR:259-267) + '확인하기'. 토스트는 B가 직접 고친 건만 센다 | (c1) (b)와 같음. (c2) 일반 반영 토스트만 |
| 되돌리기 범위 | **없음**. OG는 '내가 바꾼 것(baseline 대비)'만 추적. B가 안 건드린 항목의 원격 삭제는 감지 대상이 아님(OG:119-123) | B가 고친 항목만 `applyRevert`→저장→push(PR:449-462). 되돌리면 B 값이 클라우드로 올라가 A에도 퍼진다. **A가 지운 B의 미편집 항목은 복구 안 됨** | (c1) (b)와 같음. (c2) 없음 |
| 데이터 손실 | **있음(FAIL 후보)**: B가 최근에 쌓은 항목·거래·일별 기록 중 파일에 없고 이미 동기화됐던 것이 B에서 조용히 삭제된다. 클라우드와 A에도 이미 없다. 남는 복구는 별도 백업 파일뿐 | **있음(FAIL 후보)**: 위와 같음. 되돌리기는 B가 고친 항목만 구한다. 덮인 같은 날짜 일별 스냅샷 값도 복구 대상 아님 | **있음(FAIL 후보)**: (c2)는 고친 값·삭제 취소까지 무고지 소실. (c1)도 위 (b)와 같은 손실 |
| 기존 vitest 커버 | **미커버**(가져오기 → push → B pull 시나리오 없음). 부분 커버: `asset-storage-merge.test.ts` "기준점에 있던 항목이 원격에서 사라졌으면 삭제로 존중(P0)", `daily-sync-merge.test.ts` "같은 날짜는 수신값" | 부분 커버: `sync-overwrite.test.ts` 재현 4케이스·되돌리기 R1~R3·"되돌리기 push가 409면…"(편집은 `saveAssetData`로 모사, 가져오기 아님). **가져오기 기원 시나리오는 미커버** | 부분 커버: `sync-overwrite.test.ts` "오프라인 복귀(같은 실행)"·"재시작 후 알림 0". `conflictThenPull` 헬퍼. 가져오기 기원은 **미커버**. runPush conflict 분기 자체(PR:242)는 provider 렌더 테스트 **미커버**(테스트가 호출 순서만 모사) |

## 판정
- **FAIL 후보 (데이터 손실 가능 경로)**: 위 표 (a)(b)(c) 전부. 공통 원인: 가져오기는 '전체 교체'이고 서버에 이전 버전이 없으며, B의 pull은 syncedIds 기준 삭제 존중이라 B가 직접 편집하지 않은 항목의 소실은 알림·되돌리기 대상 밖이다. 설계 의도(CEO 판정 ③)지만 이 설계에 맞는 확인 UX·복구 수단이 없다. 이 판정을 '미확정 설계 한계'로 넘기지 않고 FAIL 후보로 남긴다. 확정은 재현 테스트 후 결함 확인 절에서 한다.
- 가장 안전한 절충 경로: B가 동기화된 최신 상태이고 B에도 편집이 있는 (b)가 가장 낫다. (a) 조용한 삭제와 (c2)가 가장 나쁘다.
- 함께 본 위험 2건: ① A에서 파일에 스냅샷이 없으면 A의 일별·월별 이력이 비워진 채 push된다. B는 keepLocalSnapshots로 지킨다(AS:438,468). ② 파일에 스냅샷이 있으면 겹치는 날짜는 파일 값이 B의 같은 날짜 값을 덮는다(AS:392-399). 둘 다 가져오기 기원 테스트는 **미커버**.
- 해당 없음(확인): 네트워크로 자산 평문 전송 0, 저장 스키마·키 변경 0(읽기 전용 추적).

## 후속 권고(코드 수정 아님, qa 재현 제안)
1. vitest 1건: `sync-overwrite.test.ts` 헬퍼에 `applyImportedPayload`(keepLocalSnapshots=false)로 A를 오래된 payload로 교체 → push → B pull을 (a)(b)(c1)(c2) 4가지로 추가하고, B 미편집 항목 소실·알림 0을 현행 고정. 이게 5.2xx 저장 보호 묶음 판정(12-17 이후)의 재현 근거가 된다.
2. 가져오기 push 동작을 바꾸는 순간 risk:high(CEO 판정 유지).
