"use client";

import { STOCK_BATCH_DELAY_MS, cryptoJitterMs } from "@/lib/finance/price-sync-timing";
import { SHARE_UNDO_TOAST_ID, STALE_EXEMPT_TOAST_IDS, hasActionToast } from "@/lib/toast-ids";
import { isValidFxRate, isValidExchangeResponse } from "@/lib/finance/fx-guard";
import { createContext, useContext, useState, useCallback, useEffect, useRef, ReactNode } from "react";
import { AssetData, RealEstate, PhysicalAsset, Stock, Crypto, Cash, Loan, YearlyNetAsset, AssetSummary, DailyAssetSnapshot, MonthlyAssetSnapshot, AssetSnapshots, SnapshotGrade, Transaction, CashTransaction, LoanTransaction, CryptoTransaction } from "@/types/asset";
import { archiveExpiredDaily } from "@/lib/asset/snapshot-archive";
import { getAssetData, hasAnyAssets, clearPhysicalAssets, saveAssetData, allowEmptyPush, collectAssetIds, shouldSkipSnapshotWrites, preserveLocalRawBeforeReplace, readArchivedRaw, setItemRelievingArchive, markMainSeen, STORAGE_KEYS, migrateStorageKeys, parseShareToken } from "@/lib/asset/asset-storage";
import { clearCashTxTags, putDividendTag, removeCashTxTags, type CashTxDividendInput } from "@/lib/asset/cash-tx-tags";
import { skipAllTutorialSteps } from "@/lib/local-storage";
import { pinMismatchGoesInvalid } from "@/lib/share-pin-retry";
import { tutorialStore } from "@/stores/tutorial/tutorial-store";
import { normalizeTicker, resolveStockName, type StockClassificationPatch } from "@/lib/finance/finance-service";
import { upsertClassifications } from "@/lib/xray/classification-store";
import { getStockCacheSlot } from "@/lib/finance/stock-cache-slot";
import { getCoinCacheSlot } from "@/lib/finance/coin-cache-slot";
import { EMPTY_PRICE_ATTEMPTS, currentPriceSlots, failedPriceTickers, hasResyncWork, isPriceAsOfTarget, planPriceResync, type PriceAttempts } from "@/lib/finance/price-freshness";
import { usePriceSyncStatusStore } from "@/stores/price-sync-status-store";
import { createSingleFlight, onPageResume } from "@/lib/pwa/page-resume";
import { todayKst } from "@/lib/tax-utils";
import { buildLinksBatch, buildLinkWithSupply, type RepayChoice, type SupplyChoice } from "@/lib/trade/flow-record";
import { cryptoLinkTrade, findLinkedRecord, isLinkDateAllowed, isLinkedRecordHeld, removeLink, stockLinkTrade, type LinkChoice } from "@/lib/trade/linked-record";
import { pruneTransactions } from "@/lib/trade/trade-utils";
import { pruneCashTransactions } from "@/lib/trade/cash-tx-utils";
import { pruneLoanTransactions } from "@/lib/trade/loan-tx-utils";
import { persistNickname, NICKNAME_EVENT } from "@/hooks/use-nickname";
import { fetchProfitRef, SNAPSHOT_PROFIT_BATCH_DELAY_MS, recordTodayExchangeRate, mergeExchangeHistory, type ProfitBasis } from "@/lib/finance/profit-utils";
import { prunePeriodProfitCache } from "@/lib/finance/profit-cache-cleanup";
import { isBackgroundWorkBlocked } from "@/lib/pwa/background-gate";
import { isTrialMode } from "@/lib/trial/trial-mode";
import { isPreviewEnv } from "@/lib/cloud-sync/config";
import { isPwaLocked } from "@/lib/pwa/app-lock";
import { isStandaloneDisplay } from "@/lib/pwa/detect-browser";
import { decideShareEntry } from "@/lib/share-entry";
import { requestImport } from "@/stores/import-confirm-store";
import { useProfitBasisStore } from "@/stores/profit-basis-store";
import type { ProfitRefResponse } from "@/app/api/finance/profit/route";
import { toast } from "sonner";
import { saveAssetDataNotify } from "@/lib/asset/save-failure";
import { usePreserveFailedStore } from "@/stores/preserve-failed-store";
import { applyPricePatches, buildCryptoPricePatches, buildStockPricePatches, cryptoKeyOf, stockKeyOf, type StockQuote } from "@/lib/asset/price-patch";
import { persistThemeModeCookie, updateThemeMode } from "@/lib/theme-utils";
import { usePreferencesStore } from "@/stores/preferences/preferences-provider";

// 사용자가 명시적으로 저장한 편집(add/update/delete = saveData 경로) 알림 이벤트.
// 시세·스냅샷 자동 갱신은 saveAssetData를 직접 호출하므로 이 이벤트가 발생하지 않는다.
// 클라우드 동기화는 **이 신호(와 닉네임 변경)만** push 트리거로 본다 — 파생 변경은 push하지 않는다.
// 따라서 사용자 편집은 반드시 saveData를 경유하거나, 우회 저장(saveAssetDataRaw·가져오기·공유 반영)이면
// notifyAssetUserEdit()를 호출해야 한다. 누락하면 그 편집이 다른 기기로 동기화되지 않는다.
export const ASSET_USER_EDIT_EVENT = "secretasset-asset-user-edit";

// 편집 후 오늘 일별 행 재계산 대기 — 동기화 자동 push 디바운스(AUTO_PUSH_DEBOUNCE_MS=2500)보다 짧아야 같은 push에 실린다
export const SNAPSHOT_REFRESH_DEBOUNCE_MS = 800;

export function notifyAssetUserEdit(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(ASSET_USER_EDIT_EVENT));
}

// 일별·월별 스냅샷 한 행의 값 계산 — saveSnapshots와 편집 시 재계산(#252)이 같은 수식을 공유
export function computeSnapshotRow(
  data: AssetData,
  rates: { USD: number; JPY: number },
  refMap: ProfitRefResponse,
) {
  // 종가 기준 주식가치: ref 종가 없는 종목은 실시간 currentPrice로 폴백
  const closePriceOf = (s: Stock): number => {
    const t = normalizeTicker(s);
    const entry = t ? refMap[t] : null;
    return entry?.refPrice ?? s.currentPrice;
  };
  const nab = computeNetAsset(data, rates, closePriceOf);
  const { financialAsset, netAsset } = nab;

  // v2 파생 정보(성적표·원인분해 델타용) — 스냅샷 시점 박제
  const cost = computeAssetCost(data, rates);
  // 통화별 외화노출 기준액(KRW 환산) — 환율효과 분리용
  const fxBase = { USD: 0, JPY: 0 };
  for (const s of data.stocks) {
    if (s.inactiveStatus === "delisted") continue;
    if (s.currency === "USD") fxBase.USD += s.quantity * closePriceOf(s) * rates.USD;
    else if (s.currency === "JPY") fxBase.JPY += s.quantity * closePriceOf(s) * (rates.JPY / 100);
  }
  for (const c of data.cash ?? []) {
    if (c.currency === "USD") fxBase.USD += c.balance * rates.USD;
    else if (c.currency === "JPY") fxBase.JPY += c.balance * (rates.JPY / 100);
  }
  const enrich = {
    breakdown: {
      realEstate: nab.realEstateValue,
      stocks: nab.stockValue,
      crypto: nab.cryptoValue,
      cash: nab.cashValue,
      loans: nab.loanBalance,
      tenantDeposit: nab.tenantDepositTotal,
      physical: nab.physicalValue, // 0이어도 기록 — 필드 없는 스냅샷(구버전 기기)과 구분(mergeMonthlySnapshots)
    },
    fx: { USD: rates.USD, JPY: rates.JPY },
    fxBase,
    cost: {
      total: cost.realEstateCost + cost.physicalCost + cost.stockCost + cost.cryptoCost + nab.cashValue,
      stock: cost.stockCost,
      crypto: cost.cryptoCost,
      realEstate: cost.realEstateCost,
      physical: cost.physicalCost,
    },
  };
  return { netAsset, financialAsset, enrich };
}

// 편집 직후 오늘(평일) 일별 행 1줄만 다시 계산해 쓴다(#252) — 다음 날 Hero가 '등록 전' 행을 시작점으로 삼아
// 같은 원인을 한 번 더 보여 주던 문제 해소. 월·연 행·lastVisitDate·assetData·네트워크는 건드리지 않는다.
// 일요일은 제외(일요일 Hero 시작점이 토요일 행이라 갱신하면 그날 등록이 Hero에서 사라진다).
// 계산을 모두 끝낸 뒤 한 번만 쓰고, 어떤 예외든 기존 행을 그대로 둔다. 쓰기 성공 여부 반환.
export function refreshTodayDailyRow(
  data: AssetData,
  rates: { USD: number; JPY: number },
  refMap: ProfitRefResponse,
  todayStr: string,
): boolean {
  try {
    if (shouldSkipSnapshotWrites()) return false; // 보류·읽기 전용 상태에서는 부분 합계를 기록하지 않는다(#534 G3)
    if (new Date(`${todayStr}T00:00:00Z`).getUTCDay() === 0) return false;
    const raw = localStorage.getItem(STORAGE_KEYS.dailySnapshots);
    if (!raw) return false;
    const all: DailyAssetSnapshot[] = JSON.parse(raw);
    if (!Array.isArray(all)) return false;
    const idx = all.findIndex(s => s.date === todayStr);
    if (idx < 0) return false;
    const prev = all[idx];
    const { netAsset, financialAsset, enrich } = computeSnapshotRow(data, rates, refMap);
    const row: DailyAssetSnapshot = { date: todayStr, netAsset, financialAsset, ...enrich, ...(prev.grade ? { grade: prev.grade } : {}) };
    const next = all.map((s, i) => (i === idx ? row : s));
    setItemRelievingArchive(STORAGE_KEYS.dailySnapshots, JSON.stringify(next));
    return true;
  } catch (e) {
    console.error("[Snapshot] 오늘 행 재계산 실패", e);
    return false;
  }
}

// 편집 신호 디바운서 — 마지막 신호 후 ms 뒤 1회 실행, dispose 시 대기 취소(타이머 누수 0)
export function createEditDebouncer(ms: number, run: () => void) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return {
    onEdit: () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { timer = null; run(); }, ms);
    },
    dispose: () => { if (timer) clearTimeout(timer); timer = null; },
  };
}

// 재계산 조건 판정 + 실행 — 이번 세션에서 오늘 saveSnapshots 성공(last.date=오늘)이고 차단(복원·앱 잠금·데모·preview) 아님
export function tryRefreshTodayRow(o: {
  last: { date: string; refMap: ProfitRefResponse } | null;
  blocked: boolean;
  todayStr: string;
  data: AssetData;
  rates: { USD: number; JPY: number };
}): boolean {
  if (!o.last || o.blocked || o.last.date !== o.todayStr) return false;
  return refreshTodayDailyRow(o.data, o.rates, o.last.refMap, o.todayStr);
}

// 편집 직후 이번 달 월 행 1줄만 다시 계산해 쓴다(#550) — 말일에 고친 값이 다음 달·다음 해 결산 끝값으로 남게 한다.
// 이번 달 행이 없으면 만들지 않는다(정본은 진입 저장). 행 모양은 진입 저장과 같다(netAsset·financialAsset·enrich·date, grade 보존).
// 30일 롤링·13개월 정리·네트워크는 건드리지 않는다. 어떤 예외든 기존 행을 그대로 둔다. 쓴 순자산 또는 null 반환.
export function refreshCurrentMonthRow(
  data: AssetData,
  rates: { USD: number; JPY: number },
  refMap: ProfitRefResponse,
  todayStr: string,
): number | null {
  try {
    if (shouldSkipSnapshotWrites()) return null;
    const raw = localStorage.getItem(STORAGE_KEYS.monthlySnapshots);
    if (!raw) return null;
    const all: MonthlyAssetSnapshot[] = JSON.parse(raw);
    if (!Array.isArray(all)) return null;
    const month = todayStr.substring(0, 7);
    const idx = all.findIndex(s => s.month === month);
    if (idx < 0) return null;
    const prev = all[idx];
    const { netAsset, financialAsset, enrich } = computeSnapshotRow(data, rates, refMap);
    const row: MonthlyAssetSnapshot = { month, netAsset, financialAsset, ...enrich, date: todayStr, ...(prev.grade ? { grade: prev.grade } : {}) };
    setItemRelievingArchive(STORAGE_KEYS.monthlySnapshots, JSON.stringify(all.map((s, i) => (i === idx ? row : s))));
    return netAsset;
  } catch (e) {
    console.error("[Snapshot] 이번 달 행 재계산 실패", e);
    return null;
  }
}

// 올해 년도별 항목이 '자동'이고 값이 다를 때만 순자산을 바꾼 새 배열(#550). 수동 정정·항목 없음·같은 값이면 null(저장 0)
export function withCurrentYearAuto(yearly: YearlyNetAsset[], year: number, netAsset: number): YearlyNetAsset[] | null {
  const cur = yearly.find(y => y.year === year);
  if (!cur || cur.note !== "자동" || cur.netAsset === netAsset) return null;
  return yearly.map(y => (y.year === year ? { ...y, netAsset } : y));
}

// 편집 디바운스 1회의 기록 갱신(#252·#550·#557) — 오늘 일별 행이 갱신됐을 때만 이번 달 월 행을 쓴다(같은 차단 조건: 같은 날·잠금/체험/preview 아님).
// 일요일은 일별 행을 건드리지 않고(토요일자 행, 그날 등록이 Hero에서 사라지는 것 방지) **월 행·올해 '자동' 항목만** 갱신한다 —
// 말일이 일요일이어도 그날 편집값이 다음 달·다음 해 결산 끝값에 남는다. 월요일 Hero 중복은 asset-report 일요일자 월 행 시작일 보정이 막는다.
// monthNetAsset이 null이 아니면 호출부가 올해 '자동' 항목을 맞춘다. 일요일은 daily=false여도 monthNetAsset으로 쓰기 여부를 판단한다
export function refreshAfterEdit(o: Parameters<typeof tryRefreshTodayRow>[0]): { daily: boolean; monthNetAsset: number | null } {
  const daily = tryRefreshTodayRow(o);
  if (!o.last || o.blocked || o.last.date !== o.todayStr) return { daily, monthNetAsset: null };
  if (!daily && !isSundayDateStr(o.todayStr)) return { daily, monthNetAsset: null };
  return { daily, monthNetAsset: refreshCurrentMonthRow(o.data, o.rates, o.last.refMap, o.todayStr) };
}

// '시세가 이미 최신이에요' 알림 조건(#552) — 티커 있는 주식이 하나도 없으면 받은 시세가 없으므로 알리지 않는다(시세 받기 절차는 그대로)
export function shouldNotifyStockUpToDate(data: AssetData, silent: boolean): boolean {
  return !silent && data.stocks.some(s => !!normalizeTicker(s));
}

// 토스트가 일정 시간 이상 노출 중일 경우 자동으로 닫히도록 타임스탬프 추적
let lastToastAt = 0;
const TOAST_STALE_MS = 4_000;

const dismissStaleToasts = () => {
  const now = Date.now();
  if (lastToastAt > 0 && now - lastToastAt > TOAST_STALE_MS) {
    // 동기화 덮임 토스트(#84)·복원/공유 되돌리기·보관 알림은 노출 시간이 사양 — 전체 닫기에서 제외
    for (const t of toast.getToasts()) {
      const id = (t as { id?: string | number }).id;
      if (id === undefined || !STALE_EXEMPT_TOAST_IDS.has(id)) toast.dismiss(id);
    }
  }
  lastToastAt = now;
};

