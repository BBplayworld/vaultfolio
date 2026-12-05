import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { isExistingFutureDate } from "@/lib/asset/import-inherit";
import { existingYearNotice } from "@/lib/asset/yearly-input";
import { PIN_CONFIRM_DESC, PIN_MISMATCH_MESSAGE } from "@/lib/pwa/pin-confirm";

const fmt = (n: number) => `${n}원`;
const dir = "src/app/(main)/_components/forms/asset-update/input/";

describe("5.233 qa·UI 수정", () => {
  it("D1: 올해·미래 연도는 기존 연도 안내를 숨김", () => {
    const list = [{ year: 2026, netAsset: 100 }, { year: 2025, netAsset: 50 }];
    expect(existingYearNotice(list, 2026, false, fmt, 2026)).toBeNull();
    expect(existingYearNotice(list, 2025, false, fmt, 2026)).toContain("이미 기록된 해예요");
  });
  it("A2: 긴 메모는 20자 말줄임", () => {
    const n = existingYearNotice([{ year: 2025, netAsset: 1, note: "가".repeat(30) }], 2025, false, fmt, 2026)!;
    expect(n).toContain(`${"가".repeat(20)}…`);
    expect(n).not.toContain("가".repeat(21));
  });
  it("D3: 기존 미래 날짜 판정", () => {
    expect(isExistingFutureDate("2026-12-26", "2026-12-06")).toBe(true);
    expect(isExistingFutureDate("2026-12-06", "2026-12-06")).toBe(false);
    expect(isExistingFutureDate(undefined, "2026-12-06")).toBe(false);
  });
  it("D2·D3: 5개 폼 noValidate + 수정 시 날짜 안내", () => {
    for (const f of ["stock", "crypto", "real-estate", "physical", "loan"]) {
      const src = readFileSync(`${dir}${f}-input.tsx`, "utf8");
      expect(src, f).toContain("<form noValidate");
      expect(src, f).toContain("isExistingFutureDate(editData?.");
    }
  });
  it("C1·C2 문구", () => {
    expect(PIN_MISMATCH_MESSAGE).toContain("입력해 주세요");
    expect(PIN_CONFIRM_DESC).toBe("같은 PIN을 한 번 더 입력해 주세요.");
  });
});
