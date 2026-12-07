"use client";

// #534(5.247) S6 — 교체 전 보관본(복사)을 만들지 못했을 때(저장 공간 부족 등) 원문 파일 내려받기를 요구하는 확인창.
// (main) layout에 1개 상시 마운트, 닫혀 있으면 DOM 0. 주 버튼 = 지금 데이터 내려받기(brand) → 내려받은 뒤 원래 작업을 다시 시도, 보조 = 닫기(secondary 성격).
// 보존본 없이 교체하는 경로는 0이다 — 내려받기 전에는 교체가 진행되지 않는다(asset-storage.preserveLocalRawBeforeReplace).
import { toast } from "sonner";

import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { downloadLocalRaw } from "@/lib/asset/asset-storage";
import { S6_ACTION, S6_BODY, S6_DOWNLOAD_FAIL, S6_CLOSE, S6_TITLE } from "@/lib/asset/storage-copy";
import { usePreserveFailedStore } from "@/stores/preserve-failed-store";

export function PreserveFailedHost() {
  const open = usePreserveFailedStore((s) => s.open);
  const close = usePreserveFailedStore((s) => s.close);
  return (
    <AlertDialog open={open} onOpenChange={(o) => { if (!o) close(); }}>
      <AlertDialogContent data-testid="preserve-failed">
        <AlertDialogHeader>
          <AlertDialogTitle>{S6_TITLE}</AlertDialogTitle>
          <AlertDialogDescription className="text-balance break-keep">{S6_BODY}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction
            data-testid="preserve-failed-download"
            className={buttonVariants({ variant: "brand", size: "lg" })}
            onClick={() => {
              const retry = usePreserveFailedStore.getState().retry;
              if (!downloadLocalRaw()) { toast.error(S6_DOWNLOAD_FAIL); return; }
              close();
              retry?.();
            }}
          >
            {S6_ACTION}
          </AlertDialogAction>
          <AlertDialogCancel data-testid="preserve-failed-close" className="h-10 px-6">{S6_CLOSE}</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
