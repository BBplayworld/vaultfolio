// 5.254 #558 — 자산 변화 › 주식 › 연 탭 = 올해 기준(직전 해 마지막 거래일 종가 → 오늘)
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HERO_LABELS, REF_FETCH_PERIOD, formatRefRange, getExpectedRefDate } from "../profit-chart";

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); });
afterEach(() => { vi.useRealTimers(); });
const at = (kst: string) => vi.setSystemTime(new Date(`${kst}+09:00`));

describe("주식 연 탭 올해 기준", () => {
  it("연 탭만 올해(ytd) 기준가를 조회하고 일·주·월은 그대로", () => {
    expect(REF_FETCH_PERIOD).toEqual({ daily: "daily", weekly: "weekly", monthly: "monthly", yearly: "ytd" });
  });

  it("ProfitCard 기준가 조회가 매핑을 거친다(화면 기간을 그대로 넘기지 않음)", () => {
    const src = readFileSync("src/app/(main)/_components/views/activity/profit-chart.tsx", "utf8");
    expect(src).toContain("fetchProfitRef(tickerList, REF_FETCH_PERIOD[period], {");
    expect(src).not.toContain("fetchProfitRef(tickerList, period,");
  });

  it("제목: 연 = 올해 주식 수익, 일·주·월 문구 무변경", () => {
    expect(HERO_LABELS).toEqual({ daily: "하루 주식 수익", weekly: "1주 주식 수익", monthly: "1개월 주식 수익", yearly: "올해 주식 수익" });
  });

  it.each([
    ["2026-12-08T10:00:00", "2025-12-31"],
    ["2026-01-02T10:00:00", "2025-12-31"],
    ["2026-06-15T10:00:00", "2025-12-31"],
    ["2026-12-31T23:30:00", "2025-12-31"],
    ["2027-01-01T00:30:00", "2026-12-31"],
    ["2023-03-02T10:00:00", "2022-12-30"], // 12/31 토요일 → 금요일
  ])("%s 연 탭 명목 기준일 = %s (최근 1년 아님)", (now, expected) => {
    at(now);
    expect(getExpectedRefDate("yearly")).toBe(expected);
    expect(getExpectedRefDate("yearly", "foreign")).toBe(expected);
  });

  it("2026-12-08 표시 구간: 2025 마지막 거래일 → 오늘 쪽 종가", () => {
    expect(formatRefRange("2025-12-30", "2026-12-07")).toBe("25.12.30 → 26.12.7");
  });

  it("일·주·월 명목 기준일 회귀 0", () => {
    at("2026-12-08T10:00:00"); // 화요일
    expect(getExpectedRefDate("weekly")).toBe("2026-12-01");
    expect(getExpectedRefDate("monthly")).toBe("2026-11-06"); // 11/8 일요일 → 금요일
    expect(getExpectedRefDate("daily", "domestic")).toBe("2026-12-07");
    at("2026-12-28T10:00:00");
    expect(getExpectedRefDate("monthly")).toBe("2026-11-27"); // 11/28 토요일 → 금요일
  });
});
