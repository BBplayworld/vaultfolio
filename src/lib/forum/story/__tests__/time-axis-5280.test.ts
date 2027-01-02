import { describe, expect, it } from "vitest";
import { JUDGE_INSTRUCTION } from "../ai-prompt";
import { answers, axisGuide, fallbackReply, replyProblem, timeAxis } from "../reply-shape";

const HOLD = "다들 얼마나 오래 들고 가세요?";
const FREQ = "다들 계좌를 얼마나 자주 확인하세요?";
const holdSay = "저는 10년 이상을 보고 담았어요. 처음 담은 계기는 무엇이었어요?";
const freqSay = "저는 석 달에 한 번쯤 봐요. 처음 담은 계기는 무엇이었어요?";

describe("보유 기간 물음과 점검 주기 물음", () => {
  it("물음 유형을 나눈다 — 물음이 아닌 문장의 신호는 보지 않는다", () => {
    for (const q of [HOLD, "언제까지 장기투자 하시나요?", "몇 년 보세요?", "이거 계속 들고 가세요?"]) expect(timeAxis(q), q).toBe("hold");
    for (const q of [FREQ, "하루에 몇 번 보세요?", "점검 주기가 어떻게 되세요?"]) expect(timeAxis(q), q).toBe("freq");
    for (const q of ["5년 장기투자 중입니다. 어떤 종목을 좋아하세요?", "장기 투자하면서 뭘 보세요?", "비중은 어느 정도 두세요?"]) expect(timeAxis(q), q).toBeNull();
  });
  it("다른 축의 답은 폐기한다", () => {
    for (const t of [freqSay, "저는 일 년에 한 번 확인해요. 어떠세요?", "저는 해마다 다시 정해요. 어떠세요?", "저는 자주 보는 편이에요. 어떠세요?"]) {
      expect(replyProblem(t, HOLD), t).toBe("empty");
      expect(answers(HOLD, t.split(".")[0]), t).toBe(false);
    }
    expect(replyProblem(holdSay, FREQ)).toBe("empty");
    expect(answers(FREQ, "저는 몇 해는 두고 보려고 해요.")).toBe(false);
  });
  it("맞는 축의 답은 통과한다", () => {
    expect(replyProblem(holdSay, HOLD)).not.toBe("empty");
    expect(replyProblem(freqSay, FREQ)).not.toBe("empty");
    expect(answers(HOLD, "저는 5년 넘게 두고 해마다 다시 봐요.")).toBe(true);
    expect(answers("얼마나 오래 담아 두세요?", "저는 몇 해는 두려고 해요.")).toBe(true); // 크기(%)를 요구하지 않는다
  });
  it("'쓸 돈이 생기기 전까지'도 기간 답이다(preview 원문)", () => {
    for (const t of ["필요한 자금이 생기기 전까지 그대로 두는 편이에요.", "목돈이 필요해질 때까지는 길게 가져가려고 해요.", "쓸 일이 생기기 전까지는 두려고 해요."]) expect(answers(HOLD, t), t).toBe(true);
  });
  it("고정 답도 물음 유형에 맞고, 모두 규칙을 통과한다", () => {
    for (const asked of [HOLD, FREQ]) {
      const said: string[] = [];
      for (let i = 0; i < 4; i++) {
        const line = fallbackReply(asked, said, `s${i}`)!;
        expect(line, asked).toBeTruthy();
        expect(replyProblem(line, asked), line).toBeNull();
        said.push(line);
      }
      expect(new Set(said).size).toBe(4);
    }
  });
  it("때를 묻는 글만 모델 입력에 답하는 축을 넣는다", () => {
    expect(axisGuide(HOLD).답하는법).toContain("보유 기간");
    expect(axisGuide(FREQ).답하는법).toContain("점검 주기");
    expect(axisGuide("비중은 어느 정도 두세요?")).toEqual({});
  });
  it("판정 지시에 축 기준이 있다", () => { expect(JUDGE_INSTRUCTION).toContain("물은 것(기간·주기·크기)과 다른 축으로 답하면 false"); });
});
