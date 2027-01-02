import { describe, expect, it } from "vitest";
import { checkReply } from "../ai";
import { buildFirstInput, buildReplyPrompt } from "../ai-prompt";
import { META_RE } from "../voice-rules";

const BODY = "QA 점검 글이에요. 두 종목 비중을 어떻게 보는지 궁금해요";
const run = (text: string, body = BODY, attached: string[] = []) => checkReply({ text }, "first", "gaon", [body], attached);

describe("AI 첫 댓글 — 지어낸 보유·글에 없는 주제·관찰 말투·계좌 자격", () => {
  it("QA 재현 원문 차단", () => {
    expect(run("환율이랑 금리가 움직일 때마다 어떻게 흘러갈지 궁금해지더라고요. 저도 비슷한 비율로 채워두었는데 요즘엔 지켜보는 중이에요.").ok).toBe(false);
  });
  it.each([
    ["저도 비슷한 비율로 채워두었는데 지켜보는 중이에요.", "own"],
    ["저도 반도체로 담고 있어요. 어떻게 보세요?", "own"],
    ["저는 요즘 두 종목을 들고 있어요.", "own"],
    ["저도 이 비중 문제를 고민해 본 적이 있어요.", "own"],
    ["비율을 맞추는 과정이 쉽지 않아서 저도 계속 지켜보고 있어요.", "own"],
    ["환율은 어떻게 보고 계세요?", "topic"],
    ["두 비중이 궁금해지더라고요.", "obs"],
  ])("폐기: %s → %s", (t, code) => expect(run(t)).toMatchObject({ ok: false, code }));
  it("IRP로 해외 개별주는 입력에 IRP가 있어도 폐기", () => {
    expect(run("IRP로 해외 개별주를 보는 분도 궁금해요. 어떤 이유로 골랐어요?", "IRP로 해외 개별주를 어떻게 보는지 궁금해요").ok).toBe(false);
  });
  it("글 주제에 맞는 댓글과 글에 있는 주제어는 통과", () => {
    expect(run("두 종목 비중은 저도 궁금했던 점이에요. 어떤 기준으로 정하셨어요?")).toMatchObject({ ok: true });
    expect(run("환율은 저도 궁금했던 점이에요. 어떻게 보세요?", "환율이 신경 쓰여요")).toMatchObject({ ok: true });
  });
  it.each(["저도 이 점이 궁금해서 계속 생각하고 있어요.", "저도 한 분야가 커서 비슷한 생각을 해 봤어요."])("보유 주장이 아닌 소감은 통과: %s", (t) => expect(run(t)).toMatchObject({ ok: true }));
  it("첫 댓글 입력·지시에 페르소나 관심사와 1인칭 경험 요청이 없다", () => {
    const input = buildFirstInput("etc" as never, [], BODY, "holdings");
    expect(JSON.stringify(input)).not.toMatch(/환율|금리|focus|viewpoint/);
    expect(buildReplyPrompt("first", input)).not.toContain("저도 비슷했어요");
  });
  it("'글 써 봐요' 류 도입 검출", () => expect(META_RE.test("글 써 봐요")).toBe(true));
});
