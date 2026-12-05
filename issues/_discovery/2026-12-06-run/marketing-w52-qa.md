# W52 마케팅 초안 QA (2026-12-06)

대조 기준: `git show origin/main:src/...` (c7329b81). 운영 화면 접속 없이 코드로 확인.

## 규칙 검사
| 항목 | 결과 |
|---|---|
| 구체 금액·수익률 0 | PASS (본문에 금액·% 없음) |
| utm 0 / 앱 첫 화면 링크 0 | PASS (링크는 /guide/year-end, /guide/net-worth 원주소만. 두 페이지 origin/main 존재) |
| 투자 조언 0 | PASS |
| 브랜드 마무리 | PASS (블로그·T1~T3 모두 "안전한 자산 관리, 시크릿에셋") |
| Threads 300자 | PASS (각주 제외 T1 230 / T2 219 / T3 260) |
| C25 | 해당 없음 (draft 문장에 '저장·전송' 없음) |

## 문장별 사실 대조
| 문장 | 판정 | 근거 |
|---|---|---|
| 블로그 1~4단계, T1 (기준·넣은 돈·자산 간 이동·나머지) | PASS | guide-copy year-end steps / summary 일치 |
| 블로그 단계2 (같은 날, 대출 따로, 환율) | PASS | year-end step2, net-worth steps |
| 시크릿에셋 ①(캡처 등록·부동산 직접·시세 반영) | PASS | NET_WORTH_FACTS[0] |
| ②('연' 탭, 넣은 돈·불어난 돈·빠져나간 돈, 배당 입금, 추정 대출 이자) | PASS | YEAR_END_FACTS[0·2], YEAR_SETTLE_COPY.loanHint, GROWTH_KEYS, asset-change-view '연' |
| ③'꺼낸 돈' | PASS | YEAR_SETTLE_COPY.incomeOut, isYearIncomeOut(income<0) |
| ④월 기록 전 기간·기록 안 된 변화 | PASS | YEAR_END_FACTS[1·3] |
| ⑤작년 말 값 없음·7일 | PASS | FIRST_RECORD_MIN_DAYS=7 |
| ⑥1월 10일까지 지난해 결산, '2026년 결산 보기' | PASS | CARD_UNTIL_DAY=10, resolveYearTarget, settlement-view:203 `{entryYear}년 결산 보기`(월 결산 화면 하단 행). 1/1~1/10에만 보이므로 12월 게시 글은 "새해 1월 10일까지" 서술이라 정합 |
| ⑦보안(로컬 저장·암호화 후 전송·관리자도 내용을 알 수 없어) | PASS | security-copy local/syncCardDesc/adminCardDesc 원문과 일치. 대표 체크의 "서버 미전송 단정 금지" 문구도 SCREENSHOT_UPLOAD_NOTICE와 정합 (C26) |
| T3 보안 문장·1/10 후 게시 금지 | PASS | 위와 동일 |
| T2 "지난달 기록이 있으면 말일 사흘 전부터 다음 달 10일까지 성과 화면 자산 변화 카드에 그달 결산을 띄워 줘" | **FAIL(경미)** | 기간(말일−3일~다음 달 10일)·첫 달 null은 일치(isSettlementCardPeriod, pickSettlementCard). 그러나 'N월 결산' 배지는 kind=settled(다음 달 1~10일, 전월 기록일이 21일 이후)일 때만 붙는다. 말일 전 3일은 'N월 · 진행 중' 표기(settlementWindowName, hubDescription). 12/30 게시 시점엔 "결산"이 아니라 '12월 · 진행 중'이 보이므로 C192 위반 |

## 판정
FAIL (T2 1문장). 나머지는 PASS. 아래 수정 후 재검 없이 반영해도 되는 경미 수정이다.

## 수정 지시
- T2 마지막 문장을 현행 표기에 맞춘다. 예: "시크릿에셋은 말일 사흘 전부터 다음 달 10일까지 성과 > 자산 변화 카드에 그달 변화를 띄우고, 다음 달 1~10일에는 'N월 결산'으로 보여 줘." (전월 기록이 있어야 한다는 조건 유지, 각주 [9]의 `settlementWindowName`·`hubDescription` 추가)
- 또는 T2 게시를 1/1 이후로 옮기지 않는 한, '결산'이라는 말은 빼고 '진행 중' 표기를 쓴다.
- 각주 [9]에 `settlement.ts settlementWindowName`을 추가해 근거를 정확히 한다.

## 증분(T2)
대상: T2 마지막 문장 수정본(origin/main c7329b8 코드와 대조). 판정: **FAIL(경미, 1곳)**

| 항목 | 판정 | 근거 |
|---|---|---|
| diff 범위 | PASS | 변경은 T2 마지막 문장, 각주 [9], 파일 끝 '수정 이력' 줄뿐. 다른 문장 변경 없음 |
| 12/28~ '12월 · 진행 중' | PASS | pickSettlementCard가 말일−3일(12/28)부터 열림. 12월은 이번 달이라 kind가 range 또는 in_progress이고 inProgress=true. hubDescription이 `12월 · 진행 중`을 표기 |
| 다음 달 1~10일 '12월 결산' | **FAIL** | 'N월 결산'은 kind=settled일 때만 붙는다(settlementWindowName). settled가 되려면 pickSettlementMonth에서 12월 기록의 기준일이 21일 이후여야 한다(SETTLED_FROM_DAY=21). 12월 기록이 21일 이전이거나 없으면 1월 1~10일에도 '1월 · 진행 중'이 보이고, 12월이 첫 기록이면 범위 표기라 '결산'이 없다. 문장은 이 조건 없이 단정한다. 앞의 전제 "지난달 기록이 있으면"은 11월 기록이라 이 조건을 담지 못해 C192와 모순 소지가 있다 |
| T2 길이 | PASS | 본문 190자, 링크·브랜드 줄 포함 251자(300자 이내). 아래 대체 문장 적용 시 본문 209자 |
| 규칙(금액·utm·투자 조언·브랜드) | PASS | 금액 0, utm 0, 투자 조언 0, 끝줄 "안전한 자산 관리, 시크릿에셋" 유지 |

### 대체 문장(FAIL 해소)
"시크릿에셋은 이전 달 기록이 있으면 말일 사흘 전부터 성과 화면 자산 변화 카드에 '12월 · 진행 중'으로 이달 변화를 띄우고, 12월 21일 이후 기록이 있으면 다음 달 1~10일에 '12월 결산'으로 보여 줘."
- 각주 [9]에 `SETTLED_FROM_DAY = 21`(`settlement.ts`)과 `pickSettlementMonth`를 추가한다.

## 최종
**PASS** — T2 마지막 문장이 '## 증분(T2)' 대체 문장과 글자 그대로 일치(문자열 포함 검사 True), 각주 [9]에 `SETTLED_FROM_DAY = 21`·`pickSettlementMonth` 반영.
직전 커밋 diff상 변경은 T2 마지막 문장·각주 [9]·수정 이력 줄뿐(다른 문장 변경 0). T2 링크·브랜드 줄 포함 276자(300자 이내).
