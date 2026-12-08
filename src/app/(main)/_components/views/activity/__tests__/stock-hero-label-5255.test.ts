// 5.255 #560 — 자산 변화 › 주식 Hero 이름·구간을 전체 자산 탭과 같은 규칙으로
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REF_FETCH_PERIOD, getExpectedRefDate, stockHeroRange, stockHeroTitle } from "../profit-chart";
import { settlementName } from "../change-hero";
import { resolveWeekHero } from "../week-attribution";

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); });
afterEach(() => { vi.useRealTimers(); });
const at = (kst: string) => vi.setSystemTime(new Date(`${kst}+09:00`));

describe("주식 Hero 이름 — 전체 자산 탭 이름 + ` 주식 수익`", () => {
  const today = "2026-12-08";
  it("일·주·월·연", () => {
    expect(stockHeroTitle("daily", today)).toBe("오늘 주식 수익");
    expect(stockHeroTitle("weekly", today)).toBe("최근 7일 주식 수익");
    expect(stockHeroTitle("monthly", today)).toBe("12월 주식 수익");
    expect(stockHeroTitle("yearly", today)).toBe("2026년 주식 수익");
  });

  it("전체 자산 탭이 쓰는 이름과 같은 출처", () => {
    expect(stockHeroTitle("monthly", today)).toBe(`${settlementName("2026-12", today, false)} 주식 수익`);
    expect(stockHeroTitle("weekly", today)).toBe(`${resolveWeekHero(null, today).title} 주식 수익`);
  });

  it("해가 바뀐 1월: 1월 주식 수익 · 12월 말 → 오늘, 2027년 주식 수익 · 2026년 말 → 오늘", () => {
    expect(stockHeroTitle("monthly", "2027-01-01")).toBe("1월 주식 수익");
    expect(stockHeroRange("monthly", "2027-01-01", "2026-12-30")).toBe("12월 말 → 오늘");
    expect(stockHeroTitle("yearly", "2027-01-01")).toBe("2027년 주식 수익");
    expect(stockHeroRange("yearly", "2027-01-01", "2026-12-30")).toBe("2026년 말 → 오늘");
  });
});

describe("주식 Hero 구간", () => {
  const today = "2026-12-08";
  it("월 = 지난달 말 → 오늘, 연 = 지난해 말 → 오늘(실제 종가일과 무관 — 종가 표가 보여 준다)", () => {
    expect(stockHeroRange("monthly", today, "2026-11-30")).toBe("11월 말 → 오늘");
    expect(stockHeroRange("monthly", today, "2026-11-27")).toBe("11월 말 → 오늘");
    expect(stockHeroRange("yearly", today, "2025-12-30")).toBe("2025년 말 → 오늘");
    expect(stockHeroRange("yearly", today, "2025-12-31")).toBe("2025년 말 → 오늘");
  });

  it("주 = 시작 종가일 M/D → 오늘(전체 주 탭 `12/1 → 오늘` 형식)", () => {
    expect(stockHeroRange("weekly", today, "2026-12-01")).toBe("12/1 → 오늘");
  });

  it("일 = 시작 종가일이 어제면 `어제 → 지금`, 아니면 `M/D → 지금`", () => {
    expect(stockHeroRange("daily", today, "2026-12-07")).toBe("어제 → 지금");
    expect(stockHeroRange("daily", today, "2026-12-04")).toBe("12/4 → 지금");
    expect(stockHeroRange("daily", "2027-01-01", "2026-12-31")).toBe("어제 → 지금");
  });
});

describe("월 탭 실제 기간 = 이번 달", () => {
  it("월 탭 조회 기간은 mtd, 화면 기준일은 지난달 말일", () => {
    expect(REF_FETCH_PERIOD.monthly).toBe("mtd");
    at("2026-12-08T10:00:00");
    expect(getExpectedRefDate("monthly", "domestic")).toBe("2026-11-30");
    expect(getExpectedRefDate("monthly", "foreign")).toBe("2026-11-30");
    at("2026-12-01T05:00:00"); // 미국 11/30 장 마감 전
    expect(getExpectedRefDate("monthly", "domestic")).toBe("2026-11-30");
    expect(getExpectedRefDate("monthly", "foreign")).toBe("2026-11-27");
    at("2027-01-01T10:00:00");
    expect(getExpectedRefDate("monthly")).toBe("2026-12-31");
  });

  it("주 탭 화면 기준일 = 오늘 − 7일(주말이면 금요일)", () => {
    at("2026-12-08T10:00:00");
    expect(getExpectedRefDate("weekly")).toBe("2026-12-01");
    at("2026-12-12T10:00:00");
    expect(getExpectedRefDate("weekly")).toBe("2026-12-04");
  });

  it("Hero가 새 이름·구간 함수를 쓰고 시장 접두는 그대로", () => {
    const src = readFileSync("src/app/(main)/_components/views/activity/profit-chart.tsx", "utf8");
    expect(src).toContain("range={heroFrom && heroTo ? stockHeroRange(period, today, heroFrom) : undefined}");
    expect(src).toContain("`${MARKET_LABELS[marketView]} · `}${heroTitle}`");
    expect(src).not.toContain("HERO_LABELS");
  });

  it("성적표 주식 1년 수익은 최근 1년(yearly) 그대로", () => {
    const src = readFileSync("src/app/(main)/_components/views/activity/asset-report-view.tsx", "utf8");
    expect(src).toMatch(/fetchProfitRef\([^)]*"yearly"/);
  });
});
