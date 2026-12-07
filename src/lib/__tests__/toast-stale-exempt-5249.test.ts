import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { ARCHIVE_SAVED_TOAST_ID, RESTORE_TOAST_ID, SHARE_UNDO_TOAST_ID, STALE_EXEMPT_TOAST_IDS, SYNC_OVERWRITE_TOAST_ID } from "@/lib/toast-ids";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("5.249 D-1 — stale 토스트 정리 제외", () => {
  it("복원·공유 되돌리기·archive-saved·sync-overwrite id가 제외 목록에 있다", () => {
    for (const id of [RESTORE_TOAST_ID, SHARE_UNDO_TOAST_ID, ARCHIVE_SAVED_TOAST_ID, SYNC_OVERWRITE_TOAST_ID]) expect(STALE_EXEMPT_TOAST_IDS.has(id)).toBe(true);
    expect(STALE_EXEMPT_TOAST_IDS.has("other")).toBe(false); // 기존 stale 정리는 그대로
  });
  it("dismissStaleToasts는 제외 목록 외 토스트만 닫고, 공유 되돌리기 토스트는 고정 id를 쓴다", () => {
    const ctx = read("src/contexts/asset-data-context.tsx");
    expect(ctx).toContain("id === undefined || !STALE_EXEMPT_TOAST_IDS.has(id)");
    expect(ctx).toContain("id: SHARE_UNDO_TOAST_ID");
  });
  it("id 상수는 한 곳에서 정의하고 원 모듈은 재사용한다", () => {
    expect(read("src/hooks/use-restore-apply.ts")).toContain('from "@/lib/toast-ids"');
    expect(read("src/app/(main)/_components/header-menu/restore-entry-host.tsx")).toContain('from "@/lib/toast-ids"');
  });
});
