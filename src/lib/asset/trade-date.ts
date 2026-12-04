// 스크린샷 체결일 보정(5.206) — 실존하는 달력 날짜만 인정하고, 미래 날짜는 오늘로 맞춘다.

/** YYYY-MM-DD가 실제 달력에 있는 날짜인가(2026-13-45·2026-02-30 거부) */
export function isRealCalendarDate(v: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, mo, 0)).getUTCDate();
}

/**
 * 체결일 연도 보정: YYYY-MM-DD면 그대로(달력에 없거나 오늘 이후면 today), 연도 없는 MM-DD/MM/DD면 올해 적용(오늘보다 미래면 작년),
 * 빈값·해석 불가는 today. today는 KST 오늘 YYYY-MM-DD.
 */
export function normalizeTradeDate(raw: string | undefined, today: string): string {
  if (!raw) return today;
  const s = raw.trim();
  const full = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (full) {
    const [, y, m, d] = full;
    const iso = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
    if (!isRealCalendarDate(iso)) return today;
    return iso > today ? today : iso;
  }
  const md = s.match(/^(\d{1,2})[-/](\d{1,2})$/);
  if (md) {
    const [, m, d] = md;
    const mm = m.padStart(2, "0");
    const dd = d.padStart(2, "0");
    const thisYear = Number(today.slice(0, 4));
    let candidate = `${thisYear}-${mm}-${dd}`;
    if (candidate > today) candidate = `${thisYear - 1}-${mm}-${dd}`;
    // 달력에 없는 월·일(13-45, 윤년 아닌 해의 02-29)은 해석 불가
    return isRealCalendarDate(candidate) ? candidate : today;
  }
  return today;
}
