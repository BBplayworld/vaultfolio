export const STORAGE_KEY_PREFIXES = {
  profit: "secretasset_profit:",
  notice: "secretasset_notice_seen_",
} as const;

export const STORAGE_KEYS = {
  assetData:            "secretasset_asset_data",
  dailySnapshots:       "secretasset_daily_snapshots",
  monthlySnapshots:     "secretasset_monthly_snapshots",
  exchangeRate:         "secretasset_exchange_rate",
  exchangeSyncDate:     "secretasset_exchange_last_sync_date",
  collapsibleUsed:      "secretasset_collapsible_used",
  // 공지 열람 상태 — 단일 키(값 { id, seenAt, expiresAt }). 릴리스마다 이 한 키를 덮어써 항상 1개만 존재.
  noticeSeen:           "secretasset_notice_seen",
  geminiUsage:          "secretasset_gemini_usage",
  shareOwnerId:         "secretasset_share_owner_id",
  financeApiErrorCount: "secretasset_finance_api_error_count",
  stockMarkets:         "secretasset_stock_markets",
  exchangeHistory:      "secretasset_exchange_history",
  // 일별 스냅샷 장기 아카이브 (30일 롤링에서 밀려난 기록의 월 단위 압축 보관)
  dailyArchive:         "secretasset_daily_archive",
  // 마지막 스냅샷 저장일 (기기 로컬 전용 — "지난 접속 이후" 브리핑 기준일)
  lastVisitDate:        "secretasset_last_visit_date",
  // 백업 메타 단일 키 — 값 { lastBackupAt?: ISO, nudgeShownOn?: YYYY-MM-DD }. 기기 로컬 전용
  backup:               "secretasset_backup",
  nickname:             "secretasset_nickname",
  // 기간별 수익 종가 기준 옵션 ("sameBusinessDay" | "kstAccessDay")
  profitBasis:          "secretasset_profit_basis",
  // Tutorial step state — 단일 키, 값은 { "0":"done", "1":"skipped", ... } 형태의 JSON
  tutorialStatus:       "secretasset_tutorial_status",
  // 주식 탭 원/달러 표시 화폐 ("KRW" | "USD")
  stockDisplayCurrency: "secretasset_stock_display_currency",
  // 클라우드 동기화 상태 키
  syncState:            "secretasset_sync",
  // 홈 세금 안내 배너 닫기 메타 — 값 { dismissedMonth: "YYYY-MM" }(KST). 기기 로컬 전용(월 단위 재노출)
  taxNotice:            "secretasset_tax_notice",
  // 온보딩 마법사 진행 상태 (S-4.29) — tutorialStatus(스팟라이트 튜토리얼)와 값을 공유하면 안 되는
  // 별개 기능이라 별도 키. 기기 로컬 전용
  onboardingWizardStatus: "secretasset_onboarding_wizard_status",
  // 자산 최신화 상태 (S-4.30) — 카테고리별 마지막 갱신 시각 + 넛지 노출일. 기기 로컬 전용
  assetRefresh: "secretasset_asset_refresh",
  // 기능 방문 기록 + 팁 박스 dismiss 목록. 기기 로컬 전용, 서버 미전송(동의 UI 불필요 — 기존 로컬 전용 키들과 동일 원칙)
  featureUsage: "secretasset_feature_usage",
  // GA 계측 1회성 플래그 (S-4.28) — 값 { firstAssetSent?: true }. 기기 로컬 전용, 서버·sync payload 미포함
  gaFlags: "secretasset_ga_flags",
  // 실물 자산 배열(#58) — 의도적으로 `secretasset_` 접두를 쓰지 않는다(점 구분).
  // 구버전 clearAssetData(동기화 pull·가져오기마다 secretasset_* 삭제)와 접두 순회 정리에 걸리지 않아 롤백해도 보존된다.
  physicalAssets: "secretasset.physical_assets",
  // 주식 이름표·점검 기록(#239) — 실물과 같은 이유로 `secretasset_` 접두를 쓰지 않는다(점 구분).
  // 가져오기·동기화 pull의 clearAssetData에 걸리지 않고, 구버전으로 롤백해도 남는다. 읽기·쓰기는 lib/asset/stock-labels.ts
  stockLabels: "secretasset.stock_labels",
  // 현금 거래 분류 표시(#329 받은 배당 기록) — 이름표와 같은 이유로 점 구분. 값 { v:1, [현금 거래 id]: { kind, ticker?, stockName? } }.
  // 금액·날짜는 넣지 않는다(정본은 현금 거래). 읽기·쓰기는 lib/asset/cash-tx-tags.ts
  cashTxTags: "secretasset.cash_tx_tags",
  // 본 키를 전체 읽지 못할 때(#534 5.247) 원문 보관본 — 점 구분이라 clearAssetData의 `secretasset_` 접두 삭제에 걸리지 않고
  // 구버전 롤백에도 남는다. 값은 본 키 원문 그대로(손상 JSON 포함). 읽기·쓰기는 lib/asset/asset-pending.ts·asset-storage.ts. "모든 데이터 삭제"에서만 지운다
  assetDataUnreadable: "secretasset.asset_data_unreadable",
  // 교체·제거 직전 원문 롤링 보관(5.247 qa F1·R1) — { v:1, entries:[{ at, main, physical }] } 최근 3건. 본 키+실물 분리 키 원문. 점 구분(접두 삭제 밖), "모든 데이터 삭제"에서만 지운다
  assetDataArchive: "secretasset.asset_data_archive",
  // 종목 이야기 익명 식별(5.279 #616 1-b) — { v:1, seed:<기기 난수 32바이트 base64>, createdAt }. 첫 쓰기·댓글·신고 때만 만든다(읽기만 하면 0).
  // 점 구분이라 clearAssetData 접두 삭제·가져오기·동기화 pull·구버전 롤백에 걸리지 않는다. 백업·동기화·공유·보관에 싣지 않는다. "모든 데이터 삭제"에서만 지운다
  forumIdentity: "secretasset.forum_identity",
  // 이야기 홈 진입 UI 표식(5.280) — 값 "1". 소개 줄 닫음 / 이야기 첫 진입 후 아이콘 점 제거. 자산·식별 데이터 아님(기존 `story_rules_seen`과 같은 표식 종류). 기기 로컬 전용, 동기화·백업·공유에 싣지 않는다
  storyPromoSeen: "story_promo_seen",
  storyVisited: "story_visited",
} as const;

