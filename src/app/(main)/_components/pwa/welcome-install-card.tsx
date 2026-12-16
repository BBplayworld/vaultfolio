"use client";

import { ChevronRight, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { track } from "@/lib/analytics/ga";
import { detectBrowserEnv } from "@/lib/pwa/detect-browser";
import { INSTALL_COPY, InstallLine } from "./install-steps";
import { PwaInstallFlow } from "./pwa-install-flow";

const CARD = "w-full rounded-xl bg-card shadow-sm ring-1 ring-brand/30 dark:shadow-xs";

/**
 * 웰컴 설치 안내 카드(#586) — 시작 버튼 바로 위 1개. 주 CTA는 '직접 둘러보기' 그대로(채움 버튼 1개 유지).
 * iOS: 카드 전체가 버튼 → G1 가이드(자산 0이라 코드·PIN 단계 없음). Android: 설치창 신호가 있을 때만 '앱 설치' 버튼 → 설치창 1탭.
 * 인앱·데스크톱·설치된 앱(PwaInstallFlow가 null)·설치창 신호 없는 Android는 카드 0. 설치 흐름은 PwaInstallFlow 재사용.
 */
export function WelcomeInstallCard() {
  return (
    <PwaInstallFlow>
      {(t) => {
        if (t.isInApp) return null;
        if (t.isIOS) {
          return (
            <button
              type="button"
              data-testid="welcome-install-ios"
              aria-label={`${INSTALL_COPY.steps[1]}. ${INSTALL_COPY.welcomeIosWhy}`}
              className={`${CARD} mb-3 flex min-h-10 items-center gap-2 p-4 text-center outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 tap tap-card`}
              onClick={() => {
                track("pwa_install", { method: "welcome_tap" });
                t.onClick();
              }}
            >
              <span className="min-w-0 flex-1">
                <InstallLine />
                <span className="block text-sm text-muted-foreground break-keep text-pretty">{INSTALL_COPY.welcomeIosWhy}</span>
              </span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            </button>
          );
        }
        if (detectBrowserEnv().platform === "android" && t.isInstallable) {
          return (
            <div data-testid="welcome-install-android" className={`${CARD} mb-3 flex items-center gap-3 p-4`}>
              <p className="min-w-0 flex-1 text-sm font-semibold break-keep">{INSTALL_COPY.welcomeAndroid}</p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-testid="welcome-install-android-action"
                className="h-10 shrink-0 gap-1.5 whitespace-nowrap bg-brand/[0.18] px-3 text-sm font-semibold ring-1 ring-brand/55 hover:bg-brand/25"
                onClick={() => {
                  track("pwa_install", { method: "welcome_tap" });
                  t.onClick();
                }}
              >
                <Download aria-hidden className="size-4" />
                {INSTALL_COPY.welcomeAndroidBtn}
              </Button>
            </div>
          );
        }
        return null;
      }}
    </PwaInstallFlow>
  );
}
