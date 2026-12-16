"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import { useAssetData } from "@/contexts/asset-data-context";
import { useOnboardingWizardStore } from "@/stores/onboarding-wizard-store";
import { isTrialMode } from "@/lib/trial/trial-mode";
import { countAssets, track } from "@/lib/analytics/ga";
import { dismissTip, isTipDismissed } from "@/lib/feature-usage";
import { kstTodayString } from "@/lib/asset/import-inherit";
import { Z_LAYER } from "@/config/theme";
import {
  dismissInstallNudge,
  getDismissed,
  getFirstSave,
  getNudgeShown,
  markNudgeShown,
  setNudgeVisible,
  subscribeFirstSave,
} from "@/lib/pwa/first-save-signal";
import { getInstallBarClosed, getInstallBarVisible, subscribeInstallBar } from "@/lib/pwa/install-bar-signal";
import { isIosBelow164 } from "@/lib/pwa/detect-browser";
import {
  INSTALL_REVISIT_TIP_ID,
  pickInstallNudgeVariant,
  shouldShowInstallNudge,
  type InstallNudgeVariant,
} from "@/lib/pwa/install-nudge-policy";
import { useAssetNavigation } from "../layout/navigation/navigation-context";
import { PwaInstallFlow, type PwaInstallTrigger } from "./pwa-install-flow";

function NudgeCard({ trigger, variant }: { trigger: PwaInstallTrigger; variant: InstallNudgeVariant }) {
  const { view } = useAssetNavigation();
  const { assetData } = useAssetData();
  const dismissed = useSyncExternalStore(subscribeFirstSave, getDismissed, () => false);
  const barVisible = useSyncExternalStore(subscribeInstallBar, getInstallBarVisible, () => false); // 홈 상단 설치 바(#586)가 보이면 양보
  const wizardOpen = useOnboardingWizardStore((s) => s.isOpen);
  const isMobile = useIsMobile();
  const [dialogOpen, setDialogOpen] = useState(false);
  const isHome = view.type === "home";
  const assetCount = countAssets(assetData);

  // 열린 다이얼로그는 조건이 바뀔 때만 DOM에서 읽는다
  useEffect(() => {
    setDialogOpen(!!document.querySelector('[role="dialog"][data-state="open"]'));
  }, [isHome, assetCount, wizardOpen, dismissed]);

  const revisit = variant === "revisit";
  const show = shouldShowInstallNudge({
    firstSave: true, // 카드 종류(첫 저장·재방문)는 pickInstallNudgeVariant가 이미 판정

    dismissed,
    trial: isTrialMode(),
    inApp: trigger.isInApp,
    isMobile,
    isIOS: trigger.isIOS,
    isInstallable: trigger.isInstallable,
    isHome,
    assetCount,
    wizardOpen,
    dialogOpen,
    barVisible,
  });

  // 카드가 보이는 동안 튜토리얼 말풍선은 양보한다(동시 노출 방지, 닫으면 이어서 진행)
  useEffect(() => {
    setNudgeVisible(show);
    return () => setNudgeVisible(false);
  }, [show]);

  // 노출 GA는 세션당 1회. 재방문 카드는 보이는 순간 기기당 평생 1회 기록(닫기와 무관, #418)
  useEffect(() => {
    if (!show) return;
    if (revisit) dismissTip(INSTALL_REVISIT_TIP_ID);
    if (markNudgeShown()) track("feature_use", { category: revisit ? "install_nudge_revisit" : "install_nudge" });
  }, [show, revisit]);

  // 노출된 뒤 홈을 벗어나면 닫힘 처리 — 홈 본문(Hero)에 붙어 있어 화면 이동 시 언마운트되므로 정리 시점에도 처리
  useEffect(() => {
    if (!isHome && getNudgeShown()) dismissInstallNudge();
  }, [isHome]);
  useEffect(() => () => {
    if (getNudgeShown()) dismissInstallNudge();
  }, []);

  // 눌러도 인스턴스는 마운트 유지(설치 다이얼로그 보존), 카드만 숨긴다
  return (
    <div
      hidden={!show}
      data-testid="install-nudge"
      data-variant={variant}
      data-screenshot-hide
      className="absolute left-0 right-0 top-full mt-3 max-w-sm rounded-xl bg-card p-4 shadow-lg ring-1 ring-foreground/10 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1 motion-safe:duration-200"
      style={{ zIndex: Z_LAYER.raised }}
      role="region"
      aria-label="홈 화면 추가 안내"
    >
      <div className="flex items-start gap-3">
        <Download className="mt-0.5 size-5 shrink-0 text-primary" />
        <div className="min-w-0 break-keep text-pretty">
          <p className="text-sm font-semibold">홈 화면에 추가해 둘까요?</p>
          <p data-testid="install-nudge-desc" className="mt-1 text-xs text-muted-foreground">
            {isIosBelow164() ? "다음부터 아이콘 한 번으로 바로 열 수 있어요." : "아이콘으로 바로 열고, 월 결산·세금 일정 알림도 받을 수 있어요."}
          </p>
        </div>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" className="h-10" onClick={dismissInstallNudge}>
          나중에
        </Button>
        <Button
          type="button"
          variant="brand"
          size="sm"
          className="h-10"
          onClick={() => {
            track("feature_use", { category: revisit ? "install_nudge_revisit_tap" : "install_nudge_tap" });
            // 첫 카드에서 추가하기를 누른 기기는 재방문 카드를 건너뛴다(같은 id 기록)
            dismissTip(INSTALL_REVISIT_TIP_ID);
            dismissInstallNudge();
            trigger.onClick();
          }}
        >
          추가하기
        </Button>
      </div>
    </div>
  );
}

/**
 * 설치 안내 카드(모바일) — 첫 저장 세션 1회(#78) + 자산 있는 두 번째 이후 방문 기기당 평생 1회(#418).
 * 홈 순자산 Hero 상자 바로 아래에 겹쳐 띄운다(숫자 가림 0, 레이아웃 이동 0). 설치 흐름은 PwaInstallFlow 재사용
 */
export function InstallNudge() {
  const firstSave = useSyncExternalStore(subscribeFirstSave, getFirstSave, () => false);
  const { previousVisitDate } = useAssetData();
  const barClosed = useSyncExternalStore(subscribeInstallBar, getInstallBarClosed, () => false);
  // install-revisit 기록은 마운트 때 한 번만 읽는다 — 보이는 순간 기록해도 이번 노출은 닫기·홈 이탈 전까지 유지
  const [revisitDone, setRevisitDone] = useState<boolean | null>(null);
  useEffect(() => {
    setRevisitDone(isTipDismissed(INSTALL_REVISIT_TIP_ID));
  }, []);
  if (revisitDone === null || isTrialMode()) return null;
  const variant = pickInstallNudgeVariant({ firstSave, previousVisitDate, today: kstTodayString(), revisitDone, barClosed });
  if (!variant) return null;
  return <PwaInstallFlow>{(t) => <NudgeCard trigger={t} variant={variant} />}</PwaInstallFlow>;
}
