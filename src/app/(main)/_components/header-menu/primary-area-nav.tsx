"use client";

import { BrandLockup } from "@/components/brand-lockup";
import { Separator } from "@/components/ui/separator";
import { InlineSelector } from "../layout/ui/inline-selector";
import type { AssetView } from "../layout/navigation/navigation-context";
import { getActiveId } from "../pwa/bottom-nav";
import { useMediaQuery } from "../views/invest/use-width";

export type PrimaryArea = "home" | "detail" | "activity";

// 설치 앱 nav와 같은 이름·순서(업데이트 칸 제외)
export const PRIMARY_AREA_OPTIONS: { value: PrimaryArea; label: string; testId: string }[] = [
  { value: "home", label: "홈", testId: "primary-nav-home" },
  { value: "detail", label: "상세", testId: "primary-nav-detail" },
  { value: "activity", label: "성과", testId: "primary-nav-activity" },
];

// 1차 내비 노출 폭(1280+). 서버·첫 렌더 false
export function usePrimaryNavWide(): boolean {
  return useMediaQuery("(min-width: 1280px)");
}

// 상세 1단 하위 화면 — back()이 상세 허브로 간다(navigation-context back 기본 분기)
const DETAIL_FIRST_LEVEL: readonly string[] = ["stocks", "real-estate", "physical", "crypto", "cash", "loans"];

/**
 * `‹ 뒤로`의 목적지가 1차 영역(홈·상세·성과 허브)인지 — 1차 내비가 보이면 같은 목적지 진입이 2개가 되므로 뒤로를 숨긴다(C124).
 * navigation-context `back()` 분기와 같은 기준: 허브 → 홈, 상세 1단 → 상세 허브, 자산 변화·배당·(상세 밖에서 연)성적표 → 성과 허브,
 * 더보기 → 홈(1280+ 브라우저 진입점은 홈 머리 아이콘뿐). 종목·거래·X-Ray·각 거래내역·시장과 비교·세금·설정·상세에서 연 성적표는 false(뒤로 유지).
 */
export function backGoesToPrimaryHub(view: AssetView, reportFromDetail: boolean): boolean {
  if (view.type === "more") return true;
  if (view.type === "detail") return view.tab === "hub" || DETAIL_FIRST_LEVEL.includes(view.tab);
  if (view.type === "activity") {
    if (view.tab === "report") return !reportFromDetail;
    return view.tab === "hub" || view.tab === "change" || view.tab === "dividend";
  }
  return false;
}

// 누르면 그 영역 허브로 — 설치 앱 nav(bottom-nav handleTap)와 같은 목적지
export function primaryAreaView(area: PrimaryArea): AssetView {
  if (area === "detail") return { type: "detail", tab: "hub" };
  if (area === "activity") return { type: "activity", tab: "hub" };
  return { type: "home" };
}

/**
 * PC 브라우저 1280+ 하위 화면 머리 1차 내비(#406): 로고 + 홈·상세·성과 + 세로 구분선, 그 뒤에 기존 `‹ 뒤로`.
 * 홈 머리와 같은 BrandLockup·InlineSelector size="xl"을 그대로 쓴다. 1280 미만(서버·첫 렌더 포함)은 null → 모바일·태블릿 DOM 변화 0.
 * 설치 앱(standalone)은 상단·하단 nav가 있으므로 `.pwa-hide-actions`로 숨긴다. 이동은 기존 navigate(해시·page_title 그대로).
 */
export function PrimaryAreaNav({ view, onNavigate, showDivider = true }: { view: AssetView; onNavigate: (v: AssetView) => void; showDivider?: boolean }) {
  const wide = usePrimaryNavWide();
  if (!wide) return null;
  return (
    <div className="flex items-center shrink-0 pwa-hide-actions" data-testid="top-bar-primary-nav">
      <BrandLockup />
      <InlineSelector
        value={getActiveId(view.type)}
        onChange={(area) => onNavigate(primaryAreaView(area))}
        options={PRIMARY_AREA_OPTIONS}
        size="xl"
        className="ml-5"
        ariaLabel="페이지 선택"
        currentPage
      />
      {/* 뒤로가 숨으면 꼬리 구분선도 없앤다 */}
      {showDivider && <Separator orientation="vertical" className="ml-3 mr-1 data-[orientation=vertical]:h-6" />}
    </div>
  );
}
