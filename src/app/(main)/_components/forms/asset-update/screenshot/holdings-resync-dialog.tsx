"use client";

// 보유 현황 맞추기(#91, 4.50) — 주식을 1건 이상 보유한 사람이 여는 스크린샷 대화상자.
// 증권사 화면 최대 5장을 순차 인식 → 변경 미리보기 → 맞추기 1회(저장 1회) → 결과·되돌리기.
// 순수 계산은 `@/lib/asset/resync`가 맡고, 이 파일은 상태·표시·저장 호출(클릭 핸들러에서만)만 한다.
// 0건 첫 등록·온보딩·/ratio 인계는 기존 StockScreenshotImport를 그대로 쓴다(이 컴포넌트는 진입 분기에서만 열린다).
// 코인은 `resync/crypto.ts` 어댑터로 같은 5함수를 쓴다(kind="crypto": 범위=거래소, 문구만 증권사→거래소·주식→코인).
import { ScreenshotUploadRow } from "../../common/screenshot-upload-row";
import { useReturnFocusOnClose } from "@/lib/restore-focus";
import { createContext, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { AlertCircle, Check, ChevronDown, Info, Loader2, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NumberInputHint, useGuardHints } from "@/components/ui/number-input";
import { QTY_MAX } from "@/lib/number-input-guard";
import { NewDateRow } from "./new-date-row";
import { defaultNewPurchaseDate, isValidNewPurchaseDate } from "@/lib/asset/import-inherit";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { planDeleteCryptos, planDeleteStocks, useAssetData } from "@/contexts/asset-data-context";
import { useGeminiUsage } from "@/hooks/use-gemini-usage";
import { SCREENSHOT_UPLOAD_NOTICE } from "@/config/security-copy";
import { cryptoExchanges, securitiesFirms, stockCategories } from "@/config/asset-options";
import { ASSET_THEME } from "@/config/theme";
import { track, trackParse } from "@/lib/analytics/ga";
import { getAssetData } from "@/lib/asset/asset-storage";
import { createUndoToastSlot, isResultCloseGuarded, shouldNotifyResyncClose } from "@/lib/asset/resync-return";
import { startScreenTotalCall, type ScreenTotalCall } from "@/lib/asset/resync/screen-total-call";
import { lastRefreshedAt, markCategoryRefreshed, notifyCategoryRefreshed, restoreBrokersSynced, restoreCategoryRefreshed, type BrokerSyncUndo } from "@/lib/asset/asset-refresh-status";
import { confirmSameResync, markAppliedResync, writableScopes } from "@/lib/asset/broker-synced";
import {
  applyResync,
  buildCryptoResyncUndoEntries,
  collectReconcileRows,
  reconcileGaCategory,
  reconcileLines,
  reconcileTotal,
  screenTotalTarget,
  settledScreenTotal,
  type ReconcileView,
  type ScreenTotalFetch,
  buildResyncUndoEntries,
  cryptoToStock,
  matchExchangeHint,
  parsedCryptoToRaw,
  stocksToCrypto,
  changeCount,
  checkedTransfers,
  clearsTradeRecords,
  computeDiff,
  defaultRemoveIds,
  detectTransfers,
  isUnassignedBroker,
  mergeScreens,
  planCryptoResyncSave,
  planResyncSave,
  planUndo,
  pruneStockTarget,
  resolveRow,
  PICK_NEW,
  resolveScreens,
  summarize,
  inheritedPreds,
  removeRowLabel,
  evaluateLink,
  type DiffResult,
  type DiffRow,
  type NeedsReason,
  type RawScreen,
  type RawScreenItem,
  type ResyncCounts,
  type ResyncSelection,
  type TransferCandidate,
  resolveScreensWithDefaultBroker,
} from "@/lib/asset/resync";
import type { OverwriteEntry } from "@/lib/cloud-sync/overwrite-guard";
import { applyFlowItems, estimateFlows, undoFlow, type FlowApplyItem, type FlowCreated, type FlowEstimateResult } from "@/lib/trade/flow-record";
import { FlowConfirmCard } from "./flow-confirm-card";
import { useTradeViewStore } from "@/stores/trade-view-store";
import { useStockPageStore } from "@/stores/stock-page-store";
import type { Stock } from "@/types/asset";

const MAX_SHOTS = 5;
const LISTED_FIRMS: string[] = securitiesFirms.flatMap((g) => [...g.items]);
const LISTED_EXCHANGES: string[] = cryptoExchanges.map((e) => e.label);

export type ResyncKind = "stock" | "crypto";
// 주식·코인 공용: 달라지는 말은 증권사→거래소, 주식→코인뿐이다
const COPY = {
  stock: { broker: "증권사", unit: "주식", item: "종목", qty: "주" },
  crypto: { broker: "거래소", unit: "코인", item: "코인", qty: "개" },
} as const;
export const KindCtx = createContext<ResyncKind>("stock");
const useKind = () => useContext(KindCtx);
const useT = () => COPY[useKind()];
const TOAST_ID = "holdings-resync-undo";
// 되돌리기 토스트는 매번 새 id(#368) — 같은 id로 dismiss→재생성하면 늦게 온 삭제가 새 토스트를 지운다
const undoToast = createUndoToastSlot(TOAST_ID);
const dismissUndoToast = () => {
  const id = undoToast.take();
  if (id) toast.dismiss(id);
};
const ACCOUNT_OPTIONS = stockCategories.filter((c) => c.value !== "foreign" && c.value !== "unlisted");
const categoryShort = (c: Stock["category"]) => stockCategories.find((x) => x.value === c)?.shortLabel ?? c;
const todayKst = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().split("T")[0];
const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 8 });

type ShotStatus = "pending" | "parsing" | "ok" | "failed" | "truncated" | "limit";
interface Shot {
  id: number;
  file: File;
  url: string;
  status: ShotStatus;
  items: RawScreenItem[];
}

/** 화면 합계 전용 호출 1건(5.164) — 기기 메모리에만 있고 대화상자를 닫으면 취소·폐기한다 */
interface TotalCall {
  shotId: number;
  call: ScreenTotalCall;
}

type Step = "upload" | "preview" | "result";

