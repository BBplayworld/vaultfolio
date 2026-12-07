// 5.249 U-1 — 바꾸기 완료 시 host의 history.go(-n)이 홈을 더보기로 되돌리지 않는다(finish가 카운터를 먼저 비운다)
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const src = readFileSync(join(process.cwd(), "src/hooks/use-restore-apply.ts"), "utf8");
const host = readFileSync(join(process.cwd(), "src/app/(main)/_components/header-menu/restore-entry-host.tsx"), "utf8");

describe("5.249 U-1 — 완료 시 history.go 미호출", () => {
  it("finish는 close() 전에 resetRestoreHistory()를 호출하고 이어서 home으로 이동한다", () => {
    const body = src.slice(src.indexOf("const finish"));
    const r = body.indexOf("resetRestoreHistory()");
    const c = body.indexOf("useRestoreFlowStore.getState().close()");
    const h = body.indexOf('navigate({ type: "home" })');
    expect(r).toBeGreaterThan(-1);
    expect(r).toBeLessThan(c);
    expect(c).toBeLessThan(h);
  });
  it("host는 pushed가 0이면 go를 호출하지 않는다(want < pushed일 때만)", () => {
    expect(host).toContain("else if (want < pushed)");
    expect(host).toContain("export function resetRestoreHistory() { pushed = 0; }");
  });
  it("파일 출처 2단계 제목은 '미리보기'", () => {
    const s = readFileSync(join(process.cwd(), "src/app/(main)/_components/header-menu/restore-screens.tsx"), "utf8");
    expect(s).toContain('title={isArchive ? "복원 미리보기" : "미리보기"}');
  });
});
