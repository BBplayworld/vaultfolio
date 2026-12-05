// 5.223 qa FAIL: 설치 흐름 설명의 줄바꿈이 main(8e61b34)과 동일해야 한다(웰컴 DOM diff 0, C25)
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const src = readFileSync(path.join(process.cwd(), "src/app/(main)/_components/pwa/pwa-install-flow.tsx"), "utf8");
const dialog = readFileSync(path.join(process.cwd(), "src/components/ui/dialog.tsx"), "utf8");

describe("pwa-install-flow 설명 줄바꿈", () => {
  it("break-normal 없음(keep-all 상속 유지)", () => {
    expect(src).not.toContain("break-normal");
    expect(dialog).toContain("break-keep");
  });
  it("main에 text-pretty가 없던 2곳은 text-wrap으로 상쇄", () => {
    expect(src).toMatch(/break-keep text-wrap mt-1/);
    expect(src).toMatch(/leading-relaxed mt-1 text-wrap"/);
  });
});
