// 기간 필터·성적표 창 공용 KST 날짜 계산(5.214). `new Date().setMonth()`의 월말 오버플로(3/31 -1개월 → 3/3)와
// `toISOString()`의 UTC 날짜(KST 0~9시 하루 밀림)를 함께 막는다. 순수 함수 — now 주입으로 시계 고정 테스트.
import { kstTodayString } from "./import-inherit";

export type PeriodPreset = "1m" | "3m" | "1y" | "all";

const MONTHS_OF: Record<Exclude<PeriodPreset, "all">, number> = { "1m": 1, "3m": 3, "1y": 12 };

/** KST 오늘 기준 N개월 전(YYYY-MM-DD). 해당 월 말일을 넘으면 말일로 맞춘다(3/31 1개월 → 2/28) */
export function kstMonthsAgo(months: number, now: number = Date.now()): string {
  const [y, m, d] = kstTodayString(now).split("-").map(Number);
  const idx = y * 12 + (m - 1) - months;
  const ty = Math.floor(idx / 12);
  const tm = idx - ty * 12 + 1;
  const lastDay = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  return `${ty}-${String(tm).padStart(2, "0")}-${String(Math.min(d, lastDay)).padStart(2, "0")}`;
}

/** 거래 내역 기간 필터 시작일. `all`은 0000-01-01 */
export function periodPresetFrom(preset: PeriodPreset, now: number = Date.now()): string {
  if (preset === "all") return "0000-01-01";
  return kstMonthsAgo(MONTHS_OF[preset], now);
}

/** 오늘 달 포함 최근 N개월 창의 시작 월(YYYY-MM) */
export function kstWindowStartMonth(windowMonths: number, now: number = Date.now()): string {
  return kstMonthsAgo(windowMonths - 1, now).slice(0, 7);
}

/** PNG 저장 파일명. variant 없으면 `secretasset-{KST 오늘}.png` */
export function pngFileName(variant?: string, now: number = Date.now()): string {
  return `secretasset-${variant ? `${variant}-` : ""}${kstTodayString(now)}.png`;
}
