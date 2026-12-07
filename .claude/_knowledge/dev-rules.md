# 개발 규칙 & 패턴

> 마지막 업데이트: 2026-07-23 (재사용 우선 체크리스트 신설)

## 재사용 우선 체크리스트 (강제 — 모든 신규·수정 구현)

> **기존 구현 방식이 이후 모든 작업의 기본 방향.** 신규 구현의 목표는 "새로 만들기"가 아니라 **기존 자산 재사용으로 작업 최소화**다. `CLAUDE.md` 최상위 재사용 정책의 실행 절차 단일 출처.

**구현 전 게이트** (신규 파일 생성·기능 추가 전 반드시 통과):
1. **검색했는가** — 만들려는 것과 같은 역할의 기존 컴포넌트/유틸/패턴을 아래 카탈로그 + `Grep`으로 찾았는가.
2. **재사용 가능한가** — 가능하면 재사용(그대로·래핑·파라미터화). 불가하면 **왜 불가한지 한 줄**로 남긴다.
3. **신규 생성이면** — 공용 자산(2곳 이상에서 쓰일 수 있는가)? 공용이면 **카탈로그 등록 대상**(아래 등록 규약).

> src/ 하위 신규 파일을 `Write`할 때 비차단 PreToolUse 훅(`.claude/hooks/reuse-reminder.mjs`)이 이 게이트를 상기시킨다.

**신규 파일 위치 — 도메인 디렉토리 필수 (강제):**
`src/lib/` 하위 신규 파일은 반드시 기존 도메인 하위 디렉토리([architecture.md](./architecture.md) 트리 참조: `asset/`·`finance/`·`trade/`·`realestate/`·`cloud-sync/`·`pwa/`·`report/`·`xray/`) 중 역할이 맞는 곳에 추가한다. `lib/` 최상위에 flat하게 새로 추가하는 것은 **금지** — 어느 도메인에도 속하지 않는 순수 범용 유틸(`number-utils.ts`·`utils.ts`류)일 때만 예외이며, 이 경우도 왜 특정 도메인에 속하지 않는지 한 줄 근거를 남긴다. 기존 도메인 중 맞는 곳이 없으면(2곳 이상에서 쓰일 신규 도메인) 새 하위 디렉토리를 만들고 architecture.md 트리에 등록한다. 같은 원칙이 `src/app/(main)/_components/` 등 이미 화면/도메인별로 나뉜 다른 디렉토리에도 적용된다 — 신규 파일은 flat 추가가 아니라 해당 화면/도메인 하위 디렉토리로.

**검색 위치 표** (무엇을 찾을 때 어느 문서를):

| 찾는 것 | 문서 |
| --- | --- |
| 공용 UI 컴포넌트·폼·차트 | [components.md](./components.md) |
| 색·간격·반경·컴포넌트/모션 규약·정보설계 | [design-system.md](./design-system.md) |
| 유틸 함수·Context·Store 시그니처 | [state-and-utils.md](./state-and-utils.md) |
| 코드 패턴·주의사항(통화·캐시키·필터 등) | [dev-rules.md](./dev-rules.md) (본 문서 아래) |
| 기존 기능 현행 사양 | [qa-full-test-plan.md](./qa-full-test-plan.md) `F-*` |

**"새로 만들기 전에 확인" — 중복 다발 지점** (아래는 신규 작성 금지, 기존 것 재사용):
- 포맷·통화 함수 → `formatPriceByMode`·`formatShortCurrency`·`formatCurrencyDisplay`·`getMultiplier` 재사용.
- 카드·셀렉터·힌트 → `InlineSelector`(size sm/md/lg)·`kpi-card`·`InfoHint`·`prompt-preview-dialog` 재사용.
- 시세 fetch → `fetchProfitRef` 재사용, tickerList는 항상 `.sort()`(캐시 키 일관성).
- 색·간격 → 하드코딩 금지, `ASSET_THEME.*`·design-system 토큰.
- 저장 키 → 신규 문자열 금지, `STORAGE_KEYS.*`(`src/lib/local-storage.ts`) 경유.
- 손익 색 → `getProfitLossColor`(상승 빨강/하락 파랑) 재사용.

**신규 공용 자산 등록 규약** (등록 없는 신규 공용 자산 금지):
- 공용 컴포넌트 → `components.md` 해당 그룹에 1줄(경로·역할·핵심 props).
- 유틸/Context/Store → `state-and-utils.md`에 시그니처.
- 새 색·간격·컴포넌트/모션 패턴 → `design-system.md` 관련 §.
- 등록 시점은 CLAUDE.md **"KB 문서 갱신은 배치로"** 규칙을 따른다 — 작업마다 즉시 등록하지 않고, 최종 push 직전 `/qa-full-test` Phase 4에서 세션 누적분을 한 번에 등록한다(등록 누락 상태로 push하는 것만 금지).