interface Props {
  kind?: ResyncKind;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 증권사별 합계 행에서 연 경우(#319) — 증권사를 자동으로 확정하지 못한 장의 선택 칸 기본값으로만 쓴다(주식 전용, 저장 0) */
  initialBroker?: string;
}

/** 맞추기·되돌리기로 사라진 종목 id를 거래내역·종목 한 장 화면 상태에서 걸러낸다(#310). 그룹이 비면 clear */
function pruneStockTargets(stocks: Stock[]) {
  const live = new Set(stocks.map((s) => s.id));
  const tv = useTradeViewStore.getState();
  if (tv.target) {
    const n = pruneStockTarget(tv.target, live);
    if (!n) tv.clear();
    else if (n !== tv.target) useTradeViewStore.setState({ target: n });
  }
  const sp = useStockPageStore.getState();
  if (sp.target) {
    const n = pruneStockTarget(sp.target, live);
    if (!n) sp.clear();
    else if (n !== sp.target) useStockPageStore.setState({ target: n });
  }
}

const NR = ({ children }: { children: React.ReactNode }) => <span className="whitespace-nowrap">{children}</span>;
const NOTICE_TAX = "팔아서 없어진 종목이면 매도 기록을 남겨야 양도세 계산에 들어가요";

/** 적용 1건의 되돌리기 사본 — 결과 화면 버튼과 닫은 뒤 토스트가 같은 사본을 쓴다(#115 C1) */
interface ResyncUndo {
  entries: OverwriteEntry[];
  done: boolean;
  kind: ResyncKind;
  prevRefreshedAt: string | null; // 적용 직전 refresh 메타
  appliedAt: string; // 적용 때 markCategoryRefreshed가 쓴 값 — 원복 비교용
  /** 증권사별 맞춘 날 원복 사본(#366) — 날짜를 남기지 않았으면 null */
  brokers: BrokerSyncUndo | null;
  /** 변경 0 확인(#366 경로 B) — 자산 저장 없이 맞춘 날·맞춘 시각만 남겼다(되돌리기도 그 둘만) */
  confirmOnly?: boolean;
  /** 돈의 흐름 `반영`으로 만든 현금·대출 기록 사본(#577) — 되돌릴 때 같은 기록만 지우고 잔액을 역가감한다. 없으면 반영 전 */
  flow?: FlowCreated;
}

export function HoldingsResyncDialog({ open, onOpenChange, kind = "stock", initialBroker }: Props) {
  const { assetData, saveData, exchangeRates, exchangeRateDate, syncTodayExchangeRate } = useAssetData();
  const geminiUsage = useGeminiUsage();
  const usdRate = exchangeRates.USD || 1380;
  const jpyRate = exchangeRates.JPY || 900;
  const isCrypto = kind === "crypto";
  // 맞출 대상 목록(코인은 Stock 모양으로 옮긴 사본)
  const existing = useMemo<Stock[]>(() => (isCrypto ? assetData.crypto.map(cryptoToStock) : assetData.stocks), [isCrypto, assetData.crypto, assetData.stocks]);
  const resolveOpts = { usdRate, matchHint: isCrypto ? matchExchangeHint : undefined };
  const defaultBroker = !isCrypto && initialBroker ? initialBroker : undefined;
  // 사용자가 고른 것과 같은 brokerOverrides 경로 — 자동 확정된 장은 그대로 두고 확정 못 한 장에만 기본값을 채운다(#319)
  const resolveWithDefault = (screens: RawScreen[], base: Stock[]) =>
    resolveScreensWithDefaultBroker(screens, base, { ...resolveOpts, brokerOverrides, accountOverrides }, defaultBroker);

  const [step, setStep] = useState<Step>("upload");
  // 결과 화면에 들어온 시각(#368) — 직후 잠깐 바깥 클릭·Escape 닫기를 막는다(연타 둘째 탭)
  const resultAtRef = useRef<number | null>(null);
  const [shots, setShots] = useState<Shot[]>([]);
  const [running, setRunning] = useState(false);
  const [remaining, setRemaining] = useState(() => geminiUsage.remaining());
  const [failedRemoved, setFailedRemoved] = useState(false);
  const [brokerOverrides, setBrokerOverrides] = useState<Record<number, string>>({});
  const [accountOverrides, setAccountOverrides] = useState<Record<number, Stock["category"]>>({});
  const [include, setInclude] = useState<Set<string>>(new Set());
  const [removeOv, setRemoveOv] = useState<Record<string, boolean>>({});
  const [pick, setPick] = useState<Record<string, string>>({});
  const [qty, setQty] = useState<Record<string, number>>({});
  const [avgPick, setAvgPick] = useState<Record<string, number>>({}); // 두 장이 다르게 읽은 평단 중 고른 값(5.257)
  const [fxPick, setFxPick] = useState<Record<string, number>>({}); // 두 장이 다르게 읽은 매입환율 중 고른 값(5.257)
  const [tickers, setTickers] = useState<Record<string, string>>({});
  const [fxText, setFxText] = useState("");
  const [fxRows, setFxRows] = useState<Record<string, string>>({}); // 행별 매입 환율 입력(메모리, 5.208)
  const [openFx, setOpenFx] = useState(false);
  const [newDate, setNewDate] = useState(() => defaultNewPurchaseDate());
  const [applying, setApplying] = useState(false);
  const [transferOn, setTransferOn] = useState<Set<string>>(new Set()); // 이관 카드 '옮김' 체크(#310, 기본 해제)
  const [applied, setApplied] = useState<ResyncCounts | null>(null);
  const [confirmedSame, setConfirmedSame] = useState(false); // 변경 0 확인 결과 화면(#366)
  const [reconcile, setReconcile] = useState<ReconcileView>({ state: "hidden" }); // 결과 화면 대조 1줄(메모리만, 5.164)
  const [appliedMoved, setAppliedMoved] = useState<{ moved: number; movedTx: number } | null>(null);
  const [undoInfo, setUndoInfo] = useState<{ skipped: number; flowSkipped: number } | null>(null);
  // 돈의 흐름 확인 카드(#577) — 맞추기 적용 직후 1번 추정. 행이 없으면 null(카드 DOM 0)
  const [flowEst, setFlowEst] = useState<FlowEstimateResult | null>(null);
  const [flowOpen, setFlowOpen] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  // 화면 합계 전용 호출(5.164): 진행·결과는 ref에만 둔다 — 대기 표시가 없고 응답이 와도 화면을 다시 그리지 않는다
  const totalRef = useRef<TotalCall | null>(null);
  const totalAskedRef = useRef<Set<number>>(new Set()); // 합계 호출을 보낸 장 id(한 장당 1회)
  const liveRef = useRef<{ shots: Shot[]; failedRemoved: boolean }>({ shots: [], failedRemoved: false }); // 인식이 끝난 시점의 최신 장 목록
  const nextIdRef = useRef(0);
  const startedRef = useRef(false);
  const undoRef = useRef<ResyncUndo | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const returnFocus = useReturnFocusOnClose(open); // FAB 시트 경유로 열렸다면 닫힘 후 FAB로 복귀(#118)
  const urlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (open) void syncTodayExchangeRate();
  }, [open, syncTodayExchangeRate]);

  // 단계가 바뀌면 새 제목으로 포커스를 옮긴다
  useEffect(() => {
    setScrolled(false);
    if (open && step !== "upload") titleRef.current?.focus();
  }, [open, step]);

  useEffect(() => {
    liveRef.current = { shots, failedRemoved };
  }, [shots, failedRemoved]);

  useEffect(() => {
    const urls = urlsRef.current;
    return () => {
      abortRef.current?.abort();
      totalRef.current?.call.cancel();
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  // ── 계산(전부 순수 함수, 저장 호출 없음) ──────────────────────────────
  const rawScreens = useMemo<RawScreen[]>(
    () =>
      shots
        .filter((s) => s.status !== "pending" && s.status !== "parsing")
        .map((s) => ({ index: s.id, status: s.status as RawScreen["status"], items: s.status === "ok" ? s.items : [] })),
    [shots],
  );
  const { resolved, diff } = useMemo(() => {
    const screens: RawScreen[] = failedRemoved ? [...rawScreens, { index: -1, status: "failed", items: [] }] : rawScreens;
    const res = resolveWithDefault(screens, existing);
    const d = computeDiff(existing, mergeScreens(res), res);
    return { resolved: res, diff: d };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawScreens, failedRemoved, existing, usdRate, brokerOverrides, accountOverrides, isCrypto, defaultBroker]);

  const sel = useMemo<ResyncSelection>(() => {
    const remove = new Set<string>();
    for (const id of defaultRemoveIds(diff)) if (removeOv[id] !== false) remove.add(id);
    for (const [id, v] of Object.entries(removeOv)) if (v) remove.add(id);
    const fx = Number(fxText);
    const fxRow: Record<string, number> = {};
    for (const [id, t] of Object.entries(fxRows)) if (Number(t) > 0) fxRow[id] = Number(t);
    return { include, remove, pick, qty, avgPick, fxPick, ticker: tickers, fx: fx > 0 ? fx : undefined, fxRow, purchaseDate: newDate, ...(isCrypto ? {} : { transfer: transferOn }) };
  }, [diff, removeOv, include, pick, qty, avgPick, fxPick, tickers, fxText, fxRows, newDate, transferOn, isCrypto]);
  // 증권사 이관 후보(#310) — 주식만. 0이면 카드 DOM 0
  const transfers = useMemo(() => (isCrypto ? [] : detectTransfers(diff)), [diff, isCrypto]);
  const counts = useMemo(() => summarize(diff, sel, existing), [diff, sel, existing]);
  const changes = changeCount(counts);
  // 실제로 새로 만들어질 항목 수(이어받기 제외) — 매수일 1월 1일 안내 조건(#139 O1)
  const freshAdds = useMemo(() => applyResync(existing, diff, sel, { today: todayKst(), usdRate, jpyRate, now: 0 }).addedIds.length, [existing, diff, sel, usdRate, jpyRate]);
  // 새 종목 매수일 입력이 보일 때만 값 검증(#146) — 줄이 없으면 오류로 버튼이 잠기지 않는다
  const newDateInvalid = freshAdds > 0 && !isValidNewPurchaseDate(newDate, todayKst());
  // 변경 0이어도 맞춘 날을 남길 범위가 있으면 '맞추기'를 켠다(#366, 주식만). 표시용 — 누르면 최신 보유 현황으로 다시 계산한다
  const canConfirmSame = !isCrypto && changes === 0 && writableScopes(diff, sel, existing).length > 0;
  const sameNoteId = useId();

  // ── 닫기·초기화 ─────────────────────────────────────────────────────
  const resetAll = () => {
    abortRef.current?.abort();
    // 닫거나 초기화하면 합계 호출도 함께 취소한다 — 닫힌 뒤에는 보내지도 받지도 않는다
    totalRef.current?.call.cancel();
    totalRef.current = null;
    totalAskedRef.current = new Set();
    urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    urlsRef.current.clear();
    resultAtRef.current = null;
    setStep("upload");
    setShots([]);
    setRunning(false);
    setFailedRemoved(false);
    setBrokerOverrides({});
    setAccountOverrides({});
    setInclude(new Set());
    setRemoveOv({});
    setPick({});
    setQty({});
    setAvgPick({});
    setFxPick({});
    setTickers({});
    setFxText("");
    setFxRows({});
    setOpenFx(false);
    setNewDate(defaultNewPurchaseDate());
    setTransferOn(new Set());
    setApplying(false);
    setApplied(null);
    setConfirmedSame(false);
    setAppliedMoved(null);
    setReconcile({ state: "hidden" });
    setUndoInfo(null);
    setUndoing(false);
    setFlowEst(null);
    setFlowOpen(false);
    startedRef.current = false;
  };

  const handleClose = () => {
    // 결과 화면에서 닫으면 닫은 직후 토스트에서만 되돌릴 수 있다(S7)
    const u = undoRef.current;
    if (step === "result" && u && !u.done) {
      // 토스트가 이 맞추기의 사본을 직접 붙잡는다(대화상자를 다시 열어도 다른 맞추기를 되돌리지 않게)
      dismissUndoToast();
      toast("보유 현황을 맞췄어요", {
        id: undoToast.next(),
        duration: 8000,
        actionButtonStyle: { minHeight: 40 },
        action: { label: "되돌리기", onClick: () => void doUndo(u, true) },
      });
    }
    const applied = shouldNotifyResyncClose(step, u); // 되돌린 뒤 닫으면 복귀 신호 없음(#115 C3)
    onOpenChange(false);
    resetAll();
    if (applied) notifyCategoryRefreshed(kind); // 이어서 맞추기 복귀(#110) — 적용 후 닫을 때만
  };

  // ── 인식 ────────────────────────────────────────────────────────────
  const update = (id: number, patch: Partial<Shot>) => setShots((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));

  // "parsed" = 행 인식 성공(장 상태 ok). "ok" = 응답은 받았으나 빈 결과·실패·잘림
  const recognizeOne = async (shot: Shot, signal: AbortSignal): Promise<"parsed" | "ok" | "limit-all" | "aborted"> => {
    update(shot.id, { status: "parsing" });
    try {
      const form = new FormData();
      form.append("image", shot.file);
      if (isCrypto) form.append("assetType", "crypto");
      const res = await fetch("/api/parse-screenshot", { method: "POST", body: form, signal });
      const data = (await res.json().catch(() => ({}))) as { stocks?: RawScreenItem[]; cryptos?: Parameters<typeof parsedCryptoToRaw>[0][]; code?: string };
      if (res.status === 429) {
        trackParse(kind, "limit");
        update(shot.id, { status: "limit" });
        return "limit-all";
      }
      // 서버는 실패한 호출도 차감하므로 응답을 받은 호출은 남은 횟수에 반영한다
      if (res.ok || res.status === 422) geminiUsage.increment(kind);
      setRemaining(geminiUsage.remaining());
      const parsed = isCrypto ? data.cryptos?.map((c) => parsedCryptoToRaw(c, usdRate)) : data.stocks;
      if (res.ok && parsed && parsed.length > 0) {
        trackParse(kind, "success");
        update(shot.id, { status: "ok", items: parsed });
        return "parsed";
      } else if (res.status === 422 && data.code === "truncated") {
        trackParse(kind, "fail");
        update(shot.id, { status: "truncated" });
      } else {
        trackParse(kind, res.ok ? "empty" : "fail");
        update(shot.id, { status: "failed" });
      }
      return "ok";
    } catch (e) {
      if ((e as Error).name === "AbortError") return "aborted";
      trackParse(kind, "fail");
      update(shot.id, { status: "failed" });
      return "ok";
    }
  };

  const runRecognition = async (targets: Shot[]) => {
    if (running || targets.length === 0) return;
    setRunning(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let limitHit = false;
    const parsedIds = new Set<number>();
    for (const shot of targets) {
      if (ctrl.signal.aborted) break;
      if (limitHit || geminiUsage.remaining() <= 0) {
        if (!limitHit) trackParse(kind, "limit");
        update(shot.id, { status: "limit" });
        continue;
      }
      const r = await recognizeOne(shot, ctrl.signal);
      if (r === "aborted") break;
      if (r === "limit-all") limitHit = true;
      if (r === "parsed") parsedIds.add(shot.id);
    }
    if (ctrl.signal.aborted) return;
    setRunning(false);
    // 같은 인식 동작 안에서 화면 합계 전용 호출 1회(5.164) — 주식·올린 장 1장·그 장 ok일 때만. 기다리지 않는다
    const live = liveRef.current;
    const targetId = screenTotalTarget({
      kind,
      shots: live.shots.map((s) => ({ id: s.id, status: parsedIds.has(s.id) ? "ok" : s.status })),
      failedRemoved: live.failedRemoved,
      asked: totalAskedRef.current,
    });
    const target = targetId === null ? undefined : targets.find((s) => s.id === targetId);
    if (target) requestScreenTotal(target);
  };

  // 화면 합계 전용 호출 — 요청은 방금 올린 이미지 + 모드 값뿐(앱 값 0). 장 상태·남은 횟수·기기 30회·인식 GA를 건드리지 않는다.
  // 실패해도 다시 보내지 않고, 8초에 끊으며, 결과는 '맞추기'를 누른 순간에만 읽는다
  const requestScreenTotal = (shot: Shot) => {
    totalAskedRef.current.add(shot.id);
    totalRef.current?.call.cancel();
    totalRef.current = { shotId: shot.id, call: startScreenTotalCall(shot.file) };
  };

  const addFiles = (list: FileList | File[]) => {
    const files = Array.from(list).filter((f) => f.type.startsWith("image/"));
    if (files.length === 0) return;
    const room = MAX_SHOTS - shots.length;
    if (files.length > room) toast("5장까지 올릴 수 있어요");
    const added: Shot[] = files.slice(0, Math.max(0, room)).map((file) => {
      const url = URL.createObjectURL(file);
      urlsRef.current.add(url);
      return { id: nextIdRef.current++, file, url, status: "pending", items: [] };
    });
    if (added.length > 0) setShots((prev) => [...prev, ...added]);
  };

  const removeShot = (shot: Shot) => {
    if (shot.status === "failed" || shot.status === "truncated" || shot.status === "limit") setFailedRemoved(true);
    URL.revokeObjectURL(shot.url);
    urlsRef.current.delete(shot.url);
    setShots((prev) => prev.filter((s) => s.id !== shot.id));
  };

  const retry = (shot: Shot) => {
    // 다시 시도에 성공해야만 실패 표시가 풀린다 — 성공한 장은 다시 부르지 않는다
    void runRecognition([shot]);
  };

  // ── 미리보기 진입 ───────────────────────────────────────────────────
  const goPreview = () => {
    setStep("preview");
    if (!startedRef.current) {
      startedRef.current = true;
      track("feature_use", { category: "resync_start" });
    }
  };

  // ── 적용(클릭 핸들러에서 저장 1회) ───────────────────────────────────
  const currentScreens = (): RawScreen[] => (failedRemoved ? [...rawScreens, { index: -1, status: "failed", items: [] }] : rawScreens);
  const diffFor = (before: Stock[]) => {
    const res = resolveWithDefault(currentScreens(), before);
    return computeDiff(before, mergeScreens(res), res);
  };

  // 변경 0 확인(#366 경로 B) — 자산 저장·적용 계산·대조 0. 맞춘 날과 주식 맞춘 시각만 남긴다(본체는 confirmSameResync)
  const handleConfirmSame = () => {
    setApplying(true);
    setUndoInfo(null);
    setUndoing(false);
    const r = confirmSameResync(diffFor, sel);
    if (!r.ok) {
      setApplying(false);
      toast.error("맞춘 날을 남기지 못했어요");
      return;
    }
    dismissUndoToast();
    undoRef.current = { entries: [], done: false, kind, prevRefreshedAt: r.prevRefreshedAt, appliedAt: r.appliedAt, brokers: r.brokers, confirmOnly: true };
    setConfirmedSame(true);
    setApplying(false);
    resultAtRef.current = performance.now();
    setStep("result");
  };

  const handleApply = () => {
    if (applying) return;
    if (changes === 0) {
      if (canConfirmSame) handleConfirmSame();
      return;
    }
    if (newDateInvalid) return;
    setApplying(true);
    setUndoInfo(null);
    setUndoing(false);
    // 저장 직전 최신 보유 현황으로 다시 계산한다(그 사이 시세 갱신 등으로 낡은 값을 덮지 않게)
    const fresh = getAssetData();
    const before = isCrypto ? fresh.crypto.map(cryptoToStock) : fresh.stocks;
    const d = diffFor(before);
    const result = applyResync(before, d, sel, { today: todayKst(), usdRate, jpyRate, now: Date.now() });
    const nextCrypto = isCrypto ? stocksToCrypto(fresh.crypto, before, result.stocks) : fresh.crypto;
    // 주식: 체크 삭제 종목의 거래를 직접 삭제와 같은 규칙으로 정리해 stocks·transactions·loans를 한 번에 저장(#310)
    const plan = isCrypto ? null : planResyncSave(fresh, result, (d, ids) => planDeleteStocks(d, ids, exchangeRates));
    // 코인: 체크 삭제 코인의 거래도 직접 삭제와 같은 규칙(planDeleteCryptos)으로 정리(5.161)
    const next = plan ? plan.data : planCryptoResyncSave(fresh, nextCrypto, (d, ids) => planDeleteCryptos(d, ids, exchangeRates));
    const ok = saveData(next);
    if (!ok) {
      setApplying(false);
      toast.error("맞추기에 실패했어요");
      return;
    }
    dismissUndoToast();
    if (!isCrypto) pruneStockTargets(next.stocks);
    const prevRefreshedAt = lastRefreshedAt(kind);
    const appliedAt = markCategoryRefreshed(kind, { notify: false }); // 결과 화면이 열려 있어 닫을 때 신호(handleClose)
    // 증권사별 맞춘 날(#366) — 주식만, 쓸 수 있는 범위에만. 실패해도 자산 저장이 정본이라 문구 0
    const brokers = isCrypto ? null : markAppliedResync(d, sel, next.stocks);
    undoRef.current = { entries: isCrypto ? buildCryptoResyncUndoEntries(fresh, next) : buildResyncUndoEntries(fresh, next), done: false, kind, prevRefreshedAt, appliedAt, brokers };
    track("feature_use", { category: "resync_apply" });
    if (!isCrypto) {
      // 결과 대조 1줄(주식만, 기기 메모리 비교) — 판정은 '맞추기'를 누른 지금 1번. 아직 안 온 합계는 버리고 뒤늦게 끼워 넣지 않는다.
      // 적용 1회당 GA 구간 1개만 보낸다(금액·%·이름 미전송)
      const sent = totalRef.current;
      const live = sent && shots.some((s) => s.id === sent.shotId) ? sent : null;
      const totalFetch: ScreenTotalFetch = live ? live.call.state() : { status: "none" };
      sent?.call.cancel();
      const view = computeReconcile(fresh, d, result, live ? live.shotId : null, totalFetch);
      setReconcile(view);
      track("feature_use", { category: reconcileGaCategory(view, totalFetch.status) });
    }
    setApplied(result.counts);
    // 돈의 흐름(#577): 증권사(거래소)별 순매수·순매도 추정. 카드는 확인 뒤에만 현금·대출을 바꾼다
    const est = estimateFlows(kind, before, result, { today: todayKst(), rates: { USD: usdRate, JPY: jpyRate } });
    setFlowEst(est);
    setFlowOpen(est.rows.length > 0);
    setAppliedMoved(plan && plan.moved > 0 ? { moved: plan.moved, movedTx: plan.movedTx } : null);
    setApplying(false);
    resultAtRef.current = performance.now();
    setStep("result");
  };

  // 돈의 흐름 `반영` — 현금·대출 기록 + 잔액을 저장 1회로(맞추기 저장과 별도). 되돌리기 사본에 만든 기록을 더한다. 금액·티커·계좌명은 GA로 보내지 않는다
  const handleFlowApply = (items: FlowApplyItem[]): boolean => {
    const r = applyFlowItems(getAssetData(), items, { today: todayKst() });
    if (!r.ok || !saveData(r.data)) {
      toast.error("현금·대출에 반영하지 못했어요");
      return false;
    }
    if (undoRef.current) undoRef.current.flow = r.created;
    setFlowOpen(false);
    track("feature_use", { category: "flow_confirm_apply" });
    toast("현금·대출에 함께 반영했어요", { duration: 3000 });
    return true;
  };
  const handleFlowSkip = () => {
    setFlowOpen(false);
    track("feature_use", { category: "flow_confirm_skip" });
  };

  // 맞춘 직후 화면 합계 대조(순수 계산은 lib/asset/resync/reconcile.ts). 숨김 조건 판정에 필요한 상태만 모은다
  const computeReconcile = (
    fresh: ReturnType<typeof getAssetData>,
    d: DiffResult,
    result: ReturnType<typeof applyResync>,
    totalShotId: number | null,
    totalFetch: ScreenTotalFetch,
  ): ReconcileView => {
    const okShots = shots.filter((s) => s.status === "ok");
    const collected = collectReconcileRows({ diff: d, sel, result, existing: fresh.stocks, rates: exchangeRates });
    return reconcileTotal({
      // 합계는 그 합계를 읽은 장이 지금 유일한 성공 장일 때만 쓴다
      screenTotal: okShots.length === 1 && okShots[0].id === totalShotId ? settledScreenTotal(totalFetch) : null,
      rows: collected.rows,
      flags: {
        okShots: okShots.length,
        shotProblem: failedRemoved || shots.some((s) => s.status === "failed" || s.status === "truncated" || s.status === "limit"),
        unapplied: collected.unapplied,
        stalePrice: collected.stalePrice,
        foreignRateUnsynced: collected.hasForeign && !exchangeRateDate,
        undone: false,
      },
    });
  };

  // ── 되돌리기(결과 화면 버튼·닫은 직후 토스트 두 곳뿐) ─────────────────
  // fromToast: 닫은 직후 토스트에서 부른 경우 — 이미 닫힌(초기화된) 대화상자 상태를 건드리지 않는다
  const doUndo = async (u: ResyncUndo | null = undoRef.current, fromToast = false) => {
    if (!u || u.done) return;
    u.done = true;
    if (!fromToast) setUndoing(true);
    // 되돌리는 순간 보유 현황을 새로 읽는다(낡은 값 금지). 변경 0 확인(#366)은 자산 저장 0 — 맞춘 날·맞춘 시각만 원복
    // 돈의 흐름으로 남긴 기록을 먼저 지워(잔액 역가감) 맞추기 항목(loans 이관 되돌리기)의 현재 값이 맞아떨어지게 한다
    const flowRes = !u.confirmOnly && u.flow ? undoFlow(getAssetData(), u.flow) : null;
    const plan = u.confirmOnly ? null : planUndo(u.entries, flowRes ? flowRes.data : getAssetData());
    const ok = plan ? saveData(plan.data) : true;
    if (!ok) {
      u.done = false;
      if (!fromToast) setUndoing(false);
      toast.error("되돌리지 못했어요");
      return;
    }
    restoreCategoryRefreshed(u.kind, u.prevRefreshedAt, u.appliedAt); // 맞춤 표시 원복(그 사이 다시 맞췄다면 유지)
    if (u.brokers) restoreBrokersSynced(u.brokers); // 증권사별 맞춘 날 원복(같은 compare-and-restore)
    if (plan && u.kind === "stock") pruneStockTargets(plan.data.stocks);
    if (plan) track("feature_use", { category: "resync_undo" });
    const flowSkipped = flowRes?.skipped ?? 0;
    const skipped = (plan?.skipped ?? 0) + flowSkipped;
    if (!fromToast) {
      setUndoInfo({ skipped, flowSkipped });
      setUndoing(false);
    }
    dismissUndoToast();
    toast(skipped > 0 ? `되돌렸어요. 직접 고친 항목 ${skipped}건은 그대로 뒀어요` : "되돌렸어요", { duration: 2000 });
  };

  const parsedOk = shots.filter((s) => s.status === "ok").length;
  const pending = shots.filter((s) => s.status === "pending");
  const canStart = pending.length > 0 && !running && remaining > 0;

  const titleText = step === "upload" ? "스크린샷으로 보유 현황 맞추기" : step === "preview" ? "바뀌는 내용을 확인해 주세요" : "보유 현황을 맞췄어요";

  return (
    <KindCtx.Provider value={kind}>
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) handleClose();
      }}
    >
      <DialogContent
        data-testid="resync-dialog"
        className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
        aria-describedby={undefined}
        // 열린 직후 포커스는 창 제목으로 — 입력칸·버튼에 주면 모바일 키보드·오조작 위험(#118)
        onOpenAutoFocus={(e) => { e.preventDefault(); titleRef.current?.focus({ preventScroll: true }); }}
        onCloseAutoFocus={returnFocus}
        onEscapeKeyDown={(e) => {
          if (running || applying || isResultCloseGuarded(resultAtRef.current, performance.now())) e.preventDefault();
        }}
        // 결과 화면 전환 직후 바깥 닫기 무시(#368, 이 창만) — 공용 dialog 기본값은 그대로
        onInteractOutside={(e) => {
          if (isResultCloseGuarded(resultAtRef.current, performance.now())) e.preventDefault();
        }}
      >
        <DialogHeader className={`px-5 pt-5 pb-3 text-left ${scrolled ? "border-b border-border/40 dark:border-white/10" : ""}`}>
          <DialogTitle ref={titleRef} tabIndex={-1} className="font-bold text-balance break-keep outline-none">
            {titleText}
          </DialogTitle>
        </DialogHeader>

        <div key={step} onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 0)} className="scrollbar-themed min-h-0 flex-1 touch-pan-y overflow-y-auto px-5 pb-4 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150">
          {step === "upload" && (
            <UploadStep
              failedRemoved={failedRemoved}
              shots={shots}
              running={running}
              remaining={remaining}
              resolved={resolved}
              existingBrokers={existingBrokers(existing, isCrypto ? LISTED_EXCHANGES : LISTED_FIRMS)}
              fileInputRef={fileInputRef}
              initialBroker={defaultBroker}
              onFiles={addFiles}
              onRemove={removeShot}
              onRetry={retry}
              onBroker={(id, v) => setBrokerOverrides((p) => ({ ...p, [id]: v }))}
              onAccount={(id, v) => setAccountOverrides((p) => ({ ...p, [id]: v }))}
            />
          )}
          {step === "preview" && (
            <PreviewStep
              diff={diff}
              sel={sel}
              existing={existing}
              transfers={transfers}
              transactions={assetData.transactions ?? []}
              setTransferOn={setTransferOn}
              counts={counts}
              freshAdds={freshAdds}
              include={include}
              setInclude={setInclude}
              setRemoveOv={setRemoveOv}
              setPick={setPick}
              setQty={setQty}
              setAvgPick={setAvgPick}
              setFxPick={setFxPick}
              setTickers={setTickers}
              fxText={fxText}
              setFxText={setFxText}
              fxRows={fxRows}
              setFxRows={setFxRows}
              openFx={openFx}
              setOpenFx={setOpenFx}
              usdRate={usdRate}
              jpyRate={jpyRate}
              newDate={newDate}
              setNewDate={setNewDate}
            />
          )}
          {step === "result" && confirmedSame && (
            <div data-screenshot-hide data-testid="resync-result" className="border-b border-border/40 space-y-2 py-3" aria-live="polite">
              {!undoInfo && <p data-testid="resync-result-same" className="text-sm text-foreground text-pretty break-keep">바뀐 내용 없이 오늘 맞춘 날로 남겼어요</p>}
              <p className="text-sm text-muted-foreground text-pretty break-keep">{undoInfo ? "되돌렸어요" : "이 창을 닫기 전에는 되돌릴 수 있어요"}</p>
            </div>
          )}
          {step === "result" && applied && (
            <div data-screenshot-hide data-testid="resync-result" className="border-b border-border/40 space-y-2 py-3" aria-live="polite">
              <p className="text-sm text-foreground tabular-nums">{summaryParts({ ...applied, same: 0, needs: 0 })}</p>
              {!undoInfo && <ReconcileLines view={reconcile} />}
              {appliedMoved && (
                <p data-testid="resync-result-transfer" className="text-sm text-foreground tabular-nums">
                  <span className="whitespace-nowrap">증권사를 옮긴 종목 <span className="font-semibold">{appliedMoved.moved}</span>개</span>
                  {" · "}
                  <span className="whitespace-nowrap">이은 거래 <span className="font-semibold">{appliedMoved.movedTx}</span>건</span>
                </p>
              )}
              <p className="text-sm text-muted-foreground text-pretty break-keep">
                {undoInfo
                  ? undoInfo.skipped > 0
                    ? `되돌렸어요. 직접 고친 항목 ${undoInfo.skipped}건은 그대로 뒀어요`
                    : "되돌렸어요"
                  : "이 창을 닫기 전에는 되돌릴 수 있어요"}
              </p>
            </div>
          )}
          {step === "result" && applied && flowEst && flowEst.rows.length > 0 && !undoInfo && (
            <FlowConfirmCard
              rows={flowEst.rows} kind={kind} data={assetData} rates={{ USD: usdRate, JPY: jpyRate }} today={todayKst()}
              cashRefreshedAtIso={lastRefreshedAt("cash")} loanRefreshedAtIso={lastRefreshedAt("loan")}
              open={flowOpen} onApply={handleFlowApply} onSkip={handleFlowSkip}
            />
          )}
          {step === "result" && applied && flowEst && flowEst.rows.length === 0 && flowEst.sameNote && !undoInfo && (
            <p data-screenshot-hide data-testid="flow-same-note" className="pt-2 text-xs text-muted-foreground break-keep text-pretty">매도 대금으로 산 것으로 볼게요</p>
          )}
          {step === "result" && applied && undoInfo && undoInfo.flowSkipped > 0 && (
            <p data-screenshot-hide data-testid="resync-undo-note" className="pt-2 text-xs text-muted-foreground break-keep text-pretty">함께 남긴 입금·대출 기록은 거래내역에서 지울 수 있어요</p>
          )}
        </div>

        <DialogFooter className="flex-col gap-2 border-t border-border/40 px-5 pt-3 pb-5 sm:flex-row sm:justify-end">
          {step === "upload" && (
            <>
              {pending.length > 0 || running ? (
                <Button variant="brand" data-testid="resync-start" disabled={!canStart} onClick={() => void runRecognition(pending)}>
                  {running ? (
                    <>
                      <Loader2 className="size-4 motion-safe:animate-spin" />
                      인식 중
                    </>
                  ) : (
                    "인식하기"
                  )}
                </Button>
              ) : (
                parsedOk > 0 && (
                  <Button variant="brand" data-testid="resync-preview" onClick={goPreview}>
                    변경 내용 보기
                  </Button>
                )
              )}
              <Button variant="secondary" onClick={handleClose}>
                취소
              </Button>
            </>
          )}
          {step === "preview" && (
            <>
              {counts.needs > 0 && (
                <p className="text-sm text-muted-foreground text-pretty break-keep sm:mr-auto sm:self-center" aria-live="polite">
                  확인 필요 {counts.needs}개는 맞추지 않고 그대로 둬요
                </p>
              )}
              {changes === 0 && (
                <p
                  id={sameNoteId}
                  data-testid="resync-same-note"
                  data-state={canConfirmSame ? "confirm" : "blocked"}
                  aria-live="polite"
                  className="text-sm text-muted-foreground text-pretty break-keep sm:mr-auto sm:self-center"
                >
                  {!canConfirmSame
                    ? "바뀌는 내용이 없어요"
                    : changeCount(counts) + counts.same + counts.needs === 0
                      ? "맞추면 오늘 맞춘 날로 남아요" // 위 요약이 이미 '바뀌는 내용이 없어요'(같은 문장 두 번 금지)
                      : "바뀌는 내용이 없어요. 맞추면 오늘 맞춘 날로 남아요"}
                </p>
              )}
              <Button
                variant="brand"
                data-testid="resync-apply"
                disabled={applying || (changes === 0 ? !canConfirmSame : newDateInvalid)}
                aria-describedby={changes === 0 ? sameNoteId : undefined}
                onClick={handleApply}
              >
                {applying ? (
                  <>
                    <Loader2 className="size-4 motion-safe:animate-spin" />
                    맞추는 중
                  </>
                ) : (
                  "맞추기"
                )}
              </Button>
              <Button variant="secondary" onClick={() => setStep("upload")} disabled={applying}>
                뒤로
              </Button>
            </>
          )}
          {step === "result" && (
            <>
              {!undoInfo && (
                <Button variant="secondary" data-testid="resync-undo" disabled={undoing} onClick={() => void doUndo()}>
                  되돌리기
                </Button>
              )}
              <Button variant="brand" data-testid="resync-close" onClick={handleClose}>
                닫기
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </KindCtx.Provider>
  );
}

