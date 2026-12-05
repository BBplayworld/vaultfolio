import { describe, it, expect } from "vitest";
import { isValidFxRate, isValidExchangeResponse } from "../finance/fx-guard";

describe("fx-guard (#476)", () => {
  it("유효 환율: 유한 양수만", () => {
    expect(isValidFxRate(1380.5)).toBe(true);
    for (const v of [undefined, null, "1380", NaN, Infinity, 0, -1]) expect(isValidFxRate(v)).toBe(false);
  });
  it("정상 응답", () => {
    expect(isValidExchangeResponse(true, { USD: 1400, JPY: 9 })).toBe(true);
  });
  it("비정상 응답은 모두 거부", () => {
    expect(isValidExchangeResponse(true, {})).toBe(false);
    expect(isValidExchangeResponse(true, { error: "x" })).toBe(false);
    expect(isValidExchangeResponse(false, { USD: 1400 })).toBe(false);
    expect(isValidExchangeResponse(true, { USD: "1400" })).toBe(false);
    expect(isValidExchangeResponse(true, { USD: NaN })).toBe(false);
    expect(isValidExchangeResponse(true, { USD: 0 })).toBe(false);
    expect(isValidExchangeResponse(true, null)).toBe(false);
  });
});
