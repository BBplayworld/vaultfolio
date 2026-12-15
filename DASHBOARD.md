# 📋 시크릿에셋 대시보드

> **마지막 갱신: 2026-12-15 17:55 KST (#582 D-1 해소, 목업 대표 확인 대기)**
> 지난 기록: [archive/DASHBOARD-2026-12-08.md](archive/DASHBOARD-2026-12-08.md) · [archive/DASHBOARD-2026-11-20.md](archive/DASHBOARD-2026-11-20.md)

## 🟢 운영
- **v5.258** (main ab6654b) — #580 신규 첫 주 결산 안내를 실제 열리는 날로·월 탭·주식 월 탭 기본 달 허브와 맞춤(+#576 부분 0주 수정·상단 탭 40px), CEO 승인 risk:medium, 운영 스모크 PASS
- 반영 승인: CEO(risk:low·medium). 대표 승인: risk:high·반려 영역 재시도·원칙 변경·결제·외부 게시

## 🟥 대표님 할 일
- **#582 1차 목업 2장 확인(≤12/23)** — `.memory/issues/5.261-582-pwa-push-upgrade/screenshots/582-mock-1-home-highlight.png`·`582-mock-2-s1-line.png`. 결정: ① 홈 강조 세기(인디고 배경+얇은 링)·1.2초 ② 한 줄 문구·위치 ③ 1개 미리 선택 후 '알림 켜기' 한 번 더 누르는 흐름. 데모(GA 제외): https://www.secretasset.xyz/?ga-optout=1&demo=1 · preview(첫 push 후) https://secretasset-git-issue-5261-bbplayworlds-projects.vercel.app/?ga-optout=1&demo=1
1. **[12/12] GA CSV** — 12/5~12/11 '페이지 제목 및 화면 클래스' × 기기 + 채널 그룹·세션 소스
2. **[12/26 전] W52 결산 시즌 게시 판단** — 초안 qa PASS, 12/30 Threads를 v5.257 기능 소개(T2')로 교체·qa 사실 대조 반영(12/15): [marketing-w52-draft.md](issues/_discovery/2026-12-06-run/marketing-w52-draft.md)
3. **#556·#557·#562 재개 여부** — 대표 지시(12/08)로 보류 중 (#562 기한 12/20, #567 p1·high, #568~#573 p2·p3)

## 🔄 진행 중
- **[#582](https://github.com/BBplayworld/vaultfolio/issues/582) PWA 알림 고도화**(대표 지시 12/15, p1) — planning ③ CEO 축소 진행(조건 11, 1차 risk:medium·M5 risk:high) → development(v5.261, [초안 PR #583](https://github.com/BBplayworld/vaultfolio/pull/583) @45aed12): M2·S2·S1 대화 분리·GA 완료, qa 중간 점검 D-1(해 넘김 마감일) 45aed12로 해소·재검증 PASS, M1·S1 화면은 목업 대표 확인 후. 1차 목업 2장 작성 중. 릴리스 2분할: 1차 M1·M2·S1·S2(risk low~medium, ≤12/26 운영) / M5 큰 움직임 기준 ±1·2·3%(risk:high, pm2+선택 필드 big, 대표 승인 별도). 개발 전 목업 4종 대표 확인(C135)
- 열린 릴리스 없음 · 병행(코드 0): 1280 데스크탑 웰컴 걸어 보기(CSV 없으면 12/17)
- 후속 후보: #577 후속(잔액과 같은 금액 사용 시 1원 하한으로 반영 비활성·320 Select·계좌명 말줄임) · 서버 시세 캐시 TTL 축소(low, 12/31 전) · #574 후속(평단 유지 사유 문구·타 증권사 판독 이미지 세트·평단 표시 자릿수 통일·평가금액 천 단위 구분)

## ⏸ 보류
| 이슈 | 내용 | 메모 |
|---|---|---|
| [#567](https://github.com/BBplayworld/vaultfolio/issues/567) | 접속 시각에 따라 기록 종가일 하루 이름(p1, 스키마·high) | 대표 승인 대상 |
| [#562](https://github.com/BBplayworld/vaultfolio/issues/562) | 주식 월 탭 시장과 비교 이번 달 기준(p1) | CEO 기한 12/20 전, 대표 재개 지시 대기 |
| [#557](https://github.com/BBplayworld/vaultfolio/issues/557) | 말일이 일요일인 달 결산 끝값 반영(p1) | 첫 해당일 2027-01-31 → ≤01-29 머지 필요 |
| [#556](https://github.com/BBplayworld/vaultfolio/issues/556) | 보관본 복원 교환 2단계(p2) | 기존 틈, 악화 없음 |

## 📅 다가오는 확인
- 12/12: GA CSV 수령 → 판독
- 2027-01 첫 주: 시장 역사 연간 갱신
- 1/1~1/10: 지난해 결산 끝값 기록일 캡션(#547)·말일 편집 반영(#550) 실사용 확인

## ✅ 최근 머지 (CEO 승인, 모두 운영 스모크 PASS)
| 날짜 | 버전 | 내용 |
|---|---|---|
| 12/14 | v5.258 | #580 신규 첫 주 결산 안내 = 실제 열리는 날·월 탭 기본 달 맞춤(+#576 부분 0주 수정·상단 탭 40px) |
| 12/14 | v5.257 | #577 매수·매도 ↔ 현금·대출 함께 기록(**대표 승인**, risk:high) |
| 12/13 | v5.256 | #576 다 판 종목 목록 분리·접힘 줄, 맞추기 0주 기본 해제 |
| 12/13 | v5.255 | #574 분할 스크린샷 인식 항목만 갱신(수량·평단 4자리·매입환율)·총액 오독 차단 |
| 12/08 | v5.254 | #565 주식 탭 기간 기준 = 전체 자산 탭(국내·해외 기준일·표기 일치) |
| 12/08 | v5.253 | #560 주식 탭 기간 표기·실제 기간 전체 탭과 통일(월 = 이번 달) |
| 12/08 | v5.252 | #558 주식 연 탭 올해 기준(25.11.14 → 25.12.30)·기간 기준일 캐시 고착 수정 |