---

## 자산 상세탭 공통 적용 판단 체크리스트 (강제 — 5탭 중 1개라도 수정 시)

> 상세탭(`stock-tab.tsx`/`crypto-tab.tsx`/`cash-tab.tsx`/`real-estate-tab.tsx`/`loan-tab.tsx`)은 하나만 고치고 끝내면 안 된다. 수정 범위를 아래 기준으로 먼저 분류하고, 해당하는 다른 탭도 같은 작업 단위에서 함께 고친다.

1. **하위 항목(증권사·거래소) 관련 수정인가?**
   → 주식(`SubStockCard`/`StockCard`의 `hasSubItems` 분기)과 암호화폐(`SubCryptoCard`/`CryptoCard`의 `hasSubItems` 분기)가 유일하게 하위 항목을 갖는 자산 쌍이다. 둘 중 하나를 고치면 **반드시 다른 하나도 동일 조건·동일 규칙으로 함께 수정**한다(예: 거래입력 노출 조건, 병합 대표 id 편집 disabled 조건, 나누기/그룹핑 로직).
2. **그 외(카드 헤더·거래입력 행·수정/삭제 액션·펼침 레이아웃 등) 공통 처리 수정인가?**
   → 5개 자산(현금·암호화폐·주식·부동산·대출) 전체에 동일하게 적용해야 하는지 판단한다. `ASSET_THEME` 토큰·카드 위계(`Card>CardHeader>CardContent`)·액션 버튼 배치 등은 5탭 통일이 원칙([qa-full-test-plan.md](./qa-full-test-plan.md) F-ASSET 참조)이므로, 한 탭에서만 스타일/동작을 바꾸면 나머지 탭도 함께 갱신한다. 자산 고유 특성(주식의 스크린샷 모드, 대출의 완납 리스트 등)은 예외로 남긴다.
3. 위 두 축 중 하나라도 걸리면 **해당 탭들을 같은 커밋/작업 단위에서 함께 수정**하고, 필요 시 `qa-full-test-plan.md` F-* 항목도 같이 갱신한다.

---

## 주식 계산·집계는 항상 종목(티커) 기준 종합이 기본 (강제)

> 배경: S-4.31 연말 절세 시뮬레이션이 `assetData.stocks`를 증권사별 개별 행 그대로 순회해, 동일 종목을 여러 증권사에 나눠 보유하면 종목마다 별개 세액을 계산하는 오류가 있었다. 실제 세법(양도소득세 등)은 증권사가 아니라 **종목 단위**로 손익을 합산해 판정한다.

- 주식 관련 신규 기능(집계·계산·리포트 등)을 구현할 때, **명시적으로 "증권사별로 보여줘/계산해줘"라는 요청이 없는 한 항상 티커 기준으로 종합한 값을 사용**한다. 증권사별로 쪼개진 개별 `Stock` 로우를 그대로 순회해 종목별 결과를 내는 구현은 기본값으로 금지.
- 재사용: `asset-detail-tabs.tsx`의 `groupStocksByTicker`(티커 기준 그룹핑) + `mergeStockGroup`(그룹 합산 대표 `Stock` 생성 — 수량 합산, 평단·매입환율은 수량 가중평균)이 상세 > 주식 탭 "전체" 카테고리 뷰가 쓰는 표준 패턴이다. **컴포넌트 파일에서 호출하는 코드는 이 두 함수를 그대로 재사용**한다.
- `src/lib/`(컴포넌트에 의존하면 안 되는 계층)에서 동일 종합이 필요하면 `asset-detail-tabs.tsx`를 import하지 말고 — 이 파일은 `src/app/(main)/_components/` 아래 컴포넌트 파일이라 `lib`가 역참조하면 계층 위반이다 — `tax-utils.ts`의 `groupForeignStocksByTicker`처럼 **동일 로직(티커 그룹핑 + 수량 가중평균 병합)을 그 파일 안에 동형으로 둔다**. 새로 이런 함수를 또 만들게 되면 셋 이상 반복되는 시점에 공용 위치(예: `src/lib/asset/stock-grouping.ts`)로 승격을 검토한다.
- 판단 기준: 화면에 "종목 카드가 몇 개 보이는가"가 아니라 "세액·손익·통계 계산의 단위가 무엇인가"다. 리스트 UI는 증권사별 하위 카드(`SubStockCard`)를 유지해도 되지만, 그 위의 종합 계산(세금·총손익 등)은 항상 티커 단위여야 한다.

---

## 공지·팁 콘텐츠 작성 3원칙 (강제 — `config/whats-new.ts`·`feature-tip-box.tsx` 등 사용자 대상 안내 문구 전부)

> 배경: S-4.32 홈 "기능 활용 팁" 박스 도입 시 정립. 새 소식(`config/whats-new.ts`, 구 공지사항 대체)에도 동일하게 소급 적용되는 규칙이다.

