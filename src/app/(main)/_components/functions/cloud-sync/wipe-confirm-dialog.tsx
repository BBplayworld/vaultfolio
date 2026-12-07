"use client";

// #534(5.247) S5 — 다른 기기에서 자산이 모두 비어 왔을 때 pull 확인창(조건 P). 바깥 탭으로 닫히지 않는다(onOpenChange 무시).
// DOM 순서 [주요, 보조](팝업 통일 규약 ②): 주요 = 안전한 기본값 '이 기기 자산 유지'(brand, 기본 포커스), 보조 = '비운 상태로 맞추기'(secondary, 보관 복사가 있어 destructive 아님).
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { S5B_APPLY, S5B_TITLE, S5_APPLY, S5_BODY, S5_KEEP, S5_TITLE } from "@/lib/asset/storage-copy";

export function WipeConfirmDialog({ open, kind = "empty", onKeep, onApply }: { open: boolean; kind?: "empty" | "replaced"; onKeep: () => void; onApply: () => void }) {
  return (
    <AlertDialog open={open} onOpenChange={() => { /* 바깥 탭·ESC로 닫지 않는다 — 두 버튼 중 하나로만 */ }}>
      <AlertDialogContent data-testid="wipe-confirm" onEscapeKeyDown={(e) => e.preventDefault()}>
        <AlertDialogHeader>
          <AlertDialogTitle>{kind === "replaced" ? S5B_TITLE : S5_TITLE}</AlertDialogTitle>
          <AlertDialogDescription className="text-balance break-keep">{S5_BODY}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction autoFocus onClick={onKeep} data-testid="wipe-confirm-keep" className={buttonVariants({ variant: "brand", size: "lg" })}>
            {S5_KEEP}
          </AlertDialogAction>
          <AlertDialogCancel onClick={onApply} data-testid="wipe-confirm-apply" className="h-10 px-6">{kind === "replaced" ? S5B_APPLY : S5_APPLY}</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
