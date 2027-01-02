"use client";

import { IdCard, ChevronLeft, MoreHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import { BrandLockup } from "@/components/brand-lockup";
import { cn } from "@/lib/utils";
import { useAssetData } from "@/contexts/asset-data-context";
import { ShareCardIcon } from "./share-card-icon";
import { StoryEntryButton } from "../views/detail/story/story-entry";
import { HEADER_ENTRY_BTN_BRAND, HEADER_ENTRY_BTN_GHOST, HEADER_ICON_BTN } from "./menu-styles";
import { ShareScreenshotDialog } from "./share/share-menu";
import { recordVisit } from "@/lib/feature-usage";
import { useAssetNavigation, getBackLabel, isReportEnteredFromDetail } from "../layout/navigation/navigation-context";
import { InlineSelector } from "../layout/ui/inline-selector";
import { PwaInstallButton } from "../pwa/pwa-install-button";
import { isTrialMode } from "@/lib/trial/trial-mode";
import { track } from "@/lib/analytics/ga";
import { hasAnyAssets } from "@/lib/asset/asset-storage";
import { useStockPageStore } from "@/stores/stock-page-store";
import { useRestoreFlowStore } from "@/stores/restore-flow-store";
import { restoreGoBack } from "./restore-entry-host";
import { PrimaryAreaNav, backGoesToPrimaryHub, usePrimaryNavWide } from "./primary-area-nav";

type HomeTop = "detail" | "activity";
const HOME_TOP_OPTIONS: { value: HomeTop; label: string; dataTutorial?: string }[] = [
  { value: "detail", label: "상세", dataTutorial: "tutorial-detail-tab" },
  { value: "activity", label: "성과", dataTutorial: "tutorial-activity-tab" },
];

// 상단 아이콘 버튼 공용 크기 (한 단계 ↑) — menu-styles.ts의 HEADER_ICON_BTN
const ICON_BTN = HEADER_ICON_BTN;

function ShareScreenshotButton() {
  const [open, setOpenState] = useState(false);
  // 외부(홈 팁 등)에서 특정 카드 타입으로 바로 열어달라고 요청한 값 — dispatchOpenShareCard(variant)
  const [initialVariant, setInitialVariant] = useState<"stock" | "portfolio" | "type" | undefined>(undefined);
  const setOpen = (next: boolean) => {
    setOpenState(next);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("screenshot-dialog-toggle", { detail: { open: next } }));
    }
  };
  const { assetData } = useAssetData();

  // 홈 기능 활용 팁 박스 등 외부에서 페이지 이동 없이 그 자리에서 여는 진입점(S-4.32)
  useEffect(() => {
    const handler = (e: Event) => {
      recordVisit("share-card");
      const detail = (e as CustomEvent<{ variant?: "stock" | "portfolio" | "type"; source?: "top_bar" | "home_tip" }>).detail;
      track("feature_use", { category: "share_card", method: "open", source: detail?.source ?? "home_tip" });
      setInitialVariant(detail?.variant);
      setOpen(true);
    };
    window.addEventListener("trigger-open-share-card", handler);
    return () => window.removeEventListener("trigger-open-share-card", handler);
  }, []);

  const hasAssets =
    hasAnyAssets(assetData);

  if (!hasAssets) return null;

  return (
    <>
      <button
        onClick={() => {
          recordVisit("share-card");
          track("feature_use", { category: "share_card", method: "open", source: "top_bar" });
          setOpen(true);
        }}
        className={`${ICON_BTN} ${HEADER_ENTRY_BTN_BRAND}`}
        aria-label="인증카드"
        title="인증카드"
        data-tutorial="tutorial-screenshot-btn"
        data-testid="top-bar-share-card"
      >
        <ShareCardIcon />
      </button>
      <ShareScreenshotDialog open={open} onOpenChange={setOpen} initialVariant={initialVariant} />
    </>
  );
}

function MoreButton() {
  const { navigate } = useAssetNavigation();
  return (
    <button
      type="button"
      onClick={() => navigate({ type: "more" })}
      className={`${ICON_BTN} ${HEADER_ENTRY_BTN_GHOST}`}
      aria-label="더보기"
      title="더보기"
      id="tool-menu-trigger"
    >
      <MoreHorizontal className="size-6" />
    </button>
  );
}

