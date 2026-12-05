import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// 5.230 #485 — 간편 공유 창은 같은 비밀을 'PIN' 한 가지로만 부른다.
describe("간편 공유 창 용어(5.230)", () => {
  const src = readFileSync(join(process.cwd(), "src/app/(main)/_components/header-menu/tool-menu.tsx"), "utf8");
  it("'비밀번호' 0, 입력 칸 라벨은 PIN", () => {
    expect(src).not.toContain("비밀번호");
    expect(src).toMatch(/PIN <span[^>]*>\(4자리, 필수\)/);
  });
});
