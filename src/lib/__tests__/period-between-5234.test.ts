// 5.234 C — 대출 탭의 30일=1개월 근사 함수 제거, 상세 탭 공용 달력 기간 함수로 통일.
// formatHoldingPeriod의 기존 출력은 diff 0이어야 한다(아래 reference는 main 구현 verbatim).
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatHoldingPeriod, formatPeriodBetween } from "@/lib/number-utils";

const d = (s: string) => new Date(`${s}T00:00:00`);

describe("formatPeriodBetween — 달력 계산", () => {
  it("364일(2025-12-06 → 2026-12-05)은 12개월 4일이 아니라 11개월 29일", () => {
    expect(formatPeriodBetween(d("2025-12-06"), d("2026-12-05"))).toBe("11개월 29일");
  });
  it("360~366일 경계", () => {
    expect(formatPeriodBetween(d("2025-12-05"), d("2026-12-05"))).toBe("1년"); // 365일
    expect(formatPeriodBetween(d("2025-12-05"), d("2026-12-01"))).toBe("11개월 26일"); // 361일
    expect(formatPeriodBetween(d("2025-12-04"), d("2026-12-05"))).toBe("1년 1일"); // 366일
  });
  it("월말 1/31 → 2/28, 윤년 2/29", () => {
    expect(formatPeriodBetween(d("2026-01-31"), d("2026-02-28"))).toBe("28일");
    expect(formatPeriodBetween(d("2024-02-29"), d("2025-02-28"))).toBe("11개월 30일");
    expect(formatPeriodBetween(d("2024-02-29"), d("2028-02-29"))).toBe("4년");
  });
  it("같은 날·뒤집힌 방향은 0일", () => {
    expect(formatPeriodBetween(d("2026-12-05"), d("2026-12-05"))).toBe("0일");
    expect(formatPeriodBetween(d("2026-12-06"), d("2026-12-05"))).toBe("0일");
  });
  it("남은 기간(오늘 → 만기)도 같은 함수", () => {
    expect(formatPeriodBetween(d("2026-12-05"), d("2027-03-05"))).toBe("3개월");
  });
});

// main 구현 verbatim(기존 4탭 출력 비교 기준)
function referenceHoldingPeriod(purchaseDate: string): string {
  const purchase = new Date(purchaseDate);
  const today = new Date();
  if (purchase.getTime() > today.getTime()) return "0일";
  let years = today.getFullYear() - purchase.getFullYear();
  let months = today.getMonth() - purchase.getMonth();
  let days = today.getDate() - purchase.getDate();
  if (days < 0) {
    months -= 1;
    days += new Date(today.getFullYear(), today.getMonth(), 0).getDate();
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  const parts: string[] = [];
  if (years > 0) parts.push(`${years}년`);
  if (months > 0) parts.push(`${months}개월`);
  if (days > 0 || parts.length === 0) parts.push(`${days}일`);
  return parts.join(" ");
}

describe("formatHoldingPeriod 기존 출력 diff 0", () => {
  afterEach(() => vi.useRealTimers());
  it.each(["2026-12-05T03:00:00Z", "2026-03-31T12:00:00Z", "2024-02-29T01:00:00Z", "2026-01-01T00:30:00Z"])("시계 %s에서 5년치 날짜 전수 비교", (now) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(now));
    const start = Date.parse("2021-01-01T00:00:00Z");
    let n = 0;
    for (let t = start; t < start + 2200 * 86_400_000; t += 86_400_000) {
      const s = new Date(t).toISOString().slice(0, 10);
      // 5.246 #533: 시작일이 빌려 온 달(오늘의 직전 달) 말일보다 큰 월말 경계는 의도적으로 보정됨 — 그 밖은 diff 0
      const p = new Date(s), td = new Date();
      const borrowed = new Date(td.getFullYear(), td.getMonth(), 0).getDate();
      if (td.getDate() < p.getDate() && p.getDate() > borrowed) { n++; continue; }
      expect(formatHoldingPeriod(s), s).toBe(referenceHoldingPeriod(s));
      n++;
    }
    expect(n).toBe(2200);
  });
});

describe("대출 탭", () => {
  it("30일 근사 로컬 함수가 없고 공용 함수를 쓴다", () => {
    const src = readFileSync("src/app/(main)/_components/views/detail/tabs/loan-tab.tsx", "utf8");
    expect(src).not.toContain("formatDaysToYMD");
    expect(src).toContain("formatPeriodBetween");
  });
});
