"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Copy, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { MAIN_PALETTE, SEGMENT_TRACK_DARK, SEGMENT_ON_DARK, SEGMENT_UL_DARK, SEGMENT_PRESS } from "@/config/theme";

export interface PromptTab {
  id: string;
  label: string;
  sublabel?: string;
  getPrompt: () => string;
}

interface PromptPreviewDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  tabs: PromptTab[];        // 1개면 탭 영역 숨김
  copySuccessMessage?: string;
  onCopy?: () => void;      // 클립보드 쓰기 성공 후에만 호출(계측용, #54). 미지정이면 동작 불변
}

/** 복사 본문 — 성공 시 onSuccess 후 onCopy, 실패 시 onFail만(onCopy 미호출). 단위 테스트용으로 분리(#54) */
export async function copyPrompt(
  text: string,
  write: (t: string) => Promise<void>,
  { onSuccess, onFail, onCopy }: { onSuccess?: () => void; onFail?: () => void; onCopy?: () => void } = {},
): Promise<boolean> {
  try {
    await write(text);
  } catch {
    onFail?.();
    return false;
  }
  onSuccess?.();
  onCopy?.();
  return true;
}

// AI 프롬프트 미리보기 + 복사 공용 다이얼로그
// - tool-menu(AI 평가용 자산 현황)·X-Ray(주식 X-Ray) 공통 사용
// - 탭이 1개면 셀렉터 숨김
export function PromptPreviewDialog({
  open,
  onOpenChange,
  title,
  description,
  tabs,
  copySuccessMessage = "프롬프트가 복사되었습니다.",
  onCopy,
}: PromptPreviewDialogProps) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [copied, setCopied] = useState(false);

  const activeTab = tabs[Math.min(selectedIdx, tabs.length - 1)] ?? tabs[0];
  // 다이얼로그 열려 있는 동안만 프롬프트 생성 (닫혀 있을 땐 비용 0)
  const promptText = useMemo(
    () => (open && activeTab ? activeTab.getPrompt() : ""),
    [open, activeTab],
  );

  const handleCopy = () =>
    copyPrompt(promptText, (t) => navigator.clipboard.writeText(t), {
      onSuccess: () => {
        setCopied(true);
        toast.success(copySuccessMessage);
        setTimeout(() => setCopied(false), 2000);
      },
      onFail: () => toast.error("복사에 실패했습니다."),
      onCopy,
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {tabs.length > 1 && (
          <div className={`flex gap-1 p-1 bg-muted ${SEGMENT_TRACK_DARK} rounded-lg`}>
            {tabs.map((t, i) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedIdx(i)}
                className={`relative flex-1 flex flex-col items-center gap-0.5 px-2 py-1.5 rounded text-sm ${SEGMENT_PRESS} ${
                  i === selectedIdx
                    // 다크 선택 칸 = SEGMENT_ON_DARK 공용 규약(글자 foreground로 대비 ≥4.5) — 라이트는 기존 그대로(#383)
                    ? `bg-background ${SEGMENT_ON_DARK} shadow-sm font-medium text-brand dark:text-foreground`
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <span>{t.label}</span>
                {t.sublabel && (
                  <span className="text-sm opacity-80 hidden sm:block leading-tight text-center">{t.sublabel}</span>
                )}
                {i === selectedIdx && <span aria-hidden className={SEGMENT_UL_DARK} />}
              </button>
            ))}
          </div>
        )}
        <div className="space-y-3 overflow-y-auto flex-1 pr-2">
          <Textarea
            value={promptText}
            readOnly
            className="min-h-[380px] w-full font-mono text-sm resize-none border-0 focus-visible:ring-0"
          />
        </div>
        <DialogFooter className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button
            onClick={handleCopy}
            style={{ backgroundColor: MAIN_PALETTE[0] }}
            className="text-white hover:opacity-90 border-none flex-1 sm:flex-initial"
          >
            {copied ? (
              <>
                <Check className="mr-2 size-4" />
                복사됨
              </>
            ) : (
              <>
                <Copy className="mr-2 size-4" />
                프롬프트 복사
              </>
            )}
          </Button>
          <Button variant="secondary" onClick={() => onOpenChange(false)} className="flex-1 sm:flex-initial">
            닫기
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
