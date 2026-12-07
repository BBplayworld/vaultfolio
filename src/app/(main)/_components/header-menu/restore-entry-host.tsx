"use client";

// 5.249(#538) 복원 진입 호스트 — (main) layout에 1개 상시 마운트, DOM 0.
//  - 보관 알림: 조용히 보관된 순간(pull 제거·다른 창 병합·마이그레이션·연결) sonner info 1개(고정 id, 8초) + [보기] → 그 보관본의 2단계
//  - 'open-restore-preview' 이벤트(완료 토스트 [되돌리기]): 더보기로 이동해 해당 보관본의 2단계를 연다(바로 바꾸지 않음)
//  - 더보기를 벗어나면 복원 흐름 상태를 닫는다
import { useEffect } from "react";
import { toast } from "sonner";
import { onArchiveSaved, readArchivedRaw } from "@/lib/asset/asset-storage";
import { useRestoreFlowStore } from "@/stores/restore-flow-store";
import { useAssetNavigation } from "../layout/navigation/navigation-context";

export const ARCHIVE_SAVED_TOAST_ID = "archive-saved";

export function RestoreEntryHost() {
  const { view, navigate } = useAssetNavigation();

  useEffect(() => {
    const open = (at: string) => {
      useRestoreFlowStore.getState().openPreview({ kind: "archive", at }, "direct");
      navigate({ type: "more" });
    };
    const onEvent = (ev: Event) => {
      const at = (ev as CustomEvent<{ at?: string }>).detail?.at;
      if (at) open(at);
    };
    window.addEventListener("open-restore-preview", onEvent);
    const off = onArchiveSaved(() => {
      // 방금 쌓인 보관본 = 가장 최근 항목
      const latest = readArchivedRaw()[0];
      toast.info("이전 상태를 보관했어요", {
        id: ARCHIVE_SAVED_TOAST_ID,
        duration: 8000,
        ...(latest ? { action: { label: "보기", onClick: () => open(latest.at) } } : {}),
      });
    });
    return () => { window.removeEventListener("open-restore-preview", onEvent); off(); };
  }, [navigate]);

  const type = view.type;
  useEffect(() => { if (type !== "more") useRestoreFlowStore.getState().close(); }, [type]);
  return null;
}
