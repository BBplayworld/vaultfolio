// 5.254 #558 — 자산 변화 › 주식 › 연 탭 = 올해 기준(직전 해 마지막 거래일 종가 → 오늘)
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REF_FETCH_PERIOD, formatRefRange, getExpectedRefDate, stockHeroRange, stockHeroTitle } from "../profit-chart";

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); });
afterEach(() => { vi.useRealTimers(); });
const at = (kst: string) => vi.setSystemTime(new Date(`${kst}+09:00`));

describe("주식 연 탭 올해 기준", () => {
  it("연 탭은 올해(ytd), 월 탭은 이번 달(mtd, #560) 기준가를 조회하고 일·주는 그대로", () => {
    expect(REF_FETCH_PERIOD).toEqual({ daily: "daily", weekly: "weekly", monthly: "mtd", yearly: "ytd" });
  });

  it("ProfitCard 기준가 조회가 매핑을 거친다(화면 기간을 그대로 넘기지 않음)", () => {
    const src = readFileSync("src/app/(main)/_components/views/activity/profit-chart.tsx", "utf8");
    expect(src).toContain("fetchProfitRef(tickerList, REF_FETCH_PERIOD[period], {");
    expect(src).not.toContain("fetchProfitRef(tickerList, period,");
  });

  it("제목·구간: 전체 자산 탭과 같은 이름(#560) — 연 = 2026년 주식 수익 · 2025년 말 → 끝 종가일", () => {
    expect(stockHeroTitle("yearly", "2026-12-08")).toBe("2026년 주식 수익");
    expect(stockHeroRange("yearly", "2026-12-08", "2025-12-30", "2026-12-07")).toBe("2025년 말 → 어제");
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

  it("실제 종가일 표기 함수(formatRefRange)는 그대로 — Hero 구간은 #560부터 stockHeroRange", () => {
    expect(formatRefRange("2025-12-30", "2026-12-07")).toBe("25.12.30 → 26.12.7");
  });

  it("일·주 명목 기준일 회귀 0(평일), 월 = 지난달 말일(#560 — 최근 1개월 아님)", () => {
    at("2026-12-08T10:00:00"); // 화요일
    expect(getExpectedRefDate("weekly")).toBe("2026-12-01");
    expect(getExpectedRefDate("monthly")).toBe("2026-11-30");
    expect(getExpectedRefDate("daily", "domestic")).toBe("2026-12-07");
    at("2026-12-28T10:00:00");
    expect(getExpectedRefDate("monthly")).toBe("2026-11-30"); // 달 안에서 기준일 불변
  });
});