// /api/finance 응답에서 KIS 분류 patch 수확 → 클라 분류 캐시 머지
function harvestClassifications(stocksData: Record<string, { classification?: StockClassificationPatch }>): void {
  const patches: Record<string, Record<string, unknown>> = {};
  for (const [ticker, result] of Object.entries(stocksData)) {
    if (result?.classification) patches[ticker] = { ...result.classification } as Record<string, unknown>;
  }
  if (Object.keys(patches).length > 0) {
    upsertClassifications(patches);
  }
}
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { Lock, Share2 } from "lucide-react";
import { MAIN_PALETTE } from "@/config/theme";
import { realEstateTradeDataset } from "@/config/asset-options";
import { track } from "@/lib/analytics/ga";
import { pruneMonthlySnapshots } from "@/lib/report/settlement";
import { kstTodayString, isSundayDateStr, prevDateStr } from "@/lib/asset/import-inherit";

/** 시세 응답의 종목별 거래소(market)를 localStorage stockMarkets에 병합(실패는 무시) */
function mergeStockMarkets(stocksData: Record<string, { market?: string }>): void {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.stockMarkets) ?? "{}") as Record<string, string>;
    for (const [ticker, result] of Object.entries(stocksData)) {
      if (result.market) saved[ticker] = result.market;
    }
    localStorage.setItem(STORAGE_KEYS.stockMarkets, JSON.stringify(saved));
  } catch { /* ignore */ }
}

interface AssetDataContextType {
  assetData: AssetData;
  isDataLoaded: boolean;
  isSharePending: boolean;
  snapshotVersion: number;
  /** 시세 갱신 사슬(환율→주식→코인→스냅샷) 완료 횟수(5.272 #607) — 성공·실패·중단·차단 모두 +1, 홈 순자산 굴림 flush 신호 */
  priceSyncSeq: number;
  exchangeRates: { USD: number; JPY: number };
  exchangeRateDate: string;
  updateExchangeRate: (currency: "USD" | "JPY", rate: number, date?: string) => void;
  syncTodayExchangeRate: () => Promise<void>;
  refreshData: () => void;
  bumpSnapshotVersion: () => void;
  // 지난 접속(마지막 스냅샷 저장일) — 세션 최초 1회 캡처, "지난 접속 이후" 브리핑 기준
  previousVisitDate: string | null;
  // 성적표 확정 결과를 오늘자 daily·이번달 monthly 스냅샷에 기록 (성적표 뷰 전용)
  recordGradeSnapshot: (grade: SnapshotGrade) => void;
  // 복원 코드(s:KEY_LOCALKEY 또는 원시 토큰) 수동 가져오기 — PWA 첫 실행 연동용
  importSharedByCode: (code: string) => Promise<void>;
  // 데이터 삭제/불러오기 시 증가. 진행 중인 /api/finance/profit 호출 abort 트리거로 사용
  dataResetVersion: number;
  initAndSync: (data: AssetData, opts?: { skipSnapshots?: boolean; silent?: boolean }) => Promise<void>;
  saveData: (data: AssetData) => boolean;
  addRealEstate: (realEstate: RealEstate) => boolean;
  updateRealEstate: (id: string, realEstate: Partial<RealEstate>) => boolean;
  deleteRealEstate: (id: string) => boolean;
  addPhysicalAsset: (item: PhysicalAsset) => boolean;
  updatePhysicalAsset: (id: string, patch: Partial<PhysicalAsset>) => boolean;
  deletePhysicalAsset: (id: string) => boolean;
  addStock: (stock: Stock) => boolean;
  updateStock: (id: string, stock: Partial<Stock>) => boolean;
  deleteStock: (id: string) => boolean;
  deleteStocks: (ids: string[]) => boolean;
  addCrypto: (crypto: Crypto) => boolean;
  updateCrypto: (id: string, crypto: Partial<Crypto>) => boolean;
  deleteCrypto: (id: string) => boolean;
  deleteCryptos: (ids: string[]) => boolean;
  addCash: (cash: Cash) => boolean;
  updateCash: (id: string, cash: Partial<Cash>) => boolean;
  deleteCash: (id: string) => boolean;
  addLoan: (loan: Loan) => boolean;
  updateLoan: (id: string, loan: Partial<Loan>) => boolean;
  deleteLoan: (id: string) => boolean;
  addYearlyNetAsset: (yearlyNetAsset: YearlyNetAsset) => boolean;
  updateYearlyNetAsset: (year: number, yearlyNetAsset: Partial<YearlyNetAsset>) => boolean;
  deleteYearlyNetAsset: (year: number) => boolean;
  getAssetSummary: () => AssetSummary;
  // 거래 내역
  addTransaction: (tx: Transaction) => boolean;
  deleteTransaction: (txId: string) => boolean;
  // 거래 + 포지션 원자적 반영 (단일 저장으로 stale-closure 덮어쓰기 방지)
  // link/revertLink: 거래 ↔ 현금·대출 연결 계좌(#103). 옵션을 안 넘기면 기존 동작 그대로
  // flow(#577): 부족분 입금·대출 추가·매도 후 상환을 거래 짝(현금 1개)과 같은 저장 1회에 일반 기록으로 함께 남긴다
  addTransactionWithPosition: (tx: Transaction, stockId: string, patch: Partial<Stock>, link?: LinkChoice, flow?: LinkFlowOpts) => boolean;
  addTransactionsBatch: (txs: Transaction[], patches: { stockId: string; patch: Partial<Stock> }[], newStocks?: Stock[], link?: LinkChoice, flow?: LinkFlowOpts) => boolean;
  deleteTransactionWithPosition: (txId: string, stockId: string, patch: Partial<Stock>, opts?: { revertLink?: boolean }) => boolean;
  // 현금 입출금 내역 (잔액 가감 단일 저장)
  addCashTransaction: (tx: CashTransaction, tag?: CashTxDividendInput) => boolean;
  addCashTransactionWithBalance: (tx: CashTransaction, cashId: string, patch: Partial<Cash>, tag?: CashTxDividendInput) => boolean;
  deleteCashTransaction: (txId: string) => boolean;
  deleteCashTransactionWithBalance: (txId: string, cashId: string, patch: Partial<Cash>) => boolean;
  // 대출 상환/추가 대출 내역 (잔액 가감 단일 저장, S-4.24)
  addLoanTransaction: (tx: LoanTransaction) => boolean;
  addLoanTransactionWithBalance: (tx: LoanTransaction, loanId: string, patch: Partial<Loan>) => boolean;
  deleteLoanTransaction: (txId: string) => boolean;
  deleteLoanTransactionWithBalance: (txId: string, loanId: string, patch: Partial<Loan>) => boolean;
  // 암호화폐 매수/매도 내역 (수량·평단 가중평균 단일 저장, S-4.25)
  addCryptoTransaction: (tx: CryptoTransaction) => boolean;
  addCryptoTransactionWithPosition: (tx: CryptoTransaction, cryptoId: string, patch: Partial<Crypto>, link?: LinkChoice, flow?: LinkFlowOpts) => boolean;
  deleteCryptoTransaction: (txId: string) => boolean;
  deleteCryptoTransactionWithPosition: (txId: string, cryptoId: string, patch: Partial<Crypto>, opts?: { revertLink?: boolean }) => boolean;
  unlockAndLoad: () => Promise<void>;
}

const AssetDataContext = createContext<AssetDataContextType | undefined>(undefined);

const STATIC_DEFAULT_ASSET_DATA: AssetData = {
  realEstate: [],
  stocks: [],
  crypto: [],
  cash: [],
  loans: [],
  yearlyNetAssets: [],
  transactions: [],
  cashTransactions: [],
  loanTransactions: [],
  cryptoTransactions: [],
  lastUpdated: "",
  nickname: "",
};

// ─── [메세지 상수] ────────────────────────────────────────────────────────────
const MSG = {
  // 공유
  SHARED_DATA_LOADED: "공유된 자산 데이터를 불러왔습니다.",
  SHARE_LINK_EXPIRED: "공유 링크가 만료되었거나 유효하지 않습니다.",
  SHARE_TOKEN_INVALID: "잘못된 접근이거나 공유 토큰이 유효하지 않습니다. 올바른 전체 URL인지 확인해주세요.",
  // PIN
  PIN_INVALID_LENGTH: "PIN 번호는 4자리여야 합니다.",
  PIN_MISMATCH: "PIN 번호가 일치하지 않습니다.",
  // 주식/환율 동기화(#309: 사용자 말투, 내부 용어·괄호 0 — 앱 열기·pull 경로만, 복귀 재조회는 토스트 0)
  STOCK_UP_TO_DATE: "시세가 이미 최신이에요",
  STOCK_SYNC_COMPLETE: "주식 시세를 새로 받았어요",
  STOCK_SYNC_PARTIAL: (n: number) => `${n}종목은 시세를 못 받아 이전 값으로 보여요`,
  EXCHANGE_SYNC_FAILED: "환율을 못 받아 이전 환율로 보여요",
  KIS_API_UNAVAILABLE: "지금은 주식 시세를 받을 수 없어 이전 값으로 보여요",
} as const;

// 시세 토스트는 같은 id로 대체 — 한 번의 받기에서 주식 1 + 환율 1을 넘지 않는다
const STOCK_TOAST_ID = "price-sync-stock";
const EXCHANGE_TOAST_ID = "price-sync-exchange";

// 중요 이벤트: toast + console 동시 출력
const notify = {
  success: (msg: string, opts?: { action?: { label: string; onClick: () => void }; duration?: number; id?: string }) => { dismissStaleToasts(); toast.success(msg, opts); console.log(`[SUCCESS] ${msg}`); },
  error: (msg: string) => { dismissStaleToasts(); toast.error(msg); console.error(`[ERROR] ${msg}`); },
  info: (msg: string, id?: string) => { dismissStaleToasts(); toast.info(msg, id ? { id } : undefined); console.log(`[INFO] ${msg}`); },
};

// KIS 외부 API 일시 오류 토스트는 세션당 1회만 노출 (배치 반복 중복 방지)
// silent(복귀 재조회)는 토스트를 띄우지 않고 세션 1회 기록도 소비하지 않는다(#309)
let kisUnavailableNotified = false;
function notifyKisUnavailableOnce(silent = false) {
  if (silent || kisUnavailableNotified) return;
  kisUnavailableNotified = true;
  notify.info(MSG.KIS_API_UNAVAILABLE, STOCK_TOAST_ID);
}

// 순자산·항목별 합계 공통 계산기
// getAssetSummary와 saveSnapshots가 동일 수식을 공유하도록 모듈 스코프 헬퍼로 분리
export interface NetAssetBreakdown {
  stockValue: number;
  cryptoValue: number;
  cashValue: number;
  realEstateValue: number;
  physicalValue: number; // 실물 자산 평가액(#58) — 금융자산(financialAsset)에는 넣지 않는다
  loanBalance: number;
  tenantDepositTotal: number;
  financialAsset: number;
  totalValue: number;
  netAsset: number;
}

export function computeNetAsset(
  data: AssetData,
  rates: { USD: number; JPY: number },
  priceOf: (s: Stock) => number = (s) => s.currentPrice,
): NetAssetBreakdown {
  const mul = (currency?: string) => {
    if (currency === "USD") return rates.USD;
    if (currency === "JPY") return rates.JPY / 100; // 100엔당
    return 1;
  };
  // 상장폐지(delisted) 종목은 자산 평가에서 완전 제외, 거래정지(halted)는 마지막 가격 그대로 포함
  const stockValue = data.stocks.reduce((sum, s) => {
    if (s.inactiveStatus === "delisted") return sum;
    return sum + s.quantity * priceOf(s) * mul(s.currency);
  }, 0);
  const cryptoValue = data.crypto.reduce((sum, c) => sum + c.quantity * c.currentPrice, 0);
  const cashValue = data.cash ? data.cash.reduce((sum, c) => sum + c.balance * mul(c.currency), 0) : 0;
  const realEstateValue = data.realEstate.reduce((sum, r) => sum + r.currentValue, 0);
  const physicalValue = (data.physicalAssets ?? []).reduce((sum, p) => sum + (p.currentValue || 0), 0);
  const loanBalance = data.loans.reduce((sum, l) => sum + l.balance, 0);
  const tenantDepositTotal = data.realEstate.reduce((sum, r) => sum + (r.tenantDeposit ?? 0), 0);
  const financialAsset = stockValue + cryptoValue + cashValue;
  const totalValue = realEstateValue + physicalValue + financialAsset;
  const netAsset = totalValue - loanBalance - tenantDepositTotal;
  return { stockValue, cryptoValue, cashValue, realEstateValue, physicalValue, loanBalance, tenantDepositTotal, financialAsset, totalValue, netAsset };
}

// 자산 삭제 계획(순수) — 삭제 시점 평가액(스냅샷 합계와 같은 computeNetAsset, 원화 환산)이 반올림 0원 이하인
// 항목(전량 매도·코인 부동소수 잔량·시세 0·상장폐지)은 거래를 남긴다: 삭제가 스냅샷 값을 바꾸지 않으므로
// 거래까지 지우면 매도 입금↔시세 두 다리가 새로 생긴다(C24). 그 외 항목은 id 기준으로 거래를 전부 지운다 —
// 안 지우면 반영 거래가 결산·홈 원인에 영원히 집계된다(deleteStock 2026-08 수정과 같은 원리, #109).
// 예외 ②: 연결 짝 기록이 있고 거래일 또는 짝 기록일이 이번 달 1일 이전인 거래는 평가액과 무관하게 남긴다 —
// 닫힌 달의 id 짝 상쇄가 깨져 순자산 변화 0인 달에 '출금 −X / 기록 안 된 변화 +X' 두 줄이 새로 생기는 것을 막는다(C24).
// 연결 짝 기록(현금·대출)·계좌 잔액은 건드리지 않는다(4.58 F24: 고아 짝 기록 유지, 잔액 불변).
const EMPTY_AFTER_DELETE: Partial<AssetData> = { realEstate: [], stocks: [], crypto: [], cash: [], loans: [], physicalAssets: [] };
/** 거래 저장과 함께 남기는 부족분·상환 일반 기록 옵션(#577) */
export interface LinkFlowOpts { supply?: SupplyChoice; repay?: RepayChoice | null }

