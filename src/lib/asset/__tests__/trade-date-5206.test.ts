// 5.206 U10 — 스크린샷 체결일 검증: 달력에 없는 날짜 거부, 미래 날짜 보정
import { describe, expect, it } from "vitest";
import { isRealCalendarDate, normalizeTradeDate } from "@/lib/asset/trade-date";
import { isValidNewPurchaseDate } from "@/lib/asset/import-inherit";

const TODAY = "2026-12-05";

describe("isRealCalendarDate", () => {
  it("실존 날짜만 true", () => {
    expect(isRealCalendarDate("2026-12-05")).toBe(true);
    expect(isRealCalendarDate("2024-02-29")).toBe(true);
    expect(isRealCalendarDate("2026-13-45")).toBe(false);
    expect(isRealCalendarDate("2026-02-30")).toBe(false);
    expect(isRealCalendarDate("2025-02-29")).toBe(false);
    expect(isRealCalendarDate("2026-00-10")).toBe(false);
    expect(isRealCalendarDate("2026-04-31")).toBe(false);
    expect(isRealCalendarDate("2026-1-5")).toBe(false);
  });
});

describe("normalizeTradeDate", () => {
  it("정상 날짜는 그대로, 한 자리 월·일은 0 채움", () => {
    expect(normalizeTradeDate("2026-11-20", TODAY)).toBe("2026-11-20");
    expect(normalizeTradeDate("2026/1/5", TODAY)).toBe("2026-01-05");
  });
  it("달력에 없는 날짜(2026-13-45)는 오늘", () => {
    expect(normalizeTradeDate("2026-13-45", TODAY)).toBe(TODAY);
    expect(normalizeTradeDate("13-45", TODAY)).toBe(TODAY);
  });
  it("미래 날짜는 오늘로 보정", () => {
    expect(normalizeTradeDate("2027-01-10", TODAY)).toBe(TODAY);
    expect(normalizeTradeDate("2026-12-06", TODAY)).toBe(TODAY);
  });
  it("연도 없는 MM-DD: 올해, 미래면 작년, 윤일 없는 해의 02-29는 오늘", () => {
    expect(normalizeTradeDate("11-20", TODAY)).toBe("2026-11-20");
    expect(normalizeTradeDate("12-25", TODAY)).toBe("2025-12-25");
    expect(normalizeTradeDate("02-29", TODAY)).toBe(TODAY);
  });
  it("빈값·해석 불가는 오늘", () => {
    expect(normalizeTradeDate(undefined, TODAY)).toBe(TODAY);
    expect(normalizeTradeDate("어제", TODAY)).toBe(TODAY);
  });
});

describe("isValidNewPurchaseDate — 달력 검증", () => {
  it("형식은 맞아도 달력에 없으면 불가", () => {
    expect(isValidNewPurchaseDate("2026-13-45", TODAY)).toBe(false);
    expect(isValidNewPurchaseDate("2026-11-31", TODAY)).toBe(false);
    expect(isValidNewPurchaseDate("2026-12-05", TODAY)).toBe(true);
    expect(isValidNewPurchaseDate("2026-12-06", TODAY)).toBe(false);
  });
});
