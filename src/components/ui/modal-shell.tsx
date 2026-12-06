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
  // 모바일(<640)은 바닥에 붙는 시트(rounded-t-2xl), 데스크톱은 기존 중앙 다이얼로그. dialog.tsx 기본값은 불변 — 여기서만 덮어쓴다
  content:
    "flex flex-col gap-0 overflow-hidden p-0 shadow-2xl max-h-[calc(100dvh-48px)] sm:max-h-[90dvh] max-sm:[html:not([data-device=pc])_&]:max-h-[calc(100dvh-24px)] max-sm:top-auto! max-sm:bottom-0! max-sm:left-0! max-sm:translate-x-0! max-sm:translate-y-0! max-sm:max-w-none! max-sm:rounded-t-2xl max-sm:rounded-b-none max-sm:data-[state=open]:slide-in-from-bottom max-sm:data-[state=closed]:slide-out-to-bottom max-sm:data-[state=open]:zoom-in-100 max-sm:data-[state=closed]:zoom-out-100",
  header: "flex min-h-12 shrink-0 items-center justify-between gap-2 border-b border-border/40 dark:border-white/7 pr-2 pl-4",
  title: "min-w-0 flex-1 py-2 leading-snug text-balance break-keep",
  close:
    "inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-hidden tap tap-btn [&_svg]:pointer-events-none",
  body: "group/body has-[[data-slot=modal-footer]]:pb-0 has-[[data-slot=modal-footer]]:scroll-pb-[calc(64px+max(12px,var(--sa-bottom,env(safe-area-inset-bottom))))] min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y scrollbar-themed flex flex-col gap-4 px-3 pt-3 pb-[12px] [html:not([data-device=pc])_&]:pb-[calc(max(var(--sa-bottom,env(safe-area-inset-bottom)),34px)+12px)] [html:not([data-device=pc])_&]:has-[[data-slot=modal-footer]]:pb-0 [&>*]:min-w-0 [&>*]:shrink-0",
  // 본문 안 sticky: <form> 안에 둬도 type="submit"·Enter 제출이 그대로 동작한다. 첫 자식 = 주요(저장), 시각상 오른쪽 2배 폭
  footer:
    "sticky bottom-0 [html:not([data-device=pc])_&]:static [html:not([data-device=pc])_&]:before:hidden z-10 -mx-3 flex flex-row-reverse gap-2 border-t border-border/40 dark:border-white/7 bg-background px-3 pt-3 pb-[max(12px,var(--sa-bottom,env(safe-area-inset-bottom)))] [html:not([data-device=pc])_&]:pb-[calc(max(var(--sa-bottom,env(safe-area-inset-bottom)),34px)+12px)] dark:bg-popover before:pointer-events-none before:absolute before:inset-x-0 before:-top-7 before:h-7 before:bg-gradient-to-t before:from-background before:to-transparent before:opacity-0 before:content-[''] before:motion-safe:transition-opacity dark:before:from-popover dark:[&>*:not(:first-child)]:border-transparent dark:[&>*:not(:first-child)]:bg-transparent dark:[&>*:not(:first-child)]:text-foreground/85 dark:[&>*:not(:first-child)]:shadow-[inset_0_0_0_1px_rgb(255_255_255/.12)] dark:[&>*:not(:first-child)]:hover:bg-white/8 group-data-[more=true]/body:before:opacity-100 [&>*]:h-10 [&>*]:min-w-0 [&>*]:flex-1 [&>*:first-child]:flex-[2] [&>button]:tap [&>button]:tap-btn ",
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

// 본문 아래에 더 볼 내용이 있으면 data-more — 푸터 위 h-7 페이드를 켠다(스크롤 여지 표시, 장식 아님)
function useScrollMore() {
  // Portal 안이라 첫 effect 시점에는 ref.current가 비어 있을 수 있다 — 콜백 ref로 element를 state에 담아 붙은 뒤에 등록한다
  const [body, setBody] = React.useState<HTMLDivElement | null>(null)
  React.useEffect(() => {
    const el = body
    if (!el) return
    const update = () => {
      el.dataset.more = String(el.scrollHeight - el.scrollTop - el.clientHeight > 4)
    }
    update()
    el.addEventListener("scroll", update, { passive: true })
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null
    ro?.observe(el)
    const mo = typeof MutationObserver !== "undefined" ? new MutationObserver(update) : null
    mo?.observe(el, { childList: true, subtree: true })
    return () => {
      el.removeEventListener("scroll", update)
      ro?.disconnect()
      mo?.disconnect()
    }
  }, [body])
  return setBody
}

function ModalShell({ title, titleClassName, description, className, children, ...props }: ModalShellProps) {
  const setBody = useScrollMore()
  return (
    <DialogContent showCloseButton={false} className={cn(MODAL_SHELL.content, className)} {...props}>
      <div data-slot="modal-header" className={MODAL_SHELL.header}>
        <DialogTitle className={cn(MODAL_SHELL.title, titleClassName)}>{title}</DialogTitle>
        <DialogClose className={MODAL_SHELL.close} aria-label="닫기">
          <XIcon className="size-5" aria-hidden />
        </DialogClose>
      </div>
      <div ref={setBody} data-more="false" data-slot="modal-body" className={MODAL_SHELL.body} onFocusCapture={keepFocusVisible}>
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
