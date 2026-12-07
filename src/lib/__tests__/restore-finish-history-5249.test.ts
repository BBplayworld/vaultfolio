// 5.249 U-1 — 바꾸기 완료 시 host의 history.go(-n)이 홈을 더보기로 되돌리지 않는다(finish가 카운터를 먼저 비운다)
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const src = readFileSync(join(process.cwd(), "src/hooks/use-restore-apply.ts"), "utf8");
const host = readFileSync(join(process.cwd(), "src/app/(main)/_components/header-menu/restore-entry-host.tsx"), "utf8");

describe("5.249 U-1 — 완료 시 history.go 미호출", () => {
  // 5.250(#541): 카운터 선비움이 resetRestoreHistory → rewindRestoreHistory(되감은 뒤 홈)로 바뀜. 실행 검증은 restore-finish-history-5250
  it("finish는 close() 전에 rewindRestoreHistory()로 카운터를 비우고, 홈 이동은 그 콜백 안에서 한다", () => {
    const body = src.slice(src.indexOf("const finish"));
    const r = body.indexOf("rewindRestoreHistory(");
    const h = body.indexOf('navigate({ type: "home" })');
    const c = body.indexOf("useRestoreFlowStore.getState().close()");
    expect(r).toBeGreaterThan(-1);
    expect(r).toBeLessThan(h);
    expect(h).toBeLessThan(c);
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
