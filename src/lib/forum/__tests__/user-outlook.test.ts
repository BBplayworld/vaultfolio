import { describe, expect, it } from "vitest";
import { L3_INSTRUCTION } from "../story/l3";
import { checkStoryText, reasonLine, WHY_LINE } from "../story/text";
import { validateHumanText } from "../validate";

// 대표 결정 — 의견으로 보이는 시장 전망은 허용, 권유·확정·보장·목표가는 계속 거절
describe("의견 전망 허용", () => {
  it.each([
    "큰 상승이 오겠죠?", "올해는 좋아질 것 같아요", "금리가 내려가면 어떨까요", "반도체 전망이 궁금해요", "하반기에는 반등할 것 같기도 해요",
    "고점 아닌가요", "내년에는 조금 오를 것 같아요", "당분간 약세일까 봐 걱정이에요", "실적 예상이 좋다던데 다들 어떻게 보세요", "2027년은 큰 상승이 오겠죠?",
    "급락이 또 올까 걱정돼요", "배당주가 저평가된 느낌이에요", "원금보장형 상품도 같이 담고 있어요", "월 50만 원씩 모아 가요", "작년에는 두 배가 됐어요", "처음 산 지 100일 만에 올라서 놀랐어요",
  ])("통과: %s", (t) => expect(checkStoryText(t, false)).toEqual({ ok: true }));
  it.each([
    "지금 사세요", "얼른 파세요", "지금 들어가야 해요", "무조건 오른다", "확실히 오를 거예요", "이 회사는 올해 안에 두 배는 갈 거예요.",
    "상승 확정입니다", "수익 보장합니다", "100% 올라요", "오를 수밖에 없어요", "목표가 10만원", "목표 주가는 높아요", "8만전자 갑니다",
    "10만 원 돌파합니다", "코스피 3000 간다", "내일 폭락합니다", "급등 예정이에요",
  ])("거절: %s", (t) => expect(checkStoryText(t, false).ok).toBe(false));
  it("이유 문구와 AI 분류 지시, AI 출력 검사는 그대로", () => {
    expect(WHY_LINE.predict).toBe("확정적 예측으로 읽혀요");
    expect(reasonLine("predict")).toContain("확정적 예측");
    expect(L3_INSTRUCTION).toContain("의견·질문 형태의 전망은 none");
    for (const t of ["올해는 반등할 것 같아요", "전망이 밝다는 쪽이 있어요", "곧 오를 것 같아요"]) expect(validateHumanText(t).ok, t).toBe(false);
  });
});
