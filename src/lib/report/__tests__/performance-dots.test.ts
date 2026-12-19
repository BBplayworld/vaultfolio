import { describe, it, expect } from "vitest";
import type { MonthlyAssetSnapshot } from "@/types/asset";
import { boardDots, chooseDotStep, dotCount, dotLabel, meterDots, monthlyProfitTrend, snapshotProfitRate, trendDots, trendScale, validTrendCount } from "../performance-dots";

const snap = (month: string, value: number, cost: number | null): MonthlyAssetSnapshot => ({
  month, netAsset: 0, financialAsset: 0,
  breakdown: { realEstate: 0, stocks: value, crypto: 0, cash: 0, loans: 0 },
  ...(cost === null ? {} : { cost: { total: cost, stock: cost, crypto: 0, realEstate: 0 } }),
});

describe("점 수·눈금 k (5.268)", () => {
  it("0%는 점 없음, 0이 아니면 최소 1점, 100점에서 멈춤", () => {
    expect(dotCount(0, 1)).toBe(0);
    expect(dotCount(0.2, 5)).toBe(1);
    expect(dotCount(6.7, 1)).toBe(7);
    expect(dotCount(-8.4, 1)).toBe(8);
    expect(dotCount(900, 5)).toBe(100);
  });
  it("k는 결과 점이 100개 이하인 가장 작은 값 — 100%·200%·500% 경계", () => {
    expect(chooseDotStep([6.7, 18]).k).toBe(1);
    expect(chooseDotStep([100]).k).toBe(1);
    expect(chooseDotStep([142]).k).toBe(2);
    expect(chooseDotStep([200]).k).toBe(2);
    expect(chooseDotStep([201]).k).toBe(5);
    expect(chooseDotStep([500])).toEqual({ k: 5, over: false });
    expect(chooseDotStep([600])).toEqual({ k: 5, over: true });
    expect(chooseDotStep([-10, 0]).k).toBe(1);
  });
  it("모든 자산 판: 남긴 돈 7점·이자 2점·넣은 돈 100점(k=1)", () => {
    expect(boardDots(6.7, 8.7, 2, 1)).toEqual({ k: 1, base: 100, lit: 7, off: 2, ring: 0 });
  });
  it("k=2면 넣은 돈 50점, k=5면 20점 — 같은 값이 점 수로 줄어든다", () => {
    expect(boardDots(142, 150, 8, 2)).toMatchObject({ base: 50, lit: 71, off: 4 });
    expect(boardDots(300, 310, 0, 5)).toMatchObject({ base: 20, lit: 60, off: 0 });
  });
  it("손실: 빈 원이 넣은 돈 점 끝을 교체(판 크기 불변), 결과 점·이자 점 없음", () => {
    expect(boardDots(-8.4, 2, 10, 1)).toEqual({ k: 1, base: 100, lit: 0, off: 0, ring: 8 });
  });
  it("이자 점은 평가손익 > 0일 때만, 이자가 평가이익보다 크면 평가이익까지만", () => {
    expect(boardDots(0.5, 0, 0, 1).off).toBe(0);
    expect(boardDots(3, 5, 0, 1).off).toBe(0);
    expect(boardDots(3, 5, 2, 1).off).toBe(2);
  });
  it("0%는 점 없음", () => {
    expect(boardDots(0, 0, 0, 1)).toEqual({ k: 1, base: 100, lit: 0, off: 0, ring: 0 });
    expect(boardDots(null, 0, 0, 1).lit).toBe(0);
  });
  it("점 수 라벨", () => {
    expect(dotLabel(7, 1)).toBe("+7점");
    expect(dotLabel(8, -1)).toBe("−8점");
    expect(dotLabel(0, 1)).toBe("0점");
  });
});

describe("월 결산 추이 값 (5.268, 읽기 전용)", () => {
  it("평가손익률 = (breakdown 합 − cost.total) ÷ cost.total", () => {
    expect(snapshotProfitRate(snap("2026-05", 110, 100))).toBeCloseTo(10);
    expect(snapshotProfitRate(snap("2026-05", 90, 100))).toBeCloseTo(-10);
  });
  it("실물(physical)은 없으면 0으로 읽는다", () => {
    const s = snap("2026-05", 100, 150);
    s.breakdown = { ...s.breakdown!, physical: 60 };
    expect(snapshotProfitRate(s)).toBeCloseTo(6.6667, 3);
  });
  it("breakdown·cost 없음·cost ≤ 0은 건너뛴다(null)", () => {
    expect(snapshotProfitRate({ month: "2026-01", netAsset: 1, financialAsset: 1 })).toBeNull();
    expect(snapshotProfitRate(snap("2026-01", 100, null))).toBeNull();
    expect(snapshotProfitRate(snap("2026-01", 100, 0))).toBeNull();
  });
  it("확정월만: 이번 달 제외, 직전 12개월 12칸, 연 경계, 없는 달은 null", () => {
    const t = monthlyProfitTrend([snap("2026-12", 120, 100), snap("2026-01", 105, 100), snap("2025-12", 101, 100), snap("2025-11", 1, 100)], "2026-12");
    expect(t).toHaveLength(12);
    expect(t[0].month).toBe("2025-12");
    expect(t[11].month).toBe("2026-11");
    expect(t.find((m) => m.month === "2026-12")).toBeUndefined(); // 이번 달 제외
    expect(t.find((m) => m.month === "2025-11")).toBeUndefined(); // 12개월 밖
    expect(t[0].rate).toBeCloseTo(1);
    expect(t[1].rate).toBeCloseTo(5);
    expect(t[2].rate).toBeNull();
    expect(validTrendCount(t)).toBe(2);
  });
});

describe("점자 추이 절대 눈금 (5.268)", () => {
  it("위+아래 행 합 ≤ 6인 가장 작은 d", () => {
    expect(trendScale([1.2, 8.6, 3])).toEqual({ d: 2, up: 5, down: 0 });
    const s = trendScale([8, -4, 2]);
    expect(s.up + s.down).toBeLessThanOrEqual(6);
    expect(s.down).toBeGreaterThanOrEqual(1);
  });
  it("같은 d에서 +2%와 +8%는 점 수가 다르다(상대 4등분이 아님)", () => {
    const s = trendScale([2, 8]);
    expect(trendDots(8, s).n).toBeGreaterThan(trendDots(2, s).n);
  });
  it("0%는 점 없음, 0이 아니면 최소 1점, 방향 행 수를 넘지 않는다", () => {
    const s = trendScale([0.1, 30, -3]);
    expect(trendDots(0, s)).toEqual({ dir: "zero", n: 0 });
    expect(trendDots(0.1, s).n).toBe(1);
    expect(trendDots(30, s).n).toBeLessThanOrEqual(s.up);
    expect(trendDots(-3, s)).toMatchObject({ dir: "down" });
  });
  it("전부 0이어도 눈금이 깨지지 않는다", () => {
    expect(trendScale([0, 0, 0]).up).toBeGreaterThanOrEqual(1);
  });
});

describe("5축 점 미터 (5.268)", () => {
  it("켜진 점 수 = 점수 × 2, 측정불가는 0", () => {
    expect(meterDots(3.5)).toBe(7);
    expect(meterDots(5)).toBe(10);
    expect(meterDots(0)).toBe(0);
    expect(meterDots(null)).toBe(0);
  });
});
