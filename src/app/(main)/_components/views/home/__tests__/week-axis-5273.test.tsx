// 5.273 #610 홈 7일 막대 축 — PeriodBars와 같은 잘린 축 규칙(범례·물결), 자르지 않을 때 0부터
import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("../../../layout/navigation/navigation-context", () => ({ useAssetNavigation: () => ({ navigate: () => {} }) }));
vi.mock("@/contexts/asset-data-context", () => ({ useAssetData: () => ({}) }));
vi.mock("@/lib/analytics/ga", () => ({ track: () => {} }));

import { WeekTrendCard } from "../dashboard";
import type { DailyAssetSnapshot } from "@/types/asset";

const snap = (date: string, net: number) => ({ date, netAsset: net, financialAsset: net }) as unknown as DailyAssetSnapshot;
const DATES = ["2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"];
const heights = (html: string) => [...html.matchAll(/rounded-t-sm[^"]*"[^>]*style="height:([\d.]+)px/g)].map((m) => Number(m[1]));

describe("5.273 #610 홈 7일 막대 축", () => {
  it("5.47~5.5억(최솟값 >= 최댓값 50%): 범례 `5.4억부터`·물결 7개, 최댓값 72px, 단조", () => {
    const nets = [5.47e8, 5.48e8, 5.49e8, 5.5e8, 5.48e8, 5.47e8, 5.5e8];
    const html = renderToStaticMarkup(<WeekTrendCard snapshots={DATES.map((d, i) => snap(d, nets[i]))} />);
    expect(html).toContain('data-testid="home-week-axis-floor"');
    expect(html).toMatch(/data-floor="540000000"/);
    expect(html.replace(/<[^>]+>/g, "")).toContain("높이 = 순자산(5.4억부터)");
    expect((html.match(/data-testid="home-week-wave"/g) ?? []).length).toBe(7);
    const h = heights(html);
    expect(Math.max(...h)).toBe(72);
    nets.forEach((a, i) => nets.forEach((b, j) => { if (a <= b) expect(h[i]).toBeLessThanOrEqual(h[j] + 1e-9); }));
    expect(Math.min(...h)).toBeGreaterThanOrEqual(14);
  });
  it("최솟값 < 최댓값 50%: 0부터 비례, 범례·물결 없음", () => {
    const html = renderToStaticMarkup(<WeekTrendCard snapshots={[snap("2026-12-24", 1e8), snap("2026-12-25", 4e8)]} />);
    expect(html).not.toContain("home-week-axis-floor");
    expect(html).not.toContain("home-week-wave");
    expect(heights(html)).toEqual([18, 72]);
  });
  it("값이 모두 같아도 오류 없이 72px", () => {
    const html = renderToStaticMarkup(<WeekTrendCard snapshots={[snap("2026-12-24", 5e8), snap("2026-12-25", 5e8)]} />);
    expect(heights(html)).toEqual([72, 72]);
    expect(html).not.toContain("NaN");
    expect(html).not.toContain("home-week-axis-floor"); // 5.273: 동일값은 범례·물결 0
    expect(html).not.toContain("home-week-wave");
  });
  it("기록 1개: 범례·물결 없이 72px", () => {
    const html = renderToStaticMarkup(<WeekTrendCard snapshots={[snap("2026-12-25", 5.47e8)]} />);
    expect(html).not.toContain("home-week-axis-floor");
    expect(html).not.toContain("home-week-wave");
    expect(heights(html)).toEqual([72]);
  });
});
