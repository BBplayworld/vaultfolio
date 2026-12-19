// 투입 대비 성과 점 그래픽 계산(5.268 #595) — 순수 함수. 화면(dot-viz.tsx)은 이 값만 그린다.
// 저장·서버 접근 0. 입력은 이미 계산된 요약 값과 월 결산 스냅샷(읽기 전용).
import type { MonthlyAssetSnapshot } from "@/types/asset";

/** 점 1개 = 넣은 돈의 k% — 결과 점이 100개 이하가 되는 가장 작은 값 */
export const DOT_STEPS = [1, 2, 5] as const;
export type DotStep = (typeof DOT_STEPS)[number];
export const DOT_CAP = 100;

/** 퍼센트 → 점 수. 0은 점 없음, 0이 아니면 최소 1점, 100점에서 멈춘다 */
export function dotCount(pct: number, k: number): number {
  const a = Math.abs(pct);
  if (!Number.isFinite(a) || a < 0.05) return 0;
  return Math.min(DOT_CAP, Math.max(1, Math.round(a / k)));
}

/** 눈금 k — 카드 안 판·띠의 평가이익률(%) 중 가장 큰 값 기준. 500%를 넘으면 k=5로 두고 over=true */
export function chooseDotStep(ratesPct: readonly number[]): { k: DotStep; over: boolean } {
  const max = Math.max(0, ...ratesPct.filter((r) => Number.isFinite(r)));
  for (const k of DOT_STEPS) if (Math.round(max / k) <= DOT_CAP) return { k, over: false };
  return { k: 5, over: true };
}

export interface BoardDots {
  k: number;
  /** 바탕(넣은 돈) 점 수 = 100/k */
  base: number;
  /** 남긴 돈(이익) 점 수 */
  lit: number;
  /** 이자 점 수 — 평가이익이 있고 순이익이 0 이상일 때만 */
  off: number;
  /** 손실 빈 원 수(넣은 돈 점 끝에서부터 교체) */
  ring: number;
}

/** 모든 자산 판 점 수. profitPct = 평가손익률(이자 전), interestPct = 연간 이자/넣은 돈, netPct = 이자 낸 뒤 남긴 돈률 */
export function boardDots(netPct: number | null, profitPct: number, interestPct: number, k: number): BoardDots {
  const base = Math.round(100 / k);
  const n = netPct ?? 0;
  if (n < 0 && dotCount(n, k) > 0) return { k, base, lit: 0, off: 0, ring: Math.min(base, dotCount(n, k)) };
  const lit = n > 0 ? dotCount(n, k) : 0;
  const off = n >= 0 && profitPct > 0 && interestPct > 0 ? dotCount(Math.min(interestPct, profitPct), k) : 0;
  return { k, base, lit, off, ring: 0 };
}

/** 점 수 → `+7점`·`−8점` (0이면 `0점`) */
export function dotLabel(count: number, sign: 1 | -1 | 0): string {
  if (count === 0 || sign === 0) return "0점";
  return `${sign > 0 ? "+" : "−"}${count}점`;
}

export interface TrendMonth {
  /** YYYY-MM */
  month: string;
  /** 유효하지 않은 달(필드 없음·cost ≤ 0)은 null — 점도 선도 그리지 않는다 */
  rate: number | null;
}

const addMonths = (ym: string, delta: number): string => {
  const [y, m] = ym.split("-").map(Number);
  const t = y * 12 + (m - 1) + delta;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
};

/** 월 결산 스냅샷 1건의 평가손익률(이자 전, %) — (평가 합 − cost.total) ÷ cost.total. 필드가 없거나 cost ≤ 0이면 null */
export function snapshotProfitRate(s: MonthlyAssetSnapshot): number | null {
  const b = s.breakdown;
  const c = s.cost;
  if (!b || !c || !(c.total > 0)) return null;
  const value = b.realEstate + (b.physical ?? 0) + b.stocks + b.crypto + b.cash;
  const rate = ((value - c.total) / c.total) * 100;
  return Number.isFinite(rate) ? rate : null;
}

/** 확정월(이번 달 제외) 최근 12개월 — 오래된 달 → 최근 달 순서, 항상 12칸(없는 달은 rate null) */
export function monthlyProfitTrend(snapshots: readonly MonthlyAssetSnapshot[], currentMonth: string): TrendMonth[] {
  const byMonth = new Map(snapshots.map((s) => [s.month, s]));
  const out: TrendMonth[] = [];
  for (let i = 12; i >= 1; i--) {
    const month = addMonths(currentMonth, -i);
    const s = byMonth.get(month);
    out.push({ month, rate: s ? snapshotProfitRate(s) : null });
  }
  return out;
}

/** 추이를 그릴 만한가 — 유효 월 3개 이상 */
export const TREND_MIN_MONTHS = 3;
export const validTrendCount = (t: readonly TrendMonth[]): number => t.filter((m) => m.rate !== null).length;

const TREND_STEPS = [0.5, 1, 2, 5, 10, 20, 50, 100] as const;
export const TREND_MAX_ROWS = 6;

export interface TrendScale {
  /** 점 1개 = d%p */
  d: number;
  /** 기준선 위(이익)·아래(손실) 행 수 */
  up: number;
  down: number;
}

/** 절대 눈금 — ceil(최대 이익/d) + ceil(최대 손실/d) ≤ 6을 만족하는 가장 작은 d */
export function trendScale(rates: readonly number[]): TrendScale {
  const maxUp = Math.max(0, ...rates);
  const maxDown = Math.max(0, ...rates.map((r) => -r));
  for (const d of TREND_STEPS) {
    const up = Math.ceil(maxUp / d);
    const down = Math.ceil(maxDown / d);
    if (up + down <= TREND_MAX_ROWS) return { d, up: up === 0 && down === 0 ? 1 : up, down };
  }
  const d = TREND_STEPS[TREND_STEPS.length - 1];
  return { d, up: maxUp > 0 ? Math.min(TREND_MAX_ROWS - (maxDown > 0 ? 1 : 0), Math.ceil(maxUp / d)) : 0, down: maxDown > 0 ? 1 : 0 };
}

/** 한 달의 점 수 — round(|값|/d), 0이 아니면 최소 1, 해당 방향 행 수를 넘지 않는다 */
export function trendDots(rate: number, scale: TrendScale): { dir: "up" | "down" | "zero"; n: number } {
  if (Math.abs(rate) < 0.05) return { dir: "zero", n: 0 };
  const n = Math.max(1, Math.round(Math.abs(rate) / scale.d));
  return rate > 0 ? { dir: "up", n: Math.min(n, scale.up) } : { dir: "down", n: Math.min(n, scale.down) };
}

/** 5축 점수(0.5 단위, 5점 만점) → 켜진 점 수(10점 만점) */
export const meterDots = (score: number | null): number => (score === null ? 0 : Math.max(0, Math.min(10, Math.round(score * 2))));
