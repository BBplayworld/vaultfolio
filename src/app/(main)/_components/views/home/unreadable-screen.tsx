"use client";

/**
 * #534(5.247) S2 — 저장된 자산을 전부 읽지 못할 때의 전체 화면(읽기 전용). 0건 빈 화면·"자산 등록" 유도 대신 이 화면을 보여 준다.
 * 기존 빈 상태·오류 카드 패턴(제목 + 본문 + 버튼 세로, 가운데 정렬). 주 버튼 = 새로고침(brand), 보조 = 백업 파일에서 불러오기(secondary).
 * 파일 불러오기는 공용 훅(useAssetImport)을 그대로 쓴다 — 교체 전 원문 보관(C5·G5)은 applyImportedPayload가 처리한다.
 */

import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useAssetImport } from "@/hooks/use-asset-import";
import { toast } from "sonner";
import { downloadLocalRaw } from "@/lib/asset/asset-storage";
import { S2_ACTION, S2_BODY, S2_DOWNLOAD, S2_FOOT, S2_SECONDARY, S2_TITLE, S6_DOWNLOAD_FAIL } from "@/lib/asset/storage-copy";

export function UnreadableScreen() {
  const { fileInputRef, isImporting, openFilePicker, handleFileChange } = useAssetImport();
  return (
    <div data-testid="unreadable-screen" className="mx-auto flex w-full max-w-md flex-col items-center gap-5 px-4 py-16 text-center">
      <h1 className="text-xl font-semibold text-foreground text-balance break-keep">{S2_TITLE}</h1>
      <p className="text-base text-muted-foreground text-pretty break-keep">{S2_BODY}</p>
      <div className="flex w-full flex-col gap-2">
        <Button variant="brand" size="lg" className="h-11 w-full" data-testid="unreadable-reload" onClick={() => window.location.reload()}>
          {S2_ACTION}
        </Button>
        <Button variant="secondary" size="lg" className="h-11 w-full" data-testid="unreadable-import" onClick={openFilePicker} disabled={isImporting}>
          {isImporting ? <Loader2 aria-hidden className="mr-2 size-4 motion-safe:animate-spin" /> : null}
          {S2_SECONDARY}
        </Button>
        <Button
          variant="ghost" size="lg" className="h-11 w-full" data-testid="unreadable-download"
          onClick={() => { if (!downloadLocalRaw()) toast.error(S6_DOWNLOAD_FAIL); }}
        >
          {S2_DOWNLOAD}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground text-pretty break-keep">{S2_FOOT}</p>
      <input ref={fileInputRef} type="file" accept="application/json" onChange={handleFileChange} className="hidden" />
    </div>
  );
}
