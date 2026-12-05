// 5.235 A2 절세 시뮬 수량 조작 버튼: ±5 제거, 남은 버튼 히트 40px(h-10/size-10)
// 선택 상태가 내부 useState라 SSR로 열 수 없어 소스 문자열로 고정한다(렌더 확인은 preview·ui-review).
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import path from "path";

const src = readFileSync(path.join(__dirname, "../tax-year-end-simulator.tsx"), "utf8");

describe("5.235 A2 수량 버튼", () => {
  it("±5 버튼 없음", () => {
    expect(src).not.toMatch(/qty [-+] 5\b/);
  });
  it("28px 버튼(h-7·size-7) 없음", () => {
    expect(src).not.toMatch(/\bh-7\b/);
    expect(src).not.toMatch(/\bsize-7\b/);
  });
  it("남은 조작 버튼 6개(전량·공제 한도 칩·-10·-1·+1·+10)가 40px", () => {
    const m = src.match(/\b(?:h-10|size-10)\b/g) ?? [];
    expect(m.length).toBe(6);
  });
});
