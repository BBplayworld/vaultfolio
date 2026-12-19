// 월 결산 추이 값(5.268 #595) — 월 결산 스냅샷에서 모든 자산 평가손익(이자 전)의 금액·률을 읽는다. 순수 함수·읽기 전용·저장 접근 0.
// (파일명은 1차 점 그래픽 때 붙은 이름 — v5에서 점 계산은 삭제하고 월 값 정의만 남겼다)
import type { MonthlyAssetSnapshot } from "@/types/asset";

export interface TrendMonth {
  /** YYYY-MM */
  month: string;
  /** 평가손익률(이자 전, %) — 유효하지 않은 달(필드 없음·cost ≤ 0)은 null */
  rate: number | null;
  /** 평가손익 금액(원) = breakdown 합 − cost.total — rate와 같은 달에만 있다 */
  amount: number | null;
}

const addMonths = (ym: string, delta: number): string => {
  const [y, m] = ym.split("-").map(Number);
  const t = y * 12 + (m - 1) + delta;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
};

/** 월 결산 스냅샷 1건의 평가손익 금액 — breakdown 합 − cost.total. 필드가 없거나 cost ≤ 0이면 null */
export function snapshotProfitAmount(s: MonthlyAssetSnapshot): number | null {
  const b = s.breakdown;
  const c = s.cost;
  if (!b || !c || !(c.total > 0)) return null;
  const value = b.realEstate + (b.physical ?? 0) + b.stocks + b.crypto + b.cash;
  const amount = value - c.total;
  return Number.isFinite(amount) ? amount : null;
}

/** 월 결산 스냅샷 1건의 평가손익률(이자 전, %) — (평가 합 − cost.total) ÷ cost.total */
export function snapshotProfitRate(s: MonthlyAssetSnapshot): number | null {
  const amount = snapshotProfitAmount(s);
  if (amount === null) return null;
  const rate = (amount / s.cost!.total) * 100;
  return Number.isFinite(rate) ? rate : null;
}

/** 확정월(이번 달 제외) 최근 12개월 — 오래된 달 → 최근 달 순서, 항상 12칸(없는 달은 rate·amount null) */
export function monthlyProfitTrend(snapshots: readonly MonthlyAssetSnapshot[], currentMonth: string): TrendMonth[] {
  const byMonth = new Map(snapshots.map((s) => [s.month, s]));
  const out: TrendMonth[] = [];
  for (let i = 12; i >= 1; i--) {
    const month = addMonths(currentMonth, -i);
    const s = byMonth.get(month);
    out.push({ month, rate: s ? snapshotProfitRate(s) : null, amount: s ? snapshotProfitAmount(s) : null });
  }
  return out;
}

/** 추이를 그릴 만한가 — 유효 월 3개 이상 */
export const TREND_MIN_MONTHS = 3;
export const validTrendCount = (t: readonly TrendMonth[]): number => t.filter((m) => m.rate !== null).length;