// ── 공통 조각 ─────────────────────────────────────────────────────────

function existingBrokers(stocks: Stock[], listed: string[]): string[] {
  return [...new Set(stocks.map((s) => s.broker ?? "").filter((b) => !isUnassignedBroker(b) && !listed.includes(b)))];
}

// ── 1단계 올리기·인식 ────────────────────────────────────────────────

interface UploadProps {
  failedRemoved: boolean;
  shots: Shot[];
  running: boolean;
  remaining: number;
  resolved: ReturnType<typeof resolveScreens>;
  existingBrokers: string[];
  fileInputRef: React.RefObject<HTMLInputElement>;
  onFiles: (f: FileList | File[]) => void;
  onRemove: (s: Shot) => void;
  onRetry: (s: Shot) => void;
  onBroker: (id: number, v: string) => void;
  onAccount: (id: number, v: Stock["category"]) => void;
  initialBroker?: string;
}

function UploadStep({ failedRemoved, shots, running, remaining, resolved, existingBrokers: mine, fileInputRef, onFiles, onRemove, onRetry, onBroker, onAccount, initialBroker }: UploadProps) {
  const T = useT();
  const kind = useKind();
  const [dragOver, setDragOver] = useState(false);
  const full = shots.length >= MAX_SHOTS;
  const done = shots.filter((s) => s.status === "ok").length;
  const finished = shots.filter((s) => s.status !== "pending" && s.status !== "parsing").length;
  const hadFailure = failedRemoved || shots.some((s) => s.status === "failed" || s.status === "truncated" || s.status === "limit");
  const unconfirmed = resolved.some((r) => r.status === "ok" && r.broker === undefined);

  return (
    <div className="space-y-3">
      <p className="flex items-start gap-2 py-2.5 text-sm text-muted-foreground text-pretty break-keep">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{SCREENSHOT_UPLOAD_NOTICE}</span>
      </p>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) onFiles(e.target.files);
          e.target.value = "";
        }}
      />
      {!full && (
        <ScreenshotUploadRow
          testId="resync-dropzone"
          bleed="5"
          title={`${initialBroker ?? T.broker} 보유 ${T.item} 화면을 골라 주세요`}
          hint="최대 5장 · JPG, PNG, WEBP, HEIC · 장당 10MB"
          parsingText=""
          disabled={running || remaining <= 0}
          active={dragOver}
          onPick={() => fileInputRef.current?.click()}
          onDragOver={() => setDragOver(true)}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            onFiles(e.dataTransfer.files);
          }}
        />
      )}
      <p className="text-sm text-muted-foreground text-pretty break-keep">
        {kind === "crypto" ? "보이는 코인 화면과 똑같이 맞춰요. 평단가가 화면에 없으면 기존 값을 그대로 둬요." : "보이는 종목 화면과 똑같이 맞춰요. 평단가가 화면에 없으면 기존 값을 그대로 둬요. 화면에 매입환율이 있으면 읽어서 반영하고, 없으면 기존 값을 그대로 둬요. 확인 화면에서 고칠 수도 있어요. 해외 종목은 달러(외화) 보기로 찍어 주세요."}
      </p>

      <div className="flex flex-col gap-1 text-sm tabular-nums text-muted-foreground" aria-live="polite">
        <span data-testid="resync-remaining">1장에 인식 1회 · 오늘 {remaining}회 남음</span>
        {remaining <= 0 && <span>오늘 인식 횟수를 다 썼어요</span>}
        {shots.length > 0 && finished > 0 && (
          <span>
            {shots.length}장 중 {done}장 인식했어요
          </span>
        )}
      </div>

      {shots.length > 0 && (
        <div className="grid grid-cols-2 gap-2 min-[360px]:grid-cols-3 sm:grid-cols-5">
          {shots.map((s, i) => (
            <ShotThumb key={s.id} shot={s} index={i} remaining={remaining} running={running} onRemove={onRemove} onRetry={onRetry} />
          ))}
        </div>
      )}

      {resolved
        .filter((r) => r.status === "ok")
        .map((r) => {
          const i = shots.findIndex((s) => s.id === r.index);
          const hasLocal = shots.find((s) => s.id === r.index)?.items.some((it) => it.section !== "해외" && it.category !== "foreign");
          return (
            <div key={r.index} className="border-b border-border/40 space-y-2 py-2.5">
              <p className="text-sm font-medium break-keep">사진 {i + 1}</p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Select value={r.broker ?? ""} onValueChange={(v) => onBroker(r.index, v)}>
                  <SelectTrigger data-testid={`resync-broker-select-${r.index}`} className="h-10 w-full text-sm data-[size=default]:h-10 sm:max-w-[220px]">
                    <SelectValue placeholder={`${T.broker} 선택`} />
                  </SelectTrigger>
                  <SelectContent>
                    {r.broker && !mine.includes(r.broker) && !(kind === "crypto" ? LISTED_EXCHANGES : LISTED_FIRMS).includes(r.broker) && (
                      <SelectItem value={r.broker} className="text-sm">{r.broker}</SelectItem>
                    )}
                    {mine.map((b) => (
                      <SelectItem key={b} value={b} className="text-sm">{b}</SelectItem>
                    ))}
                    {kind === "crypto" &&
                      cryptoExchanges.map((ex) => (
                        <SelectItem key={ex.value} value={ex.label} className="text-sm">{ex.label}</SelectItem>
                      ))}
                    {kind === "stock" && securitiesFirms.map((group) => (
                      <div key={group.group}>
                        <div className="px-2 py-1 text-sm font-semibold text-muted-foreground">{group.group}</div>
                        {group.items.map((firm) => (
                          <SelectItem key={firm} value={firm} className="text-sm">{firm}</SelectItem>
                        ))}
                      </div>
                    ))}
                  </SelectContent>
                </Select>
                {hasLocal && kind === "stock" && (
                  <Select value={r.account} onValueChange={(v) => onAccount(r.index, v as Stock["category"])}>
                    <SelectTrigger className="h-10 w-full text-sm data-[size=default]:h-10 sm:max-w-[180px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ACCOUNT_OPTIONS.map((c) => (
                        <SelectItem key={c.value} value={c.value} className="text-sm">{c.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            </div>
          );
        })}
      {hadFailure && (
        <p data-testid="resync-incomplete-note" className="text-sm text-muted-foreground text-pretty break-keep">
          인식 못 한 장이 있어서 삭제는 모두 꺼 둘게요. 다시 시도가 성공하면 다시 계산해요
        </p>
      )}
      {unconfirmed && (
        <p className="text-sm text-muted-foreground text-pretty break-keep">{T.broker}를 고르지 않으면 이 화면에 없는 종목은 지우지 않아요</p>
      )}
    </div>
  );
}

function ShotThumb({ shot, index, remaining, running, onRemove, onRetry }: { shot: Shot; index: number; remaining: number; running: boolean; onRemove: (s: Shot) => void; onRetry: (s: Shot) => void }) {
  const T = useT();
  const busy = shot.status === "parsing";
  return (
    <div className="min-w-0 space-y-1.5" data-testid={`resync-thumb-${index}`}>
      <div className="relative aspect-[3/4] overflow-hidden rounded-lg bg-muted">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={shot.url} alt={`사진 ${index + 1}`} className="size-full object-cover outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10" />
        <span className="absolute top-1 left-1 rounded bg-black/60 px-1.5 text-sm text-white tabular-nums" aria-hidden>{index + 1}</span>
        {!busy && (
          <button
            type="button"
            data-testid={`resync-thumb-remove-${index}`}
            aria-label={`사진 ${index + 1} 빼기`}
            onClick={() => onRemove(shot)}
            className="tap tap-icon absolute top-1 right-1 flex size-6 items-center justify-center rounded-full bg-black/60 text-white after:absolute after:-inset-2 after:content-['']"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        )}
      </div>
      <div data-testid={`resync-thumb-status-${index}`} className="space-y-1 text-sm">
        {shot.status === "pending" && <p className="text-muted-foreground">대기 중</p>}
        {busy && (
          <p className="flex items-center gap-1 text-muted-foreground">
            <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden />
            인식 중
          </p>
        )}
        {shot.status === "ok" && (
          <p className="flex items-center gap-1 text-foreground">
            <Check className="size-4 text-brand" aria-hidden />
            {T.item} {shot.items.length}개
          </p>
        )}
        {(shot.status === "failed" || shot.status === "truncated" || shot.status === "limit") && (
          <>
            <p className="flex items-start gap-1 text-pretty break-keep">
              <AlertCircle className="mt-0.5 size-4 shrink-0" style={{ color: ASSET_THEME.importantHex }} aria-hidden />
              <span className="min-w-0">
                {shot.status === "failed" && "인식하지 못했어요"}
                {shot.status === "truncated" && "일부만 인식됐어요"}
                {shot.status === "limit" && "오늘 인식 횟수를 다 썼어요"}
              </span>
            </p>
            {shot.status === "truncated" && <p className="text-muted-foreground text-pretty break-keep">나눠서 찍어 주세요</p>}
            {shot.status !== "truncated" && (
              <Button type="button" size="sm" variant="secondary" data-testid={`resync-retry-${index}`} className="min-h-10 max-w-full" disabled={running || remaining <= 0} onClick={() => onRetry(shot)}>
                다시 시도
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ── 2단계 변경 미리보기 ──────────────────────────────────────────────

interface PreviewProps {
  diff: DiffResult;
  sel: ResyncSelection;
  existing: Stock[];
  /** 증권사 이관 후보(#310, 주식만) */
  transfers: TransferCandidate[];
  transactions: { stockId: string }[];
  setTransferOn: React.Dispatch<React.SetStateAction<Set<string>>>;
  counts: ResyncCounts;
  /** 이어받기를 뺀 실제 신규 생성 건수 */
  freshAdds: number;
  include: Set<string>;
  setInclude: React.Dispatch<React.SetStateAction<Set<string>>>;
  setRemoveOv: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  setPick: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  setQty: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  setAvgPick: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  setFxPick: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  setTickers: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  fxText: string;
  setFxText: (v: string) => void;
  fxRows: Record<string, string>;
  setFxRows: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  openFx: boolean;
  setOpenFx: (v: boolean) => void;
  usdRate: number;
  jpyRate: number;
  newDate: string;
  setNewDate: (v: string) => void;
}

function PreviewStep({ diff, sel, existing, transfers, transactions, setTransferOn, counts, freshAdds, include, setInclude, setRemoveOv, setPick, setQty, setAvgPick, setFxPick, setTickers, fxText, setFxText, fxRows, setFxRows, openFx, setOpenFx, usdRate, jpyRate, newDate, setNewDate }: PreviewProps) {
  const T = useT();
  const kind = useKind();
  const fxHints = useGuardHints(); // 환율 입력 거부 안내(5.246 #533)
  const groupTitle = (broker: string, category: Stock["category"]) => (kind === "crypto" ? broker : `${broker} · ${categoryShort(category)}`);
  const [openKept, setOpenKept] = useState(false);
  const [openSame, setOpenSame] = useState(false);
  const changed = diff.rows.filter((r) => r.status === "add" || r.status === "change");
  const needs = diff.rows.filter((r) => r.status === "needs");
  const same = diff.rows.filter((r) => r.status === "same");

  // 같은 증권사·계좌 묶음 (증권사 미확정 장은 `증권사 미정`)
  const groups = new Map<string, DiffRow[]>();
  for (const r of changed) {
    const key = groupTitle(r.item!.broker ?? `${T.broker} 미정`, r.item!.category);
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const removeScopes = diff.scopes.filter((s) => diff.removes.some((r) => r.scopeKey === s.key));
  // 새로 추가되는 종목의 매수일 기본값 안내(#139) — 이어받기를 뺀 실제 신규 생성이 있을 때만(O1)
  const hasNewAdd = freshAdds > 0;
  const inherits = inheritedPreds(diff, sel, existing);
  // 일괄 칸은 새 USD 해외 종목에만 적용(JPY 새 종목은 행별 칸, 5.208)
  const newUsdCount = diff.rows.filter((r) => resolveRow(r, sel).type === "add" && r.item?.category === "foreign" && r.item.currency !== "JPY").length;
  const hasNewForeign = newUsdCount > 0;
  // 환율 목록: 제외·삭제로 고른 행을 뺀 해외 연결 행 전부(새·수량 변경·수량 동일)
  const fxRowsList = diff.rows.flatMap((r) => {
    const a = resolveRow(r, sel);
    if (a.type === "skip" || r.item?.category !== "foreign") return [];
    const isNew = a.type === "add" && !inherits.has(r.rowId);
    const base = a.type === "add" ? inherits.get(r.rowId) : a.stock;
    const jpy = (base?.currency ?? r.item.currency) === "JPY";
    const saved = base?.purchaseExchangeRate;
    const today = jpy ? jpyRate : Number(fxText) > 0 ? Number(fxText) : usdRate;
    const cur = isNew ? today : saved;
    return [{ rowId: r.rowId, name: base?.name ?? r.item.name, jpy, isNew, cur, today }];
  });
  const hasForeignRows = fxRowsList.length > 0;
  const checkedRemoves = [...sel.remove];
  const foreignDeleteCandidate = diff.removes.some((r) => r.stock.category === "foreign") || diff.kept.some((s) => s.category === "foreign" && checkedRemoves.includes(s.id));
  const includeToggle = (id: string, on: boolean) =>
    setInclude((p) => {
      const n = new Set(p);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
  const removeChecked = (id: string) => sel.remove.has(id);
  // 체크된 행이 이어받기에 쓰이면 지워지지 않으므로 '변경'(위 행이 '변경'인 것과 일치, #144)
  const inheritedIds = new Set([...inherits.values()].map((s) => s.id));
  const rowLabel = (id: string) => removeRowLabel(removeChecked(id), inheritedIds.has(id));
  const rowLabelClass = (id: string) => ({ 삭제: "text-destructive", 변경: "text-foreground", 유지: "text-muted-foreground" })[rowLabel(id)];
  const toggleRemove = (id: string, on: boolean) => setRemoveOv((p) => ({ ...p, [id]: on }));
  // 이관 후보 A는 접힌 '다른 증권사 종목' 목록에서 뺀다(같은 항목에 체크 칸 2개 금지, #310)
  const transferIds = new Set(transfers.map((t) => t.from.id));
  const keptRows = diff.kept.filter((s) => !transferIds.has(s.id));
  const toggleTransfer = (id: string, on: boolean) =>
    setTransferOn((p) => {
      const n = new Set(p);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
  // 고지 문구(#310 ui 10절): 실제로 지워지고 평가액이 남아 거래가 정리되는 종목·코인이 있는가
  const clearsTx = clearsTradeRecords(existing, diff, sel);
  const transferring = kind === "stock" && checkedTransfers(diff, sel).length > 0;
  const txCountOf = (id: string) => transactions.filter((t) => t.stockId === id).length;

  return (
    <div className="space-y-4">
      <p data-testid="resync-summary" aria-live="polite" aria-atomic className="text-sm text-foreground tabular-nums text-pretty break-keep">
        {summaryParts(counts)}
      </p>
      {transfers.length > 0 && (
        <section data-testid="resync-transfer-card" aria-labelledby="resync-transfer-title" className="border-b border-border/40 space-y-1 py-3" data-screenshot-hide>
          <h3 id="resync-transfer-title" className="text-sm font-bold text-pretty break-keep">같은 종목이 다른 증권사에도 남아 있어요</h3>
          <p className="text-sm text-muted-foreground leading-relaxed text-pretty break-keep">증권사를 옮겼다면 체크해 주세요. 체크한 종목과 거래 기록을 새 증권사 종목으로 옮겨요.</p>
          <ul className="divide-y divide-border/40">
            {transfers.map((t) => {
              const on = sel.transfer?.has(t.from.id) ?? false;
              const m = txCountOf(t.from.id);
              return (
                <CheckRow
                  key={t.from.id}
                  id={t.from.id}
                  testId={`resync-transfer-check-${t.from.id}`}
                  checked={on}
                  onChange={(v) => toggleTransfer(t.from.id, v)}
                  name={t.from.name}
                  label={on ? "옮김" : "유지"}
                  labelClass={on ? "text-foreground" : "text-muted-foreground"}
                  sub={`${t.from.broker} · 수량 ${fmt(t.from.quantity)} → ${t.toBroker}`}
                  note={m > 0 ? `거래 기록 ${m}건을 함께 옮겨요` : "옮길 거래 기록은 없어요"}
                  noteId={`resync-transfer-note-${t.from.id}`}
                />
              );
            })}
          </ul>
        </section>
      )}
      {diff.rows.some((r) => r.reasons.includes("brokerUnconfirmed")) && (
        <p className="text-sm text-muted-foreground text-pretty break-keep">{T.broker}를 못 정한 장이 있어서 삭제는 모두 꺼 뒀어요</p>
      )}

      {[...groups.entries()].map(([title, rows]) => (
        <section key={title} data-testid={`resync-group-${title}`} className="border-b border-border/40 space-y-1 py-3" data-screenshot-hide>
          <GroupHead title={title} count={rows.length} />
          <ul className="divide-y divide-border/40">
            {rows.map((r) => (
              <ItemRow key={r.rowId} row={r} inherited={inherits.get(r.rowId)} qty={sel.qty[r.rowId]} />
            ))}
          </ul>
        </section>
      ))}

      {needs.length > 0 && (
        <section className="border-b border-border/40 space-y-1 py-3" data-screenshot-hide>
          <GroupHead title="확인 필요" count={needs.length} />
          <ul className="divide-y divide-border/40">
            {needs.map((r) => (
              <NeedsRow
                key={r.rowId}
                row={r}
                sel={sel}
                included={include.has(r.rowId)}
                onInclude={(on) => includeToggle(r.rowId, on)}
                onPick={(id) => setPick((p) => ({ ...p, [r.rowId]: id }))}
                onQty={(n) => setQty((p) => ({ ...p, [r.rowId]: n }))}
                onAvg={(n) => setAvgPick((p) => ({ ...p, [r.rowId]: n }))}
                onFx={(n) => setFxPick((p) => ({ ...p, [r.rowId]: n }))}
                onTicker={(t) => setTickers((p) => ({ ...p, [r.rowId]: t }))}
              />
            ))}
          </ul>
        </section>
      )}

      {removeScopes.map((scope) => {
        const rows = diff.removes.filter((r) => r.scopeKey === scope.key);
        const off = rows.some((r) => r.offReason === "incomplete" || r.offReason === "half");
        return (
          <section key={scope.key} className="border-b border-border/40 space-y-1 py-3" data-screenshot-hide>
            <GroupHead title={`${scope.broker} 화면에 없는 종목${kind === "crypto" ? "" : ` · ${categoryShort(scope.category)}`}`} count={rows.length} />
            {off && <p className="text-sm text-muted-foreground text-pretty break-keep">화면이 다 안 담겼을 수 있어요</p>}
            <ul className="divide-y divide-border/40">
              {rows.map((r) => (
                <CheckRow key={r.rowId} id={r.stock.id} testId={`resync-delete-check-${r.stock.id}`} checked={removeChecked(r.stock.id)} onChange={(on) => toggleRemove(r.stock.id, on)} name={r.stock.name} label={rowLabel(r.stock.id)} labelClass={rowLabelClass(r.stock.id)} sub={`수량 ${fmt(r.stock.quantity)}`} note={r.offReason === "soldOut" ? "다 판 종목은 기본으로 그대로 둬요" : r.stock.inactiveStatus ? "거래정지·상장폐지 종목은 기본으로 그대로 둬요" : undefined} noteId={r.offReason === "soldOut" ? `resync-soldout-note-${r.stock.id}` : `resync-inactive-note-${r.stock.id}`} />
              ))}
            </ul>
            {foreignDeleteCandidate && rows.some((r) => r.stock.category === "foreign") && (
              <p className="text-sm text-muted-foreground text-pretty break-keep">{NOTICE_TAX}</p>
            )}
          </section>
        );
      })}

      {keptRows.length > 0 && (
        <Collapsible open={openKept} onOpenChange={setOpenKept}>
          <CollapsibleTrigger data-testid="resync-kept-toggle" className="flex min-h-10 w-full items-center justify-between gap-2 text-left text-sm font-medium text-pretty break-keep">
            <span>
              스크린샷에 없는 다른 <NR>{T.broker}·미지정{kind === "stock" ? "·비상장" : ""}</NR> 종목 {keptRows.length}개
              <span className="block text-sm font-normal text-muted-foreground">기본으로 그대로 둬요</span>
            </span>
            <ChevronDown className={`size-4 shrink-0 motion-safe:transition-[rotate] ${openKept ? "rotate-180" : ""}`} aria-hidden />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className="border-b border-border/40 divide-y divide-border/40 py-1" data-screenshot-hide>
              {keptRows.map((s) => (
                <CheckRow
                  key={s.id}
                  id={s.id}
                  testId={`resync-kept-row-${s.id}`}
                  checked={removeChecked(s.id)}
                  onChange={(on) => toggleRemove(s.id, on)}
                  name={s.name}
                  label={rowLabel(s.id)}
                  labelClass={rowLabelClass(s.id)}
                  sub={s.category === "unlisted" ? "비상장은 직접 입력한 값이라 기본으로 둬요" : `${isUnassignedBroker(s.broker) ? `${T.broker} 미지정` : s.broker}${kind === "crypto" ? "" : ` · ${categoryShort(s.category)}`} · 수량 ${fmt(s.quantity)}`}
                />
              ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      )}

      {same.length > 0 && (
        <Collapsible open={openSame} onOpenChange={setOpenSame}>
          <CollapsibleTrigger className="flex min-h-10 w-full items-center justify-between gap-2 text-left text-sm font-medium">
            <span>그대로 {same.length}건</span>
            <ChevronDown className={`size-4 shrink-0 motion-safe:transition-[rotate] ${openSame ? "rotate-180" : ""}`} aria-hidden />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className="border-b border-border/40 divide-y divide-border/40 py-1" data-screenshot-hide>
              {same.map((r) => (
                <li key={r.rowId} className="min-h-10 py-2.5">
                  <p className="truncate text-sm font-medium">{r.stock?.name ?? r.item!.name}</p>
                  <p className="text-sm text-muted-foreground tabular-nums">
                    수량 {fmt(r.stock?.quantity ?? r.item!.quantity)}
                    {r.change?.qtyKept ? " · 수량은 화면에 없어 기존 값 유지" : ""}
                    {r.change?.avgKept || r.change?.avgUnread ? ` · 평단은 화면에 없어 기존 값 유지` : ""}
                  </p>
                </li>
              ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      )}

      {hasNewAdd && <NewDateRow prefix="resync" kind={kind} count={freshAdds} value={newDate} onChange={setNewDate} today={todayKst()} />}

      {hasForeignRows && (
        <div data-testid="resync-fx-section" className="border-b border-border/40 space-y-2 py-2.5">
          <div>
            <p className="text-sm font-medium break-keep">해외 종목 매입 환율</p>
            <p className="text-sm text-muted-foreground text-pretty break-keep">새 종목은 오늘 환율이 기본이에요. 기존 종목은 고친 것만 바뀌어요.</p>
          </div>
          {hasNewForeign && (
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm break-keep">새 종목 {newUsdCount}개에만 적용</span>
              <Input
                data-testid="resync-fx-input"
                inputMode="decimal"
                className="h-10 w-24 shrink-0 text-right tabular-nums"
                placeholder={String(Math.round(usdRate))}
                value={fxText}
                aria-invalid={fxHints.hints.fx ? true : undefined}
                aria-describedby={fxHints.hints.fx ? "resync-fx-hint" : undefined}
                onChange={(e) => { const next = fxHints.guard("fx", e.target.value, fxText, { allowDecimals: true, maxDecimals: 2, max: 99_999 }, "원"); if (next !== null) setFxText(next); }}
                onBlur={() => fxHints.clear("fx")}
              />
            </div>
          )}
          <NumberInputHint id="resync-fx-hint" message={fxHints.hints.fx ?? null} />
          <Collapsible open={openFx} onOpenChange={setOpenFx}>
            <CollapsibleTrigger data-testid="resync-fx-toggle" className="flex min-h-10 w-full items-center justify-between gap-2 text-left text-sm font-medium">
              <span>종목별 환율 {fxRowsList.length}개</span>
              <ChevronDown className={`size-4 shrink-0 motion-safe:transition-[rotate] ${openFx ? "rotate-180" : ""}`} aria-hidden />
            </CollapsibleTrigger>
            <CollapsibleContent>
              <ul data-testid="resync-fx-list" className="divide-y divide-border/40 rounded-md bg-card px-3 py-1" data-screenshot-hide>
                {fxRowsList.map((f) => {
                  const text = fxRows[f.rowId] ?? "";
                  const v = Number(text);
                  const edited = v > 0 && v !== f.cur;
                  const fmtFx = (n: number) => (f.jpy ? `¥100=₩${n.toLocaleString()}` : `$1=₩${n.toLocaleString()}`);
                  const unit = f.jpy ? "원/100엔" : "원/달러";
                  const current = f.cur === undefined ? "오늘 환율로 계산 중" : f.isNew ? `새 종목 · ${fmtFx(f.cur)}` : fmtFx(f.cur);
                  return (
                    <li key={f.rowId} data-testid={`resync-fx-row-${f.rowId}`} className="flex min-h-12 items-center justify-between gap-3 py-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-medium" title={f.name}>{f.name}</span>
                          {edited && (
                            <span data-testid={`resync-fx-row-edited-${f.rowId}`} className="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-xs font-semibold text-foreground">수정됨</span>
                          )}
                        </div>
                        <p data-testid={`resync-fx-row-current-${f.rowId}`} className="text-sm text-muted-foreground tabular-nums break-keep">
                          {edited && f.cur !== undefined ? `기존 ${fmtFx(f.cur)} → ${fmtFx(v)}` : current}
                        </p>
                      </div>
                      <Input
                        data-testid={`resync-fx-row-input-${f.rowId}`}
                        inputMode="decimal"
                        aria-label={`${f.name} 매입 환율 (${unit})`}
                        className="h-10 w-24 shrink-0 text-right tabular-nums"
                        placeholder={String(Math.round(f.cur ?? f.today))}
                        value={text}
                        onChange={(e) => {
                          const t = fxHints.guard(`fx-${f.rowId}`, e.target.value, text ?? "", { allowDecimals: true, maxDecimals: 2, max: 99_999 }, "원");
                          if (t !== null) setFxRows((p) => ({ ...p, [f.rowId]: t }));
                        }}
                        onBlur={() => fxHints.clear(`fx-${f.rowId}`)}
                      />
                    </li>
                  );
                })}
              </ul>
              <NumberInputHint id="resync-fx-rows-hint" message={Object.entries(fxHints.hints).find(([k, v]) => k.startsWith("fx-") && v)?.[1] ?? null} />
            </CollapsibleContent>
          </Collapsible>
        </div>
      )}

      <div className="space-y-2">
        <ResyncTxNotice clearing={clearsTx} transferring={transferring} />
        <p data-testid="resync-notice-2" className="flex items-start gap-2 text-sm text-muted-foreground text-pretty break-keep">
          <Info className="mt-0.5 size-4 shrink-0 text-sky-600 dark:text-sky-400/70" aria-hidden />
          <span>바뀐 수량·평단은 이번 달 <NR>결산 증감</NR>에 함께 반영돼요</span>
        </p>
      </div>
    </div>
  );
}

const NOTICE_ICON = <Info className="mt-0.5 size-4 shrink-0 text-sky-600 dark:text-sky-400/70" aria-hidden />;
const NOTICE_CLASS = "flex items-start gap-2 text-sm text-muted-foreground text-pretty break-keep";

/** 미리보기 거래 기록 고지(#310): 삭제로 거래가 정리되거나 이관으로 거래가 옮겨질 때 그 사실을, 둘 다 아니면 현행 문구 */
export function ResyncTxNotice({ clearing, transferring }: { clearing: boolean; transferring: boolean }) {
  const T = useT();
  if (!clearing && !transferring) {
    return (
      <p data-testid="resync-notice-1" className={NOTICE_CLASS}>
        {NOTICE_ICON}
        <span>거래 기록은 그대로 남아요. <NR>손익·세금</NR> 계산에 쓸 <NR>매수·매도</NR>는 거래 기록으로 남겨 주세요.</span>
      </p>
    );
  }
  return (
    <>
      {clearing && (
        <p data-testid="resync-notice-1" className={NOTICE_CLASS}>
          {NOTICE_ICON}
          <span>지우는 {T.item}은 거래 기록도 함께 정리돼요</span>
        </p>
      )}
      {transferring && (
        <p data-testid="resync-notice-transfer" className={NOTICE_CLASS}>
          {NOTICE_ICON}
          <span>옮기는 종목의 거래 기록은 새 증권사 종목으로 이어져요</span>
        </p>
      )}
    </>
  );
}

/** 맞춘 결과 대조 1~2줄(5.164). 합계를 못 받았거나 숨김 조건이면 DOM 0 */
export function ReconcileLines({ view }: { view: ReconcileView }) {
  const lines = reconcileLines(view);
  if (lines.length === 0) return null;
  return (
    <div data-testid="resync-reconcile" className="space-y-1">
      {lines.map((l, i) => (
        <p key={i} className="text-sm text-foreground tabular-nums text-pretty break-keep">{l}</p>
      ))}
    </div>
  );
}

function summaryParts(c: ResyncCounts) {
  const label: [keyof ResyncCounts, string][] = [["add", "추가"], ["change", "변경"], ["remove", "삭제"], ["same", "그대로"], ["needs", "확인 필요"]];
  const parts = label.filter(([k]) => c[k] > 0);
  if (parts.length === 0) return "바뀌는 내용이 없어요";
  return parts.map(([k, t], i) => (
    <span key={k} className="whitespace-nowrap">
      {i > 0 && " · "}
      {t} <span className="font-semibold">{c[k]}</span>
    </span>
  ));
}

function GroupHead({ title, count }: { title: string; count: number }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <h3 className="text-sm font-bold text-pretty break-keep">{title}</h3>
      <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{count}건</span>
    </div>
  );
}

const Arrow = ({ a, b }: { a: string; b: string }) => (
  <span className="whitespace-nowrap">
    {a} → <span className="font-semibold text-foreground">{b}</span>
  </span>
);

function ItemRow({ row, inherited, qty }: { row: DiffRow; inherited?: Stock; qty?: number }) {
  const T = useT();
  const item = row.item!;
  // 같은 종목 이어받기는 적용 결과가 '변경'이라 기존 변경 행과 같은 모양으로 보인다(#144)
  const change = inherited ? evaluateLink(item, inherited, (qty ?? 0) > 0 ? qty : undefined) : row.change;
  const isAdd = row.status === "add" && !inherited;
  const parts: React.ReactNode[] = [];
  if (isAdd) {
    parts.push(<span key="q" className="whitespace-nowrap">수량 {fmt(item.quantity)}</span>);
    parts.push(<span key="a" className="whitespace-nowrap">{item.averagePriceEstimated ? "평단(추정)" : "평단"} {fmt(item.averagePrice)}</span>);
  } else if (change) {
    if (change.qty) parts.push(<Arrow key="q" a={`수량 ${fmt(change.qty.before)}`} b={fmt(change.qty.after)} />);
    if (change.avg) parts.push(<Arrow key="a" a={`평단 ${fmt(change.avg.before)}`} b={fmt(change.avg.after)} />);
    if (change.fx) parts.push(<Arrow key="f" a={`매입환율 ${change.fx.before ? fmt(change.fx.before) : "-"}`} b={fmt(change.fx.after)} />);
    if (change.brokerFill) parts.push(<Arrow key="b" a={`${T.broker} 미지정`} b={change.brokerFill.to} />);
    // 화면에서 못 읽은 항목은 기존 값 유지(5.257)
    if (change.qtyKept) parts.push(<span key="qk" className="whitespace-nowrap">수량 유지</span>);
    if (change.avgUnread) parts.push(<span key="ak" className="whitespace-nowrap">평단 유지</span>);
  }
  return (
    <li data-testid={`resync-row-${row.rowId}`} className="min-h-10 py-2.5 last:pb-0">
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate text-sm font-medium">{inherited?.name ?? row.stock?.name ?? item.name}</span>
        <span className={`shrink-0 text-sm ${isAdd ? "text-brand" : "text-foreground"}`}>{isAdd ? "추가" : "변경"}</span>
      </div>
      <p className="flex flex-wrap gap-x-2 text-sm text-muted-foreground tabular-nums">{parts}</p>
      {row.linkedBy === "unassigned" && !change?.brokerFill && <p className="text-sm text-muted-foreground">{T.broker} 미지정 줄과 연결</p>}
      {row.linkedBy === "name" && <p className="text-sm text-muted-foreground">종목명으로 연결</p>}
      {row.linkedBy === "holder" && <p className="text-sm text-muted-foreground">보유 종목과 연결</p>}
    </li>
  );
}

const REASON_TEXT: Partial<Record<NeedsReason, string>> = {
  qtyDecrease: "기존보다 수량이 줄었어요",
  quantityMissing: "화면에서 수량이 안 보였어요",
  tickerMissing: "종목 코드(티커)가 안 보였어요",
  avgSuspect: "읽은 평단이 기존 값·현재 시세와 크게 달라요. 총액을 읽었을 수 있으니 값을 확인해 주세요",
  qtySuspect: "읽은 수량이 기존 수량과 크게 달라요. 총액을 읽었을 수 있으니 값을 확인해 주세요",
  avgConflict: "두 장에서 평단이 서로 달라요. 맞는 값을 골라 주세요",
  fxConflict: "두 장에서 매입환율이 서로 달라요. 맞는 값을 골라 주세요",
};

interface NeedsRowProps {
  row: DiffRow;
  sel: ResyncSelection;
  included: boolean;
  onInclude: (on: boolean) => void;
  onPick: (id: string) => void;
  onQty: (n: number) => void;
  onAvg: (n: number) => void;
  onFx: (n: number) => void;
  onTicker: (t: string) => void;
}

function NeedsRow({ row, sel, included, onInclude, onPick, onQty, onAvg, onFx, onTicker }: NeedsRowProps) {
  const T = useT();
  const kindN = useKind();
  const qtyHints = useGuardHints(); // 수량 입력 거부 안내(5.246 #533) — 국내 주식은 정수, 해외·코인은 소수 허용
  const item = row.item!;
  const cand = item.quantityCandidates;
  const blocked = row.reasons.includes("brokerUnconfirmed");
  const applicable = resolveRow(row, sel).type !== "skip";
  return (
    <li data-testid={`resync-needs-input-${row.rowId}`} className="space-y-2 py-2.5 last:pb-0">
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate text-sm font-medium">{row.stock?.name ?? item.name}</span>
        <span className="shrink-0 text-sm" style={{ color: ASSET_THEME.importantHex }}>
          {included && !applicable ? "제외됨" : "확인 필요"}
        </span>
      </div>
      <p className="text-sm text-muted-foreground tabular-nums text-pretty break-keep">
        {item.broker ?? `${T.broker} 미정`} · {item.quantityMissing ? "수량 안 보임" : `수량 ${fmt(item.quantity)}`}
        {row.change?.qty ? ` (기존 ${fmt(row.change.qty.before)})` : ""}
      </p>
      {row.change?.brokerFill && <p className="text-sm text-muted-foreground text-pretty break-keep">{T.broker} 미지정 → {row.change.brokerFill.to}</p>}
      {row.linkedBy === "unassigned" && !row.change?.brokerFill && <p className="text-sm text-muted-foreground">{T.broker} 미지정 줄과 연결</p>}
      {row.linkedBy === "name" && <p className="text-sm text-muted-foreground">종목명으로 연결</p>}
      {(row.reasons.includes("avgSuspect") || row.reasons.includes("qtySuspect")) && (
        <p className="text-sm text-foreground tabular-nums text-pretty break-keep">
          화면 {row.reasons.includes("avgSuspect") ? `평단 ${fmt(item.averagePrice)}` : `수량 ${fmt(item.quantity)}`}
          {row.stock ? ` · 기존 ${row.reasons.includes("avgSuspect") ? `평단 ${fmt(row.stock.averagePrice)}` : `수량 ${fmt(row.stock.quantity)}`}` : ""}
        </p>
      )}
      {row.reasons.map((r) => REASON_TEXT[r] && <p key={r} className="text-sm text-muted-foreground">{REASON_TEXT[r]}</p>)}
      {cand && <p className="text-sm text-muted-foreground tabular-nums text-pretty break-keep">두 장에서 수량이 달라요: {cand.map((q) => `${fmt(q)}${T.qty}`).join("·")}</p>}
      {row.reasons.includes("ambiguous") && row.candidates && (
        <div className="space-y-1">
          {row.reasons.includes("otherType") && row.candidates.length === 1 ? (
            <p className="text-sm text-muted-foreground text-pretty break-keep">고른 유형에는 이 종목이 없어요. 다른 계좌 항목을 맞출까요?</p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground text-pretty break-keep">같은 종목이 여러 곳에 있어요. 어느 항목을 맞출까요?</p>
              {row.reasons.includes("otherType") ? (
                <p className="text-sm text-muted-foreground text-pretty break-keep">고른 유형에는 없고 다른 계좌에 있어요</p>
              ) : (
                row.reasons.includes("multiAccount") && <p className="text-sm text-muted-foreground text-pretty break-keep">계좌가 달라 하나로 정할 수 없었어요</p>
              )}
            </>
          )}
          <Select onValueChange={(id) => { onPick(id); onInclude(true); }}>
            <SelectTrigger className="h-10 w-full text-sm text-left data-[size=default]:h-10 [&_[data-slot=select-value]_span]:min-w-0 [&_[data-slot=select-value]_span]:truncate [&_[data-slot=select-value]_span]:leading-4"><SelectValue placeholder="항목 선택" /></SelectTrigger>
            <SelectContent>
              {row.candidates.map((c) => (
                <SelectItem key={c.id} value={c.id} className="min-h-10 text-sm">
                  <span className="flex flex-col">
                    <span className="text-pretty break-keep">
                      {isUnassignedBroker(c.broker) ? `${T.broker} 미지정` : c.broker} · {categoryShort(c.category)}
                      {c.description ? ` · ${c.description}` : ""}
                    </span>
                    <span className="text-muted-foreground tabular-nums">수량 {fmt(c.quantity)}{T.qty}{c.purchaseDate ? ` · 매수일 ${c.purchaseDate}` : ""}</span>
                  </span>
                </SelectItem>
              ))}
              {row.reasons.includes("otherType") && <SelectItem value={PICK_NEW} className="min-h-10 text-sm">새 항목으로 추가</SelectItem>}
            </SelectContent>
          </Select>
        </div>
      )}
      {item.averageCandidates && row.reasons.includes("avgConflict") && (
        <ConflictPick label="평단" values={item.averageCandidates} onPick={(n) => { onAvg(n); onInclude(true); }} />
      )}
      {item.fxCandidates && row.reasons.includes("fxConflict") && (
        <ConflictPick label="매입환율" values={item.fxCandidates} onPick={(n) => { onFx(n); onInclude(true); }} />
      )}
      {(row.reasons.includes("quantityMissing") || cand) && (
        <label className="block space-y-1">
          <span className="block text-sm text-muted-foreground">{row.reasons.includes("quantityMissing") ? "수량을 직접 알려 주세요" : "맞는 수량을 입력해 주세요"}</span>
        <Input
          inputMode="decimal"
          aria-label={row.reasons.includes("quantityMissing") ? "수량을 직접 알려 주세요" : "맞는 수량을 입력해 주세요"}
          className="h-10 w-28 tabular-nums"
          placeholder={row.reasons.includes("quantityMissing") ? "수량" : String(item.quantity)}
          aria-invalid={qtyHints.hints.q ? true : undefined}
          aria-describedby={qtyHints.hints.q ? `resync-qty-hint-${row.rowId}` : undefined}
          onChange={(e) => {
            // 비제어 입력 — 거부하면 직전 값(data-prev)으로 되돌린다
            const el = e.target;
            const domestic = kindN === "stock" && (row.stock?.category ?? item.category) === "domestic";
            const next = qtyHints.guard("q", el.value, el.dataset.prev ?? "", { allowDecimals: !domestic, maxDecimals: domestic ? 0 : 6, max: QTY_MAX }, kindN === "crypto" ? "개" : "주");
            if (next === null) { el.value = el.dataset.prev ?? ""; return; }
            el.value = next; el.dataset.prev = next;
            const n = Number(next) || 0; onQty(n); if (n > 0) onInclude(true);
          }}
          onBlur={() => qtyHints.clear("q")}
        />
        <NumberInputHint id={`resync-qty-hint-${row.rowId}`} message={qtyHints.hints.q ?? null} />
        </label>
      )}
      {row.reasons.includes("tickerMissing") && (
        <label className="block space-y-1">
          <span className="block text-sm text-muted-foreground">티커를 직접 알려 주세요</span>
        <Input
          aria-label="티커를 직접 알려 주세요"
          className="h-10 w-32 font-mono"
          placeholder="예: AAPL"
          onChange={(e) => { const t = e.target.value.toUpperCase().replace(/[^A-Z0-9./]/g, "").slice(0, 8); onTicker(t); if (t) onInclude(true); }}
        />
        </label>
      )}
      {!blocked && (
        <label className="flex min-h-10 cursor-pointer items-start gap-2 text-sm">
          <Checkbox checked={included} onCheckedChange={(v) => onInclude(v === true)} className="relative mt-0.5 after:absolute after:-inset-3" />
          <span className="flex flex-col">
            <span>{row.reasons.includes("avgSuspect") || row.reasons.includes("qtySuspect") ? "이 값이 맞아요 · 맞추기" : "이 항목도 맞추기"}</span>
            <span className="text-sm text-muted-foreground text-pretty break-keep">체크하지 않으면 그대로 둬요</span>
          </span>
        </label>
      )}
    </li>
  );
}

/** 두 장이 같은 항목을 다르게 읽었을 때 값을 고르는 칸(5.257). 고르기 전에는 그 행이 적용되지 않는다 */
function ConflictPick({ label, values, onPick }: { label: string; values: number[]; onPick: (n: number) => void }) {
  return (
    <Select onValueChange={(v) => onPick(Number(v))}>
      <SelectTrigger aria-label={`${label} 고르기`} className="h-10 w-full text-sm text-left data-[size=default]:h-10"><SelectValue placeholder={`${label} 고르기`} /></SelectTrigger>
      <SelectContent>
        {values.map((v) => (
          <SelectItem key={v} value={String(v)} className="min-h-10 text-sm tabular-nums">{label} {fmt(v)}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function CheckRow({ id, testId, checked, onChange, name, label, labelClass, sub, note, noteId }: { note?: string; noteId?: string; id: string; testId: string; checked: boolean; onChange: (on: boolean) => void; name: string; label: string; labelClass: string; sub: string }) {
  return (
    <li className="min-h-10 [&:last-child>label]:pb-0">
      <label htmlFor={`resync-chk-${id}`} className="flex min-h-10 cursor-pointer items-start gap-3 py-2.5">
        <Checkbox id={`resync-chk-${id}`} data-testid={testId} checked={checked} onCheckedChange={(v) => onChange(v === true)} className="relative mt-0.5 after:absolute after:-inset-3" />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate text-sm font-medium">{name}</span>
            <span className={`shrink-0 text-sm ${labelClass}`}>{label}</span>
          </span>
          <span className="block text-sm text-muted-foreground tabular-nums text-pretty break-keep">{sub}</span>
          {note && <span data-testid={noteId} className="block text-sm text-muted-foreground text-pretty break-keep">{note}</span>}
        </span>
      </label>
    </li>
  );
}
