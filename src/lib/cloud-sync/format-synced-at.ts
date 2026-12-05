// '마지막 동기화' 표시 글자(5.234) — `오늘 15:12` / `어제 15:12` / `12/3 15:12`(해가 다르면 `2025/12/3 15:12`).
// 오늘·어제는 경과 시간이 아니라 KST 달력일 차이로 판정한다(backup-status와 같은 원칙). 표시만 하며 저장 형식은 그대로.
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function formatSyncedAt(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return "-";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "-";
  const k = new Date(t + KST_OFFSET_MS); // UTC getter로 읽으면 KST 값
  const n = new Date(now + KST_OFFSET_MS);
  const dayOf = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const days = Math.round((dayOf(n) - dayOf(k)) / DAY_MS);
  const hm = `${String(k.getUTCHours()).padStart(2, "0")}:${String(k.getUTCMinutes()).padStart(2, "0")}`;
  if (days === 0) return `오늘 ${hm}`;
  if (days === 1) return `어제 ${hm}`;
  const md = `${k.getUTCMonth() + 1}/${k.getUTCDate()}`;
  return `${k.getUTCFullYear() === n.getUTCFullYear() ? md : `${k.getUTCFullYear()}/${md}`} ${hm}`;
}
