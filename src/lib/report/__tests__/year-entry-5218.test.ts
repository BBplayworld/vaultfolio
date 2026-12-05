import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { yearEntryYear } from "../year-settlement";
import type { YearlyNetAsset } from "@/types/asset";

const yearly = [{ year: 2025, netAsset: 100 }, { year: 2026, netAsset: 120 }] as unknown as YearlyNetAsset[];

describe("yearEntryYear — 1월 연 결산 입구 노출(5.218)", () => {
  it("1/5 + 직전 해 12월 선택 → 직전 해", () => expect(yearEntryYear(yearly, "2027-01-05", "2026-12")).toBe(2026));
  it("1/1·1/10 경계 포함", () => {
    expect(yearEntryYear(yearly, "2027-01-01", "2026-12")).toBe(2026);
    expect(yearEntryYear(yearly, "2027-01-10", "2026-12")).toBe(2026);
  });
  it("1/11 → 없음", () => expect(yearEntryYear(yearly, "2027-01-11", "2026-12")).toBeNull());
  it("1/5 + 11월 선택 → 없음", () => expect(yearEntryYear(yearly, "2027-01-05", "2026-11")).toBeNull());
  it("12월 날짜(12/5, 12/31) → 없음(12/31까지 main과 동일)", () => {
    expect(yearEntryYear(yearly, "2026-12-05", "2026-12")).toBeNull();
    expect(yearEntryYear(yearly, "2026-12-31", "2026-12")).toBeNull();
  });
  it("년도별 기록 0 / 직전 해 항목 없음 → 없음", () => {
    expect(yearEntryYear([], "2027-01-05", "2026-12")).toBeNull();
    expect(yearEntryYear([{ year: 2025, netAsset: 100 }] as unknown as YearlyNetAsset[], "2027-01-05", "2026-12")).toBeNull();
  });
  it("행 연결: 연 탭 changePeriod 경로·GA 1회", () => {
    const d = "src/app/(main)/_components/views/activity/";
    expect(readFileSync(join(process.cwd(), d + "asset-change-view.tsx"), "utf8")).toContain('onOpenYear={() => changePeriod("year")}');
    expect(readFileSync(join(process.cwd(), d + "settlement-view.tsx"), "utf8")).toContain('track("feature_use", { category: "year_settle_entry" })');
  });
});

describe("yearEntryYear — 12월 결산 미개방 기기(5.225)", () => {
  const m = (month: string, date: string) => ({ month, date }) as unknown as import("@/types/asset").MonthlyAssetSnapshot;
  it("1/5 + 12월 기록 15일뿐 + 이번 달 탭 → 입구", () => {
    expect(yearEntryYear(yearly, "2027-01-05", "2027-01", [m("2026-12", "2026-12-15")])).toBe(2026);
  });
  it("1/5 + 12월 기록 없음 + 연도값 있음 → 입구", () => {
    expect(yearEntryYear(yearly, "2027-01-05", "2027-01", [m("2026-11", "2026-11-28")])).toBe(2026);
  });
  it("연도값 없음 → 미노출", () => {
    expect(yearEntryYear([], "2027-01-05", "2027-01", [])).toBeNull();
  });
  it("12월 결산 열린 기기(12/28 기록)는 이번 달 탭에서 미노출, 12월 탭은 기존대로", () => {
    const mm = [m("2026-12", "2026-12-28")];
    expect(yearEntryYear(yearly, "2027-01-05", "2027-01", mm)).toBeNull();
    expect(yearEntryYear(yearly, "2027-01-05", "2026-12", mm)).toBe(2026);
  });
  it("1/11 이후 미노출", () => {
    expect(yearEntryYear(yearly, "2027-01-11", "2027-01", [m("2026-12", "2026-12-15")])).toBeNull();
  });
});
