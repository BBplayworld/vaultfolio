// 5.191 주별 막대 점 — 7일 경계(오늘 − 7k) 이하·창 안 가장 최근 기록, 첫 칸 = Hero 시작, 창 비면 그 주 건너뜀
import { describe, expect, it } from "vitest";
import { buildWeekBarPoints } from "../week-attribution";

const r = (date: string, netAsset = 1) => ({ date, netAsset });

describe("buildWeekBarPoints", () => {
  const today = "2026-11-30";
  it("경계 11/23·11/16·11/9·11/2 — 경계 이하 가장 최근 기록, 오래된 → 최근", () => {
    const recs = [r("2026-11-02"), r("2026-11-09"), r("2026-11-14"), r("2026-11-16"), r("2026-11-20"), r("2026-11-23"), r("2026-11-28")];
    expect(buildWeekBarPoints(recs, today, null).map((p) => p.date)).toEqual(["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"]);
  });
  it("첫 칸은 Hero 시작점(값·날짜 그대로)", () => {
    const pts = buildWeekBarPoints([r("2026-11-16"), r("2026-11-22", 5)], today, r("2026-11-22", 7));
    expect(pts.at(-1)).toEqual(r("2026-11-22", 7));
    expect(pts.map((p) => p.date)).toEqual(["2026-11-16", "2026-11-22"]);
  });
  it("창 안 기록이 없는 주는 건너뛰고, 기록 시작 전이면 멈춘다(최대 8주)", () => {
    const recs = [r("2026-10-05"), r("2026-11-23")];
    expect(buildWeekBarPoints(recs, today, null).map((p) => p.date)).toEqual(["2026-10-05", "2026-11-23"]);
    const long = Array.from({ length: 80 }, (_, i) => r(new Date(Date.UTC(2026, 8, 1 + i)).toISOString().slice(0, 10)));
    expect(buildWeekBarPoints(long, today, null)).toHaveLength(8);
  });
});
