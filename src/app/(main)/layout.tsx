import { ReactNode } from "react";

import { cookies } from "next/headers";
import dynamic from "next/dynamic";

import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { AssetDataProvider } from "@/contexts/asset-data-context";
import { ReactQueryProvider } from "@/components/react-query-provider";
import { TopBar } from "./_components/header-menu/top-bar";
import { TutorialStoreProvider } from "@/stores/tutorial/tutorial-provider";
import { NavigationProvider } from "./_components/layout/navigation/navigation-context";
import { CloudSyncProvider } from "@/lib/cloud-sync/cloud-sync-provider";
import { CloudSyncConnectDialog } from "./_components/functions/cloud-sync/cloud-sync-connect-dialog";
import { SyncOverwriteDialog } from "./_components/functions/cloud-sync/sync-overwrite-dialog";
import { BottomNav } from "./_components/pwa/bottom-nav";
import { PwaLockScreen } from "./_components/pwa/pwa-lock-screen";
import { PwaConnectPrompt } from "./_components/pwa/pwa-connect-prompt";
import { InAppBrowserGate } from "./_components/pwa/in-app-browser-gate";
import { AppGuide } from "./_components/header-menu/app-guide";
import { RatioHandoffHost } from "./_components/ratio/ratio-handoff-host";
import { WhatsNewHost } from "./_components/views/home/whats-new-sheet";
import { RelinkHost } from "./_components/forms/asset-update/relink/relink-dialog";
import { isPreviewEnv } from "@/lib/cloud-sync/config";
import { ImportConfirmHost } from "./_components/header-menu/import-confirm-host";
import { PreserveFailedHost } from "./_components/header-menu/preserve-failed-host";
import { RestoreEntryHost } from "./_components/header-menu/restore-entry-host";
import { PushHost } from "./_components/pwa/push-host";
import { PersistHost } from "./_components/pwa/persist-host";
import { TrialGate } from "./_components/trial/trial-gate";

// preview 전용(#31) — 운영 빌드에서는 렌더 분기 자체가 없어 로드되지 않는다
const PreviewGate = dynamic(() => import("./_components/preview/preview-gate").then((m) => m.PreviewGate));


export default async function Layout({ children }: Readonly<{ children: ReactNode }>) {
  const cookieStore = await cookies();
  const defaultOpen = cookieStore.get("sidebar_state")?.value === "true";

  // Configuration forms have been removed; hardcode best-looking defaults
  const contentLayout = "centered";

  const tree = (
      <AssetDataProvider>
        <CloudSyncProvider>
        <CloudSyncConnectDialog />
        <SyncOverwriteDialog />
        <NavigationProvider>
          <TutorialStoreProvider>
            <SidebarProvider defaultOpen={defaultOpen} className="bg-sidebar">
              <SidebarInset
                data-content-layout={contentLayout}
                className={cn(
                  "data-[content-layout=centered]:!mx-auto data-[content-layout=centered]:max-w-[1400px]",
                )}
              >
                <TopBar />
                <div data-content-area className="h-full px-3 pt-2 pb-10 md:px-12 md:pt-2 md:pb-14 mt-2 sm:mt-0">{children}</div>
                <BottomNav />
                <PwaLockScreen />
                <PwaConnectPrompt />
                <InAppBrowserGate />
                <AppGuide />
                <RatioHandoffHost />
                <RelinkHost />
                <WhatsNewHost />
                <ImportConfirmHost />
                <PreserveFailedHost />
                <RestoreEntryHost />
                <PushHost />
                <PersistHost />
              </SidebarInset>
            </SidebarProvider>
          </TutorialStoreProvider>
        </NavigationProvider>
        </CloudSyncProvider>
      </AssetDataProvider>
  );

  return (
    <ReactQueryProvider>
      {/* 체험 게이트(#59)는 PreviewGate 바깥 — 데모를 넣은 메모리를 PreviewGate가 읽어 0건 선택 카드가 뜨지 않게 */}
      <TrialGate>
        {isPreviewEnv() ? <PreviewGate>{tree}</PreviewGate> : tree}
      </TrialGate>
    </ReactQueryProvider>
  );

}
