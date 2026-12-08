import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pruneMonthlySnapshots } from "../report/settlement";
import { yearlyAutoCaption, yearlyAutoCaptionText, yearlyEditDefaults } from "../asset/yearly-auto";

const snap = (month: string, netAsset: number, date?: string) => ({ month, netAsset, financialAsset: 0, date });

describe("yearlyAutoCaption (D1·D2 픽스처 3종)", () => {
  it("2025 자동 + 마지막 월 스냅샷 날짜·값 일치 → 날짜 문구", () => {
    const c = yearlyAutoCaption({ year: 2025, netAsset: 500, note: "자동" }, [snap("2025-11", 400, "2025-11-30"), snap("2025-12", 500, "2025-12-20")]);
    expect(c).toEqual({ year: 2025, date: "12/20" });
    expect(yearlyAutoCaptionText(c!)).toBe("2025년 말 값은 12/20 기록이에요");
    // 기록일이 12/20인데 12/31·종가로 단정하지 않는다(실제 12/31 기록이면 날짜 값으로 12/31이 나온다 — 아래 5.251 블록)
    expect(yearlyAutoCaptionText(c!)).not.toMatch(/12\/31|종가/);
  });
  it("자동 + 스냅샷 없음·값 불일치·date 없음 → 날짜 없는 문구", () => {
    const prev = { year: 2025, netAsset: 500, note: "자동" };
    for (const m of [[], [snap("2025-12", 999, "2025-12-20")], [snap("2025-12", 500)]]) {
      expect(yearlyAutoCaptionText(yearlyAutoCaption(prev, m)!)).toBe("2025년 말 값은 자동으로 기록된 값이에요");
    }
  });
  it("수동 prev·prev 없음(연 값 1건) → 캡션 없음", () => {
    expect(yearlyAutoCaption({ year: 2025, netAsset: 1, note: "내 메모" }, [])).toBeNull();
    expect(yearlyAutoCaption({ year: 2025, netAsset: 1 }, [])).toBeNull();
    expect(yearlyAutoCaption(null, [])).toBeNull();
  });
});

describe("yearlyEditDefaults (D3)", () => {
  it("지난 연도 자동 → 메모 빈 칸, 값 유지", () => {
    expect(yearlyEditDefaults({ year: 2025, netAsset: 7, note: "자동" }, 2026)).toEqual({ year: 2025, netAsset: 7, note: "" });
  });
  it("올해 자동 → 자동 유지, 수동 → 그대로", () => {
    const cur = { year: 2026, netAsset: 7, note: "자동" };
    expect(yearlyEditDefaults(cur, 2026)).toBe(cur);
    const man = { year: 2025, netAsset: 7, note: "메모" };
    expect(yearlyEditDefaults(man, 2026)).toBe(man);
  });
});

// 5.251(#547) — 1/1~1/10 닫힌 결산의 캡션 대상은 끝값(직전 해). 1월 첫 저장의 13개월 정리 뒤 배열로 확인한다.
describe("닫힌 결산 끝값 캡션 — 2027-01 정리 후 월 스냅숏", () => {
  const pruned = (dec?: { netAsset: number; date?: string } | null, extra: ReturnType<typeof snap>[] = []) => pruneMonthlySnapshots([
    snap("2025-12", 350, "2025-12-30"), snap("2026-06", 380, "2026-06-30"), ...extra,
    ...(dec === null ? [] : [snap("2026-12", dec?.netAsset ?? 410, dec ? dec.date : "2026-12-24")]),
  ], "2027-01");
  const end = { year: 2026, netAsset: 410, note: "자동" };
  it("정리로 2025-12는 사라지고 2026-12는 남는다", () => {
    expect(pruned().map((s) => s.month)).toEqual(["2026-06", "2026-12"]);
  });
  it("끝값(2026 자동)·12월 값 일치 → 12/24 기록 문구", () => {
    const c = yearlyAutoCaption(end, pruned());
    expect(c).toEqual({ year: 2026, date: "12/24" });
    expect(yearlyAutoCaptionText(c!)).toBe("2026년 말 값은 12/24 기록이에요");
  });
  it("값 불일치·12월 date 없음 → 날짜 없는 폴백", () => {
    for (const m of [pruned({ netAsset: 409, date: "2026-12-24" }), pruned({ netAsset: 410 })]) {
      const c = yearlyAutoCaption(end, m);
      expect(c).toEqual({ year: 2026, date: null });
      expect(yearlyAutoCaptionText(c!)).toBe("2026년 말 값은 자동으로 기록된 값이에요");
    }
  });
  it("시작값(2025 자동)은 정리 뒤 날짜가 없다(원인 고정)", () => {
    expect(yearlyAutoCaption({ year: 2025, netAsset: 350, note: "자동" }, pruned())).toEqual({ year: 2025, date: null });
  });
  it("12월 기록 없음·11월이 마지막 → 11월 기록일", () => {
    expect(yearlyAutoCaption(end, pruned(null, [snap("2026-11", 410, "2026-11-28")]))).toEqual({ year: 2026, date: "11/28" });
  });
  it("12/31에 기록했으면 날짜 값으로 12/31이 나오고, 종가로 단정하지 않는다", () => {
    const t = yearlyAutoCaptionText(yearlyAutoCaption(end, pruned({ netAsset: 410, date: "2026-12-31" }))!);
    expect(t).toBe("2026년 말 값은 12/31 기록이에요");
    expect(t).not.toMatch(/종가/);
  });
  it("소스: 닫힌 결산 분기의 캡션 대상은 t.end, 열린 해는 prev(시작값) 그대로", () => {
    // 5.256(#565): 연 Hero 분기는 use-year-hero.ts(resolveYearHero)로 옮겼다
    const src = readFileSync(join(process.cwd(), "src/app/(main)/_components/views/activity/use-year-hero.ts"), "utf8");
    const closed = src.slice(src.indexOf("const t = closedModel.target;"), src.indexOf("const yearModel = closedModel ??"));
    expect(closed).toContain("heroPrev = t.end;");
    expect(src).not.toContain("heroPrev = t.start");
    expect(src.match(/heroPrev = prev;/g)?.length).toBe(1);
  });
});
