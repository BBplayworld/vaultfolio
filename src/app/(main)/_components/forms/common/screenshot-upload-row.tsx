"use client";

import type { DragEvent, ReactNode } from "react";
import { ChevronRight, ImageUp, Loader2 } from "lucide-react";

// 스크린샷 업로드 행(5.242 #525 ②) — 가져오기 6곳 공용. 점선·틴트 영역 대신 위아래 헤어라인의 한 줄 행(설정형).
// 클릭·드롭·분석 중·한도 소진(disabled) 동작은 기존 영역과 같다. 문구는 호출부가 그대로 넘긴다.
export function ScreenshotUploadRow({
  title,
  hint,
  parsingText,
  isParsing = false,
  disabled = false,
  onPick,
  onDrop,
  testId = "screenshot-upload-row",
  active = false,
  onDragOver,
  onDragLeave,
  bleed = "3",
}: {
  title: ReactNode;
  hint?: ReactNode;
  parsingText: ReactNode;
  isParsing?: boolean;
  disabled?: boolean;
  onPick: () => void;
  onDrop: (e: DragEvent<HTMLElement>) => void;
  testId?: string;
  /** 드래그 중 면 강조 */
  active?: boolean;
  onDragOver?: () => void;
  onDragLeave?: () => void;
  /** 모달 본문 가로 패딩에 맞춘 bleed — 기본 3(px-3), 풀너비 다이얼로그는 "5"(px-5). 아이콘이 본문 글자 시작선에 맞는다 */
  bleed?: "3" | "5";
}) {
  return (
    <div className={bleed === "5" ? "-mx-5" : "-mx-3"}>
      <button
        type="button"
        data-testid={testId}
        disabled={disabled}
        onClick={onPick}
        onDrop={onDrop}
        onDragOver={(e) => { e.preventDefault(); onDragOver?.(); }}
        onDragLeave={onDragLeave}
        className={`relative flex min-h-16 w-full items-center gap-4 border-y border-border/40 ${bleed === "5" ? "px-5" : "px-3"} py-2 text-left tap-row ${disabled ? "cursor-not-allowed opacity-50" : active ? "bg-foreground/10" : "hover:bg-accent dark:hover:bg-foreground/[0.07]"}`}
      >
        {isParsing ? (
          <>
            <Loader2 className="size-6 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 flex-1 text-sm text-muted-foreground">{parsingText}</span>
          </>
        ) : (
          <>
            <ImageUp className="size-6 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block text-base font-medium text-pretty break-keep">{title}</span>
              {hint && <span className="mt-0.5 block text-xs text-muted-foreground">{hint}</span>}
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </>
        )}
      </button>
    </div>
  );
}
