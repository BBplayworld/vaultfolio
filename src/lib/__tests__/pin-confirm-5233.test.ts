import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PIN_MISMATCH_MESSAGE, resolvePinConfirm } from "@/lib/pwa/pin-confirm";

describe("앱 잠금 PIN 2회 확인(#493)", () => {
  it("첫 입력은 다시 입력 단계로", () => expect(resolvePinConfirm(null, "1234")).toEqual({ kind: "ask-again", first: "1234" }));
  it("일치하면 저장", () => expect(resolvePinConfirm("1234", "1234")).toEqual({ kind: "save", pin: "1234" }));
  it("불일치하면 처음부터", () => {
    expect(resolvePinConfirm("1234", "1243")).toEqual({ kind: "mismatch" });
    expect(PIN_MISMATCH_MESSAGE).toContain("다시 입력");
  });
  it("설정 화면은 확인 단계를 거쳐 기존 setPwaAuthPin만 호출", () => {
    const src = readFileSync("src/app/(main)/_components/header-menu/settings-page.tsx", "utf8");
    expect(src).toContain("resolvePinConfirm(firstPin, authPin)");
    expect(src.match(/setPwaAuthPin\(/g)?.length).toBe(1);
  });
});
