"use client";

// 파일 가져오기 전 확인창(#462 5.219 연결 기기, 5.220 미연결 기기는 문구만 분기) — (main) layout에 1개 상시 마운트. 닫혀 있으면 DOM 0.
// DOM 순서 [바꾸기, 취소](팝업 통일 규약 ②), 기본 포커스는 취소(autoFocus), 바꾸기는 buttonVariants destructive+lg(h-10).
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { useImportConfirmStore } from "@/stores/import-confirm-store";

export const IMPORT_CONFIRM_TITLE = "이 파일로 바꿀까요?";
export const IMPORT_CONFIRM_BODY_LOCAL = "이 기기의 현재 자산·기록이 이 파일 내용으로 바뀌어요. 되돌릴 수 없으니 필요하면 먼저 '데이터 백업'을 해 두세요.";
export const IMPORT_CONFIRM_BODY = "이 기기와 동기화된 모든 기기의 현재 자산·기록이 이 파일 내용으로 바뀌어요. 되돌릴 수 없으니 필요하면 먼저 '데이터 백업'을 해 두세요.";

export function ImportConfirmHost() {
  const open = useImportConfirmStore((s) => s.pending !== null);
  const armed = useImportConfirmStore((s) => s.armed);
  const confirm = useImportConfirmStore((s) => s.confirm);
  const cancel = useImportConfirmStore((s) => s.cancel);
  return (
    <AlertDialog open={open} onOpenChange={(o) => { if (!o) cancel(); }}>
      <AlertDialogContent data-testid="import-confirm">
        <AlertDialogHeader>
          <AlertDialogTitle>{IMPORT_CONFIRM_TITLE}</AlertDialogTitle>
          <AlertDialogDescription className="text-pretty break-keep">{armed ? IMPORT_CONFIRM_BODY : IMPORT_CONFIRM_BODY_LOCAL}</AlertDialogDescription>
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
