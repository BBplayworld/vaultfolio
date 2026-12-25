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
    // 5.273: 값이 모두 같거나 기록 1개면 자르지 않는다(범례·물결 0), 막대는 꽉 찬 높이
    expect(periodBarsFloor([547_000_000, 547_000_000, 547_000_000])).toBe(0);
    expect(periodBarsFloor([547_000_000])).toBe(0);
    expect(periodBarHeight(547_000_000, 0, 547_000_000)).toBe(100);
    // 근접 값은 그대로 자른다
    expect(periodBarsFloor([547_000_000, 550_000_000])).toBe(540_000_000);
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

// ui R1 — 가장 높은 막대를 골라도 라벨 위 ≥ 4px(선택 링 2px가 글자를 덮지 않게)
describe("ui R1 라벨–링 간격", () => {
  it("최고 막대 높이 + 라벨 16 + 간격 6 ≤ 라벨 칸 126 − 4", () => {
    const max = 550_000_000;
    const top = periodBarHeight(max, periodBarsFloor([500_000_000, max]), max);
    expect(126 - (top + 16 + 6)).toBeGreaterThanOrEqual(4);
    expect(periodBarHeight(max, 0, max) + 16 + 6).toBeLessThanOrEqual(122);
  });
  it("선택 칸 라벨 칸 높이는 126(칸 152 유지)", () => {
    const html = renderToStaticMarkup(
      <PeriodBars period="day" title="일별 기록" hint="h" onSelect={() => {}} selectedId="b"
        bars={[{ id: "a", label: "a", net: 500_000_000, diff: null, name: "a", ariaName: "a" }, { id: "b", label: "b", net: 550_000_000, diff: 1, name: "b", ariaName: "b" }]} />,
    );
    expect(html).toContain("min-h-[152px]");
    expect(html).toContain("h-[126px]");
  });
});

// ui R2 — 앞 기록 값을 못 얻으면 `—`·`이전 기록 없음`, `첫 기록`은 정말 첫 기록일 때만
describe("ui R2 첫 칸 표기", () => {
  it("prevUnknown: 라벨 muted `—`, 패널 `이전 기록 없음`, data-first 없음", () => {
    const html = renderToStaticMarkup(
      <PeriodBars period="day" title="일별 기록" hint="h" onSelect={() => {}} selectedId="a"
        bars={[{ id: "a", label: "11/2", net: 1, diff: null, prevUnknown: true, name: "11/2 기록", ariaName: "11/2" }]} />,
    );
    expect(html).toMatch(/data-testid="period-bar-label-a"[^>]*text-muted-foreground[^>]*>—</);
    expect(html).toContain("이전 기록 없음");
    expect(html).not.toContain("첫 기록");
    expect(html).not.toContain("data-first");
  });
});

// 5.224 D2 — 연 경계 1월 칸의 연도 보조 라벨이 고정 높이에 잘렸다. 높이는 내용에 맞춰 늘고 라벨 칸은 고정 높이가 아니다
describe("5.224 D2 연 경계 보조 라벨", () => {
  const bars: PeriodBar[] = [
    { id: "2026-12", label: "12월", net: 500_000_000, diff: null, name: "12월", ariaName: "12월" },
    { id: "2027-01", label: "1월", subLabel: "2027", net: 510_000_000, diff: 10_000_000, current: true, name: "1월", ariaName: "1월" },
  ];
  const html = renderToStaticMarkup(<PeriodBars period="month" title="월별 기록" hint="h" bars={bars} selectedId="2027-01" onSelect={() => {}} />);
  it("보조 라벨 렌더 + 라벨 칸·버튼 고정 높이 없음(min-h만)", () => {
    expect(html).toContain(">2027<");
    expect(html).not.toMatch(/(?<!min-)h-\[25px\]/);
    expect(html).not.toMatch(/(?<!min-)h-\[152px\]/);
    expect(html).toContain("min-h-[25px]");
    expect(html).toContain("min-h-[152px]");
  });
  it("플롯 칸 126px 고정 — 다른 달 막대 기준선 불변", () => {
    expect((html.match(/h-\[126px\]/g) ?? []).length).toBe(2);
  });
});
