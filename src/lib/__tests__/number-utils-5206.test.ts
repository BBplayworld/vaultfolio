// 5.206 U9 — 미래 매수일 보유일수 0, `-0원` 표시 제거
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calculateHoldingDays, formatHoldingPeriod, formatCurrency, formatShortCurrency, formatShortCurrencyDecimal } from "@/lib/number-utils";

describe("calculateHoldingDays", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-05T03:00:00Z")); });
  afterEach(() => vi.useRealTimers());
  it("미래 날짜는 0일(절대값으로 양수가 되지 않는다)", () => {
    expect(calculateHoldingDays("2026-12-25")).toBe(0);
    expect(calculateHoldingDays("2027-12-05")).toBe(0);
  });
  it("과거 날짜는 KST 달력 날짜 차(어제 1)", () => {
    expect(calculateHoldingDays("2026-12-04")).toBe(1);
    expect(calculateHoldingDays("2026-11-05")).toBe(30);
  });
});

describe("calculateHoldingDays KST 달력 날짜 차(#450 D)", () => {
  afterEach(() => vi.useRealTimers());
  it.each([
    ["KST 08:00", "2026-12-04T23:00:00Z"],
    ["KST 09:00", "2026-12-05T00:00:00Z"],
    ["KST 23:00", "2026-12-05T14:00:00Z"],
  ])("%s: 오늘 0·어제 1·미래 0", (_l, iso) => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(iso));
    expect(calculateHoldingDays("2026-12-05")).toBe(0);
    expect(calculateHoldingDays("2026-12-04")).toBe(1);
    expect(calculateHoldingDays("2026-12-06")).toBe(0);
  });
  it("formatHoldingPeriod와 일치(어제 1일·오늘 0일)", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-05T12:00:00+09:00"));
    expect(formatHoldingPeriod("2026-12-04")).toBe("1일");
    expect(formatHoldingPeriod("2026-12-05")).toBe("0일");
    expect(calculateHoldingDays("2026-12-04")).toBe(1);
  });
});

describe("-0원 방지", () => {
  it("1원 미만 음수·반올림 0은 부호 없이 0원", () => {
    expect(formatCurrency(-0.4)).toBe("0원");
    expect(formatCurrency(-0)).toBe("0원");
    expect(formatShortCurrency(-0.3)).toBe("0원");
    expect(formatShortCurrencyDecimal(-0.3)).toBe("0원");
  });
  it("실제 음수는 그대로", () => {
    expect(formatCurrency(-1500)).toBe("-1,500원");
    expect(formatShortCurrency(-20000)).toBe("-2만원");
  });
});