1. **기능 위치·이동 경로 명시**: "어디서 확인하는지"를 문구에 텍스트로 짚고(예: "세금 관리에서", "상세 탭의 주식에서"), 클릭 시 실제로 그 위치로 이동해야 한다. 이동이 불가능한 안내(단순 팝업)는 피하고, 가능하면 항상 클릭 → 해당 기능 직행으로 연결한다.
2. **필요시 SVG(아이콘)로 인지성 극대화**: 텍스트만 나열하지 않고 `lucide-react` 아이콘으로 한눈에 성격(TIP/신규/세금 등)을 구분한다.
3. **핵심 위주의 간결함**: 스크롤 없이 한 번에 훑히는 분량을 넘기지 않는다. 한 문장 요약 + 필요한 최소 부연 정도로 제한하고, 조건·예외를 나열하는 긴 설명은 상세 페이지로 미룬다.

---

## 코드 패턴

### 새 자산 타입 추가 체크리스트
1. `src/types/asset.ts` — Zod 스키마 + TS 타입
2. `src/lib/asset/asset-storage.ts` — 저장/로드 로직
3. `src/contexts/asset-data-context.tsx` — CRUD 함수
4. `src/app/(main)/_components/forms/asset-update/input/xxx-input.tsx` — 입력 폼
5. `src/app/(main)/_components/layout/navigation/asset-page-tabs.tsx` — 탭 등록
6. `src/config/asset-options.ts` — 카테고리 옵션 (필요 시)

### CRUD 반환 패턴
```typescript
// 모든 add/update/delete → boolean 반환
const success = addStock(data);
if (success) toast.success("..."); else toast.error("...");
```

### 클라우드 동기화 push = 사용자 편집 신호 (강제, 2026-10)
- 자산 사용자 편집은 `saveData` 경유가 원칙. 스키마 우회(`saveAssetDataRaw`)·파일 가져오기·공유 반영처럼 `saveData`를 안 거치면 **반드시 `notifyAssetUserEdit()`** 호출 — 자동 push 트리거가 이 신호(+닉네임)뿐이라 누락 시 다른 기기로 동기화되지 않는다.
- 시세·스냅샷·부동산 추정 등 파생 갱신은 `saveAssetData` 직접 호출(신호 없음) 유지. 파생값 비교 트리거 재도입 금지(R14).

### 통화 표시 패턴
```typescript
const formatCurrencyDisplay = (value: number, currency = "KRW") => {
  if (currency === "USD") return `$${value.toLocaleString(...)}`;
  if (currency === "JPY") return `¥${value.toLocaleString(...)}`;
  return formatCurrency(value);  // 원화
};
const getMultiplier = (currency?: string) =>
  currency === "USD" ? exchangeRates.USD :
  currency === "JPY" ? exchangeRates.JPY / 100 : 1;  // JPY는 100엔 기준
```

### 수익률 표시 패턴 (금액과 분리된 독립 줄)
```tsx
<div className="flex flex-col items-end gap-0.5">
  <span className="text-xs text-muted-foreground">평가손익</span>
  <span className={`text-medium font-bold ${getProfitLossColor(profit)}`}>{formatCurrencyDisplay(profit)}</span>
  <span className={`text-xs font-semibold ${getProfitLossColor(profit)}`}>({rate >= 0 ? "+" : ""}{rate.toFixed(2)}%)</span>
</div>
```

### qa 고정 셀렉터 `data-testid` (#4.34 신설 관행)

preview 무인 점검(Playwright)용. 이슈 ui.md에 목록을 정의하고 그대로 붙인다. 해당 상태가 아니면 요소 자체를 렌더하지 않는다(숨김 금지). 합계 검사가 필요한 금액은 `data-value`에 원 단위 정수 병기. `InlineSelector` 항목은 `options[].testId`, `KpiCard`는 감싸는 `div`에 붙인다(컴포넌트 무수정).

