// 5.238 #517 후속 — interaction.md 보완 4건 (단일 출처 문서가 신규 UI에 충분하도록)
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const doc = readFileSync(path.resolve(__dirname, "../../../.claude/_knowledge/interaction.md"), "utf8");

describe("interaction.md", () => {
  it("memory 브랜치 경로(.memory/issues)를 가리키지 않는다", () => {
    expect(doc).not.toContain(".memory/issues");
  });
  it("텍스트 링크·행·접기 행 = G4(tap-row)로 실제 코드와 일치", () => {
    expect(doc).toContain("텍스트 링크·행·접기 행 = G4");
    expect(doc).not.toContain("텍스트 링크·폼 입력");
  });
  it("tap-row는 행 전용, 소형 아이콘·칩·카드형은 G1~G3 필수", () => {
    expect(doc).toContain("tap-row는 행 전용");
    expect(doc).toContain("소형 아이콘·칩·카드형은 G1~G3 필수");
  });
  it("채움 모션은 알약·인증카드 전용, stagger 대상 추가는 문서에 먼저 기록", () => {
    expect(doc).toContain("채움 모션은 하단 알약·인증카드 전용");
    expect(doc).toContain("stagger 대상 추가는 이 문서에 먼저 기록");
  });
  it("진입 애니메이션은 fill-mode backwards(fixed 기준 박스 회귀 방지)", () => {
    expect(doc).toContain("backwards");
  });
});
