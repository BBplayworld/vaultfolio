"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toGaAssetType, track } from "@/lib/analytics/ga";
import { ADD_TRIGGER_EVENTS, dispatchAddCashTx, dispatchAddCryptoTx, dispatchAddLoanTx, dispatchAddPhysical, dispatchAddRealEstate, dispatchAddStock, dispatchAddTrade, dispatchOpenYearlyNetAsset, dispatchResyncBalance } from "@/app/(main)/_components/layout/navigation/asset-dispatch";
import { Plus, Building2, TrendingUp, Bitcoin, Wallet, CreditCard, ImageUp, ChevronLeft, ChevronRight, ChevronDown, History, ArrowLeftRight, Gem, Check, X, RefreshCw } from "lucide-react";
import { ASSET_TILE_COLOR, LAYER_ACTION_DARK, LAYER_GHOST_DARK, LAYER_TILE_DARK, LAYER_TILE_LIGHT, Z_LAYER } from "@/config/theme";
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { usePWAInstall } from "@/hooks/use-pwa-install";
import { useAssetNavigation, type DetailTab } from "../navigation/navigation-context";
import { CATEGORY_REFRESHED_EVENT, heldRefreshCategories, lastRefreshedAt, type RefreshCategory } from "@/lib/asset/asset-refresh-status";
import { buildUpdateRows, getLastDepth, missingAddTypes, rememberDepth, rowMetaText, type UpdateCounts, type UpdateRowType } from "@/lib/asset/update-sheet";
import { consumeResyncSignal, isRefreshCategory, nextDialogWatch, resyncNoticeText, shouldTrackResyncContinue } from "@/lib/asset/resync-return";
import { Button } from "@/components/ui/button";
import { getAssetData } from "@/lib/asset/asset-storage";
import { restoreFocusAfterDialog } from "@/lib/restore-focus";

type AssetType = "real-estate" | "stock" | "crypto" | "cash" | "loan" | "physical" | "yearly-net-asset";
// home: 1depth 큰 선택 2개 / update: 2depth 보유 자산군 + 자산 추가 접힘 / trade: 2depth 매수·매도 4행 / select-method: 자산군 방법 선택 (5.240 #521 D안)
type Step = "home" | "update" | "trade" | "select-method";

// 시트 리스트 진입 stagger 공용 클래스 (모션 비활성 환경에선 즉시 표시)
const ENTER = "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-300";

const ASSET_TYPES = [
  { type: "real-estate" as AssetType, label: "부동산", icon: Building2, hasScreenshot: false, navigateTab: "real-estate" as string | null },
  { type: "stock" as AssetType, label: "주식", icon: TrendingUp, hasScreenshot: true, navigateTab: "stocks" as string | null },
  { type: "crypto" as AssetType, label: "암호화폐", icon: Bitcoin, hasScreenshot: true, navigateTab: "crypto" as string | null },
  { type: "cash" as AssetType, label: "현금성 자산", icon: Wallet, hasScreenshot: true, navigateTab: "cash" as string | null },
  { type: "physical" as AssetType, label: "실물 자산", icon: Gem, hasScreenshot: false, navigateTab: "physical" as string | null },
  { type: "loan" as AssetType, label: "대출", icon: CreditCard, hasScreenshot: true, navigateTab: "loans" as string | null },
  { type: "yearly-net-asset" as AssetType, label: "과거 순자산", icon: History, hasScreenshot: false, navigateTab: null },
];

const EVENT_MAP: Record<AssetType, string> = ADD_TRIGGER_EVENTS;

// 첫 화면 행 메타 — 순서는 lib/asset/update-sheet.ts UPDATE_ROW_ORDER(고정)가 정한다
const ROW_META: Record<UpdateRowType, { label: string; icon: typeof Plus; asset: AssetType; tab: DetailTab }> = {
  stock: { label: "주식", icon: TrendingUp, asset: "stock", tab: "stocks" },
  crypto: { label: "암호화폐", icon: Bitcoin, asset: "crypto", tab: "crypto" },
  cash: { label: "현금성 자산", icon: Wallet, asset: "cash", tab: "cash" },
  loan: { label: "대출", icon: CreditCard, asset: "loan", tab: "loans" },
  realEstate: { label: "부동산", icon: Building2, asset: "real-estate", tab: "real-estate" },
  physical: { label: "실물 자산", icon: Gem, asset: "physical", tab: "physical" },
};