### 저장 포맷 하위호환 영구 원칙 (강제, 대표 결정 C218 · #534 5.247)
- **구버전 코드가 새 데이터를 읽을 수 있어야 한다.** 기존 저장 키의 스키마·형태는 바꾸지 않고, 새 정보는 **새 키(점 구분 `secretasset.*`)만 추가**한다(구버전은 무시하고 `clearAssetData` 접두 삭제에도 안 걸린다). 새 필드는 읽는 쪽이 optional로 받고 쓰는 쪽이 없을 때도 구버전이 저장·읽기에 성공해야 한다
- **zod 저장 스키마를 엄격하게 바꾸지 않는다**(`int()`·`max()`·`positive()`·enum 축소 금지, C217). 입력 검증은 폼층(`*InputSchema`·`guardNumberInput`)에서만. 엄격 위반 데이터는 `asset-pending.ts`가 보류로 보관할 뿐 지우지 않는다
- 본 키(`secretasset_asset_data`) 읽기·쓰기·파생 기록·고아 탐지·가져오기 경로를 추가·수정하면 `asset-pending.ts`의 보류·읽기 전용을 거치고 '존재' 판정에 `getHeldIds`를 포함한다. 쓰기는 `commitMainKey` 한 곳(G1 grep 테스트). 구버전 코드↔신데이터 호환 테스트는 `__tests__/fixtures/frozen-schema-5160`의 동결 사본을 쓴다
- 머지 뒤 revert는 #534 보호 코드(5.247) 아래로 내려가지 않는다(롤백 하한선)
- **로컬 데이터를 덮어쓰는 새 경로(pull·가져오기·공유·마이그레이션·다른 탭 저장)를 추가하면** `preserveLocalRawBeforeReplace(kind)` 선행(보관 실패 시 덮어쓰지 않음), 보관 정책(risk 고정/routine 1칸)·`shrinkArchive` 순서를 따른다. 본 키를 쓰는 상태 로드 지점은 `markMainSeen()`

### localStorage 직접 접근 패턴
```typescript
import { STORAGE_KEYS } from "@/lib/local-storage";
localStorage.getItem(STORAGE_KEYS.assetData)
```

### tickerList 캐시 키 일관성 (필수)
`fetchProfitRef` 호출자(profit-chart, stock-tab, asset-data-context의 saveSnapshots)는 **반드시 동일한 tickerList**를 생성해야 한다.

```typescript
// ✅ 올바른 패턴
const tickerList = Array.from(
  new Set(stocks.map(normalizeTicker).filter(Boolean))
).sort().join(",");

// ❌ 정렬 누락 → 캐시 키 분기 → 중복 fetch (3회+ 회귀 발생)
const tickerList = stocks.map(normalizeTicker).filter(Boolean).join(",");
```

### 비활성 종목 필터링 패턴
```typescript
// 자산 평가/원가/환차익/count: delisted 제외
data.stocks.filter(s => s.inactiveStatus !== "delisted")

// 가격 갱신: halted는 currentPrice 유지
const isHalted = result.inactiveStatus === "halted";
currentPrice: isHalted ? stock.currentPrice : result.price
```

---

## 스타일 규칙

### Tailwind CSS v4
- `tailwind.config` 없음 — `globals.css`의 `@theme` 블록으로 설정
- 커스텀 breakpoint: `--breakpoint-3xl: 1680px` (별도 `@theme {}` 블록, inline과 분리)

### 반응형 패턴
- 모바일 우선, `sm:` = 640px 이상
- 구분자 `|`: `hidden sm:inline`으로 모바일 숨김
- 색상: `ASSET_THEME.*` 상수 사용 (직접 클래스 하드코딩 지양)

---

## 1회성 마이그레이션 추가 방법
1. `src/lib/one-time-migrations.ts`의 `MIGRATIONS`에 `{ id, run }` 추가
2. id는 한 번 정해진 후 변경 금지 (변경하면 다시 실행됨)
3. 매 진입 시 done 체크 → 미실행 항목만 실행. 실패 시에도 done 기록 (재시도 방지)
4. 실행 시점: `migrateStorageKeys()` 내부에서 자동 호출

---

## 주의사항

### localStorage
- 모든 자산 데이터는 localStorage에만 존재 → 저장 실패 시 `false` 반환 + toast 알림
- 키는 반드시 `STORAGE_KEYS.*` 상수 사용 (`src/lib/local-storage.ts`)

### 해외주식
- `allowDecimals={true}`, `maxDecimals={2}` — 소수점 2자리
- JPY 환율은 100엔 기준 → 계산 시 `/100`

### 주식 티커 검증
- domestic: `/^\d{6}(:XKRX|:XKOS)?$/`, foreign: `/^[A-Z0-9.]+$/`

### API 에러 처리
```typescript
// 500 에러 연속 3회 → API 조회 비활성화
const errorCount = parseInt(localStorage.getItem(STORAGE_KEYS.financeApiErrorCount) || "0");
if (errorCount >= 3) { /* 조회 비활성화 */ }
// 성공 시: localStorage.removeItem(STORAGE_KEYS.financeApiErrorCount)
```

### 항목 표시 조건
- 목록 렌더링 시 `length > 0` 사용. `> 1` 절대 사용 금지 (단일 항목도 표시해야 함)

### 점진 로드 패턴 (fetchProfitRef)
- 배치 콜백(`onProgress`)으로 부분 결과 즉시 노출
- `onComplete(fromCache)` — `fromCache=true`이면 사용자 인지 액션 없음 → toast 생략
- AbortSignal로 cleanup. 단, 동일 키 재실행 시 abort 안 함 (의존성 흔들림 보존)
