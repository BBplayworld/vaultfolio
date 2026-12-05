# D 발굴 11차 — planner-designer (2026-12-06, 운영 v5.233 main 2f82c4f, 열린 릴리스 없음)

근거: 대표 CSV `ga/2026-11-28_12-04-pages.csv`, `git show origin/main:` 코드(2f82c4f), plan-discovery-0100·2~5·8~10, ceo-d-2nd~10th, DECISIONS(1015~1111)·LEARNINGS·CHECKLIST C165·C195~C198. 운영 접속 0회.
범위: 10차까지 덜 다룬 **백업/복원·공유(받는 쪽)·동기화 안내 문구·접근성**. 처리분(5.217~5.235)과 폐기·보류(빠른 금액 28px, 320 범례, 서버 JPY 0, 12월 알림 '올해 결산', 웰컴·첫날·설치 카드·P2 재개 조건 미충족, 결산 팁 노출 11-06, 배당 확장, 내보내기)은 다시 올리지 않았다.
C196: 5.235 머지 완료(DECISIONS 1111). 열린 릴리스 0 → 새 버전 1개 기준.

## 요약
1. 1순위는 **백업 안 한 사용자에게 백업 안내가 거의 안 뜨는 문제**다. '자산 만든 지 7일'을 `assetData.lastUpdated`로 재는데, 이 값은 시세 자동 갱신 저장 때마다 지금 시각으로 바뀐다. 그래서 주 1회 이상 여는 주식·코인 보유자는 백업 이력이 없어도 안내를 못 본다. 5.220(저장 보호 거부 기기 안내 앞당김)도 같은 이유로 반쯤 무력화된다.
2. 2순위는 **공유 링크를 열면 이 기기 자산이 확인 없이 바뀌는 문제**다. 파일 가져오기는 5.219·5.220에서 확인창을 붙였지만, 공유 링크 받기 경로에는 확인이 없다. 동기화가 켜져 있으면 다른 기기에도 그대로 올라간다.
3. 3순위(p3)는 **동기화 창의 '네이티브 앱' 문구**다. 네이티브 앱은 없다. 같은 코드를 이 카드만 '연동 코드'라고 부른다.
4. 묶음안: 새 버전 1개 = A + B + C, 커밋 3개, 파일 겹침 0. A·B는 risk:medium, C는 low.

