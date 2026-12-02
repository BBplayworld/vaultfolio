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
export function PrimaryAreaNav({ view, onNavigate }: { view: AssetView; onNavigate: (v: AssetView) => void }) {
  const wide = useMediaQuery("(min-width: 1280px)");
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
      <Separator orientation="vertical" className="ml-3 mr-1 data-[orientation=vertical]:h-6" />
    </div>
  );
}
