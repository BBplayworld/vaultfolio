# 2026-12-08 D 코드 근거 (developer, main 09a1e39, 읽기만)

## 직전 CEO 후속 후보 검증
① runPull initAndSync 누락 — 실제 경로 없음(탈락 권고).
- cloud-sync-provider.tsx:317-332. commitPull(overwrite-guard.ts:230)·captureSnapshot(:66)·detectOverwrites(:121)는 전부 동기 순수 계산(Map·clone·문자열 비교), 외부 입력은 이미 pullAsset 반환 뒤 로컬 데이터라 throw 경로가 없다. showOverwriteToast(:276)는 sonner 호출+track뿐이라 예외 없음.
- 이론상 getAssetData()가 깨진 값을 주면 captureSnapshot에서 throw 가능하나 그 경우 pull 적용 단계에서 이미 실패한다. 수정하려면 try/finally 한 겹(약 5줄)이지만 근거 없는 방어 코드라 비추천.

② 업그레이드 첫 실행 마이그레이션 보관 [보기] 토스트 가림 — 실재(경미).
- asset-data-context.tsx:1299 migrateStorageKeys에서 보관 토스트(restore-entry-host.tsx:93, 고정 id, 8초, [보기])가 뜬 직후 :1365·:1376·:1384 initAndSync(localData)가 silent 없이 호출돼 환율·시세 결과 토스트를 쌓는다. runBootstrap 3곳 모두 옵션 없음.
- 수정: 3곳에 `{ silent: hasActionToast() }` (cloud-sync-provider.tsx:332와 같은 패턴). 약 3줄 + 테스트 1건, risk:low. 단 1회성(업그레이드 첫 실행)이라 영향 범위 좁음 — 다른 수정에 동승 권고.

③ 공유 받기 후 홈 증감 표시 — 실재 확인(#542 범위 밖), 크기 중.
- 숨김 판정은 보관 항목 reason `restore`·`import`만 본다(asset-storage.ts:214 REPLACE_REASONS). 공유 반영은 reason `share`(asset-data-context.tsx:1153 preserveLocalRawBeforeReplace("risk","share"))라 목록에서 빠져 replacedWithin(:229)이 false → 공유 받은 날 홈 증감·원인 줄이 '이전 내 기록 → 공유 자산' 차이를 매수·매도 변화처럼 보여 준다. 공유는 clearPhysicalAssets·replace:true로 통째 교체라 복원과 같은 성격.
- 수정: REPLACE_REASONS에 "share" 한 단어 추가가 핵심(1줄 + replaceDatesOf 단위 테스트). 단 보관본이 '같은 내용이라 쌓지 않음'(:1173)이면 날짜가 안 남는 구멍이 있다(복원 #542도 동일 한계). 동일 내용이면 증감 0이라 실해는 작음. 총 약 5줄+테스트, 저장 스키마 변경 0, risk:low(홈·성과·결산 증감 숨김 범위가 같이 넓어지는지 qa 확인 필요).

④ 복원 흐름 브라우저 '앞으로' 후 더보기 1칸 잔존 — 코드상 재현 근거 약함(보류 권고).
- restore-entry-host.tsx:37-55 rewind 후 navigate(home)가 pushState라 forward 기록이 잘리고, onRestorePop(:70-75)은 pushed===0이면 무시한다. '더보기 1칸'은 :34 주석의 의도된 설계(뒤로 1회=더보기)이고, '앞으로' 시 어긋나는 경로는 정적으로 찾지 못했다. 실기기 재현 없이 손대면 5.250 U-1(홈 도착 후 더보기 복귀) 회귀 위험. 재현 절차부터 qa에 받는 것이 선행.

## 추가 후보 (최대 1건)
- [중복·정리] cloud-sync-provider.tsx:445 연결 직후와 :332 pull 후, :542가 initAndSync를 각각 직접 호출하며 silent 판정이 제각각(:542는 무조건 비silent). :542(포그라운드 복귀 추정)가 보관·덮임 토스트 위에 시세 토스트를 얹을 수 있는지 확인 후 hasActionToast 공용 래퍼(`initAfterSync()`)로 묶는 안 — ②와 같은 PR에서 1곳에 정리하면 코드 줄이는 방향. 크기 약 10줄, 확인 필요(:542 맥락 미정독).

## 제안 묶음
②+③(+추가 후보)을 "토스트 가림·증감 귀속 정리" 1건으로: 총 약 10~15줄 + 테스트 3건, 스키마·저장 키·서버 전송 변경 0, risk:low. ①·④는 이슈화하지 않는다.
