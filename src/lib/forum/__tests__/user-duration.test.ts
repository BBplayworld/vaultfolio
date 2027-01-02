import { describe, expect, it, vi } from "vitest";
import { L3_INSTRUCTION, locateL3, runL3 } from "../story/l3";
import { checkStoryText, locateRule, splitSentences, whyOf } from "../story/text";

const OWNER = "5년 장기투자 중입니다.\n2027년은 큰 상승이 오겠죠? 미국 주식 지수 투자로 다들 언제까지 장기투자 하시나요?";

// 대표 지적(과잉 차단) — 기간·연도·햇수 같은 단순 숫자는 규칙에 걸리지 않는다
describe("기간·연도·햇수 일상 질문", () => {
  it.each([
    "5년 장기투자 중입니다.", "미국 주식 지수 투자로 다들 언제까지 장기투자 하시나요?", "10년 넘게 들고 갈 생각인데 괜찮을까요?", "2025년부터 모으기 시작했어요.",
    "2027년에는 계좌를 하나 더 만들어 볼까 해요.", "3개월째 적립 중이에요.", "20년 뒤 은퇴를 생각하고 있어요.", "다들 투자 기간을 몇 년으로 잡으세요?",
    "작년 12월에 처음 시작했어요.", "올해로 7년 차 직장인이에요.", "1년에 한 번 구성을 점검해요.", "30대 초반인데 장기로 가려고요.",
    "매달 25일에 적립하고 있어요.", "5년 동안 한 번도 팔지 않았어요.", "ISA 만기 3년이 지나면 어떻게 하시나요?", "연금저축은 55세까지 유지해야 한다더라고요.",
    "2030년까지는 지수 위주로 가 보려고 해요.", "작년에는 배당을 네 번 받았어요.", "처음 산 지 100일이 됐어요.", "장기투자라면 몇 년부터라고 보시나요?",
    "분기마다 한 번씩 살펴보는 편이에요.", "2008년 같은 시기를 겪어 보신 분 있나요?", "아이가 8살이 되면 계좌를 만들어 주려고요.",
  ])("통과: %s", (t) => expect(checkStoryText(t, false)).toEqual({ ok: true }));
  it("대표 예문 전체는 규칙(L1·L2)을 통과한다 — 숫자로 막지 않는다", () => {
    expect(checkStoryText(OWNER, false)).toEqual({ ok: true });
    expect(locateRule(OWNER, false)).toEqual([]);
    expect(L3_INSTRUCTION).toContain("숫자가 있다는 이유만으로 거절하지 않습니다");
  });
});

describe("팔지·사지 — 권하는 말은 그대로 거절", () => {
  it.each(["지금 팔지 마세요.", "이건 팔지 말까요?", "팔지 않는 게 좋아요.", "사지 않을까요?"])("거절: %s", (t) => expect(checkStoryText(t, false).ok).toBe(false));
});

describe("걸린 문장 위치", () => {
  it("문장 나누기와 규칙 위치·이유 코드", () => {
    expect(splitSentences(OWNER)).toHaveLength(3);
    expect(locateRule("5년째예요. 지금 안 담으면 늦어요 담아야 해요. 다들 어떠세요?", false)).toEqual([{ i: 1, why: "advice" }]);
    expect(locateRule("안녕하세요. 텔레그램으로 오세요.", false)).toEqual([{ i: 1, why: "contact" }]);
    expect([whyOf("price"), whyOf("action"), whyOf("private"), whyOf("zzz")]).toEqual(["predict", "advice", "private", "other"]);
  });
  it("AI 분류 거절은 문장 위치를 1회 호출로 받는다(전망 질문 문장만), 실패하면 빈 목록", async () => {
    let label = "";
    const classify = vi.fn(async (req: { 문장?: string[] }) => (req.문장 ? JSON.stringify([{ i: 1, label: "price" }, { i: 9, label: "price" }, { i: 0, label: "none" }]) : "price"));
    expect(await runL3(classify, async () => true, OWNER, 100, 100, (l) => { label = l; })).toBe("labelReject");
    expect(await locateL3(classify, async () => true, OWNER, label)).toEqual([{ i: 1, why: "predict" }]);
    expect(classify).toHaveBeenCalledTimes(2);
    expect(await locateL3(async () => "잘못된 응답", async () => true, OWNER, "price")).toEqual([]);
    expect(await locateL3(classify, async () => true, "2027년은 오르겠죠?", "price")).toEqual([{ i: 0, why: "predict" }]);
    expect(classify).toHaveBeenCalledTimes(2);
  });
});
