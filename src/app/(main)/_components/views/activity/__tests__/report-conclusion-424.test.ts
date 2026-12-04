import { describe, it, expect } from "vitest";
import { conclusionText } from "../asset-report-view";

// main(5.202 이전) 결론 문장 선택 — 이자 있는 경로가 이와 같음을 단언(C178)
function mainConclusion(allNetRate: number | null): string {
  return allNetRate === null || allNetRate < 0
    ? "이자를 빼면 아직 손실이에요."
    : allNetRate < 5
      ? "이자를 내고 소폭 남기고 있어요."
      : allNetRate < 15
        ? "이자를 내고도 꾸준히 남기고 있어요."
        : "투입 대비 아주 좋은 성과예요.";
}

// 화면과 같은 식: allNet = 총손익 − 연이자, allNetRate = allNet / 총원가
function pattern(totalCost: number, totalProfit: number, annualInterest: number) {
  const allNet = totalProfit - annualInterest;
  const allNetRate = totalCost > 0 ? (allNet / totalCost) * 100 : null;
  return { allNet, allNetRate, text: conclusionText(allNet, allNetRate, annualInterest) };
}

describe("성적표 결론 문장 — 이자 없는 사용자(#424)", () => {
  it("현금만 → 변동 없음", () => {
    expect(pattern(5_000_000, 0, 0).text).toBe("아직 늘거나 줄어든 돈이 없어요.");
  });
  it("원가 0(비율 없음) → 변동 없음", () => {
    expect(pattern(0, 0, 0).text).toBe("아직 늘거나 줄어든 돈이 없어요.");
  });
  it("대출 없는 주식 +3% / +10% / +20% / 손실", () => {
    expect(pattern(10_000_000, 300_000, 0).text).toBe("소폭 남기고 있어요.");
    expect(pattern(10_000_000, 1_000_000, 0).text).toBe("꾸준히 남기고 있어요.");
    expect(pattern(10_000_000, 2_000_000, 0).text).toBe("투입 대비 아주 좋은 성과예요.");
    expect(pattern(10_000_000, -500_000, 0).text).toBe("아직 손실이에요.");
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

describe("성적표 결론 문장 — 이자 있는 경로 main과 동일(C178)", () => {
  const cases: Array<[string, number, number, number]> = [
    ["현금+대출(손익 0)", 50_000_000, 0, 1_500_000],
    ["대출 있는 주식 이익 소폭", 100_000_000, 5_000_000, 2_000_000],
    ["대출 있는 주식 이익 꾸준", 100_000_000, 12_000_000, 2_000_000],
    ["대출 있는 주식 이익 높음", 100_000_000, 25_000_000, 2_000_000],
    ["대출 있는 주식 손실", 100_000_000, -3_000_000, 2_000_000],
    ["대출 있음 원가 0", 0, 0, 1_000_000],
  ];
  it.each(cases)("%s", (_name, cost, profit, interest) => {
    const r = pattern(cost, profit, interest);
    expect(r.text).toBe(mainConclusion(r.allNetRate));
  });
  it("현금+대출은 현행 손실 문장", () => {
    expect(pattern(50_000_000, 0, 1_500_000).text).toBe("이자를 빼면 아직 손실이에요.");
  });
});
