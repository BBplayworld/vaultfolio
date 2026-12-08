# 📋 시크릿에셋 대시보드

> **마지막 갱신: 2026-12-08 13:55 KST(정기 실행, 대표 지시로 신규 착수 보류)** · 운영 **v5.251**(main 737cc34, 5.253 #550 월말·연말 편집값 결산 반영·#551 용량 부족 무음 소실 차단·#552 주식 없는 기기 시세 알림 제거, CEO 승인(대표 위임) risk:medium, 운영 스모크 PASS) · v5.250(main 1021c3b, 5.252 #553 복원 기록 소실 수정, 운영 스모크 PASS) · 열린 릴리스 없음 · 후속 #556·#557 대표 지시로 진행 중지 · v5.249(main de5ec93, 5.251 #547 지난해 결산 끝값 기록일·#548 공유 받기 증감 숨김·이관 [보기] 알림 표시, CEO 승인(대표 위임) risk:low, 운영 스모크 PASS) · v5.248(main 09a1e39, 5.250 복원 후속 버그 5건, CEO 승인, 운영 스모크 PASS) · v5.247(main 34331c8, #538 복원 기능, 대표 승인 머지, 운영 스모크 PASS) · v5.246(main 2100ff7, 5.248 #535 연 탭 끝값, CEO 승인 머지, 운영 스모크 PASS) · v5.245(main ec9cf57, 5.247 #534 저장 데이터 보호, 대표 승인 머지, 운영 스모크 PASS, C216 해제) · 버그 점검 10건 분류 완료 — 묶음 A #533 **v5.244 머지**(main c7f532d, CEO 승인(대표 위임), 운영 스모크 PASS) · 진단 트랙(평가손익 차이·성과 연 끝값) 진행 · C216 스키마 변경 동결 · 운영 **v5.244**(main c7f532d, 5.246 #533 입력·계산 오류 수정) · v5.243(main e190643, 5.245 #531 자산 업데이트 시트 중복 알림 정리 — **CEO 승인 머지(대표 위임) 09:39 KST**, 운영 스모크 PASS) · v5.242(c2d0811, 5.244 — 스모크 PASS) · v5.241(c920d82, 5.243 — 스모크 PASS) · v5.240(main 41464db, 5.242 #525 자산 업데이트 아이콘·하위 화면 흐름 통일 — **CEO 승인 머지(대표 위임) 01:13 KST**, 운영 스모크 PASS) · v5.239(e2331fc, 5.241 — 스모크 PASS) · v5.238(03ab046, 5.240 — 스모크 PASS) · v5.237(20187aa, 5.239 — 스모크 PASS) · v5.236(8050e5a, 5.238 — 스모크 PASS) · v5.235(6381fbf, 5.237 — 스모크 PASS) · v5.234~v5.224 스모크 PASS · **v5.196 웰컴 판독 경계 2026-12-05 23:29:59 KST** · 발굴 6차(사업): W52 결산 시즌 초안 qa PASS(게시는 대표 판단)
> 반영 승인은 CEO 에이전트. 대표 결정은 risk:high·반려 영역 재시도·원칙 변경·결제·외부 게시만.
> 지난 기록: [archive/DASHBOARD-2026-11-20.md](archive/DASHBOARD-2026-11-20.md)

## 🟥 대표님 할 일
> 갱신 2026-12-06 02:50 KST, CEO 판정 [ceo-d-6th](issues/_discovery/2026-12-06-run/ceo-d-6th.md) — 색인 요청은 12-03 대표 지적(sitemap 자동 수집, `robots.ts` 선언)에 따라 내림
1. **[12/12·5분·비차단] GA CSV** — 12/5~12/11 '페이지 제목 및 화면 클래스' × 기기 + 채널 그룹·세션 소스 표
2. **[홍보 D-5] KIS 시세 방침 확인** — 유지. 대대적 홍보 시작 여부는 대표가 따로 요청
3. **[12/26 전·10분] W52 결산 시즌 게시 판단 — 초안 준비 완료(qa PASS)**: [marketing-w52-draft.md](issues/_discovery/2026-12-06-run/marketing-w52-draft.md) 네이버 블로그 1편(12/28) + Threads 3개(12/26·12/30·1/6). 게시 여부·시점은 대표 결정(외부 게시). W48 게시 항목은 기한 경과로 내림
- (선택) 구글 서치콘솔 소유 확인 1줄
- (선택) GitHub에서 `diag-kis-close` 브랜치 삭제 — 팀 권한으로 403

## ⚙️ 운영 모드
- ~~11/26 22:55 ~ 11/27 09:00 KST: 전 에이전트 Fable 모델, 무중단 진행(대표 지시)~~ 종료(02:30~07:50 사용량 한도로 중단 구간 있음)

## ▶ 대표 결정 11/27 18:55: 장기 대기 해제·바로 진행 (판독은 비차단 기록)

## ~~⏸ 대기 상태 (11/27 15:40)~~ → 15:50 대표 지시로 4차 발굴 착수(상세·주식 4개 박스 포함)
- ~~진행할 신규 과제 없음(CEO 판정).~~ 다음 행동: **12/4 09:30 5.169 머지 진행**(G2 확인 → id 교체·문구 보강 → qa 증분 → CEO → 머지·스모크). 관측: 받은 배당 G2 ~12/4·G3 ~12/11, 웰컴 4주 ~12/25, 대조 1줄 철수선 ~12/25.

## 🔄 진행 중
| 릴리스 | 내용 | 상태 | 다음 |
|---|---|---|---|
| **5.252** [#553](https://github.com/BBplayworld/vaultfolio/issues/553) | 이전 상태 복원 시 30일 밖 일별 기록 소실(용량 무관, #551에서 분리) | **v5.250 머지**(1021c3b, [PR #554](https://github.com/BBplayworld/vaultfolio/pull/554) head 8e3b311, CEO 승인(대표 위임)) · qa PASS(120조합 독립 검증) · risk:medium | 운영 스모크 PASS · 이미 소실된 행 복구 원천 없음(노출 약 1.5일) · C226 추가 |
| 5.253(예정) [#550](https://github.com/BBplayworld/vaultfolio/issues/550)·[#551](https://github.com/BBplayworld/vaultfolio/issues/551)·[#552](https://github.com/BBplayworld/vaultfolio/issues/552) | 월말·연말 편집값 결산 반영 · 용량 부족 무음 소실 차단 · 주식 없는 기기 시세 알림 제거 | **v5.251 머지**(737cc34, [PR #555](https://github.com/BBplayworld/vaultfolio/pull/555) head aee9bdf, CEO 승인(대표 위임)) · qa 1회 FAIL(문서·본문) 후 PASS · risk:medium | 운영 스모크 PASS(6/6) · 후속 #556·#557 중지(대표 지시) |
| **5.251** [#547](https://github.com/BBplayworld/vaultfolio/issues/547)·[#548](https://github.com/BBplayworld/vaultfolio/issues/548) | 지난해 결산 끝값 기록일 캡션·공유 받기 당일 증감 숨김·이관 [보기] 알림 미표시 수정(Toaster 순서) | **v5.249 머지**(de5ec93, [PR #549](https://github.com/BBplayworld/vaultfolio/pull/549) head b8d91c4, CEO 승인(대표 위임) 08:4x KST) · UI 승인 · qa PASS · risk:low | 운영 스모크 PASS · 후속 후보: 320 캡션 `12/24 기록이에요` nowrap, 첫 저장 토스트 2건(기존 동작, qa 보고 정정) |
| **5.247** [#534](https://github.com/BBplayworld/vaultfolio/issues/534) | 저장 데이터 읽기 실패 시 덮어쓰기·확산 차단, 보관본·보류·확인창(S5b) | **v5.245 머지**(ec9cf57, [PR #537](https://github.com/BBplayworld/vaultfolio/pull/537) head 23880e9) · qa PASS(5회 FAIL 후) · UI 승인 · CEO 승인 권고 · risk:high | 결정: 반영·롤백 하한·신규 문구 4건·C216 해제 시점 |
| **5.246** [#533](https://github.com/BBplayworld/vaultfolio/issues/533) | 숫자 입력 거부 안내·되돌리기 평단 오류·월말 기간·허브 주식 손익(환차 포함) | **v5.244 머지**(c7f532d, [PR #536](https://github.com/BBplayworld/vaultfolio/pull/536) head 8e03618, CEO 승인(대표 위임), 1회 qa FAIL 후 수정) · qa 보류: 실기기 미확인 / 그 외 PASS · UI 승인 · risk:medium | 운영 스모크 PASS · 후속: 정수 칸 `0.5` 입력 시 `05` 표시(앞자리 0 정규화 검토), 합계 초과 메시지 shouldFocus, 평단 미상 문구 사유 |
| **5.245** [#531](https://github.com/BBplayworld/vaultfolio/issues/531) | 자산 업데이트 시트 저장 시 중복 알림 정리(시트 복귀 성공 토스트 생략, 9경로 13곳) | **v5.243 머지**(e190643, [PR #532](https://github.com/BBplayworld/vaultfolio/pull/532) head 66e98dd, CEO 승인(대표 위임) 09:39 KST) · qa 보류: 실기기 미확인 / 그 외 PASS · UI 승인 · risk:low | 운영 스모크 PASS · 후속: 라이트 2depth '40일 전' orange-700 붉은 기(warningText 판정), e2e는 innerText로 표시 판정 |
| **5.244** [#529](https://github.com/BBplayworld/vaultfolio/issues/529) | 토스트가 하단 버튼 가림 해소(오프셋 규칙 확장)·라벨 배지 대비(자율 발굴) | **v5.242 머지**(c2d0811, [PR #530](https://github.com/BBplayworld/vaultfolio/pull/530) head f091939, CEO 승인(대표 위임) 08:43 KST; 상단 이동안 CEO 반려→하단 유지, 1회 qa FAIL 후 수정) · qa 보류: 실기기 미확인 / 그 외 PASS · risk:low | 운영 스모크 PASS · 후속 1순위: FAB 시트 맞추기 저장 시 토스트 생략(인라인 알림 중복·'자산 추가' 행 가림) |
| **5.243** [#527](https://github.com/BBplayworld/vaultfolio/issues/527) | 주의 글자 색 단일 토큰(warningText) 통일·라벨 배지 대비 | **v5.241 머지**(c920d82, [PR #528](https://github.com/BBplayworld/vaultfolio/pull/528) head 023e4ce, CEO 승인(대표 위임) 02:06 KST, 1회 반려 후 재구현) · qa 보류: 실기기 미확인 / 그 외 PASS · risk:low | 운영 스모크 PASS · 후속: 다크 `국내` 배지 4.19 |
| **5.242** [#525](https://github.com/BBplayworld/vaultfolio/issues/525) | 자산 업데이트 아이콘 영역 AI 느낌 제거·하위 화면(방식 선택·업로드·입력 폼·재동기화) 흐름 통일 | **v5.240 머지**(41464db, [PR #526](https://github.com/BBplayworld/vaultfolio/pull/526) head d949b11, **CEO 승인(대표 위임)** 01:13 KST) · qa 보류: 실기기 미확인 / 그 외 PASS @d949b11 · UI 승인 · risk:medium | 운영 스모크 PASS · 후속: F2 실패 제목 주황·국내 인디고 배지·라이트 '40일 전' 붉은색·토스트 위치·spec §6-5 문구 |
| **5.241** [#523](https://github.com/BBplayworld/vaultfolio/issues/523) | iPhone PWA 알약 스크롤 축소 미동작 · 자산 업데이트 시트 하단 여유(모바일) | **v5.239 머지**(e2331fc, [PR #524](https://github.com/BBplayworld/vaultfolio/pull/524) head 2a0d2c5, 대표 승인 23:12 KST) · qa 그 외 PASS(실기기 보류) | 운영 스모크 PASS |
| **5.240** [#520](https://github.com/BBplayworld/vaultfolio/issues/520)·[#521](https://github.com/BBplayworld/vaultfolio/issues/521) | PWA 스크롤 중 하단 알약 25% 축소 · 자산 업데이트 D안(1depth 2선택→보유 자산만·자산 추가 접기·환율 줄 제거) | **v5.238 머지**(03ab046, [PR #522](https://github.com/BBplayworld/vaultfolio/pull/522) head f0e6954, 대표 승인 21:40 KST) · qa 그 외 PASS(실기기 보류) | 운영 스모크 PASS |
| **5.239** [#518](https://github.com/BBplayworld/vaultfolio/issues/518) | 선택 하단 파란 줄 제거·홈 도넛 위 텍스트 메뉴만 제거(도넛 조각 필터 유지·중앙 순자산 누르면 전체 복귀)(대표 지시) | [PR #519](https://github.com/BBplayworld/vaultfolio/pull/519) head 9785cd0 · qa 보류: 실기기 미확인 / 그 외 PASS · Vercel success · risk:medium | **v5.237 머지**(20187aa, 대표 승인 20:28 KST) · 운영 스모크 PASS |
| **5.238** [#509](https://github.com/BBplayworld/vaultfolio/issues/509)·#511~#517 | 자산 업데이트 전면 고도화·팔레트·다크 레이어·플로팅 알약·인증카드 빨강·세그먼트 통일·폴리시·앱 전체 인터랙션 모션(G2 .92) | [PR #510](https://github.com/BBplayworld/vaultfolio/pull/510) head 30ea2b8 · qa 그 외 PASS(실기기 보류)·UI 승인·CEO medium PASS · Vercel success | **v5.236 머지**(8050e5a, 대표 승인 19:51 KST) · 운영 스모크 PASS(§26) |
| **5.227** [#478](https://github.com/BBplayworld/vaultfolio/issues/478) | 홈 7일 카드 날짜 라벨 320/360 끊김·미주 요일 보정(dashboard.tsx 1파일) | **v5.225 머지**(d21c147, [PR #480](https://github.com/BBplayworld/vaultfolio/pull/480) head 3abcc1c) · qa PASS·UI 승인·CEO 승인 · risk:low | 운영 스모크 PASS(16:09Z, 320·375 두 줄·1280 한 줄) |
| **자산 업데이트 전면 고도화**(대표 지시) | 진입점·화면 구조·매수매도 기록 위치·최신화 흐름 재설계 | 이력 추적·qa 실측 완료(하단 잘림 재현: 667·740 높이) · 기획·사업 합의·CEO 수정 후 진행·ui.md·시안 대표 검토 대기(실기기 결제 결정 대기) | 방향(기획+사업+UI)→CEO→대표 알림 · 반영 대표 승인 |
| **5.237** [#507](https://github.com/BBplayworld/vaultfolio/issues/507) | 결산 가이드 버튼 → 예시 올해 결산(연 탭) 직행 · GA 주석 정정 | **v5.235 머지**(6381fbf, [PR #508](https://github.com/BBplayworld/vaultfolio/pull/508) head b7beff7) · qa PASS(C1~C202)·CEO 승인 · risk:low · 머지 12-06 10:47 KST | 운영 스모크 PASS |
| **5.236** [#503](https://github.com/BBplayworld/vaultfolio/issues/503)·[#504](https://github.com/BBplayworld/vaultfolio/issues/504)·[#505](https://github.com/BBplayworld/vaultfolio/issues/505) | A 백업 안내 유예 기준 · B 공유 링크 받기 전 확인창 · C 동기화 카드 문구 | **v5.234 머지**(e2b033d, [PR #506](https://github.com/BBplayworld/vaultfolio/pull/506) head 40641a7) · qa PASS(C1~C200)·UI 승인·CEO 승인 · risk:medium · 머지 12-06 10:11 KST | 운영 스모크 PASS(판독 경계 12-06 10:14 KST) |
| **5.235** [#499](https://github.com/BBplayworld/vaultfolio/issues/499)·[#500](https://github.com/BBplayworld/vaultfolio/issues/500)·[#501](https://github.com/BBplayworld/vaultfolio/issues/501) | A 절세 시뮬 수수료 문구·수량 버튼 · B 거래 내역 빈 목록 필터 구분 · C 종목 검색 실패 표시 | **v5.233 머지**(2f82c4f, [PR #502](https://github.com/BBplayworld/vaultfolio/pull/502) head 4f51b73) · qa PASS(C1~C198)·UI 승인·CEO 승인 · #501 재현 불가 종결 · 머지 05:41 KST | 운영 스모크 PASS |
| **5.234** [#495](https://github.com/BBplayworld/vaultfolio/issues/495)·[#496](https://github.com/BBplayworld/vaultfolio/issues/496)·[#497](https://github.com/BBplayworld/vaultfolio/issues/497) | A 순자산 증감률 % 규칙 통일(시작값≤0 숨김) · B 동기화 '마지막 동기화' 날짜 · C 대출 기간 달력 계산 | **v5.232 머지**(ecafc7f, [PR #498](https://github.com/BBplayworld/vaultfolio/pull/498) head 6cf70cd) · qa PASS(C1~C197)·UI 승인·CEO 승인 · risk:low · 머지 04:58 KST | 운영 스모크 PASS 5/5 |
| **5.233** [#491](https://github.com/BBplayworld/vaultfolio/issues/491)·[#492](https://github.com/BBplayworld/vaultfolio/issues/492)·[#493](https://github.com/BBplayworld/vaultfolio/issues/493) | A 작년 말 순자산 폼 검증(low) · B 매입·대출일 미래 차단(qa 수치 영향 재현 조건) · C 앱 잠금 PIN 두 번 입력(medium) | **v5.231 머지**(e7d5b12, [PR #494](https://github.com/BBplayworld/vaultfolio/pull/494) head 402b1ec) · 증분 qa PASS(C1~C196)·UI 승인·CEO 승인 · risk:medium · 머지 04:13 KST | 운영 스모크 PASS 6/6 |
| **5.232** [#489](https://github.com/BBplayworld/vaultfolio/issues/489) | 성적표 종목 행 막대 시작점 정렬(stock-label-block.tsx % 열) | qa 재현 3.9px · [PR #490](https://github.com/BBplayworld/vaultfolio/pull/490) head 62084df(% 열 4rem 고정) · **v5.230 머지**(b62a6d0, head 8552e83) · 증분 qa PASS(C1~C196)·UI 승인·CEO 승인 · risk:low p3 · 운영 스모크 PASS(03:06 KST 머지) · 동승 가능 · 머지 ≤12/20 | qa·UI 승인 → CEO |
| **5.231** [#487](https://github.com/BBplayworld/vaultfolio/issues/487) | 상세 화면 작은 버튼 6곳 히트 40px·아이콘 버튼 이름(A) · 공유 창 외톨이 줄바꿈(B) | **v5.229 머지**(219a1c5, [PR #488](https://github.com/BBplayworld/vaultfolio/pull/488) head c67b1ee) · qa PASS(C1~C194, 6곳 40.5 실측)·UI 승인·CEO 승인 · risk:low | 운영 스모크 PASS(5/5) |
| **5.230** [#485](https://github.com/BBplayworld/vaultfolio/issues/485) | 결산·순자산 가이드 문구 현행화(A)·백업 파일명 KST(B)·간편 공유 PIN(C) | **v5.228 머지**(c7329b8, [PR #486](https://github.com/BBplayworld/vaultfolio/pull/486) head 07d3bf7) · qa PASS(C1~C194)·C UI 승인·CEO 승인 · risk:low | 운영 스모크 PASS(①~④, ⑤ 환율 감시 0건) |
| **5.229** [#482](https://github.com/BBplayworld/vaultfolio/issues/482)·[#483](https://github.com/BBplayworld/vaultfolio/issues/483) | 거래내역 삭제 확인창 6개 Dialog 통일 · 엔화 환율 이력 0 검증 | **v5.227 머지**(237a51e, [PR #484](https://github.com/BBplayworld/vaultfolio/pull/484) head 11b84e5) · qa PASS(C1~C194)·UI 승인·CEO 승인 · risk:low · 후속: 서버 JPY 0 보류·감시 | 운영 스모크 PASS(5/5, revert 불필요) |
| **5.228** [#477](https://github.com/BBplayworld/vaultfolio/issues/477) | 차트 렌더 중 일별 기록 삭제 제거·요일 UTC | **v5.226 머지**(af65b23, [PR #481](https://github.com/BBplayworld/vaultfolio/pull/481) head e687aa2) · qa PASS·CEO 승인 · risk:medium | 운영 스모크 PASS(Seoul·NY×375·1280 스냅샷 바이트 동일·손실 0) |
| **5.226** [PR #479](https://github.com/BBplayworld/vaultfolio/pull/479) | #476 환율 응답 가드 | **v5.224 머지**(e00b91d, head 9484aec) · qa PASS·CEO 승인(low, #477 분리) · Vercel success | 운영 스모크 PASS(16:02Z, 홈 환율·pageerror 0) |
| **5.225** [#474](https://github.com/BBplayworld/vaultfolio/issues/474) | 12월 결산 미열림 기기 연 결산 입구(리허설 O1) | **v5.223 머지**(48ab6f6, head e8a910a) · qa PASS·UI 승인·CEO 승인(월 기록 0건 기기 미노출 수용) · risk:low | 운영 스모크 PASS(15:39Z) |
| **5.224** [#472](https://github.com/BBplayworld/vaultfolio/issues/472) | 결산 창 리허설 결함 D1·D2 수정 | **v5.221 머지**(0d1608d, head 9fc0e8b) · qa PASS·UI 승인·CEO 승인 · risk:medium | 운영 스모크 PASS(15:02Z, 체험 1/5 월·연 547,233,133 일치·세금 팁 닫으면 결산 팁 이어짐 4/4) |
| **리허설** | 결산 창 리허설(시계 6 × 형태 6 × 2폭, 72셀) | **완료** — 실보유자 5형태 결함 0, D1(체험·데모 연/월 끝값 불일치)·D2(1월 연도 라벨 잘림) → 5.224 · 관찰 O1(12월 기록 21일 이전 보유자 12월 결산 미열림)·O3(연금 세금 팁 우선)은 CEO 판정 대기 · [qa-rehearsal](issues/_discovery/2026-12-06-run/qa-rehearsal.md) | 5.224 |
| **5.223** [#468](https://github.com/BBplayworld/vaultfolio/issues/468) | 잠금 화면 용어 PIN 통일·40px·Dialog 설명 break-keep 기본값·선택창 1줄 | **v5.222 머지**(aa58118, head 39639d7) · qa FAIL→수정→PASS·UI 수정 3회→승인·CEO 승인 · risk:low | 운영 스모크 PASS(15:11Z, 설치 카드는 헤드리스 미노출로 테스트 갈음) |
| **5.222** [#469](https://github.com/BBplayworld/vaultfolio/issues/469) | 첫 로드에서 종목 마스터 분리(축소)·로고 5xx 깜빡임 | **v5.220 머지 12-05 14:28Z**(4da3009, head f8525ac) · qa PASS(지표② 400KB는 기준 오류로 CEO 충족 판정, 실측 -235KB gz) · CEO 승인 · risk:medium | 운영 스모크 PASS · 판독 경계 2026-12-05 23:29:59 KST |
| **5.220** [#466](https://github.com/BBplayworld/vaultfolio/issues/466) | 저장 보호 묶음(거부 기기 백업 안내·미동기화 가져오기 확인·연결 끊기 확인·PIN 분실·삭제 전 백업·동기화 창 40px) | **v5.219 머지 12-06 01:00**(8e61b34, head 234fbcb) · qa FAIL→수정→PASS·ui 재검수 승인·CEO 보류(C25)→수정→승인 · risk:medium | 운영 스모크 PASS(14:00~14:20Z) |
| **5.221** [#464](https://github.com/BBplayworld/vaultfolio/issues/464) | 항목 1개 상세 정리(UI3)·B3/B4·A7 잔여·다크 삭제 버튼 대비·로고 실패 처리 | **v5.218 머지 12-05 23:05**(970d367, head a40f271) · qa PASS·증분 PASS·UI 승인·CEO 승인 · risk:medium | 운영 스모크 PASS(13:33~13:50Z) |
| **5.219** [#462](https://github.com/BBplayworld/vaultfolio/issues/462) | 동기화 연결 기기에서 백업 가져오기 전 확인창(데이터 손실 완화) | **development** 21:10 · risk:medium(CEO 승인) · [ceo-d-2200b](issues/_discovery/2026-12-05-run/ceo-d-2200b.md) | 개발 완료([PR #463](https://github.com/BBplayworld/vaultfolio/pull/463), b5ed64c) → UI 수정(9750194)·UI 승인 → qa 재판정 PASS → CEO 승인 risk:medium → **v5.216 머지 12-05**(78e0727) | 운영 스모크 PASS |
| **5.218** [#459](https://github.com/BBplayworld/vaultfolio/issues/459)+[#460](https://github.com/BBplayworld/vaultfolio/issues/460) | 1월 결산 화면→연 결산 입구(1/1~1/10만) + 세금 일정 주식 태그 오표기 | **development** 20:20 · risk:low · [ceo-d-2110](issues/_discovery/2026-12-05-run/ceo-d-2110.md) | B 재현 확인 → A 9ada566·B 251e92e 개발 완료([PR #461](https://github.com/BBplayworld/vaultfolio/pull/461)) → qa PASS → UI 승인 → CEO 승인 risk:low → **v5.215 머지 12-05**(25f9e59) | 운영 스모크 PASS |
| **5.217** [#457](https://github.com/BBplayworld/vaultfolio/issues/457) | 날짜·연도 KST 계산 통일(A8 잔여+A7 축소, 출력 diff 0) | **development** 20:40 · risk:low · [ceo-d-2030](issues/_discovery/2026-12-05-run/ceo-d-2030.md) | 개발 완료([PR #458](https://github.com/BBplayworld/vaultfolio/pull/458), 462865e) → qa PASS → CEO 승인 risk:low → **v5.214 머지 12-05**(306571e) | 운영 스모크 PASS |
| UI3 | 항목 1개 상세 탭 비중 바·칩 숨김(현금·대출·부동산·코인) | **12-18 판독 후 착수**(판독 오염 방지) · risk:low | 대기 |
| **5.216** [#455](https://github.com/BBplayworld/vaultfolio/issues/455) | 자산 삭제 확인에 대상 이름 표시(confirm 문구만) | **development** 22:10 · risk:low · [ceo-d-2200](issues/_discovery/2026-12-05-run/ceo-d-2200.md) | 개발 완료([PR #456](https://github.com/BBplayworld/vaultfolio/pull/456), 9cbe258) → qa PASS → CEO 승인 risk:low → **v5.213 머지 12-05**(43c56d9) | 운영 스모크 PASS |
| **5.214** [#451](https://github.com/BBplayworld/vaultfolio/issues/451) | 날짜·금액 표기 정확성 — AI 프롬프트 외화 현금·기간 필터 월말·PNG 파일명 KST | **v5.211 머지 12-05** (CEO 승인 risk:low, [PR #453](https://github.com/BBplayworld/vaultfolio/pull/453), ecfaddb) · qa PASS(로컬 프로덕션 빌드 실측) | 운영 스모크 PASS 18:55 |
| **5.215** [#452](https://github.com/BBplayworld/vaultfolio/issues/452) | 접근성·320 정돈 — 카드 버튼 라벨·히트영역, 통화별 노출 행, 성적표 막대 정렬 | **v5.212 머지 12-05** (CEO 승인 risk:low, [PR #454](https://github.com/BBplayworld/vaultfolio/pull/454), bb58ac8) · A6·UI2만(UI6 qa FAIL로 제외) | 운영 스모크 PASS |
| **5.210 동승** [#450](https://github.com/BBplayworld/vaultfolio/issues/450) | 미래 매입일 보유기간·간편 공유 brand·죽은 코드·KST 일수 | **v5.217 머지(5.210과 함께)** | 운영 스모크 PASS(13:13~13:30Z) |
| **5.213** [#448](https://github.com/BBplayworld/vaultfolio/issues/448) | 새해 세금 화면 연도 전환 — 1~5월 작년 실현손익 카드 유지·가상자산 과세 문구 확인 | **v5.210 머지 12-05** (CEO 승인 risk:low, [PR #449](https://github.com/BBplayworld/vaultfolio/pull/449), a5b6664) · 1월 전 표시 변화 0 · B(가상자산 문구) 유예로 변경 없음 | 운영 스모크 PASS 17:30 |
| **5.212** [#446](https://github.com/BBplayworld/vaultfolio/issues/446) | 연말 절세 시뮬 숫자 표기 마감 — 환율 대체 종목 표기·D1d 추정 표시·기준일 괄호 실측 | **v5.209 머지 12-05** (CEO 승인 risk:low, [PR #447](https://github.com/BBplayworld/vaultfolio/pull/447), 6d0a6e5) · B(추정 표시) qa D-1로 제외, A만 | 운영 스모크 PASS 17:05 |
| **5.211** [#444](https://github.com/BBplayworld/vaultfolio/issues/444) | 연말 절세 진입·환율 기준이 보이게(#436 후속, 대표 지적) — 세금 행 제목=시뮬·임박 일정에도 시뮬 유지·환율 기준 1줄 위로 | **v5.208 머지 12-05 14:23** (CEO 승인 risk:medium, [PR #445](https://github.com/BBplayworld/vaultfolio/pull/445)) · qa·ui-review PASS · 운영 스모크 PASS | 후속 p3: 매입 환율 없는 종목 문구·실데이터 기준일 괄호 320 줄바꿈 |
| **5.209** [#441](https://github.com/BBplayworld/vaultfolio/issues/441) | 기간 손익이 기간 중 사고판 수량 미반영(부분 매도 과소·추가 매수 과대) — qa 확정 결함 · [PR #442](https://github.com/BBplayworld/vaultfolio/pull/442) | **v5.207 머지 12-05 10:30** (CEO 승인 risk:medium) · 운영 스모크 PASS(재판정) | — |
| **5.210** [#440](https://github.com/BBplayworld/vaultfolio/issues/440) · [PR #443](https://github.com/BBplayworld/vaultfolio/pull/443) | FAB 갱신 입구 정리 + #450 동승 | **v5.217 머지 12-05 22:10**(4287b0b, head a6e45c2) · CEO 보류(부동산·실물 '맞추기')→수정→qa 증분 PASS→CEO 승인 · risk:medium | 운영 스모크 PASS(13:13~13:30Z) |
| **5.208** [#438](https://github.com/BBplayworld/vaultfolio/issues/438) | 해외 주식 맞추기 확인 화면 매수 환율 입력 확대·안내 정정(1단계). 2단계(인식 선택 필드) 조건부 보류·12/26 이후, 3단계(첫 등록) 12-18 이후 · [PR #439](https://github.com/BBplayworld/vaultfolio/pull/439) | **v5.205 머지 12-05 09:31** (CEO 승인 risk:medium, 조기 머지) · 운영 스모크 PASS | — |
| **5.207** [#436](https://github.com/BBplayworld/vaultfolio/issues/436) | 절세 시뮬레이션 정확도·진입 · [PR #437](https://github.com/BBplayworld/vaultfolio/pull/437) | **v5.206 머지 12-05 10:09** (대표 지시 즉시 머지, CEO 승인) · 운영 스모크 PASS | — |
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
12/08 v5.251 #550·#551·#552 결산 편집값·용량 소실 차단·시세 알림(CEO) · 12/08 v5.250 #553 복원 시 기록 소실 수정(CEO, 운영 스모크 PASS) · 12/08 v5.249 #547·#548 결산 끝값 기록일·공유 받기 증감 숨김(CEO, 운영 스모크 PASS) · 12/07 v5.248 복원 후속 5건(CEO) · v5.247 #538 복원(대표 승인) · 11/27 v5.162 #328 대조 1줄 축소(CEO·대표 사후 알림) · 11/27 v5.161 #325·#326 웰컴·코인 거래소별·320 배당 표(CEO) · 11/26 v5.160 #323 배당 문구·숫자 마감(CEO) · 11/26 v5.159 #321 맞추기 정확성(CEO) · 11/26 v5.158 #319 증권사별 합계(CEO) · 11/26 v5.157 #317 상세에서 보는 배당(CEO) · 11/26 v5.156 #311 기록 입력 정확도(CEO) · 11/26 v5.155 #313 배당 숫자 신뢰(CEO) · 11/26 v5.154 #310 증권사 이관(대표 일괄 승인·CEO) · 11/26 v5.153 #309 시세 신선도(CEO) · 11/26 v5.152 #306 데이터 안전 테스트(CEO) · 11/26 v5.151 #304 홈 Hero·원인 행(CEO) · 11/26 v5.150 #302 도움말·허브(CEO) · 11/26 v5.149 #300 320 2차(CEO) · 11/26 v5.148 #298 상세 목록 320(CEO) · 11/26 v5.147 #295 '기록만' 정리(CEO) · 11/25 v5.146 #290·#292 강화 1차(CEO) · 11/25 v5.145 #293 미반영 입출금 원인 반영(CEO, 대표 제보) · 11/25 v5.144 #288 R1 상세·성과 정리(CEO) · 11/24 v5.143 투자 탭 폐지(CEO) · v5.142 신규 현금 반복 표시 수정(대표 승인) · 11/23 v5.141 투자 탭 R3-3(CEO) · v5.140 투자 탭 R3-2(CEO) · v5.139 투자 탭 R3-1(CEO) · v5.138 홈 순자산 구성(CEO) · v5.137 홈 내 종목 오늘 외(CEO) · 11/22 v5.136 투자 탭 R2(CEO) · v5.135 투자 탭 고도화 R1(CEO) · v5.134 투자 탭(대표 승인) · 11/21 v5.133 연말 검색 가이드 · 11/20 v5.128 아침 알림 개편 · v5.129 Next.js 보안 패치 · v5.130 내 결정 표시 · v5.131 체험→내 자산 · v5.132 체험 보강 — 모두 운영 스모크 PASS
- 2026-11-28 20:30 **CEO 판정** → #376 [5.183] 배당 추정 결함 A+B(medium, 개발 착수) · #377 [5.184] 배당 용어·UI 통일(low, 5.183 뒤 기획). 5.182(#375)는 qa 진행 중.
- 2026-11-28 20:50 **5.182 qa FAIL**(head 1f946bf): #374 확인창 PASS, #373 PNG D-1 여유 17px로 main 한 줄 문장 61개가 2줄(길어지는 카드 9.7%) · D-2 열림 애니메이션 중 측정으로 결과 비결정. → 여유 0px(qa 측정 0%)·레이아웃 px 비교·ui 지적 2건(1글자 토큰 분할 금지, 확인창 text-balance) 일괄 수정 지시.
- 2026-11-28 21:05 **5.183 구현 완료**(issue-5.183 head 5950447, A 17fe580·B 6d5b595·KB). 데모 예상 5,364·Hero 165,376(목표 ±1 안), 삼성 분기·지난 달 추정 0, vitest 4,853 통과, 저장 변경 0. qa 착수(남은 위험: 불리기 annualAtHeldQty 원본 합산 판정 포함). PR은 5.182 머지 후 생성.
- 2026-11-28 21:15 **5.182 수정 push** head d3756c2(여유 0px·레이아웃 px 비교·1자 어절 분할 금지·확인창 text-balance). 열거 재계산 길어지는 카드 0%. 증분 qa·ui-review 착수, PR 본문 갱신.
- 2026-11-28 21:30 **5.182 ui 재검수 PASS**(d3756c2): 여유 0px 수용·1자 어절 분할 금지·확인창 text-balance 반영, 애플37 새 분할(15:20)이 main보다 나음. 후속 후보: '-고'·'-며' 어미 뒤 분할 우선. qa 재검 대기.
- 2026-11-28 21:50 **5.183 qa FAIL(B 1회째)** head 5950447: A·데모 수치(5,364/165,376)·KST 경계·데이터 안전 PASS, annualAtHeldQty 결함 아님 판정. D-1 작년 중간 상장 종목 빈도 과소(월배당→분기·추정 0) → 직전 12개월 건수 반영 수정 지시. 2회째 FAIL 시 B는 5.184 이관(CEO 철회선).
- 2026-11-28 22:00 **5.183 D-1 수정 push** head ee8aed7(직전 12개월 건수·상장 첫해 평균 간격 보정). qa 재현 5패턴 통과·데모 수치 유지. 반기 테스트 1건 시나리오 교체(지급월 앞당겨진 반기→분기 판정 위험) 포함 증분 재qa 착수.
- 2026-11-28 22:20 **5.183 재qa FAIL(B 2회째, D-2 국내 반기 4·8월 분기 오판)** → CEO 철회선 유지: A만 남기고 B revert, B는 5.184 이관(패턴표 선고정). developer revert 진행 → qa 재검(A만) → CEO 브리프.
- 2026-11-28 22:30 **5.183 B revert 완료** head 0361410(src = A 17fe580과 동일). A만 데모: 지급 160,012·예상 29,414·Hero 189,426(삼성 12월 24,050 기존 결함 잔존), 1~11월 예정 0. qa 재검(A만) 착수. #376 이관 코멘트·STATE 5.184 B 범위 기록.
- 2026-11-28 22:50 **5.182 머지(CEO 승인) → main 6bc2219, 표시 v5.180** 운영 운영 스모크 PASS. 5.183 A만 재qa PASS → main 병합(changelog 충돌 해소) 후 PR·CEO 브리프.
- 2026-11-28 20:30 **v5.180 운영 스모크 PASS**(qa, 번들 "5.180" 관측 20:28:08 KST = C144 판독 경계). 투자 유형 PNG 787ms 저장·빈 줄 0·preview와 바이트 동일, 다른 2종 정상, 현금·대출 확인창 360폭 2줄, 전송은 기존 xray-classify 1건(수량·금액 없음), 차단 0.
- ⚠️ 시각 정정: 이 절의 19:40~22:50 표기는 실제 시각보다 앞서 적힌 추정치. 실제 순서는 같고 모두 20:30 이전.
- 2026-11-28 20:40 **5.183 PR #378 생성**(head 556e23a, main 6bc2219 병합·changelog 충돌 해소, src = A만). 병합 head 증분 qa 진행 → CEO 브리프.
- 2026-11-28 20:35 **5.183 머지(CEO 승인, medium) → main c6fca54, 표시 v5.181** 배당 지난 달 '예정' 제외. 운영 운영 스모크 PASS. 다음: 5.184(#377) 용어·UI + B 빈도 판정(패턴표 선고정, 2027-01 전 반영 권고).
- 2026-11-28 20:37 **v5.181 운영 스모크 PASS**: 1~11월 예정 0·Hero=허브·KIS 정상. 5.184(#377) 착수: planner·ui 용어 표(C166)·대조표(C133), qa B 패턴표 기대값 확정.
- 2026-11-28 20:41 **5.184 spec 완료**(planner): 용어 지급·예상 2개, 열 머리 `최근 1주당 · 지급 · 올해 합계`, `보유 N주`→`지금 N주`, 주당=최근 확정 1회(데모 삼성 566→370), 배지 글자 `N월` 통일+375 배지 범례 1줄(모양 1개면 숨김), InfoHint 구현 일치+해외 1줄, 행 검산 = 주당×지금 수량×점선 배지 수. ui.md 착수, B 패턴표 qa 진행 중.
- 2026-11-28 20:44 **5.184 B 패턴표 확정**(qa): 40행, main 실패 10행(특별배당 3·연1회 이동 4·삼성 2·반기 2·3월 1), 나머지 30행은 악화 감시. 초안 규칙 사본 40/40 통과(span 없음, 월배당 n≥7). CEO 확인: 출발점 '올해 >4건 월배당'→'n≥7' 변경.
- 2026-11-28 20:48 **5.184 방향 확정·개발 착수**(#377 status:development, medium). 브랜치 issue-5.184(main c6fca54). 대표 알림 발송.
- 2026-11-28 21:05 **5.184 구현 완료·PR #379**(head eaca6eb, 테스트 선커밋 775c20c→B 7d9e206→C 935766c→KB). 40/40, 데모 예상 5,364·Hero 165,376, 삼성 분기·최근 1주당 370, 새 소식 20261128-02. qa·ui-review 병렬 착수.
- 2026-11-28 21:13 **5.184 ui-review 조건부**: 라이트 선택 예상 배지 글자 대비 4.19(<4.5) → text-foreground 1건. 나머지 PASS, 차트 막대 빈 캡처는 fullPage 캡처 방식 문제(결함 아님). qa 대기 후 수정 일괄.
- 2026-11-28 21:41 **5.184 qa FAIL**: B D-B1(작년 9~12월 상장 월배당 올해 상반기 반기·분기 오판, main 대비 악화 9행) → CEO 폐기선 해당. C D-C1(선택 예상 배지 대비 4.19)·D-C2(해외 원화 1주당 정수 반올림 검산 3원 차). CEO 2차 판정 중.
- 2026-11-28 21:42 **CEO 2차 판정: 5.184 B 폐기 → C만(risk:low)**. developer B revert·배지 색·새 소식 body·KB 정리 진행. #377 코멘트·라벨 risk:low.
- 2026-11-28 21:47 **5.184 수정 push** head fb31093(B revert·배지 indigo-600·새 소식 body·KB). route·client main diff 0, 데모 v5.181과 동일. PR #379 본문 C만으로 갱신. qa·ui 재검 착수.
- 2026-11-28 21:57 **5.184 머지(CEO 승인, low) → main 0a20329, 표시 v5.182** 배당 용어·UI 통일(B 폐기). 운영 운영 스모크 PASS.
- 2026-11-28 21:59 **v5.182 운영 스모크 PASS** — 대표 배당 탭 지적 대응 완료(v5.181 지난 달 예정 제외 + v5.182 용어·UI). 열린 릴리스 없음. 후속 후보: destructive 대비·공용 dialog 정리, cash/loan 빈 상태 합니다체, 줄바꿈 '-고/-며' 우선, InlineSelector radius, #358(hold).
- 2026-11-28 22:42 **대표 지적(인증카드)**: "인증카드 회색 레이어와 컨텐츠의 완전 블랙의 조화가 일반 페이지 ui와 적합한지 점검. 대비 색상이 너무 눈에 띔" → ui-designer 실측·토큰 대조·개선안 비교 착수(_discovery/2026-11-28-cert-card-layer-contrast). 대표 지적 영역(인증카드 v5.172 후속) — 재시도 여부 CEO 판정 예정.
- 2026-11-28 22:49 **인증카드 점검 결과**: 다크에서 회색 틀(L*15.9) 안 검은 판(L*3.7) 역전, ΔL* 12.2(일반 페이지 6.4의 2배) — 대표 지적 맞음. CEO 안 A 채택 → **5.185 = #380**(low) 개발 착수.
- 2026-12-01 10:42 **5.194 머지(CEO 승인, risk:low) → main 9093bea, 표시 v5.192** 체험 연 탭 넣은 돈 행 접힘 밖(상위 2행)·원인 행 이름 괄호/마지막 어절 줄바꿈·md 이름 열 9rem. [PR #402](https://github.com/BBplayworld/vaultfolio/pull/402) · #401 종결 · C179.
- 2026-12-01 10:52 **v5.192 운영 스모크 PASS**(Vercel success 10:43:23 KST = 판독 경계). 열린 릴리스 없음.
- 2026-12-01 14:05 **정기 실행(13:54)**: 새 신호 0 → D 선정 0건(CEO). 오늘 v5.190~v5.192 3회 연속 머지로 판독 경계 보호. 라이트 따뜻한 색 3종은 대표 호평 직후라 재질의 안 함. D 재개 조건: W48 GA CSV·대표/사용자 지적·운영 이상·12/08 v5.192 1주·12/11 결산 판독.
- 2026-12-01 16:57 **대표 결정 → 5.195 착수**: [#403](https://github.com/BBplayworld/vaultfolio/issues/403) 상세 주식 행 최대 3줄(B안), [#404](https://github.com/BBplayworld/vaultfolio/issues/404) 인증카드 다크 미리보기 안쪽 카드(r2-1, 머지 전 대표 승인).
- 2026-12-01 18:10 **5.195 🟥 대표 승인 요청** [PR #405](https://github.com/BBplayworld/vaultfolio/pull/405) head 016a315: qa FAIL D-1(다크 미리보기 범례 이름 말줄임) 1회 → 처리안 A(모바일 다크 틀 4px+카드 패딩 4px) 후 qa PASS·UI 승인·CEO 권고. 시안 차이: 모바일 다크 간격 13→5px·모서리 8→12px. C180.
- 2026-12-01 22:35 **5.195 머지(대표 승인 "승인") → main 83e200e, 표시 v5.193** 상세 주식 행 최대 3줄·인증카드 다크 미리보기 안쪽 카드. #403·#404 종결.
- 2026-12-01 22:48 **v5.193 운영 스모크 PASS**(Vercel success 22:35:51 KST = 판독 경계). 열린 릴리스 없음.
- 2026-12-02 02:05 **정기 실행(새벽, 알림 없음)**: D 0건(재개 조건 0/5). 운영 v5.193 정상, 열린 릴리스 없음.
- 2026-12-02 08:00 **정기 실행(07:54)**: 보류 알림 0, 새 신호 0 → D 0건(재개 조건 0/5). 열린 릴리스 없음.
- 2026-12-02 14:02 **정기 실행(13:55)**: 새 신호 0 → D 0건. transition-all 잔존 6곳은 동승 큐(STATE). 열린 릴리스 없음.
- 2026-12-02 15:49 **대표 결정 → 5.196 착수**: [#406](https://github.com/BBplayworld/vaultfolio/issues/406) 데스크탑 모든 화면 머리 홈·상세·성과 선택기(P1).
- 2026-12-02 17:21 **5.196 머지(CEO 승인, risk:low) → main d64aca1, 표시 v5.194** 데스크탑 1280+ 하위 화면 머리 홈·상세·성과 선택기, 허브·1단 뒤로 숨김(C124). [PR #407](https://github.com/BBplayworld/vaultfolio/pull/407) · qa FAIL D-1 1회 후 PASS · C181.
- 2026-12-02 17:33 **v5.194 운영 스모크 PASS**(Vercel success 17:21:57 KST = 판독 경계). 열린 릴리스 없음.
- 2026-12-03 02:02 **정기 실행(새벽, 알림 없음)**: D 0건(재개 조건 0/5). InlineSelector 38px·포커스 링 동승 큐. 운영 v5.194 정상.
- 2026-12-03 08:00 **정기 실행(07:54)**: 보류 알림 0, 새 신호 0 → D 0건. 열린 릴리스 없음.
- 2026-12-03 14:00 **정기 실행(13:53)**: 새 신호 0 → D 0건. 열린 릴리스 없음.
- 2026-12-03 16:27 **5.197 머지(대표 지시 '에이전트 기반', CEO 승인 risk:medium) → main 0dad6cc, 표시 v5.195** 신규 유입: 웰컴 신뢰 줄 '동기화해도 관리자는 내용을 못 봐요'·보안 자세히 4줄(SecurityFactList, 스크린샷 AI 전송 사실 포함)·검색 제목/설명·manifest 사실 정정('오프라인' 삭제)·웰컴 예시를 체험 구성과 일치(C27). [PR #409](https://github.com/BBplayworld/vaultfolio/pull/409) · #408 종결 · C182.
- 2026-12-03 16:43 **v5.195 운영 스모크 PASS**(Vercel success 16:28:23 KST = 판독 경계, 웰컴 판독 판정 보류로 닫고 새 4주 시작). 열린 릴리스 없음. 대표 할 일: 서치콘솔·네이버 색인 요청(이번 머지 후 순서).
- 2026-12-03 17:38 **대표 지적 → 5.198 착수** [#410](https://github.com/BBplayworld/vaultfolio/issues/410) 웰컴 재구성(보안 → 홈 미리보기 → 큰 '직접 둘러보기' → 보조 '내 자산 등록')·체험 데모 비중 55/30/15(주식 늘리기). 머지 전 대표 확인.
- 2026-12-03 19:33 **5.198 머지(대표 위임, CEO 승인 risk:medium) → main 668278d, 표시 v5.196** 웰컴 재구성(보안 → 실제 홈 미리보기 → 큰 직접 둘러보기 → 보조 내 자산 등록, 1280 2열)·체험 데모 55/30/15. [PR #411](https://github.com/BBplayworld/vaultfolio/pull/411) · qa FAIL 1회(LCP·팝오버) 후 PASS · C183~C185.
- 2026-12-03 19:48 **v5.196 운영 스모크 PASS**(Vercel success 19:34:35 KST = 판독 경계: 웰컴 4주 판독 재시작·체험 데모 값 변경). 후속 #412(웰컴 그림 불필요 다운로드)·#413(주 탭 1원 차). 열린 릴리스 없음.
- 2026-12-03 19:47 **대표 지시 → 5.199 착수**: #412 웰컴 그림 불필요 다운로드, #413 주 탭 1원 차, #414 앱가이드 '오직'·320 꺾임·320 상세 범례 말줄임.
- 2026-12-03 21:10 **5.199 머지(대표 위임, CEO 승인 risk:low) → main d76de6a, 표시 v5.197** 주·일 탭 원인 합=Hero(#413)·체험 진입 웰컴 그림 요청 0(#412, 보유자 1회 한계)·앱 가이드 제목 '오직' 제거(#414, 범례 2줄은 #343 목표 우선으로 되돌림). [PR #415](https://github.com/BBplayworld/vaultfolio/pull/415) · qa FAIL 1회 후 PASS · C186.
- 2026-12-03 21:23 **v5.197 운영 스모크 PASS**(Vercel success 21:11:35 KST = 판독 경계). 열린 릴리스 없음.
- 2026-12-03 21:37 **대표 지시 → 5.200 착수** [#416](https://github.com/BBplayworld/vaultfolio/issues/416) 가이드 4편 핵심 요약·간소화(처음 보이는 글 54~68% 축소, 원문은 '자세히 보기' 접기로 검색 유지).
- 2026-12-03 22:27 **5.200 머지(대표 위임, CEO 승인 risk:low) → main d6558d9, 표시 v5.198** 가이드 4편 핵심 요약·간소화(처음 보이는 글 54~78% 축소, 원문은 접기로 HTML 유지, 시장 가이드 격자 1줄 공통 개선). [PR #417](https://github.com/BBplayworld/vaultfolio/pull/417) · qa FAIL 1회 후 PASS · C187.
- 2026-12-03 22:43 **v5.198 운영 스모크 PASS**(Vercel success 22:28:17 KST = 판독 경계, #261 판독 전후 구분). 색인은 sitemap 기반 자동 수집(URL별 요청 불요). 열린 릴리스 없음.
- 2026-12-03 23:06 **대표 지시 → PWA 설치 유도 점검 → 5.201 [#418](https://github.com/BBplayworld/vaultfolio/issues/418)**: 재방문 1회 카드·PC 설치 안내 정정·iOS 문구(CEO 축소·risk:low). 경량 ui.md 작성 중.
- 2026-12-03 23:53 **5.201 머지(대표 위임, CEO 승인 risk:low) → main 0cac774, 표시 v5.199** PWA 설치 유도: 재방문 1회 설치 카드·첫 저장 카드 Hero 아래·iOS 첫 문장 설명형·PC 설치 방법 2줄 먼저·자동 복사 제거·미사용 배너 삭제. [PR #419](https://github.com/BBplayworld/vaultfolio/pull/419) · qa 1회 PASS.
- 2026-12-04 00:08 **v5.199 운영 스모크 PASS**(Vercel success 23:54:09 KST = 판독 경계). 열린 릴리스 없음.
- 2026-12-04 02:00 **정기 실행(새벽, 알림 없음)**: D 0건(재개 조건 0/5, 12-03 릴리스 5건으로 판독 표본 확보 우선). 운영 v5.199 정상.
- 2026-12-04 08:00 **정기 실행(07:54)**: 보류 알림 0, 새 신호 0 → D 0건. 열린 릴리스 없음.
- 2026-12-04 11:21 **5.202 머지(대표 지시·위임, CEO 승인 risk:medium) → main bd20eac, 표시 v5.200** 신규 사용자 첫날 안내: 첫 저장 직후 코치마크 제거·첫날 홈 팁 숨김·마법사 n/4·저장 확인 줄·완료 후 맨 위 + #421 7일 막대 오늘 칸=Hero + #422 현금만 성적표 감점. [PR #423](https://github.com/BBplayworld/vaultfolio/pull/423).
- 2026-12-04 11:43 **v5.200 운영 스모크 PASS**(Vercel success 11:21:09 KST = 판독 경계, 스모크 11:3x 제외 C141). 다음 1순위: 현금만 성적표 '이자' 문구(E1), 마법사 직접 입력 진입 버튼 부재 확인. 열린 릴리스 없음.
- 2026-12-04 14:03 **정기 실행(13:55) D 선정 → 5.203 [#424](https://github.com/BBplayworld/vaultfolio/issues/424)** 성적표 결론 이자 문구 결함. 마법사 직접 입력 일반화는 12-18 이후 재판단.
- 2026-12-04 14:38 **5.203 머지(위임, CEO 승인 risk:low) → main 567f6df, 표시 v5.201** 성적표 결론: 이자 없는 사용자에게 이자 문장 미표시. [PR #425](https://github.com/BBplayworld/vaultfolio/pull/425) · qa PASS.
- 2026-12-04 14:48 **v5.201 운영 스모크 PASS**(Vercel success 14:39:02 KST = 판독 경계, 스모크 14:4x 제외 C141). 현금만 '아직 늘거나 줄어든 돈이 없어요.'·실버 2.5 유지, 체험 이자 문장 유지. 열린 릴리스 없음.
- 2026-12-04 15:20 **GA W49 CSV(11-27~12-03) 판독 → D 0건(CEO)**: 병목=웰컴 무반응(17기기 중 누름 0·첫 저장 0), 이미 대응한 v5.196·v5.200 판독 전이라 보류. 데스크탑 23은 대부분 신규라 P2~P4 조건 미충족. 판독 일정 12-17·12-18·12-31. 열린 릴리스 없음.
- 2026-12-04 15:45 **GA 4주 기기별 CSV 추가 판독 → D 0건 유지(CEO)**: 데스크탑 보유자 3~5기기(경계·대표 기기 혼입 가능), 깊이는 모바일. P2 12-18 재판정 1순위, P3·P4 보류. 데스크탑 신규 전환(웰컴 24→첫 저장 1) 약함 → 웰컴 판독 기기별 분리. 열린 릴리스 없음.
- 2026-12-04 16:00 **대표 지시 → 5.204 [#426](https://github.com/BBplayworld/vaultfolio/issues/426)** PC(1024+) 상세·주식 비중 범례 상위 7종목+그 외, 2% 미만은 그 외 합산. 모바일 현행 유지. risk:low, developer 착수.
- 2026-12-04 18:01 **5.204 머지(위임, CEO 승인 risk:low) → main 63e9b31, 표시 v5.202** #426 PC 주식 범례 7종목+그 외(2% 미만 합산) · #427 레이어 안 조작 면 다크 대비 1.03~1.12→1.34·hover 보조 글자 8.5. [PR #428](https://github.com/BBplayworld/vaultfolio/pull/428) · qa 조건부 PASS→증분 PASS, ui-review PASS.
- 2026-12-04 18:40 **v5.202 운영 스모크 PASS**(Vercel success 18:02:49 KST = 판독 경계, 스모크 구간 C141 제외). 범례 1024/1023 분기 확인, 다크 조작 면 1.339, 기기 동기화 링크·QR 1.353(계산색 대체). 열린 릴리스 없음.
- 2026-12-04 19:30 **대표 지시 전체 기능 탐색 → CEO 선정 5.205**: [#429](https://github.com/BBplayworld/vaultfolio/issues/429) 동기화 일별 스냅샷 병합(medium) · [#430](https://github.com/BBplayworld/vaultfolio/issues/430) 결산 소액 합산(low) · [#431](https://github.com/BBplayworld/vaultfolio/issues/431) 연말 대주주 기준일 팁(low, 12-24 전 반영). UI 정리 묶음은 5.206(12-18 이후 머지). developer 착수.
- 2026-12-04 21:10 **5.205 [PR #432](https://github.com/BBplayworld/vaultfolio/pull/432) 대표 승인 요청** qa 1차 FAIL(D-1 grade 보존·D-2 연 결산 합) → 증분 PASS @c80d9b5. CEO: #429 동기화 병합 규칙 변경으로 risk:high 정정, 반영 권고. 12-20까지 미승인 시 #429 분리, #430·#431만 CEO 승인 머지.
- 2026-12-04 21:54 **5.205 머지(대표 승인, risk:high) → main 1e92a73, 표시 v5.203** #429 동기화 일별 병합·#430 결산 합계·#431 연말 대주주 팁.
- 2026-12-04 22:30 **v5.203 운영 스모크 PASS**(Vercel success 21:54:49 KST = 판독 경계, #431 홈 팁·새 소식 20261204-02 기준점). 월·연 결산 합=Δ, 대주주 기준일 노출, 동기화는 로컬 prod+모의 중계 왕복 PASS(29건 유지·grade 보존·삭제 부활 0·수렴). 열린 릴리스 없음. 다음 5.206 UI 정리 묶음(12-18 이후 머지).
- 2026-12-04 22:50 **CEO 판단(대표 지시: CEO 통해 진행) → 5.206 [#433](https://github.com/BBplayworld/vaultfolio/issues/433)** UI 정리 중 판독 무관 화면만 + 보유일수·체결일 가드(risk:low, qa PASS 즉시 머지 목표 12-05~07). 보호 화면분은 5.207 [#434](https://github.com/BBplayworld/vaultfolio/issues/434) on-hold(12-18 이후). ui-designer 사양 작성 중.
- 2026-12-04 23:21 **5.206 머지(위임, CEO 승인 risk:low) → main 31a3f27, 표시 v5.204** UI 정리(히트영역 40·tabular-nums·라이트 대비·성적표 탭·transition-all·X-Ray 축 줄 아이콘)·보유일수·체결일 가드. [PR #435](https://github.com/BBplayworld/vaultfolio/pull/435) · qa 1차 FAIL(D-1 #343 충돌 범례 1열→되돌림, D-2·D-3) → 증분 PASS, ui-review PASS.
- 2026-12-04 23:50 **v5.204 운영 스모크 PASS**(Vercel success 23:22:11 KST = 성적표·X-Ray·세금 판독 경계). 범례 48px·X-Ray 축 4칸·세금 현재월 7.21·웰컴/홈 변경 0. 열린 릴리스 없음. 다음: 12-05 qa 팀 테스트 금고 절차 정리, 5.207 #434 12-18 이후.
- 2026-12-05 00:20 **대표 지시 → 5.207 [#436](https://github.com/BBplayworld/vaultfolio/issues/436) 절세 시뮬레이션(CEO 판정 risk:medium)**: 원화 환산 구조는 정확, 결함 D1 기록 이전 보유분 누락·D2 환율 희석·D3 원가 0 수정, D6 연금·ISA 제외, 계산 기준 문구·칩 '추정' 완화, 진입 A(허브 세금 행 11~12월 해외 보유 시 시뮬레이션 직행). 개발 12/5~8, 머지 12/11(#290 D′ 판독 종료 후). #434는 5.208로 이동.
- 2026-11-28 23:07 **5.185 구현·PR #381**(head 58be29b, share-menu 1줄). dev 실측: 다크 ΔL* 0(main 12.2), 라이트 픽셀 동일, 저장 PNG 12장 sha256 동일. ui-review·qa 병렬 착수.
- 2026-11-28 23:22 **5.185 머지(CEO 승인, low) → main 8408802, 표시 v5.183** 인증카드 다크 면 색. 운영 운영 스모크 PASS.
- 2026-11-28 23:25 **v5.183 운영 스모크 PASS** — 인증카드 다크 면 대표 지적 대응 완료. 열린 릴리스 없음.
- 2026-11-29 01:56 **정기 실행(새벽, 알림 보류)**: 0단계 대표 코멘트·열린 PR 0, 직전 머지 4건 운영 스모크 이미 PASS(C 생략). 큐 0(#288 2단계 v5.169 반영 완료·나머지 보류) → D 자율 발굴 착수(business·planner·developer·ui 병렬, _discovery/2026-11-29-d-run).
- 2026-11-29 02:11 **D 선정**: 5.186 = #382 국내 배당 연도 경계(medium, qa 재현 진행 중) + #383 다크 팝업 안쪽 면 정돈(low). 새벽이라 대표 알림은 STATE 보류 알림에 적재.
- 2026-11-29 02:16 **#382 결함 확정**(005930 4월 결산배당 누락) → 5.186 개발 착수(issue-5.186: #383 다크 면 → 빈도 중복 정리 → #382 연도 경계 → F2 도움말 → KB). 해외 연속 조회 0건 종결.
- 2026-11-29 02:32 **5.186 구현·PR #384**(head bacbd2f, risk:medium): #383 다크 면 → 빈도 중복 정리 → #382 연도 경계(005930 확정 4건 목 통과, KIS 호출 불변, 캐시 v14) → F2 도움말 → KB. ui-review·qa 병렬 착수.
- 2026-11-29 02:51 **5.186 qa FAIL(D-1 실데이터 효과 0)** → CEO: #382 revert·on-hold(KIS raw 대기), 5.186 = #383+F2+빈도 정리 low로 재구성. developer revert·KB 정정 중. C172 추가.
- 2026-11-29 02:55 **5.186 재구성 push** head 064bc90(#382 revert·KB 정정, 캐시 v13, 빈도 정리 20 픽스처 main 바이트 동일). PR #384 제목·본문·risk:low 갱신, #382 on-hold 코멘트. qa 재점검 착수.
- 2026-11-29 02:59 **5.186 머지(CEO 승인, low) → main f07081a, 표시 v5.184** 다크 팝업 안쪽 면·판 종목 도움말·빈도 정리. 운영 운영 스모크 PASS. #382 on-hold.
- 2026-11-29 03:02 **v5.184 운영 스모크 PASS**. 정기 실행 마감 — 열린 릴리스 없음, #382 on-hold(KIS raw), 보류 알림 2건(STATE)은 다음 비새벽 실행에서 발송.
- 2026-11-29 07:57 **정기 실행(07:54)**: 대표 코멘트·열린 PR 0, 직전 머지 v5.184 스모크 PASS 완료(C 생략). 새벽 보류 알림 2건 Push 발송. 큐 0 → D 재선정(CEO, 새벽 수집 근거 재사용).
- 2026-11-29 07:59 **D 선정 → #385 [5.187] 스크린샷 인식 실패 원인(현금·대출)** bug p1 medium. qa 합성 캡처 5장 재현 착수(가짜 금액만, preview 호출 5회 이내).
- 2026-11-29 08:06 **#385 종결(재현 안 됨)** 합성 캡처 5/5 인식 성공. 정기 실행 마감 — 열린 릴리스 없음, 다음 D는 W48 GA CSV 수령 후.
- 2026-11-29 13:55 **정기 실행(13:55)**: 새 신호 0 → D 선정 0건(07:54 재선정 이후 근거 변화 없음). 열린 릴리스 없음, 운영 v5.184 정상. 다음 D = 12/1 W48 GA CSV 후.
- 2026-11-29 20:47 **대표 제보(배당)**: "올해 합계 맞지 않음 — 주당 375원 2주인데 41,500원?" (SK하이닉스, 12월 예상 점선). 가설: KIS 확정 미래 회차 12-29 20,000원(11-28 qa 결함 의심 보류분)이 예상에 합산 = 1,500 + 20,000×2. 빠른 경로: qa 진단(필드 매핑·이상값) 착수. 대표 지적 배당 영역 재지적 → 수정은 CEO 판정 후 대표 승인 대상 여부 확인.
- 2026-11-29 20:57 **qa 진단 확정**: 운영 000660 12-29 20,000·005930 11-27 4,601 이상 회차가 합계에 그대로. CEO B 가드 채택 → #386 [5.187] 개발 착수(병행), **머지는 대표 승인 후**. 대표에게 방향 질문.
- 2026-11-29 21:00 **대표 결정 #386**: 20,000원은 실제 특별배당 → 합계 포함 + '특별배당' 표시, 최근 1주당은 정기 375 유지. 제외안 기각(LEARNINGS). developer 범위 전환.
- 2026-11-29 21:10 **5.187 구현·PR #387**(head 2eb3bf5): 국내 8배 초과 회차 special 표시·합계 그대로, 종목 줄 'M월 특별배당 1주당 N원 포함', 최근 1주당 정기(SK 375). preview 실호출 000660·005930 special 확인(C172). ui-review·qa 병렬 착수.
- 2026-11-29 21:26 **5.187 머지(대표 결정 방향·CEO 승인, medium) → main f1c4809, 표시 v5.185** 국내 특별배당 표시. C173·C174 추가. 운영 운영 스모크 PASS.
- 2026-11-29 21:28 **v5.185 운영 스모크 PASS** — 대표 배당 제보 대응 완료. 열린 릴리스 없음.
- 2026-11-29 22:56 대표 질문(지급 용어 직관도) → planner 현행 유지 권고, 예비안 열 머리 1곳 '지급 완료'. 대표 선택 대기.
- 2026-11-30 01:55 **정기 실행(새벽)**: 새 신호 0, D 선정 0건. 운영 v5.185 정상, 열린 릴리스 없음. 대표 선택 대기 1건(배당 열 머리 '지급 완료').
- 2026-11-30 07:54 **정기 실행(07:54)**: 새 신호 0, D 선정 0건. 운영 v5.185 정상.
- 2026-11-30 13:55 **정기 실행(13:55)**: 새 신호 0, D 선정 0건. 운영 v5.185 정상.
- 2026-11-30 14:21 **대표 지시**: "성과 탭 변화 메뉴와 자산불리기 — 상세·배당 개선과 같은 관점, 원점에서 핵심 기본·반드시 필요한 유의미한 기능 여부 점검" → qa 사실 점검(숫자 정의·정확성·용어·사용 근거) + planner 원점 점검(필수/보조/중복/제거) 병렬 → CEO 판정.
- 2026-11-30 14:42 **성과 점검 qa 사실 확인**: 전체·월 변화 숫자는 원 단위 정확. 결함 D1 구성 변화 반올림 %p 차(+0.05→+1%p) · D2 'N 주식 수익' 지금 수량×기간 시세로 보유 전 구간 포함(1년 +436만 > 산 뒤 손익 +242만, 성적표 입력 공유) · D3 불리기 배당 줄 1년 약 X ≠ 허브(특별배당 연환산·'예정' 잔존). 의심 S1 배당 입금=순유입, S2 환율 기준 혼재. CEO 판정 진행.
- 2026-11-30 14:43 **CEO 판정 → #388 [5.188] 개발 착수**(D2 기간 주식 수익·D1 구성 %p·P1 불리기 배당 줄). 5.189 예약(P2·D5·D4). 대표 질문 1건(S1 배당 입금 분류).
- 2026-11-30 14:44 **대표 결정 S1**: 배당 입금 → 결산 원인 '배당' 분리. 5.189에 P2와 함께 예약.
- 2026-11-30 15:09 **5.188 구현·PR #389**(head bef244e): D2 기간 주식 수익 산 값부터(공용 함수, 시장 비교 무변경), D1 구성 %p 원값 차, P1 불리기 배당 줄 제거, 새 소식 20261130-01. preview 실호출 Hero = 기간 전 보유 + 매수분 평단 대비 일치. 주의: 체험 데모 1년 수익 역전(데모 고정 평단 vs KIS 실종가, 5.189 D5), 성적표 레버리지 최대 −1.5 가능. ui·qa 병렬.
- 2026-11-30 15:30 **5.188 qa FAIL**: D-1 매수일 기본값(01-01)을 기간 중 매수로 판정 → 기본값 등록 장기 보유 종목의 1년 수익이 평단 대비로 바뀜(성적표 오히려 상승 가능). 수정: 01-01은 판정 제외. + UI U1(로딩 후 기준 줄 등장 22px 밀림)·R-1(행 시작 값 '산 값' 꼬리표) 일괄 수정 지시. 체험 데모 역전은 5.189 D5(qa 판정: 5.188 결함 아님).
- 2026-11-30 15:46 **5.188 수정 push** head 360cb21(D-1 01-01 제외·U1·R-1 '산 값' 꼬리표). 실제 쓰기 경로 테스트로 기본 매수일 종목 main 동일. 재qa·재검수 착수.
- 2026-11-30 16:08 **5.188 머지(대표 P1 승인·CEO 승인) → main b51f9e6, 표시 v5.186**. 운영 스모크 진행, 5.189 개발 착수(D5 데모 정합 우선, 48시간 내).
- 2026-11-30 16:11 **v5.186 운영 스모크 PASS**. 5.189 개발 중(D5 데모 정합 우선).
- 2026-11-30 16:40 **5.189 구현·PR #391**(#390, head b6a96d1): 체험 SK 산 값 → +26.67% = 불리기 +26.7%(역전 해소), 체험 연 Hero 표시, '예측'→'추정', sr 공백. S1 tech-review: cash_tx_tags 기존 키로 스키마 변경 0·medium → 다음 릴리스 구현. ui·qa 병렬.
- 2026-11-30 16:50 **5.189 qa FAIL 1건**: F-1 체험 주식·연 Hero와 묶음 합 1원 차(앵커 소수 배율) → scale() 원 단위 반올림 수정 지시. 나머지 D5·D4·P2·sr·데이터 안전 PASS, UI 승인.
- 2026-11-30 16:56 **5.189 F-1 수정** head eb2c526: 4기간 Hero = 행 합(preview 실측). 재qa 진행. GitHub 조작 gh api로 전환.
- 2026-11-30 17:02 **5.189 머지(CEO 승인, low) → main 7007467, 표시 v5.187**. 운영 스모크 진행. 다음 5.190 S1 배당 입금 분리.
- 2026-11-30 17:06 **5.190 = #392 착수**: spec(이름 '배당 입금', 검산 새 순유입+배당 입금=옛 순유입) + qa 재현 확정(실측, 태그 미사용·5.166 T9 고정) → 개발 착수.
- 2026-11-30 17:07 **v5.187 운영 스모크 PASS**. 5.190 개발 중.
- 2026-11-30 17:33 **5.190 구현·PR #393**(head aba23ec): 엔진 무변경·화면 5곳 '배당 입금' 분리, 검산 원 단위, 외화·환율 변동 테스트, 5166 T9 의도 변경. ui 판단 2건(주 순유입 도움말·연 꺼낸 돈 도움말). ui·qa 병렬.
- 2026-11-30 17:55 **5.190 qa FAIL 1건**(D-1 주 탭 순유입 도움말에서 '사고판 금액' 설명 누락 = ui R-1과 같은 건). 계산·데이터 안전·11패턴·깜빡임 0 PASS. R-1·R-2·새 소식 제목(월·연 모두 맞게) 일괄 수정 지시.
- 2026-11-30 18:03 **5.190 수정 push** head 108f6a6(주·일 순유입 도움말·연 꺼낸 돈 문구·새 소식 제목). 재qa 착수(문자열 대조로 ui 승인 대체).
- 2026-11-30 18:13 **5.190 머지(대표 결정 S1·CEO 승인) → main caa0341, 표시 v5.188** 배당 입금 결산 원인 분리. 운영 스모크 진행.
- 2026-11-30 18:16 **v5.188 운영 스모크 기능 PASS**, 버전·새 소식 시트는 Vercel 403 체크포인트로 중단(다음 실행 재확인). 열린 릴리스 없음.
- 2026-11-30 20:26 **대표 지적(성과 UI)**: ① 주식 리스트 들여쓰기 어색 ② 불리기 요약·내 종목 텍스트 많음 간소화 ③ 자산 변화 기간 탭 통일성·월 화면 인지 어려움·일주월연 같은 UI? → ui-designer 실측·시안 + planner 정보 구조 점검 병렬 → CEO.
- 2026-11-30 20:41 **대표 결정**: 기간 탭 B안 + 달력·월별 기록·차트 UI 개선, 정한 날 대비 펼침 이동, 들여쓰기·불리기 간소화 → 5.191 ui.md(목업) 착수.
- 2026-11-30 21:41 **5.191 = #394 개발 착수**(대표 확정 시안 r3: 기간 탭 공통 골격·막대 통일(일 포함)·월 통합 카드·불리기 2차·주식 정렬, 커밋 7분리).
- 2026-11-30 22:04 **대표 지시 → #395 [5.192] 전체 색상 점검** 등록, ui 감사 착수(5.191 개발과 병행).
- 2026-11-30 22:35 **5.191 구현·PR #396**(head d61d146, 커밋 8): 막대 통일·월 통합 카드·불리기 2차·주식 정렬·순자산 주황. ui·qa 병렬. 5.192 R2(입출금 색) 대표 선택 대기.
- 2026-11-30 22:52 **대표 결정 R2 = A안**(입출금·대출 빨강·파랑 유지). 5.192 범위 확정 — 5.191 머지 후 개발.
- 2026-11-30 22:59 **5.191 qa FAIL 1건**(D-1 1월 1~10일 올해 막대 진행 중 표시 누락) + ui R1(라벨-선택 링 붙음)·R2(일·주 첫 칸 '첫 기록' 오표기) 일괄 수정 지시. 숫자 무변경·데이터 안전·불리기·통합 카드 PASS. 새 소식 id 20261201-01로 변경.
- 2026-12-01 00:03 **5.191 재qa PASS(41e72a2)**·UI 승인. CI check는 12/1부터 main 기존 테스트 linked-krw-conv 4건 실패(시각 미고정, 5.156~) → 5.191에 시각 고정 커밋 추가 지시(증분 qa).
- 2026-12-01 00:12 **5.191 머지(CEO 승인) → main f70fad8, 표시 v5.189** 성과 UI 통일. 운영 스모크 진행. 다음 5.192 색상 정리 + 날짜 의존 테스트.
- 2026-12-01 00:14 **v5.189 운영 스모크 PASS**(v5.188 잔여 확인 포함). 5.192 개발 중.
- 2026-12-01 01:23 **5.192 머지(CEO 승인, risk:low) → main 06dba6b, 표시 v5.190** 전체 색상 정리(순자산 주황·라이트 손익 700·brand·날짜 테스트 8종 시각 고정). [PR #397](https://github.com/BBplayworld/vaultfolio/pull/397) · #395 종결.
- 2026-12-01 01:35 **v5.190 운영 스모크 PASS**(Vercel success 01:24:38 KST = 판독 경계). 버전·Hero 주황·성적표 링크·새 소식 20261201-02 확인. 열린 릴리스 없음. qa C149 위반 1건(패턴 pkill) → C177.
- 2026-12-01 01:58 **정기 실행(새벽, 알림 없음)**: D 선정 1묶음 → [#398](https://github.com/BBplayworld/vaultfolio/issues/398) 체험 데모 첫인상 정비(넣은 돈 1%→20~40%·9월 잔차·2027-03 노화, risk:low) planning 착수. qa 결함 확정 → [#399](https://github.com/BBplayworld/vaultfolio/issues/399) 1만원 미만 배당 주·일 오표기(같은 릴리스 동승). 보류: 라이트 따뜻한 색 3종·P3 색(대표 확인 필요).
- 2026-12-01 00:57 **5.192 구현**(head c43c0ac, 커밋 9): 순자산 주황(홈 Hero·도넛·7일 막대·가계 내 구간), 라이트 손익 rose/blue-700, brand 준수, 대비 수정 다수(Hero 2.83→4.12 등), 다크 고도, 날짜 의존 테스트 7종(2027-01·03 시뮬 통과). trial-boot 연초 9시간 실패 테스트 추가 지시 중.
- 2026-12-01 01:01 **5.192 PR #397**(head 59d7236, trial-boot 포함 날짜 테스트 8종). ui·qa 병렬.
| 팔레트 테마 유려화(대표 지시, 다크 기준) | 5.238 #512 qa PASS·UI 승인, #513 다크 고급화 qa 그 외 PASS @b56cf87 → 5.238과 함께 대표 승인 요청 중 | CEO 검토→대표 방향 보고 · 반영 대표 승인 |
