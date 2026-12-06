// 자산 업데이트 첫 화면(5.238 2단계) — 행 순서·맞춘 날 상태·환율 줄. 순수 계산(저장·서버 0).
// '맞춘 날'은 기존 메타(`secretasset_asset_refresh.categories`)를 읽기만 한다 — 값은 기기 로컬.

import { kstTodayString } from "@/lib/asset/import-inherit";
import type { RefreshCategory } from "@/lib/asset/asset-refresh-status";

export type UpdateRowType = "stock" | "crypto" | "cash" | "loan" | "realEstate" | "physical";
/** 행 순서 고정(정렬 없음) — 시드·날짜와 무관하게 같은 위치 */
export const UPDATE_ROW_ORDER: UpdateRowType[] = ["stock", "crypto", "cash", "loan", "realEstate", "physical"];
export type UpdateCounts = Record<UpdateRowType, number>;

/** 홈 팁·결산과 같은 기준(asset-refresh-status NUDGE_AFTER_DAYS) */
export const STALE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface RefreshStatus {
  kind: "today" | "days" | "none";
  days: number | null;
  stale: boolean;
  label: string;
}

export function refreshStatus(iso: string | null, nowMs: number): RefreshStatus {
  const t = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(t)) return { kind: "none", days: null, stale: true, label: "맞춘 기록 없음" };
  if (t >= nowMs || kstTodayString(t) === kstTodayString(nowMs)) return { kind: "today", days: 0, stale: false, label: "오늘 맞춤" };
  const days = Math.max(1, Math.floor((nowMs - t) / DAY_MS));
  return { kind: "days", days, stale: days >= STALE_DAYS, label: `${days}일 전 맞춤` };
}

export interface UpdateRow {
  type: UpdateRowType;
  /** 부동산·실물은 null(날짜 없음) */
  status: RefreshStatus | null;
  sub: string;
  stale: boolean;
}

const isRefresh = (t: UpdateRowType): t is RefreshCategory => t === "stock" || t === "crypto" || t === "cash" || t === "loan";

/** 보유한 자산군만, 고정 순서 */
export function buildUpdateRows(counts: UpdateCounts, lastOf: (c: RefreshCategory) => string | null, nowMs: number): UpdateRow[] {
  return UPDATE_ROW_ORDER.filter((t) => counts[t] > 0).map((type) => {
    if (!isRefresh(type)) return { type, status: null, sub: "평가액 고치기", stale: false };
    const status = refreshStatus(lastOf(type), nowMs);
    return { type, status, sub: status.label, stale: status.stale };
  });
}

/** '새로 추가' 칩 대상 — 미보유 자산군(같은 순서) */
export function missingAddTypes(counts: UpdateCounts): UpdateRowType[] {
  return UPDATE_ROW_ORDER.filter((t) => counts[t] === 0);
}

/** 적용 환율 1줄 — 기준일은 MM/DD */
export function fxLine(rates: { USD: number; JPY: number }, date?: string): string {
  const m = date ? /^\d{4}-(\d{2})-(\d{2})/.exec(date) : null;
  const base = `적용 환율 · USD ${rates.USD.toLocaleString()}원 · JPY(100¥) ${rates.JPY.toLocaleString()}원`;
  return date ? `${base} · ${m ? `${m[1]}/${m[2]}` : date} 기준` : base;
}
