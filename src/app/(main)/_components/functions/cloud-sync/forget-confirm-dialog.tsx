"use client";

// '이 기기 연결 끊기' 확인창(5.220) — armed·locked 두 버튼이 공유. 확인 전에는 forget(키·연결 정보 삭제) 0.
// DOM 순서 [연결 끊기, 취소](팝업 통일 규약 ②), 기본 포커스는 취소, 파괴 버튼은 buttonVariants destructive+lg(h-10).
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";

export const FORGET_CONFIRM_TITLE = "이 기기 연결을 끊을까요?";
// C26 대조: 로컬 자산 유지 · 클라우드 데이터 유지 · 다른 기기 유지 · 재연결에 링크+금고 암호 필요(구현: forget = clearSyncState·키 폐기만)
export const FORGET_CONFIRM_BODY =
  "이 기기의 동기화가 멈추고 저장된 연결 정보가 지워져요. 이 기기의 자산과 클라우드에 있는 데이터는 그대로 남고, 다른 기기의 동기화도 유지돼요. 다시 연결하려면 동기화 링크와 금고 암호가 필요해요.";

export function ForgetConfirmDialog({ open, onOpenChange, onConfirm }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent data-testid="forget-confirm">
        <AlertDialogHeader>
          <AlertDialogTitle>{FORGET_CONFIRM_TITLE}</AlertDialogTitle>
          <AlertDialogDescription className="text-pretty break-keep">{FORGET_CONFIRM_BODY}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction
            data-testid="forget-confirm-ok"
            className={buttonVariants({ variant: "destructive", size: "lg" })}
            onClick={onConfirm}
          >
            연결 끊기
          </AlertDialogAction>
          <AlertDialogCancel autoFocus data-testid="forget-confirm-cancel" className="h-10 px-6">취소</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