function keepClosedMonthLinked(data: AssetData, txId: string, txDate: string, today: string): boolean {
  const link = findLinkedRecord(data, txId);
  // 짝 기록이 보류(이 버전이 읽지 못해 원문으로 보관 중)이면 날짜를 알 수 없으므로 '있음'으로 보고 거래를 남긴다 — 닫힌 달의 짝 상쇄를 깨지 않는다(#534 G2)
  if (!link) return isLinkedRecordHeld(txId);
  const monthStart = `${today.slice(0, 7)}-01`;
  return txDate < monthStart || link.record.date < monthStart;
}
export function planDeleteCryptos(data: AssetData, ids: string[], rates: { USD: number; JPY: number }, today: string = todayKst()): AssetData {
  const idSet = new Set(ids);
  const keepTx = new Set(
    data.crypto
      .filter((c) => idSet.has(c.id) && Math.round(computeNetAsset({ ...data, ...EMPTY_AFTER_DELETE, crypto: [c] }, rates).cryptoValue) <= 0)
      .map((c) => c.id),
  );
  return {
    ...data,
    crypto: data.crypto.filter((c) => !idSet.has(c.id)),
    cryptoTransactions: (data.cryptoTransactions || []).filter((t) => !idSet.has(t.cryptoId) || keepTx.has(t.cryptoId) || keepClosedMonthLinked(data, t.id, t.date, today)),
  };
}
export function planDeleteStocks(data: AssetData, ids: string[], rates: { USD: number; JPY: number }, today: string = todayKst()): AssetData {
  const idSet = new Set(ids);
  const keepTx = new Set(
    data.stocks
      .filter((s) => idSet.has(s.id) && Math.round(computeNetAsset({ ...data, ...EMPTY_AFTER_DELETE, stocks: [s] }, rates).stockValue) <= 0)
      .map((s) => s.id),
  );
  return {
    ...data,
    stocks: data.stocks.filter((s) => !idSet.has(s.id)),
    transactions: (data.transactions || []).filter((t) => !idSet.has(t.stockId) || keepTx.has(t.stockId) || keepClosedMonthLinked(data, t.id, t.date, today)),
  };
}

// 투입원가 분해 — getAssetSummary와 saveSnapshots가 동일 수식을 공유(중복·발산 방지)
export interface AssetCostBreakdown {
  realEstateCost: number;
  stockCost: number;
  stockCurrencyGain: number; // 해외주식 환차손익
  cryptoCost: number;
  physicalCost: number; // 실물 매입가 합(#58)
}
export function computeAssetCost(
  data: AssetData,
  rates: { USD: number; JPY: number },
): AssetCostBreakdown {
  const getMultiplier = (currency?: string) => {
    if (currency === "USD") return rates.USD;
    if (currency === "JPY") return rates.JPY / 100; // 100엔당
    return 1;
  };
  const getPurchaseRatePerUnit = (currency?: string, purchaseExchangeRate?: number): number => {
    if (!purchaseExchangeRate || purchaseExchangeRate <= 0) return getMultiplier(currency);
    return currency === "JPY" ? purchaseExchangeRate / 100 : purchaseExchangeRate;
  };
  const realEstateCost = data.realEstate.reduce((sum, item) => sum + item.purchasePrice, 0);
  // 상장폐지(delisted) 종목은 매입원가/환차익 계산에서도 제외 — 평가액 제외와 일관성
  const stockCost = data.stocks.reduce((sum, item) => {
    if (item.inactiveStatus === "delisted") return sum;
    return sum + item.quantity * item.averagePrice * getMultiplier(item.currency);
  }, 0);
  const stockCurrencyGain = data.stocks
    .filter((s) => s.category === "foreign" && s.currency !== "KRW" && s.inactiveStatus !== "delisted")
    .reduce((sum, s) => {
      const curr = getMultiplier(s.currency);
      const purchase = getPurchaseRatePerUnit(s.currency, s.purchaseExchangeRate);
      return sum + (curr - purchase) * s.quantity * s.averagePrice;
    }, 0);
  const cryptoCost = data.crypto.reduce((sum, item) => sum + item.quantity * item.averagePrice, 0);
  const physicalCost = (data.physicalAssets ?? []).reduce((sum, item) => sum + (item.purchasePrice || 0), 0);
  return { realEstateCost, stockCost, stockCurrencyGain, cryptoCost, physicalCost };
}

// Short URL(share:KEY_LOCALKEY, 구 s:)을 전체 토큰으로 변환하는 순수 유틸
// state·hook 의존성 없음 → 모듈 스코프에 정의
const resolveShareToken = async (raw: string): Promise<{ token: string; localKey?: string; once?: boolean } | null> => {
  // raw 토큰(v72Z/v71P/v71N)은 ":" 미포함 → 단축키만 분기
  if (!raw.startsWith("share:") && !raw.startsWith("s:")) return { token: raw };

  const rawKey = raw.slice(raw.indexOf(":") + 1);
  const parts = rawKey.split("_");
  const serverKey = parts[0];
  const localKey = parts[1];

  try {
    const res = await fetch(`/api/share?key=${serverKey}`);
    const json = await res.json() as { token?: string; once?: boolean };
    if (!json.token) return null;
    return { token: json.token, localKey, ...(json.once === true ? { once: true } : {}) };
  } catch {
    return null;
  }
};

