# developer 후보 (D 자율 과제 발굴, 2026-12-25, main 8ba690ab v5.270)

코드 수정 없음. 읽기·grep 근거만. 후보 3건(우선순위 순).

## 1. 시세 사슬 단축 — 중형 포트폴리오 8~24s (성능·안정성)
- 근거 경로: `src/contexts/asset-data-context.tsx`
  - L586 `INITIAL_SYNC_DELAY_MS = 1_000`, L719-720 `BATCH_SIZE = 3`·`BATCH_DELAY_MS = 1000`, L738-744 배치 루프(배치 사이 sleep), L777-783 outdated 재조회도 같은 배치·sleep, L846 코인 `Math.random() * 5000` 지터. 끝에 saveSnapshots.
- 재현: 종목 15개+코인 2개 fixture에서 정착 7.8s~10.5s 초과(5.272 실측), 40종목 ≈ 20s. 종목 수에 선형(배치 3 + 1s).
- 영향: 시세 갱신 중 굴림·번쩍임 창이 길어지고(ROLL_MAX_WAIT 4s 초과분은 다음 굴림), 스냅샷 저장·동기화 트리거가 늦어져 앱 종료 시 유실 가능. 모션 보정(5.272)이 증상을 가렸을 뿐 원인은 사슬 길이.
- 제안 범위: 배치 크기/지연 조정 또는 마지막 배치 뒤 sleep 생략, 코인 지터 상한 축소(5s→1~2s), 서버 레이트리밋(API 한도) 확인 선행. 저장 키 +0, 서버 전송 값 불변(티커만). risk:medium(API 호출 빈도 영향) — 배치 동시성 상향은 서버 한도 확인 전 금지.

## 2. 1/1 연말·연초 경계 점검 + 시장 역사 연간 갱신(런북 2027-01 첫 주)
- 근거 경로:
  - `src/lib/report/year-settlement.ts` `resolveYearTarget`: 1/1~1/10에 직전 해 `yearlyNetAssets` 항목이 있어야 닫힌 결산. 직전 해 항목이 없는 기기는 올해(항목 없으면 null)로 떨어져 블록이 사라짐.
  - `src/lib/report/settlement.ts` `pickSettlementMonth`(1~10일, 전월 기준일 ≥21일일 때만 전월 결산), `pruneMonthlySnapshots`(현재월−12 유지, 5.2xx 수정분).
  - `src/lib/cloud-sync/overwrite-guard.ts` L68 `new Date().getFullYear()`(기기 로컬 시각, KST 아님), `asset-data-context.tsx` L1411(원타임 마이그레이션, 로컬 연도)·`asset-storage.ts` L1916(`parseInt(f[0]) || new Date().getFullYear()`). 다른 곳은 `kstTodayString`/KST 오프셋을 쓰므로 해외·UTC 기기에서 12/31~1/1 사이 연도 판정이 KST와 하루 어긋날 수 있음.
  - `docs/ops/market-history-refresh.md` 1~12단계: Damodaran csv +1행, Fed H.15(DDP 2027-03-31 종료 — 대체 경로 미정), BLS 2025 빈 셀 점검, 가이드 정적 문자열(`guide-copy.ts` `monthly-buying`·`yield-spread-years`), EXKOUS 갱신.
- 재현(점검형): 기기 시계를 2027-01-01 KST로 두고 (a) 직전 해 yearly 항목 없는 데이터 (b) 12월 스냅샷 date가 21일 이전인 데이터 (c) UTC-8 시간대 12/31 16:00 UTC 케이스로 홈·성적표 연 탭·결산 카드 확인.
- 영향: 1/1 결산이 첫 노출되는 날 빈 화면/문구 불일치 위험, 런북 미이행 시 가이드 수치 한 해 낡음. 사전 점검 이슈 1건 + 런북 이행 1건으로 분리 권고. 로컬 연도 3곳은 KST 일원화 여부를 ceo 판단(저장 포맷 변경 없음, risk:low~medium).

## 3. 5.271~5.272 잔재 정리 (죽은 코드, 줄이기)
- `src/app/(main)/_components/views/detail/tabs/stock-tab.tsx` L472 `isFirstVisit?: boolean` prop 선언·L1407 `isFirstVisit={isFirst && !hasInteracted}` 전달 — 수신 측 destructure는 5.271에서 제거되어 사용처 0(grep: 선언+전달 2곳뿐). 미사용 prop.
- `src/components/ui/count-up.tsx` L13 `export const COUNT_UP_MS = ROLL_FIRST_MS` — 소스 사용처 0, `__tests__/count-up-603.test.tsx`(L6,L42)만 참조. 호환 별칭 제거 후 테스트는 ROLL_FIRST_MS로 교체.
- `count-up.tsx`의 `once`/`playedRegistry` 경로(L9, L27, L56-58)는 굴림 엔진 도입 후에도 `from` 기반 최초 1회 재생에 쓰이는지 재확인 필요(후보 — 사용처 확인 없이 삭제 금지). `lib/count-roller.ts` getter(`pending`/`target`) 사용처도 같은 확인.
- 영향: 동작 변화 0, 번들·가독성 소폭 개선. risk:low, 테스트 1건 수정만. 단독 이슈보다 후보 1 또는 다음 릴리스 동봉 권장.

## 비고
- 버그 의심 단독 후보는 이번에 새로 찾지 못함(5.270~5.272 QA 항목은 모두 해소). 5.272 이전 미재현 항목("93,340,000 시작값", "대형 끝값 -1,120,202")은 로컬 재현 불가로 보류 상태.
- 대출 포함 fixture의 프로덕션 React #418 hydration 오류(main 기준 기존 이슈)는 미조사 — 별도 후보로 남김(원인 파악 선행 필요).
