"use client";

import { APP_CONFIG } from "@/config";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Info } from "lucide-react";
import React, { useState, useEffect } from "react";
import { track } from "@/lib/analytics/ga";
import { APP_GUIDE_SECURITY_DESC } from "@/config/security-copy";
import { SecurityFactList } from "@/app/(main)/_components/layout/ui/security-fact-list";

export function AppGuideContent() {
  // 보안 사실 4줄 — 웰컴 보안 상세와 같은 SECURITY_FACTS(5.197 #408)
  return <SecurityFactList testId="app-guide-security-list" className="mt-2 space-y-3" />;
}

export function AppGuide() {
  // 평소에는 숨김. 메뉴-앱가이드 클릭(trigger-restore-guide) 시 중앙 모달로 표시.
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const restore = () => {
      track("feature_use", { category: "app_guide", method: "open" });
      setOpen(true);
    };
    const dismiss = () => setOpen(false);
    window.addEventListener("trigger-restore-guide", restore);
    window.addEventListener("trigger-dismiss-guide", dismiss);
    return () => {
      window.removeEventListener("trigger-restore-guide", restore);
      window.removeEventListener("trigger-dismiss-guide", dismiss);
    };
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-3xl max-h-[85vh] overflow-y-auto touch-pan-y">
        <DialogHeader className="text-left">
          <DialogTitle className="flex items-center gap-2 font-bold text-primary tracking-tight pr-8 text-balance">
            <Info className="size-5 shrink-0" />
            {APP_CONFIG.name} 보안 가이드 - 내 자산은 오직 나만 볼 수 있게
          </DialogTitle>
          <DialogDescription className="text-sm leading-relaxed text-left text-pretty break-keep">
            시크릿에셋은 데이터 프라이버시를 최우선으로 생각합니다. {APP_GUIDE_SECURITY_DESC}
          </DialogDescription>
        </DialogHeader>
        <AppGuideContent />
      </DialogContent>
    </Dialog>
  );
}
