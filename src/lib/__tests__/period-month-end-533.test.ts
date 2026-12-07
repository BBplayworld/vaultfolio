// 5.246 #533 P3 — formatPeriodBetween 월말 시작일 경계(일수가 음수로 사라지던 결함)
import { describe, expect, it } from "vitest";
import { formatPeriodBetween } from "../number-utils";

const d = (y: number, m: number, day: number) => new Date(y, m - 1, day);

describe("월말 시작일", () => {
  it.each([
    [d(2026, 1, 31), d(2026, 3, 1), "1개월 1일"],
    [d(2026, 1, 31), d(2026, 3, 2), "1개월 2일"],
    [d(2026, 1, 31), d(2026, 3, 3), "1개월 3일"],
    [d(2026, 1, 31), d(2026, 2, 28), "28일"],
    [d(2026, 1, 31), d(2026, 3, 31), "2개월"],
    [d(2026, 3, 31), d(2026, 5, 1), "1개월 1일"],
  ])("%s → %s = %s", (from, to, expected) => {
    expect(formatPeriodBetween(from, to)).toBe(expected);
  });
  it("월말이 아닌 기존 경우는 그대로", () => {
    expect(formatPeriodBetween(d(2026, 1, 15), d(2026, 3, 20))).toBe("2개월 5일");
    expect(formatPeriodBetween(d(2025, 1, 31), d(2026, 1, 31))).toBe("1년");
    expect(formatPeriodBetween(d(2026, 3, 5), d(2026, 3, 5))).toBe("0일");
  });
  it("어떤 입력에서도 음수·누락 없이 일수가 0 이상", () => {
    for (let m = 1; m <= 12; m++) for (let day = 28; day <= 31; day++) {
      const from = d(2026, m, day);
      if (from.getMonth() !== m - 1) continue;
      for (let k = 1; k <= 70; k++) {
        const to = new Date(from.getTime() + k * 86400000);
        expect(formatPeriodBetween(from, to)).not.toMatch(/-/);
        expect(formatPeriodBetween(from, to)).not.toBe("");
      }
    }
  });
});
