import { describe, expect, it } from "vitest";
import { checkReply } from "../ai";
import { buildAiPrompt } from "../ai-prompt";
import { answers, followShape } from "../followup";
import { splitSentences } from "../text";

// preview 실측 결함 — 지시문의 답 예시가 검사에 걸려 이어 댓글이 계속 폐기됐다. 예시는 검사를 통과해야 한다
describe("이어 댓글 지시문 예시", () => {
  it.each([
    ["어떤 기준으로 보세요", "업종이 서로 겹치지 않는지를 기준으로 봐요"],
    ["어느 정도가 좋을까요", "가장 큰 곳이 전체 반을 넘지 않게 두는 편이에요"],
    ["점검 주기는 어떻게 두세요", "분기에 한 번쯤 다시 보는 편이에요"],
  ])("%s", (q, first) => {
    expect(buildAiPrompt("followup", {})).toContain(first);
    const text = `${first}. 어떤 업종을 함께 보세요?`;
    const r = checkReply({ text }, "followup", "daon", [q, "두 회사를 같이 담고 있어요"]);
    expect(r).toMatchObject({ ok: true });
    expect(followShape(text)).toBeNull();
    expect(answers(q, splitSentences(text)[0])).toBe(true);
  });
});
