import { describe, expect, it } from "vitest";
import { yearlyNetAssetSchema } from "@/types/asset";
import { existingYearNotice, yearlyNetAssetInputSchema, YEARLY_INPUT_MSG } from "@/lib/asset/yearly-input";

const msgs = (r: { success: boolean; error?: { issues: { message: string }[] } }) => (r.success ? [] : r.error!.issues.map((i) => i.message));

describe("작년 말 순자산 폼 스키마(5.233)", () => {
  const add = yearlyNetAssetInputSchema(2026, false);
  it("정상 입력·음수 허용", () => {
    expect(add.safeParse({ year: 2025, netAsset: 1000, note: "" }).success).toBe(true);
    expect(add.safeParse({ year: 2025, netAsset: -5000000 }).success).toBe(true);
  });
  it("0 저장 차단", () => {
    expect(msgs(add.safeParse({ year: 2025, netAsset: 0 }))).toContain(YEARLY_INPUT_MSG.zero);
  });
  it("올해·미래 연도 차단, 작년은 통과", () => {
    expect(msgs(add.safeParse({ year: 2026, netAsset: 1 }))).toContain(YEARLY_INPUT_MSG.yearCurrent);
    expect(msgs(add.safeParse({ year: 2027, netAsset: 1 }))).toContain(YEARLY_INPUT_MSG.yearFuture);
    expect(add.safeParse({ year: 2025, netAsset: 1 }).success).toBe(true);
  });
  it("KST 연말·연초 경계는 currentYear 인자로 결정", () => {
    // 12/31 23시 KST → 올해 2026: 2026 차단, 2025 허용
    expect(add.safeParse({ year: 2026, netAsset: 1 }).success).toBe(false);
    // 1/1 0시 KST → 올해 2027: 2026 허용, 2027 차단
    const next = yearlyNetAssetInputSchema(2027, false);
    expect(next.safeParse({ year: 2026, netAsset: 1 }).success).toBe(true);
    expect(next.safeParse({ year: 2027, netAsset: 1 }).success).toBe(false);
  });
  it("연도 오류는 한국어", () => {
    for (const y of [NaN, 1999, 2101, 2025.5]) {
      const m = msgs(add.safeParse({ year: y, netAsset: 1 }));
      expect(m.length).toBeGreaterThan(0);
      m.forEach((t) => expect(t).toMatch(/[가-힣]/));
    }
  });
  it("수정 모드는 기존 0·올해 수동 기록도 저장 가능", () => {
    const edit = yearlyNetAssetInputSchema(2026, true);
    expect(edit.safeParse({ year: 2026, netAsset: 0 }).success).toBe(true);
  });
  it("읽기 스키마는 0·음수·올해 수동 기록을 그대로 읽는다(롤백 안전)", () => {
    for (const v of [0, -100, 5]) expect(yearlyNetAssetSchema.safeParse({ year: 2026, netAsset: v, note: "수동" }).success).toBe(true);
  });
});

describe("기존 연도 안내 1줄", () => {
  const fmt = (n: number) => `${n}원`;
  const list = [{ year: 2025, netAsset: 100, note: "메모" }, { year: 2024, netAsset: -5 }];
  it("기존 금액·메모 표시", () => {
    expect(existingYearNotice(list, 2025, false, fmt)).toBe("이미 기록된 해예요(기존 100원·메모 메모). 저장하면 바뀌어요");
    expect(existingYearNotice(list, 2024, false, fmt)).toBe("이미 기록된 해예요(기존 -5원). 저장하면 바뀌어요");
  });
  it("없거나 수정 중이면 null", () => {
    expect(existingYearNotice(list, 2023, false, fmt)).toBeNull();
    expect(existingYearNotice(list, 2025, true, fmt)).toBeNull();
    expect(existingYearNotice(list, NaN, false, fmt)).toBeNull();
  });
});
