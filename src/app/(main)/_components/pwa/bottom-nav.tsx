"use client";

import { useState, useEffect } from "react";
import { Home, PieChart, TrendingUp, PlusCircle } from "lucide-react";
import { usePWAInstall } from "@/hooks/use-pwa-install";
import { useAssetNavigation } from "../layout/navigation/navigation-context";
import { useAssetData } from "@/contexts/asset-data-context";
import { MAIN_PALETTE, Z_LAYER } from "@/config/theme";
import { isTrialMode } from "@/lib/trial/trial-mode";
import { hasAnyAssets } from "@/lib/asset/asset-storage";

type NavItem = {
  id: string;
  label: string;
  icon: typeof PieChart;
};

const NAV_ITEMS: NavItem[] = [
  { id: "home", label: "홈", icon: Home },
  { id: "detail", label: "상세", icon: PieChart },
  { id: "update", label: "업데이트", icon: PlusCircle },
  { id: "activity", label: "성과", icon: TrendingUp },
];

// 현재 1차 영역 — PC 브라우저 1280+ 머리 1차 내비(primary-area-nav.tsx, #406)도 같은 판정을 쓴다
export function getActiveId(viewType: string): "home" | "detail" | "activity" | null {
  if (viewType === "home") return "home";
  if (viewType === "detail" || viewType === "tax") return "detail"; // 세금 관리는 상세 소속(4.89)
  if (viewType === "activity") return "activity";
  return null; // 더보기·설정은 홈 헤더 아이콘으로 여는 페이지라 활성 칸 없음(#263)
}

export function BottomNav() {
  const { isStandalone } = usePWAInstall();
  const { view, navigate } = useAssetNavigation();
  const { assetData, isSharePending } = useAssetData();
  const [mounted, setMounted] = useState(false);
  // 5.238 #514: 알약 스타일은 모바일(비 PC)만 — PC 상단 내비는 b56cf87 클래스·렌더 그대로
  const [isPc, setIsPc] = useState(false);

  useEffect(() => {
    setMounted(true);
    if (typeof window !== "undefined") {
      const userAgent = window.navigator.userAgent.toLowerCase();
      const isMobile = /iphone|ipad|ipod|android|webos|blackberry|iemobile|opera mini/i.test(userAgent);
      document.documentElement.setAttribute("data-device", isMobile ? "mobile" : "pc");
      setIsPc(!isMobile);
    }
  }, []);

  if (!mounted) return null;

  // 웰컴가이드(자산 없음·공유 대기) 시 숨김
  const isWelcomeGuide =
    isSharePending ||
    !hasAnyAssets(assetData);

  if (isWelcomeGuide) return null;

  const activeId = getActiveId(view.type);

  const handleTap = (id: string) => {
    // 전 탭 햅틱 (안드로이드만 동작 — iOS는 Web Vibration 미지원으로 no-op)
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(8);
    }
    switch (id) {
      case "home":
        navigate({ type: "home" });
        break;
      case "detail":
        navigate({ type: "detail", tab: "hub" });
        break;
      case "activity":
        navigate({ type: "activity", tab: "hub" });
        break;
      case "update":
        window.dispatchEvent(new CustomEvent("open-add-asset-sheet"));
        break;
    }
  };

  return (
    <nav data-testid="bottom-nav" className="pwa-nav-container fixed bottom-0 left-0 right-0 bg-background/95 backdrop-blur-md border-t border-border" style={{ zIndex: Z_LAYER.nav }}>
        <div className={`grid items-center ${isTrialMode() ? "grid-cols-3" : "grid-cols-4"} px-2${isPc ? " pt-2 pb-[max(2rem,calc(env(safe-area-inset-bottom)+1.25rem))]" : ""}`}>
          {/* 체험 모드(#59): 업데이트(등록) 숨김 — 홈·상세·성과 3칸 */}
          {(isTrialMode() ? NAV_ITEMS.filter(({ id }) => id !== "update") : NAV_ITEMS).map(({ id, label, icon: Icon }) => {
            const isActive = id === activeId;
            const isCenter = id === "update";
            const isAction = id === "update";

            return (
              <button
                key={id}
                type="button"
                onClick={() => handleTap(id)}
                className={isPc
                  ? "flex flex-col items-center justify-center gap-0.5 w-full min-h-[44px] py-1.5 select-none transition-transform duration-100 active:scale-95 [-webkit-tap-highlight-color:transparent]"
                  : `flex flex-col items-center justify-center gap-0.5 w-full h-full min-h-[44px] rounded-[26px] select-none motion-safe:transition-[background-color,color,scale] motion-safe:duration-150 motion-reduce:transition-none active:scale-[0.96] [-webkit-tap-highlight-color:transparent] ${isActive && !isAction ? "bg-foreground/[0.06] ring-1 ring-inset ring-foreground/[0.06]" : ""}`}
                style={{ touchAction: "manipulation" }}
                aria-label={label}
                aria-current={isActive ? "page" : undefined}
                data-testid={`bottom-nav-${id}`}
              >
                {isCenter ? (
                  <div
                    className={isPc ? "flex items-center justify-center size-8 -mt-1 rounded-lg text-white" : "flex items-center justify-center size-7 rounded-[10px] text-white"}
                    style={{ backgroundColor: MAIN_PALETTE[0] }}
                  >
                    <Icon className="size-5" />
                  </div>
                ) : (
                  <span className={isPc ? "flex h-7 w-12 items-center justify-center" : "flex size-7 items-center justify-center"}>
                    <Icon
                      className={isPc ? "size-5 transition-colors" : "size-5 motion-safe:transition-[color]"}
                      style={isActive ? { color: MAIN_PALETTE[0] } : undefined}
                      strokeWidth={isActive ? 2.5 : 2}
                    />
                  </span>
                )}
                <span
                  className={`text-2xs leading-tight ${
                    isActive && !isAction
                      ? isPc ? "font-semibold" : "font-semibold text-foreground"
                      : "font-medium text-muted-foreground"
                  }`}
                  style={isActive && !isAction && isPc ? { color: MAIN_PALETTE[0] } : undefined}
                >
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
  );
}
