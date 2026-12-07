// 오래 유지돼야 하는 토스트 id 모음 — dismissStaleToasts가 닫지 않는다(5.249 D-1)
export const RESTORE_TOAST_ID = "restore-done";
export const ARCHIVE_SAVED_TOAST_ID = "archive-saved";
export const SHARE_UNDO_TOAST_ID = "share-loaded";
export const SYNC_OVERWRITE_TOAST_ID = "sync-overwrite";
// stale 정리에서 제외할 id (사양상 노출 시간이 정해진 토스트)
export const STALE_EXEMPT_TOAST_IDS: ReadonlySet<string | number> = new Set([SYNC_OVERWRITE_TOAST_ID, RESTORE_TOAST_ID, ARCHIVE_SAVED_TOAST_ID, SHARE_UNDO_TOAST_ID]);
