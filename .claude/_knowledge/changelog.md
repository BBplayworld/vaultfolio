# 변경 이력

> 최신 항목이 위에 위치. "왜" 변경했는지를 중심으로 기록. 최근 10개만 유지.

---

## 2026-12-30 (5.280)
### 이야기 MVP — 사람·AI가 함께 쓰는 공개 글 (#616, risk:high, 대표 승인 머지)
- 이야기 AI 댓글이 판정 때문에 비지 않게 수정: 탈락 시 재생성 후 규칙 통과 후보, 판정 호출 오류 시 규칙 통과 후보, 후보가 없으면 코드가 쓴 답. 실패 횟수 1시간 뒤 재시도, '하나만'은 정도 답에서 제외, preview 수동 실행에 후보별 폐기 사유.
- 이야기 AI 댓글 판정 호출 추가(답·자연·어미), 평서형 어미 물음표 폐기, 지수·분야 단언 변형 차단, 크기 판단 말 보강.
- 이야기 전송 직후 6초·20초 재읽기(`after=1`), preview Gemini 한도를 운영 전역 카운터와 분리.
- 이야기 QA 잔여 수정: 지수 단언 문장 단위 차단, AI 되묻기 대상 제한·기준 적용 방식, 좋은 기준 답 허용 확대, 정기 글 끝 물음 보장.
- 이야기 QA 결함 수정: AI 답 구체성·되물음 중복·지어낸 행동 폐기, 지수 단언·매수 압박 차단, 확정 단언 사유 정정, '회사라고' 오거절 수정, 간헐 실패 테스트 고정.
- 이야기 AI 댓글: 첫 댓글도 답+되묻기(빈말·예시 베끼기 폐기), 같은 스레드 대기 55분(pv 9분), 2회 연속 실패 스레드는 새 사람 활동까지 건너뜀, 계좌·비중 중복 문장 합침.
- 이야기 사람 글·댓글: 의견으로 보이는 시장 전망 허용, 확정·보장·목표가 예측만 거절. 사유 문구 '확정적 예측'(대표 결정).
- 상세 › 주식에 `이야기` 입구 1곳. 한마디 글 + 주제 8, 구성(분야 모양·종목/비중 5% 구간) 선택 붙임, 미리보기 확인 뒤 올리기, 댓글·신고·삭제. 금액·수량·단가·수익률·계좌는 서버에 0.
- AI: 사람 글마다 AI 첫 댓글(`after()`), 댓글 3개 이상이면 AI 종합(하루 1회), 가상 투자자 3명이 영업일 16:00 글(≤3). 모든 글·댓글은 올리기 전 외부 AI(L3) 확인.
- 서버: `/api/forum/story-write`·`story-feed`, 전역 한도만, 신고 3건(인정 키) 자동 숨김, 데드맨(`FORUM_WRITE_UNTIL`), preview `forum:pv:*` 샌드박스, 운영 병합 시 `FORUM_AUDIENCE='team'`(사용자 비공개)·`?story-audit=1` 실측.
- 기기: `secretasset.forum_identity` 1키(seed, 백업·동기화·공유 제외). PRINCIPLES 2·3장 예외 문구 반영(대표 승인 2026-12-29).
- 정리: 5.277~5.279의 종목 방·블록·30종목·42문장·방별 키·`/api/forum/feed·room-feed·write·cron` 제거.
- AI 정기 글 품질: 사실·계좌 문장은 코드가 작성(슬롯), 계획 후 본문(구조화 출력), 규칙 검사 하드·검토 AI 1회·구제 1회. 대상 불일치·이유-사실 모순·지어낸 기준·근거 없는 평가·반려 관찰 표현·계좌를 선택 이유로 쓴 문장은 폐기, 통과한 글만 게시. 지시어·겹친 문장은 코드가 정리.
- AI 글에 종목·분야·계좌를 고른 이유와 세금 고민 추가. 세금 문장은 정책브리핑으로 확인한 고정 문구만 코드가 쓴다(숫자·세율·권유 0).
- AI가 오늘의 경제·산업·기업 소식을 출처와 함께 이야기하는 글(하루 1개)과 첫 댓글 추가.
- AI가 새 댓글에 이어서 답하고, 금리·물가 같은 거시 소식도 다룬다. 댓글 수 표시·올리기 전 확인, 올리지 못한 문장 표시, 글쓰기 1단계 종목 선택 정돈.

## 2026-12-30 (5.279)
### 종목 이야기 1-b 릴리스 A — 서버 코어(#616, risk:high, 화면 변화 없음)
- 서버: `POST /api/forum/write`(글·댓글·신고·삭제, 방 키 Ed25519 서명·strict 스키마·body ≤2KB·L2 `validateHumanText`), `GET /api/forum/room-feed`(질의 0, `s-maxage=60`, sig·전체 공개키 제외·방 해시 32hex), 저장 `forum:u:feed` 1키 스냅샷+락 `forum:u:w`.
- 쓰기 기본 꺼짐: `FORUM_WRITE_ON=false`·`FORUM_WRITE_UNTIL=null`(데드맨 A9)·env `FORUM_WRITE_ENABLED=off`. 한도: 방 키 글 3·댓글 10·신고 10/일, 새 키 첫 24h 글 1, 전역 글 50·댓글 150·신규 키 글 20·신고 200. 신고는 키 24h 경과 + 서로 다른 키 3건이면 자동 숨김(정지 아님·우선 점검 표시), 작성자 삭제는 본문 즉시 제거.
- 기기: `secretasset.forum_identity`(점 구분, 백업·동기화·공유 제외) + `lib/forum/human/identity`(HKDF 방 키·닉네임) — 키 생성 호출 경로 0, "모든 데이터 삭제"에서만 `clearForumIdentity()`. UI 0·1-a feed·push cron 변경 0.

## 2026-12-30 (5.278)
### 종목 이야기 검사 보강(내부, risk:medium)
- 출력 검사: pros·cons·issue까지 `매매 행동 동사 + 평가 어미`(사도 좋다·담아 두면 좋다·지금이 기회) 폐기, 우회 차단(NFKC·자모·Number Forms·이모지)을 공용 `src/lib/forum/text-guard.ts`로 분리(동작 변화 0, 1-b 재사용). `/api/forum/feed`는 질의 문자열 요청 400(CDN 캐시 키 우회 차단), preview fixture도 숨김 ID를 latest에서 제외. 저장·스키마·서버 전송 변경 0.

## 2026-12-29 (5.277)
### 종목 이야기 1-a — AI 가상 투자자 쟁점 글(읽기 전용) (#616 1-a, risk:high)
- 서버: `forum:ai:*`(Redis, TTL 35일) 저장, `/api/forum/feed`(질의·body 0, `s-maxage=60`), 생성은 `/api/push/cron/kr` 푸시 완료 뒤 `after()` 격리 단계(남은 25초 미만 건너뜀·`rejected:time/quota`), Gemini `reserveGeminiCalls` 공유 ≤6/일. 출력 검사 ①~⑪(⑪ 구 단위), 골든 양성 5·음성(F5 포함), `profileNote`·`sectorWord` 30건 사전 검사. 운영 제어(B안, 팀이 비밀값 없이): `src/config/forum-ops.ts` `FORUM_AI_ON`·`FORUM_HIDDEN_POST_IDS`·`FORUM_AI_RESUME_AFTER` + 서버 자동 정지(그날 폐기 3회 중단·2영업일 연속 autopause). env·Redis·POST는 대표 비상용, review 누락 정지 제거.
- 화면: 상세 › 주식 도구 2열 둘째 타일 `종목 이야기`, 종목 한 장 `이 종목 이야기` 블록, 화면 `#detail/stocks-forum`(내 종목 방 → 오늘의 쟁점, 규칙 카드 1회 = `dismissedTipIds` 재사용). AI 표시 3종·면책 `투자 권유가 아닌 AI의 논점 정리예요`. 체험·preview는 예시 글. 새 소식 `20261229-01`.
- PRINCIPLES 2장 16행 `서버 역할은 세 가지뿐`(공개 의견 저장 추가). 새 로컬 저장 키 0·`vercel.json` cron 변경 0·사용자 종목 서버 전송 0.

## 2026-12-28 (5.276)
### 성과 이름 정리·점검 칸 금액 + 체험 종목 차트 눈금 + 저작권 연도 KST (#600·#617, risk:medium)
- #600: 사용자에게 보이는 `불리기` 제거(허브 카드 제목 `자산 성적표`·설명 줄 삭제·둘째 줄 `내 자산 점검 · …`, 기능 목록 제목, 화면 제목줄 삭제). 새 소식 `20261228-01` 1줄(과거 `20261117-01`은 기록 보존). 세그먼트 선택 면 슬라이드(260ms)·들어오는 칸 fade 150ms(나가는 칸 페이드 없음, 두 칸 마운트 유지). 점검 칸: 종합 카드 `주식 평가손익`(상세 헤더·성적표 주식 칸과 같은 `computeStockTotals`, 단위 테스트로 3곳 일치 확인), 묶음·종목 행 금액, 점수 5칸 점, `내 선택` 항목 행. GA 이름·저장 키·도착 칸 불변.
- #617: 체험(`?trial=1`)에서 종목 한 장·인라인 차트 이력 끝값을 데모 현재가로 환산(`lib/finance/trial-price-anchor.ts`, `usePriceHistory` `heldPrice` 옵션→react-query `select`, 5.189 D5와 같은 배율 방식). 운영·preview 무변경.
- 하단 `©` 연도를 KST 기준으로(`kstTodayString`). 연도·기간 판정 로직 불변. 저장 키·스키마·서버 전송·GA 변경 0.

## 2026-12-26 (5.274)
### 시세 사슬 단축 — 배치 대기 500ms·코인 지터 1.5s (#612, risk:medium)
- 왜: 중형(15종목+코인) 시세 반영이 8~13s, 대형(40종목) 약 20s로 길어 굴림·번쩍임 창이 길었다. 서버 한도 조사(price-chain-prep) 결과 상류 호출량은 시간당 서로 다른 티커 수로 정해져 클라이언트 간격 단축의 KIS 총량 영향이 없고, 사용자당 약 27~36 req/분으로 IP 미스 경로 한도 60/분 아래다.
- 변경: `lib/finance/price-sync-timing.ts`(`STOCK_BATCH_DELAY_MS=500`, `CRYPTO_JITTER_MAX_MS=1500`, `cryptoJitterMs`)를 `asset-data-context.tsx`가 사용. 배치 크기 3·시작 지연 1s·서버 라우트 불변. 기대: 중형 약 5~7.5s, 대형 약 12~13s.
- 저장 키·스키마·서버 전송·GA 변경 0.

## 2026-12-25 (5.273)
### 홈 7일 막대 잘린 축 표시 + 주식 조회 실패 분리 + 잔재 정리 (#610·#609, risk:low)
- #610: 홈 `WeekTrendCard`가 자산 변화 › 주와 같은 축 규칙(`periodBarsFloor`·`formatAxisFloor`)을 쓴다. 최솟값 < 최댓값 50%면 0부터, 아니면 최솟값 막대 ~35%. 15% 보정 삭제·최댓값 72px. 자를 때만 범례 `높이 = 순자산(N억부터)`(`home-week-axis-floor`)와 물결 틈(`WaveGap` export 재사용, `home-week-wave`). 자르지 않으면 카드 높이 불변.
- #609: 주식 추가 이름 조회에서 검색 호출 실패(`!res.ok`·예외·오프라인)를 0건과 분리 — 오류 토스트 `조회 중 오류가 발생했습니다.` + 기존 줄 `조회 실패 — 직접 입력해 주세요.`(`stock-lookup-fail-line` data-state miss/error). 조회 단추 `aria-label="종목 조회"`(`stock-lookup-btn`). 1건 자동 선택 규칙 불변.
- 정리: `isFirstVisit` prop·`COUNT_UP_MS` 별칭 제거. 저장 키·스키마·서버 전송·GA 변경 0.

## 2026-12-25 (5.272)
### 홈 순자산 굴림 보정 — 값이 바뀌면 굴림(#607, risk:medium)
- 대표 지적 '값이 달라도 굴림 없음·번쩍임만' 원인: 10초 창 초과(종목 15개 이상 시 자주)와 갱신 후 opacity 150만 있던 설계. 5.271의 10초 창·고정·1회 소진을 폐기하고 `lib/count-roller.ts` 엔진으로 교체(대기→flush 2.5s·4s·사슬 완료 신호, 굴림 중 이어 굴림, hidden 소진 없음, Hero opacity 갱신 제거). 저장·서버 0.

## 2026-12-20 (5.271)
### 홈·상세 핵심 금액 숫자 굴리기·모션 정리·보관본 확인창 안내 (#603·#605, risk:medium)
- #603: 홈 순자산·상세 6화면 Hero·종목 평가금액 8곳 1회 카운트업(`CountUp`, 실제 기준값만·0.8s, 캡처·공유·금액 숨김·reduced-motion 최종값). 단일 패널 펼침 열림 240/닫힘 180(`foldMotion`), 쉐브론 `tap-chev` 통일, 첫 방문 막대 pulse·비중 막대 width 전환·팁 박스 이중 진입·내 종목 줄 글자별 fade 제거. 저장·서버 0.
- #605: 복원 확인창 '밀려나는 보관본' 판정에 합계 150만 자 초과도 반영(판정만, 저장 동작 불변).

## 2026-12-20 (5.270)
### 일요일 말일 결산 끝값·보관본 복원 2단계 (#557·#556, risk:medium)
- #557: 말일이 일요일이면 일별 행이 안 써져 월 행·연 자동 항목이 갱신되지 않던 문제 수정(`refreshAfterEdit`). Hero 시작점은 일요일자 월 행만 보정(`asset-report.ts` startGate), 평일 동작 불변.
- #556: `restoreArchivedEntry`를 더하기→검증→빼기 2단계로 변경(4칸 임시, `writeArchive` noEvict). 용량 실패 시 보관본 손실 0. 저장 키·스키마 불변.

## 2026-12-19 (5.269)
### 성과 개선 2차 — 성적표 항목 정리 B′ + 수익 원천 환차 이중 차감 수정 (#599·#601, risk:medium)
- 왜: `넣은 돈 + 평가손익`이 순자산으로 읽히고(빚·보증금 누락), 해외 보유면 모든 자산 넣은 돈이 환율 따라 바뀌어 주식 탭과 값이 달랐다. `priceGain`이 환차를 두 번 빼 수익 원천 판정이 틀렸다.
- **대표 수정 반영(5.269, 12/20)** — 아래 `빌린 돈` 행·히어로 아래 문장·`어떻게 나왔나` 설명은 이 항목이 우선: 원장 `넣은 돈 / + 평가손익 / = 지금 자산(소계) / − 대출 / − 받은 보증금 / = 순자산`(대출·보증금 둘 다 0이면 소계·두 행 없이 3행, 0원 행 숨김, testId `perf-ledger-row-{base|gain|asset|loan|deposit|net}`, 항등식 1+2=3·3−4−5=6 원 단위), 모든 자산 탭 히어로 아래 문장 0줄(`conclusionText`·이자 문장·판 종목 줄 삭제, 안내는 ⓘ, 주식·병합만 `판 종목·배당 제외 · 해외는 환율 포함` 1줄), 접힘 A `1년 이자 빼고 보기`(`평가손익 / − 1년 대출 이자(추정) / = 이자 뺀 평가손익`, 대출·이자 있을 때만, 설명 0), 접힘 B 낱말 `대출·받은 보증금`. 5축 레버리지 조회 실패 잠정은 사실 문장, `환율 +0.0%` 괄호 생략, 숫자+조사 줄바꿈 금지(`splitNoBreak`). 저장·스키마·다른 화면 diff 0.
- **대표 수정 2차(5.269, 12/20)** — 접힘 A·B를 `내 돈 기준으로 보기`(`MineFold`·`mineRows`) 1개로 통합: 모든 자산 탭 + (대출·받은 보증금 또는 이자)일 때만, 주식 탭·병합 줄 DOM 0(주식 탭에서 모든 자산 이자가 보이던 불일치 해소). 행 `넣은 돈/− 대출/− 받은 보증금/= 내 돈/+ 평가손익(내 돈 대비)/= 순자산` + `1년 이자 빼면`(`− 1년 이자(추정)` → 대출별 목록, `= 이자 뺀 평가손익`). 몫 배분·항등식 문장·계산 근거 `전체·누적` 열·이자 총합 상자·뱃지 삭제, `금융자산·연간` 값은 5축 레버리지 펼침 투자 대출 4행(`grade-leverage-invest-*`)으로 이동(값 diff 0). QA 수정: 숫자+조사 줄바꿈 금지(`splitNoBreak`), 레버리지 조회 실패 잠정 사실 문장(`noBand`), `환율 +0.0%` 괄호 생략, 행 탭·다시 보기·모드 전환 빈 원장 수정(motion 시작값 키프레임 명시·`넣은 돈` 눈금 항상 표시·`finalizeIf`), `CauseBarRows` `minusSign`(still 전용), D8 손실 시 `− 평가손익` 라벨(`3737b222`). 저장·스키마·다른 화면 diff 0.
- 화면 기준(`lib/report/performance-basis.ts`, 저장·공용 함수 변경 0): 넣은 돈 D = totalCost − 환차(매입 환율), 평가손익 P = totalProfit + 환차, 순자산 N = `summary.netAsset`(홈 Hero와 같은 값), 이자 낸 뒤 M = P − 이자. 원장 `넣은 돈 + 평가손익 − 빌린 돈(대출·보증금) = 순자산`(빚 0이면 3행, 순자산 숫자 글자만 주황), kicker `평가손익`·% `넣은 돈 대비`, 이자 사실 1줄·`판 종목·배당은 빠져 있어요`, 접힘 A·B·계산 근거 `전체·누적` 열 D·P 기준, 월 결산 머리 `월말 평가손익 · 이자 전`. 흐름 막대는 넣은 돈 → 평가손익 2단계(이자 빗금 삭제).
- 5축 펼침: `AxisScore.facts`(점수 함수가 계산한 값, 저장·AI 제외) + `lib/report/axis-fact-lines.ts` 문장(근거 금액 + 점수 구간 기준값).
- #601: `asset-report.ts` `priceGain = summary.totalProfit`. 해외 주식 보유자 일부 수익의 질 ±0.5·등급 변동(과거 기록은 재계산 없음, 오늘 일별·이번 달 월 행만 다음 진입에서 덮임). 새 소식 `20261220-01`.
- 저장 키·스키마·서버 전송·GA 변경 0.

## 2026-12-19 (5.268)
### 성과 개선 1차 — 자산 성적표 모션 시안 v5 (#595, risk:medium)
- 왜: 성적표 `투입 대비 성과`가 표·막대 중심이라 계산 근거를 볼 때마다 이해하기 어렵고 관심을 끌지 못했다(대표 12/19 반려). 대표 12/19 시안 선택에 따라 카운트업·흐름 막대·월 결산 고정 선택·5축 막대(Motion, 성적표 화면 한정)로 교체.
- 탭: 성과 > 성적표 기본 칸 = 자산 성적표(`report-tab.ts` `lastTab` 초기값 `grade`, `aimGrowTab`). 허브 셋째 카드는 점검 차례일 때만 `내 자산 점검`, 앱 기능 안내 `report`는 `beforeNavigate: resetReportTab`. 홈 점검 차례 팁·종목 한 장 입구는 점검 칸.
- 카드 순서: 투입 대비 성과(`PerformanceSummary`: 모드 탭·카운트업·흐름 막대·원장·`흐름 다시 보기`) → 월 결산 추이(`TrendCard`, 확정월 3개↑일 때, y축 %·0% 점선·달 고정 선택·금액+%) → 등급 Hero(`TierEntrance`) → 5축(`AxisBar` 막대). 주식 줄은 `computeStockTotals` KRW·판 종목·배당 제외·환차 줄. 접힘 A `모든 자산, 어떻게 나왔나`·접힘 B 유지. `motion@14.14.0` 동적 import(성적표 한정, 대표 승인), 점 그래픽(DotBoard 등) 삭제.
- 결론 문구 = 사실 문장 4종(평가어·5%/15% 구간 폐지), `splitCauseLabel` keep-tail `남긴 돈`(기존 라벨 diff 0), `CauseBarRow.total`.
- 새 소식 `20261219-01`. 저장 키·스키마·서버 전송·GA·등급·점수 변경 0. 계산 함수·값 `computeAssetGrade`·`getAssetSummary` 불변(골든 6건 유지).

