# API 참조

> 마지막 업데이트: 2026-06-14

## 내부 API 라우트

> **공통 가드(S-4.28, `src/server/api-guard.ts`)** — 모든 공개 라우트는 `guardRequest`(cross-site 403·Content-Length 411/413·L1 429)로 시작하고, **캐시 미스일 때만** `guardRateLimit`(5.113부터 IP를 Redis에 쓰지 않는 L1 메모리 버킷, 창 ≤ 1분)·`withinUpstreamBudget`을 거친다. 429에는 `Retry-After`. 공개 시세류 성공 응답은 `cdnCacheHeaders()`(`Vercel-CDN-Cache-Control`). 상세는 [architecture.md](./architecture.md) "공개 API 보안".
>
> | 라우트 | L1/분 | L2(캐시 미스) | 입력 상한 |
> | --- | --- | --- | --- |
> | finance | 120 | 60/분 | `tickers` ≤3(형식 위반 제외) · `type` stock\|exchange |
> | finance/crypto | 120 | 60/분 | `symbols` ≤30(`SYMBOL_RE`) |
> | finance/profit | 120 | 30/분 | `tickers` ≤10 · `period` 4종 화이트리스트 |
> | finance/market-index | 60 | 10/분 | `period` 3종 · `basis` 2종 필수(그 밖·`yearly` 400), 종목코드·수량 없음 |
> | finance/price-history | 60 | 10/분 | `ticker` 1개(형식 위반·없음 400) · `range` `1y\|5y`만(그 밖 400), 수량·평단·날짜 없음 |
> | finance/dividend | 120 | 30/분 | `type` 2종, `excd`는 무시(서버 NAS 고정) |
> | ticker-search | 120 | — | `q` ≤50자 · `limit` ≤30 |
> | logo | 240 | 120/분 | `size` 버킷 스냅(32~512) · 업스트림 ≤512KB · SVG 거부 |
> | realestate | 60 | 20/분 | `op` resolve\|estimate · query ≤100자 · 음성 캐시 |
> | parse-screenshot | 20 | Gemini 예약(IP 30/일) | 본문 ≤10.5MB · 매직바이트 검사 |
> | xray-classify | 20 | Gemini 예약 | 본문 ≤256KB · items ≤200 |
> | share GET/POST | 60/20 | 30/10 per 분 | key `^[0-9a-f]{10}$` · POST `v72Z`만 · ≤900k자 |
> | feedback | 10 | 5/10분 | 본문 ≤16KB · Slack 이스케이프 |
>
> 삭제된 표면: `finance/debug-overseas`, `server-actions.ts`(Server Action), `realestate op=raw`, `/_next/image`.

### GET /api/finance
주식 현재가·환율 조회. KST 기준 시장 마감 시간별 + 장중 1시간 슬롯 캐시.

```
GET /api/finance?type=exchange
→ { USD: number, JPY: number, updated_at: string }

GET /api/finance?type=stock&tickers=005930,TSLA,AAPL
→ { "005930": { price, name, updated_at, market?, inactiveStatus?, inactiveReason? }, ... }
```

캐시 슬롯: `getStockCacheSlot("domestic"|"foreign")` ([stock-cache-slot.ts](../../src/lib/finance/stock-cache-slot.ts))
- 장중: `"TICKER-{date}-H{HH}"` (1시간 단위 갱신)
- 장외: `"TICKER-{effectiveDate}"` (다음 개장까지 유지)

해외주식 비활성 응답: `classifyOverseasInactive()` — delisted/halted 분류 + 가격 0으로 반환 (클라이언트가 상태 반영).

---

### GET /api/finance/crypto
암호화폐 현재가 (업비트). 명세 [S-4.20](../specs/4.20-upbit-crypto-price.md)

```
GET /api/finance/crypto?symbols=BTC,ETH,SOL
→ { "BTC": { price, market: "KRW-BTC", updated_at }, ... }
```

캐시 슬롯: `getCoinCacheSlot()` ([coin-cache-slot.ts](../../src/lib/finance/coin-cache-slot.ts)) — 코인은 24시간 무휴장이라 장중/장외·영업일 구분 없이 **항상** `"{date}-H{HH}"`(KST 1시간).

- **캐시 1키 겸용(2026-08)**: `finance:coin:{market}`(slot·값·updatedAtMs를 한 레코드에 저장, TTL 3시간) — `getCoin(market, slot)`은 slot 일치로 신선 판정, `getCoinStale(market)`은 레코드 존재(=TTL 이내)로 stale 판정. `setCoin`은 SET 1회(과거엔 슬롯 키+stale 키 2개라 SET 2회였음). 파일 캐시는 `COINS` 단일 버킷(구 `COINS_LAST` 폐기) — **`STOCKS`와 반드시 분리**(prune이 주식 유효일 문자열 매칭이라 같은 버킷이면 코인이 삭제됨).
- **rate limit 방어**(업비트 IP 기준 10 req/s의 20%만 사용): 슬롯 캐시 → stale 즉시 반환 + `after()` 백그라운드 갱신 → 최초만 동기 대기. 외부 호출은 `finance:upbit:lock`(SET NX EX 5s) 직렬화 + 최소 500ms 간격. 로컬은 모듈 스코프 in-flight dedup.
- **무효 심볼 방어**: `market/all`(1일 캐시)과 교집합 후 조회 — 미상장 심볼이 섞이면 요청 **전체가 400 실패**. 응답에 없는 코인은 클라이언트가 수동값 유지.
- 429·418 → 재시도 없이 stale 유지 + `X-Upbit-Unavailable` 헤더.
- **인증 불필요**하지만 **Origin 헤더가 붙으면 10초당 1회**로 제한되므로 브라우저 직접 호출 금지 — 반드시 이 라우트로 프록시.

---

### GET /api/finance/profit
기준가(과거 종가) 조회. 기간별 수익 계산용.

