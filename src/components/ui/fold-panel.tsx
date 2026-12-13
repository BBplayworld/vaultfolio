"use client";

// 접기 공용(5.200 #416): 기본 접힘, useState만(저장 0). 패널은 항상 마운트 + grid-rows 0fr↔1fr + 닫힘 inert —
// 접힌 내용도 SSR HTML에 그대로 남는다(검색 수집·JS 없는 환경). 기존 broker-totals·market-basis-toggle과 같은 방식.
import { ChevronDown } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

export interface FoldPanelProps {
  /** 토글 글자 */
  label: ReactNode;
  testId: string;
  /** 토글을 감싸는 제목 태그(문서 개요에 들어갈 때). 없으면 버튼만 */
  heading?: "h2" | "h3";
  /** 토글 버튼 모양(글자·여백·테두리). 높이는 최소 44px로 고정 */
  buttonClassName?: string;
  /** 패널 안쪽 래퍼 클래스(여백 포함 가능 — 접힘 칸 안쪽이라 닫혀 있을 때 높이 0) */
  panelClassName?: string;
  className?: string;
  /** 열림 상태가 바뀔 때(관찰 이벤트용, #576) — 미지정이면 동작 그대로 */
  onToggle?: (open: boolean) => void;
  children: ReactNode;
}

export function FoldPanel({ label, testId, heading, buttonClassName = "", panelClassName = "", className, onToggle, children }: FoldPanelProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const button = (
    <button
      type="button"
      id={`${id}-toggle`}
      data-testid={`${testId}-toggle`}
      aria-expanded={open}
      aria-controls={id}
      onClick={() => { onToggle?.(!open); setOpen(!open); }}
      className={`flex min-h-11 w-full items-center justify-between gap-3 text-left break-keep outline-none focus-visible:ring-2 focus-visible:ring-ring/50 tap-row ${buttonClassName}`}
    >
      <span className="min-w-0">{label}</span>
      <ChevronDown aria-hidden className={`size-4 shrink-0 text-muted-foreground tap-chev ${open ? "rotate-180" : ""}`} />
    </button>
  );
  const Heading = heading;
  return (
    <div data-testid={testId} data-state={open ? "open" : "closed"} className={className}>
      {Heading ? <Heading>{button}</Heading> : button}
      <div
        id={id}
        role="region"
        aria-labelledby={`${id}-toggle`}
        data-testid={`${testId}-panel`}
        {...(open ? {} : { inert: true, "aria-hidden": true })}
        className={`grid ease-out motion-safe:transition-[grid-template-rows,opacity,visibility] motion-safe:duration-300 ${open ? "visible grid-rows-[1fr] opacity-100" : "invisible grid-rows-[0fr] opacity-0"}`}
      >
        {/* 여백은 잘리는 칸 안쪽에 둔다 — 닫힘 0fr에서 빈칸 0(qa R-1) */}
        <div className={open ? "min-h-0 overflow-hidden tap-enter" : "min-h-0 overflow-hidden"}>{panelClassName ? <div className={panelClassName}>{children}</div> : children}</div>
      </div>
    </div>
  );
}
