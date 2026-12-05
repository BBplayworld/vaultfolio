# qa 코드 추적: 웰컴 가져오기(파일) → '기존 동기화 자산 연결'(connect) (2026-12-05, 코드 수정 0·동기화 0)

기준: origin/main 25f9e59를 `git show`로만 읽음. 약칭: PR=`src/lib/cloud-sync/cloud-sync-provider.tsx`, SC=`src/lib/cloud-sync/sync-client.ts`, AS=`src/lib/asset/asset-storage.ts`, CD=`src/app/(main)/_components/functions/cloud-sync/cloud-sync-connect-dialog.tsx`.

## 결론
- **클라우드가 이긴다(로컬 파일 데이터는 자산 단위로 완전 대체). 파일 내용이 클라우드를 덮는 경로는 없다.** 파일 나이(오래됨/최신)와 무관하게 동일하다. 버전·타임스탬프 비교가 없다.
- 손실은 로컬(가져온 파일) 쪽 자산뿐이고, 사용자는 파괴적 경고를 먼저 본다 → **FAIL 후보 아님(조건부)**. 단 아래 '남는 위험' 1건.

## 경로·규칙 (파일:줄)
| 단계 | 동작 | 근거 |
|---|---|---|
| 진입 | connect → `armWithPull(..., merge=false)` "새 금고 채택 — 원격으로 완전 대체" | PR:413-415, 주석 PR:386-387 |
| 기준 초기화 | 연결 직후 pull은 '덮어쓰기 확인 경로'로 보고 overwrite-guard 기준·목록 비움 → 덮임 알림·되돌리기 0 | PR:391-393 |
| pull | `pullAsset(aid, keys, {merge:false})` → `syncedIds=null` | SC:88 |
| 적용 | `applyImportedPayload(payload,{keepLocalSnapshots:true, syncedIds:null})`. syncedIds가 null이면 `reconcileAdditiveMerge` 미실행 → 로컬 자산·거래·대출 등 병합 0, `clearAssetData()` 후 원격 값 저장. `mergedAdditions=false` | AS:415(`if (syncedIds)`), AS:442; SC:110 |
| 스냅샷 | 일별·월별은 로컬(파일에서 온 것) ∪ 원격 병합. 로컬 전용 날짜·달은 보존, **같은 날짜·달은 원격 값이 이김** | AS:461-475, mergeDailySnapshots AS:387-399 |
| 연결 후 | 원격 version·syncedIds 기록 → armed → baseline 갱신 → `initAndSync` | SC:112-114, PR:398-403 |
| 연결 후 push | assetData 변경 시 2.5초 디바운스 push. 올라가는 내용 = 원격 자산 + (파일에서 온 로컬 전용 일별·월별 스냅샷 합집합). 자산 값은 원격 그대로 | PR:319-320 |
| 사용자에게 보이는 것 | 파일로 자산이 있으면(`hasAnyAssets`) 주황 경고 "연결 시 이 기기의 현재 자산이 삭제되고 클라우드 데이터로 대체됩니다" + 빨간 버튼 "기존 자산 덮어쓰고 연결하기". 성공 토스트 "이 기기가 연결되었습니다". 복구·되돌리기 수단 없음 | CD:82-83, CD:203-221, CD:130-134 |

## 파일 나이별
| | 파일이 클라우드보다 오래됨 | 파일이 클라우드보다 최신 |
|---|---|---|
| 자산·거래 | 원격 값으로 대체. 파일에만 있던 항목 삭제 | **동일**: 파일의 더 최신 항목이 로컬에서 삭제됨(클라우드 우선, 나이 비교 없음) |
| 일별·월별 | 같은 날짜 원격 우선, 파일 전용 과거 날짜는 보존 | 같은 날짜는 원격 우선(파일의 최신 값 소실), 파일 전용 최신 날짜는 보존되어 이후 push로 클라우드에 **추가**(덮임 아님) |
| 클라우드 데이터 손실 | 0 (connect는 pull 전용, 파일 자산이 push되지 않음) | 0 (동일) |
| 로컬(파일) 손실 | 자산 전량(경고 후 동의) | 자산 전량 — **더 최신인 파일이 버려지는 점이 사용자에게 안내되지 않는다**(경고는 나이를 구분하지 않음) |

## 남는 위험 (FAIL 후보 여부 판단)
1. 파일이 더 최신이어도 클라우드가 이김: 경고 문구가 '삭제됨'을 명시하므로 동의 후 손실이다. **데이터 손실 경로지만 확인창 있는 의도 동작 → 통과 가능**. 다만 최신 파일 소실은 되돌릴 수 없다(복구는 백업 파일 재가져오기뿐). C191 구분: overwrite-guard는 이 경로에서 꺼져 있다(PR:391-393) = 범위 밖이며, syncedIds 삭제 존중도 쓰이지 않는다(null) — 완전 대체다.
2. 웰컴 경로 한정: 웰컴은 자산 0 기기에만 보이므로, 가져오기 뒤 연결하려면 웰컴을 벗어난 상태(더보기 동기화)에서 이루어진다. 경고는 `hasAnyAssets` 기준이라 정상 표시된다. 텍스트 '기존 자산' 외에 '가져온 파일 내용'이 포함된다는 구분 없음(문구 한계, 손실 아님).
3. 파일에 스냅샷이 없으면(keepLocalSnapshots 폴백 AS:438·468) 연결 후 push에 문제 없음. 파일에 스냅샷이 있으면 로컬 전용 날짜가 클라우드에 추가 업로드되어 **다른 기기 차트에 파일의 과거 날짜가 섞인다**(자산 데이터 아닌 이력 합집합; 덮임·삭제 아님).
4. 같은 금고에 `unlock`(merge=true)이 아닌 `connect`를 쓰는 점은 PR:386-387이 의도로 명시. 연결 직후 pull 실패(401·404)는 `keysRef=null`·로컬 무변경으로 종료 → 로컬 보존(SC:5 clearAssetData 이전 반환; PR:395-397).

## vitest 커버
- 커버: `sync-overwrite.test.ts:97-100`(B가 merge:false pull, 기준만 잡음), `resync-sync.test.ts:124`, `physical-assets-paths.test.ts:70`, `broker-synced-5179.test.ts:274`(merge:false pull은 부분 사용).
- **미커버**: 가져온 파일(자산 있음) 상태에서 merge:false pull로 로컬 자산이 원격으로 완전 대체되고 파일 자산이 원격 push에 섞이지 않는 단언; 파일 전용 스냅샷 날짜가 연결 후 push에 합쳐지는 동작; `CD` 경고의 hasAssets 표시 렌더 테스트(확인 못 함, 추가 확인 필요).

## 판정
- connect 경로는 클라우드 데이터 손실 0. 로컬(파일) 손실은 경고·동의 후 의도된 동작 → **FAIL 후보 아님**. 5.219 가져오기 확인창과는 별개(5.219는 push 방향 보호, 본 건은 pull 방향).
- 권고(코드 수정 아님): 5.219 `import-sync-5219.test.ts`에 "가져온 파일 상태 → connect(merge:false) → 클라우드 자산 값 불변·파일 자산 미반영" 1건 추가.
