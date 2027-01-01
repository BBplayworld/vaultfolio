import { describe, expect, it } from "vitest";
import { checkReply } from "../ai";
import { fallbackReply, replyProblem } from "../reply-shape";

const ASKED = [
  "비중을 다시 볼 때 어떤 기준으로 정하세요?",
  "한 종목 비중은 어느 정도까지 두는 편이세요?",
  "보통 얼마나 자주 다시 보세요?",
  "올해 반도체는 어떻게들 보세요?",
];

describe("코드가 쓰는 답(F1·F2)", () => {
  it.each(ASKED)("권유·숫자 없이 댓글 검사를 통과한다: %s", (q) => {
    const text = fallbackReply(q);
    for (const kind of ["first", "followup"] as const) {
      const r = checkReply({ text }, kind, "daon", [q], []);
      expect(r.ok ? "" : r.code).toBe("");
    }
    expect(text).not.toMatch(/\d|추천|사세요|파세요|오를|내릴/);
  });
});

describe("정도 물음(F3)", () => {
  const q = "한 종목 비중은 어느 정도까지 두는 편이세요?";
  it("'하나만' 같은 개수 말은 크기의 답이 아니다", () => {
    expect(replyProblem("겹치는 업종 가운데 하나만 남기는 식으로 적용해요. 어떤 때 지키기 어려웠나요?", q, q + " 업종")).toBe("empty");
  });
  it("크기를 말하면 통과한다", () => {
    expect(replyProblem("가장 큰 종목이 흔들려도 버틸 만큼까지만 두는 식으로 적용해요. 어떤 때 지키기 어려웠나요?", q, q)).toBeNull();
  });
});

describe("말로 푼 비율", () => {
  it("'열 칸 가운데 하나' 같은 답은 폐기하고, '업종 가운데 하나'는 비율로 보지 않는다", () => {
    const q = "한 종목 비중은 어느 정도까지 두세요?";
    expect(replyProblem("한 종목은 전체의 열 칸 가운데 하나 크기만큼만 잡아요. 어떤 때 지키기 어려웠나요?", q, q)).toBe("shape");
    expect(replyProblem("겹치는 업종 가운데 하나만 남길 만큼 작게 두는 식으로 해요. 어떤 때 지키기 어려웠나요?", q, q + " 업종")).not.toBe("shape");
  });
});