## 후보 (순위순)
| # | 후보·type | 누구의 어떤 문제·근거(코드 원문) | 사용처 수(C195·C197) | 알려진 한계·반려 대조 | 성공 지표·GA | 규모·파일 | risk |
|---|---|---|---|---|---|---|---|
| A | **백업 안내 유예 기준 고치기**(bug, p2) | 백업한 적 없는 주식·코인 보유자. 판정은 `const since = Date.now() - new Date(opts.assetLastUpdated).getTime();`(`backup-status.ts:119`)이고, 주석은 `이력이 없으면 자산 생성 후 7일 유예`(100행)·`자산을 만든 지 얼마나 됐는지로 판단`(117행)이다. 하지만 호출부는 `assetLastUpdated: assetData.lastUpdated`(`home-tip.ts:47`)를 넘긴다. 이 값은 `validated.lastUpdated = new Date().toISOString();`(`asset-storage.ts:180`)으로 저장할 때마다 바뀐다. 시세 동기화도 `saveAssetDataNotify(current);`(`asset-data-context.tsx:740` 주식, 800 코인)로 저장한다. 결과적으로 '마지막으로 연 뒤 7일'이 되어, 7일 안에 다시 여는 사람은 `아직 백업한 적이 없어요` 팁을 받지 못한다. 저장 보호 거부 기기(유예 1일)도 하루 두 번 열면 받지 못한다 | `shouldShowBackupNudge` 운영 호출 1곳(`home-tip.ts:47`). 테스트: `persist-denied-5220.test.ts`는 `assetLastUpdated`를 직접 넣어(28·77·78행) 저장 경로를 거치지 않는다. `home-tip.test`·`home-tip-due.test`·`quality-batch-115.test`는 함수를 mock한다. 같은 인자를 `shouldShowRefreshNudge`(home-tip.ts:75)도 쓰지만 범위에서 뺀다(아래) | 백업 이력이 **있는** 사용자(30일 경과)는 정상이다. LEARNINGS 10-29 #45('백업 iOS 신뢰')는 내보내기 저장 방식에 대한 반려이고 안내 판정과는 다르다. 다만 '내부 신뢰성 소규모 버그'라는 지적에는 해당할 수 있어 CEO가 판단한다. 우선순위(백업 > 세금 > 결산)는 #4.36·#51에서 정했고 바꾸지 않는다 | CSV `홈 팁 보임·백업` 3기기(데스크탑 2·모바일 1). 백업 전환 이벤트는 7일 0건(biz-discovery-6). 다음 CSV에서 '보임·백업' 기기 수와 백업 이벤트 ≥1을 본다. 5.220의 '저장 보호·거부' 3기기 판독도 이 수정이 있어야 가능하다 | 2파일 + 테스트 | **medium**(기본안 ②) / low(축소안 ①) |
| B | **공유 링크 받기 전 확인창**(bug·데이터 안전, p2) | 브라우저에 자산이 있는 사용자가 간편 공유·1회용 링크를 연 경우(자기 링크 시험, 가족이 보낸 링크). 진입 분기는 `if (shareTokenRaw && isStandaloneDisplay() && hasLocalAssets) {`(`asset-data-context.tsx:1329`) 한 가지뿐이다. 즉 설치 앱만 무시하고, 브라우저는 `processShareToken` → `applySharedData`로 바로 간다. 여기서 `clearPhysicalAssets(); // 공유 반영은 교체 의미`(1144행), `saveAssetDataNotify(data);`(1146행), 일별·월별 기록 덮어쓰기(1149·1150행)가 일어나고, `notifyAssetUserEdit(); // … 동기화 push 트리거`(1156행)가 이어진다. PIN 창 문구는 `이 데이터는 PIN 번호로 보호되어 있습니다.`(2142행)뿐이고 교체된다는 말이 없다. 앱이 열린 상태에서 링크를 열면 hashchange 경로(1205행)도 같다 | 교체 진입 2곳(초기 1342행, hashchange 1207행) + PWA 코드 붙여넣기(`importSharedByCode`, pwa-connect-prompt는 자산 0일 때만 보이므로 제외). 재사용 대상: `requestImport`·`ImportConfirmHost`(5.219·5.220) | 반려 0. #57 cto(10-31) '기존 자산 있을 때 먼저 백업'은 가족 금고 보류와 함께 미구현. ceo-d-2050 B1은 공유 토큰 '깨진 연도' 폐기 건이라 다른 문제다. 설치 앱 무시 규칙(1329행)은 유지 | GA 공유 행 7일 0건 → 빈도는 낮다. 대신 한 번 일어나면 되돌릴 수 없다(서버 이전 버전 없음, DECISIONS 1067과 같은 구조). 지표: qa 재현 경로에서 취소 시 저장·push 0, 1회용 토큰 미소비 | context 1파일 + 확인창 문구 분기 | **medium**(공유 수신·복원 경로, ceo-d-2050 기준) |
| C | **동기화 창 '네이티브 앱' 문구 정정**(문구·사실, p3) | 동기화 사용자. 카드 제목 `PWA/네이티브 앱 연동 코드`(`cloud-sync-menu-entry.tsx:307`), 본문 `PWA 앱이나 네이티브 앱 최초 설치 시 (또는 초기화 후) 아래의 동기화 코드를 붙여넣어 자산을 즉시 복원하고 연동할 수 있습니다.`(310행). package.json에 네이티브 래퍼(capacitor 등)가 없다. LEARNINGS '실제와 다른 기능 설명 금지'에 해당한다 | '연동 코드' 1곳 vs '동기화 코드' 21곳(6파일: connect-dialog 8·menu-entry 4·pwa-connect-prompt 4·guide-illustrations 2·install-flow 2·install-guide-content 1) | 반려 0. 보안 문장(`SYNC_MENU_SECURITY_DESC`, 158행)은 건드리지 않는다(C26 대상 0) | 문구↔실제 대조 불일치 0 | 1파일 2줄 | low |

**C198 전후 대조(C)** — 다음 행동 '앱을 처음 열 때 이 코드를 붙여넣기'는 그대로 남긴다.
| | 전 | 후(제안, ui 확정) |
|---|---|---|
| 제목 | PWA/네이티브 앱 연동 코드 | 동기화 코드 |
| 본문 | PWA 앱이나 네이티브 앱 최초 설치 시 (또는 초기화 후) 아래의 동기화 코드를 붙여넣어 자산을 즉시 복원하고 연동할 수 있습니다. | 홈 화면에 추가한 앱을 처음 열 때(또는 초기화 후) 이 코드를 붙여넣으면 자산을 가져와 동기화를 이어 가요. |
'홈 화면에 추가한 앱'은 기존 문구(`notify-section.tsx` `홈 화면에 추가한 앱에서 쓸 수 있어요`)를 재사용한 것이다. 붙여넣는 곳(`pwa-connect-prompt.tsx` 제목 `웹에서 쓰던 자산이 있나요?`·버튼 `코드 붙여넣기`)과 복사 토스트는 diff 0이다.

