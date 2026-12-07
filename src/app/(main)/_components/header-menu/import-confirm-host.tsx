"use client";

// 파일 가져오기 전 확인창(#462 5.219 연결 기기, 5.220 미연결 기기는 문구만 분기) — (main) layout에 1개 상시 마운트. 닫혀 있으면 DOM 0.
// DOM 순서 [바꾸기, 취소](팝업 통일 규약 ②), 기본 포커스는 취소(autoFocus), 바꾸기는 buttonVariants destructive+lg(h-10).
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { useImportConfirmStore } from "@/stores/import-confirm-store";
import { getAssetReadStatus } from "@/lib/asset/asset-storage";
import { s4Body } from "@/lib/asset/storage-copy";

export const IMPORT_CONFIRM_TITLE = "이 파일로 바꿀까요?";
export const IMPORT_CONFIRM_BODY_LOCAL = "이 기기의 현재 자산·기록이 이 파일 내용으로 바뀌어요. 되돌릴 수 없으니 필요하면 먼저 '데이터 백업'을 해 두세요.";
export const IMPORT_CONFIRM_BODY = "이 기기와 동기화된 모든 기기의 현재 자산·기록이 이 파일 내용으로 바뀌어요. 되돌릴 수 없으니 필요하면 먼저 '데이터 백업'을 해 두세요.";

// 5.236 공유 링크 받기 — 적용 내용(applySharedData)과 1:1: 자산·기록 교체 / 실물 비움 / 동기화 켜진 기기면 다른 기기 반영
export const SHARE_CONFIRM_TITLE = "공유 링크로 바꿀까요?";
export const SHARE_CONFIRM_BODY = "이 기기의 현재 자산·기록이 링크 내용으로 바뀌고, 실물 자산은 비워져요. 동기화를 켜 둔 기기는 다른 기기에도 반영돼요. 되돌릴 수 없으니 필요하면 먼저 '데이터 백업'을 해 두세요.";

export function ImportConfirmHost() {
  const open = useImportConfirmStore((s) => s.pending !== null);
  const armed = useImportConfirmStore((s) => s.armed);
  const kind = useImportConfirmStore((s) => s.kind);
  const confirm = useImportConfirmStore((s) => s.confirm);
  const cancel = useImportConfirmStore((s) => s.cancel);
  // S4'(#534): 이 앱에서 읽지 못하는 자산이 있으면 보관 안내 1문단을 더한다(교체 전 원문 보관본을 만든다) — 확인창이 열려 있을 때만 읽는다
  const heldCount = open ? getAssetReadStatus().pendingCount : 0;
  return (
    <AlertDialog open={open} onOpenChange={(o) => { if (!o) cancel(); }}>
      <AlertDialogContent data-testid="import-confirm">
        <AlertDialogHeader>
          <AlertDialogTitle>{kind === "share" ? SHARE_CONFIRM_TITLE : IMPORT_CONFIRM_TITLE}</AlertDialogTitle>
          <AlertDialogDescription>{kind === "share" ? SHARE_CONFIRM_BODY : armed ? IMPORT_CONFIRM_BODY : IMPORT_CONFIRM_BODY_LOCAL}</AlertDialogDescription>
          {heldCount > 0 && (
            <p data-testid="import-confirm-held" className="text-sm text-muted-foreground text-pretty break-keep">{s4Body(heldCount)}</p>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction onClick={confirm} data-testid="import-confirm-ok" className={buttonVariants({ variant: "destructive", size: "lg" })}>
            바꾸기
          </AlertDialogAction>
          <AlertDialogCancel autoFocus data-testid="import-confirm-cancel" className="h-10 px-6">취소</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