// 거래 기록 대상 4종 — 거래 단계 행·목록 위 칩이 같은 dispatch를 쓴다(주식·코인은 거래 입력 창 안에서 방법 선택)
const TRADE_TYPES = [
  { type: "stock" as const, row: "주식 매수·매도", dispatch: dispatchAddTrade },
  { type: "crypto" as const, row: "코인 매수·매도", dispatch: dispatchAddCryptoTx },
  { type: "cash" as const, row: "현금 입출금", dispatch: dispatchAddCashTx },
  { type: "loan" as const, row: "대출 상환·추가", dispatch: dispatchAddLoanTx },
];

// 목록 행 구분선 — 첫 행 제외, 타일 오른쪽부터 헤어라인
const ROW_DIVIDER = (i: number) => (i > 0 ? "before:absolute before:top-0 before:right-0 before:left-14 before:h-px before:bg-border/40 dark:before:bg-white/7" : "");

export function FloatingAddButton() {
  const isMobile = useIsMobile();
  const [isOpen, setIsOpen] = useState(false);
  const [step, setStep] = useState<Step>("home");
  const [addOpen, setAddOpen] = useState(false); // 2depth 자산 추가 펼침(메모리, 시트 닫으면 접힘)
  const [selectedType, setSelectedType] = useState<AssetType | null>(null);
  const { navigate, view } = useAssetNavigation();
  const { isStandalone } = usePWAInstall();
  const [isHidden, setIsHidden] = useState(false);
  const [screenshotOpen, setScreenshotOpen] = useState(false);
  // 현금·대출 보유자 여부 — select-method 진입 시 1회 판정(#93). 보유자는 추가가 아니라 잔액 맞추기로 간다
  const [holderResync, setHolderResync] = useState(false);
  // 주식·코인 보유 여부 — select-method 진입 시 신선값 1회 판정. 제목·직접 입력 이름 표시 전용(dispatch·GA는 읽지 않는다)
  const [methodHeld, setMethodHeld] = useState(false);
  // 이어서 맞추기(#110) — armed: 창이 열려 있는 최신화 자산군(메모리 1개), resumeNotice: 복귀 후 상단 줄에 쓸 자산군
  const armedRef = useRef<RefreshCategory | null>(null);
  const [resumeNotice, setResumeNotice] = useState<RefreshCategory | null>(null);
  const watchRef = useRef<MutationObserver | null>(null);
  // 시트 닫힘 포커스(#115) — openerRef: 열기 직전 포커스 요소, handoffRef: 방법 선택 등으로 다른 창이 이어서 열리면 true(복귀 생략, 잔액 맞추기 goAddRef와 같은 방식)
  const openerRef = useRef<HTMLElement | null>(null);
  const handoffRef = useRef(false);
  const openSheet = () => {
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    handoffRef.current = false;
    track("feature_use", { category: "asset_update_open" }); // 열릴 때 1회 — 출처·자산 종류·건수·금액 없음. 이어서 맞추기 복귀 재열림은 openSheet를 거치지 않아 세지 않는다
    setStep(getLastDepth() ?? "home"); // 재진입: 마지막 2depth를 바로 연다(앱을 다시 띄우면 1depth부터)
    setIsOpen(true);
  };
  const restoreSheetFocus = (e: Event) => {
    e.preventDefault();
    if (handoffRef.current) { handoffRef.current = false; return; } // 다음 창이 포커스를 가진다
    restoreFocusAfterDialog(openerRef.current, { skipIfOtherDialog: true });
  };
  const viewKey = `${view.type}:${(view as { tab?: string }).tab ?? ""}`;

  // 최상단(scrollY ≤ 50)에서만 노출 — 스크롤 다운 시 즉시 숨김
  useEffect(() => {
    const onScroll = () => {
      setIsHidden(window.scrollY > 50);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // 하단 네비·넛지에서 시트 열기 이벤트 수신. detail.category가 있으면 첫 화면을 건너뛰고
  // 해당 카테고리의 단건 흐름으로 바로 진입(넛지 CTA — 가장 오래된 카테고리 1개)
  useEffect(() => {
    const handler = (e: Event) => {
      const category = (e as CustomEvent<{ category?: RefreshCategory }>).detail?.category;
      openSheet();
      if (category) handleHoldingsClick(category as AssetType);
    };
    window.addEventListener("open-add-asset-sheet", handler);
    return () => window.removeEventListener("open-add-asset-sheet", handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 저장 완료 신호 — 대기 중인 자산군과 같을 때만 보유 현황 목록으로 복귀(취소·상세 편집·마법사는 대기 없음 → 무시)
  useEffect(() => {
    const handler = (e: Event) => {
      const category = (e as CustomEvent<{ category?: RefreshCategory }>).detail?.category;
      if (!category) return;
      const r = consumeResyncSignal(armedRef.current, category);
      armedRef.current = r.armed;
      if (!r.resume) return;
      rememberDepth("update");
      setStep("update");
      setResumeNotice(category);
      setIsOpen(true);
    };
    window.addEventListener(CATEGORY_REFRESHED_EVENT, handler);
    return () => window.removeEventListener(CATEGORY_REFRESHED_EVENT, handler);
  }, []);

  // 대기 중 연 창이 저장 신호 없이 닫히면(취소) 대기 해제 — 이후 상세 편집 저장이 시트를 열지 않게
  const watchDialogCancel = () => {
    watchRef.current?.disconnect();
    let seen = false;
    const check = () => {
      const present = !!document.querySelector('[role="dialog"]:not([data-state="closed"]):not(#fab-sheet)');
      const r = nextDialogWatch(seen, present);
      seen = r.seen;
      if (!r.release) return;
      watchRef.current?.disconnect();
      watchRef.current = null;
      requestAnimationFrame(() => { armedRef.current = null; }); // 저장 신호는 같은 tick에 이미 소비됨
    };
    const ob = new MutationObserver(check);
    ob.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-state"] });
    watchRef.current = ob;
  };
  useEffect(() => () => watchRef.current?.disconnect(), []);

  // 화면 이동(상세 탭 편집·성과 등)이면 복귀 대기 해제
  useEffect(() => {
    armedRef.current = null;
  }, [viewKey]);

  // 인증카드 다이얼로그 열림 상태 추적
  useEffect(() => {
    const handler = (e: Event) => {
      const open = (e as CustomEvent<{ open: boolean }>).detail?.open;
      setScreenshotOpen(!!open);
    };
    window.addEventListener("screenshot-dialog-toggle", handler);
    return () => window.removeEventListener("screenshot-dialog-toggle", handler);
  }, []);

  // 노출 페이지: 홈 + 상세 허브만. 상세 하위 탭·성과·더보기·인증카드에서는 숨김.
  const allowedByView = view.type === "home" || (view.type === "detail" && view.tab === "hub");
  const showBar = allowedByView && !screenshotOpen && !isStandalone;

  const resetState = () => {
    setStep("home");
    setSelectedType(null);
    setHolderResync(false);
    setMethodHeld(false);
    setResumeNotice(null);
    setAddOpen(false);
  };
  const goStep = (next: Step) => {
    if (next !== "select-method") rememberDepth(next);
    setStep(next);
  };

  // 첫 화면 데이터 — 열림·복귀 시 신선값 1회 판정(저장 직후 context 갱신 지연 방지). 행 순서 고정·보유분만, 맞춘 날은 이 기기 메타
  const homeView = useMemo(() => {
    if (!isOpen || step !== "update") return null;
    const d = getAssetData();
    const counts: UpdateCounts = { stock: d.stocks?.length ?? 0, crypto: d.crypto?.length ?? 0, cash: d.cash?.length ?? 0, loan: d.loans?.length ?? 0, realEstate: d.realEstate?.length ?? 0, physical: d.physicalAssets?.length ?? 0 };
    const rows = buildUpdateRows(counts, lastRefreshedAt, Date.now());
    const firstTodo = rows.find((r) => r.status && r.status.kind !== "today")?.type ?? null;
    const heldRefresh = heldRefreshCategories(d);
    const notice = resumeNotice
      ? resyncNoticeText(resumeNotice, { held: heldRefresh, refreshedToday: (c) => rows.some((r) => r.type === c && r.status?.kind === "today"), hasRealEstateOrPhysical: counts.realEstate + counts.physical > 0 })
      : null;
    return { rows, add: missingAddTypes(counts), firstTodo, notice };
  }, [isOpen, step, resumeNotice]);

  // 복귀 시 포커스 — 첫 미맞춤 보유 행(없으면 [완료])
  useEffect(() => {
    if (!isOpen || step !== "update" || !resumeNotice) return;
    const id = requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>('[data-resync-first="true"]');
      el?.focus({ preventScroll: true }); // 하단 [완료]로 포커스가 가도 상단 상태 줄이 가려지지 않게 스크롤 금지
      el?.closest<HTMLElement>('[data-testid="fab-sheet-body"]')?.scrollTo({ top: 0 });
    });
    return () => cancelAnimationFrame(id);
  }, [isOpen, step, resumeNotice]);

  // 단건: 카드의 "보유현황" 클릭 — 즉시 처리(기존 select-type→select-action 동작과 동일, 회귀 없음)
  const handleHoldingsClick = (type: AssetType) => {
    const asset = ASSET_TYPES.find((a) => a.type === type);
    if (shouldTrackResyncContinue(resumeNotice, type)) track("feature_use", { category: "resync_continue" });
    setSelectedType(type);
    if (!asset?.hasScreenshot) {
      track("asset_add_start", { asset_type: toGaAssetType(type), method: "manual" });
      if (type === "real-estate") dispatchAddRealEstate();
      else if (type === "physical") dispatchAddPhysical();
      else if (type === "yearly-net-asset") {
        // 연도별 순자산(YearlyNetAssetChart)이 마운트되어야 열 수 있다 — 이동 후 열기 요청 1회를 남기면
        // 차트가 마운트 시/이벤트 수신 시 꺼내 쓴다(타이머 없음). 이미 연 탭이면 이벤트로 바로 열린다.
        navigate({ type: "activity", tab: "change", init: { scope: "all", period: "year" } });
        dispatchOpenYearlyNetAsset();
      }
      else window.dispatchEvent(new CustomEvent(EVENT_MAP[type]));
      handoffRef.current = true;
      setIsOpen(false);
      resetState();
    } else {
      if (type === "cash" || type === "loan") {
        const fresh = getAssetData();
        setHolderResync((type === "cash" ? fresh.cash : fresh.loans).length > 0);
      } else setHolderResync(false);
      setMethodHeld(heldRefreshCategories(getAssetData()).includes(type as RefreshCategory));
      setStep("select-method");
    }
  };

  // 자산군 행 — 주식·코인·현금·대출은 방법 시트, 부동산·실물은 등록된 자산의 평가액 수정(기존 trigger-edit 이벤트): 1건이면 바로 수정 창, 2건 이상이면 상세 탭
  const handleRowClick = (t: UpdateRowType) => {
    if (t !== "realEstate" && t !== "physical") { handleHoldingsClick(ROW_META[t].asset); return; }
    const d = getAssetData();
    const list = t === "realEstate" ? (d.realEstate ?? []) : (d.physicalAssets ?? []);
    if (list.length === 0) { handleHoldingsClick(ROW_META[t].asset); return; }
    armedRef.current = null;
    if (list.length === 1) {
      window.dispatchEvent(new CustomEvent(t === "realEstate" ? "trigger-edit-real-estate" : "trigger-edit-physical", { detail: { id: list[0].id } }));
      handoffRef.current = true;
    } else {
      navigate({ type: "detail", tab: ROW_META[t].tab });
    }
    setIsOpen(false);
    resetState();
  };

  const handleMethodSelect = (mode: "screenshot" | "manual") => {
    if (!selectedType) return;

    track("asset_add_start", { asset_type: toGaAssetType(selectedType), method: mode });
    if (selectedType === "stock") dispatchAddStock(mode);
    else if (mode === "manual" && holderResync && (selectedType === "cash" || selectedType === "loan")) dispatchResyncBalance(selectedType);
    else window.dispatchEvent(new CustomEvent(EVENT_MAP[selectedType], { detail: { mode } }));
    const armTarget = isRefreshCategory(selectedType) ? selectedType : null; // 마법사(directInput="add")는 FAB를 거치지 않아 대기 없음
    handoffRef.current = true;
    setIsOpen(false);
    resetState();
    armedRef.current = armTarget;
    if (armTarget) watchDialogCancel();
  };

  // 거래 기록 시작 — 2depth 매수·매도 행: 해당 입력 창을 열고 시트를 닫는다(복귀 포커스는 다음 창이 가진다)
  const startTrade = (type: (typeof TRADE_TYPES)[number]["type"]) => {
    TRADE_TYPES.find((t) => t.type === type)?.dispatch();
    handoffRef.current = true;
    setIsOpen(false);
    resetState();
  };

  const selectedAsset = ASSET_TYPES.find((a) => a.type === selectedType);

  const sheetTitle = () => {
    if (step !== "select-method") return "자산 업데이트";
    if (holderResync || methodHeld) return `${selectedAsset?.label} 맞추기`;
    return `${selectedAsset?.label} 추가`;
  };

  const buttonEl = (
    <button
      onClick={() => openSheet()}
      className="w-full max-w-xs flex items-center justify-center gap-2 rounded-xl
      py-3 text-base font-bold tap tap-card transition-colors
      bg-brand/10 text-foreground/90 hover:bg-brand/20 focus-visible:ring-2 focus-visible:ring-ring"
      aria-label="자산 업데이트"
      data-tutorial="tutorial-fab"
    >
      <Plus className="size-5" />
      자산 업데이트
    </button>
  );

  return (
    <>
      {/* 모바일: 하단 고정 바 (배경·헤어라인·스크롤 hide 포함) */}
      {showBar && isMobile && (
        <div
          style={{ zIndex: Z_LAYER.floating }}
          className={`pwa-fab-container fixed bottom-0 left-0 right-0 transition-[transform,opacity] duration-150
          ${isHidden ? "translate-y-[calc(100%+1rem)] opacity-0 pointer-events-none" : "translate-y-0 opacity-100"}`}
        >
          <div
            className="relative bg-background border-t border-border dark:border-t-0 flex justify-center
            px-4 py-2 pb-[max(0.8rem,env(safe-area-inset-bottom))]"
          >
            <button
              onClick={() => openSheet()}
              className="w-full max-w-[240px] flex items-center justify-center gap-1.5 rounded-xl
              py-2.5 text-sm font-bold tap tap-card transition-colors
              bg-brand/10 text-foreground hover:bg-brand/20 focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="자산 업데이트"
              data-tutorial="tutorial-fab"
            >
              <Plus className="size-4" />
              자산 업데이트
            </button>
          </div>
        </div>
      )}

      {/* PC: 페이지 컨텐츠 흐름 안의 인라인 버튼 (footer 위, max-width 상속, shadow/배경 없음) */}
      {showBar && isMobile === false && (
        <div className="pwa-fab-container w-full flex justify-center">
          {buttonEl}
        </div>
      )}

      <Sheet open={isOpen} onOpenChange={(open) => { setIsOpen(open); if (!open) { armedRef.current = null; resetState(); } }}>
        <SheetContent
          id="fab-sheet"
          onCloseAutoFocus={restoreSheetFocus}
          side={isMobile ? "bottom" : "right"}
          hideClose={isMobile}
          closeLabel="닫기"
          className={isMobile
            ? "rounded-t-2xl gap-0 overflow-hidden max-h-[calc(100dvh-48px)] select-none [-webkit-touch-callout:none] [&_input]:select-text [&_textarea]:select-text [&_[contenteditable]]:select-text"
            : "rounded-t-2xl gap-0 overflow-hidden select-none [-webkit-touch-callout:none] [&_input]:select-text [&_textarea]:select-text [&_[contenteditable]]:select-text"}
        >
          {isMobile && (
            <div
              className="absolute top-0 left-16 right-16 h-10 flex items-center justify-center cursor-grab touch-none z-50"
              onPointerDown={(e) => {
                const startY = e.clientY;
                const target = e.currentTarget;
                const sheet = target.closest('[data-slot="sheet-content"]') as HTMLElement | null;
                if (!sheet) return;
                target.setPointerCapture(e.pointerId);
                const onMove = (ev: PointerEvent) => {
                  const dy = Math.max(0, ev.clientY - startY);
                  sheet.style.transform = `translateY(${dy}px)`;
                  sheet.style.transition = "none";
                };
                const onUp = (ev: PointerEvent) => {
                  const dy = Math.max(0, ev.clientY - startY);
                  sheet.style.transition = "";
                  sheet.style.transform = "";
                  target.removeEventListener("pointermove", onMove);
                  target.removeEventListener("pointerup", onUp);
                  target.removeEventListener("pointercancel", onUp);
                  if (dy > 80) { armedRef.current = null; setIsOpen(false); }
                };
                target.addEventListener("pointermove", onMove);
                target.addEventListener("pointerup", onUp);
                target.addEventListener("pointercancel", onUp);
              }}
              aria-hidden="true"
            >
              <div className="w-10 h-1.5 rounded-full bg-muted-foreground/30 dark:bg-white/18" />
            </div>
          )}
          {/* 머리 고정 — 제목·모바일 닫기 X(40×40)는 본문이 스크롤돼도 남는다 */}
          <SheetHeader className={`shrink-0 flex-row items-center justify-between gap-2 min-h-14 p-0 pl-4 ${isMobile ? "pt-3 pr-2" : "pr-12"}`}>
            <div className="flex min-w-0 items-center gap-1">
              {(step === "update" || step === "trade") && (
                <button
                  type="button"
                  data-testid="asset-update-back"
                  aria-label="뒤로"
                  onClick={() => goStep("home")}
                  className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-hidden tap tap-btn"
                >
                  <ChevronLeft className="size-5" aria-hidden="true" />
                </button>
              )}
              <SheetTitle className="truncate">{step === "trade" ? "매수·매도 기록" : sheetTitle()}</SheetTitle>
            </div>
            {isMobile && (
              <SheetClose
                aria-label="닫기"
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-hidden tap tap-btn "
              >
                <X className="size-5" aria-hidden="true" />
              </SheetClose>
            )}
          </SheetHeader>

          <div data-testid="fab-sheet-body" className="min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y pt-2 pb-[max(16px,var(--sa-bottom,env(safe-area-inset-bottom)))] [html:not([data-device=pc])_&]:pb-[calc(max(var(--sa-bottom,env(safe-area-inset-bottom)),34px)+40px)]">

          {step === "home" && (
            <div className="flex flex-col gap-2 px-3">
              {([
                { id: "update" as const, title: "자산 업데이트", sub: "내 실제 자산으로 맞춰요", icon: RefreshCw, tile: ASSET_TILE_COLOR.stock },
                { id: "trade" as const, title: "매수·매도 기록", sub: "사고판 내역을 남겨요", icon: ArrowLeftRight, tile: ASSET_TILE_COLOR.trade },
              ]).map(({ id, title, sub, icon: Icon, tile }) => (
                <button
                  key={id}
                  type="button"
                  data-testid={`asset-update-menu-${id}`}
                  onClick={() => goStep(id)}
                  className={`flex min-h-[72px] w-full items-center gap-3 rounded-xl bg-card px-4 py-3 text-left shadow-xs hover:bg-accent ${LAYER_ACTION_DARK} tap tap-card`}
                >
                  <span className={`${LAYER_TILE_LIGHT} ${LAYER_TILE_DARK}`} style={{ "--tile": tile } as React.CSSProperties}>
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-bold">{title}</span>
                    <span className="block text-sm text-muted-foreground">{sub}</span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
              ))}
            </div>
          )}

          {step === "trade" && (
            <div className="px-3">
              <div data-testid="asset-update-trade-list" className={`overflow-hidden rounded-xl bg-card p-1 shadow-xs ${LAYER_ACTION_DARK}`}>
                {TRADE_TYPES.map(({ type, row }, i) => (
                  <button
                    key={type}
                    type="button"
                    data-testid={`trade-row-${type}`}
                    onClick={() => startTrade(type)}
                    className={`relative flex min-h-[52px] w-full items-center gap-3 rounded-lg px-3 py-1.5 text-left hover:bg-accent dark:hover:bg-foreground/[0.07] tap tap-row ${ROW_DIVIDER(i)}`}
                  >
                    <span className={`${LAYER_TILE_LIGHT} ${LAYER_TILE_DARK}`} style={{ "--tile": ASSET_TILE_COLOR[type] } as React.CSSProperties}>
                      {(() => { const Icon = ROW_META[type].icon; return <Icon className="size-5" aria-hidden="true" />; })()}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{row}</span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === "update" && homeView && (
            <div className="flex flex-col gap-3 px-3">
              {homeView.notice && (
                <div
                  role="status"
                  aria-live="polite"
                  data-testid="fab-resync-notice"
                  className="flex items-center gap-2 rounded-lg bg-muted/40 px-3 py-2.5 text-sm font-medium text-foreground text-balance break-keep motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300"
                >
                  <Check className="size-4 text-brand shrink-0" aria-hidden="true" />
                  {homeView.notice}
                </div>
              )}

              <div data-testid="asset-update-list" className={`overflow-hidden rounded-xl bg-card p-1 shadow-xs ${LAYER_ACTION_DARK}`}>
                {homeView.rows.map((row, i) => {
                  const { label, icon: Icon } = ROW_META[row.type];
                  const today = row.status?.kind === "today";
                  const meta = rowMetaText(row);
                  return (
                    <button
                      key={row.type}
                      type="button"
                      data-testid={`asset-row-${row.type}`}
                      data-held="true"
                      data-stale={row.stale ? "true" : undefined}
                      data-resync-first={homeView.firstTodo === row.type ? "true" : undefined}
                      aria-label={`${label}, ${row.sub}${row.stale ? ", 오래됨" : ""}`}
                      onClick={() => handleRowClick(row.type)}
                      className={`relative flex min-h-[52px] w-full items-center gap-3 rounded-lg px-3 py-1.5 text-left hover:bg-accent dark:hover:bg-foreground/[0.07] tap tap-row ${ROW_DIVIDER(i)}`}
                    >
                      <span className={`${LAYER_TILE_LIGHT} ${LAYER_TILE_DARK}`} style={{ "--tile": ASSET_TILE_COLOR[row.type] } as React.CSSProperties}>
                        <Icon className="size-5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{label}</span>
                      {meta && (
                        <span className={`flex items-center gap-1 text-xs tabular-nums whitespace-nowrap ${row.stale ? "font-bold text-orange-700 dark:text-orange-400" : "text-muted-foreground"}`}>
                          {today && <Check data-testid={`fab-holdings-checked-${row.type}`} className="size-3 shrink-0 text-brand" aria-hidden="true" />}
                          {meta}
                        </span>
                      )}
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </button>
                  );
                })}

                {/* + 자산 추가 — 미보유 자산군·과거 순자산 기록을 접어 둔다. 보유 0개면 펼친 상태로 시작 */}
                <button
                  type="button"
                  data-testid="asset-update-add-toggle"
                  aria-expanded={addOpen || homeView.rows.length === 0}
                  onClick={() => setAddOpen((v) => !v)}
                  className={`relative flex min-h-[52px] w-full items-center gap-3 rounded-lg px-3 py-1.5 text-left hover:bg-accent dark:hover:bg-foreground/[0.07] tap tap-row ${ROW_DIVIDER(homeView.rows.length)}`}
                >
                  <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-foreground/6 text-muted-foreground">
                    <Plus className="size-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">자산 추가</span>
                  <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none ${addOpen || homeView.rows.length === 0 ? "rotate-180" : ""}`} aria-hidden="true" />
                </button>
                {(addOpen || homeView.rows.length === 0) && (
                  <div className="view-enter">
                    {[...homeView.add.map((t) => ({ key: t, id: t as string, label: ROW_META[t].label, icon: ROW_META[t].icon, tile: ASSET_TILE_COLOR[t], asset: ROW_META[t].asset })), { key: "yearly", id: "yearly", label: "과거 순자산 기록", icon: History, tile: ASSET_TILE_COLOR.yearly, asset: "yearly-net-asset" as AssetType }].map((r) => (
                      <button
                        key={r.key}
                        type="button"
                        data-testid={`asset-row-${r.id}`}
                        data-held="false"
                        onClick={() => handleHoldingsClick(r.asset)}
                        className={`relative flex min-h-[52px] w-full items-center gap-3 rounded-lg px-3 py-1.5 text-left hover:bg-accent dark:hover:bg-foreground/[0.07] tap tap-row ${ROW_DIVIDER(1)}`}
                      >
                        <span className={`${LAYER_TILE_LIGHT} ${LAYER_TILE_DARK}`} style={{ "--tile": r.tile } as React.CSSProperties}>
                          <r.icon className="size-5" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">{r.label}</span>
                        <Plus className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {resumeNotice && (
                <Button
                  variant="brand"
                  className="h-11 w-full rounded-lg"
                  data-testid="fab-resync-done"
                  data-resync-first={homeView.firstTodo === null ? "true" : undefined}
                  onClick={() => { armedRef.current = null; setIsOpen(false); resetState(); }}
                >
                  완료
                </Button>
              )}
            </div>
          )}

          {step === "select-method" && (
            <div className="flex flex-col gap-2 px-3">
              <button
                type="button"
                className={`tap tap-card group flex items-center gap-3 px-4 py-3.5 rounded-xl bg-card shadow-xs hover:bg-accent ${LAYER_ACTION_DARK} transition-colors text-left`}
                onClick={() => handleMethodSelect("screenshot")}
              >
                <ImageUp className="size-5 text-primary shrink-0" />
                <div>
                  <p className="text-base font-medium">스크린샷 가져오기</p>
                  <p className="text-sm text-muted-foreground dark:group-hover:text-foreground">화면 자동 인식</p>
                </div>
                <ChevronRight className="size-4 text-muted-foreground dark:group-hover:text-foreground ml-auto shrink-0" />
              </button>
              <button
                type="button"
                className={`tap tap-card group flex items-center gap-3 px-4 py-3.5 rounded-xl bg-card shadow-xs hover:bg-accent ${LAYER_ACTION_DARK} transition-colors text-left`}
                onClick={() => handleMethodSelect("manual")}
              >
                <Plus className="size-5 text-primary shrink-0" />
                <div>
                  <p className="text-base font-medium">
                    {holderResync ? "잔액 직접 맞추기" : methodHeld ? (selectedType === "crypto" ? "새 코인 직접 추가" : "새 종목 직접 추가") : "직접 입력"}
                  </p>
                  <p className="text-sm text-muted-foreground break-keep dark:group-hover:text-foreground">
                    {holderResync ? (selectedType === "loan" ? "대출별 잔액 고치기" : "계좌별 잔액 고치기") : methodHeld ? (selectedType === "crypto" ? "있는 코인은 상세에서 고쳐요" : "있는 종목은 상세에서 고쳐요") : "숫자로 직접 입력"}
                  </p>
                </div>
                <ChevronRight className="size-4 text-muted-foreground dark:group-hover:text-foreground ml-auto shrink-0" />
              </button>
              <button
                type="button"
                className={`tap tap-btn group flex items-center gap-2 px-4 py-3 rounded-xl bg-muted/50 hover:bg-muted ${LAYER_GHOST_DARK} transition-colors text-sm text-muted-foreground dark:hover:text-foreground`}
                onClick={() => setStep("update")}
              >
                <ChevronLeft className="size-4" />
                이전으로
              </button>
            </div>
          )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