## A 해법 (CEO 선택)
- **② 기본안(medium)**: 기존 기기 로컬 메타 키(`STORAGE_KEYS.backup`)에 `graceStartAt` 필드 1개를 둔다. 백업 이력이 없고 자산이 있을 때 이 필드가 없으면 지금 시각을 1회 기록하고, 유예는 이 시각부터 센다. 파일 가져오기에 성공하면 다시 기록한다(새 기기 복원 직후 '백업한 적 없음' 즉시 노출 방지). 5.220 `persistDenied`와 같은 형태다. 새 저장 키 0, 동기화·백업 payload 제외(파일 주석 4~5행 원칙), 구버전은 모르는 필드를 무시하고 `writeBackupMeta`의 spread로 보존한다 → 롤백 안전.
- **① 축소안(low)**: 저장 0. 유예 시작을 자산 id 등록일 최솟값(`assetIdRegisteredDate`, settlement.ts:92 재사용)으로 둔다. id를 못 읽으면 현행(lastUpdated)으로 폴백한다. 한계: 백업 파일을 복원한 새 기기에서는 옛 id 때문에 바로 '아직 백업한 적이 없어요'가 뜬다.
- 공통: 배포 후 기존 미백업 사용자는 ②에서 7일 뒤(거부 기기 1일 뒤)에 처음 보게 된다. 결산 창(12/28~) 첫날 몰림을 피하려면 **머지 ≤12/18**이 좋다. 노출은 이미 하루 1회(`markNudgeShown`)이므로 결산 팁은 그날 두 번째 홈부터 그대로 보인다. 결산 팁 노출 규칙(11-06)은 diff 0이다.
- 재현(C165): node vitest에서 localStorage stub → `saveAssetData`로 저장(lastUpdated 갱신 경로) → `getAssetData()` → `pickHomeTip`으로 이어 간다. 백업 이력 없음·자산 30일 전 등록·마지막 저장 1시간 전일 때 main은 backup이 아니다(실패) → 수정 후 backup.

## 확인했으나 과제 아님
- **자산 최신화 팁도 같은 `lastUpdated` 유예를 쓴다**(home-tip.ts:75, asset-refresh-status.ts:112). 이것까지 고치면 '경과일만으로 갱신 요구' 팁이 늘어난다(LEARNINGS 2026-08 알림 교훈). 그래서 A 범위에서 뺀다.
- **확대(핀치 줌) 막힘**: `userScalable: false, maximumScale: 1`(`src/app/layout.tsx:15-16`)은 WCAG 1.4.4에 걸린다. 그러나 이 두 줄을 지우면 iOS에서 16px 미만 입력란에 포커스할 때 화면이 확대된다. 한 줄 grep만으로도 `text-sm` 입력 7곳(loan-input 2·stock-trades-view 2·crypto·physical·real-estate)이 있고, 여러 줄 JSX(`pwa-connect-prompt` 코드 입력 등)는 더 있다. 효과(안드로이드 확대) 대비 회귀가 커서 올리지 않는다. 다시 판단할 조건은 '입력란 전부 16px 정리' 과제가 생길 때다.
- **PWA 첫 실행 '처음 사용해요 (빈 상태로 시작)' 버튼 히트 약 20px**(`pwa-connect-prompt.tsx` 마지막 button, `text-sm`만, min-h 없음): 첫 실행 영역이라 ceo-d-2115 ④(웰컴·첫날 재개 조건) 경계에 있다. B나 C를 할 때 ui가 동승 여부를 1줄로 정한다.
- **더보기·동기화의 '-습니다' 말투**(tool-menu 235 `아직 백업하지 않았습니다` 등 수십 곳): 보안 문구가 섞여 있어 C198·C26 대조 비용이 크다. 전수 통일은 별도 과제로 남긴다.
- 파일 가져오기 오파일 방어: `realEstate·stocks·crypto·lastUpdated`가 필수라(`types/asset.ts:188-201`) 아무 JSON이나 넣으면 실패하고 기존 데이터는 지워지지 않는다. 결함이 아니다.

## 1순위 추천: A (B·C 동승)
- **왜 지금**: 1월 결산 창에는 1년치 기록이 가장 소중해지는데, 그 기록이 브라우저 저장소 한 곳에만 있다. 5.220이 '저장 보호 거부 기기 안내'를 넣었지만 판정 입력이 잘못돼 다음 CSV로 판독할 수 없다. B는 5.219·5.220에서 파일 경로에 붙인 확인창의 남은 짝이다.
- **수용 기준(qa)**: A — 위 vitest가 main에서 실패하고 수정 후 통과한다. 백업 이력이 있는 경우는 diff 0이다. 체험 모드·동기화 연결 시 미노출 diff 0. ②면 구버전 메타·필드 없음·가져오기 직후 3상태와 롤백(구버전이 필드 보존)을 확인한다. B — 자산 있는 브라우저 × (간편 공유·1회용) × (확인·취소)에서 취소 시 assetData·스냅샷·실물·push diff 0, 1회용 토큰은 확인 전 GET 0. 자산 0·설치 앱 분기는 diff 0. 재현이 0이면 B는 종결한다. C — 문구 2줄 외 DOM diff 0.
- **순서**: B는 qa가 preview에서 C165 UI 재현 1건을 먼저 한다(node에서는 context 재현이 불가하다, 10차 C 교훈). developer 커밋 A → B → C(각 첫 변경은 main에서 실패하는 테스트, B는 순수 분기 함수 추출 후 테스트) → ui-review(B 확인창·C 카드, 375·320) → qa → CEO. 목표는 ≤12/18 머지다. 컷 순서는 C → B이고 A는 유지한다.