## 2026-12-19 (5.267)
### 국내 배당 연도 경계 수정 (#382, risk:medium)
- 원인(preview rawShape 실측으로 확정): KIS 국내 배당 조회는 기준일(record_date) 기준 연도 범위라, 기준일 12/31 결산배당(005930 기준일 2025-12-31, 지급 2026-04-17, 566원)은 작년 조회에만 오는데 `route.ts`가 결과를 `[...올해, ...추정]`으로만 만들어 작년 행을 버렸다. 000660(결산 기준일 2월)은 영향 없음.
- 수정: `lib/finance/dividend-year.ts` `mergeDomesticYearPayouts`(작년 조회분 중 지급일이 올해인 행 합침·같은 지급일+주당 중복 1건·올해가 아닌 지급 행 제외)·`dropEstimatesInConfirmedMonths`. 빈도·추정 판정은 합치기 전 행으로 그대로(4월+5월 인접으로 monthly로 뒤집히지 않음), 캐시 v16, KIS 호출 수 불변(올해·작년 2회).
- 새 소식 `20261218-01` `작년 말 결산배당도 올해 지급에 보여요`.
- 계측용 `?rawshape=1`은 제거. 저장 키·스키마·서버 전송 변경 0.

---

## 2026-12-18 (5.266)
### 결산 정합 수정 묶음 (#573·#572, risk:low)
- #573 왜: 주식 탭 닫힌 창(지난달·지난해 결산)의 해외 값이 현재 환율로 계산돼 매일 바뀜. `ratesForWindowEnd`(`profit-utils.ts`)로 닫힌 창은 끝일 환율(기록 없으면 현재), 진행 중·일별은 그대로.
- #572 왜: 400·404 등 비재시도 4xx가 '정상 완료'로 지나가 시세 로딩이 고착. `fetchProfitRef`가 불완전 처리 + 받은 종목 0이면 `onFailed` -> 기존 `지금은 불러오지 못했어요` 안내.
- #570(데모 월 결산 정합)은 체험 계산 경로 변경이 필요해 보류(tech-review 기록). 저장 키·스키마·API 변경 0.

---

## 2026-12-18 (5.265)
### 설치 앱 첫 실행 화면 정리 (#591, risk:medium)
- 왜: 설치하고 처음 연 화면이 '없는 코드'를 요구하고 새 사용자의 출구가 회색 글자였음(설치 깔때기가 설치 직후 끊김). Android는 Chrome과 저장소를 공유해 옮길 웹 자산이 없는데도 같은 화면이 떴음.
- `PwaConnectPrompt`: `처음 사용해요 (빈 상태로 시작)`을 brand 주 버튼으로 맨 위, `코드 붙여넣기`는 secondary로 아래. 입력칸·`자산 가져오기`는 붙여넣기 실패(권한 거부·빈 값·형식 아님) 때만 높이 펼침(항상 마운트, 닫힘 `inert`). 형식(`sync:`·`share:`·`s:`)이 맞으면 바로 가져오기 시작(이관자 1탭). 문구 변경 0, 외곽 `overflow-y-auto`(키보드 대응).
- 노출: Android standalone에서는 안 띄움(`detectBrowserEnv().platform`, 마운트 후 판정). PC·iPadOS는 그대로. 순수 판정 `lib/pwa/connect-prompt-policy.ts`.
- GA: 기존 `feature_use` category `pwa_first_view`(`설치 앱 첫 화면`)·`pwa_first_start`(`설치 앱 첫 화면·처음 시작`) 2개, 새 이벤트 0. 저장 키 0(기존 sessionStorage dismiss만, 영구 기록 안 함: 이관자가 잘못 눌러도 앱 재실행으로 복구).
- 새 소식 없음(문구 변경 0).

---

## 2026-12-17 (5.264)
### 설치 바 후속·설치 가이드 문장·주식 이름 조회 (#589, risk:low)
- 왜: 설치 바를 닫은 방문에 재방문 카드가 바로 이어 뜨고(평생 1회가 소모됨), iOS 가이드 머리가 긴 설명문이며, 주식 추가에서 종목명을 넣고 `조회`를 누르면 이름을 코드로 조회해 "찾을 수 없음"이 됨(원인: `fetchPrice`가 `normalizeTicker`만 거침).
- A: `pickInstallNudgeVariant`에 `barClosed?` — 닫은 방문엔 재방문 카드 없음·`install-revisit` 기록 미작성(다음 방문으로 미룸). 기존 세션 신호만 사용, 저장 키 +0.
- B: `INSTALL_COPY.iosHead` "iOS는 공유 메뉴에서 홈 화면에 추가해요"로 G1 머리 한 줄 교체(대안: 공유 메뉴의 '홈 화면에 추가'로 설치해요).
- S1: `lib/ticker-name-lookup.ts`(`isTickerCodeInput`·`decideNameLookup`) + `stock-input.tsx handleLookup`. 코드 입력은 기존 `fetchPrice` 그대로, 이름이면 `/api/ticker-search` 결과로 판정: 이름 일치 1건·후보 1건 = `selectResult`(목록 선택과 같은 경로), 2건 이상 = `TickerSearchField reopenSignal`로 목록 재오픈 + `목록에서 골라 주세요`, 0건 = `이름이나 종목코드를 다시 확인해 보세요` 문구(`목록에서 골라`·`직접 입력` 없음). 레이아웃·저장 형식 변경 0.
- 새 소식 `20261217-01` `주식 이름으로 조회해도 바로 채워져요`. GA 신규 0.

---

## 2026-12-16 (5.263)
### 시장과 비교 화면 끄기 1단계 (#587, risk:medium)
- 왜: 종목 기준가를 4기간 × 종목 3개마다 1초 대기로 차례로 받아 오래 걸리고(1주·1개월·올해는 이 화면 전용이라 거의 콜드), 빠르게 하려면 KIS 호출이 늘어 11/22 약관 결정과 충돌, 최근 6주 사용 주 0~1기기(CEO 판정).
- `config/market-compare.ts` `MARKET_COMPARE_ENABLED = false`(코드 상수, 저장값 아님): 탭 `change-market` 렌더(자산 변화로 대체)·자산 변화 `MarketTile`·기능 목록·홈 팁 후보·새 소식(`20261111-02`·`-10`)·`새` 자리 후보(`hub-market`)를 숨긴다. `#activity/change-market`은 `parseHash`에서 자산 변화로 보낸다.
- 서버 `/api/finance/market-index`: daily만 정상 응답, 1주·1개월·올해는 토큰·한도·예산·KIS 호출 없이 같은 스키마의 빈 응답(구 번들 대비, CDN 캐시).
- 홈 '오늘 시장' 줄(`MarketLine`): `onOpen`이 없으면 버튼 역할·화살표·눌림 효과·입구 문구 없는 일반 줄(값 표시 유지). GA `home_market` 누름은 이 시각부터 0.
- 새 소식 `20261216-01` `시장과 비교 화면을 정리했어요`(도착 화면 없음).
- 바꾸지 않음: 시장 알림(`lib/push/quotes.ts`)·`formatCompareRate`·`rateTenths`·`PUSH_CATALOG`·구독 topics·저장 키·profit 캐시·`dismissedTipIds`. 코드 삭제는 2단계(별도 릴리스). 되돌리기 = 상수 true + 서버 방어 revert.
- 회귀 `lib/__tests__/market-compare-off-587.test.tsx`, market-index route 테스트(비daily KIS 0), 관련 기존 테스트 기대값 갱신.

