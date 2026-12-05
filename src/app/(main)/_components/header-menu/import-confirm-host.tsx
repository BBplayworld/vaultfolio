"use client";

// 동기화 연결 상태에서 파일 가져오기 전 확인창(#462, 5.219) — (main) layout에 1개 상시 마운트. 닫혀 있으면 DOM 0.
// 기본 포커스는 취소(AlertDialogCancel 먼저), 진행 버튼은 삭제 확인과 같은 destructive 스타일.
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useImportConfirmStore } from "@/stores/import-confirm-store";

export const IMPORT_CONFIRM_TITLE = "이 파일로 바꿀까요?";
export const IMPORT_CONFIRM_BODY = "이 기기와 동기화된 모든 기기의 현재 자산·기록이 이 파일 내용으로 바뀌어요. 되돌릴 수 없으니 필요하면 먼저 '데이터 백업'을 해 두세요.";

export function ImportConfirmHost() {
  const open = useImportConfirmStore((s) => s.pending !== null);
  const confirm = useImportConfirmStore((s) => s.confirm);
  const cancel = useImportConfirmStore((s) => s.cancel);
  return (
    <AlertDialog open={open} onOpenChange={(o) => { if (!o) cancel(); }}>
      <AlertDialogContent data-testid="import-confirm">
        <AlertDialogHeader>
          <AlertDialogTitle>{IMPORT_CONFIRM_TITLE}</AlertDialogTitle>
          <AlertDialogDescription>{IMPORT_CONFIRM_BODY}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <AlertDialogCancel autoFocus data-testid="import-confirm-cancel">취소</AlertDialogCancel>
          <AlertDialogAction onClick={confirm} data-testid="import-confirm-ok" className="bg-destructive text-destructive-foreground hover:bg-destructive/90 border-none">
            바꾸기
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
