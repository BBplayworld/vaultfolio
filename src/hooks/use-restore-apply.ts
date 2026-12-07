"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import { track } from "@/lib/analytics/ga";
import { applyImportedPayload, getAssetData, getArchiveEvictionAt, getAssetReadStatus, PreserveRequiredError, readArchivedRaw, restoreArchivedEntry } from "@/lib/asset/asset-storage";
import { usePreserveFailedStore } from "@/stores/preserve-failed-store";
import { useProfitBasisStore } from "@/stores/profit-basis-store";
import { skipAllTutorialSteps } from "@/lib/local-storage";
import { tutorialStore } from "@/stores/tutorial/tutorial-store";
import { useAssetData, notifyAssetUserEdit } from "@/contexts/asset-data-context";
import { useCloudSync } from "@/lib/cloud-sync/cloud-sync-provider";
import { requestImport } from "@/stores/import-confirm-store";
import { useRestoreFlowStore, type RestoreSource } from "@/stores/restore-flow-store";
import { rewindRestoreHistory } from "@/app/(main)/_components/header-menu/restore-entry-host";
import { useAssetNavigation } from "@/app/(main)/_components/layout/navigation/navigation-context";

import { RESTORE_TOAST_ID } from "@/lib/toast-ids";
export { RESTORE_TOAST_ID };
const UNDO_TOAST_MS = 6000;

/**
 * [불러오기·복원하기] 2단계의 바꾸기 실행(5.249, #538) — 파일(applyImportedPayload)·보관본(restoreArchivedEntry) 공용.
 * 확인창은 조건부: 동기화 연결(armed) · 보류 항목 있음 · 이번 바꾸기로 보관본이 밀려남 중 하나일 때만. 그 밖에는 한 번에 바꾼다.
 * 완료 토스트는 1개(+[되돌리기] = 방금 만든 '바꾸기 전' 보관본의 2단계). 다른 기기 반영 보장 문구는 넣지 않는다(push 성공 전).
 */
export function useRestoreApply() {
  const { bumpSnapshotVersion, initAndSync } = useAssetData();
  const { navigate } = useAssetNavigation();
  const cs = useCloudSync();
  const [busy, setBusy] = useState(false);

  const finish = useCallback((doneMsg: string, undoAt: string | null) => {
    useProfitBasisStore.getState().hydrate(); // 복원된 종가 기준 옵션을 store에 반영
    notifyAssetUserEdit(); // 바꾸기는 사용자 행동 — 동기화 push 트리거
    bumpSnapshotVersion();
    skipAllTutorialSteps();
    tutorialStore.getState().initTutorial();
    // 5.250(#541): 흐름이 쌓은 #more 기록을 먼저 되감고(카운터 선비움 → host가 go를 또 부르지 않음) popstate 뒤에 홈으로 이동
    rewindRestoreHistory(() => {
      navigate({ type: "home" });
      toast.success(doneMsg, {
        id: RESTORE_TOAST_ID,
        duration: UNDO_TOAST_MS,
        ...(undoAt ? { action: { label: "되돌리기", onClick: () => { window.dispatchEvent(new CustomEvent("open-restore-preview", { detail: { at: undoAt } })); } } } : {}),
      });
    });
    useRestoreFlowStore.getState().close();
    // 5.250(#544): 시세 결과 토스트('시세가 이미 최신이에요' 등)가 완료 토스트 위에 쌓여 [되돌리기]를 가리지 않게 silent로 갱신
    void initAndSync(getAssetData(), { silent: true }); // 주식 현재가 갱신은 백그라운드 처리
  }, [bumpSnapshotVersion, initAndSync, navigate]);

  const run = useCallback((source: RestoreSource) => {
    setBusy(true);
    try {
      if (source.kind === "archive") {
        const r = restoreArchivedEntry(source.at);
        if (!r.ok) {
          if (r.reason === "preserve-failed") { usePreserveFailedStore.getState().show(() => run(source)); return; } // S6 — 내려받은 뒤 같은 바꾸기를 다시
          toast.error("바꾸지 못했어요. 이 기기의 저장 상태는 그대로예요.");
          track("data_action", { method: "restore", result: "fail" });
          return;
        }
        track("data_action", { method: "restore", result: "success" });
        finish("이 상태로 바꿨어요", r.backupAt);
        return;
      }
      const startedAt = new Date().toISOString();
      try {
        applyImportedPayload(source.payload, { reason: "import" });
      } catch (error) {
        if (error instanceof PreserveRequiredError) { usePreserveFailedStore.getState().show(() => run(source)); return; }
        console.error("[불러오기 실패]:", error);
        toast.error("데이터 가져오기에 실패했습니다. 파일 형식을 확인해주세요.");
        track("data_action", { method: "import", result: "fail" });
        return;
      }
      track("data_action", { method: "import", result: "success" });
      // 방금 만든 '백업 파일 불러오기 전' 보관본이 있으면 되돌리기 대상(같은 내용이라 쌓지 않았으면 없음)
      const latest = readArchivedRaw().find((e) => e.reason === "import" && e.at >= startedAt);
      finish("이 파일로 바꿨어요", latest?.at ?? null);
    } finally {
      setBusy(false);
    }
  }, [finish]);

  /** 바꾸기 버튼 — 조건부 확인창을 거쳐 실행 */
  const apply = useCallback((source: RestoreSource) => {
    const held = getAssetReadStatus().pendingCount > 0;
    const evictAt = getArchiveEvictionAt(source.kind === "archive" ? source.at : undefined);
    requestImport(cs.status === "armed", () => run(source), {
      confirmUnlinked: held || !!evictAt,
      kind: source.kind === "archive" ? "restore" : "file",
      evictAt,
    });
  }, [cs.status, run]);

  return { apply, busy };
}
