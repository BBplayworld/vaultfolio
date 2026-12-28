"use client";

import { useEffect } from "react";
import { ASSET_THEME, ENTER_VIEW, PAGE_TITLE } from "@/config/theme";
import { Dashboard } from "../../views/home/dashboard";
import { StockTab } from "../../views/detail/tabs/stock-tab";
import { StockXrayView } from "../../views/detail/xray/stock-xray-view";
import { StockForumView } from "../../views/detail/forum/forum-room-view";
import { StockTradesView } from "../../views/detail/trades/stock-trades-view";
import { StockPageView } from "../../views/detail/stock-page/stock-page-view";
import { RealEstateTab } from "../../views/detail/tabs/real-estate-tab";
import { PhysicalTab } from "../../views/detail/tabs/physical-tab";
import { CryptoTab } from "../../views/detail/tabs/crypto-tab";
import { CashTab } from "../../views/detail/tabs/cash-tab";
import { LoanTab } from "../../views/detail/tabs/loan-tab";
import { DividendCard, AssetReportView, AssetChangeView } from "../../views/activity";
import { PerformanceHub } from "../../views/activity/performance-hub";
import { MARKET_COMPARE_ENABLED } from "@/config/market-compare";
import { MarketCompareView } from "../../views/activity/market-compare-view";
import { DetailHub } from "../../views/detail/detail-hub";
import { ToolMenuPage } from "../../header-menu/tool-menu";
import { SettingsPage } from "../../header-menu/settings-page";
import { TaxCalendarView } from "../../views/tax/tax-calendar-view";
import { RealEstateInput } from "../../forms/asset-update/input/real-estate-input";
import { PhysicalInput } from "../../forms/asset-update/input/physical-input";
import { StockInput } from "../../forms/asset-update/input/stock-input";
import { CryptoInput } from "../../forms/asset-update/input/crypto-input";
import { CryptoTxInput } from "../../forms/asset-update/input/crypto-tx-input";
import { CashInput } from "../../forms/asset-update/input/cash-input";
import { CashTxInput } from "../../forms/asset-update/input/cash-tx-input";
import { LoanInput } from "../../forms/asset-update/input/loan-input";
import { LoanTxInput } from "../../forms/asset-update/input/loan-tx-input";
import { CashTxView } from "../../views/detail/cash-tx/cash-tx-view";
import { LoanTxView } from "../../views/detail/loan-tx/loan-tx-view";
import { CryptoTxView } from "../../views/detail/crypto-tx/crypto-tx-view";
import { useAssetNavigation, type DetailTab, type ActivityTab, type ChangeInit } from "./navigation-context";

// 홈 1차 탭(상세/성과)은 TopBar 좌측에 노출됨 — 본문은 Dashboard만.
function HomeView() {
  return (
    <div className="flex flex-col gap-4 md:gap-6">
      <Dashboard />
    </div>
  );
}

function DetailView({ tab }: { tab: DetailTab }) {
  if (tab === "hub") return <DetailHub />;
  return (
    // min-w-0: 자식의 max-content가 부모 chain을 거슬러 올라가 card를 viewport 밖으로 grow시키는 현상 차단
    <div className="flex flex-col gap-3 sm:gap-4 min-w-0">
      {tab === "stocks"      && <StockTab />}
      {tab === "stocks-xray" && <StockXrayView />}
      {tab === "stocks-forum" && <StockForumView />}
      {tab === "stocks-trades" && <StockTradesView />}
      {tab === "stocks-item" && <StockPageView />}
      {tab === "real-estate" && <RealEstateTab />}
      {tab === "physical"    && <PhysicalTab />}
      {tab === "crypto"      && <CryptoTab />}
      {tab === "crypto-transactions" && <CryptoTxView />}
      {tab === "cash"        && <CashTab />}
      {tab === "cash-transactions" && <CashTxView />}
      {tab === "loans"       && <LoanTab />}
      {tab === "loan-transactions" && <LoanTxView />}
    </div>
  );
}

function ActivityView({ tab, init }: { tab: ActivityTab; init?: ChangeInit }) {
  if (tab === "hub") return <PerformanceHub />;
  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      {/* 시장과 비교 off(#587): 옛 상태·해시로 change-market이 와도 자산 변화로 연다(빈 화면 0) */}
      {(tab === "change" || (tab === "change-market" && !MARKET_COMPARE_ENABLED)) && <AssetChangeView init={tab === "change" ? init : undefined} />}
      {tab === "change-market" && MARKET_COMPARE_ENABLED && <MarketCompareView init={init} />}
      {tab === "dividend" && <DividendCard isActive />}
      {tab === "report"   && <AssetReportView />}
    </div>
  );
}

export function AssetPageTabs() {
  const { view, navigate, slideDir, navKind } = useAssetNavigation();

  // 기존 코드와의 호환: navigate-to-tab CustomEvent 수신해 detail로 진입
  useEffect(() => {
    const handler = (e: Event) => {
      const tab = (e as CustomEvent<{ tab: string }>).detail?.tab as DetailTab | undefined;
      if (tab) navigate({ type: "detail", tab });
    };
    window.addEventListener("navigate-to-tab", handler);
    return () => window.removeEventListener("navigate-to-tab", handler);
  }, [navigate]);

  return (
    <>
      <div className="hidden" aria-hidden="true">
        <RealEstateInput />
        <PhysicalInput />
        <StockInput />
        <CryptoInput />
        <CryptoTxInput />
        <CashInput />
        <CashTxInput />
        <LoanInput />
        <LoanTxInput />
      </div>

      {/* key 변경 시 재마운트되며 fade+slide-in 애니메이션 (토스 스타일 미세 전환) */}
      {/* 1차 메뉴 좌우 이동 시 방향에 맞춘 슬라이드, 그 외엔 기본 하단 슬라이드 */}
      <div
        key={view.type === "home" || view.type === "more" || view.type === "settings" || view.type === "tax" ? view.type : `${view.type}/${view.tab}`}
        // 좌우 1차 메뉴 이동은 기존 슬라이드 유지, 그 밖에는 앞으로 이동(push)일 때만 fade + 6px(뒤로·재진입·첫 로드 0, #517)
        className={slideDir ? `animate-in fade-in duration-200 ${slideDir === "right" ? "slide-in-from-right-4" : "slide-in-from-left-4"}` : navKind === "push" ? ENTER_VIEW : undefined}
      >
        {view.type === "home" && <HomeView />}
        {view.type === "more" && <ToolMenuPage />}
        {view.type === "settings" && <SettingsPage focus={view.focus} />}
        {view.type === "tax" && <TaxCalendarView />}
        {view.type === "detail" && <DetailView tab={view.tab} />}
        {view.type === "activity" && <ActivityView tab={view.tab} init={view.init} />}
      </div>
    </>
  );
}