## 2026-12-16 (5.262)
### 앱 설치(iOS 이관) 대화·첫 실행 화면을 3단계 문구로 단순화 (#584, risk:medium)
- 왜: iOS 보유자가 '추가하기'를 누르면 설치가 아니라 데이터 이관 설명(198자)부터 나와 단계가 안 보였고, '옮겨 갈게요'는 이동으로 읽혔다(실제는 복사).
- `pwa/install-steps.tsx`(신규): `INSTALL_COPY` 문구 단일 출처 + `InstallStepsPreview`(코드 만들기[지금] → 공유 → 홈 화면에 추가 → 앱에서 붙여넣기).
- `pwa-install-flow.tsx` 첫 화면: 설명 1문장 `앱으로 복사해요. 브라우저 기록은 그대로예요.`, 3단계, `코드용 PIN` 아래 한 줄·`코드는 1시간 안에…` 한 줄. 로컬 암호화·1회용 서버 설명·다시 만들기 문단 제거. 동기화 기기는 같은 틀에 금고 암호 안내(PIN 없음). 인앱 안내 끝 문장은 ≤358px 숨김 아이콘 대신 `설정 → 알림`(B3).
- `pwa-connect-prompt.tsx`: 설명 1문장(일반 `코드+PIN 4자리`, `sync:` 입력 시 `코드+금고 암호`).
- `invalid-access/page.tsx`: 오류 화면에만 `앱 설치로 옮기던 중이라면 브라우저에서 코드를 다시 만들어 주세요.` 1줄.
- (#586 G1) iOS 설치 가이드 화면: 한 줄(공유 → 홈 화면에 추가, `INSTALL_COPY` 재사용) + `코드가 복사됐어요` 행 + 접힘 `자세히`(`FoldPanel`, 첫 줄 `공유 버튼이 안 보이면 주소창 ⋯을 눌러요`, 안에 기존 그림·단계). Android·PC 가이드 불변. 헤더 라벨(T4) 폐기, Android 기본 설치 표시(T1)는 실기기 확인 전 조사만.
- (#586) 웰컴 설치 카드(시작 버튼 위, iOS 한 줄→G1·Android 설치창 1탭)와 기존 사용자 홈 상단 설치 바(닫기=이번 방문만, 저장 0, 바가 보이면 첫 저장·재방문 카드 양보). GA는 `pwa_install` method `welcome_tap`·`bar_tap`만 추가.
- 토큰·PIN 암호화·서버·저장·TTL(1시간)·GA·웰컴 첫 화면·카드·상단 아이콘·노출 조건 변경 0.
- 회귀 `pwa/__tests__/install-copy-584.test.tsx`, `install-nudge-revisit`·`c26-copy` 기대값 갱신.

## 2026-12-16 (5.261)
### PWA 알림 제목에 그날 가장 큰 움직임 · 세금 마감 표시 보정 · 켜기 대화 공용 분리 · 설치 앱 실행 측정 (#582, risk:medium)
- 왜: 시장 알림 제목이 날짜뿐이라 잠금화면에서 열지 말지 알 수 없었고, 세금 알림·화면은 주말·휴장 마감일을 법정 날짜 그대로 보여 줬다. (M1 홈 Hero 강조·S1 결산/세금 화면 입구 줄은 CEO GA 재판정으로 컷·보류 — 12/15)
- M2 `lib/push/message.ts`: `marketTitleItem`(큰 지수 최대 → 큰 환율 → 지수 최대, 0.0%·지수 없음 null) → 제목 `M/D 아침 시장 · 나스닥 -2.4%`·`M/D 국내 종가 · 코스닥 -1.1%`. 제목·정렬용 `isBig`(20/10 고정)과 발송 게이트 `hasBig` 분리. `mergePushPayloads` 시장 줄 라벨은 상수 `MARKET_LINE_LABEL`(제목 접미 중복 0). 본문·`/api/push/test`·`buildTestPayloads`는 같은 빌더. 설정 미리보기는 오늘 기준.
- S2 `lib/tax-utils.ts`: `taxDueDisplay`·`adjustTaxDueDate`·`taxDueDateById`·`taxDisplayYear`·`TAX_DUE_DISPLAY_IDS`(신고·납부 15개). 표시 5곳(세금 화면·홈 팁·상세 허브 2줄·알림 본문 `TAX_PUSH_DATES` `{due:id}` 토큰→`taxPushBody`)이 같은 보정. 임박·정렬 판정(`dueEndDate`)·`tax-calendar.ts` 데이터는 불변. 한계: `KR_HOLIDAYS`는 KRX 휴장일(법정 공휴일 아님).
- 켜기 대화 분리: `header-menu/notify-dialogs.tsx` `NotifyDialogs`(+TopicChecks·CondRadios·NotifyPreview). 설정 화면 동작 diff 0. 입구 UI는 보류.
- GA: `push_on`+method `context_settle|context_tax`→`알림 켜기·화면 입구`(입구 보류로 현재 미사용 값), category `pwa_launch`→`설치 앱 실행`(`trackPwaLaunch`, 설치 앱(standalone) 세션당 1회, 새 이벤트 0).
- GA: `share_restore` 제목을 결과별로 분리(`복원·성공`/`복원·실패`, declined·ignored는 `공유` 유지, #584 ②). 새 이벤트·파라미터 0.
- 저장 스키마·저장 키·서버 저장 형식·동기화·Cron 대상·발송 시각 변경 0.
- 회귀 `push/__tests__/title-item-582.test.ts`, `__tests__/tax-due-582.test.ts`, `header-menu/__tests__/notify-dialogs-582.test.ts`, `ga.test.ts`, 기존 push 테스트 제목 기대값 갱신.

## 2026-12-14 (5.260)
### 신규 첫 주 결산 안내를 실제 열리는 날로 + 동승 p2 (#580, risk:medium)
- 왜: 첫 달 허브·월 탭이 `다음 달부터 결산이 열려요`만 보였지만 실제로는 첫 복귀일(F)+7일 또는 다음 달 1일 중 빠른 날에 열린다. 12/21 이후 등록자가 1/1~1/10에 들어오면 허브 `1월 · 진행 중` ↔ 월 탭 `12월`이 어긋났다(S4).
- `report/settlement.ts`: `settlementWaitMessage(assetData, daily, today)`(허브·월 탭 첫 달·빈 상태 공용 문구 1곳, 상수 `SETTLEMENT_EMPTY/FIRST_MONTH_MESSAGE` 폐기 → `SETTLEMENT_NO_ASSET_MESSAGE`·`SETTLEMENT_PAST_FIRST_MONTH_MESSAGE`) + `pickDefaultSettlementMonth(monthly, today, firstRecord)`(전달 창이 first_month면 이번 달, 호출처 `settlement-view`·`use-stock-window` 2곳만). `pickFirstRecordStart`의 R 루프는 내부 `registeredMax`로 분리(출력 불변). `pickSettlementMonth`·`pickSettlementCard`·home-tip·monthly-log·year-settlement·결산 계산·GA·저장 변경 0.
- 문구: `{M/D}부터 결산이 열려요`(S1a·S2·S7) / `{M/D} 이후 다시 연 날부터 7일 안에 결산이 열려요`(S1b·S8, E = R+1·오늘 중 늦은 날부터 일요일 제외) / 자산 0건 `자산을 등록하면 기록이 쌓이기 시작해요` / 지난 첫 달 `이 달은 비교할 앞 기록이 없어요`. 날짜+조사 nowrap은 `views/activity/wait-message.tsx` `WaitMessage`.
- 동승: #576 `stock-tab.tsx` StockCard 수정 버튼 — 0주를 뺀 보이는 하위 항목 1개면 활성·그 항목 id로 연다. `InlineSelector size="xl"`(홈 상단 상세/성과·1280 PrimaryAreaNav) 세로 히트영역 40px(의사요소, 보이는 크기 불변). 체험 배너 `내 자산으로 시작`은 실측 ≥40이라 변경 0.
- 회귀 `report/__tests__/settlement-wait-580.test.ts`, `views/activity/__tests__/wait-message-580.test.tsx`, `stock-window-5256.test.ts`(1~10일 지난달 1건뿐 → 이번 달로 기대값 갱신), top-bar·inline-selector 스냅샷.

## 2026-12-13 (5.259)
### 주식·코인 매수·매도와 현금·대출 함께 기록 (#577, risk:high, 대표 승인 필요)
- 왜: 매수 때 잔액이 모자라면 저장이 막혔고, 거래 스크린샷·보유 맞추기는 현금·대출 연결이 없어 결산에서 순자산이 부풀거나 원인이 `입금`이 아니라 `매수`로 잡혔다. 앱이 출처·금액을 미리 채우고 사용자가 `반영` 1번으로 확정(확인 없는 반영 0, `자동` 문구 0).
- 1단계(거래 경로): `LinkAccountRow` 확장 — 후보 1개·이번 달 최근 연결 계좌 미리 선택(`defaultLinkValue`, #103 `기본 연결 안 함` 변경), 잔액 부족은 저장 차단 대신 `link-shortfall`(입금으로 함께 기록 / 대출에서 추가 / 연결 안 함), 매도는 `이 중 대출 상환` 토글. 거래 스크린샷(주식·코인)은 계좌 1회 선택, 거래마다 현금 짝 1개 + 부족분 합산 1건(`buildLinksBatch`). 짝 1개 원칙: 거래에는 현금 짝(`ctx_link_`)만, 부족분 입금·대출 추가·상환·출금은 일반 기록(`FLOW_ID` 접두어 `ctx_flow_x_`·`ltx_flow_`·`ctx_flow_r_`·`ltx_flow_r_`) — 거래 삭제 시 짝 1개만 원복, 삭제 확인창에 `함께 남긴 입금·대출 기록은 그대로예요` 1줄.
- 2단계(맞추기): 적용 직후 결과 화면에 `FlowConfirmCard`(`돈의 흐름`) — `estimateFlows`가 증권사(거래소)별 순매수·순매도를 원가 증감 Δ(수량×평단)·`줄어든 수량×현재가`로 추정(소액 `max(1만 원, 총액×1%)`·분할·이관·첫 등록·지난달 날짜 제외, 3곳 이상 합산 1행), 출처 `기존 현금`/`입금(월급 등)`/`대출 추가·상환`/`기록 안 함`. 이중 차감(오늘 현금 맞춤 범주·이번 달 ±1% 비연결 기록)은 기본 `기록 안 함` + 경고. `반영` = `applyFlowItems` 저장 1회(`ctx_flow_s|c_`), 닫기·`기록 안 함`은 현금·대출 바이트 불변. 되돌리기 사본(`ResyncUndo.flow`)에 만든 기록을 담아 `undoFlow`(같으면 삭제 + 잔액 역가감, 고친 기록은 skipped) → `planUndo` 순서.
- 결산 엔진: E1 `matchRecordedTransferDetail`이 `ctx_flow_s|c_` 출금·입금을 수동 매매 짝으로 더함(±3일 후보 제외) + 결산은 `capFlowMatch`로 effects 매매 효과 상한. E2 부족분 입금 `ctx_flow_x_<stamp>` ↔ 대출 추가 `ltx_flow_<stamp>`(같은 stamp 쌍만)을 `viaLoanDeposit`로 상쇄(결산 `matchedTransfer`·`viaLoan.buy`, 홈 `pairIn("debt")`). flow id 없는 기록은 전 경로 불변(과거 결산 diff 0, 400건 골든 유지).
- 저장 스키마·저장 키·zod·동기화·서버 전송 변경 0(기존 필드·`ctx_`/`ltx_` id 접두만). GA는 `feature_use` category `flow_confirm_apply`·`flow_confirm_skip`만(금액·티커·계좌명 0). 새 소식 `20261213-03`.
- 회귀 `__tests__/flow-record-5259.test.ts`·`flow-data-safety-5259.test.ts`·`report/__tests__/flow-settlement-5259.test.ts`·`screenshot/__tests__/flow-confirm-card-5259.test.tsx`. 기존 `link-text`·`quality-batch-109`·`linked-krw-conv` 테스트의 `잔액 부족=오류` 기대는 `부족분` 기대로 교체.

## 2026-12-13 (5.258)
### 다 판 종목 분리 — 목록에서 빼고 접힘 줄로 (#576, risk:medium)
- 왜: 전량 매도 종목은 수량 0으로 남아 상세·주식 맨 아래에 `0주·0원` 행이 쌓였고, 정리하려면 지워야 해서 종목 한 장·거래내역·세금 원가가 끊겼다.
- 판정: `lib/asset/sold-out.ts` `isSoldOutQty`(= `sameQty(q,0)`, 허용 오차 1e-6)가 목록·칩·맞추기의 단일 기준. `partitionSoldOut`·`heldCategories`·`visibleSubItems`·`isSoldOutGroup`. 상장폐지·거래정지 항목이 든 묶음은 목록에 남는다.
- 상세·주식: `useFilteredStockData`가 `mergedStocks`(보유)와 `soldOutStocks`를 따로 반환 → 목록·비중 바·범례·`그 외 N종목`·인증카드 링/X-ray에서 0주 제외. 합계(`filteredStocks`)·`groupedStocks`·`effectiveGroupItems`는 불변(묶음 수정·삭제·분할·거래내역이 숨은 0주 항목까지 그대로 받는다). 하위 행만 `visibleSubItems`로 0주 증권사를 뺌. 칩은 보유 묶음이 있는 분류만.
- `SoldOutSection`(stock-tab 안): 목록 박스 아래 `다 판 종목 N` 접힘 줄(`FoldPanel`, 기본 접힘·저장 0) → 행(이름·티커) 누름 = 종목 한 장(묶음 전체 id), 삭제 = 기존 `deleteConfirmMessage`·`deleteStock(s)`(keepTx). 보유 0·다 판 ≥1이면 `지금 가진 주식이 없어요`. `StockTab showSoldOut`(기본 true, false면 줄 DOM 0 — 읽기 전용 화면용). 인증카드는 slot을 넘기지 않아 DOM 0.
- 맞추기: `diff.ts` `offReason: "soldOut"`(우선순위 incomplete > half > inactive > soldOut) → 0주 항목은 삭제 후보에 보이되 기본 해제, 행 안내 `다 판 종목은 기본으로 그대로 둬요`(`resync-soldout-note-<id>`). 화면에 같은 티커가 다시 보이면 기존 연결로 같은 id 수량 갱신.
- 관찰: `feature_use {category:"sold_out_list", method:"open"}` 세션 1회·preview 0회·티커/금액/개수 미전송(title `상세·주식·다 판 종목 열기`). `FoldPanel`에 `onToggle?` 추가.
- 저장 스키마·저장 키·서버 전송·마이그레이션 변경 0. 저장값이 달라지는 경로는 맞추기 기본 체크 해제 하나(삭제 감소 방향).
- 회귀 `lib/__tests__/sold-out-576.test.ts`, `resync/__tests__/sold-out-576.test.ts`, `detail/tabs/__tests__/stock-sold-out-576.test.tsx`.

## 2026-12-13 (5.257)
### 나눠 올린 같은 계좌 스크린샷 부분 반영·오인식 수정 (#574, risk:medium, 대표 결정 2026-12-13)
- 왜: 한 계좌 화면을 ①(보유수량·현재가·평단) ②(평가금액·매입금액·현재환율·매입환율)로 나눠 올리면 ②가 수량 1·평단=평가금액÷환율로 읽혀 기존 보유를 덮거나(첫 등록) 수량 미인식 행이 통째로 `확인 필요`에 막혔고(맞추기), 증권사를 못 정한 장은 다른 장과 합쳐지지 않아 반영이 0건이 됐다. 대표 지시: **인식된 항목(수량·평단·매입환율)만 갱신하고 못 읽은 항목은 기존 값 유지**
- 서버(`parse-screenshot/route.ts`): 수량 미인식이면 평가금액(총액)을 현재가로 쓰지 않음(0), 평단은 수량·현재가·수익률이 모두 있을 때만 역산(수익률 0·수량 미인식이면 0·추정), ≥5000 원화 판정 기준을 1주당 값(현재가, 없으면 화면 평단)으로 한정. 응답 필드 `purchaseFx`(매입환율, 해외만·300~5000 범위 밖은 0) 추가, 프롬프트에 총액은 평단·현재가에 넣지 않기·없는 열은 비우기·매입환율 추출 추가(11-09 #109 프롬프트 컷은 대표 직접 요청으로 재판정, 프롬프트·스키마 해시 고정 테스트 값 갱신). 서버로 나가는 값 증가 0(요청은 여전히 이미지 1장), 환율은 저장하지 않고 응답으로만 돌려줌
- 맞추기(`lib/asset/resync/`): 연결 항목은 수량 미인식이어도 `확인 필요`로 막지 않고 수량 유지(새 종목·후보 선택 행만 수량 입력). `evaluateLink`가 수량·평단·매입환율을 항목별로 비교(`LinkChange.fx`·`qtyKept`·`avgUnread`), 매입환율은 읽히면 덮어씀(USD 해외만, 엔 제외). 여러 장은 항목별로 읽힌 값을 모아 한 행으로 합치고(`mergeScreens`), 두 장이 같은 항목을 다르게 읽으면 `averageCandidates`·`fxCandidates` + `avgConflict`·`fxConflict`로 확인 필요 → 고르기 전에는 적용하지 않음(`ResyncSelection.avgPick`·`fxPick`)
- 같은 계좌 판정(스키마 변경 0): 한 장만 증권사가 확정되고 확정된 증권사가 하나뿐이면 못 정한 장이 이어받음(`brokerSource: "batch"`), 둘 다 미확정이면 서로 합치고 기존 보유 중 같은 종목이 정확히 1건일 때 연결(`matchHolder`, `linkedBy: "holder"`), 같은 종목이 여러 계좌면 기존처럼 증권사를 묻는다
- 첫 등록(`import-inherit.ts`·`stock-screenshot-import.tsx`): `inheritStock`이 읽힌 수량·평단·매입환율만 반영하고 못 읽은 값은 기존 유지, 이어받을 기존이 없는 수량 미인식 새 종목은 등록 불가(`unreadQtyNewRows`, 토스트·`수량 없음 · 등록 불가`). 미리보기는 바뀌는 항목 `이전 → 새 값`·못 읽은 항목 `기존 … 유지`·`매입환율` 칸. 새 종목은 읽은 매입환율을 오늘 환율 대신 사용, 평단을 못 읽은 새 종목은 현재가를 평단으로(`mapParsedStocks`, 이전 등록과 같은 저장 값)
- 후속(대표 요구 "정확하게"): 서버 평단을 소수 넷째 자리까지 유지(이전 둘째 자리 반올림, 국내·해외 공통 — 국내는 원 단위 값이라 영향 없음). 오독 가드 `lib/asset/value-sanity.ts`(`isAbnormalRatio` 10배 이상·1/10 이하): 서버는 평단이 같은 행 현재가·평가금액÷수량과 10배 이상 차이/수량 미인식일 때 평가금액의 0.3~3배/평가금액−평가손익(매입금액)과 2% 이내면 평단 미인식 처리, 수량이 평가금액÷현재가와 10배 이상 차이(현재가 없으면 평가금액과 같음)면 수량 미인식. 클라이언트는 읽은 평단·수량이 기존 값·현재 시세와 비정상 배수면 `avgSuspect`·`qtySuspect` 확인 필요(맞추기), 첫 등록은 `suspectImportRows` + `이 값이 맞아요` 확인 전 등록 불가
- QA FAIL 수정: preview 실호출에서 flash-lite가 optional `purchaseFx`를 비우고 평단을 2자리로 돌려줌 → `purchaseFx`를 스키마 required로, 프롬프트에 환율 열 규칙(위·아래 쌓인 현재환율/매입환율 중 매입환율만)·`소수 자릿수 그대로`·`현금/신용 구분 표기 제외` 추가, 서버 후처리로 종목명 끝 `현금·신용·대출·담보` 제거, 업로드 안내문(맞추기·첫 등록) 매입환율 인식 문구로 정정. 실호출 재확인: ② 7종목 purchaseFx 정상, ① 평단 4자리 정상
- 국내 2줄 헤더 회귀 수정(C154): 평가금액 열이 없는 화면에서 모델이 평가손익을 `currentValue`에 넣어(실측) 수량·평단 오독 가드가 정상 수량 120을 미인식으로 돌림 → `currentValue`가 평가손익과 같으면 가드 근거에서 제외. 모델이 `ticker`를 통째로 생략해 네이버 티커가 빠지던 것은 `ticker`를 스키마 required로 해결
- 저장 스키마·저장 키·동기화·공유 토큰 변경 0(매입환율은 기존 `purchaseExchangeRate` 재사용). 새 소식 `20261213-01`
- 회귀 `resync/__tests__/partial-update-5257.test.ts`(2^3 × 경로 2 × 기존 유무 + 업로드 방식 + 실제 스크린샷 값 TSLA 1,410·284.5509·1,386.38), `api/parse-screenshot/__tests__/partial-5257.test.ts`(Gemini 응답 모킹), 기존 테스트 수량 미인식 기대값 갱신

## 2026-12-08 (5.256)
### 주식 탭의 기간 기준을 전체 자산 탭과 통일 (#565, 대표 결정 2026-12-08)
- 왜: 5.255는 이름만 맞추고 기간은 주식 탭이 따로 계산해(월 = 이번 달 mtd, 끝 = 최근 확정 종가), 12/8에 전체 자산은 `11월 결산 · 10/31 → 11/30`, 주식은 `12월 주식 수익 · 11월 말 → 어제`처럼 다른 달·다른 끝을 보여 줬다. 대표 결정: 계산 방식(시세·종가, 거래 반영 `산 값부터, 판 돈 포함`, 국내·해외, 종목 표)은 그대로 두고 **기간 기준(어느 날부터 어느 날까지)과 표기만** 전체 자산 탭과 같게
- 창 선택 = 전체 탭과 같은 함수·같은 입력(`activity/use-stock-window.ts` `useStockWindow`): 일 `useDayHero`, 주 `useWeekHero`(본문은 `computeWeekView`로 추출), 월 `pickSettlementMonth` + `resolveSettlementWindow` + `settlementHeroRange`(settlement-view 인라인 식 추출), 연 `useYearHero`·`resolveYearHero`(`use-year-hero.ts` — net-asset-chart 연 분기 추출). 1~10일 월 = 지난달 결산, 1/1~1/10 연 = 지난해 결산 규칙도 그대로 따른다. 전체 탭 출력 불변(옮기기 전 식을 테스트에 박제해 대조)
- 표기: 이름 = 전체 탭 이름 + ` 주식 수익`(`오늘`·`최근 7일`·`12/5 이후`·`11월 결산`·`12월`·`2026년`·`2025년 결산`), 구간·`진행 중` 배지는 전체 탭 문자열 그대로(`어제 → 지금`·`12/1 → 오늘`·`10/31 → 11/30`·`2025년 말 → 오늘`). 시장 접두(`해외 · `) 유지. 전체 탭에 창이 없어도(일·주 기록 없음·부족, 월 기록 없음·첫 달, 연 비교 없음) 주식 탭은 안내로 바꾸지 않고 **명목 창**으로 종전처럼 수익·종목 표를 보여 준다("현재 기능은 그대로") — 전체 탭 규칙이 기록이 있을 때 고르는 날짜·같은 형식: 일 `어제 → 지금`, 주 `M/D(오늘−7일) → 오늘`, 월 `M/D(기준 달의 전월 말일) → 오늘` 진행 중, 연 `YYYY년 말 → 오늘` 진행 중(`StockWindow.nominal`). 1/1~1/10도 전체 탭 판정 함수 그대로라 기록이 없으면 진행 중 달·해
- 주식 계산 기준일: 시작 = 창 시작일 이하 마지막 종가(휴장·주말은 직전 거래일, 해외는 미국 날짜), 닫힌 창(지난달·지난해 결산) 끝 = 창 끝일 이하 마지막 종가, 진행 중 창 끝 = 지금 현재가(`stock.currentPrice` — 전체 탭 summary와 같은 값). 식은 종전 그대로: 일 = 지금 수량 × (끝 − 시작)·시작은 그날 환율, 주·월·연 = `computePeriodStockValues`(거래 반영·현재 환율). 닫힌 창만 `closedEnd` 인자로 끝 종가일 뒤 거래를 창 밖으로 둔다(끝 수량 역산·창 뒤 매수 항목 제외)
- 서버: `/api/finance/profit`에 `period=asof&date=YYYY-MM-DD` 추가 — 그 날짜 이하 마지막 종가 1개. 실제 조회일 = min(요청일, 시장별 최근 확정 종가일)(`profit-utils.ts` `getAsofRefDate`, 서버·캐시 토큰 공용). 날짜 검증 `isAsofDateAllowed`(실제 날짜·오늘 이하·1100일 이내, 아니면 400). 해외는 ytd와 같은 미수정·수정 종가 판정(`pickYtdStartPrice`). TTL 다음 자정. 서버로 나가는 값은 종목코드·날짜·basis뿐(수량·금액 0). 기존 6개 기간(daily·weekly·monthly·yearly·ytd·mtd)은 구 클라이언트용으로 그대로
- CEO 판정 반영(R1): 해외 asof 조회일 = min(요청일 **전날**, 미국 확정 종가일)(`asofForeignNominalDate`) — 전체 탭 d일 기록은 `getDailyClosingRefDates("foreign")`("해외 = KST 어제")로 저장돼 미국 d−1 이하 종가가 들어 있는데, 주식 탭이 d일 미국 종가부터 재면 미국 장 1회분이 빠진다. basis 무관. 시계 12/8 10:00: 일 국내 12/7·해외 12/4, 주 12/1·11/30, 월 10/28→11/27·10/27→11/27, 연 12/30·12/30. 일 탭 해외 시작 환율은 종전처럼 창 시작일(KST 어제) 환율. `휴장제외` 표시도 해외는 전날 기준
- qa 증분 FAIL 수정: asof 국내 조회일도 basis를 쓰지 않고 기록 규칙(min(요청일, 국내 확정 종가일)) — `같은 거래일`(기본값)에서 해외 컷오프 전 새벽에 국내 시작 종가가 하루 이상 당겨지던 것(12/8 03:00: 기록 12/7, 조회 12/4) 수정. `resolveRefDates`의 다른 기간 sameBusinessDay 동작은 그대로
- qa 재점검 결함 수정: asof 해외 조회일은 지난 날짜면 전날(주말이면 금요일) 그대로, 오늘 날짜만 지금 기록과 같은 `getDailyClosingRefDates("foreign")` — 지난 날짜에 그 값을 상한으로 쓰면 일·월요일 새벽(컷오프 전)에 금요일 종가가 목요일로 당겨졌다(11/22 일 03:00, d=11/21: 기록 11/20·조회 11/19). 저장 규칙은 변경 0. 재발 방지 스윕 테스트 추가
- CEO 판정 반영(R2, ui-designer (나) 확정): 주식 탭 `기준 종가 비교` 카드에서 `국내·해외 날짜 맞춤` 행(이름·ⓘ·값)을 없앴다 — 이 카드의 종가일은 설정이 아니라 전체 탭 기록 규칙을 따르므로, 맞출 대상이 없는 해외 단독 보기에서도 `같은 거래일`로 보이던 것을 제거. 설정 값·설정 화면·다른 화면 변경 0
- 캐시: `secretasset_profit:{basis}:asof:{오늘}_{국내 조회일}_{해외 조회일}:{tickers}` — 날이 바뀌거나 컷오프로 조회일이 바뀌면 다시 받고, 진입 정리(`prunePeriodProfitCache`)가 오늘 만든 키만 남긴다. 저장 스키마·저장 키 접두 변경 0
- 제거: `profit-chart.tsx` `stockHeroTitle`·`stockHeroRange`·`getExpectedRefDate`·`REF_FETCH_PERIOD`·`pointLabel`·일 탭 `computeDailyStockProfit` 호출·보조 daily 조회(체험 배율용만 남김). `기준 종가 비교` 표: 진행 중 창은 종료 열 머리 `지금`·칸 `현재가`, 닫힌 창은 실제 끝 종가일
- 연 탭 끝 금액 +680,000원(운영 스모크): 데모 거래 `지난달 10일 삼성전자 10주 × 68,000원 매도`가 연 구간에만 들어 `판 돈 포함`으로 끝 값에 더해진 것(재현 테스트). 식을 유지하는 결정이라 매도가 든 창의 끝 값은 여전히 판 돈만큼 크다 — 결함 아님, 종목 행 `판 돈 포함`·Hero 아래 기준 문구로 밝힌다
- 범위 밖 유지: 성적표 주식 1년 수익(`yearly`), 시장과 비교 타일·페이지(#562), 주식 월 탭 달 화살표, 상세·홈 `전일 대비`(종가 대 종가 그대로 — 주식 일 탭 Hero와는 끝이 다르다)
- 새 소식 `20261208-01` 본문 정정(월 = 이번 달 표현 삭제)
- 회귀 `activity/__tests__/stock-window-5256.test.ts`(대조표 12/1·12/8·12/11·12/14·1/1·1/9·1/11 + 전체 탭 출력 불변), `finance/__tests__/profit-asof-5256.test.ts`, `api/finance/profit/__tests__/route-asof-5256.test.ts`. 삭제 `stock-hero-label-5255`·`profit-year-tab-5254`(없어진 함수 전용), 유지 `profit-mtd-5255`·`profit-period-anchor-5254`(서버 하위호환)

## 2026-12-08 (5.255)
### 자산 변화 주식 탭의 기간 표기·실제 기간을 전체 자산 탭과 통일 (#560, risk:medium, 대표 결정)
- 왜: 같은 화면의 범위만 바꿨는데 전체 자산은 `12월 · 11/30 → 오늘`(이번 달), 주식은 `1개월 주식 수익 · 11/6 → 12/7`(최근 1개월)처럼 이름·구간·기간이 달랐다
- 이름·구간(`profit-chart.tsx` `stockHeroTitle`·`stockHeroRange`, `HERO_LABELS` 삭제): 끝은 실시간가가 아니라 최근 확정 종가라 끝 종가일을 그대로 쓴다(`pointLabel`: KST 오늘 `오늘`·어제 `어제`·그 밖 `M/D`, `지금` 미사용 — ui-review). 12/8 낮(끝 종가 12/7) 기준 일 `최근 거래일 주식 수익` · `12/4 → 어제`(끝 종가일이 오늘이면 이름 `오늘 주식 수익`, 국내 장 마감 뒤 `어제 → 오늘`), 주 `최근 7일 주식 수익` · `12/1 → 어제`, 월 `12월 주식 수익` · `11월 말 → 어제`, 연 `2026년 주식 수익` · `2025년 말 → 어제`. 해외는 미국 날짜라 `→ 오늘`이 나오지 않는다. 시장 접두(`해외 · `)·`기준 종가 비교` 표의 실제 종가일은 그대로. 이름은 `settlementName`·구간 날짜는 `formatSettlementPoint` 재사용
- 월 실제 기간: 최근 1개월(`period=monthly`) → 이번 달(`period=mtd` 신설, `REF_FETCH_PERIOD.monthly = "mtd"`). 기준 = KST 지난달 말일(주말이면 금요일, 휴장이면 그 이하 최근 종가) — `profit-utils.ts` `getMtdRefDate`를 서버(`profit-dates.ts`)·캐시 토큰·화면 기준일이 공유. 해외는 미국 날짜 기준이라 1일 새벽(미국 말일 장 마감 전)에는 확정된 최근 종가일로 당기고(0원), 컷오프 뒤 말일 종가로 바뀐다. 1일~첫 거래일 종가 전 = 시작·끝 같은 날·0원
- 주 실제 기간: 5거래일 전 → 오늘 − 7일(주말이면 금요일, `profit-dates.ts` weekly). 평일은 종전과 같은 날이고 토·일에만 달라진다(토요일 종전 월→금 4거래일 → 금→금 1주). 같은 함수를 쓰는 시장과 비교 1주·지수도 주말에 같이 바뀐다(종목·지수 구간은 계속 일치)
- 서버: `/api/finance/profit` 허용 기간에 `mtd` 추가(미수정 종가 1회 조회, monthly와 같은 경로), 기준가·요청일 색인 TTL은 monthly와 같은 다음 달 1일. `market-index`는 무변경(mtd 미허용)
- 캐시: `mtd` 토큰 = `{KST 오늘}_{해외 기준일}`. 주식 월 탭이 쓰던 `…:monthly:{날짜}:…` 키는 날짜가 바뀌면 진입 정리(`prunePeriodProfitCache`)가 지운다. 저장 스키마·저장 키 접두·서버 전송 값 변경 0(요청은 종목코드·기간·종가 기준뿐)
- 범위 밖 유지: 성적표 주식 1년 수익(`yearly` 최근 1년), 시장과 비교 타일·페이지(1개월 = 최근 1개월 그대로 — 월 탭 Hero와 기간이 달라졌다, 후속 판단)
- 회귀 `finance/__tests__/profit-mtd-5255.test.ts`, `api/finance/profit/__tests__/route-mtd-5255.test.ts`, `activity/__tests__/stock-hero-label-5255.test.ts`, 갱신 `profit-year-tab-5254`·`profit-period-anchor-5254`·`profit-dates`

## 2026-12-08 (5.254)
### 주식 연 탭을 올해 기준으로·기간 기준일 캐시 고착 수정 (#558, risk:medium, 운영 이상 빠른 경로)
- 왜: 성과 › 자산 변화 › 주식 › 연 탭이 `1년 주식 수익 25.11.14 → 26.12.7`로 보였다. 서버는 요청마다 기준일을 새로 계산하지만 클라이언트 캐시 토큰(`getProfitCacheToken`)이 monthly=`YYYY-MM`, yearly=`YYYY`라 그 달·그해 첫 응답의 기준일이 월말·연말까지 재사용됐다. 또 전체 자산 연 탭·시장과 비교(올해)는 달력 기준인데 주식 연 탭만 최근 1년이었다
- `profit-utils.ts` `getProfitCacheToken`: monthly·yearly도 KST 날짜 토큰(weekly·ytd와 동일, daily만 `{국내}_{해외}` 기준일). 옛 `…:monthly:2026-12:…`·`…:yearly:2026:…` 키는 토큰 불일치로 적중하지 않고 진입 정리(`prunePeriodProfitCache`)가 지운다
- `profit-chart.tsx`: 연 탭 기준가 조회만 `REF_FETCH_PERIOD.yearly = "ytd"`(직전 해 마지막 거래일 종가, 서버 `period=ytd`·`pickYtdStartPrice` 재사용 — 시장과 비교(올해)와 같은 캐시 키), `getExpectedRefDate("yearly")` = (Y−1)-12-31(주말이면 금요일), Hero 제목 `1년 주식 수익` → `올해 주식 수익`. 일·주·월 정의·문구 그대로
- 성적표(`asset-report-view.tsx` `yearly`, 최근 1년)는 정의 그대로, 날짜 토큰으로 고착만 해소
- 1/1~첫 거래일 전: 시작·끝 종가가 같은 날이라 `12/30 → 12/30`·0원(첫 거래일 종가 확정 뒤 값이 생김). 한계: 1/1 KST 새벽(미국 12/31 장 마감 전)에 처음 열면 해외 시작 종가가 12/30으로 받아져 그날 자정까지 유지(시장과 비교 올해와 같은 기존 동작, 후속)
- 서버 호출: 월·성적표 1년 기준가를 기기당 달·해 1회 → 하루 1회 조회(주 탭과 같은 빈도). KIS 호출은 서버 캐시(종목·날짜) 미스일 때만이라 종목·기준일당 1회. 서버 TTL·API·저장 스키마·저장 키·서버 전송 변경 0
- 회귀 `finance/__tests__/profit-period-anchor-5254.test.ts`, `activity/__tests__/profit-year-tab-5254.test.ts`

## 2026-12-08 (5.253)
### 달·해 마지막 날 고친 값이 결산 끝값에 남도록 (#550, risk:medium)
- 왜: 편집 뒤에는 오늘 일별 행만 다시 계산돼(#252), 이번 달 월 행·올해 '자동' 년도별 항목은 진입 시점 값으로 남았다. 말일에 잔액을 맞추고 닫으면 다음 달 월 결산·1월 '지난해 결산' 끝값과 #547 캡션이 편집 전 값을 보여 줬다(같은 달·해 안에서는 라이브 표시라 안 보임)
- `asset-data-context.tsx` 편집 디바운스(800ms): `refreshAfterEdit`(일별 성공 시에만 `refreshCurrentMonthRow`로 이번 달 월 행 1줄 재계산, 행 없으면 생성 0) → `withCurrentYearAuto`(올해 항목 note가 `자동`이고 값이 다를 때만) → `saveAssetDataNotify` 1회. 편집 신호를 쏘지 않아 push는 편집 1회당 1회 그대로
- 쓰기 0 조건은 일별 행과 같다: 일요일, 자정 경과(`lastSnapshotRef.date ≠ 오늘`), 보류·읽기 전용, 잠금·체험·preview·복원 직후. 지난 달·해 소급 0, 결산 계산식·화면·문구 변경 0
- 결산 수치 변경 선언(C143): 30일 넘어 돌아온 사용자의 홈 Hero '마지막 방문 이후'와 성과 허브 '이번 달 진행 중' 시작값이 편집일 값이 된다. 편집일에 이미 반영한 변화가 다시 보이던 가짜 변화가 사라진다(예: 10/15 편집 +200만 → 12/8 종전 `+200만원 · 신규 현금` / 5.253 `10월 이후 변동 없음`). 30일 안 복귀(#252)와 같은 결과다
- 한계: 말일이 일요일인 달(2027-01-31부터)·화면을 켠 채 자정을 넘긴 세션은 종전과 같다(후속)
### 용량 부족 때 스냅숏 기록 무음 소실 차단 (#551, risk:medium)
- 왜: pull·가져오기의 일별·월별·장기 아카이브 쓰기, 보관본 복원의 아카이브 쓰기, 30일 롤링 이관이 QuotaExceeded를 삼켜 `ok`로 끝나고 기록(최대 30일·13개월·아카이브 전체)이 사라졌다
- 불변식: 교체·이관 대상 기존 행은 대체 위치 쓰기가 성공한 뒤에만 지운다. ① `applyImportedPayload`: 일별·월별·아카이브를 각각 `setItemRelievingArchive`로 쓰고, 못 쓰면 `revertToRaw`(교체 전 원문)로 되돌린 뒤 throw → 기존 pull 실패·가져오기 실패 표시 ② `restoreSnapshots`: 아카이브 쓰기 실패를 throw → 기존 `write-failed` 되돌리기, `restoredAsExpected` 확인 뒤에만 성공 ③ `saveSnapshots`: `archiveExpiredDaily`가 이관 실패 시 밀려난 행을 일별에 남김
- 교체 구간 동안 그 교체가 만든 교체 직전 risk 보관본은 줄이기 대상에서 뺀다(`protectedArchiveAt`, C219). 일상 보관·이전 보관본은 줄여 쓴다. `writeDailyArchive`·`archiveDailySnapshots`는 성공 여부를 돌려주고 쓰기 함수를 주입받는다
- 동작 변경: 제거 pull·가져오기·복원 중 본 키 쓰기가 용량 부족이면, 종전에는 방금 만든 교체 직전 보관본까지 비우고 성공했지만 이제는 되돌리고 실패한다(기록 손실 0). 저장 공간이 계속 가득이면 기존 pull 실패 표시가 반복되고, 공간을 확보하면 다음 확인 때 다시 시도한다
- 저장 스키마·저장 키·서버 전송·문구 변경 0. 새 알림 0
### 주식 없는 기기의 '시세가 이미 최신이에요' 알림 제거 (#552, risk:low)
- 왜: 현금만 적은 첫 사용자가 첫 저장 직후 저장 확인 + 받은 적 없는 시세 알림 2건을 봤고, 주식 없는 보유자는 열 때마다 봤다
- `shouldNotifyStockUpToDate(data, silent)`(= `!silent` && 티커 있는 주식 ≥1)로 `syncTodayStockPrices` 두 곳의 알림 조건 교체. 시세 받기 절차(epoch·실패 목록 초기화·스냅숏 차단 해제)는 그대로

## 2026-12-08 (5.252)
### 이전 상태 복원 시 30일 밖 일별 기록 소실 수정 (#553, risk:medium, 운영 이상 빠른 경로)
- 왜: `restoreSnapshots`가 보관본 일별 행 중 30일 밖 행을 장기 아카이브로 옮긴 직후, 아카이브 병합을 **복원 전 원문**(`current.extras`) 기준으로 다시 써 방금 옮긴 행을 덮었다. 보관본에 장기 아카이브가 들어 있으면 용량과 무관하게 항상 발생했고 결과는 `ok:true`라 드러나지 않았다. 30일 넘게 지난 보관본뿐 아니라 1~2일 지난 보관본의 30일 경계 행도 같은 방식으로 사라졌다(복원 전 상태가 다른 이력일 때)
- `asset-storage.ts` `restoreSnapshots`의 아카이브 병합 상대를 `readDailyArchive()`(지금 저장된 아카이브)로 교체 1곳. 같은 날짜는 보관본 값 우선 그대로
- 저장 스키마·저장 키·서버 전송·화면·문구 변경 0. 용량 초과 쓰기 실패 경로는 #551(다음 릴리스). 회귀 `__tests__/restore-archive-loss-5252.test.ts`

## 2026-12-08 (5.251)
### 1월 지난해 결산 끝값에 기록일 표시 (#547, risk:low)
- 왜: 1/1~1/10 연 탭 닫힌 결산 Hero는 `2025년 말 → 2026년 말`과 끝값만 보여, 12/24에 마지막으로 저장한 값이 12/31 값처럼 읽혔다(월 탭은 `6/30 → 12/24`). 캡션 대상이 시작값(`heroPrev = t.start`)이었는데, 1월 첫 저장의 13개월 정리(`pruneMonthlySnapshots`)로 시작값 해(2025) 12월 스냅숏이 지워져 그 캡션은 늘 날짜 없는 문구였다
- `net-asset-chart.tsx` 닫힌 결산 분기의 캡션·[고치기] 대상을 끝값(`t.end`)으로 교체 1줄 → `2026년 말 값은 12/24 기록이에요 · 고치기`. 값 불일치·`date` 없음은 기존 폴백, 직접 입력은 캡션 없음. 이 모드의 시작값 캡션은 내림(캡션 1개). 열린 해(1/11~12/31)는 시작값 기준 그대로
- 저장 스키마·저장 키·서버 전송·문구·함수 추가 0
### 공유 받기 뒤 증감 귀속·업그레이드 첫 실행 [보기] 가림 (#548, risk:low)
- B1 왜: 공유 받기는 통째 교체인데 교체 판정 `REPLACE_REASONS`가 `restore`·`import`만 봐, 받은 날 홈·성과가 '이전 내 기록 → 공유 자산' 차이를 `시세 하락`처럼 보여 줬다. `share` 추가 → #542·#545와 같은 숨김. `connect`는 스냅숏 병합·같은 금고 재연결에도 붙어 제외
- B2 왜: 업그레이드 첫 실행의 마이그레이션 보관 토스트 [보기]를 진입 시세 토스트가 덮을 수 있어 `runBootstrap`의 `initAndSync` 3곳을 `{ silent: hasActionToast() }`로 부른다. 실측 결과 운영 경로에서는 그 토스트가 **애초에 화면에 뜨지 않았다**(루트 layout의 `<Toaster />`가 `{children}` 뒤 형제라 (main) 트리 effect의 선발행분을 구독 전에 놓침 — sonner 상태에만 남아 `hasActionToast()`가 세션 내내 true). `<Toaster />`를 `{children}` 앞으로 옮겨(1줄, 고정 위치라 화면 불변) 해결
- 저장 스키마·저장 키·서버 전송·문구 변경 0. 한계: 같은 내용 공유(보관 안 쌓임)·보관 3칸 밀림은 #542와 같다

## 2026-12-07 (5.250)
### 복원 후 뒤로가기·변화 요약 귀속 수정 (#541, #542, risk:low)
- #541 왜: 바꾸기 완료 뒤 복원 흐름이 쌓은 `#more` 기록 1~2칸이 남아 브라우저 뒤로가 같은 더보기에 1~2회 머물렀다. `rewindRestoreHistory(done)`가 카운터를 비우고 `history.go(-n)`으로 먼저 되감은 뒤(popstate 처리 후) 홈을 쌓는다 → 뒤로 1회 = 더보기, 2회 = 더보기 진입 전 화면. 쌓인 기록 0이면 즉시, popstate가 없으면 500ms 뒤 진행. 깊이 맞추기·popstate 처리는 `syncRestoreHistory`·`onRestorePop`으로 분리(동작 동일, 실행 테스트용)
- #542 왜: 홈 변화 요약은 '시작 기록 → 지금'의 차이를 원인으로 나누는데, 그 사이 보관본 복원·백업 파일 불러오기로 상태를 통째로 바꾸면 사라진 자산이 `부동산 매도`처럼 사용자 행동으로 귀속됐다. `hasReplacedSince(구간 시작일)`(보관 항목 reason `restore`·`import`의 시각, KST)이 참이면 홈 Hero가 보류(#534 M2)와 같은 방식으로 증감·원인 줄을 숨기고 순자산만 남긴다(C220). 다음 날부터는 바꾼 뒤 기록이 시작점이라 평소대로. 일반 삭제·매도 표시 불변
- 저장 스키마·저장 키·서버 전송·문구 변경 0. 한계: 자산 변화(일·주·월) 화면의 원인 줄은 이번 범위 밖(종전 계산 그대로)
### 복원 직후 [되돌리기] 가림·자산 변화 화면의 복원 차이 표시 수정 (#544, #545, risk:low)
- #544 왜: 바꾸기 직후 백그라운드 시세 갱신(`initAndSync`)이 띄우는 `시세가 이미 최신이에요` 토스트가 완료 토스트 위에 쌓여 약 1~3초 [되돌리기]가 눌리지 않았다. `initAndSync(data, { silent })` 옵션을 추가해 환율·시세·스냅샷 세 단계에 그대로 넘기고(기본 false = 종전), 복원·파일 바꾸기 완료(`use-restore-apply`)만 `silent: true`로 부른다. 갱신 자체·6초 유지·stale 제외(D-1)·C224는 그대로
- #545 왜: #542는 홈만 숨겨, 성과 › 자산 변화(일·주·월·연)·허브 `최근 7일` 행에는 복원 차이가 `어제 → 지금 −4억`·`기록 안 된 변화 추정`으로 남았다. 같은 보관 항목 날짜를 구간 단위로 보는 `replacedWithin(dates, from, to?)` + `useReplaceDates()`로 #534 보류 숨김과 같은 자리에서 증감·원인을 숨긴다(순자산 숫자·막대 높이 유지, 새 문구 0 — 값 칸은 기존 `—`). 구간: 일·주 = 비교 시작 기록 → 지금, 월 = 결산 창 시작 기록 → 끝 기록(진행 중은 지금), 연 = 직전 해 말(첫 해는 시작일) → 그 해 말(진행 중은 지금), 막대 = 앞 칸 → 그 칸. 구간 밖(이전 달·이전 해·다음 날부터)과 일반 삭제·매도는 종전 표시
- 저장 스키마·저장 키·서버 전송·문구 변경 0. 순자산 벤치마크는 '지금 상태' 비교라 대상 아님. 한계: 판정 근거가 롤링 보관(risk 3건)이라 보관이 밀려나면 그 구간 증감이 다시 보인다
### 공유 받기 직후 [되돌리기] 가림 수정 (#546, risk:low)
- 왜: `#share=` 링크로 바꾼 뒤 1.5~3.0초 `시세가 이미 최신이에요` 토스트가 공유 완료 토스트의 [되돌리기]를 덮어 눌리지 않았다(#544와 같은 구조). `applySharedData`가 `initAndSync(data, { silent: true })`로 부른다(갱신 자체·6초 유지·D-1 그대로)
- 같은 구조 전수 확인: 동기화 pull(덮임 `[확인하기]` 12초·제거 보관 `[보기]` 8초)·동기화 연결(연결 보관 `[보기]`)은 액션 토스트가 실제로 떠 있을 때만 silent — `toast-ids.ts` `hasActionToast()`(sonner 활성 토스트 중 `STALE_EXEMPT_TOAST_IDS`). pull은 토스트를 띄운 뒤에 `initAndSync`를 부르도록 호출 위치만 내렸다(동기화 데이터 처리 변경 0). 액션 토스트가 없는 일상 pull·앱 열기·구 가져오기는 시세 토스트 종전대로
- 저장 스키마·저장 키·서버 전송·문구 변경 0. 한계: 앱 시작 때 마이그레이션 보관 `[보기]` 토스트 + 진입 시세 토스트 조합은 미적용(미실측)

## 2026-12-07 (5.249)
### 이전 상태 복원·불러오기 통합 (#538, risk:high)
- 왜: #534(5.247)가 덮어쓰기 직전 원문을 이 기기에 보관하지만 확인·복원할 화면이 없고 사용자는 보관 사실도 몰랐다. 가져오기도 '되돌릴 수 없으니' 안내라 실제와 달랐다
- 더보기 `데이터 백업`→`백업 저장하기`, `데이터 가져오기`→`불러오기·복원하기`(설정 화면 변경 0). 1단계 `어디서 불러올까요?`(백업 파일 / 이 기기에 보관된 이전 상태, 보안 문구 S-1) → 2단계 미리보기(파일·보관본 공용, 지금 → 그 상태·사라져요/생겨요/값이 달라요·자세히·S-2) → 조건부 확인창(armed·보류·밀림일 때만) → 완료 토스트 1개+[되돌리기]
- 보관 항목에 선택 필드 `reason`(10종) 추가(키·`v:1`·kind enum 불변, 5.245~5.246 코드가 읽어도 무해). `restoreArchivedEntry(at)`: 고른 보관본을 빼고 지금 상태를 같은 risk 슬롯에 넣는 교환을 한 번의 `writeArchive`로 하고, 실패하면 본 키 불변(S6). `share_owner_id`는 복원 제외, 스냅샷 3종은 병합(손실 0)
- 조용히 보관된 순간(pull 제거·다른 창 병합·마이그레이션·동기화 연결) 알림 `이전 상태를 보관했어요`[보기](고정 id `archive-saved`, 8초). 확인창 [바꾸기]는 destructive → brand(공유 받기 포함), '되돌릴 수 없으니' 문장은 보관 안내로 교체
- 서버 전송 증가 0: 보관 키는 백업 파일·동기화 payload·공유 토큰에 없음(테스트 고정). 새 소식 해당 없음(대표 확인 후 결정)

## 2026-12-07 (5.248)
### 성과 연 탭 올해 끝값을 지금 순자산과 일치 (#535, risk:medium)
- `withDisplayCurrentYear`가 올해 항목이 있으면 지금 순자산으로 바꾼 사본을 돌려줌(없을 때 추가는 `{append}` 옵션, 체험만). 연 탭 `yearData`가 운영·체험 공통으로 경유 → Hero 끝값=올해 막대=결산 합계=홈 순자산
- 닫힌 결산(1/1~1/10)·직전 해 저장값 불변, 저장·스키마·JSX·문구 변경 0

## 2026-12-07 (5.247)
### 저장 데이터 읽기 실패 시 덮어쓰기·확산 차단 (#534, risk:high)
- 본 키를 항목 단위로 읽어 읽지 못한 항목은 원문 그대로 보류(저장 때 재부착·백업·push로 이동), 나머지는 평소처럼 사용. 전체를 읽지 못하면 읽기 전용(저장·push·자동 pull 거부, 원문은 새 키 `secretasset.asset_data_unreadable`에 복사)
- push 차단 (a)(b), pull 조건 P(원격이 전부 지우면 확인), 교체 전 보관 복사(실패 시 원문 내려받기 강제), 보류·읽기 전용 중 스냅샷·올해 자동 기록 쓰기 0, 보류 자산·거래 '존재' 인정(고아·분류 표시·짝 기록), 실물 미지 type 보존
- 하위호환: 기존 저장 키 스키마 불변·새 키 1개 추가만(구버전이 새 데이터를 읽는다), zod 저장 스키마 강화 0. 문구 S1~S6 대표 확정본
- 대표 조건 반영: 모든 외부 덮어쓰기 전 보관(일상 routine 1칸 + 위험 risk 고정 3슬롯), pull 저장 실패 되돌리기, 마이그레이션 보관, 낡은 탭 저장 3자 병합·보관, 대기 편집 pull은 risk 보관, #84 기준 확보, 자동 pull S6 세션당 1회. 동기화 비정상 타이밍 진단 표는 이슈 dev-notes

## 2026-12-07 (5.246)
### 입력·계산 결함 묶음 (#533)
- 숫자 입력: 소수점·부호·상한을 조용히 지우던 동작을 거부+안내로(`guardNumberInput`, 4경로), 수량·단가 상한과 거래 합계 가드. 저장 스키마 변경 0
- 전량 매도 후 재매수 종목의 거래 삭제 롤백이 평단 미상이면 확인창으로(180→60 오답 차단)
- `formatPeriodBetween` 월말 시작일 경계 보정(1/31→3/1 등)
- 상세 허브 주식 줄 손익을 상세 헤더와 같은 `computeStockTotals`로(환차 포함)
- qa 수정: 코인 거래 삭제도 평단 미상 확인창(`finishRollback`), 앞선 매수 삭제는 평단 확정이라 입력 요구 없음, 저장된 소수 값은 Backspace로 줄일 수 있음(삭제 방향 입력 통과)

## 2026-12-07 (5.245)
### 자산 업데이트 시트 중복 알림 정리 (#531)
- FAB가 이어서 맞추기로 복귀시킨 저장은 시트 인라인 알림만 보이고 성공 토스트는 생략(9경로 13곳, `consumeSheetResumed`). 실패·되돌리기 토스트·거래 입력은 유지
- 인라인 알림 live 컨테이너를 시트에 상시 마운트하고 문구는 다음 프레임에 채움(스크린리더 안내)

## 2026-12-06 (5.244)
### 토스트 하단 버튼 가림 해소·다크 라벨 배지 대비 (#529)
- 토스트 오프셋 규칙 3개 추가(R4 브라우저 FAB 바 / R2 holdings 인식하기·취소 / R1 FAB 시트 완료), 상단 이동·sonner.tsx 변경 0
- `primary.badgeText` 다크 `text-primary` → `text-indigo-300`(선택 행 회색 면 위 대비)
- qa 수정: R4 `:where()`로 특이도 (0,1,1) 하향(브라우저에서 R1·R2·푸터를 덮던 문제), R2 `max(145px, 50dvh-188px)`, 라이트 `text-primary` 4곳(직접 설정 칩·번호 원·menuBadge) → indigo-700(다크 유지)

## 2026-12-06 (5.243)
### 자산 업데이트 후속 색 정리 (#527)
- 글자색 클래스만 교체(문구·레이아웃·저장 0): 인식 실패 제목·forms 경고(amber/orange 글자)·cloud-sync·pwa·profit-chart·거래정지·집중도 높음 글자를 `warningText` 단일 토큰으로 통일(아이콘·테두리 유지), `국내`·`유사` 배지 글자 `badgeText`, 오래된 백업 경과·알림 권한 안내·결산 AI 안내·ratio 오류 배지 글자 `warningText`(amber-800/다크 orange-400, 신규 의미 토큰 1개)

## 2026-12-06 (5.242)
### 자산 업데이트 아이콘 영역 정돈 (#525)
- 흐름 통일 ③: 입력 폼·holdings-resync·relink 박스 제거(클래스·래퍼만), holdings-resync 드롭 영역도 `ScreenshotUploadRow`(7곳 통일)
- 흐름 통일 ②: 스크린샷 가져오기 6곳 공용 업로드 행 `ScreenshotUploadRow`, 안내·pill·경고·충돌·미리보기 박스 제거, 복귀 알림 줄 박스 제거
- 흐름 통일 ①: 방식 선택 큰 행·헤더 뒤로, 입금/출금·상환/추가 대출·공통/개별·중복 처리를 SEGMENT로, 예상 잔액을 금액 바로 아래로
- 색 타일·목록 박스 제거 → 박스 없는 헤어라인 설정형 목록, 단색 라인 아이콘, 라벨 `text-base`. 1depth 부제 유지. `LAYER_TILE_*`·`ASSET_TILE_COLOR` 삭제

## 2026-12-06 (5.241)
### iPhone PWA 알약 축소·시트 하단 여유 (#523)
- 알약 축소 훅이 nav가 늦게 그려지면 붙지 않던 문제(ref null) 수정, 내부 컨테이너 스크롤 수신·키보드 판정 120px 임계·스크롤 클램프
- 시트·입력 창 하단 여유 = 홈 바 + 24px(PC 불변)

## 2026-12-06 (5.240)
### 자산 업데이트 단순화 D안 (#521)
- 시트 1depth 큰 선택 2개 → 2depth(보유 자산군만 + `+ 자산 추가` 접힘 / 매수·매도 4행), 뒤로 40px, 마지막 2depth 메모리 재진입(저장 키 0), 환율 줄·섹션 라벨·설명 제거, 라이트 색 타일(`LAYER_TILE_LIGHT`)

### PWA 스크롤 중 하단 알약 축소 (#520)
- 설치 앱 모바일 알약이 스크롤 중(방향 무관) scale .75로 축소, 정지 450ms·끝 도달·터치·키보드/시트 시 복귀. `usePillShrink`·`decidePillShrink`, reduced-motion 끔

## 2026-12-06 (5.239)
### 선택 파란 줄·홈 도넛 위 메뉴 제거 (#518)
- 세그먼트·탭 선택 하단 brand 언더라인 제거(`SEGMENT_UL_DARK`·`SEGMENT_TABS_UL_DARK`·`.seg-ul`·`SegmentUnderline` 삭제). 선택 면·누름·글자 pop 유지
- 홈 도넛 위 텍스트 메뉴(전체·금융자산·부동산·부채) 제거. 도넛 조각·범례 필터 동작 유지, 도넛 가운데 순자산을 누르면 '전체'(`donut-center-all`, 무동작 시 aria-disabled). 홈 stagger 순서 도넛 1·세부 분포 2·팁 3

## 2026-12-06 (5.238)
### 앱 전체 인터랙션 (#517, 규칙 단일 출처 `interaction.md`)
- 누름 등급 `.tap`(G1 .88/.90/.86·G2 .92·G3 .975·G4 눌림 면) + 복귀 300ms 스프링. `Button`은 `transition-[…transform]`이 `scale`을 전환 대상에 넣지 못해 눌림·복귀가 스냅이었음을 확인하고 공용 수정(238+아이콘 28 자동). Checkbox 체크 스프링·Switch thumb 스프링·scaleX 1.18·아코디언 chevron/fade·Select 트리거
- G2 버튼 누름 .94→.92(대표 결정, `--tap` 값만)
- 대화상자 .94 280ms·시트 360/240ms·Popover 180ms. 직접 `active:scale-[.96/.98/.99]` 31파일 치환(잔존 0), 카드 G3, 행·raw `<button>` 96곳 G4. `transition-all` 소스 0
- 화면 영역: `navKind`(push/back/none, 저장 0)로 앞으로 이동만 fade+6px 280ms(`ENTER_VIEW`), 홈 카드 2~6번째 stagger 40ms 세션 1회. 금액 숫자 불가침(카운트업 없음)
- #517 후속(qa 1회차): 진입 애니메이션 fill-mode both→backwards(fixed 기준 박스 회귀), 소형 버튼 tap-icon·둥근 눌림 면, 레거시 active:scale 잔존 0, raw button 36곳 G1~G3 상향, 홈 stagger에 분포 블록 추가(순서 1~4)
- #516 qa 수정: 라이트 세그먼트 언더라인 추가, 소형(<32px) 언더라인 간격, 하단 4칸 아이콘 래퍼 32px, 상단 눌림 면 :active 우선, 선택 pop 글자 span 한정
### 폴리시 라운드 (#516, 다크 세그먼트 C안·상단 I-1·하단 알약 모션·홈 종가 줄)
- 세그먼트: 선택 칸 다크 = foreground 10% 면 + brand 2×16 언더라인(#515 brand ring 대체, 트랙 대비 ≥3:1 vitest). `InlineSelector` 이동 언더라인·누름 .92·글자 pop. 라이트도 언더라인 추가(면 유지, #516 qa)
- 상단: 더보기·설치·인증카드 박스 제거, 아이콘 24px만(인증카드 brand·나머지 foreground 70%), 누름 때 원형 면·scale .88·인증카드 채움. `HEADER_GHOST_DARK` 폐지
- 하단 알약(모바일 설치 앱): 칸 누름 .87·활성 bounce 1.22·outline→filled 차오름·아이콘 24px. PC 상단 내비 diff 0
- 홈: `주식 12/4 종가` 줄 평소 제거, 시세 받기 실패 `N종목 이전 시세`만 남김(`homePriceAsOf`). 저장·서버 변경 0
### 하단 메뉴 플로팅 알약 (#514, 설치 앱 한정)
- 모바일 설치 앱 하단 4칸을 플로팅 알약으로(칸·순서·라벨 불변). 본문 하단 여백 6.75→7.5rem, scroll-to-top 7→8rem+safe, 토스트 오프셋 알약 상단+12px. 브라우저 FAB 바·PC 상단 내비 diff 0
### 자산 업데이트 1단계 — 매수·매도 상단 이동·입력/가져오기 창 공용 셸 (issue-5.238, #509, risk:medium)
- 공용 셸 `ModalShell`·`ModalFooter`(`components/ui/modal-shell.tsx`) 추가. 입력 10종 + 스크린샷 가져오기 6종을 머리 고정(제목·닫기 X 40×40)·본문만 스크롤·푸터 sticky(버튼 40px, 저장 `type=submit` 유지)·높이 `calc(100dvh-48px)` 이하로 통일. 하단 인셋 `var(--sa-bottom, env(safe-area-inset-bottom))`. `dialog.tsx` 기본값 diff 0
- FAB 시트: 하단 sticky 거래 푸터 삭제, 보유 직행 목록 위에 `매수·매도 기록` 블록(칩 `주식·코인·현금·대출` 40px, 기존 거래 단계 행과 같은 dispatch를 `startTrade`로 공유). 시트 머리 고정·모바일 닫기 X·본문만 스크롤(`fab-sheet-body`)
- (ui 검수 수정) ModalShell 푸터 하단=창 하단(본문 하단 padding 0·`-mb` 제거), 푸터 위 h-7 스크롤 페이드(`data-more`), 모바일(<640) 바닥 시트 `rounded-t-2xl`(데스크톱 중앙 다이얼로그 유지, `dialog.tsx` diff 0), `SheetContent closeLabel`(FAB PC 닫기 `닫기`)
- **2단계(#511)**: FAB 첫 화면 단일 `home`(허브·`directList`·행 연필·`잔고 그대로…` 캡션·거래 단계 삭제). 제목 `자산 업데이트`, 블록 ①`매수·매도 기록`(항상) ②`지금 잔고로 맞추기`(보유분, 주식·코인·현금·대출·부동산·실물 고정 순서, `asset-row-*`, 맞춘 날·30일 이상/기록 없음 `stale-tag` `오래됨`, `이 기기에서 맞춘 날 기준`) ③`새로 추가`(미보유+과거 순자산) ④환율 1줄. 계산은 `lib/asset/update-sheet.ts`. 부동산·실물 행 = 기존 `trigger-edit-*`(1건 바로, 2건 이상 상세 탭). 맞춘 날: 거래 저장 5경로(주식 거래 입력·스크린샷·코인 거래 입력·현금 입출금·대출 상환/추가)가 `markCategoryRefreshed(cat,{notify:false})`(기존 키·필드, 연결 계좌 자동 차감·삭제는 미기록). GA `feature_use` `asset_update_open` → `자산 업데이트 열기`(열림 1회, 파라미터 0)
- **#512 팔레트 3색 단색 A안**: `--accent-blue/sky/yellow/red`(MAIN_PALETTE [0][9][3][1]과 같은 값, 동기화 vitest). 다크 한정: 순자산 Hero 상단 2px×40px 단색 막대(파랑60·하늘25·노랑15), 잠금 자물쇠 44px 단색 링(파랑·노랑·빨강 1/3)·PIN 점(파랑·노랑·빨강·하늘). 그라데이션·blur 0, 신규 hex 0, 라이트 diff 0
- **#512 확장(인증카드)**: `SHARE_SAFE_PALETTE`를 `MAIN_PALETTE` [0,3,5,8,4,9,1] 참조 7색으로(구 `PORTFOLIO_PALETTE` 10색 폐기, 신규 hex 0), 압정 `SHARE_PIN_COLOR`=`MAIN_PALETTE[1]`, 빨강은 7번째만. 주식 현황 비중바·포트폴리오 도넛·분야 막대·쪽지가 홈과 같은 계열로(공유 이미지 색 변경). 동기화·라벨 4.5:1 vitest
- 거래 스크린샷 2종 `다시 촬영` 버튼 outline → secondary(테두리 버튼 0 규약). 저장 스키마·키·동기화·서버 전송 diff 0. 허브·행 순서·문구는 2단계
- **#513 다크 고급화 A안 + 전 레이어 통일(다크 한정, 라이트 diff 0)**: 다크 `--popover` = `--card`(#191c22)로 전 레이어 면 통일, `LAYER_ACTION_DARK` 값 교체(4% + 헤어라인), 레이어 내부 하드코딩 `dark:bg-muted`·`foreground/10` 약 20파일을 상수 참조로 치환, Dialog·AlertDialog·Sheet·Popover·Select·토스트·검색 드롭다운·차트 툴팁 경계(ring/shadow), ModalShell 구분선 white/7%·취소 고스트, 칩 고스트(`LAYER_GHOST_DARK`), FAB 행 아이콘 타일(`ASSET_TILE_COLOR` 자산군 고정 4색 12% 틴트), 입력 칸 white 3% + ring 12%. `subCard`는 구 popover 값 고정(비레이어 diff 0). 신규 hex 0, 저장·동기화·서버 전송 0
- **#513 수정(qa·ui)**: 그룹 안 보조 글자 foreground/70(≥7:1 측정 테스트), 레이어 안 `button.bg-secondary`·세그먼트 고스트/brand 선택(globals 레이어 한정 규칙, 포커스 ring 보존), 금액 빠른 칩 히트영역 40px, SelectItem focus white 7%, 스크린샷 선택 행 brand 40% ring, prompt 미리보기 탭 brand 선택
- **#513 재수정**: 레이어 행 hover 면(rgb 53,56,61) 위 보조 글자 foreground/80(7.46:1, 70%는 6.18). design-system에 '레이어 한정 CSS 오버라이드' 등재
- **#515 인증카드 팔레트·세그먼트·버튼 통일**: `SHARE_SAFE_PALETTE` = `MAIN_PALETTE[0,3,1,5,4,8,9]`(빨강 3번째·앞 3색=홈 3색, 하늘 7번째). 세그먼트 `SEGMENT_*` 토큰 단일 출처(InlineSelector·report-tabs·prompt 탭·GrowKindTabs·tabs.tsx), #513 레이어 한정 CSS(radiogroup·button.bg-secondary) 삭제. Button secondary 다크 전역 고스트, 직접 `bg-secondary` 버튼 6곳 고스트, 상단 더보기·설치 고스트(`HEADER_GHOST_DARK` ring 40%). 라이트·저장·서버 전송 변경 0.

## 2026-12-06 (5.237)
### 결산 가이드 주 버튼 도착지 (issue-5.237, #507, risk:low)
- `/guide/year-end` 주 버튼을 `예시로 올해 결산 보기`로, 이동을 `/?trial=1#activity/netasset`(체험의 자산 변화 연 탭)으로. `guide-actions`는 이동 대상을 `cta.href`로 읽어 다른 가이드 10편·웰컴은 주소 동일(diff 0). 저장·서버·동기화 0, 클래스 diff 0
- 옛 해시 `netasset`이 새 입구의 정본이라 지우지 못하게 테스트·주석으로 고정. `ga.ts` 구성 화면키 주석을 실제 사용처로 정정(동작 0)

## 2026-12-06 (5.236)
### 백업 안내 유예 기준·공유 링크 받기 확인·동기화 코드 문구 (issue-5.236, #503~#505, risk:medium)
- 백업 안내(#503): 이력 없음 유예를 `assetData.lastUpdated`(시세 반영 저장마다 갱신) 대신 자산·부채 id 등록일 최솟값(`backupGraceStartIso`, `assetIdRegisteredDate` 재사용)으로. id를 못 읽으면 lastUpdated 폴백. 저장 쓰기 0·키 diff 0. 자산 최신화 팁 diff 0.
- 공유 링크 받기(#504): 브라우저 + 로컬 자산 있음이면 토큰 GET 전에 `ImportConfirmHost`(kind "share") 확인. 초기 진입·hashchange 2경로(`decideShareEntry`). 취소 = 토큰 소비 0·`share_restore declined`. 설치 앱 무시 유지.
- 동기화 코드 카드(#505): 제목 `동기화 코드`, 본문을 다른 기기·홈 화면 앱·금고 암호 사실로.

## 2026-12-06 (5.235)
### 절세 시뮬 문구·수량 버튼, 거래 내역 빈 목록 문구 (issue-5.235, #499~#501, risk:low)
- A1: 계산 기준 수수료 줄을 실제 계산대로 정정(`판 거래는 기록된 매도 수수료만 빼고, 매수 수수료와 지금 팔 때 수수료는 빼지 않았어요`). 계산 diff 0
- A2: 수량 조작 버튼 ±5 제거, 남은 6개(전량·공제 한도 칩·-10·-1·+1·+10) 높이·폭 40px. `number-input.tsx` diff 0
- B: 현금·코인·대출 거래 내역 빈 목록을 `아직 … 기록이 없어요`(대상 전체 0건)와 `이 조건에 맞는 기록이 없어요`(필터 0건)로 구분, 주식은 필터 문구만 맞춤
- C: 주식 추가 검색 실패 시 이전 목록 제거는 DOM 테스트 환경(jsdom) 부재로 재현 vitest를 못 만들어 이번 릴리스에서 제외

## 2026-12-06 (5.234)
### 증감률 규칙 통일·동기화 시각 날짜·대출 기간 달력 계산 (issue-5.234, #495~#497, risk:low)
- A: 순자산 증감률을 `heroPct(delta, start)` 하나로 통일(`lib/report/hero-cause-display.ts`). 시작값 ≤ 0이면 % 숨김(홈 Hero는 괄호 덩어리 없음), 시작값 > 0은 기존 값 동일. 표기는 ChangeHero·허브도 `formatHeroPct`(U+2212, `-0.0%` 없음). `isBig` 제거는 범위 밖
- B: 동기화 창 '마지막 동기화'를 `오늘 15:12`/`어제 15:12`/`12/3 15:12`로(`lib/cloud-sync/format-synced-at.ts`, KST 달력일). 저장·프로토콜 diff 0
- C: 대출 탭 30일=1개월 근사 함수 제거, `formatPeriodBetween(from, to)`를 `number-utils.ts`에 추출해 `formatHoldingPeriod`와 공용(기존 출력 diff 0)

## 2026-12-06 (5.233 qa·UI 수정)
### qa FAIL·UI 수정 반영 (issue-5.233)
- 올해·미래 연도·오류 시 기존 연도 안내 숨김, 메모 20자 말줄임. 자산 5폼 `noValidate`(한국어 오류 노출)·기존 미래 날짜 수정 시 날짜 칸 안내(`isExistingFutureDate`). PIN 불일치 문구 띄어쓰기·2단계 설명 `PIN_CONFIRM_DESC`. KB 일괄 등록

## 2026-12-06 (5.233 C)
### 앱 잠금 PIN 설정 2회 입력 확인 (issue-5.233, #493, risk:medium)
- 왜: PIN을 한 번만 받아 오타 시 모르는 PIN으로 잠길 수 있었다. 설정 창에서 첫 입력 후 '다음' → 'PIN 한 번 더 입력' → 일치 시에만 저장, 불일치는 안내 후 처음부터(`lib/pwa/pin-confirm.ts` `resolvePinConfirm`). `app-lock.ts` 저장 방식·키·검증, 해제 흐름 diff 0

## 2026-12-06 (5.233 B)
### 자산 매입일·대출일 미래 날짜 차단 (issue-5.233, #492, risk:low)
- 왜: 미래 매입일이면 올해 배당 합이 0원, 실물 매입이 결산 짝짓기에서 빠졌다(qa 재현). 입력 5곳(주식·코인·부동산·실물 매입일, 대출일)에 `max`=KST 오늘 + 제출 시 `isBeyondEntryMax` 검사·'오늘이나 그 이전 날짜를 골라 주세요'(`lib/asset/import-inherit.ts` `maxEntryDate`·`isBeyondEntryMax`·`FUTURE_DATE_MESSAGE`)
- 기존 미래 날짜 데이터는 읽기·표시 그대로, 수정 시 원래 값까지는 허용(더 늦추면 차단). 읽기 스키마·저장 키 diff 0. 거래 역산 기준일은 미재현이라 제외

## 2026-12-06 (5.233 A)
### 작년 말 순자산 폼 검증 강화 (issue-5.233, #491, risk:low)
- 폼 전용 `yearlyNetAssetInputSchema`(`lib/asset/yearly-input.ts`): 음수 허용·0 저장 차단·올해 연도 차단·연도 오류 한국어·기존 연도 안내 1줄. `NumberInput`에 opt-in `allowNegative`(이 폼만). 저장 키·읽기 스키마·addYearlyNetAsset·올해 자동 기록 diff 0

## 2026-12-06 (5.232)
### 성적표 종목 행 막대 시작 x 정렬 (issue-5.232, #489, risk:low)
- 왜: % 열이 `minmax(3.625rem,auto)`라 행마다 열 폭이 달라 막대 시작 x가 어긋났다(320 156.0 vs 152.1, 375 187.0 vs 183.1)
- `stock-label-block.tsx` % 열 폭을 목록 전체 행의 % 최대 글자 수 기준 공통 값(`rateColWidth`: 6자 이하 3.625rem=main 최소, 그 이상 Nch)으로 통일 + `justify-self-end`. 4rem 고정은 332px에서 이름 1→2줄(C186)이라 폐기. 사용처는 asset-report-view 1곳뿐(홈 '내 종목' 별개). 문구·저장 diff 0

## 2026-12-06 (5.231)
### 아이콘 버튼 히트영역 40px 확장·간편 공유 안내 외톨이 줄바꿈 (issue-5.231, #487, risk:low)
- 왜: 삭제·닫기·복사 아이콘 버튼이 24~32px로 눌림 영역이 작았고, 간편 공유 창 안내 문장 끝 '다.'가 홀로 줄바꿈됐다
- A 히트 6곳(cash/crypto/loan 거래 삭제, stock-tab 항목 삭제, real-estate 주소검색 닫기, cloud-sync 코드 복사): 보이는 크기 유지, `relative` + `after:absolute after:-inset-N`로 40x40. 이름(aria-label) 3곳 추가(항목 삭제·주소검색 닫기·동기화 코드 복사)
- B `tool-menu.tsx` 간편 공유 안내 `p`에 `text-pretty break-keep`만 추가(문구 0 변경)

## 2026-12-06 (5.230)
### 결산 가이드 문구 현행화·백업 파일명 KST·간편 공유 PIN (issue-5.230, #485, risk:low)
- 왜: 가이드가 실제 버튼명('매월 결산일을 캘린더에 추가')·불어난 돈 정의(배당 입금 포함)와 달랐고, 백업 파일명이 UTC라 KST 0~9시엔 어제 날짜, 간편 공유 창 입력 칸만 '비밀번호'로 남아 있었다
- A `guide-copy.ts` 불일치 문장 2곳만 수정(+lastModified), B `asset-storage.ts` 다운로드 파일명 `kstTodayString()`(payload·저장 키·가져오기 불변), C `tool-menu.tsx` 라벨 'PIN'(설명 문장 불변). 저장·동기화·서버 전송 diff 0

## 2026-12-06 (5.229)
### JPY 0 환율 이력 방어 (issue-5.229, #483, risk:low)
- 왜: 서버 이력에 JPY 0이 들어오면 앱이 그대로 저장·읽어 일본 주식 일간 손익이 평가액 전체로 튀었다(재현 R1~R6)
- `mergeExchangeHistory`는 USD·JPY 각각 `isValidFxRate` 통과 항목만 기록, `getRatesForDate`는 통화별 무효값을 fallback(현재 환율)으로 대체해 기기에 이미 저장된 JPY 0도 복구. 오늘 환율 캐시 복원(`asset-data-context`)은 JPY 누락·0이면 930. 서버·저장 키·스키마 diff 0

### 거래내역 삭제 확인창 Dialog 통일 (issue-5.229, #482, risk:low)
- 왜: 현금·암호화폐·대출 거래내역의 '기록 삭제'·'반영된 기록 삭제' 확인창 6개가 직접 만든 div(버튼 36px, Esc·초점·role 없음)였다
- 주식 `delete-rollback-dialog`의 `Dialog` 구성·`size="lg" min-h-10`·취소 `autoFocus`로 통일. testid: 기록 삭제 `tx-delete-confirm`(-ok/-cancel) 보존, 반영된 기록 삭제 `tx-reflected-delete-confirm`(-ok/-cancel) 신설. 문구·미리보기·삭제 로직·저장 diff 0

## 2026-12-06 (5.228)
### 일별 스냅샷 요일 판정 UTC화·차트 렌더 중 삭제 제거 (issue-5.228, #477, risk:medium)
- 왜: 음수 시간대에서 `new Date("YYYY-MM-DD").getDay()`가 전날로 판정돼 월요일 행이 일요일로 오판 → 차트 effect가 저장소 원본을 덮어써 행 삭제, 저장 분기는 토요일 키를 오염
- 차트 effect의 setItem 제거(일요일 필터는 화면 표시만), 요일 판정 `isSundayDateStr`(getUTCDay)·토요일 키 `prevDateStr(todayStr)`(`import-inherit.ts`). 저장 키·스키마·동기화 diff 0

## 2026-12-06 (5.227)
### 홈 7일 카드 x축 날짜 라벨 (issue-5.227, #478, risk:low)
- 왜: 좁은 폭(<768)에서 `MM-DD (요일)`이 칸을 넘치거나 날짜 중간에서 접혔다
- `dashboard.tsx` WeekTrendCard 라벨을 날짜/(요일) 2 span으로 분리(<768 2줄·11px, 375↑ 12px, md↑ 한 줄), 칸 `min-w-0`. textContent 불변
- 요일 계산 `weekdayKo`(`getUTCDay`)로 기기 시간대 무관(KST 결과 불변). 저장·동기화·서버 전송 diff 0

## 2026-12-06 (5.226)
### 환율 응답 가드 (issue-5.226, #476, risk:low)
- 왜: `/api/finance?type=exchange`가 503 등으로 `{}`를 주면 USD가 undefined로 state·localStorage에 저장돼 `toLocaleString` 크래시
- `syncTodayExchangeRate`는 res.ok + USD 유한 양수일 때만 반영, `updateExchangeRate`는 비유한수·0 이하 거부(기존 값 유지·sync 날짜 미기록 → 재조회 가능). 공용 `src/lib/finance/fx-guard.ts`(`isValidFxRate`·`isValidExchangeResponse`). 저장 키·스키마·서버 전송 diff 0

## 2026-12-06 (5.223)
### 보안 화면 용어·히트 정돈 (issue-5.223, #468, risk:low)
- 왜: 5.220이 같은 화면에 '비밀번호'와 'PIN' 두 이름을 만들었고, 확인창 설명 줄바꿈 지적(C25)이 매 릴리스 반복됐다
- ③ 잠금 화면·설정 앱 잠금 dialog '비밀번호'·'PIN 번호' → 'PIN'(금고 암호·공유 PIN·1회성 비밀번호 안내 불변)
- ④ 동기화 잠김 `잠금 해제`(lg)·금고 암호 입력(h-10)·`이 기기 연결 끊기`(min-h-10)·선택창 `닫기`(lg) 40px 이상
- ⑤ 공용 `DialogDescription`·`AlertDialogDescription` 기본 `text-pretty break-keep`, 호출부 중복 클래스 제거, 설치 카드(`pwa-install-flow`)는 `break-normal`로 현행 유지
- 선택창 설명 1줄: 컷(데이터 범위 문구라 C26 대조 비용 대비 체감 작음). 저장·동기화·서버 전송 diff 0

## 2026-12-06 (5.224)
### 결산 창 리허설 결함 D1·D2 수정 (issue-5.224, #472, risk:medium)
- D1(체험·데모만): 월 기록은 `DemoSnapshotRebase`가 실시간 시세 배율로 옮기는데 연도별 해 말 값(`linkPrevYearEnd`가 12월 기록에 이은 값)은 JSON 눈금 그대로라 1/1~1/10 월 결산 끝 ≠ 연 결산 끝. `rebaseDemoYearlyEnds`가 기준 12월 기록과 같던 연도 항목을 옮긴 12월 값으로 맞춘다(사용자가 고친 값은 불변). 실사용자 경로·스키마·저장 키·동기화·서버 전송 diff 0
- D2: `PeriodBars` 연 경계 1월 칸 연도 보조 라벨 잘림 — 버튼·라벨 칸 고정 높이(152/25)를 min-h로. 보조 라벨이 있으면 줄 전체가 159로 늘고 플롯(126) 기준선은 그대로

## 2026-12-06 (5.222)
### 첫 로드에서 종목 마스터 분리 (issue-5.222, #469, risk:medium)
- (main) 첫 로드 청크에서 종목 마스터(gzip 약 399KB 청크) 제거. logo-source는 파생 JSON·`domestic-domain-map.ts`, finance-service는 지연 import. 화면·저장·동기화·서버 전송 diff 0.

## 2026-12-05 (5.220)
### 저장 보호 묶음 — 유실 → 이탈 방지 (issue-5.220, #466, risk:medium)
- 왜: 최근 7일 GA에서 보유자 약 7기기 중 3기기가 저장 보호를 거부했는데 백업 안내는 30일 뒤에야 나왔다
- ⓐ 거부 기기(`backup` 메타 `persistDenied` 1비트, 새 키 0)는 백업 팁이 이력 없음 1일·백업 후 7일에 노출(허용 기기 7일·30일 불변), 팁 설명 문구 분기
- ⓑ 더보기 `데이터 가져오기`: 미연결이어도 자산이 있으면 5.219 확인창(문구만 분기, 웰컴 가져오기 제외)
- ⓒ `이 기기 연결 끊기`(armed·locked) 확인창 `ForgetConfirmDialog`
- ⓓ 앱 잠금 켜기 사전 경고·잠금 화면 3회 오입력 안내(`APP_LOCK_*`) ⓔ 모든 데이터 삭제 백업 권유(`clearAllBackupHint`) ⓕ 동기화 시작 창 입력·시작 버튼 첫 화면·placeholder 축소·앱 잠금·삭제 버튼 40px
- 동기화 provider·sync-client·저장 키·스키마·서버 전송 diff 0, 웰컴 파일 diff 0

## 2026-12-05 (5.225)
### 12월 결산 미개방 기기 연 결산 입구 (issue-5.225, #474, risk:low)
- 1/1~1/10에 12월 월 결산이 안 열린 기기도 월 탭(1월 진행 중) 하단에 `{year}년 결산 보기` 1행. `SETTLED_FROM_DAY=21`·홈 팁 불변. 테스트 `year-entry-5218.test.ts`.

## 2026-12-05 (5.221)
### 항목 1개 상세 탭 정리 + KST 하한 통일 + 다크 destructive 대비 + 로고 실패 (issue-5.221, #464, risk:low)
- UI3: 현금·대출·부동산·코인 탭에서 **탭 전체 항목이 1개**일 때만 비중 바·범례·카테고리 칩을 렌더링하지 않는다(카드 %·진행바 유지, 2개 이상 DOM 불변, 종류 칩으로 1개만 걸러도 칩 유지). 주식·실물·인증카드 diff 0.
- B3·B4: 거래 입력 날짜 하한을 `retentionMinDate(todayKst())`(`trade-utils.ts`)로 통일(cash·trade·loan·crypto, KST 0~9시 하루 이름 해소). 미사용 `APP_CONFIG.copyright` 삭제. crypto-tx-input은 5.210 머지 후 main 병합 때 추가.
- A7 잔여: `asset-refresh-status.ts`·`asset-report.ts`의 KST 오늘 4곳 → `kstTodayString`(출력 동일).
- 다크 대비: `--destructive-fill` 토큰(다크 `oklch(.56 .23 27.325)`, 라이트는 `--destructive`와 동일). Button·Badge destructive가 사용, 흰 글자 4.3 → 5.2:1.
- 로고: `useLogoSrc` 재시도 대기 중 `imgProps` null(이니셜 폴백), 실패 시 HEAD로 404 확인되면 재시도 없이 `failed`. 저장·동기화·스키마·서버 전송 diff 0.

## 2026-12-05 (5.210 동승 #450)
### 간편 공유 버튼 brand·참조 0 코드 정리·미래 매입일 보유기간 (risk:low, 커밋 A·B·C 분리)
- A: `formatHoldingPeriod` 미래 매입일 `0일`(calculateHoldingDays와 같은 규칙, 오늘·과거 출력 불변)
- B: `tool-menu` 간편 공유 확인 버튼 `rose` → `brand`
- C: 참조 0 삭제 — `fetchKrStockDailyCloses`·`fetchOverseasDailyCloses`·`getMyEvents`·`shouldShowTaxNotice`(+테스트 2건)·`getInitials`·`updateThemePreset`·`hasRemembered`·`loanTypeOrder`·`clearClassifications`·`ui/level-meter.tsx`
- D: `calculateHoldingDays` KST 달력 날짜 차로 통일(오늘 0·어제 1·미래 0). 대출 `N일 경과` 당일 0일, `annualizeReturnRate` 1년 경계 9시 이후 하루 늦어짐
- 저장 스키마·키·서버 전송 변경 0

## 2026-12-05 (5.210)
### FAB 갱신 입구 정리 — '맞추기' 한 이름·보유자 직행 (issue-5.210, #440, risk:medium)
- 왜: 같은 동작이 업데이트·재동기화·맞추기로 불렸고, 주식·코인 보유자의 `직접 입력`이 새 종목 폼이라 중복 등록 위험이 있었다
- A: 허브 안내 줄·InfoHint 삭제(적용 환율 카드는 CEO 조정으로 유지), 목록·방법 시트 `맞추기`로 통일, 보유자 `새 종목/새 코인 직접 추가`(`methodHeld` 표시 전용), 새 코인 안내 경로 이름 정정
- B(별도 커밋, 12-18 판독 ⓓ에 따라 revert 가능): 보유자 목록 직행 + sticky 거래 푸터
- 저장 스키마·키·GA 인자·서버 전송 변경 0

## 2026-12-05 (5.219)
### 동기화 연결 상태 데이터 가져오기 전 확인창 (issue-5.219, #462, risk:medium)
- 연결(armed) 기기에서 파일 선택 뒤 적용 전 AlertDialog(취소 기본 포커스·진행 destructive). 미연결은 현행과 동일(웰컴 DOM diff 0). 동기화 로직·push 타이밍·저장 키·스키마·서버 전송 diff 0. 오래된 파일 가져오기→push→B pull 소실 한계는 남음(`import-sync-5219.test.ts` 고정). 변경 `hooks/use-asset-import.ts`, `stores/import-confirm-store.ts`, `header-menu/import-confirm-host.tsx`, `(main)/layout.tsx`

## 2026-12-05 (5.218-B)
### 세금 일정 주식 태그 오표기 정정 (issue-5.218, #460, risk:low)
- 2/28·8/31 국내 상장주식 대주주 예정신고 tags `stock`→`domestic`(해외주식만 보유자에게 오안내 제거), `TAX_TAG_LABEL.stock` "국내주식"→"주식". 12월 홈 팁 출력 main과 동일. 변경 파일 `src/config/tax-calendar.ts`, 저장·동기화·스키마·서버 전송 0. 테스트 `tax-tag-5218.test.ts`

## 2026-12-05 (5.218-A)
### 1월 결산 하단에 연 결산 입구 행 (issue-5.218, #459, risk:low)
- 1/1~1/10에 월 결산이 직전 해 12월이고 연 탭이 그 해를 닫힌 결산으로 그릴 때(`resolveYearTarget().closed` 재사용), 하단 통합 카드 맨 위에 `{YYYY}년 결산 보기` 행. 누르면 `changePeriod("year")`와 같은 경로. 12/31까지 출력은 main과 동일. GA `feature_use{year_settle_entry}`(값 없음). 저장·동기화·스키마·서버 전송 0. 테스트 `year-entry-5218.test.ts`

## 2026-12-05 (5.217)
### KST 오늘·연도 호출부 통일 (issue-5.217, #457, risk:low, 동작 동일)
- 복제된 `new Date(Date.now()+9h)...` KST 오늘 계산을 기존 `kstTodayString`(`lib/asset/import-inherit.ts`)으로 교체(net-asset-chart·asset-report-view·performance-hub·settlement-view·week-attribution·demo-snapshot-rebase·asset-data-context). net-asset-chart 폼 기본 연도·'자동' 메모 연도의 `new Date().getFullYear()` 3곳 → `kstYear()`(해외 기기 연말연초 표시 보정). `asset-data-context`의 stockMarkets 병합 중복 2곳 → 파일 내부 `mergeStockMarkets` 1개
- overwrite-guard·저장·동기화·스키마·서버 전송 변경 0. 테스트 `kst-unify-457.test.ts`

## 2026-12-05 (5.216)
### 자산 삭제 확인에 대상 이름 (issue-5.216, #455, risk:low)
- 현금·대출·부동산·실물·코인·주식·연도별 순자산 삭제 confirm 문구를 `'{이름}' 삭제할까요?`로 통일(브라우저 기본 confirm 유지). 코인·주식 종합 카드 묶음 삭제는 `'{이름}' {N}개 모두 삭제할까요?`, 연도별은 `'{연도}년 순자산' 삭제할까요?`, 빈 이름은 폴백(`이 항목`·실물 `이 실물 자산`). 공용 `deleteConfirmMessage`(`src/lib/delete-confirm.ts`)
- 삭제 함수 호출·toast·저장·동기화·스키마 변경 0, stock-tab 레이아웃 변경 0. AlertDialog 전환은 인앱 confirm 억제 재현 시 재개

## 2026-12-05 (5.215)
### 접근성·320 정돈 (issue-5.215, #452, risk:low)
- 현금·대출·부동산·코인 카드 수정·삭제 버튼에 `{이름} 수정/삭제` aria-label·testId, 히트영역 `after:-inset-*`로 40px(시각 크기 불변), 절세 시뮬 -/+ `{종목명} 1주 줄이기/늘리기` 라벨
- 현금 `통화별 노출` 행 ≤360px만 금액/환율 2줄 고정(361px 이상 변화 0)
- 저장·동기화·서버 전송 변경 0, stock-tab·theme.ts 변경 0. 새 소식 해당 없음

## 2026-12-05 (5.214)
### 날짜·금액 표기 정확성 (issue-5.214, #451, risk:low)
- 왜: ① AI 프롬프트가 외화 현금을 환산 없이 적어 USD 1,000이 `1,000원`으로 나감 ② 기간 필터(1개월·3개월·1년)·성적표 6개월 창이 월말(3/31 등)에 날짜가 넘치고 KST 0~9시에 하루 밀림 ③ PNG 파일명이 KST 아침에 어제 날짜
- A1 `ai-prompts.ts` 현금·연계 예금·담보비율 환율 환산(주식과 같은 규칙, 환율 없으면 배수 1). A2 `lib/asset/kst-period.ts` 공용 헬퍼로 `presetFrom` 4곳 복제 제거. A3 `pngFileName`
- 저장 스키마·키·동기화·서버 전송 변경 0(표시·복사 문자열·필터 범위만). 새 소식 해당 없음. 머지 시각은 성적표 판독 경계로 기록(월말 3일만 '꾸준함' 개월 수 변화)

## 2026-12-05 (5.213)
### 새해 세금 화면 연도 전환 (issue-5.213, #448, risk:low)
- 왜: 실현손익 카드가 항상 올해 기준이라 1/1에 작년 매도 카드가 사라져 1~5월 신고 근거가 없어졌음
- 표시 연도 = 1~5월이면 작년, 6~12월이면 올해(`realizedGainYear`). 닫힌 연도 카드는 `${gainYear+1}년 5월 양도소득세 확정신고 대상`, 공제 이내면 `신고 대상이 아닙니다`('연말까지…' 문장 없음). 12월 표시 변화 0
- 계산식(`tax-utils.ts`)·저장 스키마·키·동기화·서버 전송 변경 0. 새 소식 해당 없음(1월 전 표시 변화 0)

---

## 2026-12-05 (5.212)
### 연말 절세 시뮬 환율 줄 문구 마감 (issue-5.212, #446, risk:low)
- 왜: 매입 환율이 없어 지금 환율로 대신 쓴 종목이 있어도 환율 줄이 `저장된 환율`이라고만 했음
- 후보 중 환율 대체 종목이 있으면 환율 줄이 `매입은 저장된 환율(없으면 지금 환율)`로 바뀜(없으면 현행).
- 계산식·금액·저장 스키마·키·동기화·서버 전송 변경 0(표시 플래그만). 새 소식 해당 없음

---

## 2026-12-05 (5.211)
### 연말 절세 진입·환율 기준이 보이게 (issue-5.211, #444, risk:medium)
- 왜: 허브 세금 행은 보조줄만 바뀌어 변화를 못 알아채고, 임박 일정이 있으면 시뮬 입구가 사라지며, 시뮬 환율 기준이 하단 박스에만 있었음
- 시즌+해외 후보면 행 제목 `연말 절세 시뮬레이션`(임박 일정이 있어도 시뮬 도착). 보조줄 `해외주식 · 세금 일정도 여기서` 또는 임박 첫 건 날짜(주황)+제목. 일정은 시뮬의 `세금 일정관리` 탭. `taxEntryTarget`에서 임박 규칙 제거, `taxEntryImminentLine` 신규
- 시뮬 결과 카드(sticky 밖) 아래 `원화 환산: 매입은 저장된 환율 · 지금 환율 N원(M/D 기준)` 1줄(후보 통화만, 기준일 없으면 괄호 생략), 하단 계산 기준 박스의 환율 줄 삭제
- 저장 스키마·키·동기화·서버 전송 변경 0(읽기·표시만)

---

## 2026-12-05 (5.209)
### 기간 손익이 기간 중 사고판 수량 반영 (issue-5.209, #441, risk:medium)
- 왜: 주·월·연 기간 손익이 지금 수량을 기간 시작 수량으로 봐서 부분 매도는 작게, 기존 행 추가 매수는 크게 나오고 같은 매수를 새 행으로 넣으면 달랐다
- `heldQtyAt` 코어를 `reconstructQty`로 추출(배당 결과 diff 0, 무작위 200건 비교 테스트). `computePeriodStockValues`에 선택 인자 `txsByStock` — 시작 값에 기간 안 매수액, 끝 값에 매도대금을 더함. 항목별 폴백(거래 0건·맞추기 덮어씀·음수 역산·통화 불일치·체결가 이상)은 main 값 그대로
- 성과 Hero·행·성적표가 같은 거래를 전달. 매도 행 끝 값 뒤 `판 돈 포함`, 각주 `거래 반영 · 산 값부터, 판 돈 포함`
- 저장 스키마·키·동기화·서버 전송 변경 0(거래는 읽기만). 한계: 새 행 안 기간 중 매도·수수료·체결 환율 미반영

---

## 2026-12-05 (5.208)
### 해외 주식 맞추기 매수 환율 입력·JPY 새 종목 통화 수정 (issue-5.208, #438, risk:medium)
- 왜: 맞추기 확인 화면 환율 칸이 새 해외 종목 일괄뿐이라, 오늘 환율로 저장된 기존 해외 보유를 고치려면 저장 뒤 종목 수정을 N번 열어야 했고 안내 문구 2곳이 사실과 달랐음
- 확인 화면 `해외 종목 매입 환율`: 일괄 칸(새 USD 종목에만) + 접힘 `종목별 환율 N개`(해외 연결 행 전부, 행별 입력·`수정됨` 칩). 기존 행은 고친 행만 `purchaseExchangeRate` 변경, 되돌리기 원복. `ResyncSelection.fxRow`(메모리) 추가
- 안내 2곳 정정(올리기 안내·환율 줄 보조)
- 결함 수정: JPY 화면 새 종목이 USD·USD 환율로 저장되던 것을 `currency="JPY"`·오늘 ¥100=₩(`ResyncOptions.jpyRate`)로(`merge.ts`·`apply.ts`)
- 저장 스키마·키·동기화·서버 전송 변경 0. 첫 등록·마법사·웰컴 diff 0

## 2026-12-05 (5.207)
### 절세 시뮬레이션 정확도·연말 진입 (issue-5.207, #436, risk:medium)
- 왜: 실현손익 replay가 `estimated=false`인 채 틀린 값을 냄(D1 기록 이전 보유분 누락·D2 환율 없는 수량 희석·D3 원가 0), 연금·ISA 종목이 후보에 섞임(D6), 12월에 시뮬레이션 입구가 안 보임
- 계산: `computeForeignRealizedGain`이 종목별로 현재 보유에서 반영 거래를 역산(`deriveBaseSnapshot`)해 시작점으로 사용(역산이 현재 수량과 안 맞으면 0 시작+추정), replay 매수에 `fillBaseRateForBuy`(적용되면 추정), 원가 불명 매도는 합산 제외 + `excludedCount`(추정). `isTaxSimCandidate`·실현손익에서 irp/isa/pension 제외
- 문구: 시뮬 하단 `계산 기준` 박스(`tax-sim-basis`), 합계 카드 `원가를 알 수 없는 매도 N건은 빼고 계산했어요`(`tax-sim-excluded-note`), 칩 `공제 한도 안 (N주·추정)`(`tax-sim-rebuy-chip`)
- 진입: `taxEntryTarget` — 11/1~12/31·후보≥1·임박 일정 없음이면 허브 세금 행 보조줄 `해외주식 연말 절세 시뮬레이션` + `setInitialTab("simulator")` 직행
- 새 소식 `20261205-01`. 저장 키·스키마·동기화·공유 토큰·서버 전송·GA 변경 0

## 2026-12-05 (5.206)
### UI 정리(판독 무관 화면)·보유일수·체결일 가드 (issue-5.206, #433, risk:low)
- 왜: 전수 점검(ui 2·3·4·5·6·7·8·10, dev 6·7)에서 나온 히트 영역·대비·숫자 정렬·`transition-all`·320 범례 잘림을 판독 보호 화면(웰컴·첫날 홈·마법사·설치 카드)과 InlineSelector·CopyrightFooter를 건드리지 않고 정리
- U1 히트 40: X-Ray 프롬프트 버튼 `h-10`, 실물 `실물 자산 추가` `h-10`, TopBar 하위 화면 뒤로가기 `min-h-10`(testId `xray-prompt-open`·`physical-add-empty`·`top-bar-back`)
- U2 `cardDetailValue`·`row-share` 4곳·`그 외` 퍼센트 `tabular-nums`. U3 X-Ray 해시태그 칩 `text-indigo-700 dark:text-primary`, 세금 달력 비현재월 라벨 `text-foreground/70`
- U4 성적표·불리기 2칸 탭을 InlineSelector fullWidth 규약 면으로(트랙 `bg-muted/70`·선택 칸 `bg-card shadow-sm`). U8 성적표 접힘 다크 `dark:bg-muted/30`
- U5 `transition-all` 제거(X-Ray 막대·dividend-chart·progress·theme.ts 미사용 2곳). `stock-screenshot-import`는 이미 해당 없음. `input-otp`는 설치 PIN 대화상자 판독 보호로 제외(5.207 이후)
- U6 주식 범례 항목 `min-w-0`·`그 외` % tabular-nums(1열 변경은 #343 첫 화면 종목 목표와 충돌해 되돌림, 320 말줄임은 알려진 한계 유지), 기간 막대 범례 캡션은 말줄임 대신 줄바꿈(`·`를 앞 조각 끝에 붙이고 조각 nowrap, 줄 머리 `·` 0)
- U7 X-Ray 축 탭 줄 `CategoryScrollRow` 재사용 + 이모지 → 단색 lucide(`Target·Tag·ChartPie·TrendingUp·Globe·CircleDollarSign`, 프롬프트 제목 `ClipboardList`)
- U9 `calculateHoldingDays` 미래 날짜 0, `formatCurrency`·`formatShortCurrency(Decimal)` `-0원` 제거, 죽은 export `formatPriceDecimalByMode` 삭제
- U10 `lib/asset/trade-date.ts` 신설(`isRealCalendarDate`·`normalizeTradeDate` — parse-screenshot 라우트에서 이동, 달력에 없는 날짜·미래 날짜는 오늘로), `isValidNewPurchaseDate`가 실존 날짜 검증(기존 인라인 오류 문구 재사용)
- 저장 키·스키마·동기화·공유 토큰·서버 전송·GA 변경 0. 보호 화면 4곳·InlineSelector·CopyrightFooter diff 0


## 2026-12-04 (5.205)
### 동기화 일별 병합·결산 소액 합산·대주주 기준일 팁 (issue-5.205, #429·#430·#431, risk:medium)
- 왜: #429 동기화 pull이 일별 스냅샷을 통째 교체해 이력 짧은 기기 push 뒤 긴 기기가 pull하면 일·주 결산 원천이 사라짐(로컬 30 + 수신 2 → 2). #430 10원 미만 숨김분이 버려져 화면 항목 합 ≠ Δ순자산. #431 12/25~31 대주주 기준일이 임박 세금으로 올라 결산 팁을 가림
- #429: `mergeDailySnapshots`(asset-storage) — 날짜 합집합·같은 날짜 수신값·30일 한도(밀려난 행은 아카이브 이관). 파일 가져오기·공유는 교체 그대로. 저장 키·스키마·payload 변경 0
- #430: `mapSettlementCauses`·`groupYearSettlement`가 숨긴 소액을 `기록 안 된 변화`에 합산, 합 ≥ 10원일 때만 표시
- #431: `TaxEvent.baseDate`(임박 제외)·`TaxTag` `domestic`(국내 종목 보유) 추가, 대주주 일정에 적용. 연금 납입 마감·결산 창 불변
- 새 소식 `20261204-02` 1줄. 서버 전송·GA 변경 0

## 2026-12-04
### PC 상세·주식 비중 범례 — 넓은 화면 상위 7종목·2% 미만 그 외 (issue-5.204, #426, risk:low)
- 왜: 범례·바가 모든 폭에서 상위 3 + 그 외(5.171, 모바일 첫 화면 압축 목적)라 PC에서도 종목이 가려졌다
- `lib/report/legend-cut.ts` `legendCutCount` 순수 함수 신설. lg(1024px+)에서만 `legendMaxWide=8`: 상위 7 + `그 외 N종목`, 비중 2% 미만은 순위 안이어도 그 외로 합산. 8종목 이하·전부 2% 이상이면 그 외 없이 전부. 1024px 미만·인증카드·다른 탭 불변
- 폭 판정 = `useMediaQuery("(min-width: 1024px)")`(서버·첫 렌더 false → 모바일 규칙, 마운트 후 전환 — 하이드레이션 일치). 범례 그리드는 기존 `sm:grid-cols-4`라 8칸 = 4열 2줄
- #427(대표 지적): 다크에서 레이어 안 버튼 면이 배경과 같아(동기화 링크·QR 1.00, 거래 선택 행 1.03) 글자만 떠 보였다 → `LAYER_ACTION_DARK` 상수(`dark:bg-foreground/10`·hover `/15`) 호출부 5파일 적용, 이전으로 `/[0.08]`, 업데이트 시트 라이트 흰 행 `shadow-xs`. `Button`·Dialog·Sheet·인증카드 무수정, testId 추가
- 새 소식 `20261204-01` 1줄. 저장 키·스키마·동기화·공유 토큰·서버 전송·GA 변경 0

### 성적표 결론 — 이자 없는 사용자에게 이자 문장 표시 정정 (issue-5.203, #424, risk:low, CEO 승인 대상)
- 왜: 결론 문장을 수익률 구간만 보고 골라, 대출이 없는 사용자(현금만·대출 없는 주식)에게도 '이자를 내고…' 문장이 나왔다. 현금만 보유자는 남긴 돈 0원인데 '소폭 남기고 있어요'를 읽었다(qa 12-04 결함 확정)
- `asset-report-view.tsx` 결론 선택을 `conclusionText(allNet, allNetRate, annualInterest)`로 추출. 연이자 0일 때만 새 5줄(변동 없음·손실·소폭·꾸준·높음, '이자' 단어 0), 연이자 > 0 경로·캡션·0원 색 불변
- 저장 키·스키마·동기화·공유 토큰·서버 전송·등급 점수 변경 0. 새 소식 해당 없음(표시 정정)

### 신규 사용자 첫날 안내 정리 + qa 결함 2건 (issue-5.202, #420·#421·#422, risk:medium(#422 점수 변경), CEO 승인 대상)
- 왜(#420): 첫 저장 기기 전원이 방금 만든 홈을 70% 오버레이로 가린 채 X를 4번 눌러야 했고, 첫날 홈 팁은 나와 무관한 세금 팁이었다. 마법사는 몇 단계인지·저장됐는지 알려 주지 않았다(planner 12-04 걷기)
- #420: 코치마크 렌더 중단(store·`tutorialStatus` 키 유지, GA `tutorial_*` 소멸 = 판독 경계), 첫 저장 당일(`headerChange === null`) 홈 팁 미마운트, 마법사 `n / 4` + 직전 단계 저장 확인 1줄(`wizard-progress`·`wizard-saved-line`)
- #421(C65): 홈 7일 막대 오늘 칸을 Hero 순자산으로 표시(`weekTrendDisplay`). 저장 행은 종가 기준 그대로
- #422: 현금만(±대출) 보유 시 분산 축 쏠림 감점·바닥점 2(`현금 100% 쏠림.`). 현금 단독 사용자 등급 한 단계 하락(골드 3.5 → 실버 2.5), 지난 등급 재계산 없음
- 저장 키·스키마·동기화·공유 토큰·서버 전송 변경 0. 새 소식 해당 없음(첫 저장 기기 전용 변화·표시 정정·소수 사용자 점수 정정 — 공지할 새 동작 아님)

## 2026-12-03
### PWA 설치 유도 — 재방문 1회 권유·카드 위치 Hero 아래·PC 설치 안내 정정·iOS 문구 (issue-5.201, #418, risk:low, 대표 위임)
- 왜: 모바일 설치 권유가 첫 저장 세션 1번뿐이라 가져오기·동기화·새로고침 사용자는 다시 볼 기회가 없었다. PC는 설치 신호가 없으면 처음 설치하려는 사람에게도 재설치 안내와 chrome://apps 자동 복사가 먼저 나갔다(오안내). iOS 다이얼로그 첫 문장이 강요형이었다(C33)
- A1: 자산 있는 두 번째 이후 방문 홈에서 기존 카드·문구 그대로 기기당 평생 1회. 기록은 기존 `dismissedTipIds`의 `install-revisit`(새 저장 키·필드 0, 롤백 무해). 첫 저장·재방문 카드 모두 Hero 상자 아래(숫자 가림 0, 레이아웃 이동 0)
- A2: iOS 첫 문장 '홈 화면 앱은 브라우저와 저장 공간이 따로예요. 지금 자산을 앱으로 옮겨 갈게요.'
- B1: PC 설치 방법 2줄 먼저, 문제해결은 접힘, 자동 복사·토스트 제거(재설치 첫 문장만 사실대로 정정)
- C1: `pwa-install-banner.tsx` 삭제, feature_use category 3개(`install_nudge_revisit`·`_tap`·`install_icon_tap`) + CATEGORY_TITLES. 새 이벤트 이름 0
- 새 소식 해당 없음(새 기능 없음 — 기존 설치 카드 1회 재노출·안내 문구 정정. 새 소식으로 알리면 설치 권유가 겹친다)

### 가이드 4편 핵심 요약·간소화 (issue-5.200, #416, risk:low, 대표 지시·위임)
- 왜: 대표 지시(12-03) "웰컴 하단 가이드 링크 내용 핵심 요약 및 간소화 — 누가 길게 다 읽겠어". 답이 01~04 단계에 흩어져 첫 화면에 안 보였다(3.2~6.4화면)
- 글 3편: h1·요약 아래 `이 글의 핵심` 3줄·예시 1줄·보이는 fact 2~3줄 → CTA → `자세히 보기`(원문 단계·나머지 fact 접힘). 375 높이 2,152~2,367 → 1,128~1,227px
- market-history: 크게 빠진 때·연도별 수익률 접힘, 크게 오른 해·기간 계산·더 깊이 보기 제외(관련 글로 연결). 4,252 → 1,619px. 다른 가이드 목록은 웰컴 편만 보이고 시장 기록 글 접힘(11편 공통)
- 검색: title·description·h1·주소·요약·JSON-LD 불변, 접힌 내용 SSR 유지, lastModified 4편만 갱신. 공용 `FoldPanel` 신설. 분량 테스트 규칙 = 보이는 450자 이하 + 전체 800~1,500자
- 새 소식 해당 없음(공개 가이드 문서 정리 — 앱 기능 변화 없음)

### 후속 3건 — 체험 웰컴 그림 요청 0·주 탭 원인 합 = Hero·앱 가이드 제목 (issue-5.199, #412·#413·#414, risk:low)
- 왜: 5.198 뒤 체험 진입(·자산 보유자)도 숨긴 첫 조각의 웰컴 미리보기 그림(16~33KB)을 받았다(#412). 성과 주 탭 원인 줄 합이 Hero와 1원 달랐다(행별 반올림, C150, #413). 앱 가이드 제목 `오직`(C26)·320 `가/이드` 꺾임, 320 상세 › 주식 범례 `KODEX …`·`TIGER …` 말줄임(#414, 범례는 유지)
- #412(CEO 대안): 체험 중 클라이언트에서 다시 그리는 첫 조각만 그림 `src` 없음(`isTrialMode`) → `/?trial=1` 요청 1 → 0. 보유자 가드(`data-src`+인라인 스크립트)는 판정이 CSS 뒤로 밀려 첫 방문자 LCP가 +0.4~0.8s 늦어져 넣지 않았다 — 보유자 1회 요청은 알려진 한계, 첫 방문자 LCP는 main과 같다(5.199 dev-notes)
- #413: `mapWeekCauses` 숨긴 몫(10원 미만 줄·반올림 잔차)을 기록 안 된 변화 → 시세·평가·환율(같은 부호 최대) → 순유입·대출 순으로 얹는다. 배당 입금 제외. 일 탭도 같은 함수
- #414: 앱 가이드 제목 `내 자산은 나만 볼 수 있게`·`break-keep`·`-` 앞 붙는 공백. 320 상세 › 주식 범례 말줄임은 #343 첫 화면 종목 목표 우선으로 유지 — 알려진 한계(이름 2줄은 범례가 높아져 320 첫 종목 행 52 → 12px로 줄어 되돌림)
- 새 소식 해당 없음(새 기능 없음 — 표시 정합·문구·말줄임 정리. 보유자에게는 주·일 탭 원인 줄 1원 차 해소·앱 가이드 제목이 보이지만 공지할 새 동작은 아님). 저장 키·스키마·동기화·공유 토큰·서버 전송·GA 이벤트 변경 0

### 웰컴 재구성 — 보안 → 홈 미리보기 위 직접 둘러보기 → 내 자산 등록 + 체험 데모 비중 재조정 (issue-5.198, #410, risk:medium, 대표 확인)
- 왜: 대표 확정 흐름(보안 강조 → 데모로 둘러보기 → 마음에 들면 등록)과 웰컴 위계(등록 카드가 주인공, 둘러보기는 작은 칩)가 거꾸로였다. 체험 홈 도넛은 부동산 90.6%라 사실상 한 덩어리 원이었다(대표 "도넛이 예쁜 비중으로")
- 웰컴(시안 r4): 375 = 히어로 → 신뢰 줄(foreground·방패 brand, 문구 그대로) → 폰 프레임 홈 미리보기(실제 체험 홈 캡처 정적 이미지, 누를 수 없음) 위 20px에 겹친 brand 48px `직접 둘러보기` → 캡션 → secondary `내 자산 등록`(1280 미만 바텀 시트·이상 버튼 오른쪽 팝오버 28rem, 스크린샷 행 맨 위 — qa D-2). 1280 = 2열(왼쪽 문구·버튼, 오른쪽 320×620 프레임). 정적 예시 미리보기·데스크톱 설치 박스 삭제, 가이드 4링크는 저작권 위 작은 글 1줄. 체험 복귀는 등록이 주 + `다시 둘러보기`. 가이드 페이지 CTA `직접 둘러보기`로 통일. 375 문서 높이 1337 → 965
- 체험 데모(ii): 부동산 ×0.8075(수익률 유지)·담보대출 9,750만 추가·원화 주식/코인/현금 ×8·달러 ×2·거래 수량 ×2·적금 입금 100만 → 55.0/30.0/15.0%, 순자산 550,610,000(종전 550,557,000). 과거 기록은 원화·달러 몫을 나눠 다시 계산(입출금·상환 금액 그대로) — 11/30·12/1~3/31 스윕(넣은 돈 20~40%·기록 안 된 변화 ≤ 20%·원인 합 = Hero·짝 0·넣은 돈 상위 2행) 통과. `welcome-preview-data.json` 같은 값(C27)
- 미리보기 그림은 첫 HTML 조각(`RootFirstPaint`)에 테마 1장·eager로 넣어 LCP가 JS를 기다리지 않는다(qa D-1, 느린 4G·CPU×4 375 LCP 수치는 5.198 dev-notes). 저장 폭 420·616
- 미리보기 이미지는 `scripts/welcome-preview/capture.mjs`가 체험 홈을 찍어 만든다(홈 Hero·도넛·데모 값이 바뀌면 재촬영). 공용 `SheetGrabHandle` 신설
- 새 소식 해당 없음(웰컴·체험은 자산이 없는 첫 방문자 화면 — 기존 사용자에게 바뀌는 동작 0). 새 GA 이벤트 0, 저장 키·스키마·동기화·공유 토큰·서버 전송 변경 0

### 신규 유입 첫인상 — 웰컴 보안 증명 정리·검색 제목 정정·웰컴 예시 = 체험 구성 (issue-5.197, #408, risk:medium)
- 왜: 검색 title '오프라인'·manifest '서버 저장 없는 … 암호화 자산 금고'가 실제 동작(시세·인식·동기화 네트워크 사용, 로컬은 평문 저장, 동기화는 서버에 암호문 저장)과 달랐다. 웰컴 보안 상세는 카드 3장(375 펼침 502px)이라 등록 버튼이 첫 화면 밖으로 밀렸다. 웰컴 예시(54/33/13%)와 바로 이어지는 체험 홈(90.6/6.0/3.5%)이 같은 '예시' 라벨인데 구성이 달랐다(C27)
- 신뢰 줄 3번째 조각 `동기화해도 관리자는 내용을 못 봐요`, 보안 상세·앱가이드 = 공용 `SecurityFactList` 4줄(`SECURITY_FACTS`, 새 문장은 ③ 1개, ①②④는 기존 문장 참조). GA `웰컴·보안 자세히` 펼칠 때 로드당 1회
- meta·OG title `시크릿에셋 — 로그인 없이 내 기기에 저장하는 자산 관리`, description 확정 문구, keywords `오프라인 자산관리` 삭제, manifest description `로그인 없이 내 기기에 저장하는 자산 금고`
- `welcome-preview-data.json`을 체험 `demo-data.json` 기준값으로(체험 diff 0) — 웰컴 순자산 550,557,000원·90.6/6.0/3.5%·전일 대비 +3만원(0.0%)
- 새 소식 해당 없음(기능 변화 없는 문구 정리 — 주 대상은 첫 방문자이고 기존 사용자에게 알릴 새 동작이 없다). 저장 키·스키마·동기화·공유 토큰·서버 전송 변경 0

## 2026-12-02
### PC 브라우저 1280+ 모든 하위 화면 머리에 홈·상세·성과 (issue-5.196, #406, risk:low)
- 왜: PC 브라우저는 하단 탭이 없고 홈 머리에만 `상세·성과`가 있어, 하위 화면에서 다른 영역으로 가려면 `‹ 뒤로`를 여러 번 눌러야 했다(거래 → 자산 변화 6번, 1440 실측)
- 1280 이상 하위 화면 머리 `‹ 뒤로` 앞에 로고 + 홈과 같은 `InlineSelector size="xl"`(홈·상세·성과, 현재 영역 `aria-current=page`) + 구분선. 누르면 각 허브. 거래 → 자산 변화 6 → 2번, 홈 → 거래 → 자산 변화 10 → 6번
- 1280 미만은 렌더 0(main 마크업 스냅숏 22건 동일), 설치 앱은 `.pwa-hide-actions`로 숨김(상단·하단 nav가 이미 있음). 홈 머리 그대로
- 새 소식 해당 없음(1280 이상 PC 브라우저에서만 보이는 이동 보조 — 모바일·설치 앱 다수에게는 보이지 않아 공지 범위가 상태를 포괄하지 못함, C91). 저장 키·스키마·동기화·공유 토큰·서버 전송·GA 이벤트 변경 0

### 이야기 AI 글 재설계·닉네임 (issue-5.280, #616, risk:high)
- AI 정기 글을 1인칭 본문+질문 1개 형식으로 바꾸고(글마다 구성·비중·보유 기간·주제·유형 새로), 카드에 분야·담은 이유·가상 보유 기간 표시. 글·댓글 작성자명은 자산 닉네임(선택 필드 `nick`, 기본 자동 별명 옵션). regen 일 10회(preview 전용).

### 이야기 AI 가상 보유 구성·최신 동향·도담 (issue-5.280, #616, risk:high)
- AI 가상 투자자 3명 5종목×20% 구성 카드(가나다순·ETF 성격명)와 4번째 도담(손실 구간 가정, 분야 모양·전용 금지어·요일 순환 하루 3글), 공식 기관 RSS 동향 1줄(수집·검사 실패 시 생략), pv Gemini 60·수동 실행 일 5회, story-run 응답 원천별 수집 건수.

- [5.280] AI 정기 글 본문 보강: 프롬프트에 구체 지점 1~2개→생각·이유→질문 순서와 유형별 예시 문장 추가, 종목·비중 나열 금지(한 문장 3종목 이상 폐기 `list`), 본문 숫자 전면 금지(입력에서 보유기간·쓸수있는숫자 제거), 주제 period→aged(오래 가져간 구성 점검), 같은 날 주제 중복 금지, 동향 문장 동사 자연화. routes 미리보기 테스트 timeout 20초(CI 콜드 import).
- [5.280] AI 정기 글 사실 일치: 모델 입력에서 비중 숫자 제거, 코드가 `pointsOf`로 '짚을지점'(1위·분야 합계·지역 몫 + 정성 표현 `qualOf`)을 계산해 전달. 검증기에 비율어(절반·셋 중 하나 등)는 넘긴 표현만, '가장 큰/많은' 문장은 실제 1위만(`top`), 본문 물음표·질문 되풀이(`text-q`·`dupq`) 폐기, 보유 ETF 약칭(코스피·나스닥·S&P) 허용, 질문 문형 확대.
- [5.280] AI 정기 글 통과율: 본문 물음표 문장·질문 되풀이 문장은 폐기 대신 코드가 제거(`cleanBody`, 남은 문장 2~4개면 통과), 정기 글 시도 3→5회, 재시도 힌트는 `코드|걸린 문장 앞 20자`를 한국어 사유로 안내(`voiceRetry`), 프롬프트 예측어 금지 목록·물음표 재강조, story-run `discarded`는 사유 합계로 집계.
- [5.280] AI 정기 글 검증 보강: 비율어는 코드가 넘긴 표현을 글자 그대로 쓸 때만 통과(변형·'몫' 폐기, 표현은 '절반 가까이'·'셋 중 하나쯤' 등 자연어), 구성 종목명과 같은 문장의 기업 상태어(실적·회복·꾸준 등)·'~라는 쪽에서는' 폐기(`eval`/`form`), 질문은 분야·지역·지수/개별·주제 핵심어 1개 이상 필수(`qvague`), 지역 합계 문구는 '투자 대상 지역' 기준(국내 상장 해외지수 ETF=해외).
- [5.280] 대표 지시 7항: ① (정정) 글자 수 상한 유지(댓글 500·글 1000) + 화면에 `n / 최대` 카운터 명시, `useCappedText`(maxLength 속성 대신 직접 자름, IME 조합 중 미절단·조합 종료 시 1회 절단), 사람 글·댓글의 숫자 입력 검사 제거(전화·계좌 모양은 연락처로 거절). ② AI 가상 보유 카드를 상세·주식 목록 행 톤으로(`StockIcon`+`ASSET_THEME` 이름·메타 토큰 재사용): 이름·`가상 N주`·분야·비중, 가격·평가·수익률·평단 열 없음, 도담은 분야 행. ③ 가상 수량 `vq`(3~120 정수, 코드가 글마다 뽑음, AI 글 attach 항목에만 저장·투영, 사용자 첨부의 `vq`는 `parseAttach`가 거절 — 사용자 보유수량 서버 전송 0 유지). ④ 글 `목적`(`purposeOf` 유형×주제) 입력·프롬프트, 검증 `purpose`(첫 문장에 목적 말)·`cliche`(고민·생각 상투어 2회 이상 폐기), 첫 댓글·종합 issue 첫 줄에 무엇에 대한 것인지. ⑤ 참고 문구 `AiFootnote` 1줄 + `자세히`(승인 문장은 펼침 안, 위 여백 mt-2). ⑥ 사람 글·댓글 검사 `validateUserText`: 매수·매도 낱말이 아니라 권유 문맥(`USER_ADVICE`)만 거절, 사유 안내 문구, L3 지시문에 설명·질문 용례 명시. ⑦ preview `story-run?reset=1`(pv 전부 삭제 후 AI 글 재생성, 일 3회, 운영 404).
- [5.280] 보유 수량 구간(대표 확정): 공용 `qty-band.ts`(`qbOf`·`qbLabel`·`isQb`, 구간 코드 = 하한 1/10/50/100/500/1000…9000/10000). 사용자는 holdings 첨부 시 글마다 `보유 범위 함께 보이기`(기본 OFF) + 동의 체크 후에만 올리기, 기기에서 계산한 구간 코드를 항목 선택 필드 `qb`로 전송(`composeHoldings(..., showQty)`), 서버 `parseAttach`는 enum만 허용(정확한 수량·가격 키 거절). AI 가상 수량은 정수를 뽑아 구간 코드로만 저장(`vq`→`qb`). 피드는 행 보조 텍스트로만 표시. 금지어 `인증·물량·비중늘·따라 사세요` 편입. PRINCIPLES 2장 예외 문장 갱신.
- [5.280] AI 정기 글 후보 3개(한 호출 candidates 배열, 첫 통과안 채택·실패 사유 묶음 힌트), 상투어 3회 이상 폐기(2회 통과), purpose 판정 어휘 확대, ETF 합계는 concentration 주제 불가·'지수 상품' 지점, 프롬프트에 예측어 금지 맨 앞·비율어 1회·목적별 첫 문장 틀.
- [5.280] 정기 글 모델 기본 gemini-2.5-flash(대표 결정, 환경변수 FORUM_STORY_MODEL로 flash-lite 복귀 가능, 첫 댓글·종합·동향·L3 현행), 짚을지점 표현 'ㅇㅇ — 표현: ...' 문장형(괄호 복사 방지, 본문 괄호는 벗기고 재검증), purpose는 첫 두 문장 판정, 폐기 샘플(purpose 앞 30자·eval 걸린 낱말)을 discardDetail에 노출.
- [5.280] 동향 유형은 명사형(`trendNoun`)으로 전달, 본문에 '~했어요 소식' 이어붙임은 `voice.join` 폐기. KB 일괄 반영(components·state-and-utils·design-system·qa-full-test-plan).

## [5.280] AI 말투·질문 칸 폐지·종목 1개 (12-30)
- 정기 글 말투: 구어체 1~4문장(문장당 60자 이하), 반려 문형(나눠 보고 싶어요·바라봐야·설정이에요·합쇼체) 폐기(`speech`·`long`), few-shot 9개 중 호출마다 무작위 2~3개(`pickFewshot`), 최근 5글과 첫 어절·마지막 어미 같으면 재시도(`same`).
- 새 AI 글은 question 빈 값, 물음은 본문 마지막 문장에만(구 글은 question 있으면 기존 표시). 종목 첨부 1~5개 허용(compose·attach), 쓰기 시트 스위치 행 넘침 수정.

## [5.280] UI v8 (12-30)
- 글쓰기: `Sheet` 3단계 → `Dialog` 2단계(작성→확인). <768 전체 화면(`--vvh/--vvt` visualViewport)·≥768 상단 6dvh 폭 640 중앙, `다음/올리기`는 머리, 하단 푸터 없음. 스위치 2곳·별명 스위치는 `ui/switch`(thumb 넘침 해소). `lockMsFor(step>=2)=1500ms`. 종목 1개 첨부 허용, `bucketize5` max=선택 수+1.
- 댓글 입력: 하단 고정 → `댓글 N` 헤더 아래 인라인(`shadow-sm`), 보낸 뒤 새 행 `scrollIntoView`. 글 사이 간격 `gap-5`.
- 분야 모양·도담 카드: `SectorBar`/리스트 → `SectorRing`(= `PortfolioRingCard` 재사용, 새 선택 prop `hideMarks`·`pctDigits`; 기존 인증카드 출력 불변).
- 홈 진입: TopBar `StoryEntryButton`(점=`story_visited`) + 자산 카드 위 `HomeStoryLine`(`story_promo_seen`), 뒤로 라벨 `홈`(`markStoryFromHome`). 로컬 UI 표식 2키는 `STORAGE_KEYS`에 등록(값 `1`, 자산 아님).

## [5.280] UI 6차(v8) 반영·말투 문법 (12-30)
- `PortfolioRingCard` 선택 prop `sideExtra`(기본 64)·`hideLabels` 추가(기본값이면 인증카드 diff 0). `SectorRing`: 폭 300 이상은 sideExtra 120, 미만은 라벨 숨김+범례 1열.
- 쓰기 칩 ring 잘림(`p-0.5 -m-0.5`)·`종목 · 비중` nowrap·2단계 제목 초점, 홈 소개 줄 누름 면 48px, AI 본문 `break-keep`, 카드 하단 참고+`댓글 보기` 한 줄.
- AI 글 검사: `leak`('결을' 유출)·`dangle`('~는데요.' 마무리)·`vague`(점검 글 구체 항목)·`gram`('다들은').

## [5.280] 정확한 %·동향 조건·문형집·스크롤 복원 (12-30)
- 비율 표현어 폐지: `pointsOf`가 `항목 — N%`를 주고(`Points.nums`), 검증은 카드 %·합계만 허용하며 표현어(절반·셋 중 하나·몫 등)·그 밖 숫자는 `ratio`/`num` 폐기. `qualOf` 삭제.
- 동향 줄은 news 유형이고 본문이 소식 첫 낱말을 말할 때만 저장(`mentionsTrend`), 제목은 명사형, 표시 라벨 `참고한 소식`(news 유형만 표시).
- VOICE_FEWSHOT 9개를 business-pm 문형집으로 교체, 블랙리스트(문어체·번역체) 검사 추가, Q_FORM 확장.
- 쓰기 칩 목록 상하 여유 `py-2`, 피드 스크롤 복원(`scroll-restore.ts`, 글 id 기준).

## [5.280] 글쓰기 v9 (12-30)
- 글쓰기 3단계(① 대상 ② 내용 ③ 확인): 대상 카드 `내 포트폴리오`/`종목 · 비중` + 작은 `그냥 이야기`. 주제 8칩 폐지 — 서버 `topic`은 `TARGET_TOPIC`(sector/industry/cycle)로 자동 채움(스키마·저장 키 변경 0). 닉네임 기본 = 자산 닉네임(자동 별명은 선택 시만).
- 카테고리 = `attach.kind`: 피드 `KindBadge`(포트폴리오=골드 / 종목 · 비중), `분야 모양` 명칭 → `포트폴리오`. AI 첫 댓글·종합 입력은 `attach.kind` 기준(`TARGET_LABEL`·`personaForKind`).
- 링 0 규약: 비선택 면 `bg-muted/45`·선택 골드 면, 초점만 ring-2 brand. brand 버튼 `BRAND_PILL`(인디고 그림자, 비활성 면색). 이야기 카드의 지수 ETF 아이콘은 `ETF` 표기(공용 `StockIcon` 불변).
- AI 글 검사: 최근 5글과 3어절 구절 겹침(`same`, 종목 이름 마스킹), check/aged 마지막 느낌·물음(`nofeel`), 쏠림 주제는 큰 항목·합계 40%+만 짚음.
- news 유형은 소식↔구성 연결(`newsLink`: 환율→해외, 금리·통화정책→국내, 반도체→분야)이 있을 때만 쓰고 본문이 연결 항목 %를 말해야 통과(`link`). `자산해외` 같은 라벨 접합은 `leak`, 해외 지점 라벨의 괄호 설명 제거.
- nofeel 완화: 점검 글 마지막이 `~%예요/네요` 사실 단정일 때만 폐기(느낌 어휘 확대), 막연한 `항목` 표현(어떤 항목을 먼저 살필지 등)은 `vague` 폐기.

- [#5.280] 말투 2차: 제3자 관찰 화법 `obs`·글 목적 4종 `purpose0/pend`(공용 `voice-rules.ts`), few-shot 9개 목적형 재작성, qa D1(댓글 닉네임 로컬 초안)·D2(사람 글 행동 권유 오탐 제거)·D3(break-keep)·D4(진입 표식 전체 삭제·경로 테스트), F-FORUM 현행화
- [#5.280] 말투 보정: 1인칭 `제`(내 포트폴리오·내가 gram), 한 문장 `라서/이라` 이중 연결 `conn`, 고민·질문 글 물음 대상=첫 문장 고민 대상(`pend` 확장), 공유 글 막연한 느낌 문장 `vagfeel`
- [#5.280] qa 재확인: 글쓰기 닉네임 초안·USER_ACTION_Q 청유 복원·AiFootnote nowrap·KB F-FORUM 정정
- [#5.280] 말투 3차: 긴 라벨 줄임 말(`줄여서 …`)·지시어 인정(qvague/pend)·6자 구절 반복 `rep`·고민 글 - [#5.280] 말투 3차: 긴 라벨 줄임 말(줄여서 …)·지시어 인정(qvague/pend)·6자 구절 반복 rep·고민 글 % 필수 nopct·목적 표지 사전 확장
- [#5.280] qa 권고: 사람 글 청유 사자·파자 차단 복원, same 검사 흔한 첫 어절은 두 어절 비교, KB story-run 한도 현행화
- [#5.280] 말투: 같은 % 재언급 dup·내용 없는 소감 종결 vague·눈에 밟히 블랙리스트·% 없는 구성의 고민 글은 질문 글로
- [#5.280] 말투 전체 적용: 첫 댓글·종합도 정기 글과 같은 1인칭 구어체 후보 3개+checkVoice 검사(checkReply, voice.t reply/sum, 구형 구조 출력도 수용), 공용 SPEECH_COMMON
- [#5.280] AI 글 내용 보강: content-pack.ts(계좌 6·전략 6·대가 7 이유 문장·페르소나 매핑), 일반명 ETF 4종(458730·441640·279530·091160, 분야 ETF/펀드·kind), 새 주제 why/account/strategy/mentor(구성과 맞을 때만, 글당 각 1개), 검증 brand/figure/safe/rec/multi/scope/auth/disclose, 저장 스키마 변경 0(voice.tp 문자열·attach 기존 형식)
- [#5.280] 모든 정기 글에 내 이유 소재 필수(why0)·구성 이유 PERSONA_REASON·항목 낱말 금지(item)·점검 글 끝 % 필수·내용 없는 종결(알게 되었어요·특정 비중) 폐기·purpose 판정 첫 3문장
- 5.280 오탐 완화(수익원·실적과·계좌·참고/거든요 이유·5문장), 폐기 상세에 predict 낱말 기록, 폐기 원문은 기록 안 함
- 5.280 오탐 추가 완화(회사라서/회사만, 인용 뒤 내 구성 복귀 판정 확장)
- 5.280 보글 소재 문구 '사라' 제거, 인용 표현을 이유 표지로 인정
- 5.280 오탐 완화(포트폴리오를→오를, '싶어서 ~했어요' act 제외)
- 5.280 글-카드 모순 차단(absent: 채권·현금·배당 등), 계좌 소재는 보유와 맞을 때만, IRP·하람·가온 이유 문구 개선, routes 난수 고정
- 5.280 비중 묻는 글 % 누락 pend, 소재 직복제 copy 폐기(연속 10자)
- 5.280 이유-구성 일치(cond/plain)·소재 키워드형·메타 도입 금지(meta)
- 5.280 계좌별 보유 가능 표(ACCOUNT_ELIGIBLE)·acct 폐기·관찰형 어미 확장·'~볼지 ~볼까요' gram, 목업·난수 flaky 고정
- 5.280 사실 문장 관찰형 종결 일반화(obs)·이유-점검 혼합(ract)·환율 수식 정리
- 5.280 해외직투 소재 문구 보유 종류별 분리, 계좌 대상 문장 틀·acct 재시도 힌트에 대상 이름
- 5.280 정기 글 품질 방식(b): 검토자 1회(고르기+최소 수정, 수정안은 checkVoice 재통과 시만), 문체 소프트 12종은 폐기 대신 검토 힌트(softOut), VOICE_TRIES 5→3, 종합·보충 deadline 검사, cron 집계 로그(본문 0)
- 5.280 qa 최종 보정: 지수 상품=지수 추종 ETF만·ETF 합계 분리, 답글 범위·absent, 일정한 분배금·비중 비율·글을 써요, '사자' 오탐, 글마다 즉시 저장·AbortSignal·deadline, list·dup·vague·qform·ract 소프트화
- 5.280 이유 표지 누락(why0m)은 검토자 힌트로(고쳐지지 않으면 미게시), 수정안 거절 사유 집계
- 5.280 구제 경로(rescue, 3회 하드 시 수정 요청 1회)·1인칭 겸양 결정적 치환(honorific)·rescue 집계
- 5.280 사실·계좌 문장은 코드가 만든다(자리표시 {사실1}·{사실2}·{계좌} 치환, 누락·중복·모델 숫자 하드 폐기), 코드 문장은 중복 비교 제외, 최종 본문 meta 하드 게이트
