import { describe, it, expect } from "vitest";
import type { MonthlyAssetSnapshot } from "@/types/asset";
import { monthlyProfitTrend, snapshotProfitAmount, snapshotProfitRate, validTrendCount } from "../performance-dots";

const snap = (month: string, value: number, cost: number | null): MonthlyAssetSnapshot => ({
  month, netAsset: 0, financialAsset: 0,
  breakdown: { realEstate: 0, stocks: value, crypto: 0, cash: 0, loans: 0 },
  ...(cost === null ? {} : { cost: { total: cost, stock: cost, crypto: 0, realEstate: 0 } }),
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
  it("월 금액 = breakdown 합 − cost.total (v5 판독값, 부호 보존)", () => {
    expect(snapshotProfitAmount(snap("2026-05", 1_100_000, 1_000_000))).toBe(100_000);
    expect(snapshotProfitAmount(snap("2026-05", 900_000, 1_000_000))).toBe(-100_000);
    const s = snap("2026-05", 100, 150);
    s.breakdown = { ...s.breakdown!, physical: 60, cash: 10, crypto: 5, realEstate: 20 };
    expect(snapshotProfitAmount(s)).toBe(100 + 60 + 10 + 5 + 20 - 150);
  });
  it("월 금액·월 %는 같은 분자 — 금액 ÷ cost.total = %", () => {
    const x = snap("2026-05", 1_234_567, 1_000_000);
    expect(snapshotProfitAmount(x)! / 1_000_000 * 100).toBeCloseTo(snapshotProfitRate(x)!, 9);
  });
  it("breakdown·cost 없음·cost ≤ 0은 건너뛴다(null)", () => {
    expect(snapshotProfitRate({ month: "2026-01", netAsset: 1, financialAsset: 1 })).toBeNull();
    expect(snapshotProfitRate(snap("2026-01", 100, null))).toBeNull();
    expect(snapshotProfitRate(snap("2026-01", 100, 0))).toBeNull();
    expect(snapshotProfitAmount({ month: "2026-01", netAsset: 1, financialAsset: 1 })).toBeNull();
    expect(snapshotProfitAmount(snap("2026-01", 100, 0))).toBeNull();
  });
  it("확정월만: 이번 달 제외, 직전 12개월 12칸, 연 경계, 없는 달은 null", () => {
    const t = monthlyProfitTrend([snap("2026-12", 120, 100), snap("2026-01", 105, 100), snap("2025-12", 101, 100), snap("2025-11", 1, 100)], "2026-12");
    expect(t).toHaveLength(12);
    expect(t[0].month).toBe("2025-12");
    expect(t[11].month).toBe("2026-11");
    expect(t.find((m) => m.month === "2026-12")).toBeUndefined(); // 이번 달 제외
    expect(t.find((m) => m.month === "2025-11")).toBeUndefined(); // 12개월 밖
    expect(t[0].rate).toBeCloseTo(1);
    expect(t[0].amount).toBe(1);
    expect(t[2].amount).toBeNull();
    expect(t[1].rate).toBeCloseTo(5);
    expect(t[2].rate).toBeNull();
    expect(validTrendCount(t)).toBe(2);
  });
});
