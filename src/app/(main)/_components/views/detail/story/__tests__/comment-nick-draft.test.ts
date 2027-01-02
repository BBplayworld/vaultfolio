// 5.280 qa D1 — 댓글 닉네임 입력은 로컬 초안(키 입력마다 자산 닉네임 저장 금지), 칸은 저장된 닉네임이 없는 동안 유지, D3 줄바꿈
/* eslint-disable security/detect-non-literal-fs-filename -- 테스트가 저장소 소스를 읽는다 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const src = (f: string) => readFileSync(path.resolve(__dirname, "..", f), "utf8");
describe("댓글 닉네임 초안", () => {
  const v = src("story-view.tsx");
  it("입력 onChange는 초안만 바꾸고 저장은 올리기 성공 뒤에만", () => {
    expect(v).toContain("setNickDraft(sanitizeNickname(e.target.value))");
    expect(v).not.toMatch(/onChange=\{\(e\) => setNickname\(/);
    const sendBody = v.slice(v.indexOf("const send = () =>"));
    expect(sendBody.indexOf("storyActions.comment")).toBeLessThan(sendBody.indexOf("saveNick("));
    expect(v).toMatch(/if \(!savedCheck\.ok\) saveNick\(tmp\.nick\)/);
  });
  it("칸 표시는 저장된 닉네임 기준(초안이 유효해져도 사라지지 않음)", () => {
    expect(v).toContain("const showNickInput = !savedCheck.ok");
    expect(v).toMatch(/\{showNickInput && \(/);
  });
  it("D3: 규칙 카드·AI 종합 문구·댓글 안내·AI 하단 문구에 break-keep", () => {
    expect(v.match(/break-keep[^"]*\[overflow-wrap:anywhere\]|\[overflow-wrap:anywhere\][^"]*break-keep/g)?.length ?? 0).toBeGreaterThanOrEqual(5);
    expect(src("story-card.tsx")).toMatch(/data-testid="story-ai-footnote" className="[^"]*break-keep/);
  });
  it("글쓰기 ③ 닉네임 칸도 로컬 초안(올리기 성공 뒤 저장)", () => {
    const w = src("story-write-sheet.tsx");
    expect(w).toContain("setNickDraft(sanitizeNickname(e.target.value))");
    expect(w).not.toMatch(/onChange=\{\(e\) => setNickname\(/);
    expect(w.indexOf("storyActions.post(")).toBeLessThan(w.indexOf("saveNick("));
  });
  it("D3: AI 하단 자세히·접기 nowrap, 닉네임 상태 줄 break-keep", () => {
    expect(src("story-card.tsx").match(/whitespace-nowrap/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(v).toMatch(/role="status" className="break-keep/);
  });
});