export const LEGACY_KEYS = {
  assetData:            "secretasset-asset-data",
  exchangeRate:         "exchange-rate-usd-krw",
  collapsibleUsed:      "stock-tab-collapsible-used",
  geminiUsage:          "secretasset-gemini-usage",
  financeApiErrorCount: "finance_api_error_count",
} as const;

// Tutorial status (Step 1~5 done/skipped/pending) — 단일 key·객체 값으로 통합
export type TutorialStepNum = 1 | 2 | 3 | 4 | 5;
export type TutorialStepStatus = "pending" | "done" | "skipped";
export type TutorialStatusMap = Record<TutorialStepNum, TutorialStepStatus>;

const TUTORIAL_DEFAULT: TutorialStatusMap = { 1: "pending", 2: "pending", 3: "pending", 4: "pending", 5: "pending" };

export function readTutorialStatus(): TutorialStatusMap {
  if (typeof window === "undefined") return { ...TUTORIAL_DEFAULT };
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.tutorialStatus);
    if (!raw) return { ...TUTORIAL_DEFAULT };
    const parsed = JSON.parse(raw) as Partial<Record<string, TutorialStepStatus>>;
    const result: TutorialStatusMap = { ...TUTORIAL_DEFAULT };
    for (const step of [1, 2, 3, 4, 5] as TutorialStepNum[]) {
      const v = parsed[String(step)];
      if (v === "done" || v === "skipped" || v === "pending") result[step] = v;
    }
    return result;
  } catch {
    return { ...TUTORIAL_DEFAULT };
  }
}

export function writeTutorialStatus(map: TutorialStatusMap): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEYS.tutorialStatus, JSON.stringify(map));
}

