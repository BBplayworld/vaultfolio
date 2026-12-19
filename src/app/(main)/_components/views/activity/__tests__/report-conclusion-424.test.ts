import { describe, it, expect } from "vitest";
import { conclusionText } from "../asset-report-view";

// 5.268 #595: 평가어(소폭·꾸준히·아주 좋은 성과)와 5%/15% 구간을 폐지하고 사실 문장 4종 + 변동 없음으로 교체.
// 계산(allNet·allNetRate)은 불변 — 화면과 같은 식으로 입력을 만든다.
function pattern(totalCost: number, totalProfit: number, annualInterest: number) {
  const allNet = totalProfit - annualInterest;
  const allNetRate = totalCost > 0 ? (allNet / totalCost) * 100 : null;
  return { allNet, allNetRate, text: conclusionText(allNet, allNetRate, annualInterest) };
}

const BANNED = ["꾸준히", "좋은 성과", "소폭"];

describe("성적표 결론 문장 — 이자 없는 사용자(#424)", () => {
  it("현금만 → 변동 없음", () => {
    expect(pattern(5_000_000, 0, 0).text).toBe("아직 늘거나 줄어든 돈이 없어요.");
  });
  it("원가 0(비율 없음) → 변동 없음", () => {
    expect(pattern(0, 0, 0).text).toBe("아직 늘거나 줄어든 돈이 없어요.");
  });
  it("대출 없는 주식은 크기와 무관하게 사실 문장(늘었어요 / 줄었어요)", () => {
    expect(pattern(10_000_000, 300_000, 0).text).toBe("넣은 돈보다 늘었어요.");
    expect(pattern(10_000_000, 1_000_000, 0).text).toBe("넣은 돈보다 늘었어요.");
    expect(pattern(10_000_000, 2_000_000, 0).text).toBe("넣은 돈보다 늘었어요.");
    expect(pattern(10_000_000, -500_000, 0).text).toBe("넣은 돈보다 줄었어요.");
  });
  it("반올림 0원(소수 손익)은 변동 없음", () => {
    expect(pattern(5_000_000, 0.3, 0).text).toBe("아직 늘거나 줄어든 돈이 없어요.");
    expect(pattern(5_000_000, -0.4, 0).text).toBe("아직 늘거나 줄어든 돈이 없어요.");
  });
  it("이자 0 경로 문장에 '이자' 단어 없음", () => {
    for (const p of [0, 0.3, 300_000, 1_000_000, 2_000_000, -500_000]) {
      expect(pattern(10_000_000, p, 0).text).not.toContain("이자");
    }
  });
});

describe("성적표 결론 문장 — 이자 있는 경로", () => {
  const cases: Array<[string, number, number, number, string]> = [
    ["현금+대출(손익 0) → 이자만큼 줄어듦", 50_000_000, 0, 1_500_000, "이자를 빼면 넣은 돈보다 줄었어요."],
    ["대출 있는 주식 이익(이자 낸 뒤에도 +)", 100_000_000, 5_000_000, 2_000_000, "이자를 내고도 넣은 돈보다 늘었어요."],
    ["대출 있는 주식 이익 큼", 100_000_000, 25_000_000, 2_000_000, "이자를 내고도 넣은 돈보다 늘었어요."],
    ["대출 있는 주식 손실", 100_000_000, -3_000_000, 2_000_000, "이자를 빼면 넣은 돈보다 줄었어요."],
    ["이익이 이자보다 작음", 100_000_000, 1_000_000, 2_000_000, "이자를 빼면 넣은 돈보다 줄었어요."],
    ["대출 있음 원가 0(비율 없음)", 0, 0, 1_000_000, "이자를 빼면 넣은 돈보다 줄었어요."],
  ];
  it.each(cases)("%s", (_name, cost, profit, interest, expected) => {
    expect(pattern(cost, profit, interest).text).toBe(expected);
  });
});

describe("성적표 결론 문장 — 평가어 0(5.268)", () => {
  it("모든 경우의 문장에 꾸준히·좋은 성과·소폭이 없다", () => {
    for (const cost of [0, 10_000_000, 100_000_000]) {
      for (const profit of [-3_000_000, 0, 300_000, 25_000_000]) {
        for (const interest of [0, 2_000_000]) {
          const t = pattern(cost, profit, interest).text;
          for (const w of BANNED) expect(t).not.toContain(w);
        }
      }
    }
  });
});