export function AssetDataProvider({ children }: { children: ReactNode }) {
  const setThemeMode = usePreferencesStore((s) => s.setThemeMode);
  // Start with static empty defaults to avoid SSR/client mismatch.
  // Real data is loaded from localStorage in useEffect after hydration.

  // ─── [State] ────────────────────────────────────────────────────────────────
  const [assetData, setAssetData] = useState<AssetData>(STATIC_DEFAULT_ASSET_DATA);
  const [exchangeRates, setExchangeRatesState] = useState<{ USD: number; JPY: number }>({ USD: 1430, JPY: 930 });
  const [exchangeRateDate, setExchangeRateDate] = useState<string>("");

  const [isDataLoaded, setIsDataLoaded] = useState(false);
  const [snapshotVersion, setSnapshotVersion] = useState(0);
  const [priceSyncSeq, setPriceSyncSeq] = useState(0);
  // 지난 접속(마지막 스냅샷 저장일) — 마운트 시 1회 캡처 후 세션 내 고정
  // (saveSnapshots가 오늘 날짜를 덮어써도 이 값은 유지)
  const [previousVisitDate, setPreviousVisitDate] = useState<string | null>(null);
  useEffect(() => {
    try {
      setPreviousVisitDate(localStorage.getItem(STORAGE_KEYS.lastVisitDate));
    } catch { /* 무시 */ }
  }, []);
  // 데이터 삭제·불러오기 시 +1. 자식 컴포넌트는 이 값 변화로 진행 중 profit fetch를 abort
  const [dataResetVersion, setDataResetVersion] = useState(0);

  // PIN 인증 상태
  const [isSharePending, setIsSharePending] = useState(false);
  const [showPinPrompt, setShowPinPrompt] = useState(false);
  const [pendingToken, setPendingToken] = useState<{ token: string; localKey?: string; once?: boolean } | null>(null);
  const [inputPin, setInputPin] = useState("");
  const otpRef = useRef<HTMLInputElement>(null);
  const pinAttemptsRef = useRef(0);

  useEffect(() => {
    if (showPinPrompt) {
      setTimeout(() => otpRef.current?.focus(), 150);
    }
  }, [showPinPrompt]);

  const INITIAL_SYNC_DELAY_MS = 1_000;

  // 최신 환율을 비동기 콜백 밖에서도 동기적으로 읽기 위한 ref
  const exchangeRatesRef = useRef<{ USD: number; JPY: number }>({ USD: 1430, JPY: 930 });

  // 진행 중 주식 동기화 취소용 — 데이터 삭제/불러오기 시 이전 sync를 무효화
  const stockSyncEpochRef = useRef(0);
  const stockSyncAbortRef = useRef<AbortController | null>(null);
  // 코인 동기화도 동일하게 epoch+abort로 취소 제어 (삭제된 데이터 부활 방지)
  const cryptoSyncEpochRef = useRef(0);
  const cryptoSyncAbortRef = useRef<AbortController | null>(null);
  // saveSnapshots 내부의 fetchProfitRef 호출 취소용
  // 동시 다발 호출(initAndSync + 0→양수 useEffect)도 모두 추적해야 하므로 Set 사용
  const profitFetchAbortSetRef = useRef<Set<AbortController>>(new Set());
  // saveSnapshots 차단 플래그 — refreshData 후 새 동기화 시작 전까지 saveSnapshots 진입 자체를 막음
  const saveSnapshotsBlockedRef = useRef(false);
  // 마지막 saveSnapshots 성공 정보(오늘 날짜·종가 맵) — 편집 시 오늘 일별 행 재계산(#252) 조건·입력
  const lastSnapshotRef = useRef<{ date: string; refMap: ProfitRefResponse } | null>(null);
  // 복귀 재조회(#309): 이번 세션에 받기를 시도한 칸(메모리) — 같은 칸에서 빠진 종목·서킷을 복귀마다 다시 부르지 않는다
  const priceAttemptsRef = useRef<PriceAttempts>({ ...EMPTY_PRICE_ATTEMPTS });
  // 앱 열기·pull·첫 자산 사슬이 도는 중이면 복귀 재조회를 시작하지 않는다(겹침 0)
  const priceChainBusyRef = useRef(0);
  const abortAllProfitFetches = (_reason: string) => {
    for (const c of profitFetchAbortSetRef.current) c.abort();
    profitFetchAbortSetRef.current.clear();
  };

  // ─── [동기화 헬퍼] ──────────────────────────────────────────────────────────

  // 환율 state + localStorage 갱신
  const updateExchangeRate = useCallback((currency: "USD" | "JPY", rate: number, date?: string) => {
    if (!isValidFxRate(rate)) return; // 비유한수·0 이하는 거부, 기존 값 유지 (#476)
    setExchangeRatesState(prev => {
      const newRates = { ...prev, [currency]: rate };
      exchangeRatesRef.current = newRates;
      if (typeof window !== "undefined") {
        localStorage.setItem(STORAGE_KEYS.exchangeRate, JSON.stringify(newRates));
        if (date) {
          localStorage.setItem(STORAGE_KEYS.exchangeSyncDate, date);
          setExchangeRateDate(date);
        }
      }
      return newRates;
    });
  }, []);

  // Step 1. 오늘자 환율 조회 (자기완결)
  // - 오늘자 localStorage 캐시 있음: 캐시를 state에 반영 후 return (API 호출 없음)
  // - 없으면: /api/finance?type=exchange 호출 → state + localStorage 갱신
  const syncTodayExchangeRate = useCallback(async ({ silent = false }: { silent?: boolean } = {}) => {
    const todayStr = kstTodayString();

    // exchangeSyncDate 하나로 "오늘 환율 동기화(현재환율 + 2일치 이력)" 완료 여부를 관리
    // 신규 fetch 한 번으로 현재환율과 서버 이력을 함께 처리하므로 별도 가드 키 불필요
    if (localStorage.getItem(STORAGE_KEYS.exchangeSyncDate) === todayStr) {
      const savedRates = localStorage.getItem(STORAGE_KEYS.exchangeRate);
      if (savedRates) {
        try {
          const parsed = JSON.parse(savedRates);
          const rates = { USD: parsed.USD || 1380, JPY: isValidFxRate(parsed.JPY) ? parsed.JPY : 930 };
          exchangeRatesRef.current = rates;
          setExchangeRatesState(rates);
          setExchangeRateDate(todayStr);
        } catch { /* 파싱 실패 시 기존 state 유지 */ }
      }
      return;
    }

    priceAttemptsRef.current.exchange = todayStr;
    try {
      const res = await fetch("/api/finance?type=exchange");
      const data = await res.json();
      if (isValidExchangeResponse(res.ok, data)) {
        // 서버 2일치 이력을 로컬에 보충(없는 날짜만) — 미접속 기기에서도 전날 환율 확보
        if (data.history) mergeExchangeHistory(data.history);
        updateExchangeRate("USD", data.USD, data.updated_at ?? todayStr); // exchangeSyncDate=today 기록
        if (isValidFxRate(data.JPY)) updateExchangeRate("JPY", data.JPY);
      }
    } catch (e) {
      if (!silent) notify.info(MSG.EXCHANGE_SYNC_FAILED, EXCHANGE_TOAST_ID);
      console.error(e);
    }
  }, [updateExchangeRate]);

  // Step 2. 자산 데이터 초기화 (순수하게 state에 반영만 수행)
  const initAssetData = useCallback((data: AssetData) => {
    // 보존 기간(3년) 초과 거래 로그 방어적 정리
    const transactions = data.transactions ? pruneTransactions(data.transactions) : data.transactions;
    setAssetData(transactions === data.transactions ? data : { ...data, transactions });
  }, []);

  // Step 3. 주식 현재가 배치 조회
  // - outdated 판단: s.baseDate !== currentSlot (장중 1시간 단위, 장외 날짜 단위)
  // - 해외 주식 우선, 3개씩 배치 순차 호출, 배치 간 1초 지연
  // - 갱신 완료 시 toast 알림
  // - silent(복귀 재조회, #309): 결과·실패 토스트 0. 서킷 중단·epoch 취소는 그대로
  const syncTodayStockPrices = useCallback(async (data: AssetData, { silent = false }: { silent?: boolean } = {}): Promise<AssetData> => {
    // 진행 중인 직전 sync를 무효화하고 이번 sync의 epoch·AbortController 발급
    // (데이터 삭제/불러오기 → refreshData/initAndSync 재호출 시 이전 sync는 즉시 중단)
    stockSyncAbortRef.current?.abort();
    cryptoSyncAbortRef.current?.abort();
    cryptoSyncEpochRef.current++;
    abortAllProfitFetches("syncTodayStockPrices 진입");
    saveSnapshotsBlockedRef.current = false;
    setDataResetVersion(v => v + 1);
    const mySyncEpoch = ++stockSyncEpochRef.current;
    const controller = new AbortController();
    stockSyncAbortRef.current = controller;
    const isCanceled = () => mySyncEpoch !== stockSyncEpochRef.current || controller.signal.aborted;
    const sleepAbortable = (ms: number) => new Promise<void>((resolve, reject) => {
      const t = setTimeout(resolve, ms);
      controller.signal.addEventListener("abort", () => { clearTimeout(t); reject(new Error("aborted")); }, { once: true });
    });

    // 장중에는 1시간 슬롯("2026-05-15-H14"), 장외에는 날짜("2026-05-15")를 반환
    const slotDomestic = getStockCacheSlot("domestic");
    const slotForeign = getStockCacheSlot("foreign");
    priceAttemptsRef.current.domestic = slotDomestic;
    priceAttemptsRef.current.foreign = slotForeign;
    // ticker 단위 outdated 판정: 같은 ticker 엔트리 중 하나라도 currentSlot과 어긋나면 그 ticker 전체를 갱신 대상에 포함
    // (broker별 엔트리가 서로 다른 baseDate를 가진 채 시작해도 한 번에 일관되게 동기화)
    const outdatedTickers = new Map<string, Stock>();
    for (const s of data.stocks) {
      const ticker = normalizeTicker(s);
      if (!ticker) continue;
      const isForeignStock = s.category === "foreign";
      const currentSlot = isForeignStock ? slotForeign : slotDomestic;
      if (s.baseDate === currentSlot) continue;
      if (!outdatedTickers.has(ticker)) outdatedTickers.set(ticker, s);
    }
    const outdatedStocks = Array.from(outdatedTickers.values())
      .sort((a, b) => (a.category === "foreign" ? -1 : 1) - (b.category === "foreign" ? -1 : 1));

    const BATCH_SIZE = 3;
    const BATCH_DELAY_MS = STOCK_BATCH_DELAY_MS;

    // stockMarkets가 비어있으면 오늘자 캐시가 있더라도 market 정보를 채우기 위해 재조회
    const hasMarketCache = (() => {
      try { return Object.keys(JSON.parse(localStorage.getItem(STORAGE_KEYS.stockMarkets) ?? "{}")).length > 0; } catch { return false; }
    })();

    if (outdatedStocks.length === 0) {
      if (hasMarketCache) {
        if (isCanceled()) return data;
        usePriceSyncStatusStore.getState().setFailedTickers([]);
        if (shouldNotifyStockUpToDate(data, silent)) notify.info(MSG.STOCK_UP_TO_DATE, STOCK_TOAST_ID);
        return data;
      }
      // market 캐시 없음: 오늘자 ticker로 1회 조회해 stockMarkets만 채움
      const tickersWithTicker = [...new Set(
        data.stocks.filter(s => normalizeTicker(s)).map(s => normalizeTicker(s))
      )];
      for (let i = 0; i < tickersWithTicker.length; i += BATCH_SIZE) {
        if (isCanceled()) return data;
        if (i > 0) {
          try { await sleepAbortable(BATCH_DELAY_MS); } catch { return data; }
        }
        if (isCanceled()) return data;
        const tickersParam = tickersWithTicker.slice(i, i + BATCH_SIZE).join(",");
        try {
          const res = await fetch(`/api/finance?type=stock&tickers=${tickersParam}`, { signal: controller.signal });
          if (res.headers.get("X-KIS-Unavailable") === "1") {
            if (isCanceled()) return data;
            notifyKisUnavailableOnce(silent);
            return data; // 서킷 open: 외부 호출 중단 + 완료 토스트 스킵
          }
          const stocksData = await res.json();
          if (isCanceled()) return data;
          if (stocksData && !stocksData.error) {
            mergeStockMarkets(stocksData as Record<string, { market?: string }>);
            harvestClassifications(stocksData);
          }
        } catch { /* abort 또는 네트워크 오류: 다음 반복에서 isCanceled가 차단 */ }
      }
      if (isCanceled()) return data;
      usePriceSyncStatusStore.getState().setFailedTickers([]);
      if (shouldNotifyStockUpToDate(data, silent)) notify.info(MSG.STOCK_UP_TO_DATE, STOCK_TOAST_ID);
      return data;
    }

    let current = data;
    // 부분 실패 집계(#309): 받으려던 티커 − 패치가 만들어진 티커. 서킷으로 멈춰 요청 못 한 배치도 실패로 센다
    const patchedTickers = new Set<string>();
    const publishFailed = () => {
      // 표시 대상(비상장·상장폐지 제외)만 센다 — 줄의 N과 같은 집합
      const intended = Array.from(outdatedTickers).filter(([, s]) => isPriceAsOfTarget(s)).map(([t]) => t);
      const failed = failedPriceTickers(intended, patchedTickers);
      usePriceSyncStatusStore.getState().setFailedTickers(failed);
      return failed;
    };

    for (let i = 0; i < outdatedStocks.length; i += BATCH_SIZE) {
      if (isCanceled()) return current;
      if (i > 0) {
        try { await sleepAbortable(BATCH_DELAY_MS); } catch { return current; }
      }
      if (isCanceled()) return current;
      const batch = outdatedStocks.slice(i, i + BATCH_SIZE);
      const tickersParam = batch.map(normalizeTicker).join(",");

      try {
        const res = await fetch(`/api/finance?type=stock&tickers=${tickersParam}`, { signal: controller.signal });
        if (res.headers.get("X-KIS-Unavailable") === "1") {
          if (isCanceled()) return current;
          publishFailed();
          notifyKisUnavailableOnce(silent);
          return current; // 서킷 open: 외부 호출 중단 + 완료 토스트 스킵
        }
        const stocksData = await res.json();
        // 취소된 sync의 응답은 절대 state·localStorage에 반영하지 않음 (삭제된 데이터 부활 방지)
        if (isCanceled()) return current;
        if (stocksData && !stocksData.error) {
          mergeStockMarkets(stocksData as Record<string, { market?: string }>);
          harvestClassifications(stocksData);
          // 응답은 저장 시점의 최신본에 시세 필드만 병합(#104) — 요청이 도는 동안의 사용자 편집·삭제를 되돌리지 않는다
          const patches = buildStockPricePatches(current.stocks, stocksData as Record<string, StockQuote | undefined>, { domestic: slotDomestic, foreign: slotForeign });
          if (isCanceled()) return current;
          for (const p of Object.values(patches)) patchedTickers.add(p.key);
          const latest = getAssetData();
          current = { ...latest, stocks: applyPricePatches(latest.stocks, patches, stockKeyOf) };
          setAssetData(current);
          saveAssetDataNotify(current);
        }
      } catch (e) {
        // AbortError는 정상 취소 — toast 표시 없이 종료
        if (controller.signal.aborted || (e instanceof Error && e.name === "AbortError")) return current;
        // 배치 예외: 중간 토스트 없이 그 배치 티커를 실패로 남기고 계속 — 끝에서 1번만 알린다
        console.error(e);
      }
    }

    if (isCanceled()) return current;
    const failed = publishFailed();
    if (!silent) notify.info(failed.length === 0 ? MSG.STOCK_SYNC_COMPLETE : MSG.STOCK_SYNC_PARTIAL(failed.length), STOCK_TOAST_ID);
    return current;
  }, []);

  // 코인 현재가 동기화 — 업비트 시세로 1시간 슬롯 단위 갱신.
  // 주식과 달리 업비트는 여러 심볼을 1회 호출로 조회하므로 배치 루프가 없다.
  const syncTodayCryptoPrices = useCallback(async (data: AssetData): Promise<AssetData> => {
    if (data.crypto.length === 0) return data;

    const slot = getCoinCacheSlot();
    // 같은 코인을 여러 거래소에 보유해도 심볼 단위로 1회만 조회
    const outdated = new Set<string>();
    for (const c of data.crypto) {
      const symbol = c.symbol?.trim().toUpperCase();
      if (!symbol) continue;
      if (c.baseDate === slot) continue;
      outdated.add(symbol);
    }
    if (outdated.size === 0) return data;
    priceAttemptsRef.current.coin = slot;

    const controller = new AbortController();
    const myEpoch = ++cryptoSyncEpochRef.current;
    cryptoSyncAbortRef.current = controller;
    const isCanceled = () => myEpoch !== cryptoSyncEpochRef.current || controller.signal.aborted;

    // 매시 정각 몰림(thundering herd) 분산 — 0~1.5초 지터(서버 락·최소 간격·슬롯 캐시가 흡수, 5.274)
    const jitter = cryptoJitterMs();
    await new Promise<void>((resolve) => {
      const t = setTimeout(resolve, jitter);
      controller.signal.addEventListener("abort", () => { clearTimeout(t); resolve(); }, { once: true });
    });
    if (isCanceled()) return data;

    try {
      const symbolsParam = Array.from(outdated).sort().join(",");
      const res = await fetch(`/api/finance/crypto?symbols=${symbolsParam}`, { signal: controller.signal });
      if (isCanceled()) return data;
      const priceMap = (await res.json()) as Record<string, { price?: number }>;
      if (isCanceled() || !priceMap || (priceMap as { error?: string }).error) return data;

      // 업비트 응답에 없는 심볼(미상장·해외 전용)은 수동 입력값을 그대로 유지
      const patches = buildCryptoPricePatches(data.crypto, priceMap, slot);
      if (isCanceled()) return data;
      // 저장 시점의 최신본에 시세 필드만 병합(#104)
      const latest = getAssetData();
      const next = { ...latest, crypto: applyPricePatches(latest.crypto, patches, cryptoKeyOf) };
      setAssetData(next);
      saveAssetDataNotify(next);
      return next;
    } catch {
      // abort·네트워크 오류: 기존 값 유지 (토스트 없음 — 코인은 보조 동기화)
      return data;
    }
  }, []);

  // 오늘자 일별·월별 자산 스냅샷 저장 (주식/환율 갱신 완료 후 호출)
  // 일별: 이번 달 한 달치만 유지, 월별: 올해 12개월치 유지
  // 주식가치는 종가(ref) 기준 — 실시간이 아닌 기준 영업일 종가로 평가
  const saveSnapshots = useCallback(async (latestData: AssetData, latestRates: { USD: number; JPY: number }, { silent = false }: { silent?: boolean } = {}) => {
    // refreshData 후 새 sync가 시작되기 전까지는 진입 자체 차단
    if (saveSnapshotsBlockedRef.current) return;
    // 보류 항목이 있거나 전체 읽기 실패이면 일별·월별·올해 자동 기록을 쓰지 않는다 — 유효 항목만의 합계가 과거 기록에 남는 것을 막는다(#534 G3).
    // 화면의 오늘 실시간 값은 유효 항목 기준으로 그대로 표시된다
    if (shouldSkipSnapshotWrites()) return;

    const now = new Date(Date.now() + 9 * 60 * 60 * 1000);
    const todayStr = now.toISOString().split("T")[0];
    const currentMonth = todayStr.substring(0, 7);
    const currentYear = currentMonth.substring(0, 4);

    // 종가 기준 주식가치: /api/finance/profit daily의 refPrice 사용
    // ref 종가 조회 실패 시 해당 종목은 실시간 currentPrice로 폴백
    const eligibleStocks = latestData.stocks.filter(s => s.ticker && s.category !== "unlisted" && s.currentPrice && s.currentPrice > 0 && s.inactiveStatus !== "delisted");
    // 다른 컴포넌트(profit-chart, stock-tab)와 동일한 캐시 키 보장 — 반드시 정렬
    const tickerList = Array.from(new Set(eligibleStocks.map(normalizeTicker).filter(Boolean))).sort().join(",");
    let refMap: ProfitRefResponse = {};
    let profitCtrl: AbortController | null = null;
    let kisUnavailable = false;
    if (tickerList) {
      profitCtrl = new AbortController();
      profitFetchAbortSetRef.current.add(profitCtrl);
      try {
        refMap = await fetchProfitRef(tickerList, "daily", {
          signal: profitCtrl.signal,
          caller: "saveSnapshots",
          batchDelayMs: SNAPSHOT_PROFIT_BATCH_DELAY_MS, // 오늘 행 저장만 500ms(5.275 #614) — 다른 profit 호출자는 기본 1000ms
          onKisUnavailable: () => { kisUnavailable = true; notifyKisUnavailableOnce(silent); },
        });
      } catch { /* 무시: 실패 시 실시간으로 폴백 */ }
      finally {
        profitFetchAbortSetRef.current.delete(profitCtrl);
      }
    }
    // 데이터 삭제로 취소되었거나 차단된 경우 스냅샷 저장 자체를 스킵
    if (profitCtrl?.signal.aborted || saveSnapshotsBlockedRef.current) return;
    // KIS 점검(서킷 open): 종가 미확정 → 오늘자 스냅샷 저장 스킵 (마지막 정상 스냅샷 보존)
    if (kisUnavailable) return;

    // 행 계산은 모듈 함수 공유 — 편집 시 오늘 행 재계산(refreshTodayDailyRow)과 같은 수식
    // refDate는 getDailyClosingRefDates에서 시장별로 안전하게 산출됨
    // (해외=항상 어제, 국내=장후면 오늘/장중이면 어제) → ref 그대로 사용
    const { netAsset, financialAsset, enrich } = computeSnapshotRow(latestData, latestRates, refMap);
    // 날짜 문자열(KST) 기준 UTC 요일 — 기기 시간대와 무관
    const isSunday = isSundayDateStr(todayStr);

    try {
      // ── 일별: 이번 달만 유지 ──
      const rawDaily = localStorage.getItem(STORAGE_KEYS.dailySnapshots);
      const allDaily: DailyAssetSnapshot[] = rawDaily ? JSON.parse(rawDaily) : [];
      const cutoff = new Date(Date.now() + 9 * 60 * 60 * 1000);
      cutoff.setDate(cutoff.getDate() - 30);
      const cutoffStr = cutoff.toISOString().split("T")[0];

      // 30일 롤링에서 밀려나는 기록은 삭제 전 장기 아카이브로 이관 (idempotent)
      // 이관 쓰기가 실패하면(용량 부족) 밀려난 행을 일별에 그대로 남긴다 — 다음 저장 때 다시 이관(#551)
      const keptDaily = archiveExpiredDaily(allDaily, cutoffStr, setItemRelievingArchive);

      // 오늘 항목을 통째로 교체하므로, 뷰가 써넣은 성적표(grade)는 보존해 넘긴다
      const prevToday = allDaily.find(s => s.date === todayStr);

      // 평일(월~토) 기록
      if (!isSunday) {
        const filteredDaily = keptDaily.filter(s => s.date !== todayStr);
        filteredDaily.push({
          date: todayStr,
          netAsset,
          financialAsset,
          ...enrich,
          ...(prevToday?.grade ? { grade: prevToday.grade } : {}),
        });
        setItemRelievingArchive(STORAGE_KEYS.dailySnapshots, JSON.stringify(filteredDaily));
        // 환율 이력은 별도 storage로 관리 (스냅샷과 분리)
        recordTodayExchangeRate(latestRates);
      } else {
        // 일요일: 토요일 날짜로 스냅샷을 항상 upsert. 일요일 시점의 종가 기준일은
        // 국내·해외 모두 반드시 금요일을 가리키므로(getDailyClosingRefDates), 토요일 새벽
        // 접속으로 목요일 종가가 박힌 stale 스냅샷을 여기서 금요일 종가로 교정한다
        // (그대로 두면 일요일 홈에서 "미국 금요일장 하루치 변동"이 주식 시세 원인으로 오표시된다).
        const saturdayStr = prevDateStr(todayStr);
        const prevSaturday = allDaily.find(s => s.date === saturdayStr);

        const filteredDaily = keptDaily.filter(s => s.date !== saturdayStr);
        filteredDaily.push({
          date: saturdayStr,
          netAsset,
          financialAsset,
          ...enrich,
          ...(prevSaturday?.grade ? { grade: prevSaturday.grade } : {}),
        });
        setItemRelievingArchive(STORAGE_KEYS.dailySnapshots, JSON.stringify(filteredDaily));
        // 환율 이력은 별도 storage로 관리 (스냅샷과 분리)
        recordTodayExchangeRate(latestRates);
      }

      // ── 월별: 최근 13개월 롤링 유지 (이번 달 업서트) ──
      // 종전 올해분 필터는 1월 첫 저장에 전년분을 모두 지웠다(#32) — 연 경계 없이 현재월−12개월까지 보존
      const rawMonthly = localStorage.getItem(STORAGE_KEYS.monthlySnapshots);
      const allMonthly: MonthlyAssetSnapshot[] = rawMonthly ? JSON.parse(rawMonthly) : [];
      const prevMonth = allMonthly.find(s => s.month === currentMonth);
      const filteredMonthly = pruneMonthlySnapshots(allMonthly, currentMonth).filter(s => s.month !== currentMonth);
      filteredMonthly.push({
        month: currentMonth,
        netAsset,
        financialAsset,
        ...enrich,
        date: todayStr, // 실제 마지막 기록일 — 원인분해가 월말 대신 이 날짜를 경계로 쓴다
        ...(prevMonth?.grade ? { grade: prevMonth.grade } : {}),
      });
      filteredMonthly.sort((a, b) => a.month.localeCompare(b.month));
      setItemRelievingArchive(STORAGE_KEYS.monthlySnapshots, JSON.stringify(filteredMonthly));

      // ── 년도별: 올해 항목 종가 기준 업서트 ──
      const currentYearNum = parseInt(currentYear);
      setAssetData(prev => {
        const others = prev.yearlyNetAssets.filter(y => y.year !== currentYearNum);
        const updated = [...others, { year: currentYearNum, netAsset, note: "자동" }]
          .sort((a, b) => a.year - b.year);
        // 일요일: 토요일 스냅샷 보정에 쓴 refPrice(공식 종가)를 stocks[].currentPrice에도 반영한다.
        // 스냅샷은 refPrice로, 홈·성적표의 라이브 값(getAssetSummary)은 currentPrice(실시간 quote)로
        // 계산해 두 값의 소스가 갈리면 "일요일은 변동 없음"이 항등식으로 성립하지 않는다(2026-08).
        // R23이 baseDate는 이미 금요일 슬롯으로 고정해두므로 currentPrice만 맞추면 된다.
        const stocks = isSunday && Object.keys(refMap).length > 0
          ? prev.stocks.map(s => {
            const t = normalizeTicker(s);
            const entry = t ? refMap[t] : null;
            return entry?.refPrice ? { ...s, currentPrice: entry.refPrice } : s;
          })
          : prev.stocks;
        const next = { ...prev, yearlyNetAssets: updated, stocks };
        saveAssetDataNotify(next);
        return next;
      });

      setSnapshotVersion(v => v + 1);

      // 마지막 스냅샷 저장일 기록 (기기 로컬 전용 — 스냅샷 스킵 시 미기록되어 의미 유지)
      localStorage.setItem(STORAGE_KEYS.lastVisitDate, todayStr);
      // 편집 시 오늘 행 재계산용 — 이번 세션에서 오늘 저장에 성공했다는 표지와 그때의 종가
      lastSnapshotRef.current = { date: todayStr, refMap };
    } catch (e) {
      console.error("[Snapshot] 저장 실패", e);
    }
  }, []);

  // 성적표 확정 결과를 스냅샷에 기록 — 성적표 뷰가 전 축 non-pending 확정 시 호출.
  // 동일 값 재기록은 스킵(무한 재계산 루프 방지), 오늘자 daily가 아직 없으면 스킵
  // (saveSnapshots 완료 후 snapshotVersion 변화로 뷰 effect가 재실행되어 기록됨).
  const recordGradeSnapshot = useCallback((grade: SnapshotGrade) => {
    if (typeof window === "undefined") return;
    try {
      const todayStr = kstTodayString();
      const currentMonth = todayStr.substring(0, 7);
      let changed = false;

      // daily: 오늘 항목 또는 일요일의 토요일 보완분(어제)에 기록
      const rawDaily = localStorage.getItem(STORAGE_KEYS.dailySnapshots);
      const allDaily: DailyAssetSnapshot[] = rawDaily ? JSON.parse(rawDaily) : [];
      const isSunday = new Date(`${todayStr}T00:00:00Z`).getUTCDay() === 0;
      const yesterday = new Date(`${todayStr}T00:00:00Z`);
      yesterday.setUTCDate(yesterday.getUTCDate() - 1);
      const yesterdayStr = yesterday.toISOString().split("T")[0];
      const targetDate = isSunday ? yesterdayStr : todayStr;
      const dailyTarget = allDaily.find(s => s.date === targetDate);
      if (dailyTarget && JSON.stringify(dailyTarget.grade) !== JSON.stringify(grade)) {
        dailyTarget.grade = grade;
        setItemRelievingArchive(STORAGE_KEYS.dailySnapshots, JSON.stringify(allDaily));
        changed = true;
      }

      // monthly: 이번 달 항목에 기록
      const rawMonthly = localStorage.getItem(STORAGE_KEYS.monthlySnapshots);
      const allMonthly: MonthlyAssetSnapshot[] = rawMonthly ? JSON.parse(rawMonthly) : [];
      const monthlyTarget = allMonthly.find(s => s.month === currentMonth);
      if (monthlyTarget && JSON.stringify(monthlyTarget.grade) !== JSON.stringify(grade)) {
        monthlyTarget.grade = grade;
        setItemRelievingArchive(STORAGE_KEYS.monthlySnapshots, JSON.stringify(allMonthly));
        changed = true;
      }

      if (changed) setSnapshotVersion(v => v + 1);
    } catch { /* 기록 실패 무시 */ }
  }, []);

  // 모든 진입 경로 공통 헬퍼
  // 순서: initAssetData → INITIAL_SYNC_DELAY_MS 대기 → 환율 → 주식 현재가 → 스냅샷
  // silent(복원·파일 바꾸기 직후 #544, 공유 받기 직후 #546): 환율·시세 결과 토스트 0 — 완료 토스트의 [되돌리기]를 6초 동안 덮지 않는다. 갱신 자체는 그대로
  const initAndSync = useCallback(async (data: AssetData, { skipSnapshots = false, silent = false }: { skipSnapshots?: boolean; silent?: boolean } = {}) => {
    const hasAssets =
      hasAnyAssets(data);
    prevHasAssetsRef.current = hasAssets;
    lastSnapshotRef.current = null; // 열기·pull·복원 직후엔 오늘 행 재계산 금지 — 아래 saveSnapshots 성공 때 다시 켠다
    initAssetData(data);
    setIsDataLoaded(true);
    // 시세 사슬이 돌지 않는 종료(자산 없음·게이트/앱 잠금 차단)도 '완료'로 알린다(5.271 #603 H3 — 신호 없음 해소)
    if (!hasAssets) { setPriceSyncSeq((n) => n + 1); return; }
    // 전체화면 게이트(인앱 게이트·앱 잠금) 활성 시 오늘자 환율·시세·스냅샷 자동 동기화 차단
    // (데이터 로드는 위에서 완료). 호출처 7곳을 개별 방어하는 것보다 여기 한 곳이 안전하다.
    if (isBackgroundWorkBlocked()) { setPriceSyncSeq((n) => n + 1); return; }
    priceChainBusyRef.current++;
    try {
      await new Promise<void>(r => setTimeout(r, INITIAL_SYNC_DELAY_MS));
      await syncTodayExchangeRate({ silent });

      // 하위호환 마이그레이션: foreign + KRW → USD 자동 변환
      const usdRateForMigration = exchangeRatesRef.current.USD;
      if (usdRateForMigration > 0) {
        setAssetData(prev => {
          const dirty = prev.stocks.filter(s => s.category === "foreign" && s.currency === "KRW");
          if (dirty.length === 0) return prev;
          const fixed = prev.stocks.map(s => {
            if (s.category !== "foreign" || s.currency !== "KRW") return s;
            return {
              ...s,
              currency: "USD" as const,
              averagePrice: Math.round(s.averagePrice / usdRateForMigration * 10000) / 10000,
              currentPrice: 0,
              baseDate: undefined,
              purchaseExchangeRate: usdRateForMigration,
            };
          });
          const newData = { ...prev, stocks: fixed };
          saveAssetDataNotify(newData);
          return newData;
        });
      }

      if (!skipSnapshots) {
        const stockSynced = await syncTodayStockPrices(data, { silent });
        // 코인은 주식 배치(KIS rate limit)가 끝난 뒤 순차 실행
        const finalData = await syncTodayCryptoPrices(stockSynced);
        await saveSnapshots(finalData, exchangeRatesRef.current, { silent });
      }
    } finally {
      priceChainBusyRef.current--;
      if (priceChainBusyRef.current === 0) setPriceSyncSeq((n) => n + 1);
    }
  }, [initAssetData, syncTodayExchangeRate, syncTodayStockPrices, syncTodayCryptoPrices, saveSnapshots]);

  // 0→양수 전환 감지: 웰컴 가이드에서 최초 자산 추가 시 전체 동기화 실행
  const prevHasAssetsRef = useRef(false);
  useEffect(() => {
    if (!isDataLoaded) return;
    if (isBackgroundWorkBlocked()) return; // 인앱 게이트·앱 잠금 활성 시 자동 동기화 차단
    const hasAssets =
      hasAnyAssets(assetData);
    if (hasAssets && !prevHasAssetsRef.current) {
      const doSync = async () => {
        priceChainBusyRef.current++;
        try {
          await syncTodayExchangeRate();
          const stockSynced = await syncTodayStockPrices(assetData);
          const finalData = await syncTodayCryptoPrices(stockSynced);
          await saveSnapshots(finalData, exchangeRatesRef.current);
        } finally {
          priceChainBusyRef.current--;
          if (priceChainBusyRef.current === 0) setPriceSyncSeq((n) => n + 1);
        }
      };
      void doSync();
    }
    prevHasAssetsRef.current = hasAssets;
  }, [assetData, isDataLoaded, syncTodayExchangeRate, syncTodayStockPrices, syncTodayCryptoPrices, saveSnapshots]);

  // 화면 복귀 재조회(#309) — visibilitychange→visible·pageshow(persisted)만(타이머·잠금 해제 리스너 0).
  // 호출 전에 칸을 먼저 비교하고, 바뀐 단계만 silent로 1회 부른다. 칸이 같으면 어떤 함수도 부르지 않는다
  // (syncTodayStockPrices는 진입만으로 abort·dataResetVersion 증가를 일으키므로 사전 판정이 필수).
  // 같은 복귀에서 pull이 오면 initAndSync가 epoch를 올려 이쪽 응답을 버린다(최신 우선, 저장은 최신본 병합 C44).
  const resumePriceSyncInner = useCallback(async () => {
    const latest = getAssetData();
    if (!hasAnyAssets(latest)) return;
    const plan = planPriceResync({
      stocks: latest.stocks,
      crypto: latest.crypto,
      exchangeSyncDate: localStorage.getItem(STORAGE_KEYS.exchangeSyncDate),
      slots: currentPriceSlots(),
      attempts: priceAttemptsRef.current,
    });
    if (!hasResyncWork(plan)) return;
    if (plan.exchange) await syncTodayExchangeRate({ silent: true });
    const startEpoch = stockSyncEpochRef.current;
    let myEpoch = startEpoch;
    if (plan.stock) {
      const pending = syncTodayStockPrices(getAssetData(), { silent: true });
      myEpoch = stockSyncEpochRef.current; // 진입 시 동기적으로 발급된 이번 epoch
      await pending;
    }
    // 도중에 pull·데이터 교체로 새 sync가 시작됐으면 이후 단계(코인·스냅샷)를 하지 않는다 — 그쪽 사슬이 이어서 처리
    if (stockSyncEpochRef.current !== myEpoch) return;
    if (plan.coin) await syncTodayCryptoPrices(getAssetData());
    if (stockSyncEpochRef.current !== myEpoch) return;
    await saveSnapshots(getAssetData(), exchangeRatesRef.current, { silent: true });
  }, [syncTodayExchangeRate, syncTodayStockPrices, syncTodayCryptoPrices, saveSnapshots]);
  // 복귀·재갱신 사슬 종료도 완료 신호로 알린다(5.272 #607 R8) — 대기 중인 홈 굴림 flush
  const resumePriceSync = useCallback(async () => {
    try { await resumePriceSyncInner(); } finally { setPriceSyncSeq((n) => n + 1); }
  }, [resumePriceSyncInner]);

  useEffect(() => {
    if (!isDataLoaded) return;
    const trigger = createSingleFlight(resumePriceSync, () =>
      priceChainBusyRef.current === 0 && !isBackgroundWorkBlocked() && navigator.onLine !== false,
    );
    return onPageResume(() => { trigger().catch((e) => console.error(e)); });
  }, [isDataLoaded, resumePriceSync]);

  // 사용자 편집 → 오늘 일별 행 1줄 재계산(#252) + 이번 달 월 행·올해 '자동' 년도별 항목(#550).
  // 연속 편집은 묶어 1회(동기화 push 디바운스 2.5초보다 짧게 — 같은 push에 실림).
  // 계산은 getAssetData() 최신본(편집 직후 저장 완료)을 쓴다. 조건 판정은 tryRefreshTodayRow 참조
  useEffect(() => {
    const debouncer = createEditDebouncer(SNAPSHOT_REFRESH_DEBOUNCE_MS, () => {
      const todayStr = kstTodayString();
      const { daily, monthNetAsset } = refreshAfterEdit({
        last: lastSnapshotRef.current,
        blocked: saveSnapshotsBlockedRef.current || isBackgroundWorkBlocked() || isTrialMode() || isPreviewEnv(),
        todayStr,
        data: getAssetData(),
        rates: exchangeRatesRef.current,
      });
      if (!daily && monthNetAsset === null) return;
      if (monthNetAsset !== null) {
        // 올해 '자동' 항목 — 값이 바뀔 때만 저장 1회(진입 저장의 년도별 업서트와 같은 방식). 편집 신호는 쏘지 않는다(같은 편집 push에 실림)
        try {
          const year = Number(todayStr.substring(0, 4));
          setAssetData(prev => {
            const yearly = withCurrentYearAuto(prev.yearlyNetAssets, year, monthNetAsset);
            if (!yearly) return prev;
            const next = { ...prev, yearlyNetAssets: yearly };
            saveAssetDataNotify(next);
            return next;
          });
        } catch (e) {
          console.error("[Snapshot] 올해 항목 갱신 실패", e);
        }
      }
      setSnapshotVersion(v => v + 1);
    });
    window.addEventListener(ASSET_USER_EDIT_EVENT, debouncer.onEdit);
    return () => {
      window.removeEventListener(ASSET_USER_EDIT_EVENT, debouncer.onEdit);
      debouncer.dispose();
    };
  }, []);

  const checkAndApplyThemeMode = useCallback(() => {
    if (typeof window === "undefined") return;
    const urlParams = new URLSearchParams(window.location.hash.substring(1));
    const themeParam = urlParams.get("theme");
    if (themeParam === "light" || themeParam === "dark") {
      updateThemeMode(themeParam);
      setThemeMode(themeParam);
      persistThemeModeCookie(themeParam);
    }
  }, [setThemeMode]);

  // 공유 데이터 반영 공통 헬퍼
  // - 저장 → 즉시 toast → initAndSync 백그라운드(silent — 시세 결과 토스트 없음, #546)
  const applySharedData = useCallback((data: AssetData, snapshots?: AssetSnapshots, profitBasis?: ProfitBasis, nickname?: string) => {
    // 공유 반영은 교체 — 이 기기에 읽지 못하는 자산(보류)이나 읽기 전용 원문이 있으면 교체 전에 원문을 보관본에 복사한다(#534 C9). 못 하면 S6(내려받은 뒤 다시 시도)
    const startedAt = new Date().toISOString();
    if (!preserveLocalRawBeforeReplace("risk", "share")) {
      usePreserveFailedStore.getState().show(() => applySharedData(data, snapshots, profitBasis, nickname));
      return;
    }
    if (typeof nickname === "string") {
      data.nickname = nickname;
      persistNickname(nickname);
    }
    clearPhysicalAssets(); // 공유 반영은 교체 의미 — 공유 토큰에는 실물이 없으므로 로컬 실물을 비운다(#58)
    clearCashTxTags(); // 공유 토큰은 현금 거래 id를 새로 만든다 → 기존 분류 표시(#329)는 전부 고아라 키를 비운다
    saveAssetDataNotify(data, { replace: true }); // 교체 의미 — 보관본을 만든 뒤라 현재 보류를 붙이지 않고, 읽기 전용 원문도 교체한다
    if (snapshots) {
      try {
        localStorage.setItem(STORAGE_KEYS.dailySnapshots, JSON.stringify(snapshots.daily));
        localStorage.setItem(STORAGE_KEYS.monthlySnapshots, JSON.stringify(snapshots.monthly));
      } catch { /* 무시 */ }
    }
    // 공유자가 선택한 종가 기준 옵션 적용 (localStorage + store 동시 갱신)
    if (profitBasis) useProfitBasisStore.getState().setBasis(profitBasis);
    // 완료 토스트 1개에 [되돌리기](5.249) — 방금 만든 '공유 링크 반영 전' 보관본의 미리보기를 연다(바로 바꾸지 않음). 같은 내용이라 쌓지 않았으면 없음
    const undoAt = readArchivedRaw().find((e) => e.reason === "share" && e.at >= startedAt)?.at;
    notify.success(MSG.SHARED_DATA_LOADED, undoAt ? { id: SHARE_UNDO_TOAST_ID, duration: 6000, action: { label: "되돌리기", onClick: () => { window.dispatchEvent(new CustomEvent("open-restore-preview", { detail: { at: undoAt } })); } } } : undefined);
    notifyAssetUserEdit(); // 공유 데이터 반영은 사용자 행동 — 동기화 push 트리거
    setSnapshotVersion(v => v + 1);
    skipAllTutorialSteps();
    tutorialStore.getState().initTutorial();
    checkAndApplyThemeMode();
    void initAndSync(data, { silent: true }); // 시세 결과 토스트가 위 완료 토스트의 [되돌리기]를 덮지 않게(#546, 갱신은 그대로)
  }, [initAndSync, checkAndApplyThemeMode]);

  // ─── [이벤트 핸들러] ────────────────────────────────────────────────────────

  // 공유 토큰 처리 공통 함수: 토큰 해소 → 파싱 → PIN/데이터/실패 분기
  const processShareToken = useCallback(async (rawTokenStr: string) => {
    setIsSharePending(true);
    // URLSearchParams는 '+'를 공백으로 변환하므로 복구 후 Short URL 해소
    const rawToken = rawTokenStr.replace(/ /g, "+");
    const shareTokenRes = await resolveShareToken(rawToken);

    if (!shareTokenRes) {
      track("share_restore", { result: "invalid" });
      window.location.replace("/invalid-access");
      return;
    }

    const result = await parseShareToken(shareTokenRes.token, undefined, shareTokenRes.localKey);

    if (result && "pinRequired" in result) {
      pinAttemptsRef.current = 0;
      setPendingToken(shareTokenRes);
      setShowPinPrompt(true);
      // 해시 제거는 PIN 확정/취소(handlePinConfirm·handlePinCancel) 시 수행.
      // (PIN 다이얼로그가 열리는 틱에 Next 패치 replaceState 호출 시 Radix 즉시 닫힘 버그 → 제거 시점 분리)
      return;
    }

    if (result && "data" in result) {
      applySharedData(result.data, result.snapshots, result.profitBasis, result.nickname);
      setIsSharePending(false);
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      track("share_restore", { result: "success" });
    } else {
      track("share_restore", { result: "invalid" });
      window.location.replace("/invalid-access");
    }
  }, [applySharedData]);

  // hashchange: 마운트 이후 URL 해시 변경 감지 (Short URL 지원)
  const handleHashChange = useCallback(async () => {
    if (isPwaLocked()) return; // 잠금화면 뒤에서 공유 토큰이 적용되지 않도록
    checkAndApplyThemeMode();
    const shareTokenRaw = new URLSearchParams(window.location.hash.substring(1)).get("share");
    if (!shareTokenRaw) return;
    const action = decideShareEntry({ source: "hashchange", hasToken: true, standalone: isStandaloneDisplay(), hasLocalAssets: hasAnyAssets(getAssetData()) });
    if (action === "confirm") {
      // 5.236: 토큰 GET(소진) 전에 확인 — 취소하면 해시만 제거(링크 재사용 가능)
      requestImport(false, () => { void processShareToken(shareTokenRaw); }, {
        confirmUnlinked: true, kind: "share",
        onCancel: () => {
          track("share_restore", { result: "declined" });
          window.history.replaceState(null, "", window.location.pathname + window.location.search);
        },
      });
      return;
    }
    await processShareToken(shareTokenRaw);
  }, [processShareToken, checkAndApplyThemeMode]);

  // storage: 다른 탭에서 localStorage 변경 감지
  // 잠금 중에는 주입하지 않는다 — assetData가 채워지면 부동산 갱신 등 파생 effect가 연쇄 발화한다
  const handleStorageChange = useCallback(() => {
    if (isPwaLocked()) return;
    markMainSeen(); // 다른 탭의 변경을 이 탭 상태로 가져오는 지점 — 이후 저장은 낡은 탭 병합 대상이 아니다
    setAssetData(getAssetData());
  }, []);

  // PIN Dialog 확인
  const handlePinConfirm = useCallback(async () => {
    if (!pendingToken) return;
    if (inputPin.length !== 4) {
      notify.error(MSG.PIN_INVALID_LENGTH);
      return;
    }

    const result = await parseShareToken(pendingToken.token, inputPin, pendingToken.localKey);
    if (result && "data" in result) {
      applySharedData(result.data, result.snapshots, result.profitBasis, result.nickname);
      setIsSharePending(false);
      setShowPinPrompt(false);
      setPendingToken(null);
      setInputPin("");
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      track("share_restore", { result: "success" });
    } else {
      // 1회용 링크: 받아 둔 암호문으로 PIN 재입력(총 5회). 간편 공유(v72Z·v73A): 오답 즉시 invalid-access(5.112 동작). 구 v71P 등: 기존처럼 토스트 후 재입력
      pinAttemptsRef.current += 1;
      track("share_restore", { result: "pin_mismatch" });
      if (pinMismatchGoesInvalid(pendingToken.token, pendingToken.once, pinAttemptsRef.current)) {
        window.location.replace("/invalid-access");
        return;
      }
      notify.error(MSG.PIN_MISMATCH);
      setInputPin("");
      setTimeout(() => otpRef.current?.focus(), 100);
    }
  }, [pendingToken, inputPin, applySharedData]);

  const handlePinCancel = useCallback(() => {
    track("share_restore", { result: "cancel" });
    setShowPinPrompt(false);
    setPendingToken(null);
    setInputPin("");
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    setIsSharePending(false);
    initAndSync(getAssetData());
  }, [initAndSync]);

  // ─── [이벤트 리스너 등록] ───────────────────────────────────────────────────

  // 부트스트랩 — 마이그레이션·환율 hydrate·monthly 백필·Share Target 변환·진입 분기를 한 덩어리로 묶는다.
  // 잠금 중이면 마운트에서 건너뛰고 **해제 시 unlockAndLoad가 이 함수를 호출**한다(세션당 1회).
  // 개별 항목을 unlockAndLoad에 하나씩 옮겨 적으면 반드시 빠뜨린다 — 단일 함수가 요점.
  const bootstrapDoneRef = useRef(false);
  const runBootstrap = useCallback(async () => {
    if (bootstrapDoneRef.current) return;
    bootstrapDoneRef.current = true;
    migrateStorageKeys();
    prunePeriodProfitCache(); // 옛 기간별 수익 캐시 키 정리 (현재 유효 토큰만 유지)
    // 마운트 즉시: localStorage 환율을 state에 반영
    // syncTodayExchangeRate가 자기완결적으로 환율 state를 보장하지만,
    // INITIAL_SYNC_DELAY_MS 지연 전에 기본값(1430/930)이 표시되는 것을 방지
    const savedRates = localStorage.getItem(STORAGE_KEYS.exchangeRate);
    if (savedRates) {
      try {
        const parsed = JSON.parse(savedRates);
        if (typeof parsed === "number") {
          setExchangeRatesState({ USD: parsed, JPY: 930 });
        } else {
          setExchangeRatesState({ USD: parsed.USD || 1380, JPY: parsed.JPY || 930 });
        }
      } catch {
        setExchangeRatesState({ USD: parseFloat(savedRates) || 1380, JPY: 930 });
      }
    }
    const savedDate = localStorage.getItem(STORAGE_KEYS.exchangeSyncDate);
    if (savedDate) setExchangeRateDate(savedDate);

    // 원타임 마이그레이션: 기존 dailySnapshots에서 monthlySnapshots 초기 생성
    if (!localStorage.getItem(STORAGE_KEYS.monthlySnapshots)) {
      try {
        const rawDaily = localStorage.getItem(STORAGE_KEYS.dailySnapshots);
        if (rawDaily) {
          const allDaily: DailyAssetSnapshot[] = JSON.parse(rawDaily);
          const currentYear = new Date().getFullYear().toString();
          const monthMap = new Map<string, DailyAssetSnapshot>();
          allDaily.filter(s => s.date.startsWith(currentYear)).forEach(s => {
            const month = s.date.substring(0, 7);
            const existing = monthMap.get(month);
            if (!existing || s.date > existing.date) monthMap.set(month, s);
          });
          const monthly: MonthlyAssetSnapshot[] = Array.from(monthMap.entries()).map(([month, snap]) => ({
            month, netAsset: snap.netAsset, financialAsset: snap.financialAsset,
          }));
          setItemRelievingArchive(STORAGE_KEYS.monthlySnapshots, JSON.stringify(monthly));
        }
      } catch { /* 마이그레이션 실패 무시 */ }
    }

    // 초기 진입 분기 (Short URL 및 PWA Share Target 지원)
    if (typeof window !== "undefined") {
      try {
        const searchParams = new URLSearchParams(window.location.search);
        const sharedUrl = searchParams.get("url") || searchParams.get("text") || "";
        if (sharedUrl) {
          const hashIdx = sharedUrl.indexOf("#");
          if (hashIdx >= 0) {
            window.location.hash = sharedUrl.substring(hashIdx);
          }
        }
      } catch (_) { /* 무시 */ }
    }

    checkAndApplyThemeMode();
    const shareTokenRaw = new URLSearchParams(window.location.hash.substring(1)).get("share");
    const localData = getAssetData();
    const hasLocalAssets =
      hasAnyAssets(localData);

    // 5.251(#548): 업그레이드 첫 실행의 보관 토스트 [보기]가 떠 있으면 뒤따르는 시세 결과 토스트가 덮지 않게 silent(#546 패턴)
    const entryAction = decideShareEntry({ source: "entry", hasToken: !!shareTokenRaw, standalone: isStandaloneDisplay(), hasLocalAssets });
    if (entryAction === "ignore") {
      track("share_restore", { result: "ignored" });
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      await initAndSync(localData, { silent: hasActionToast() });
      return;
    }
    if (entryAction === "confirm" && shareTokenRaw) {
      // 5.236: 토큰 GET(소진) 전에 확인 — 취소하면 로컬 데이터로 평소 진입, 링크는 그대로 재사용 가능
      requestImport(false, () => { void processShareToken(shareTokenRaw); }, {
        confirmUnlinked: true, kind: "share",
        onCancel: () => {
          track("share_restore", { result: "declined" });
          window.history.replaceState(null, "", window.location.pathname + window.location.search);
          setIsSharePending(false);
          void initAndSync(localData, { silent: hasActionToast() });
        },
      });
      return;
    }

    if (!shareTokenRaw) {
      // 케이스 1: 공유 토큰 없음 (일반 진입)
      await initAndSync(localData, { silent: hasActionToast() });
      return;
    }
    // 케이스 2~5: 공유 토큰 처리
    await processShareToken(shareTokenRaw);
  }, [processShareToken, initAndSync, checkAndApplyThemeMode]);

  // hashchange 리스너는 잠금 여부와 무관하게 항상 등록한다 — 잠금 때문에 미등록되면
  // 해제 후에도 영영 붙지 않아 `#share=` 수신·테마 해시가 세션 내내 죽는다(핸들러가 잠금을 가드).
  useEffect(() => {
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, [handleHashChange]);

  useEffect(() => {
    if (isPwaLocked()) return; // 잠금 중이면 해제 시 unlockAndLoad가 부트스트랩을 수행
    void runBootstrap();
  }, [runBootstrap]);

  // storage 변경 감지 리스너 등록
  useEffect(() => {
    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, [handleStorageChange]);

  // 닉네임 변경 감지 리스너 등록 (React 상태 동기화)
  useEffect(() => {
    const handleNicknameChange = () => {
      setAssetData(prev => {
        const latest = getAssetData();
        return { ...prev, nickname: latest.nickname };
      });
    };
    window.addEventListener(NICKNAME_EVENT, handleNicknameChange);
    return () => window.removeEventListener(NICKNAME_EVENT, handleNicknameChange);
  }, []);

  // ─── [자산 데이터 CRUD] ──────────────────────────────────────────────────────

  // 저장
  const saveData = useCallback((data: AssetData) => {
    // 사용자가 마지막 항목까지 직접 지운 편집 — 비어 있는 payload의 push를 이번 실행에서 허용한다(push 차단 (b)의 예외, #534)
    const emptied = collectAssetIds(data).length === 0 && collectAssetIds(getAssetData()).length > 0;
    const success = saveAssetData(data);
    if (success) {
      if (emptied) allowEmptyPush();
      setAssetData({ ...data, lastUpdated: new Date().toISOString() });
      // 사용자 명시 편집 신호 — 클라우드 동기화 push 트리거
      notifyAssetUserEdit();
    }
    return success;
  }, []);

  // 새로고침 — 모든 데이터 삭제/외부 리셋 경로에서 호출됨
  // 진행 중인 주식 동기화 + profit ref 호출을 모두 취소해
  // 응답이 빈 state를 덮어쓰거나 stale 캐시를 만드는 것을 방지
  const refreshData = useCallback(() => {
    stockSyncEpochRef.current++;
    stockSyncAbortRef.current?.abort();
    cryptoSyncEpochRef.current++;
    cryptoSyncAbortRef.current?.abort();
    abortAllProfitFetches("refreshData");
    saveSnapshotsBlockedRef.current = true;
    lastSnapshotRef.current = null; // 복원·리셋 직후엔 재계산 금지(새 동기화의 saveSnapshots 성공 전까지)
    setDataResetVersion(v => v + 1);
    markMainSeen();
    setAssetData(getAssetData());
  }, []);

  // 외부에서 localStorage 스냅샷을 직접 갱신한 뒤 차트 재구독을 트리거할 때 사용
  const bumpSnapshotVersion = useCallback(() => {
    setSnapshotVersion(v => v + 1);
  }, []);

  // 부동산
  const addRealEstate = useCallback(
    (realEstate: RealEstate) => {
      const newData = { ...assetData, realEstate: [...assetData.realEstate, realEstate] };
      return saveData(newData);
    },
    [assetData, saveData]
  );

  const updateRealEstate = useCallback(
    (id: string, realEstate: Partial<RealEstate>) => {
      const newData = {
        ...assetData,
        realEstate: assetData.realEstate.map((item) => (item.id === id ? { ...item, ...realEstate } : item)),
      };
      return saveData(newData);
    },
    [assetData, saveData]
  );

  const deleteRealEstate = useCallback(
    (id: string) => {
      const newData = { ...assetData, realEstate: assetData.realEstate.filter((item) => item.id !== id) };
      track("asset_delete", { asset_type: "real_estate" });
      return saveData(newData);
    },
    [assetData, saveData]
  );

  // 실물 자산(#58) — 저장은 saveData → saveAssetData 한 곳(분리 키 처리는 거기서)
  const addPhysicalAsset = useCallback(
    (item: PhysicalAsset) => saveData({ ...assetData, physicalAssets: [...(assetData.physicalAssets ?? []), item] }),
    [assetData, saveData]
  );

  const updatePhysicalAsset = useCallback(
    (id: string, patch: Partial<PhysicalAsset>) =>
      saveData({ ...assetData, physicalAssets: (assetData.physicalAssets ?? []).map((item) => (item.id === id ? { ...item, ...patch } : item)) }),
    [assetData, saveData]
  );

  const deletePhysicalAsset = useCallback(
    (id: string) => {
      track("asset_delete", { asset_type: "physical" });
      return saveData({ ...assetData, physicalAssets: (assetData.physicalAssets ?? []).filter((item) => item.id !== id) });
    },
    [assetData, saveData]
  );

  // 접속 시 부동산 실거래 추정치 자동 갱신 (S-4.21) — 주식 현재가와 동일 취지.
  // 지원 종류(dataset)이고 주소 또는 시군구코드가 있으면 대상. regionCode 없으면 주소를 먼저 해석해 채운다.
  // 최초 로드 1회. marketEstimate·regionCode·legalDong·complexName은 sync 비교 제외라 push 핑퐁 없음.
  const realEstateRefreshedRef = useRef(false);
  useEffect(() => {
    if (realEstateRefreshedRef.current) return;
    // 게이트(인앱·앱잠금) 뒤에서 /api/realestate 요청·저장이 돌지 않도록 차단.
    // ref를 세우기 전에 return해야 해제 후 정상 실행된다.
    if (!isDataLoaded || isBackgroundWorkBlocked()) return;
    const eligible = assetData.realEstate.filter(
      (r) => realEstateTradeDataset[r.type] && (r.regionCode || r.address),
    );
    if (eligible.length === 0) return;
    realEstateRefreshedRef.current = true;
    (async () => {
      const patches: Record<string, Partial<RealEstate>> = {};
      for (const r of eligible) {
        const info = realEstateTradeDataset[r.type]!;
        let lawd = r.regionCode;
        let legalDong = r.legalDong;
        let complexName = r.complexName;
        let jibun: string | undefined;
        const patch: Partial<RealEstate> = {};
        // 시군구코드가 없으면 주소 해석으로 채움(1회 확정 후 저장 → 다음 접속엔 재해석 불필요)
        // 지번은 저장하지 않는 파생 검색 키 — 지번 일치가 가장 강한 매칭 신호라 매 갱신 시 주소를 해석해 확보
        if (r.address) {
          try {
            const rr = await fetch(`/api/realestate?op=resolve&query=${encodeURIComponent(r.address)}`);
            const rj = await rr.json();
            if (rj.jibun) jibun = rj.jibun;
            // 저장된 시군구코드가 현재 주소의 해석 결과와 다르면 주소가 바뀐 것 —
            // 옛 코드를 유지하면 새 주소의 지번에 옛 시군구를 섞어 다른 지역 시세를 매칭한다.
            // 같은 주소를 다시 해석하면 같은 코드가 나오므로, 불일치는 곧 주소 변경 신호다.
            const stale = !!(lawd && rj.lawdCd && rj.lawdCd !== lawd);
            if ((!lawd || stale) && rj.lawdCd) {
              lawd = rj.lawdCd;
              // 주소가 바뀐 경우엔 옛 법정동·단지명도 함께 버린다(같은 이유)
              legalDong = (stale ? rj.legalDong : legalDong || rj.legalDong) || undefined;
              // 단지명은 주소 해석이 준 건물명만 신뢰 — 자산 이름(별칭)을 단지명으로 쓰면 매칭 키가 오염된다
              complexName = (stale ? rj.buildingName : complexName || rj.buildingName) || undefined;
              patch.regionCode = lawd;
              patch.legalDong = legalDong;
              patch.complexName = complexName;
            }
          } catch { /* graceful */ }
        }
        if (!lawd) continue;
        // 매칭에 쓴 검색 키가 저장돼 있지 않으면 함께 기록 — 다음 접속부터 재해석 불필요
        if (legalDong && !r.legalDong) patch.legalDong = legalDong;
        if (complexName && !r.complexName) patch.complexName = complexName;
        const params = new URLSearchParams({ op: "estimate", dataset: info.dataset, lawd, matchBy: info.matchBy, areaKind: info.areaKind });
        if (complexName) params.set("complexName", complexName);
        if (legalDong) params.set("legalDong", legalDong);
        if (jibun) params.set("jibun", jibun);
        if (r.exclusiveArea) params.set("area", String(r.exclusiveArea));
        try {
          const res = await fetch(`/api/realestate?${params.toString()}`);
          const e = await res.json();
          // 추정가가 그대로여도 근거 필드가 비어 있으면 갱신 — 기존 물건에 근거가 영영 안 채워지는 문제 방지
          // (면적·등급은 나중에 추가된 필드라 기존 물건에서 항상 undefined다)
          const needsEvidence = r.marketEstimateComplexName === undefined
            && r.marketEstimateLegalDong === undefined
            && r.marketEstimateFloor === undefined;
          const needsAreaOrGrade = r.marketEstimateArea === undefined || r.marketEstimateGrade === undefined;
          if (e.estimate && (e.estimate !== r.marketEstimate || e.date !== r.marketEstimateDate
            || e.grade !== r.marketEstimateGrade || needsEvidence || needsAreaOrGrade)) {
            patch.marketEstimate = e.estimate;
            patch.marketEstimateDate = e.date || undefined;
            patch.marketEstimateSource = e.source || undefined;
            patch.marketEstimateComplexName = e.matchedComplexName || undefined;
            patch.marketEstimateLegalDong = e.matchedLegalDong || undefined;
            patch.marketEstimateFloor = e.matchedFloor ?? undefined;
            patch.marketEstimateArea = e.matchedArea ?? undefined;
            patch.marketEstimateGrade = e.grade || undefined;
            patch.marketEstimateSampleCount = e.sampleCount ?? undefined;
          } else if (!e.error && e.estimate == null && r.marketEstimate !== undefined) {
            // 정상 응답인데 매칭 실패 → 예전에 저장된 추정·근거를 지운다.
            // (안 지우면 매칭 기준이 강화돼도 옛 오매칭 값이 화면에 영구 잔존한다)
            // e.error·네트워크 실패(catch)는 일시 장애이므로 기존 값을 보존한다.
            patch.marketEstimate = undefined;
            patch.marketEstimateDate = undefined;
            patch.marketEstimateSource = undefined;
            patch.marketEstimateComplexName = undefined;
            patch.marketEstimateLegalDong = undefined;
            patch.marketEstimateFloor = undefined;
            patch.marketEstimateArea = undefined;
            patch.marketEstimateGrade = undefined;
            patch.marketEstimateSampleCount = undefined;
          }
        } catch { /* graceful */ }
        if (Object.keys(patch).length > 0) patches[r.id] = patch;
      }
      if (Object.keys(patches).length === 0) return;
      setAssetData((prev) => {
        const next = { ...prev, realEstate: prev.realEstate.map((item) => (patches[item.id] ? { ...item, ...patches[item.id] } : item)) };
        saveAssetDataNotify(next);
        return next;
      });
    })();
  }, [assetData.realEstate, isDataLoaded]);

  // 주식
  const addStock = useCallback(
    (stock: Stock) => {
      const newData = { ...assetData, stocks: [...assetData.stocks, stock] };
      return saveData(newData);
    },
    [assetData, saveData]
  );

  const updateStock = useCallback(
    (id: string, stock: Partial<Stock>) => {
      const newData = {
        ...assetData,
        stocks: assetData.stocks.map((item) => (item.id === id ? { ...item, ...stock } : item)),
      };
      return saveData(newData);
    },
    [assetData, saveData]
  );

  // 묶음 삭제 본체 — saveData 1회. 거래 정리 규칙은 planDeleteStocks 주석 참조(2026-08 거래 정리 + #109 평가액 0 예외)
  const deleteStocks = useCallback(
    (ids: string[]) => {
      track("asset_delete", { asset_type: "stock" });
      return saveData(planDeleteStocks(assetData, ids, exchangeRates));
    },
    [assetData, exchangeRates, saveData]
  );

  const deleteStock = useCallback((id: string) => deleteStocks([id]), [deleteStocks]);

  // 코인
  const addCrypto = useCallback(
    (crypto: Crypto) => {
      const newData = { ...assetData, crypto: [...assetData.crypto, crypto] };
      return saveData(newData);
    },
    [assetData, saveData]
  );

  const updateCrypto = useCallback(
    (id: string, crypto: Partial<Crypto>) => {
      const newData = {
        ...assetData,
        crypto: assetData.crypto.map((item) => (item.id === id ? { ...item, ...crypto } : item)),
      };
      return saveData(newData);
    },
    [assetData, saveData]
  );

  const deleteCryptos = useCallback(
    (ids: string[]) => {
      track("asset_delete", { asset_type: "crypto" });
      return saveData(planDeleteCryptos(assetData, ids, exchangeRates));
    },
    [assetData, exchangeRates, saveData]
  );

  const deleteCrypto = useCallback((id: string) => deleteCryptos([id]), [deleteCryptos]);

  // 현금
  const addCash = useCallback(
    (cash: Cash) => {
      const newData = { ...assetData, cash: [...assetData.cash, cash] };
      return saveData(newData);
    },
    [assetData, saveData]
  );

  const updateCash = useCallback(
    (id: string, cash: Partial<Cash>) => {
      const newData = {
        ...assetData,
        cash: assetData.cash.map((item) => (item.id === id ? { ...item, ...cash } : item)),
      };
      return saveData(newData);
    },
    [assetData, saveData]
  );

  const deleteCash = useCallback(
    (id: string) => {
      // 계좌 삭제 시 그 계좌를 참조하는 입출금 로그도 함께 정리한다 — 안 지우면
      // reflectedCashInflow가 삭제된 계좌로의 반영 입금을 영원히 income으로 집계하는데,
      // 그 계좌의 잔액은 cost.total에서 이미 사라져 income과 정확히 크기가 같고 부호만
      // 반대인 "현금 감소(추정)" 잔차가 짝으로 새어나간다(2026-08 P1 회귀, 실사용 재현).
      const newData = {
        ...assetData,
        cash: assetData.cash.filter((item) => item.id !== id),
        cashTransactions: (assetData.cashTransactions || []).filter((t) => t.cashId !== id),
      };
      track("asset_delete", { asset_type: "cash" });
      const ok = saveData(newData);
      // 함께 지운 입출금의 분류 표시(#329)도 제거 — 저장이 끝난 뒤에만(실패하면 표시를 남긴다)
      if (ok) removeCashTxTags((assetData.cashTransactions || []).filter((t) => t.cashId === id).map((t) => t.id));
      return ok;
    },
    [assetData, saveData]
  );

  // 대출
  const addLoan = useCallback(
    (loan: Loan) => {
      const newData = { ...assetData, loans: [...assetData.loans, loan] };
      return saveData(newData);
    },
    [assetData, saveData]
  );

  const updateLoan = useCallback(
    (id: string, updatedLoan: Partial<Loan>) => {
      const newData = {
        ...assetData,
        loans: assetData.loans.map((item) => (item.id === id ? { ...item, ...updatedLoan } : item)),
      };
      return saveData(newData);
    },
    [assetData, saveData]
  );

  const deleteLoan = useCallback(
    (id: string) => {
      // 대출 삭제 시 그 대출을 참조하는 상환/추가대출 로그도 함께 정리한다 — deleteCash와 동일한
      // 이유(2026-08 수정), reflectedLoanFlow가 삭제된 대출의 반영 거래를 영원히 집계하지 않도록.
      const newData = {
        ...assetData,
        loans: assetData.loans.filter((item) => item.id !== id),
        loanTransactions: (assetData.loanTransactions || []).filter((t) => t.loanId !== id),
      };
      track("asset_delete", { asset_type: "loan" });
      return saveData(newData);
    },
    [assetData, saveData]
  );

  // 년도별 순자산
  const addYearlyNetAsset = useCallback(
    (yearlyNetAsset: YearlyNetAsset) => {
      const newData = {
        ...assetData,
        yearlyNetAssets: [
          ...assetData.yearlyNetAssets.filter(y => y.year !== yearlyNetAsset.year),
          yearlyNetAsset,
        ].sort((a, b) => a.year - b.year),
      };
      return saveData(newData);
    },
    [assetData, saveData]
  );

  const updateYearlyNetAsset = useCallback(
    (year: number, yearlyNetAsset: Partial<YearlyNetAsset>) => {
      const newData = {
        ...assetData,
        yearlyNetAssets: assetData.yearlyNetAssets.map((item) =>
          item.year === year ? { ...item, ...yearlyNetAsset } : item
        ),
      };
      return saveData(newData);
    },
    [assetData, saveData]
  );

  const deleteYearlyNetAsset = useCallback(
    (year: number) => {
      const newData = {
        ...assetData,
        yearlyNetAssets: assetData.yearlyNetAssets.filter((item) => item.year !== year),
      };
      track("asset_delete", { asset_type: "yearly_net_asset" });
      return saveData(newData);
    },
    [assetData, saveData]
  );

  // ─── [거래 내역] ─────────────────────────────────────────────────────────────

  const addTransaction = useCallback(
    (tx: Transaction) => {
      const newData = {
        ...assetData,
        // 보존 기간(3년) 초과 로그는 저장 시 자동 정리
        transactions: pruneTransactions([...(assetData.transactions || []), tx]),
      };
      return saveData(newData);
    },
    [assetData, saveData]
  );

  const deleteTransaction = useCallback(
    (txId: string) => {
      const newData = {
        ...assetData,
        transactions: (assetData.transactions || []).filter((t) => t.id !== txId),
      };
      track("transaction_delete", { asset_type: "stock", result: "unreflected" });
      return saveData(newData);
    },
    [assetData, saveData]
  );

  // 거래 추가 + 종목 포지션 갱신을 단일 저장으로 처리 (두 번 saveData 시 stale-closure가
  // 먼저 저장한 transactions를 덮어쓰는 문제 방지)
  const addTransactionWithPosition = useCallback(
    (tx: Transaction, stockId: string, patch: Partial<Stock>, link?: LinkChoice, flow?: LinkFlowOpts) => {
      let newData: AssetData = {
        ...assetData,
        transactions: pruneTransactions([...(assetData.transactions || []), tx]),
        stocks: assetData.stocks.map((s) => (s.id === stockId ? { ...s, ...patch } : s)),
      };
      // 연결 계좌: 짝 기록·잔액 패치는 buildLink가 만들고, 거래와 함께 saveData 1회로 저장한다(실패/가드 불통과면 전부 미저장)
      if (link) {
        const b = buildLinkWithSupply(newData, stockLinkTrade(tx), link, flow);
        if (!b.ok) return false;
        newData = b.data;
      }
      return saveData(newData);
    },
    [assetData, saveData]
  );

  // 여러 거래 + 다종목 포지션 갱신을 단일 저장으로 처리 (스크린샷 일괄 등록 — 루프 stale-closure 방지)
  // newStocks: 증권사 분할 등으로 새로 생성된 보유 종목(이미 최종 포지션이 반영된 상태)
  const addTransactionsBatch = useCallback(
    (
      txs: Transaction[],
      patches: { stockId: string; patch: Partial<Stock> }[],
      newStocks: Stock[] = [],
      link?: LinkChoice,
      flow?: LinkFlowOpts
    ) => {
      const patchMap = new Map(patches.map((p) => [p.stockId, p.patch]));
      let newData: AssetData = {
        ...assetData,
        transactions: pruneTransactions([...(assetData.transactions || []), ...txs]),
        stocks: [
          ...assetData.stocks.map((s) => (patchMap.has(s.id) ? { ...s, ...patchMap.get(s.id)! } : s)),
          ...newStocks,
        ],
      };
      if (link) {
        // 거래마다 현금 짝 1개, 부족분은 순매수 합계 기준 합산 1건(#577). 기록만 남기는(미반영) 거래는 짝을 만들지 않는다
        const linkTrades = txs.filter((t) => t.reflected && isLinkDateAllowed(t.date)).map(stockLinkTrade);
        if (linkTrades.length > 0) {
          const b = buildLinksBatch(newData, linkTrades, link, flow);
          if (!b.ok) return false;
          newData = b.data;
        }
      }
      return saveData(newData);
    },
    [assetData, saveData]
  );

  // 거래 삭제 + 포지션 롤백을 단일 저장으로 처리 (동일 사유)
  const deleteTransactionWithPosition = useCallback(
    (txId: string, stockId: string, patch: Partial<Stock>, opts?: { revertLink?: boolean }) => {
      let newData: AssetData = {
        ...assetData,
        transactions: (assetData.transactions || []).filter((t) => t.id !== txId),
        stocks: assetData.stocks.map((s) => (s.id === stockId ? { ...s, ...patch } : s)),
      };
      if (opts?.revertLink) newData = removeLink(newData, txId).data; // 짝 기록 삭제 + 잔액 역가감(없으면 그대로)
      track("transaction_delete", { asset_type: "stock", result: "rollback" });
      return saveData(newData);
    },
    [assetData, saveData]
  );

  // ─── [현금 입출금 내역] ───────────────────────────────────────────────────────
  // 미반영 기록만 추가(잔액 무변경 — 과거 소급 로그)
  // tag(#329 받은 배당 기록) — 분류 표시는 분리 키(cash-tx-tags)에 **먼저** 쓰고 거래를 저장한다(같은 push payload에 함께 실린다).
  // 표시 쓰기 실패 = 저장 중단(false), 거래 저장 실패 = 방금 쓴 표시 회수. 거래 레코드에는 아무 필드도 더하지 않는다
  const saveTaggedCashTx = useCallback(
    (tx: CashTransaction, newData: AssetData, tag?: CashTxDividendInput) => {
      if (!tag) return saveData(newData);
      try {
        putDividendTag(tx.id, tag.stock);
      } catch {
        return false;
      }
      const ok = saveData(newData);
      if (!ok) removeCashTxTags([tx.id]);
      return ok;
    },
    [saveData]
  );

  const addCashTransaction = useCallback(
    (tx: CashTransaction, tag?: CashTxDividendInput) => {
      const newData = {
        ...assetData,
        cashTransactions: pruneCashTransactions([...(assetData.cashTransactions || []), tx]),
      };
      return saveTaggedCashTx(tx, newData, tag);
    },
    [assetData, saveTaggedCashTx]
  );

  // 입출금 기록 + 현금 잔액 가감을 단일 저장으로 (두 번 saveData 시 stale-closure 방지, 주식 대칭)
  const addCashTransactionWithBalance = useCallback(
    (tx: CashTransaction, cashId: string, patch: Partial<Cash>, tag?: CashTxDividendInput) => {
      const newData = {
        ...assetData,
        cashTransactions: pruneCashTransactions([...(assetData.cashTransactions || []), tx]),
        cash: assetData.cash.map((c) => (c.id === cashId ? { ...c, ...patch } : c)),
      };
      return saveTaggedCashTx(tx, newData, tag);
    },
    [assetData, saveTaggedCashTx]
  );

  // 입출금 삭제 + 잔액 역가감 단일 저장
  const deleteCashTransactionWithBalance = useCallback(
    (txId: string, cashId: string, patch: Partial<Cash>) => {
      const newData = {
        ...assetData,
        cashTransactions: (assetData.cashTransactions || []).filter((t) => t.id !== txId),
        cash: assetData.cash.map((c) => (c.id === cashId ? { ...c, ...patch } : c)),
      };
      track("transaction_delete", { asset_type: "cash", result: "rollback" });
      const ok = saveData(newData);
      if (ok) removeCashTxTags([txId]); // 분류 표시(#329)도 함께 제거
      return ok;
    },
    [assetData, saveData]
  );

  // 미반영 거래 삭제(잔액 무변경)
  const deleteCashTransaction = useCallback(
    (txId: string) => {
      const newData = {
        ...assetData,
        cashTransactions: (assetData.cashTransactions || []).filter((t) => t.id !== txId),
      };
      track("transaction_delete", { asset_type: "cash", result: "unreflected" });
      const ok = saveData(newData);
      if (ok) removeCashTxTags([txId]); // 분류 표시(#329)도 함께 제거
      return ok;
    },
    [assetData, saveData]
  );

  // ─── [대출 상환/추가 대출 내역] ─────────────────────────────────────────────────
  // 미반영 기록만 추가(잔액 무변경 — 과거 소급 로그)
  const addLoanTransaction = useCallback(
    (tx: LoanTransaction) => {
      const newData = {
        ...assetData,
        loanTransactions: pruneLoanTransactions([...(assetData.loanTransactions || []), tx]),
      };
      return saveData(newData);
    },
    [assetData, saveData]
  );

  // 상환/추가대출 기록 + 대출 잔액 가감을 단일 저장으로 (두 번 saveData 시 stale-closure 방지, 현금 대칭)
  const addLoanTransactionWithBalance = useCallback(
    (tx: LoanTransaction, loanId: string, patch: Partial<Loan>) => {
      const newData = {
        ...assetData,
        loanTransactions: pruneLoanTransactions([...(assetData.loanTransactions || []), tx]),
        loans: assetData.loans.map((l) => (l.id === loanId ? { ...l, ...patch } : l)),
      };
      return saveData(newData);
    },
    [assetData, saveData]
  );

  // 기록 삭제 + 잔액 역가감 단일 저장
  const deleteLoanTransactionWithBalance = useCallback(
    (txId: string, loanId: string, patch: Partial<Loan>) => {
      const newData = {
        ...assetData,
        loanTransactions: (assetData.loanTransactions || []).filter((t) => t.id !== txId),
        loans: assetData.loans.map((l) => (l.id === loanId ? { ...l, ...patch } : l)),
      };
      track("transaction_delete", { asset_type: "loan", result: "rollback" });
      return saveData(newData);
    },
    [assetData, saveData]
  );

  // 미반영 거래 삭제(잔액 무변경)
  const deleteLoanTransaction = useCallback(
    (txId: string) => {
      const newData = {
        ...assetData,
        loanTransactions: (assetData.loanTransactions || []).filter((t) => t.id !== txId),
      };
      track("transaction_delete", { asset_type: "loan", result: "unreflected" });
      return saveData(newData);
    },
    [assetData, saveData]
  );

  // ─── [암호화폐 매수/매도 내역] (S-4.25) ──────────────────────────────────────
  // 현금·대출과 달리 잔액 선형 가감이 아니라 수량×평단 가중평균(주식과 동형) — patch는
  // computeNewPosition으로 호출부가 미리 계산해 넘긴다(주식 addTransactionWithPosition과 동일 계약).
  // 미반영 기록만 추가(포지션 무변경 — 과거 소급 로그)
  const addCryptoTransaction = useCallback(
    (tx: CryptoTransaction) => {
      const newData = {
        ...assetData,
        cryptoTransactions: pruneTransactions([...(assetData.cryptoTransactions || []), tx]),
      };
      return saveData(newData);
    },
    [assetData, saveData]
  );

  // 거래 기록 + 코인 포지션(수량·평단) 갱신을 단일 저장으로 (stale-closure 방지, 주식 대칭)
  const addCryptoTransactionWithPosition = useCallback(
    (tx: CryptoTransaction, cryptoId: string, patch: Partial<Crypto>, link?: LinkChoice, flow?: LinkFlowOpts) => {
      let newData: AssetData = {
        ...assetData,
        cryptoTransactions: pruneTransactions([...(assetData.cryptoTransactions || []), tx]),
        crypto: assetData.crypto.map((c) => (c.id === cryptoId ? { ...c, ...patch } : c)),
      };
      if (link) {
        const b = buildLinkWithSupply(newData, cryptoLinkTrade(tx), link, flow);
        if (!b.ok) return false;
        newData = b.data;
      }
      return saveData(newData);
    },
    [assetData, saveData]
  );

  // 기록 삭제 + 포지션 롤백 단일 저장
  const deleteCryptoTransactionWithPosition = useCallback(
    (txId: string, cryptoId: string, patch: Partial<Crypto>, opts?: { revertLink?: boolean }) => {
      let newData: AssetData = {
        ...assetData,
        cryptoTransactions: (assetData.cryptoTransactions || []).filter((t) => t.id !== txId),
        crypto: assetData.crypto.map((c) => (c.id === cryptoId ? { ...c, ...patch } : c)),
      };
      if (opts?.revertLink) newData = removeLink(newData, txId).data;
      track("transaction_delete", { asset_type: "crypto", result: "rollback" });
      return saveData(newData);
    },
    [assetData, saveData]
  );

  // 미반영 거래 삭제(포지션 무변경)
  const deleteCryptoTransaction = useCallback(
    (txId: string) => {
      const newData = {
        ...assetData,
        cryptoTransactions: (assetData.cryptoTransactions || []).filter((t) => t.id !== txId),
      };
      track("transaction_delete", { asset_type: "crypto", result: "unreflected" });
      return saveData(newData);
    },
    [assetData, saveData]
  );

  // ─── [자산 요약 계산] ────────────────────────────────────────────────────────

  const getAssetSummary = useCallback((): AssetSummary => {
    // 합산값은 공통 헬퍼 사용 — saveSnapshots와 동일 수식 보장
    const breakdown = computeNetAsset(assetData, exchangeRates);
    const { stockValue, cryptoValue, cashValue, realEstateValue, physicalValue, loanBalance, tenantDepositTotal, totalValue, netAsset } = breakdown;

    // 원가·환차익은 공통 헬퍼 사용 — saveSnapshots와 동일 수식 보장
    const { realEstateCost, stockCost, stockCurrencyGain, cryptoCost, physicalCost } = computeAssetCost(assetData, exchangeRates);
    const physicalProfit = physicalValue - physicalCost;
    const realEstateProfit = realEstateValue - realEstateCost;
    const stockProfit = stockValue - stockCost;
    const stockFxProfit = stockProfit + stockCurrencyGain;
    const cryptoProfit = cryptoValue - cryptoCost;

    const totalCost = realEstateCost + physicalCost + stockCost + cryptoCost + cashValue; // 현금은 원금=현재가로 취급
    const totalProfit = totalValue - totalCost;
    const totalProfitRate = totalCost > 0 ? (totalProfit / totalCost) * 100 : 0;

    return {
      totalValue,
      totalCost,
      totalProfit,
      totalProfitRate,
      realEstateValue,
      realEstateCost,
      realEstateProfit,
      stockValue,
      stockCost,
      stockProfit,
      stockCurrencyGain,
      stockFxProfit,
      cryptoValue,
      cryptoCost,
      cryptoProfit,
      physicalValue,
      physicalCost,
      physicalProfit,
      cashValue,
      loanBalance,
      tenantDepositTotal,
      netAsset,
      physicalCount: (assetData.physicalAssets ?? []).length,
      realEstateCount: assetData.realEstate.length,
      stockCount: assetData.stocks.filter((s) => s.inactiveStatus !== "delisted").length,
      cryptoCount: assetData.crypto.length,
      cashCount: assetData.cash ? assetData.cash.length : 0,
      loanCount: assetData.loans.filter((l) => l.balance > 0).length, // 완납(balance=0) 대출은 현황에서 제외 (S-4.24, stockCount의 delisted 제외와 동일 논리)
    };
  }, [assetData, exchangeRates]);

  // 잠금 해제 직후 — 마운트에서 건너뛴 부트스트랩을 그대로 수행한다(마이그레이션·환율 hydrate·
  // monthly 백필·Share Target 변환·진입 분기 전부). 개별 항목을 여기 복제하지 말 것.
  const unlockAndLoad = useCallback(async () => {
    await runBootstrap();
  }, [runBootstrap]);

  return (
    <AssetDataContext.Provider
      value={{
        assetData,
        unlockAndLoad,
        isDataLoaded,
        isSharePending,
        snapshotVersion,
        priceSyncSeq,
        dataResetVersion,
        exchangeRates,
        exchangeRateDate,
        updateExchangeRate,
        syncTodayExchangeRate,
        refreshData,
        bumpSnapshotVersion,
        previousVisitDate,
        recordGradeSnapshot,
        importSharedByCode: processShareToken,
        initAndSync,
        saveData,
        addRealEstate,
        updateRealEstate,
        deleteRealEstate,
        addPhysicalAsset,
        updatePhysicalAsset,
        deletePhysicalAsset,
        addStock,
        updateStock,
        deleteStock,
        deleteStocks,
        addCrypto,
        updateCrypto,
        deleteCrypto,
        deleteCryptos,
        addCash,
        updateCash,
        deleteCash,
        addLoan,
        updateLoan,
        deleteLoan,
        addYearlyNetAsset,
        updateYearlyNetAsset,
        deleteYearlyNetAsset,
        getAssetSummary,
        addTransaction,
        deleteTransaction,
        addTransactionWithPosition,
        addTransactionsBatch,
        deleteTransactionWithPosition,
        addCashTransaction,
        addCashTransactionWithBalance,
        deleteCashTransaction,
        deleteCashTransactionWithBalance,
        addLoanTransaction,
        addLoanTransactionWithBalance,
        deleteLoanTransaction,
        deleteLoanTransactionWithBalance,
        addCryptoTransaction,
        addCryptoTransactionWithPosition,
        deleteCryptoTransaction,
        deleteCryptoTransactionWithPosition,
      }}
    >
      {children}

      <Dialog open={showPinPrompt} onOpenChange={(open) => { if (!open) handlePinCancel(); }}>
        <DialogContent className="sm:max-w-md touch-pan-y">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Share2 className="size-5 text-primary" />
              보안된 데이터 접근
            </DialogTitle>
            <DialogDescription>
              이 데이터는 PIN 번호로 보호되어 있습니다.<br />
              액세스하려면 4자리 PIN을 입력하세요.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center justify-center space-y-4 py-4">
            <div className="flex flex-col items-center gap-3 space-y-2">
              <Label className="text-sm font-medium flex items-center gap-1.5">
                <Lock className="size-3.5 text-primary" />
                PIN 번호 입력 (4자리 숫자)
              </Label>
              <InputOTP
                ref={otpRef}
                maxLength={4}
                value={inputPin}
                onChange={(value) => setInputPin(value)}
              >
                <InputOTPGroup>
                  <InputOTPSlot index={0} />
                  <InputOTPSlot index={1} />
                  <InputOTPSlot index={2} />
                  <InputOTPSlot index={3} />
                </InputOTPGroup>
              </InputOTP>
            </div>
          </div>
          <DialogFooter className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button onClick={handlePinConfirm} type="button" style={{ backgroundColor: MAIN_PALETTE[0] }} className="text-white hover:opacity-90 border-none">
              데이터 불러오기
            </Button>
            <Button variant="secondary" onClick={handlePinCancel}>
              취소
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AssetDataContext.Provider>
  );
}

export function useAssetData() {
  const context = useContext(AssetDataContext);
  if (context === undefined) {
    throw new Error("useAssetData must be used within an AssetDataProvider");
  }
  return context;
}