// 튜토리얼 전체 스킵 — done이 아닌 step만 skipped로 기록 후 store 재초기화
export function skipAllTutorialSteps(): void {
  if (typeof window === "undefined") return;
  const map = readTutorialStatus();
  for (const step of [1, 2, 3, 4, 5] as TutorialStepNum[]) {
    if (map[step] !== "done") map[step] = "skipped";
  }
  writeTutorialStatus(map);
}

import { runOneTimeMigrations } from "./one-time-migrations";

export function migrateStorageKeys(): void {
  if (typeof window === "undefined") return;
  const pairs: Array<[string, string]> = [
    [LEGACY_KEYS.assetData,            STORAGE_KEYS.assetData],
    [LEGACY_KEYS.exchangeRate,         STORAGE_KEYS.exchangeRate],
    [LEGACY_KEYS.collapsibleUsed,      STORAGE_KEYS.collapsibleUsed],
    [LEGACY_KEYS.geminiUsage,          STORAGE_KEYS.geminiUsage],
    [LEGACY_KEYS.financeApiErrorCount, STORAGE_KEYS.financeApiErrorCount],
  ];
  for (const [legacy, current] of pairs) {
    if (!localStorage.getItem(current)) {
      const old = localStorage.getItem(legacy);
      if (old) {
        localStorage.setItem(current, old);
        localStorage.removeItem(legacy);
      }
    }
  }

  // profit: prefix 레거시 캐시 키 일괄 제거 (secretasset_profit: 으로 교체됨)
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith("profit:") && !key.startsWith(STORAGE_KEY_PREFIXES.profit)) {
      localStorage.removeItem(key);
    }
  }

  // 메뉴-앱가이드 보기 기능 변경으로 더 이상 사용하지 않는 키 제거
  localStorage.removeItem("secretasset_guide_dismissed");
  localStorage.removeItem("secretasset-guide-dismissed");

  cleanExpiredNoticeKeys();
  runOneTimeMigrations();
}

// 새 소식 읽음 기록 읽기(#159) — 키 `secretasset_notice_seen` 값 { id, seenAt, expiresAt }.
// 만료·id 비문자열·해석 불가 id·깨진 값은 "기록 없음"(null). seenAt이 숫자가 아니면 0(7일 간격 충족으로 취급).
export interface NoticeSeenRecord { id: string; seenAt: number }
export function readNoticeSeen(): NoticeSeenRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.noticeSeen);
    if (!raw) return null;
    const val = JSON.parse(raw);
    if (val?.expiresAt && val.expiresAt <= Date.now()) return null;
    if (typeof val?.id !== "string" || !/^\d{8}(-\d{2})?$/.test(val.id)) return null;
    return { id: val.id, seenAt: typeof val.seenAt === "number" ? val.seenAt : 0 };
  } catch {
    return null;
  }
}

// 새 소식 읽음 기록 — 단일 키를 덮어써 항상 1개만 유지(id = 마지막으로 읽은 새 소식 id).
export function markNoticeSeen(id: string, expiresAt: number): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEYS.noticeSeen, JSON.stringify({ id, seenAt: Date.now(), expiresAt }));
  } catch { /* ignore */ }
}

// 공지 키 정리(init) — 단일 키(secretasset_notice_seen)만 남긴다. 단일 키가 만료면 제거, 레거시 per-id 키는 만료된 것만 제거.
export function cleanExpiredNoticeKeys(): void {
  if (typeof window === "undefined") return;
  const legacyPrefix = STORAGE_KEY_PREFIXES.notice; // "secretasset_notice_seen_" (접미 _ → 단일 키는 안 걸림)
  const now = Date.now();

  // 단일 키 만료 정리
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.noticeSeen);
    if (raw) {
      const val = JSON.parse(raw);
      if (val?.expiresAt && val.expiresAt <= now) localStorage.removeItem(STORAGE_KEYS.noticeSeen);
    }
  } catch { localStorage.removeItem(STORAGE_KEYS.noticeSeen); }

  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(legacyPrefix)) continue;
    try {
      const val = JSON.parse(localStorage.getItem(key) ?? "{}");
      if (val?.expiresAt && val.expiresAt <= now) localStorage.removeItem(key);
    } catch { localStorage.removeItem(key); }
  }
}
