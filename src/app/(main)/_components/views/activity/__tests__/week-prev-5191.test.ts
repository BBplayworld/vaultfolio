// 5.191 ui R2 — 일·주 첫 칸의 앞 기록: 30일 원본 밖(아카이브·월 스냅숏) 값까지 본다(읽기만)
import { describe, expect, it } from "vitest";
import { prevRecordBefore } from "../week-attribution";
import { buildYearBars } from "../net-asset-chart";

describe("prevRecordBefore", () => {
  it("아카이브·월 스냅숏 중 date보다 앞선 가장 최근 값과 라벨", () => {
    const daily = [{ date: "2026-10-20", netAsset: 100 }, { date: "2026-11-02", netAsset: 200 }];
    const monthly = [{ month: "2026-10", date: "2026-10-28", netAsset: 150 }];
    expect(prevRecordBefore("2026-11-02", daily, monthly)).toEqual({ date: "2026-10-28", netAsset: 150, label: "10/28 기록" });
  });
  it("날짜 없는 레거시 월 기록은 앞 달일 때만 `YYYY-MM 기록`", () => {
    expect(prevRecordBefore("2026-11-02", [], [{ month: "2026-09", netAsset: 9 }])).toEqual({ date: "2026-09-01", netAsset: 9, label: "2026-09 기록" });
    expect(prevRecordBefore("2026-11-02", [], [{ month: "2026-11", netAsset: 9 }])).toBeNull();
  });
  it("앞 기록이 없으면 null(사용자 첫 기록)", () => {
    expect(prevRecordBefore("2026-11-02", [{ date: "2026-11-02", netAsset: 1 }], [])).toBeNull();
  });
});

// qa D-1 — 2027-01-05(1/1~1/10)에도 올해 칸은 진행 중(점선·`· 진행 중`), 지난 해는 `결산`
describe("buildYearBars", () => {
  it("1/5 시각: 2027 칸 current·`2027년 · 진행 중`, 2026 칸 `2026년 결산`", () => {
    const bars = buildYearBars([{ year: 2025, netAsset: 500, note: "" }, { year: 2026, netAsset: 550, note: "" }, { year: 2027, netAsset: 560, note: "" }], 2027, 2026);
    expect(bars.map((b) => [b.id, !!b.current, b.name])).toEqual([["2025", false, "2025년"], ["2026", false, "2026년 결산"], ["2027", true, "2027년 · 진행 중"]]);
    expect(bars[2].diff).toBe(10);
    expect(bars[0].diff).toBeNull();
  });
});