```
GET /api/finance/profit?tickers=005930,TSLA&period=daily|weekly|monthly|yearly|ytd|mtd&basis=sameBusinessDay|kstAccessDay
GET /api/finance/profit?tickers=005930,TSLA&period=asof&date=YYYY-MM-DD&basis=sameBusinessDay|kstAccessDay
→ ProfitRefResponse: Record<ticker, { refPrice, refDate, prevPrice?, prevDate?, chipPair? }>
```

**`period=asof`(5.256 #565)** — `date` 이하 마지막 종가 1개(`refPrice`·실제 종가일 `refDate`). 자산 변화 › 주식 탭이 전체 자산 탭과 같은 창(시작일·닫힌 창 끝일)으로 조회한다.
- `date` 검증(`isAsofDateAllowed`): `YYYY-MM-DD` 실제 날짜·KST 오늘 이하·1100일 이내. 아니면 400(외부 호출 0). 다른 기간에서는 `date`를 읽지 않는다
- 실제 조회일(`getAsofRefDate`) = 국내 min(요청일(주말이면 금요일), 국내 확정 종가일), **해외 = 지난 날짜면 요청일 전날(주말이면 금요일), 오늘 날짜면 지금 기록과 같은 `getDailyClosingRefDates("foreign")`** — 전체 자산 탭의 그날 기록에 든 미국 종가와 같은 날. 두 시장 모두 basis 무관(asof에서 `basis`는 캐시 키에만 남는다). 오늘·해외 컷오프 전 요청이 진행 중 종가로 굳지 않게. 휴장·주말은 KIS 롤백(그 이전 마지막 거래일)
- 해외는 ytd와 같이 미수정·수정 종가를 함께 받아 `pickYtdStartPrice`로 고른다(연 시작 종가가 액면분할에 틀어지지 않게). 기준가·요청일 색인 TTL = 다음 자정
- 받는 질의 인자는 `tickers`·`period`·`basis`·`date`뿐 — 보유 수량·금액은 보내지 않는다(날짜는 전체 자산 탭의 기록일·달력 경계라 보유 정보를 역산할 수 없다)
- 기존 6개 기간은 구 클라이언트 하위호환으로 그대로 둔다

**`chipPair?`(#4.73 U7, 선택 필드)** — `period=daily&basis=kstAccessDay`에서만. 서버 시각 `getTodayChipSession(market)`이 closed이고 그 종가쌍이 (refDate, prevDate)와 다를 때만 `{ closeDate, closePrice, baseDate, basePrice }`. 두 가격 모두 실제 종가일 = 요청일(롤백 값 금지). 캐시 먼저, 없는 날짜만 KIS(캐시 hit 경로는 이때만 L2·예산·토큰 확인). 실패·예산 초과면 필드만 생략하고 그 응답은 CDN 캐시 헤더 없음. 평일 정상 시각 KIS 추가 호출 0. 날짜 산출은 `profit-dates.ts` `resolveRefDates`(지수 라우트와 공용).

**basis 옵션 (기본 kstAccessDay):**
- `sameBusinessDay`(같은 거래일): `krDates = usDates = getDates(period,"foreign")` — 국내·해외 같은 영업일
- `kstAccessDay`(시장별 최신): 국내=domestic, 해외=foreign 독립 (기존 동작)

**서버 캐시 2단:**
1. `getRefDateForRequest(ticker, requestDate, period)` — 요청일→실거래일(KIS 응답일) 매핑
2. `getRefPrice(ticker, actualDate, adj?)` — 실거래일 기준 가격 (period별 차등 TTL, ytd는 다음 자정). `adj`=미국 ytd 수정주가(MODP=1) 키 `finance:refprice:adj:*`로 분리(#4.78). `period=ytd`는 profit·market-index 모두 허용. `period=mtd`(5.255 #560, 이번 달 = 지난달 말일 종가, 미수정 1회 조회·TTL 다음 달 1일)는 profit만 허용. `weekly` 요청일 = 오늘 − 7일(주말이면 금요일)

→ 휴장/공휴일로 요청일과 응답일이 달라도 다음 호출부터 영구 hit.
매핑 저장 가드: `res.date === task.date || !reqIsBusinessDay`(요청일이 비영업일=휴장/주말이면 폴백 확정값이라 저장). 요청일이 **영업일인데 응답일이 더 이른**(장중 미확정) 경우만 미저장 → stale 매핑 영구 hit 방지.

**해외 EXCD 사전 조회:** STOCKS 캐시(`{ticker}-{slot}` 또는 `{ticker}-{effectiveDate}`)에서 market 필드 → NAS/NYS/AMS 매핑 → `fetchOverseasHistoricalPrice(...preferredExcd)`에 전달. EXCD 미상이면 NAS→NYS→AMS 순 fallback.

**클라이언트 캐시:** `profit-utils.ts` → `secretasset_profit:{basis}:{period}:{date}:{tickers}` (localStorage) — `{date}` = daily `{국내}_{해외}` 기준일, 그 밖(weekly·monthly·yearly·ytd)은 KST 오늘(5.254 #558), mtd `{오늘}_{해외 기준일}`, asof `{오늘}_{국내 조회일}_{해외 조회일}`(5.256 — 정리는 `{오늘}_` 접두 판정)
- daily 키 date: sameBusinessDay=foreign refDate / kstAccessDay=domestic refDate (basis별 분리)
- 캐시 miss 시 BATCH_SIZE=3, BATCH_DELAY_MS=1000 배치 호출
- 같은 cacheKey 동시 요청은 `inFlightFetches` Map으로 dedup
- 모든 배치 완료 후에만 캐시 저장 (부분 결과 캐시 hit 회귀 방지)

---

### GET /api/finance/market-index (#4.73 #132)
코스피·S&P 500 기준 종가 — 시장과 비교 페이지·진입 글줄.

```
GET /api/finance/market-index?period=daily|weekly|monthly&basis=sameBusinessDay|kstAccessDay   # 둘 다 필수
→ { KOSPI: ProfitRefEntry | null, SPX: ProfitRefEntry | null }   # profit 응답과 같은 모양(지수 = 종목 1개짜리 바구니)
```
- 날짜는 종목과 같은 `resolveRefDates`(휴장 명목일 포함) + `pickCloseOnOrBefore`(요청일 이하 최근 종가, 국내 5일 롤백). KIS 코스피 `FHKUP03500100`(업종 0001)·S&P 500 `FHKST03030100`(시장 N, 코드 `SPX`) 기간 시계열 1회씩.
- 두 값이 다 있을 때만 `cdnCacheHeaders(secondsUntilNextHour())`. Redis 키 0. 서킷 open·예산 초과는 `X-KIS-Unavailable`. 클라이언트는 react-query 메모리만(`hooks/use-market-compare.ts`, localStorage 0).

---

### 이야기 API (5.280 #616, risk:high — 공개 글 저장, 자산 값 0)
- `POST /api/forum/story-write`: body `{v:1, action: post|comment|report|delete, threadId, pub, sig, ts, ...}` strict(미지 키 거부, 숫자는 `ts`·`pct5`뿐, ≤3KB). 글 키(HKDF `forum-thread:{글 id}`) Ed25519 서명, ±5분 시각, L1·L2 `validateHumanText`(+구성이 붙으면 리밸런싱 낱말), **모든 글·댓글 L3**(Gemini `forum` 풀, 오류 fail-closed). 응답 `{ok, id?}` 또는 `{ok:false, code}`(코드→문구 `codeMessage`). 쿠키·세션·기기 id 0.
- `GET /api/forum/story-feed`: 질의 0(`audit=1` 단독만 예외, 그 밖 400), 공개 `s-maxage=60`, audit·preview는 `no-store`. `{paused, writeOn, priority, posts[]}` — 숨김·삭제는 본문 없는 stub, 글당 댓글 ≤20, AI 종합은 근거 댓글이 모두 살아 있을 때만, 종목 이름은 서버가 코드에서 투영(24자). sig·전체 공개키·신고·키 장부 0.
- 이름공간: preview=`forum:pv:*`(TTL 24h, 한도 1/10) · 운영 team=`?audit=1`만 `forum:audit:*`(TTL 72h, 기한 `FORUM_AUDIT_UNTIL` 안, 그 밖 404) · 운영 public=`forum:u:*`. 키: `feed`(스냅샷 1키, 글≤200·댓글≤400)·`w`(락)·`rep:{id}`(신고 원문)·`autopause`. `cache-storage` `assertForumKey`가 `forum:{ai|u|pv|audit}:` 접두만 허용.
- 한도(전역만): 공개 글 일 50·시 10, 댓글 일 150, 신고 일 200, 신고 키 일 10. 신고 인정 = 신고 키 첫 등장 +24h, 서로 다른 인정 키 3건 → 자동 숨김(RESTORED 우선·영구 제외), 일 5건 이상은 `priority`만. 자동 정지는 L3 라벨 거절 >50%(표본 ≥10)만(오류는 별도 집계).
- 운영 제어 `src/config/forum-ops.ts`: `FORUM_AUDIENCE`(`team` 병합 값/`public`), `FORUM_AUDIT_UNTIL`, `FORUM_WRITE_ON`·`FORUM_WRITE_UNTIL`(데드맨), `FORUM_AI_ON`, `FORUM_HIDDEN_POST_IDS`·`FORUM_RESTORED_POST_IDS`, `FORUM_WRITE_RESUME_AFTER`. env `FORUM_WRITE_ENABLED=off`·`FORUM_AI_ENABLED=off`.
- `POST /api/forum/story-run`(preview 전용): `VERCEL_ENV==='preview'`가 아니면 404, 비밀값·CRON_SECRET 0, `forum:pv` 고정. 가상 투자자 글(영업일 무시)·종합·첫 댓글 보충을 cron과 같은 함수로 실행, 시간당 30·일 100회(regen·reset 각 일 100, 이야기 완성 전까지 임시 여유 한도), Gemini pv 풀(일 200) 공유. 응답 `{ok, posts, summaries, first, llmCalls, discarded, geminiDailyLimit}`뿐. 호출: `curl -X POST https://<preview>/api/forum/story-run`.
- AI 정기 글 재설계(5.280, 12-30 대표 확정): 글마다 `compose-ai.ts`가 종목 풀(12종목)에서 4~6종목·비중 5% 단위 10~40%(코드 난수)·가상 보유 기간(3~60개월)·주제·유형(고민/의견/점검/동향)을 정하고, LLM(`voice` 초안)은 1인칭 본문 2~4문장+기준 질문 1개만 쓴다. 검증 `voice-check.ts`(1인칭 행동 의도·2인칭 권유·예측·평가·가격 감정·보유 근거 판단·숫자 화이트리스트(시스템이 넘긴 비중·합계·기간만)·구성 밖 종목명·질문 문형, 재검 4~6 폐기 문장 회귀). 같은 날 최대 비중 종목 중복·같은 성향 최근 10글 같은 구성·5글 같은 주제 재추첨. 카드는 종목·비중·분야·담은 이유(공개 통계 템플릿)·가상 보유 기간, 가격·수익률·수량 0. 도담은 분야 카드 유지. `AiBody.voice`는 선택 필드(구 글·첫 댓글·종합은 기존 형식).
- 닉네임(5.280 재설계 D): 글·댓글 `nick`은 선택 필드(서명 포함, 2~8자·한글영문숫자·리딩방 신호어·AI·운영·실명형·욕설 차단, 서버 중복 키 0·모아보기·검색·멘션 0). 값은 기존 자산 닉네임(`use-nickname`) — 미설정이면 쓰기 전 입력, 종목·분야를 붙인 글은 기본으로 '이 글만 자동 별명'. 구 글은 자동 별명.
- 이야기 글자 수(5.280): 화면에는 제한·카운터 없음(초과 시 '너무 길어요' 안내만), 서버 안전 상한 본문 `BODY_MAX` 1000자·댓글 `COMMENT_MAX` 500자·요청 `MAX_BODY_BYTES` 4096, 보관 상한 글 `POST_CAP` 100·댓글 `COMMENT_CAP` 140(크기 예산 저장 512KB 안). 댓글은 낙관적 추가(올리면 즉시 목록에 보이고 실패 시 되돌림+입력 복원).
- 이야기 재료 외부 호스트(5.280, `story/trend.ts` `guardedGet` 한 곳): https·허용 목록·`redirect:"error"`·호출 4초(GDELT 30초, 50건씩)·작성 단계 15초·제목 수집 단계 45초·256KB·소스당 20항목·48시간 이내, 실패는 건너뜀. 나가는 값은 코드 상수 종목명과 날짜뿐.
  - `api.gdeltproject.org` 기사 제목(`story/feed-fetch.ts` node:https, 연결 제한=호출 제한·IPv4 먼저, `FORUM_GDELT`=on·off / 실행당 2회, 5초 간격, 429면 5초 뒤 1회 재시도, 검색어는 영어 — 기계 번역 색인, 키 없음). 영어 제목은 Gemini 번역 1회(최대 10개, 보내는 값은 공개 기사 제목)
  - `www.federalreserve.gov`·`www.bok.or.kr` 공식 RSS
  - `www.sec.gov` 8-K Atom — `SEC_UA_CONTACT`(연락 메일)가 있을 때만
  - `opendart.fss.or.kr` 당일 공시 — `OPENDART_API_KEY`가 있을 때만(키는 로그·응답에 0)
- 제목 수집(`collectFeeds`)은 글쓰기와 분리: cron 시작 때 함수 시간 안에서 나란히 돌려 `forum:{ns}:feeds:v1:{day}`에 두고, 작성은 캐시만 읽는다. preview는 `?issues=1`이 수집만 다시 돌린다(글 0, `reset=1`은 이 캐시를 지우지 않음).
- story-run 응답(preview): `trend`(원천별 ok/empty/fail/skip 건수)·`discards`(폐기 사유 `종류.코드` 건수, 본문 0). 금융위 RSS는 서버 503 '점검 중'이라 url null(호출 0). 같은 날 동향은 글마다 다른 발표(`trendKey` 제외), 정기 글 쟁점 분야는 그 투자자 보유 분야 안(`PERSONA_SECTORS`, 밖 분야 언급은 `scope` 폐기), 쟁점 끝 마침표 제거, 카드 정렬 `koSort`(한글 가나다 먼저·영문 시작 뒤 알파벳순).
- 4번째 가상 투자자 도담(손실 구간 가정, 5.280): 분야 모양 attach(5분야×20%, 종목 0)+칩 '손실 구간 가정'+고정 문구(숫자·손익색 0), 자기 정기 글에만(첫 댓글·종합 배정 0), 도담 전용 금지어 `DOAM_BAN`(validate.ts), 하루 글 3 유지·요일별 1명 휴식(`restingPersona`), 동향은 분야 무관 제도·일정만.
- 가상 투자자 글(5.280): 페르소나별 가상 보유 구성(`story/portfolio.ts` 코드 상수, 5종목×20%, 가나다순·ETF 실제 종목명·티커 서버 투영, 분기 PR 교체)을 `attach`로 붙이고, 동향 1줄(`AiBody.trend {text,src,date}`)은 공식 기관 공개 RSS(연준 검증, 한국은행 주소 미검증, 금융위 주소 미확정 — `story/trend.ts` `TREND_SOURCES`)에서 수집·요약·검사(과거형 사실 1문장 ≤60자·숫자/URL/전망 0·원문 12자 일치 폐기)해 붙인다. 실패하면 동향 줄만 생략. pv Gemini 60/일, 수동 실행 일 5회.
- AI: 푸시 cron(`/api/push/cron/kr`) 뒤 `runStoryAfterPush` — 가상 투자자 글 영업일 ≤3(16:00 KST), 종합(사람 댓글 ≥3, 글당 일 1), 첫 댓글 보충. 사람 글 첫 댓글은 쓰기 응답 뒤 `after()`. 입력 ≤2,400자(JSON 데이터 블록만, 주입 대비), 출력 검사 ①~⑪ + 종목명·조정 동사·집계·작성자 지칭·12자 일치 폐기.
### GET /api/finance/price-history (#4.81 #157)
종목 한 장 가격 흐름 — 수정주가 종가 시계열.

```
GET /api/finance/price-history?ticker=005930&range=1y|5y     # 둘 다 필수, 그 밖 쿼리 키는 읽지 않음
→ { ticker, range, currency: "KRW"|"USD", interval: "D"|"W", from: "YYYY-MM-DD", points: [{ d, c }], listedFrom? }   # 오름차순·날짜 중복 제거·c>0
```
- 국내 `FHKST03010100`(`FID_PERIOD_DIV_CODE` 1년 D·5년 W, `FID_ORG_ADJ_PRC=0`=수정주가), 해외 `HHDFS76240000`(`GUBN` 0/1, `MODP=1`, **`NCNT` 없음** → 회차 100행). 회차마다 종료일 = 직전 회차 가장 오래된 날짜 − 1일, 시작일 도달·100행 미만이면 중단, 회차 상한 4(`MAX_PAGES`). 해외 EXCD는 `getUsExchange`(마스터), 없으면 첫 회차 NAS→NYS→AMS 후 고정. `fetchPriceHistory`·`collectPages`·`buildPricePoints`(`src/lib/finance/price-history.ts`).
- `from` = 창 시작일(서버 기준) — 클라이언트 창 밖 매수 판정이 CDN 캐시 응답과 같은 기준을 쓰게. `listedFrom` = 첫 점이 시작일보다 10일 넘게 늦고 100행 미만으로 끝났을 때(상장 이후 기간만).
- 성공: `cdnCacheHeaders(6h, swr 1h)`, Redis 키 0. 실패·빈 points·시장 판별 불가 = `no-store`. 예산(`withinUpstreamBudget("kis", 4)`)·토큰·호출 실패 = 503(+`X-KIS-Unavailable`), 클라이언트는 `hooks/use-price-history.ts` react-query 메모리만(저장 0).

---

### GET /api/logo
종목 로고 이미지 프록시.

```
GET /api/logo?ticker=AAPL&theme=dark&size=192   # 해외 주식 — logo.dev /ticker
GET /api/logo?domain=www.samsung.com&theme=light&size=192
                                   # 국내 — logo.dev 도메인 조회
                                   # theme: light|dark(로고가 올라갈 배경 밝기), size: ~512
                                   # 내부적으로 format=png(투명)·retina=true·fallback=404 고정
                                   #   → retina로 반환 PNG는 요청 size의 2배. 호출부는
                                   #     captureLogoSize(표시px)=표시px*1.5 로 요청(과대 요청 시
                                   #     모바일 WebView가 로고 디코드 실패, 2026-09)
                                   # 실패는 항상 404(과거 302 리다이렉트 제거 — 크로스오리진이라
                                   # 인증카드 캡처의 dataURL 인라인이 CORS로 실패했음)
                                   # upstream fetch 타임아웃 8s + 진행 중 요청 cacheKey로 dedup
                                   #   (모듈 Map inFlight) — 캡처 시 동일 로고 동시 콜드 요청
                                   #   stampede로 일부가 404 되던 것 방지
                                   # Redis 캐시 키 v2:{d|t}:{key}:{size}:{theme}, TTL 1년
                                   # ※ Brandfetch(cdn.brandfetch.io)는 사용 불가 — Logo Link
                                   #   가이드라인이 서버 측 fetch·프록시·캐싱을 금지하며
                                   #   (x-bf-error: automated_traffic로 302) 브라우저 <img>
                                   #   직접 hotlink만 허용. 캡처용 same-origin 바이트와 비호환
GET /api/logo?domain=www.samsung.com  # 도메인 기반 (ETF, 국내 주식)
```

---

### POST /api/share — 자산 데이터 Short URL 저장
```
Body: { token: "v73A...", owner_id?: string }
→ { key: "a3f8b2c1ab", owner_id: "uuid" }
```
- **`v73A`(AES-GCM, PIN+URL키)만 저장**, 그 외(v72Z·v71N·v71P) 400. 토큰 ≤900k자, 본문 ≤1MB
- 키: `sha256(token)[:10]` (salt·nonce 무작위라 같은 자산도 매번 새 키)
- `owner_id`(UUID 형식만, 아니면 신규 발급)로 이전 키 자동 삭제, L1 분당 10회 + 하루 전역 5000(`rl:share-post:global:{날짜}`) — IP 미저장(5.113)

### GET /api/share?key=a3f8b2c1ab
```
→ { token: "v73A..." }  (구 v72Z도 읽기 허용, `BLOCK_LEGACY_V72Z_GET=true`면 410)
```
- `key`는 `^[0-9a-f]{10}$`만 허용(그 외 400 — `rl:` 등 내부 키 접근 차단), L2 분당 30회
v73A만 GET 시 TTL 30일 리셋(Sliding), v72Z는 연장 안 함(30일 내 자연 소멸)

---

### POST /api/parse-screenshot
스크린샷 Gemini AI 분석. **파일:** `src/app/api/parse-screenshot/route.ts`
**작은 이미지 가드(#4.60):** 가로·세로 모두 200px 미만(긴 변 < 200px)이면 Gemini를 부르지 않고(`reserveGeminiCalls` 앞, 한도 차감 0) Gemini 빈 배열과 같은 응답(`{stocks|cryptos|cashes|loans|trades|cryptoTrades: []}`)을 돌려준다. 판독(`image-size.ts`)은 PNG·JPEG·WEBP(VP8·VP8L·VP8X), 실패·HEIC는 통과. 크기·바이트 로그 금지.

```
Body: FormData { image: File(JPEG/PNG/WEBP/HEIC, 최대 10MB), assetType: "stock"|"crypto"|"cash"|"loan" }
→ { stocks|cryptos|cashes|loans: Array<{...}> }   // rawText 미반환(S-4.28)
```

**주요 응답 필드:**
- stock: id, name, ticker, quantity, currentPrice, averagePrice, currency, category, section, originalCurrency, quantityMissing(수량 미인식), averagePriceEstimated(평단 미인식·역산 또는 0), **purchaseFx**(매입환율 원/달러, 해외만, 화면에 있을 때만 >0·없으면 0, 5.257). 5.257부터 수량 미인식이면 currentPrice=화면 현재가(없으면 0, 평가금액을 넣지 않음), 평단은 수량·현재가·수익률이 있을 때만 역산(아니면 0)
- crypto: id, name, symbol, quantity, averagePrice, averagePriceMissing, currentPrice, exchange
- cash: id, name, type, balance, currency, institution
- loan: id, name, type, balance, interestRate, institution, startDate, startDateMissing

**서버 한도:** 하루 1500회 (`GEMINI_SERVER_DAILY_LIMIT`) + IP 없는 시간당 전역 150(`rl:gemini:global:{KST 시}`) + L1 분당 5 + 기기당 30(클라이언트 `use-gemini-usage`) — `reserveGeminiCalls` 원자 예약, 초과 시 429. /ratio 입구 풀 일 60(IP 한도 없음), 화면 합계 전용 풀 일 60(5.164, 아래)
**에러:** 400(이미지 오류) / 422(파싱 실패) / 429(한도) / 500(키 미설정/AI 오류)

**Gemini 설정:** `gemini-2.5-flash-lite`, `temperature:0`, `maxOutputTokens:2048`, `thinkingBudget:0`, `responseMimeType:"application/json"`. 주식 행 호출의 프롬프트·스키마·설정은 SHA-256 고정(`__tests__/stock-row-frozen-5164.test.ts`) — 바꾸려면 C154 실호출 비교가 먼저다.

**화면 합계 전용 호출(5.164, `assetType: "stock-total"`):** 주식 맞추기 결과 대조 1줄용. 행 인식과 분리된 분기(`screen-total.ts` `respondScreenTotal`, route.ts는 형식 검사 뒤 한 줄 위임).
```
Body: FormData { image: File, assetType: "stock-total" }   // 그 밖의 필드 0(앱 합계·보유 목록·증권사 미전송)
→ 200 { screenTotal: { value: number(>0), label: string(≤30자), currency: "KRW"|"USD" } | null }
→ 429 풀·시간당·일 전역 한도 초과 / 500 { screenTotal: null, error } 호출 실패
```
- 프롬프트: 합계 라벨이 화면에 글자로 있을 때만 읽고 행을 더해 만들지 않는다. 금액은 모델에게 숫자가 아니라 **화면 글자 그대로**(`screenTotalText`, 예 `"5,500,000원"`)로 받고 서버 `parseScreenAmount`가 변환한다(쉼표 세 자리 묶음 검증·`억`/`만` 단위·소수점 유지, 부호·%·`천`/`백` 등 규칙 밖 표기와 통화 불일치는 null — qa D-1 자릿수 오독 대응). 라벨에 줄바꿈이 있거나 표 머리글 낱말(`현재가`·`매입`·`단가`·`수익`)이 들면 null(qa D-2: 합계 없는 표에서 머리글 + 첫 행 평가금액을 합계로 읽음). 검증(`readScreenTotalFields`·`sanitizeScreenTotal`)에 하나라도 어긋나면·읽을 수 없는 응답·잘림·작은 이미지(호출·차감 0)는 `null`. `maxOutputTokens:256`.
- 한도: 전용 풀 `STOCK_TOTAL_POOL`(`rl:gemini-stock-total:{KST 날짜}`, 일 60) + 시간당 전역 150 + 일 전역 1,500 안의 몫(전역 인상 0). 풀이 마감돼도 행 인식 몫은 줄지 않는다.
- 저장·캐시 0, 로그는 호출 오류 메시지 1건(읽은 값·응답 본문 미출력). 기기는 한 장당 1회만 보내고 8초에 끊으며 기기 30회를 차감하지 않는다(`lib/asset/resync/screen-total-call.ts`).

### POST /api/xray-classify
X-Ray 종목 분류(NDJSON 스트리밍). **파일:** `src/app/api/xray-classify/route.ts`

```
Body: { items: { ticker, name?, market?, category? }[] }
→ NDJSON 라인들: { type: "meta"|"chunk"|"done"|"error", ... }
```

- 응답 분류 필드: `sector`(산업, 단일)·**`stockType`(종목 유형=투자 성격, 단일, #4.24)**·`themes`(다중)·`themePrimary`·`industry`·`region`·`marketCapTier`·`indices`(다중).
- `stockType` 7종: 성장주/배당성장주/배당주/지수투자/가치주/채권·현금성/기타 — `sector`와 나란히 매 종목 필수 응답.
- 서버 캐시(Redis, 90일 TTL, `v2:...` 키) — `themes`·`sector`·`stockType`·`indices` **모두 있어야 유효**, 하나라도 없으면 캐시 미스로 간주해 재분류(신규 필드 도입 시 점진적 백필).
- 서버 일일 한도 `GEMINI_SERVER_DAILY_LIMIT` + IP 한도, 배치 수만큼 `reserveGeminiCalls` 원자 예약, 초과 시 429.
- 프롬프트의 종목명은 **서버 마스터(kr/us-master) 이름**만 사용(클라이언트 `name` 무시 → 캐시 오염 차단), 요청에 포함된 티커만 캐시 저장.

### PUT /api/sync — E2EE 클라우드 동기화 업로드
```
Headers: x-sync-auth: base64url({ assetId, ts, nonce, sig })  // Ed25519 서명, 신선도 300초
Body: { iv: string, ciphertext: string, baseVersion: number, pubKey: string }
→ 200: { version: number }
→ 409: { asset: { version: number } }  // conflict — 원격이 더 새로움
→ 401: 서명 검증 실패 / 토큰 형식 불량
→ 429: PUT 인증 전 L1 IP당 분당 60(메모리) · 서명 통과 후 금고 id별 분당 20(`rl:sync-put:{assetId}:{분}`) · 신규 금고 하루 전역 1000(`rl:sync-new:global:{날짜}`)
```
- 토큰 형식(4.53): assetId `[A-Za-z0-9_-]{8,128}`·nonce `[A-Za-z0-9_-]{1,64}`·sig ≤200자·ts 유한 숫자 — 저장소 조회·서명 검증 **전에** 401. IP는 `api-guard.getClientIp`(x-vercel-forwarded-for 우선, XFF 우측)
- 서버 저장: `csync:asset:{assetId}` (Upstash Redis or 파일). 구조: `AssetEnvelope { pubKey, iv, ciphertext, version, updatedAt }`
- TOFU(처음 PUT이면 pubKey 등록), 이후 PUT은 등록된 pubKey로 서명 검증
- `baseVersion` < 서버 version → 409 conflict 반환

### GET /api/sync — E2EE 클라우드 동기화 다운로드
```
Headers: x-sync-auth: base64url({ assetId, ts, nonce, sig })
→ 200: { asset: { iv, ciphertext, version, pubKey, updatedAt } }
→ 404: 금고 미존재 (첫 pull)
→ 401: 서명 검증 실패 / 토큰 형식 불량
→ 429: IP당 분당 120회 초과(L1 `guardL1Only`, Redis 호출 전 차단 — 폴링 `fetchRemoteVersion`은 429를 null로 무시)

GET /api/sync?meta=1
→ 200: { version: number }  // 폴링용 버전 조회만
```

### 자동 push 트리거 (`src/lib/cloud-sync/cloud-sync-provider.tsx`)

**payload 최상위 `cashTxTags`(#329, 5.166)**: 현금 거래 분류 표시(받은 배당 기록)는 `assetData` 밖 최상위 필드로 실린다 — `{ v:1, [현금 거래 id]: { kind, ticker?, stockName? } }`, 살아 있는 현금 거래와 조인한 값만, 실을 것이 없으면 필드 없음. 암호문 안에만 있고 서버 요청 평문 body 키(`iv·ciphertext·baseVersion·pubKey`)는 그대로다. pull: 필드 없음(구버전 기기 push) = 로컬 유지 + 재-push, 있으면 id 합집합. 구버전 기기는 이 필드를 읽지 않는다(금액·잔액·건수 동일, 일반 입금으로 표시). 상세 `state-and-utils.md` `asset/cash-tx-tags.ts`.

**사용자 편집 신호만** push를 트리거한다(2026-10 — 파생값 제외 payload 비교 `getComparablePayloadString`·`lastPushedRef`·`skipNextChangeRef` 제거).

- 신호: `ASSET_USER_EDIT_EVENT`(`asset-data-context.tsx` — `saveData` 자산 CRUD, 우회 저장 경로는 `notifyAssetUserEdit()`: 무티커 스크린샷 등록·파일 가져오기·공유 링크 반영) + `NICKNAME_EVENT` → `userEditRef=true`·`changeTick++` → 2.5s 디바운스 push. push 성공·pull 성공 시 해제.
- 파생 갱신(시세·코인·스냅샷·성적표 등급·부동산 실거래 추정·연도 순자산 자동값·마이그레이션)은 `saveAssetData`를 직접 호출해 신호가 없다 → push하지 않고 **다음 사용자 편집 push에 함께 실린다**(payload는 `buildExportPayload` 전체 그대로).
- **비교 트리거를 없앤 이유**: 제외 목록 방식은 파생 필드가 늘 때마다 샜다(2026-07 `baseDate` 매시간 핑퐁, 2026-10 날짜가 바뀐 조회 기기의 daily 30일 롤링 절단·`dailyArchive` 이관 → 조회만 한 기기가 push → 편집 기기에 "다른 기기의 변경을 반영했습니다." 토스트). 재도입 금지(R14).
- ⚠️ **성공한 pull은 `userEditRef`를 지운다**(로컬을 통째로 덮어썼으므로). 그래서 `autoPullIfNewer`가 `userEditAtRef`(마지막 편집 시각) 기준 최근이면 pull을 **보류**한다(`USER_EDIT_PULL_HOLD_MS`=10s 상한 — boolean으로 막으면 push 실패 시 타 기기 변경이 영구히 안 들어온다). 409 충돌 화해는 `force:true`로 우회.
- pull 병합으로 로컬 신규분을 되살렸으면(`mergedAdditions`) `runPushRef.current(true)`로 즉시 재-push.

**새 사용자 편집 경로를 만들 때**: `saveData`를 경유하거나, 우회 저장이면 `notifyAssetUserEdit()`를 반드시 호출(누락 시 다른 기기로 동기화 안 됨). 새 파생 필드는 별도 조치 불필요.

---

### POST /api/feedback — 의견·요청 Slack 전달
사용자 의견을 Slack Incoming Webhook으로 전달. **서버 저장 없음.** **파일:** `src/app/api/feedback/route.ts`

```
Body: { message: string(필수, 최대 2000자 절단), nickname?: string, contact?: string }
→ { ok: true }
```

- `SLACK_WEBHOOK_URL` 환경변수로 `{ text }` POST (`*[secretasset 의견·요청]*` + 닉네임/연락처/본문)
- `guardRequest`(본문 ≤16KB) + L2 `rl:feedback` 10분 5회. Slack `& < >` 이스케이프(멘션 무력화)
- **에러:** 400(message 공백/잘못된 요청) / 429(rate limit) / 500(`SLACK_WEBHOOK_URL` 미설정) / 502(웹훅 실패)
- 호출처: [tool-menu.tsx](file:///e:/2.project/js/secret-asset/src/app/(main)/_components/header-menu/tool-menu.tsx) 더보기 > "의견·요청 보내기"

---

## 외부 API — 한국투자증권 OpenAPI (`src/lib/finance/finance-service.ts`)

```typescript
fetchStocksFromKorea(tickers, todayStr, token, key, secret)       // 국내 주식
fetchStocksFromKisOverseas(tickers, todayStr, token, key, secret) // 해외 주식 (NAS→NYS→AMS 순 시도, 비활성 시 즉시 종료)
fetchExchangeRateFromKis(token, key, secret, todayStr)            // 환율 (USD, JPY)
fetchDividendDomestic(ticker, fdt, tdt, token, key, secret)       // 국내 배당 [국내주식-145] — frequency는 라우트가 채움(5.186 빈도 중복 정리)
fetchDividendOverseas(ticker, excd, fdt, tdt, token, key, secret) // 해외 배당 [해외주식-052]
fetchDomesticHistoricalPrice(ticker, dateStr, token, key, secret) // 국내 과거 종가 (roll-back 5일, 실패 시 진단 로그)
fetchOverseasHistoricalPrice(ticker, dateStr, token, key, secret, preferredExcd?) // 해외 과거 종가

normalizeTicker({ ticker, category }): string
classifyTickers(tickers[]): { usTickers, krTickers }
resolveStockName(category, apiName, existingName): string
classifyOverseasInactive(output): { status: "delisted"|"halted"|null, reason }
```

**해외 비활성 판정 우선순위:**
1. `lstg_abol_dt` / `lstg_abol_item_yn=Y` / `lstg_yn≠Y` → **delisted**
2. `ovrs_stck_tr_stop_dvsn_cd ≠ "01"` 또는 `ovrs_stck_stop_rson_cd ≠ "00"` → **halted**
3. `last_rcvg_dtime` 30일 초과 → **halted**

---

## 공유 토큰 시스템 v7.2 (`src/lib/asset/asset-storage.ts`)

```
프리픽스: v71P(PIN 있음, 공유 가능) / v71N(PIN 없음, 로컬만) / v72Z(PIN+localKey, Zero-Knowledge)

generateShareToken(data, rates?, pin?, localKey?, snapshots?): string
parseShareToken(token, pin?, localKey?): ParseResult

stocks 필드 12개: [cat, name, ticker(name과 같으면 "*"), qty, avgPrice, currentPrice, currency, purchaseDate, description, purchaseRate, broker, inactiveStatus]
  // inactiveStatus: "d"=delisted, "h"=halted, ""=활성

realEstate 필드 14개: [type, name, address, purchasePrice, currentValue, purchaseDate, tenantDeposit, description,
                       regionCode, legalDong, complexName, addressDetail, exclusiveArea, areaUnitPreference("p"=평, ""=㎡)]
  // f[8]~f[13] = 실거래가 연동 검색 키(S-4.21). marketEstimate*(추정치·근거)는 파생값이라 미포함 —
  // 이관 후 접속 시 asset-data-context의 자동 갱신이 다시 채운다.
```

**섹션 필드 추가 규칙:** `row()`가 trailing 빈 값을 pop하므로 **섹션 끝에만** 필드를 덧붙인다.
그러면 구버전 토큰(필드 부족 → undefined)과 구버전 앱(잉여 필드 무시) 양방향 하위호환이 유지된다.
unpack 시 빈 문자열·0을 그대로 넣지 말고 조건부 스프레드로 생략해야 "미설정" 판정이 흐려지지 않는다.

packV7 parts[9]: 종가 기준 옵션 (`"k"`=kstAccessDay, ""/없음=sameBusinessDay). 구버전 토큰은 parts[9] 부재 → 기본값. `generateShareToken(...,profitBasis?)` / `parseShareToken` 결과 `profitBasis?` / 내보내기 JSON `profitBasis` 동일 직렬화.

**v72Z Zero-Knowledge:** PIN + localKey 조합 암호화. 서버에는 암호화된 데이터만 저장,
localKey는 URL 해시에 포함 → 서버 관리자도 단독 복호화 불가.

---

## 캐시 스토리지 추상화 (`src/lib/cache-storage.ts`)

```typescript
interface ICacheStorage {
  getExchange(date) / setExchange(date, data)
  getStock(key) / setStock(key, data)                  // key: getStockCacheSlot 결과
  getKisToken() / setKisToken(token, expiresIn)
  getShareToken(key) / setShareToken(key, token) / deleteShareToken(key)
  getOwnerKey(ownerId) / setOwnerKey(ownerId, key)
  incrementCounter(key, by, ttlSec): number            // Lua INCR+EXPIRE 원자(TTL 없는 키 방지) — L2·업스트림 예산
  acquireLock(key, ttlSec): token|null / releaseLock(key, token)   // 소유자 토큰 확인 후 해제
  acquireUpbitLock(ttlSec): string|null / releaseUpbitLock(token)
  reserveGeminiDaily(todayStr, n, limit): number|null     // Lua 원자 예약(null=한도 초과)

  getDividend(cacheKey) / setDividend(cacheKey, data, ttlSec?)   // 키 v12(type 포함), 빈 결과 TTL 600
  getRefPrice(ticker, actualDate, adj?) / setRefPrice(ticker, actualDate, price, period, adj?)
    // dateStr은 KIS 실거래일 (res.date) — 응답일 기준 저장
  getRefDateForRequest(ticker, requestDate, period) / setRefDateForRequest(...)
    // 요청일 → 응답일 매핑. 휴장으로 요청일≠응답일이어도 다음 호출 영구 hit

  getGeminiDailyCount(date) / incrementGeminiDailyCount(date) / checkGeminiDailyLimit(date, limit)

  // E2EE 클라우드 동기화 (AssetEnvelope)
  getAssetEnvelope(assetId): AssetEnvelope | null
  setAssetEnvelope(assetId, envelope: AssetEnvelope): void
  // Redis 키: csync:asset:{assetId}
}

getCacheStorage(): ICacheStorage
// KV_REST_API_URL 있으면 → UpstashStorage (Redis)
// 없으면 → FileStorage (data/*.json) — 단 VERCEL_ENV production·preview면 throw(fail-closed)
// setStock은 전체 SCAN 없음, share 토큰 맵은 Object.create(null)

// 파일 캐시 필드:
// STOCKS, EXCHANGE, DIVIDENDS, REF_PRICES, REF_DATE_MAP, GEMINI_COUNT
// REF_DATE_MAP 키: "{ticker}:{period}:{requestDate}" → actualDate
```

**클라이언트 한도:** `src/hooks/use-gemini-usage.ts` — localStorage `secretasset_gemini_usage`, 하루 15회

### 알림 API (#4.91)
- `POST|DELETE /api/push/subscribe` — body `{endpoint,p256dh,auth,topics,standalone:true}`(DELETE는 `{endpoint}`). body에 `cond:"daily"|"pm2"` 필수. topics는 `morning|kr|settle|tax`만 허용, 그 외 ID는 400·추가 필드 폐기. 검증 실패 400·키 미설정 503·IP 30/시간. Redis에는 endpoint 해시(HMAC) 키 + 암호화 블롭 + 종류 ID·cond·날짜만.
- `GET /api/push/cron` — 09시 KST Cron(`0 0 * * *`): 아침 시장 요약(월~금, 한국 휴장일 포함 — 직전 미국 장 종가 S&P 500·나스닥 + 오늘 환율, 국내 지수 없음 #241)·결산·세금, 09시 회차는 구독자별 1건으로 합침(결산>세금>아침). `GET /api/push/cron/kr` — 16시 KST Cron(`0 7 * * *`): 국내 장 마감(평일·국내 영업일). 둘 다 CRON_SECRET·운영 전용, KIS 일봉(09시 = 미국 지수 2개+환율, 16시 = 코스피·코스닥+환율 `X`/`FX@KRW`) 날짜 검증 통과 항목만, 응답은 건수·항목 상태만, 로그는 여기에 `subs=morning:n|kr:n`(그 회차 종류 구독 수) 추가(C96). 중단 스위치 = Vercel 대시보드 Cron Jobs Disable.
- `POST /api/push/test` — preview·로컬 전용(운영 404). 본인 구독 1건에 고정 샘플, 구독당 1분 1회·IP 10/시간.
- 환경 변수: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`·`VAPID_PRIVATE_KEY`·`VAPID_SUBJECT`·`PUSH_STORE_KEY`(base64 32바이트)·`CRON_SECRET`(운영).
**클라이언트 한도:** `src/hooks/use-gemini-usage.ts` — localStorage `secretasset_gemini_usage`, 하루 30회
