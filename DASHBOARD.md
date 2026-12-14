# 📋 시크릿에셋 대시보드

> **마지막 갱신: 2026-12-14 09:05 KST (#577 대표 승인 대기 · 데모 URL 추가)**
> 지난 기록: [archive/DASHBOARD-2026-12-08.md](archive/DASHBOARD-2026-12-08.md) · [archive/DASHBOARD-2026-11-20.md](archive/DASHBOARD-2026-11-20.md)

## 🟢 운영
- **v5.256** (main b08cd60) — #576 다 판 종목 목록 분리·접힘 줄·맞추기 0주 기본 해제(CEO 승인), 운영 스모크 PASS
- 반영 승인: CEO(risk:low·medium). 대표 승인: risk:high·반려 영역 재시도·원칙 변경·결제·외부 게시

## 🟥 대표님 할 일
0. **[지금] #577 머지 승인(risk:high)** — 데모: https://secretasset-git-issue-5259-bbplayworlds-projects.vercel.app/?ga-optout=1&demo=1 · PR #579 @37d1789, qa 5차 PASS·CEO 머지 권고: [decision-brief](issues/5.259-577-linked-cash-loan-update/5.259-decision-brief.md)
1. **[12/12] GA CSV** — 12/5~12/11 '페이지 제목 및 화면 클래스' × 기기 + 채널 그룹·세션 소스
2. **[12/26 전] W52 결산 시즌 게시 판단** — 초안 qa PASS: [marketing-w52-draft.md](issues/_discovery/2026-12-06-run/marketing-w52-draft.md)
3. **#556·#557·#562 재개 여부** — 대표 지시(12/08)로 보류 중 (#562 기한 12/20, #567 p1·high, #568~#573 p2·p3)

## 🔄 진행 중
- 열린 릴리스: issue-5.259(PR #579) = #577
- **다음 예약(대표 지시 12/13)**: [#577](https://github.com/BBplayworld/vaultfolio/issues/577) 주식 매수·매도 ↔ 현금 입출금·대출 추가·상환 연계 자산 업데이트 — 대표 결정(확인 1회 반영·한 번에 출시, risk:high 대표 승인) → PR #579(issue-5.259) D1·D2·C8·U3 수정 → qa 5차 PASS(37d1789)·UI 승인·CEO 머지 권고 → **대표 승인 대기**(status:owner-review)
- 후속 후보: 서버 시세 캐시 TTL 축소(low, 12/31 전) · #574 후속(평단 유지 사유 문구·타 증권사 판독 이미지 세트·평단 표시 자릿수 통일·평가금액 천 단위 구분)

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
| 12/13 | v5.256 | #576 다 판 종목 목록 분리·접힘 줄, 맞추기 0주 기본 해제 |
| 12/13 | v5.255 | #574 분할 스크린샷 인식 항목만 갱신(수량·평단 4자리·매입환율)·총액 오독 차단 |
| 12/08 | v5.254 | #565 주식 탭 기간 기준 = 전체 자산 탭(국내·해외 기준일·표기 일치) |
| 12/08 | v5.253 | #560 주식 탭 기간 표기·실제 기간 전체 탭과 통일(월 = 이번 달) |
| 12/08 | v5.252 | #558 주식 연 탭 올해 기준(25.11.14 → 25.12.30)·기간 기준일 캐시 고착 수정 |
