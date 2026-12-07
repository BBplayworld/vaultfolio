import { toast } from "sonner";

// 오래 유지돼야 하는 토스트 id 모음 — dismissStaleToasts가 닫지 않는다(5.249 D-1)
export const RESTORE_TOAST_ID = "restore-done";
export const ARCHIVE_SAVED_TOAST_ID = "archive-saved";
export const SHARE_UNDO_TOAST_ID = "share-loaded";
export const SYNC_OVERWRITE_TOAST_ID = "sync-overwrite";
// stale 정리에서 제외할 id (사양상 노출 시간이 정해진 토스트)
export const STALE_EXEMPT_TOAST_IDS: ReadonlySet<string | number> = new Set([SYNC_OVERWRITE_TOAST_ID, RESTORE_TOAST_ID, ARCHIVE_SAVED_TOAST_ID, SHARE_UNDO_TOAST_ID]);
/** 액션 버튼([되돌리기]·[보기]·[확인하기])이 달린 위 토스트가 지금 떠 있는가 — 떠 있으면 뒤따르는 시세 갱신을 silent로 불러 결과 토스트가 버튼을 덮지 않게 한다(#546) */
export const hasActionToast = (): boolean => toast.getToasts().some((t) => STALE_EXEMPT_TOAST_IDS.has(t.id));
