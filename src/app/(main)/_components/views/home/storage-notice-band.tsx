"use client";

/**
 * #534(5.247) 저장 데이터 안내 띠 — S1(일부 자산 보관 중, 닫기 가능·건수가 바뀌면 다시 표시)·S3(동기화 일시 중지).
 * 공통 안내 띠 패턴 재사용(TrialBanner와 같은 rounded-xl bg-card + dark:shadow-xs, 보더리스). 경고색 대신 중립 + brand 아이콘. 신규 색·토큰 0.
 * page.tsx 마지막 return의 AssetPageTabs 위. 문구는 asset/storage-copy.ts(대표 확정본)에서만 가져온다.
 */

import { useMemo, useState } from "react";
import { ShieldCheck, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useAssetData } from "@/contexts/asset-data-context";
import { getAssetReadStatus } from "@/lib/asset/asset-storage";
import { S1_ACTION, S1_CLOSE_LABEL, S1_TITLE, S3_ACTION, S3_BODY, S3_TITLE, s1Body } from "@/lib/asset/storage-copy";
import { useCloudSync } from "@/lib/cloud-sync/cloud-sync-provider";

const reload = () => window.location.reload();

function Band({ testId, title, body, closable, onClose }: { testId: string; title: string; body: string; closable?: boolean; onClose?: () => void }) {
  // 375px: 아이콘+본문 줄 아래에 버튼 줄(본문 폭 확보), sm 이상은 한 줄. X는 우상단 고정
  return (
    <section
      data-testid={testId}
      data-screenshot-hide
      role="status"
      className={`relative flex flex-col gap-2 rounded-xl bg-card p-2.5 pl-3 shadow-xs motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200 sm:flex-row sm:items-center ${closable ? "pr-12" : ""}`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2">
        <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand/15 text-brand">
          <ShieldCheck aria-hidden className="size-4" />
        </span>
        <div className="min-w-0 flex-1 break-keep text-pretty">
          <p className="text-sm font-semibold text-foreground">{title}</p>
          <p className="text-sm text-muted-foreground">{body}</p>
        </div>
      </div>
      <Button variant="brand" size="sm" data-testid={`${testId}-reload`} className="h-10 shrink-0 self-start whitespace-nowrap max-sm:ml-9 sm:self-center" onClick={reload}>
        {testId === "storage-notice-s3" ? S3_ACTION : S1_ACTION}
      </Button>
      {closable && (
        <Button variant="ghost" size="icon" data-testid={`${testId}-close`} aria-label={S1_CLOSE_LABEL} className="absolute right-1 top-1 size-10" onClick={onClose}>
          <X aria-hidden className="size-4" />
        </Button>
      )}
    </section>
  );
}

export function StorageNoticeBand() {
  const { assetData } = useAssetData();
  const cs = useCloudSync();
  // 화면 state(assetData)가 바뀔 때마다(저장·pull) 저장소의 보류 건수를 다시 읽는다
  const pendingCount = useMemo(() => (assetData ? getAssetReadStatus().pendingCount : 0), [assetData]);
  const [closedAt, setClosedAt] = useState<number | null>(null); // 닫은 시점의 건수 — 건수가 바뀌면 다시 표시
  return (
    <>
      {pendingCount > 0 && closedAt !== pendingCount && (
        <Band testId="storage-notice-s1" title={S1_TITLE} body={s1Body(pendingCount)} closable onClose={() => setClosedAt(pendingCount)} />
      )}
      {cs.pausedReason && <Band testId="storage-notice-s3" title={S3_TITLE} body={S3_BODY} />}
    </>
  );
}
