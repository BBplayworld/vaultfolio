// 5.214 A2·A3 — KST 기간 필터·성적표 6개월 창·PNG 파일명 (qa 기대값 표 고정)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { kstMonthsAgo, kstWindowStartMonth, periodPresetFrom, pngFileName } from "../kst-period";

const at = (iso: string) => new Date(iso).getTime();
// [시계(UTC ISO), 1m, 3m, 1y, 6개월 창 시작월]
const TABLE: [string, string, string, string, string, string][] = [
  ["KST 2026-03-31 12:00", "2026-03-31T03:00:00Z", "2026-02-28", "2025-12-31", "2025-03-31", "2025-10"],
  ["KST 2026-12-31 12:00", "2026-12-31T03:00:00Z", "2026-11-30", "2026-09-30", "2025-12-31", "2026-07"],
  ["KST 2026-07-31 12:00", "2026-07-31T03:00:00Z", "2026-06-30", "2026-04-30", "2025-07-31", "2026-02"],
  ["KST 2026-12-05 08:00", "2026-12-04T23:00:00Z", "2026-11-05", "2026-09-05", "2025-12-05", "2026-07"],
];

describe("A2 기간 필터 시작일", () => {
  for (const [label, iso, m1, m3, y1, win] of TABLE) {
    it(label, () => {
      expect(periodPresetFrom("1m", at(iso))).toBe(m1);
      expect(periodPresetFrom("3m", at(iso))).toBe(m3);
      expect(periodPresetFrom("1y", at(iso))).toBe(y1);
      expect(kstWindowStartMonth(6, at(iso))).toBe(win);
    });
  }
  it("all은 0000-01-01 유지", () => {
    expect(periodPresetFrom("all", at("2026-12-05T03:00:00Z"))).toBe("0000-01-01");
  });
  it("윤년 경계: 2028-02-29 1년 전 → 2027-02-28, 2028-03-31 1개월 → 2028-02-29", () => {
    expect(periodPresetFrom("1y", at("2028-02-29T03:00:00Z"))).toBe("2027-02-28");
    expect(periodPresetFrom("1m", at("2028-03-31T03:00:00Z"))).toBe("2028-02-29");
  });
  it("연도 경계: 1월 15일 3개월 전 → 전년 10월 15일", () => {
    expect(kstMonthsAgo(3, at("2026-01-15T03:00:00Z"))).toBe("2025-10-15");
  });
  it("뷰 4곳·성적표가 헬퍼를 쓰고 presetFrom 복제가 없다", () => {
    const base = "src/app/(main)/_components/views/";
    for (const f of ["detail/cash-tx/cash-tx-view.tsx", "detail/crypto-tx/crypto-tx-view.tsx", "detail/loan-tx/loan-tx-view.tsx", "detail/trades/stock-trades-view.tsx"]) {
      const s = readFileSync(base + f, "utf8");
      expect(s).toContain("periodPresetFrom");
      expect(s).not.toContain("function presetFrom");
    }
    expect(readFileSync(base + "activity/asset-report-view.tsx", "utf8")).toContain("kstWindowStartMonth(");
  });
});

describe("A3 PNG 파일명", () => {
  it("KST 08:00 → 오늘 날짜(UTC로는 전날)", () => {
    expect(pngFileName(undefined, at("2026-12-04T23:00:00Z"))).toBe("secretasset-2026-12-05.png");
    expect(pngFileName("share", at("2026-12-04T23:00:00Z"))).toBe("secretasset-share-2026-12-05.png");
  });
  it("KST 00:10·23:30 경계도 당일", () => {
    expect(pngFileName(undefined, at("2026-12-04T15:10:00Z"))).toBe("secretasset-2026-12-05.png");
    expect(pngFileName(undefined, at("2026-12-05T14:30:00Z"))).toBe("secretasset-2026-12-05.png");
  });
  it("share-menu는 toISOString을 쓰지 않는다", () => {
    expect(readFileSync("src/app/(main)/_components/header-menu/share/share-menu.tsx", "utf8")).not.toContain("toISOString().slice");
  });
});
