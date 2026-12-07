// 5.210 #450 A — 미래 매입일 보유기간 0일, 오늘·과거 출력 불변
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatHoldingPeriod } from "@/lib/number-utils";

describe("formatHoldingPeriod (시계 2026-12-05 고정)", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-05T03:00:00Z")); });
  afterEach(() => vi.useRealTimers());
  it("미래 매입일은 0일", () => {
    expect(formatHoldingPeriod("2027-03-01")).toBe("0일");
    expect(formatHoldingPeriod("2026-12-06")).toBe("0일");
    expect(formatHoldingPeriod("2027-12-05")).toBe("0일");
  });
  it("오늘·과거는 기존 출력 그대로", () => {
    expect(formatHoldingPeriod("2026-12-05")).toBe("0일");
    expect(formatHoldingPeriod("2025-12-05")).toBe("1년");
    expect(formatHoldingPeriod("2026-01-31")).toBe("10개월 5일"); // 5.246 월말 보정: 1/31+10개월=11/30(말일) → 12/5는 5일 후
  });
});
