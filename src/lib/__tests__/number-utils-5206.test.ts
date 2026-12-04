// 5.206 U9 — 미래 매수일 보유일수 0, `-0원` 표시 제거
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calculateHoldingDays, formatCurrency, formatShortCurrency, formatShortCurrencyDecimal } from "@/lib/number-utils";

describe("calculateHoldingDays", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-05T03:00:00Z")); });
  afterEach(() => vi.useRealTimers());
  it("미래 날짜는 0일(절대값으로 양수가 되지 않는다)", () => {
    expect(calculateHoldingDays("2026-12-25")).toBe(0);
    expect(calculateHoldingDays("2027-12-05")).toBe(0);
  });
  it("과거 날짜는 기존대로 올림 일수", () => {
    expect(calculateHoldingDays("2026-12-04")).toBe(2);
    expect(calculateHoldingDays("2026-11-05")).toBe(31);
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
