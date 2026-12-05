import { describe, expect, it } from "vitest";
import { weekdayKo } from "../dashboard";

describe("weekdayKo (5.227)", () => {
  it("날짜 문자열 기준 요일 — 시간대와 무관", () => {
    expect(weekdayKo("2026-12-05")).toBe("토");
    expect(weekdayKo("2026-12-06")).toBe("일");
    expect(weekdayKo("2025-12-31")).toBe("수");
    expect(weekdayKo("2026-01-01")).toBe("목");
  });
});
