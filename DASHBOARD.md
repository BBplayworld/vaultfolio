# 📋 시크릿에셋 대시보드

> **마지막 갱신: 2026-11-29 02:11 KST** · 운영 최신 **v5.183** (스모크 PASS 23:24) · 운영 결함 없음 (Vercel 차단 해제 — 160.79.106.144/28 허용)
> 반영 승인은 CEO 에이전트. 대표 결정은 risk:high·반려 영역 재시도·원칙 변경·결제·외부 게시만.
> 지난 기록: [archive/DASHBOARD-2026-11-20.md](archive/DASHBOARD-2026-11-20.md)

## 🟥 대표님 할 일
> 근거: 신규 유입 진단 [_discovery/2026-11-24-acquisition-diagnosis.md](issues/_discovery/2026-11-24-acquisition-diagnosis.md) — 신규 웰컴 도착 주 6대, 최대 구멍은 **검색 미색인**
1. **[이번 주·30분] 구글 서치콘솔 등록** → sitemap(`/sitemap.xml`) 제출 → 가이드 6편 색인 요청 (HTML 태그 방식이면 확인 코드를 팀에 전달 → 코드 반영, DNS 방식이면 불필요)
2. **[이번 주·15분] 네이버 서치어드바이저** sitemap 재제출 + 13개 URL 수집 요청(`/guide/year-end` 포함)
3. **[11/25·5분] GA CSV** — '페이지 제목 및 화면 클래스'(행 250) 11/18~24 · 11/11~17 · 10/28~11/24 + 홈 × 날짜(11/11~24) + **채널 그룹·세션 소스 표 2장**. 대표 기기 ga-optout 켜짐 여부 한 줄
4. **[주 20분] W48 홍보 초안 게시 — 준비 완료(qa PASS)**: [_discovery/2026-11-25-w48-draft.md](issues/_discovery/2026-11-25-w48-draft.md) 네이버 블로그 1편 + Threads 5개(11/25~30 분산). 각 초안 아래 '대표 게시 체크' 3줄 확인 후 게시
5. **[홍보 D-5] KIS 시세 방침 확인** — 대대적 홍보 권고 시점 12월 셋째 주~1월 첫 주(선행: 색인 확인 → 웰컴 개선 2주 판독 → 지수 3기능 끄기). 홍보는 대표가 따로 요청 시 착수
- (선택) GitHub에서 `diag-kis-close` 브랜치 삭제 — 팀 권한으로 403

## ⚙️ 운영 모드
- ~~11/26 22:55 ~ 11/27 09:00 KST: 전 에이전트 Fable 모델, 무중단 진행(대표 지시)~~ 종료(02:30~07:50 사용량 한도로 중단 구간 있음)

## ▶ 대표 결정 11/27 18:55: 장기 대기 해제·바로 진행 (판독은 비차단 기록)

## ~~⏸ 대기 상태 (11/27 15:40)~~ → 15:50 대표 지시로 4차 발굴 착수(상세·주식 4개 박스 포함)
- ~~진행할 신규 과제 없음(CEO 판정).~~ 다음 행동: **12/4 09:30 5.169 머지 진행**(G2 확인 → id 교체·문구 보강 → qa 증분 → CEO → 머지·스모크). 관측: 받은 배당 G2 ~12/4·G3 ~12/11, 웰컴 4주 ~12/25, 대조 1줄 철수선 ~12/25.

