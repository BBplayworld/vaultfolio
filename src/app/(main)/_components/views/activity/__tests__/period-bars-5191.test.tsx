// 5.191 기간 기록 막대 — 높이 = 순자산(잘린 축), 숫자 = 앞 기록 대비(만원). 대표 r3 오독 방지: 순자산이 크면 막대도 높다
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { formatNarrowKRW } from "@/lib/number-utils";
import { formatAxisFloor, PeriodBars, periodBarHeight, periodBarLabel, periodBarsFloor, type PeriodBar } from "../period-bars";

describe("formatNarrowKRW unit:man", () => {
  it("만 정수 쉼표·1천~1만 소수 1자리·1천 미만 0·1억 이상 억", () => {
    expect(formatNarrowKRW(21_686_826, { signed: true, unit: "man" })).toBe("+2,168");
    expect(formatNarrowKRW(-1_350_000, { signed: true, unit: "man" })).toBe("−135");
    expect(formatNarrowKRW(6_400, { signed: true, unit: "man" })).toBe("+0.6");
    expect(formatNarrowKRW(999, { signed: true, unit: "man" })).toBe("0");
    expect(formatNarrowKRW(-120_000_000, { signed: true, unit: "man" })).toBe("−1.2억");
    expect(periodBarLabel(11_148_228)).toBe("+1,114");
  });
  it("기존 옵션 결과는 그대로", () => {
    expect(formatNarrowKRW(538_000_000)).toBe("5.38억");
    expect(formatNarrowKRW(700_000, { signed: true })).toBe("+70만");
  });
});

describe("축 시작·높이", () => {
  const nets = [517_991_042, 517_864_146, 539_550_972, 550_699_200];
  it("가장 낮은 막대 ≈35% 되도록 0.1억 단위로 자른다", () => {
    const floor = periodBarsFloor(nets);
    expect(floor % 1e7).toBe(0);
    expect(floor).toBeGreaterThan(0);
    expect(floor).toBeLessThan(Math.min(...nets));
    const max = Math.max(...nets);
    const lowest = periodBarHeight(Math.min(...nets), floor, max);
    expect(lowest / 104).toBeGreaterThan(0.2);
    expect(lowest / 104).toBeLessThan(0.6);
    expect(formatAxisFloor(floor)).toMatch(/^\d+(\.\d)?억$/);
  });
  it("최솟값 < 최댓값 50%면 0부터", () => {
    expect(periodBarsFloor([100_000_000, 300_000_000])).toBe(0);
    expect(periodBarsFloor([-5, 300])).toBe(0);
  });
  it("높이 순서 = 순자산 순서(모든 쌍), 최소 6px", () => {
    const floor = periodBarsFloor(nets);
    const max = Math.max(...nets);
    for (const a of nets) for (const b of nets) {
      if (a > b) expect(periodBarHeight(a, floor, max)).toBeGreaterThanOrEqual(periodBarHeight(b, floor, max));
    }
    expect(periodBarHeight(floor, floor, max)).toBe(6);
  });
  it("축 값 표기", () => {
    expect(formatAxisFloor(500_000_000)).toBe("5억");
    expect(formatAxisFloor(530_000_000)).toBe("5.3억");
    expect(formatAxisFloor(30_000_000)).toBe("3,000만");
  });
});

describe("PeriodBars 렌더", () => {
  const bars: PeriodBar[] = [
    { id: "2026-09", label: "9월", net: 517_864_146, diff: null, name: "9월", ariaName: "9월" },
    { id: "2026-10", label: "10월", net: 539_550_972, diff: 21_686_826, name: "10월", vsLabel: "9/28 기록 대비", ariaName: "10월" },
    { id: "2026-11", label: "11월", net: 550_699_200, diff: 11_148_228, current: true, name: "11월 · 진행 중", vsLabel: "10/28 기록 대비", ariaName: "11월" },
  ];
  const html = renderToStaticMarkup(
    <PeriodBars period="month" title="월별 기록" hint="h" bars={bars} selectedId="2026-11" onSelect={() => {}} />,
  );
  it("칸 수·첫 기록·진행 중·선택", () => {
    expect((html.match(/data-testid="period-bar-2026/g) ?? []).length).toBe(3);
    expect(html).toContain('data-testid="period-bar-2026-09"');
    expect(html).toMatch(/data-testid="period-bar-2026-09"[^>]*data-first=""/);
    expect(html).toMatch(/data-testid="period-bar-2026-11"[^>]*data-current=""[^>]*data-selected=""/);
    expect(html).toContain("첫 기록");
    expect(html).toContain("+1,114");
    expect(html).toContain("+2,168");
  });
  it("잘린 축이면 범례 N억부터 + 물결 틈, 상세 패널 원 단위", () => {
    expect(html).toMatch(/data-floor="[1-9]\d*"/);
    expect(html).toMatch(/억<\/span>부터/);
    expect((html.match(/<path d="M0 3/g) ?? []).length).toBe(3);
    expect(html).toContain('data-testid="period-detail"');
    expect(html).toContain('data-value="11148228"');
    expect(html).toContain("10/28 기록 대비");
    expect(html).toContain('aria-live="polite"');
  });
});