export function TopBar() {
  const { view, navigate, back } = useAssetNavigation();
  const { assetData, isSharePending } = useAssetData();
  const stockPageOrigin = useStockPageStore((s) => s.target?.origin);
  // 5.249: 더보기 안 복원 흐름 — 1단계 뒤로 = 더보기, 2단계 뒤로 = 1단계(바로 진입이면 더보기)
  const restoreStep = useRestoreFlowStore((s) => s.step);
  const restoreFrom = useRestoreFlowStore((s) => s.from);
  const inRestore = view.type === "more" && restoreStep !== null;
  const title = inRestore
    ? (restoreStep === "preview" && restoreFrom === "source" ? "불러오기·복원하기" : "더보기")
    : getBackLabel(view, stockPageOrigin, isReportEnteredFromDetail());
  const isSubView = view.type !== "home";
  // 1280+ 1차 내비가 보이고 뒤로 목적지가 같은 1차 허브면 뒤로를 숨긴다(C124, #406 qa D-1).
  // `pwa-only-action` = 브라우저 숨김·설치 앱 표시(설치 앱은 1차 내비가 숨으므로 뒤로 유지). 1280 미만은 클래스 그대로
  const hideBack = usePrimaryNavWide() && !inRestore && backGoesToPrimaryHub(view, isReportEnteredFromDetail());

  // 웰컴가이드(자산 없음·공유 대기) 시 상단 상세/성과·더보기 영역 숨김
  const isWelcomeGuide =
    isSharePending ||
    !hasAnyAssets(assetData);

  // 우측 아이콘 노출 규칙 (PWA standalone 모드에선 CSS로 완전히 가림)
  const showShare =
    view.type === "home" ||
    (view.type === "detail" && (view.tab === "hub" || view.tab === "stocks")) ||
    (view.type === "activity" && (view.tab === "hub" || view.tab === "change"));
  // 체험 모드(#59): 더보기(공유·피드백·동기화·설정)·설치(설치 흐름이 /api/share 사용) 숨김, 인증카드(로컬 PNG)는 유지
  const trial = isTrialMode();
  const showMore = view.type === "home" && !isWelcomeGuide && !trial;
  const showInstall = !trial;

  const onHomeTabChange = (tab: HomeTop) => {
    if (tab === "detail") navigate({ type: "detail", tab: "hub" });
    if (tab === "activity") navigate({ type: "activity", tab: "hub" });
  };

  // 웰컴가이드 페이지에선 헤더 영역 자체를 렌더하지 않아 공간을 차지하지 않게 함
  if (isWelcomeGuide) return null;

  // 1차 허브 페이지(홈, 상세 허브, 성과 허브, 더보기)를 제외한 2단계/3단계 서브페이지는 pwa-show-header 클래스 부여
  // 더보기(more)는 PWA 하단 칸이 아니라 홈 헤더 아이콘으로 여는 페이지라 뒤로가기 헤더가 필요하다(#263)
  const isNestedView =
    view.type === "more" ||
    view.type === "settings" ||
    (view.type === "detail" && view.tab !== "hub") ||
    (view.type === "activity" && view.tab !== "hub");

  return (
    <header
      data-navbar-style="scroll"
      data-testid="top-bar"
      className={cn(
        "flex h-12 sm:h-14 shrink-0 items-center gap-2 transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-14 relative",
        "bg-background rounded-t-[inherit] overflow-x-clip",
        "mt-1",
        isNestedView && "pwa-show-header",
        view.type === "home" && "pwa-home-header"
      )}
    >
    <div className="flex w-full items-center justify-between px-3 lg:px-12">
      <div className="flex items-center gap-1 sm:gap-2 min-w-0">
        {isSubView ? (
          <>
          {/* PC 브라우저 1280+ 1차 내비(#406) — 1280 미만은 null이라 DOM 변화 0 */}
          <PrimaryAreaNav view={view} onNavigate={navigate} showDivider={!hideBack} />
          <button
            onClick={inRestore ? restoreGoBack : back}
            aria-label="뒤로가기"
            data-testid="top-bar-back"
            className={`tap tap-btn inline-flex items-center gap-1.5 sm:gap-2 -ml-1 sm:-ml-2 px-1.5 sm:px-2 py-1 rounded-md hover:bg-muted transition-colors min-w-0 min-h-10${hideBack ? " pwa-only-action" : ""}`}
          >
            <ChevronLeft className="size-6 sm:size-7 shrink-0" />
            <span className="text-base font-semibold truncate">{title}</span>
          </button>
          </>
        ) : (
          <>
            {/* 홈 전용 공식 락업(Leckerli S 심볼 + 워드마크). 브라우저는 심볼만, PWA는 워드마크까지.
                좌측 x는 헤더 px-3 패딩만으로 대시보드 카드 외곽 모서리와 정렬(추가 마진 금지). */}
            <BrandLockup />
            <div className="contents pwa-hide-actions">
              <InlineSelector
                value={"" as HomeTop}
                onChange={onHomeTabChange}
                options={HOME_TOP_OPTIONS}
                size="xl"
                className="ml-3"
                ariaLabel="페이지 선택"
              />
            </div>
          </>
        )}
      </div>
      {/* PWA에서는 설치·더보기만 숨기고 인증카드는 유지(#4.66). contents 래퍼라 브라우저 레이아웃은 그대로 */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <div className="contents pwa-hide-actions">
          {showInstall && <PwaInstallButton />}
        </div>
        {view.type === "home" && !trial && <StoryEntryButton />}
        {showShare && <ShareScreenshotButton />}
        {/* 더보기 아이콘은 PWA에서도 보인다(하단 칸이 투자로 바뀜, #263) */}
        {showMore && <MoreButton />}
      </div>
    </div>
    </header>
  );
}