## 🔄 진행 중
| 릴리스 | 내용 | 상태 | 다음 |
|---|---|---|---|
| **5.182** [#373](https://github.com/BBplayworld/vaultfolio/issues/373) | 투자 유형 PNG 넘칠 때만 분할 (+cash·loan 확인창 재현) | development · risk:low | developer 구현 + qa 재현 |
| **5.181** [#371](https://github.com/BBplayworld/vaultfolio/issues/371) | 종목 한 장 '투입 대비 배당률'·코인 삭제 확인창 (PNG 제외) · [PR #372](https://github.com/BBplayworld/vaultfolio/pull/372) | **v5.179 머지 11-28 18:23** · 운영 스모크 PASS 18:39 | — |
| **5.180** [#368](https://github.com/BBplayworld/vaultfolio/issues/368) | 맞추기 더블클릭·페이드 임계값·#369 코인 행 넘침 · [PR #370](https://github.com/BBplayworld/vaultfolio/pull/370) | **v5.178 머지 11-28 15:53** · 운영 스모크 PASS 16:09 | — |
| **5.179** [#366](https://github.com/BBplayworld/vaultfolio/issues/366) | 증권사별 '마지막 맞춘 날' · [PR #367](https://github.com/BBplayworld/vaultfolio/pull/367) | **v5.177 머지 11-28 13:01** · 운영 스모크 PASS 13:16 · risk:high(일괄 승인·CEO 승인) | 4주 판독(철수선) |
| **5.178** [#364](https://github.com/BBplayworld/vaultfolio/issues/364) | 임차보증금 선택지 제거·주식 분류 줄 정돈·320 펼침 잘림 · [PR #365](https://github.com/BBplayworld/vaultfolio/pull/365) | **v5.176 머지 11-28 10:45** · 운영 스모크 PASS 10:59 | — |
| **5.177** [#362](https://github.com/BBplayworld/vaultfolio/issues/362) | 부동산 분류 바 넘침·transition-all 정리 · [PR #363](https://github.com/BBplayworld/vaultfolio/pull/363) | **v5.175 머지 11-28 08:48** · 운영 스모크 PASS 09:03 | — |
| **5.176** [#360](https://github.com/BBplayworld/vaultfolio/issues/360) | 현금·부동산 비중 기준 통일·범례 정돈·부동산 라벨 · [PR #361](https://github.com/BBplayworld/vaultfolio/pull/361) | **v5.174 머지 11-28 05:47** · 운영 스모크 PASS 06:05 | — |
| **5.175** [#354](https://github.com/BBplayworld/vaultfolio/issues/354)·#357·#356 | 주식 전량 매도 삭제 평단 0·코인 전량 매도 무음 실패 안내·죽은 함수 정리 (#355·#358 보류) | **v5.173 머지 11-28 03:49** · 운영 스모크 PASS 04:03 | — |
| **5.174** [#352](https://github.com/BBplayworld/vaultfolio/issues/352) | 인증카드 레이어 UI·색상 정돈(대표 요청) · [PR #353](https://github.com/BBplayworld/vaultfolio/pull/353) | **v5.172 머지 11-28 00:22** · 운영 스모크 PASS 00:38 | — |
| **5.173** [#347](https://github.com/BBplayworld/vaultfolio/issues/347)·#348·#349·#350 | 해외 종목 숫자 신뢰(절세 엔화 100배·환율 섞인 합산 손익·매수 시 환율 희석)+새 소식 문구 | **v5.171 머지 11/27 22:29** · 운영 스모크 PASS 22:43 | — |
| **5.172** [#345](https://github.com/BBplayworld/vaultfolio/issues/345) | 웰컴 320 줄 나눔 정돈(G 펼침 칸 제거는 CEO 기각) | **v5.170 머지 11/27 21:06** · 운영 스모크 PASS 21:19 | — |
| **v5.153** [PR #312](https://github.com/BBplayworld/vaultfolio/pull/312) | #309 시세 신선도 | **운영 반영 11/26 17:50 KST** · 스모크 PASS | — |
| **v5.154** [PR #314](https://github.com/BBplayworld/vaultfolio/pull/314) | #310 증권사 이관 정리(risk:high, 대표 일괄 승인) | **운영 반영 11/26 17:55 KST** · 스모크 PASS | — |
| **v5.155** [PR #315](https://github.com/BBplayworld/vaultfolio/pull/315) | #313 배당 숫자 신뢰(bug) | **운영 반영 11/26 18:29 KST** · 스모크 PASS | 판독: 배당·성적표 경계 18:29 |
| **v5.156** [PR #316](https://github.com/BBplayworld/vaultfolio/pull/316) | #311 기록 입력 정확도 | **운영 반영 11/26 19:36 KST** · 스모크 PASS | — |
| **v5.157** [PR #318](https://github.com/BBplayworld/vaultfolio/pull/318) | #317 상세에서 보는 배당 | **운영 반영 11/26 19:53~57 KST** · 스모크 PASS | — |
| **v5.158** [PR #320](https://github.com/BBplayworld/vaultfolio/pull/320) | #319 상세·주식 증권사별 합계 | **운영 반영 11/26 20:26~38 KST** · 스모크 PASS | — |
| **v5.159** [PR #322](https://github.com/BBplayworld/vaultfolio/pull/322) | #321 맞추기 정확성 마감(코인 고아 거래·토스트 되돌리기) | **운영 반영 11/26 21:20~31 KST** · 스모크 PASS | 대조 1줄 → 재설계 후 재도입 |
| **v5.161** [PR #330](https://github.com/BBplayworld/vaultfolio/pull/330) | #325 웰컴 첫 문장·코인 거래소별 합계 + #326 320 배당 표 2단 | **운영 반영 11/27 00:42~53 KST** · 스모크 PASS | 웰컴 새 4주 판독(00:53~12/25) |
| ~~5.164~~ [#327](https://github.com/BBplayworld/vaultfolio/issues/327) | 저장 스키마 passthrough | **보류**(받은 배당 기록이 분리 키 방식이라 불필요, 예·적금 재개 시) | — |
| **v5.162** [PR #331](https://github.com/BBplayworld/vaultfolio/pull/331) | #328 맞추기 결과 대조 1줄('맞아요'만, 축소) | **운영 반영 11/27 02:03~14 KST** · 스모크 PASS | 철수선 4주(~12/25) |
| **5.165** [#332](https://github.com/BBplayworld/vaultfolio/issues/332) | 배당 표 2단 640 미만·max-[359px] 정리 · [PR #333](https://github.com/BBplayworld/vaultfolio/pull/333) | **운영 반영 11/27 08:30** · 화면 스모크 PASS(09:35 v5.164 스모크와 함께) | — |
| **v5.165** [PR #336](https://github.com/BBplayworld/vaultfolio/pull/336) | #335 증권사 현금 한 장 | **운영 반영 11/27 13:25~39** · 스모크 PASS | — |
| **5.168** [PR #338](https://github.com/BBplayworld/vaultfolio/pull/338) | #337 R3 평단만 맞춘 종목 맞춘 날 유지(과거 배당 과대 수정) | **운영 반영 11/27 14:29~40** · 스모크 PASS | — |
| **v5.167** [PR #342](https://github.com/BBplayworld/vaultfolio/pull/342) | #341 상세·주식 도구 타일 줄이기(대표 질문) | **운영 반영 11/27 18:33~45** · 스모크 PASS | 다음 C1 비중 범례 압축(11/28 착수) · 12/20 2단계 |
| **5.169** [#339](https://github.com/BBplayworld/vaultfolio/issues/339) | 배당 입금 지급일 버튼·증권사 현금 계좌 기본값 · [PR #340](https://github.com/BBplayworld/vaultfolio/pull/340) draft | **운영 반영 11/27 19:15~29** · 스모크 PASS | — |
| **5.171** [#343](https://github.com/BBplayworld/vaultfolio/issues/343) | 상세·주식 첫 화면 종목 보이기(X-Ray 단독·비중 범례 압축) · [PR #344](https://github.com/BBplayworld/vaultfolio/pull/344) | **v5.169 머지 11/27 20:13** · 운영 스모크 PASS 20:28 | — |
| **5.166** [#329](https://github.com/BBplayworld/vaultfolio/issues/329) | 받은 배당 기록(분리 키, risk:high) · [PR #334](https://github.com/BBplayworld/vaultfolio/pull/334) | **운영 반영 11/27 09:20~35** · 스모크 PASS(2기기 왕복은 로컬 prod 대체) · G1 통과 | 관측 G2 ~12/4 · G3 ~12/11 |
| **v5.160** [PR #324](https://github.com/BBplayworld/vaultfolio/pull/324) | #323 배당 문구·숫자 마감(지급일 수량 문구·예상 단일 정본·차트 320) | **운영 반영 11/26 22:50~23:04 KST** · 스모크 PASS | 320 배당 표 2단 → 별도 |
| **v5.152** [PR #307](https://github.com/BBplayworld/vaultfolio/pull/307) | #306 데이터 안전 회귀 테스트(앱 코드 0) | **운영 반영 11/26 04:30 KST** | — |
| **다음** | 상세·현금 320 현금 거래 9자리 출금 겹침 | 11/27 10:17 착수 예약 | 하루 1머지 |
| **v5.151** [PR #305](https://github.com/BBplayworld/vaultfolio/pull/305) | #304 홈 Hero·원인 행 표시 일치(bug) | **운영 반영 11/26 04:17 KST** · 운영 스모크 PASS | 가드레일: 홈 변동 원인 열기 기기 수·'숫자 안 맞음' 제보 0 |
| **v5.143** [PR #289](https://github.com/BBplayworld/vaultfolio/pull/289) | 투자 탭 폐지 → 상세·성과 2탭 | **운영 반영 11/24 14:56 KST** · 운영 스모크 PASS | 4주 판독(12/22 전후) |
| **v5.144** [PR #291](https://github.com/BBplayworld/vaultfolio/pull/291) | #288 R1 — 상세·성과 중복 입구·안 쓰는 버튼 4개 정리 | **운영 반영 11/25 01:13 KST** · 운영 스모크 PASS | 4주 판독(실패 기준: 핵심 4화면 중 2개 동시 3기기↓) · R2 12/20 후 |
| **v5.145** [PR #294](https://github.com/BBplayworld/vaultfolio/pull/294) | #293 대표 제보 — 과거 소급(미반영) 입출금이 성과 원인 순유입으로 | **운영 반영 11/25 20:19 KST** · 운영 스모크 PASS | — |
| **v5.146** [PR #296](https://github.com/BBplayworld/vaultfolio/pull/296) | #290·#292 상세 허브 '추가하기' 줄·웰컴 등록 버튼 첫 화면·다크 대비·홈 팁 계측 | **운영 반영 11/25 23:08 KST** · 운영 스모크 PASS | 판독 홈 팁 2주·웰컴 4주 |
| **v5.147** [PR #297](https://github.com/BBplayworld/vaultfolio/pull/297) | #295 '기록만' 의미 정리(#293 후속) — 배지·도움말 통일·기록만 삭제 확인·연 결산 '꺼낸 돈' | **운영 반영 11/26 00:20 KST** · 운영 스모크 PASS | — |
| **v5.148** [PR #299](https://github.com/BBplayworld/vaultfolio/pull/299) | #298 상세 목록 320 읽힘 — 종목명 어절 줄바꿈·거래 행 정돈 | **운영 반영 11/26 01:23 KST** · 운영 스모크 PASS | — |
| **v5.149** [PR #301](https://github.com/BBplayworld/vaultfolio/pull/301) | #300 320 읽힘 2차 — 코인·실물 금액 잘림·현금 요약·결산 문장 | **운영 반영 11/26 02:32 KST** · 운영 스모크 PASS | — |
| **v5.150** [PR #303](https://github.com/BBplayworld/vaultfolio/pull/303) | #302 월 탭 '순유입' 도움말 정정·상세 허브 설명 줄 제거·320 현금 거래 행 | **운영 반영 11/26 03:25 KST** · 운영 스모크 PASS | R1 판독 시 허브 설명 줄 제거가 첫 revert 후보 |

## 📅 다가오는 확인
- ~~판독 화면 머지 동결~~ 해제(대표 11/26: GA 표본 무의미, 계속 고도화)
- 11/25: GA CSV 기록 — 투자 탭·가이드 9편 기기 수, #249·#245 반응, D12 발굴(웰컴 빼기·사용 적은 화면 합치기)
- 12/20 전후: 투자 탭 4주 판독 → R4 방향
- 2027-01 첫 주: 시장 역사 연간 갱신 릴리스
- 11/27(금) 09시: 첫 월 결산 알림 수신
- 12월 첫 주: 가계금융복지조사 공표 → 통계 갱신

## ✅ 최근 머지
11/27 v5.162 #328 대조 1줄 축소(CEO·대표 사후 알림) · 11/27 v5.161 #325·#326 웰컴·코인 거래소별·320 배당 표(CEO) · 11/26 v5.160 #323 배당 문구·숫자 마감(CEO) · 11/26 v5.159 #321 맞추기 정확성(CEO) · 11/26 v5.158 #319 증권사별 합계(CEO) · 11/26 v5.157 #317 상세에서 보는 배당(CEO) · 11/26 v5.156 #311 기록 입력 정확도(CEO) · 11/26 v5.155 #313 배당 숫자 신뢰(CEO) · 11/26 v5.154 #310 증권사 이관(대표 일괄 승인·CEO) · 11/26 v5.153 #309 시세 신선도(CEO) · 11/26 v5.152 #306 데이터 안전 테스트(CEO) · 11/26 v5.151 #304 홈 Hero·원인 행(CEO) · 11/26 v5.150 #302 도움말·허브(CEO) · 11/26 v5.149 #300 320 2차(CEO) · 11/26 v5.148 #298 상세 목록 320(CEO) · 11/26 v5.147 #295 '기록만' 정리(CEO) · 11/25 v5.146 #290·#292 강화 1차(CEO) · 11/25 v5.145 #293 미반영 입출금 원인 반영(CEO, 대표 제보) · 11/25 v5.144 #288 R1 상세·성과 정리(CEO) · 11/24 v5.143 투자 탭 폐지(CEO) · v5.142 신규 현금 반복 표시 수정(대표 승인) · 11/23 v5.141 투자 탭 R3-3(CEO) · v5.140 투자 탭 R3-2(CEO) · v5.139 투자 탭 R3-1(CEO) · v5.138 홈 순자산 구성(CEO) · v5.137 홈 내 종목 오늘 외(CEO) · 11/22 v5.136 투자 탭 R2(CEO) · v5.135 투자 탭 고도화 R1(CEO) · v5.134 투자 탭(대표 승인) · 11/21 v5.133 연말 검색 가이드 · 11/20 v5.128 아침 알림 개편 · v5.129 Next.js 보안 패치 · v5.130 내 결정 표시 · v5.131 체험→내 자산 · v5.132 체험 보강 — 모두 운영 스모크 PASS
- 2026-11-28 20:30 **CEO 판정** → #376 [5.183] 배당 추정 결함 A+B(medium, 개발 착수) · #377 [5.184] 배당 용어·UI 통일(low, 5.183 뒤 기획). 5.182(#375)는 qa 진행 중.
- 2026-11-28 20:50 **5.182 qa FAIL**(head 1f946bf): #374 확인창 PASS, #373 PNG D-1 여유 17px로 main 한 줄 문장 61개가 2줄(길어지는 카드 9.7%) · D-2 열림 애니메이션 중 측정으로 결과 비결정. → 여유 0px(qa 측정 0%)·레이아웃 px 비교·ui 지적 2건(1글자 토큰 분할 금지, 확인창 text-balance) 일괄 수정 지시.
- 2026-11-28 21:05 **5.183 구현 완료**(issue-5.183 head 5950447, A 17fe580·B 6d5b595·KB). 데모 예상 5,364·Hero 165,376(목표 ±1 안), 삼성 분기·지난 달 추정 0, vitest 4,853 통과, 저장 변경 0. qa 착수(남은 위험: 불리기 annualAtHeldQty 원본 합산 판정 포함). PR은 5.182 머지 후 생성.
- 2026-11-28 21:15 **5.182 수정 push** head d3756c2(여유 0px·레이아웃 px 비교·1자 어절 분할 금지·확인창 text-balance). 열거 재계산 길어지는 카드 0%. 증분 qa·ui-review 착수, PR 본문 갱신.
- 2026-11-28 21:30 **5.182 ui 재검수 PASS**(d3756c2): 여유 0px 수용·1자 어절 분할 금지·확인창 text-balance 반영, 애플37 새 분할(15:20)이 main보다 나음. 후속 후보: '-고'·'-며' 어미 뒤 분할 우선. qa 재검 대기.
- 2026-11-28 21:50 **5.183 qa FAIL(B 1회째)** head 5950447: A·데모 수치(5,364/165,376)·KST 경계·데이터 안전 PASS, annualAtHeldQty 결함 아님 판정. D-1 작년 중간 상장 종목 빈도 과소(월배당→분기·추정 0) → 직전 12개월 건수 반영 수정 지시. 2회째 FAIL 시 B는 5.184 이관(CEO 철회선).
- 2026-11-28 22:00 **5.183 D-1 수정 push** head ee8aed7(직전 12개월 건수·상장 첫해 평균 간격 보정). qa 재현 5패턴 통과·데모 수치 유지. 반기 테스트 1건 시나리오 교체(지급월 앞당겨진 반기→분기 판정 위험) 포함 증분 재qa 착수.
- 2026-11-28 22:20 **5.183 재qa FAIL(B 2회째, D-2 국내 반기 4·8월 분기 오판)** → CEO 철회선 유지: A만 남기고 B revert, B는 5.184 이관(패턴표 선고정). developer revert 진행 → qa 재검(A만) → CEO 브리프.
- 2026-11-28 22:30 **5.183 B revert 완료** head 0361410(src = A 17fe580과 동일). A만 데모: 지급 160,012·예상 29,414·Hero 189,426(삼성 12월 24,050 기존 결함 잔존), 1~11월 예정 0. qa 재검(A만) 착수. #376 이관 코멘트·STATE 5.184 B 범위 기록.
- 2026-11-28 22:50 **5.182 머지(CEO 승인) → main 6bc2219, 표시 v5.180** 운영 스모크 진행 중. 5.183 A만 재qa PASS → main 병합(changelog 충돌 해소) 후 PR·CEO 브리프.
- 2026-11-28 20:30 **v5.180 운영 스모크 PASS**(qa, 번들 "5.180" 관측 20:28:08 KST = C144 판독 경계). 투자 유형 PNG 787ms 저장·빈 줄 0·preview와 바이트 동일, 다른 2종 정상, 현금·대출 확인창 360폭 2줄, 전송은 기존 xray-classify 1건(수량·금액 없음), 차단 0.
- ⚠️ 시각 정정: 이 절의 19:40~22:50 표기는 실제 시각보다 앞서 적힌 추정치. 실제 순서는 같고 모두 20:30 이전.
- 2026-11-28 20:40 **5.183 PR #378 생성**(head 556e23a, main 6bc2219 병합·changelog 충돌 해소, src = A만). 병합 head 증분 qa 진행 → CEO 브리프.
- 2026-11-28 20:35 **5.183 머지(CEO 승인, medium) → main c6fca54, 표시 v5.181** 배당 지난 달 '예정' 제외. 운영 스모크 진행 중. 다음: 5.184(#377) 용어·UI + B 빈도 판정(패턴표 선고정, 2027-01 전 반영 권고).
- 2026-11-28 20:37 **v5.181 운영 스모크 PASS**: 1~11월 예정 0·Hero=허브·KIS 정상. 5.184(#377) 착수: planner·ui 용어 표(C166)·대조표(C133), qa B 패턴표 기대값 확정.
- 2026-11-28 20:41 **5.184 spec 완료**(planner): 용어 지급·예상 2개, 열 머리 `최근 1주당 · 지급 · 올해 합계`, `보유 N주`→`지금 N주`, 주당=최근 확정 1회(데모 삼성 566→370), 배지 글자 `N월` 통일+375 배지 범례 1줄(모양 1개면 숨김), InfoHint 구현 일치+해외 1줄, 행 검산 = 주당×지금 수량×점선 배지 수. ui.md 착수, B 패턴표 qa 진행 중.
- 2026-11-28 20:44 **5.184 B 패턴표 확정**(qa): 40행, main 실패 10행(특별배당 3·연1회 이동 4·삼성 2·반기 2·3월 1), 나머지 30행은 악화 감시. 초안 규칙 사본 40/40 통과(span 없음, 월배당 n≥7). CEO 확인: 출발점 '올해 >4건 월배당'→'n≥7' 변경.
- 2026-11-28 20:48 **5.184 방향 확정·개발 착수**(#377 status:development, medium). 브랜치 issue-5.184(main c6fca54). 대표 알림 발송.
- 2026-11-28 21:05 **5.184 구현 완료·PR #379**(head eaca6eb, 테스트 선커밋 775c20c→B 7d9e206→C 935766c→KB). 40/40, 데모 예상 5,364·Hero 165,376, 삼성 분기·최근 1주당 370, 새 소식 20261128-02. qa·ui-review 병렬 착수.
- 2026-11-28 21:13 **5.184 ui-review 조건부**: 라이트 선택 예상 배지 글자 대비 4.19(<4.5) → text-foreground 1건. 나머지 PASS, 차트 막대 빈 캡처는 fullPage 캡처 방식 문제(결함 아님). qa 대기 후 수정 일괄.
- 2026-11-28 21:41 **5.184 qa FAIL**: B D-B1(작년 9~12월 상장 월배당 올해 상반기 반기·분기 오판, main 대비 악화 9행) → CEO 폐기선 해당. C D-C1(선택 예상 배지 대비 4.19)·D-C2(해외 원화 1주당 정수 반올림 검산 3원 차). CEO 2차 판정 중.
- 2026-11-28 21:42 **CEO 2차 판정: 5.184 B 폐기 → C만(risk:low)**. developer B revert·배지 색·새 소식 body·KB 정리 진행. #377 코멘트·라벨 risk:low.
- 2026-11-28 21:47 **5.184 수정 push** head fb31093(B revert·배지 indigo-600·새 소식 body·KB). route·client main diff 0, 데모 v5.181과 동일. PR #379 본문 C만으로 갱신. qa·ui 재검 착수.
- 2026-11-28 21:57 **5.184 머지(CEO 승인, low) → main 0a20329, 표시 v5.182** 배당 용어·UI 통일(B 폐기). 운영 스모크 진행 중.
- 2026-11-28 21:59 **v5.182 운영 스모크 PASS** — 대표 배당 탭 지적 대응 완료(v5.181 지난 달 예정 제외 + v5.182 용어·UI). 열린 릴리스 없음. 후속 후보: destructive 대비·공용 dialog 정리, cash/loan 빈 상태 합니다체, 줄바꿈 '-고/-며' 우선, InlineSelector radius, #358(hold).
- 2026-11-28 22:42 **대표 지적(인증카드)**: "인증카드 회색 레이어와 컨텐츠의 완전 블랙의 조화가 일반 페이지 ui와 적합한지 점검. 대비 색상이 너무 눈에 띔" → ui-designer 실측·토큰 대조·개선안 비교 착수(_discovery/2026-11-28-cert-card-layer-contrast). 대표 지적 영역(인증카드 v5.172 후속) — 재시도 여부 CEO 판정 예정.
- 2026-11-28 22:49 **인증카드 점검 결과**: 다크에서 회색 틀(L*15.9) 안 검은 판(L*3.7) 역전, ΔL* 12.2(일반 페이지 6.4의 2배) — 대표 지적 맞음. CEO 안 A 채택 → **5.185 = #380**(low) 개발 착수.
- 2026-11-28 23:07 **5.185 구현·PR #381**(head 58be29b, share-menu 1줄). dev 실측: 다크 ΔL* 0(main 12.2), 라이트 픽셀 동일, 저장 PNG 12장 sha256 동일. ui-review·qa 병렬 착수.
- 2026-11-28 23:22 **5.185 머지(CEO 승인, low) → main 8408802, 표시 v5.183** 인증카드 다크 면 색. 운영 스모크 진행 중.
- 2026-11-28 23:25 **v5.183 운영 스모크 PASS** — 인증카드 다크 면 대표 지적 대응 완료. 열린 릴리스 없음.
- 2026-11-29 01:56 **정기 실행(새벽, 알림 보류)**: 0단계 대표 코멘트·열린 PR 0, 직전 머지 4건 운영 스모크 이미 PASS(C 생략). 큐 0(#288 2단계 v5.169 반영 완료·나머지 보류) → D 자율 발굴 착수(business·planner·developer·ui 병렬, _discovery/2026-11-29-d-run).
- 2026-11-29 02:11 **D 선정**: 5.186 = #382 국내 배당 연도 경계(medium, qa 재현 진행 중) + #383 다크 팝업 안쪽 면 정돈(low). 새벽이라 대표 알림은 STATE 보류 알림에 적재.
