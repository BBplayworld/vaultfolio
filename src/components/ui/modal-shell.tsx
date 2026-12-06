"use client"

import * as React from "react"
import { XIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"

// 입력·가져오기 창 공용 셸 (5.238). balance-resync-dialog 패턴 일반화:
// 머리 고정(제목·닫기 X 40×40) / 본문만 스크롤 / 푸터 고정(sticky). dialog.tsx 기본값은 건드리지 않고 이 컴포넌트로만 적용한다.
// 하단 인셋은 var(--sa-bottom, env(safe-area-inset-bottom)) — qa가 --sa-bottom을 주입해 측정(운영 동작 동일).
export const MODAL_SHELL = {
  content: "flex flex-col gap-0 overflow-hidden p-0 max-h-[calc(100dvh-48px)] sm:max-h-[90dvh]",
  header: "flex min-h-12 shrink-0 items-center justify-between gap-2 border-b border-border/40 pr-2 pl-4",
  title: "min-w-0 flex-1 py-2 leading-snug text-balance break-keep",
  close:
    "inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-hidden motion-safe:transition-[background-color,scale] active:scale-[0.96] [&_svg]:pointer-events-none",
  body: "min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y scrollbar-themed flex flex-col gap-4 px-3 py-3 [&>*]:min-w-0 [&>*]:shrink-0",
  // 본문 안 sticky: <form> 안에 둬도 type="submit"·Enter 제출이 그대로 동작한다. 첫 자식 = 주요(저장), 시각상 오른쪽 2배 폭
  footer:
    "sticky bottom-0 z-10 -mx-3 -mb-3 flex flex-row-reverse gap-2 border-t border-border/40 bg-background px-3 pt-3 pb-[max(12px,var(--sa-bottom,env(safe-area-inset-bottom)))] dark:bg-popover [&>*]:h-10 [&>*]:min-w-0 [&>*]:flex-1 [&>*:first-child]:flex-[2] [&>button]:active:scale-[0.96] [&>button]:motion-safe:transition-[background-color,scale]",
} as const

type ModalShellProps = Omit<React.ComponentProps<typeof DialogContent>, "title" | "showCloseButton"> & {
  title: React.ReactNode
  titleClassName?: string
  description?: React.ReactNode
}

// 포커스된 입력칸을 본문 안에서 보이게(키보드로 가려지지 않게). 본문 밖으로 스크롤하지 않는다
function keepFocusVisible(e: React.FocusEvent<HTMLDivElement>) {
  const t = e.target
  if (!(t instanceof HTMLElement) || !t.matches("input,textarea,select,[contenteditable]")) return
  requestAnimationFrame(() => t.scrollIntoView?.({ block: "nearest" }))
}

function ModalShell({ title, titleClassName, description, className, children, ...props }: ModalShellProps) {
  return (
    <DialogContent showCloseButton={false} className={cn(MODAL_SHELL.content, className)} {...props}>
      <div data-slot="modal-header" className={MODAL_SHELL.header}>
        <DialogTitle className={cn(MODAL_SHELL.title, titleClassName)}>{title}</DialogTitle>
        <DialogClose className={MODAL_SHELL.close} aria-label="닫기">
          <XIcon className="size-5" aria-hidden />
        </DialogClose>
      </div>
      <div data-slot="modal-body" className={MODAL_SHELL.body} onFocusCapture={keepFocusVisible}>
        {description && <DialogDescription>{description}</DialogDescription>}
        {children}
      </div>
    </DialogContent>
  )
}

function ModalFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="modal-footer" className={cn(MODAL_SHELL.footer, className)} {...props} />
}

export { ModalShell, ModalFooter }
