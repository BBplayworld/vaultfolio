// #577 QA D2 — 빈 값·후보 밖 값(Radix 숨은 native select의 마운트 시 change)은 사용자 선택이 아니다.
import { describe, expect, it } from "vitest";
import { isPickableLinkValue } from "@/app/(main)/_components/forms/trade/link-account-row";

describe("D2 isPickableLinkValue", () => {
  const inList = (v: string) => v === "none" || v === "cash:a";
  it("빈 값 무시", () => expect(isPickableLinkValue("", inList)).toBe(false));
  it("후보 밖 값 무시", () => expect(isPickableLinkValue("cash:zzz", inList)).toBe(false));
  it("후보 안 값·연결 안 함은 인정", () => {
    expect(isPickableLinkValue("cash:a", inList)).toBe(true);
    expect(isPickableLinkValue("none", inList)).toBe(true);
  });
});
