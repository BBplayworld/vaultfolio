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
  it("main에 text-pretty가 없던 iOS 가이드 설명은 text-wrap으로 상쇄(5.262: 첫 화면 설명은 #584로 교체되어 text-pretty)", () => {
    expect(src).toMatch(/leading-relaxed mt-1 text-wrap"/);
  });
});

describe("#589 iOS 가이드 머리 문장", () => {
  it("문장은 INSTALL_COPY에서만 오고 직접 쓴 설명·'1분 만에'는 없다", () => {
    const copy = readFileSync(path.join(process.cwd(), "src/app/(main)/_components/pwa/install-steps.tsx"), "utf8");
    expect(src).toContain("{INSTALL_COPY.iosHead}");
    expect(src).not.toContain("1분 만에");
    expect(src).not.toContain("보안 규정");
    expect(copy).toContain('iosHead: "iOS는 공유 메뉴에서 홈 화면에 추가해요"');
  });
});
