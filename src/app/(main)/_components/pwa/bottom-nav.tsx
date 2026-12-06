"use client";

import { useState, useEffect, useRef } from "react";
import { usePillShrink } from "./use-pill-shrink";
import { Home, PieChart, TrendingUp, PlusCircle, type LucideIcon } from "lucide-react";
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

// 5.238 #516 — 모바일 알약 활성 칸 채움(lucide는 filled 세트가 없다): outline 위에 같은 모양 brand 채움 레이어를 겹치고,
// 정적 clipPath(아이콘 안쪽 모양) 안에서 색 사각형이 아래→위로 차오른다(globals.css .nav-rise, transform만). 홈 문은 evenodd 구멍.
const FILL_CLIP_PATHS = {
  home: ["M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 21v-8a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v8z"],
  detail: ["M21.21 15.89A10 10 0 1 1 8 2.83L12 12z", "M22 12A10 10 0 0 0 12 2v10z"],
  activity: ["M2 17L8.5 10.5L13.5 15.5L22 7V20H2z"],
} as const;

function NavFillClipDefs() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden focusable="false">
      <defs>
        {(Object.keys(FILL_CLIP_PATHS) as (keyof typeof FILL_CLIP_PATHS)[]).map((k) => (
          <clipPath key={k} id={`nav-clip-${k}`}>
            {FILL_CLIP_PATHS[k].map((d) => <path key={d} d={d} clipRule="evenodd" />)}
          </clipPath>
        ))}
      </defs>
    </svg>
  );
}

function NavFillIcon({ id, Icon }: { id: keyof typeof FILL_CLIP_PATHS; Icon: LucideIcon }) {
  return (
    <>
      <Icon className="col-start-1 row-start-1 size-6" strokeWidth={2} />
      <svg viewBox="0 0 24 24" aria-hidden className="pointer-events-none col-start-1 row-start-1 size-6 overflow-visible">
        <g clipPath={`url(#nav-clip-${id})`}>
          <rect className="nav-rise fill-brand" x={-1} y={-1} width={26} height={26} />
        </g>
      </svg>
    </>
  );
}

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
  // 5.238 #516: 탭으로 활성이 바뀐 칸만 bounce 1회(첫 렌더·같은 칸 재탭·뒤로가기 전환 제외) — animationend로 해제
  const [popId, setPopId] = useState<string | null>(null);
  const navRef = useRef<HTMLElement>(null);
  // 5.240 #520: 모바일 알약만 스크롤 중 축소(PC 상단 내비 변화 0)
  // 웰컴가이드 등으로 nav가 아직 없다가 나중에 그려지는 경우에도 훅이 다시 붙도록 enabled에 포함(#523: 실기기에서 ref가 null인 채 한 번만 실행돼 축소가 영영 안 붙던 원인)
  const isWelcomeGuide = isSharePending || !hasAnyAssets(assetData);
  usePillShrink(navRef, mounted && !isPc && !isWelcomeGuide);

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
  if (isWelcomeGuide) return null;

  const activeId = getActiveId(view.type);

  const handleTap = (id: string) => {
    // 전 탭 햅틱 (안드로이드만 동작 — iOS는 Web Vibration 미지원으로 no-op)
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(8);
    }
    if (id !== "update" && id !== activeId) setPopId(id);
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
    <nav ref={navRef} data-testid="bottom-nav" className="pwa-nav-container fixed bottom-0 left-0 right-0 bg-background/95 backdrop-blur-md border-t border-border" style={{ zIndex: Z_LAYER.nav }}>
        {!isPc && <NavFillClipDefs />}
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
                  : `flex flex-col items-center justify-center gap-0.5 w-full h-full min-h-[44px] rounded-[26px] select-none nav-press motion-reduce:transition-none [-webkit-tap-highlight-color:transparent] ${isActive && !isAction ? "bg-foreground/[0.06] ring-1 ring-inset ring-foreground/[0.06]" : ""}`}
                style={{ touchAction: "manipulation" }}
                aria-label={label}
                aria-current={isActive ? "page" : undefined}
                data-testid={`bottom-nav-${id}`}
              >
                {isCenter ? (
                  <div
                    className={isPc ? "flex items-center justify-center size-8 -mt-1 rounded-lg text-white" : "flex items-center justify-center size-8 rounded-[10px] text-white"}
                    style={{ backgroundColor: MAIN_PALETTE[0] }}
                  >
                    <Icon className={isPc ? "size-5" : "size-6"} />
                  </div>
                ) : (
                  isPc ? (
                    <span className="flex h-7 w-12 items-center justify-center">
                      <Icon
                        className="size-5 transition-colors"
                        style={isActive ? { color: MAIN_PALETTE[0] } : undefined}
                        strokeWidth={isActive ? 2.5 : 2}
                      />
                    </span>
                  ) : (
                    <span
                      className={`grid size-8 place-items-center motion-safe:transition-[color] ${popId === id ? "nav-pop" : ""} ${isActive ? "" : "text-muted-foreground"}`}
                      style={isActive ? { color: MAIN_PALETTE[0] } : undefined}
                      onAnimationEnd={() => setPopId(null)}
                    >
                      <NavFillIcon id={id as keyof typeof FILL_CLIP_PATHS} Icon={Icon} />
                    </span>
                  )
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
