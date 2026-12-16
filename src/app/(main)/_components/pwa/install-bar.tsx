"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Download, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import { useAssetData } from "@/contexts/asset-data-context";
import { useOnboardingWizardStore } from "@/stores/onboarding-wizard-store";
import { isTrialMode } from "@/lib/trial/trial-mode";
import { countAssets, track } from "@/lib/analytics/ga";
import { detectBrowserEnv } from "@/lib/pwa/detect-browser";
import { shouldShowInstallBar } from "@/lib/pwa/install-nudge-policy";
import { closeInstallBar, getInstallBarClosed, setInstallBarVisible, subscribeInstallBar } from "@/lib/pwa/install-bar-signal";
import { useAssetNavigation } from "../layout/navigation/navigation-context";
import { INSTALL_COPY } from "./install-steps";
import { PwaInstallFlow, type PwaInstallTrigger } from "./pwa-install-flow";

function Bar({ trigger }: { trigger: PwaInstallTrigger }) {
  const { view } = useAssetNavigation();
  const { assetData } = useAssetData();
  const closed = useSyncExternalStore(subscribeInstallBar, getInstallBarClosed, () => false);
  const wizardOpen = useOnboardingWizardStore((s) => s.isOpen);
  const isMobile = useIsMobile();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const isHome = view.type === "home";
  const assetCount = countAssets(assetData);
  const android = detectBrowserEnv().platform === "android";

  // 열린 다이얼로그는 조건이 바뀔 때만 DOM에서 읽는다(설치 대화가 열린 동안 바는 숨김, 마운트 유지)
  useEffect(() => {
    setDialogOpen(!!document.querySelector('[role="dialog"][data-state="open"]'));
  }, [isHome, assetCount, wizardOpen, closed]);

  const show = shouldShowInstallBar({
    trial: isTrialMode(),
    inApp: trigger.isInApp,
    isMobile,
    isIOS: trigger.isIOS,
    androidInstallable: android && trigger.isInstallable,
    isHome,
    assetCount,
    wizardOpen,
    dialogOpen,
    closed,
  });

  useEffect(() => {
    setInstallBarVisible(show);
    return () => setInstallBarVisible(false);
  }, [show]);

  const handleClose = () => {
    setLeaving(true);
    setTimeout(closeInstallBar, 150); // 불투명도 전환 뒤 제거(이번 방문만 숨김 — 저장 0)
  };

  return (
    <section
      data-testid="install-bar"
      data-screenshot-hide
      aria-label="앱 설치 안내"
      className={`${show ? "flex" : "hidden"} min-h-12 items-center gap-2 rounded-xl bg-card pl-3 shadow-xs ring-1 ring-brand/30 motion-safe:transition-opacity motion-safe:duration-150 ${leaving ? "opacity-0" : "opacity-100"}`}
    >
      <Download aria-hidden className="size-4 shrink-0 text-primary" />
      <p className="min-w-0 flex-1 text-sm font-semibold break-keep">{INSTALL_COPY.barText}</p>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        data-testid="install-bar-action"
        className="h-10 shrink-0 whitespace-nowrap bg-brand/[0.18] px-3 text-sm font-semibold ring-1 ring-brand/55 hover:bg-brand/25"
        onClick={() => {
          track("pwa_install", { method: "bar_tap" });
          trigger.onClick(); // iOS: 5.262 이관 대화, Android: 설치창 1탭
        }}
      >
        {trigger.isIOS ? INSTALL_COPY.barIosBtn : INSTALL_COPY.barAndroidBtn}
      </Button>
      <Button type="button" variant="ghost" size="icon" data-testid="install-bar-close" aria-label={INSTALL_COPY.barClose} className="size-10 shrink-0" onClick={handleClose}>
        <X aria-hidden className="size-4" />
      </Button>
    </section>
  );
}

/** 기존 사용자 홈 상단 설치 바(#586 위치 A) — 설치 흐름은 PwaInstallFlow 재사용, 닫기는 이번 방문만(저장 키 0) */
export function InstallBar() {
  if (isTrialMode()) return null;
  return <PwaInstallFlow>{(t) => <Bar trigger={t} />}</PwaInstallFlow>;
}
