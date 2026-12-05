import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { FUTURE_DATE_MESSAGE, isBeyondEntryMax, kstTodayString, maxEntryDate } from "@/lib/asset/import-inherit";

describe("미래 매입일 차단(#492) — KST 경계", () => {
  const today = "2026-12-05";
  it("오늘 허용·내일 차단", () => {
    expect(isBeyondEntryMax("2026-12-05", today)).toBe(false);
    expect(isBeyondEntryMax("2026-12-04", today)).toBe(false);
    expect(isBeyondEntryMax("2026-12-06", today)).toBe(true);
  });
  it("빈 값은 스키마 몫", () => expect(isBeyondEntryMax("", today)).toBe(false));
  it("기존 미래 날짜는 수정 시 그대로 유지 가능, 더 늦추면 차단", () => {
    expect(maxEntryDate(today, "2027-06-01")).toBe("2027-06-01");
    expect(isBeyondEntryMax("2027-06-01", today, "2027-06-01")).toBe(false);
    expect(isBeyondEntryMax("2027-06-02", today, "2027-06-01")).toBe(true);
    expect(maxEntryDate(today, "2026-01-01")).toBe(today);
  });
  it("KST 자정 경계: UTC 15:00은 이미 KST 다음 날", () => {
    expect(kstTodayString(Date.parse("2026-12-05T14:59:59Z"))).toBe("2026-12-05");
    expect(kstTodayString(Date.parse("2026-12-05T15:00:00Z"))).toBe("2026-12-06");
  });
  it("문구는 한국어", () => expect(FUTURE_DATE_MESSAGE).toMatch(/오늘/));
  it("입력 5곳이 max·검사를 쓴다", () => {
    const dir = "src/app/(main)/_components/forms/asset-update/input/";
    for (const f of ["stock", "crypto", "real-estate", "physical", "loan"]) {
      const src = readFileSync(`${dir}${f}-input.tsx`, "utf8");
      expect(src).toContain("maxEntryDate(");
      expect(src).toContain("isBeyondEntryMax(");
    }
  });
});
