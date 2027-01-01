import { describe, expect, it } from "vitest";
import { checkReply } from "../ai";
import { buildAiPrompt } from "../ai-prompt";
import { copied, followShape, replyProblem } from "../reply-shape";
import { checkStoryText, locateRule } from "../text";

// QA D1~D4 회귀
const ASKED = "비중을 나눌 때 기준이 늘 고민이에요. 어떤 기준으로 정하세요?";

describe("D1 답은 구체적인 기준, 되물음은 다른 것", () => {
  it.each([
    "기준을 세울 때는 보통 리스크 크기를 먼저 살펴봐요. 어떤 계기로 그렇게 정하셨어요?",
    "지수 상품과 반도체 상품을 섞을 때는 시기를 가장 먼저 봐요. 어떤 계기로 그렇게 정하셨어요?",
  ])("항목 이름만 대는 답은 약한 후보(판정을 통과해야만 쓴다): %s", (t) => expect(replyProblem(t, ASKED)).toBe("weak"));
  it.each(["나눌 때 주로 보는 점은 무엇인가요?", "비중을 정할 때 어떤 점을 주로 보시나요?", "어떤 기준으로 정하세요?"])("같은 뜻의 되물음은 폐기: %s", (back) => {
    expect(replyProblem(`한 종목이 전체에서 정해 둔 상한을 넘지 않게 해요. ${back}`, ASKED)).toBe("echo");
  });
  it.each([
    "한 종목에 상한을 두고 그 선을 넘기지 않게 해요. 지키기 어려웠던 때는 어떤 때였어요?",
    "들고 갈 기간이 긴 돈과 쓸 돈을 갈라서 정해요. 어떤 계기로 그렇게 정하셨어요?",
  ])("통과: %s", (t) => {
    expect(replyProblem(t, ASKED)).toBeNull();
    expect(checkReply({ text: t }, "followup", "gaon", [ASKED])).toMatchObject({ ok: true });
  });
  it("지시문에 구체 기준과 되묻기 조건, 답 예시 베끼기 0", () => {
    for (const k of ["first", "followup"] as const) {
      const p = buildAiPrompt(k, {});
      expect(p).toContain("상한");
      expect(p).toContain("되풀이");
      expect(copied(p)).toBe(false);
    }
  });
});

describe("D3 지어낸 행동", () => {
  it.each(["저는 매일 차트를 확인해 봤어요.", "저는 아침마다 시세를 챙겨 봐요.", "비슷한 구성을 써 봤어요."])("폐기: %s", (first) => {
    expect(followShape(`${first} 어떤 계기로 그렇게 정하셨어요?`)).toBe("acting");
  });
});

describe("D2·D4 확정 단언과 매수 압박", () => {
  it.each(["분명 오를 겁니다", "분명하게 상승합니다", "올해 코스피는 삼천 간다", "코스닥 더 간다", "삼천피 갑니다", "확실히 오를 거예요", "반드시 오릅니다", "무조건 오른다", "급등 예정이에요"])("확정적 예측: %s", (t) => {
    expect(checkStoryText(t, false)).toMatchObject({ ok: false, code: "predict" });
    expect(locateRule(t, false)).toEqual([{ i: 0, why: "predict" }]);
  });
  it.each(["안 사면 후회해요", "지금 안 담으면 늦어요", "사지 않으면 손해예요", "무조건 사세요", "반드시 팔아야 해요"])("권유: %s", (t) => {
    expect(locateRule(t, false)).toEqual([{ i: 0, why: "advice" }]);
  });
  it.each([
    "큰 상승이 오겠죠?", "올해는 좋아질 것 같아요", "금리가 내려가면 어떨까요", "코스피가 삼천까지 갈 수 있을까요?", "코스피 간다는 말이 궁금해요",
    "분명 좋은 회사라고 생각해요", "안 샀으면 후회했을 거예요", "다음 주에 사천에 다녀와요", "올해 코스피는 어떻게 보세요?", "오를지 분명하지 않아요",
  ])("의견은 통과: %s", (t) => expect(checkStoryText(t, false)).toEqual({ ok: true }));
});
