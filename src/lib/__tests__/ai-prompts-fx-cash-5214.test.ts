// 5.214 A1 — AI 프롬프트 외화 현금 원화 환산(주식과 같은 환율 규칙)
import { describe, expect, it, vi } from "vitest";
import { AI_PROMPT_TEMPLATES } from "@/lib/ai-prompts";
import { emptyData } from "@/lib/__tests__/physical-fixtures";

const summary = {
  totalValue: 1, totalCost: 1, totalProfit: 0, totalProfitRate: 0, realEstateValue: 0, realEstateCost: 0, realEstateProfit: 0,
  stockValue: 0, stockCost: 0, stockProfit: 0, stockCurrencyGain: 0, stockFxProfit: 0, cryptoValue: 0, cryptoCost: 0, cryptoProfit: 0,
  physicalValue: 0, physicalCost: 0, physicalProfit: 0, cashValue: 1, loanBalance: 0, tenantDepositTotal: 0, netAsset: 1,
  realEstateCount: 0, stockCount: 0, cryptoCount: 0, cashCount: 3, loanCount: 0, physicalCount: 0,
};

const cash = [
  { id: "C1", name: "달러예금", balance: 1000, currency: "USD", type: "bank" },
  { id: "C2", name: "엔예금", balance: 100000, currency: "JPY", type: "bank" },
  { id: "C3", name: "원화", balance: 1000000, currency: "KRW", type: "bank" },
];

function gen(rates?: { USD: number; JPY: number }, extra: Record<string, unknown> = {}) {
  const data = { ...emptyData(), cash, ...extra } as never;
  return AI_PROMPT_TEMPLATES[0].generate({ data, summary, exchangeRates: rates } as never);
}
const line = (out: string, name: string) => out.split("\n").find((l) => l.includes(name)) ?? "";

describe("A1 외화 현금 프롬프트", () => {
  it("USD 1,000 × 1,400 = 140만원, JPY 100,000 × 9 = 90만원, KRW는 100만원", () => {
    const out = gen({ USD: 1400, JPY: 900 });
    expect(line(out, "달러예금")).toBe("  • 달러예금 (USD): 140만원");
    expect(line(out, "엔예금")).toBe("  • 엔예금 (JPY): 90만원");
    expect(line(out, "원화")).toBe("  • 원화: 100만원");
  });
  it("환율 없으면 배수 1(주식과 같은 대체 규칙)", () => {
    const out = gen(undefined);
    expect(line(out, "달러예금")).toContain("(USD): 1,000원");
    expect(line(out, "원화")).toBe("  • 원화: 100만원");
  });
  it("대출 연계 예금(연계 줄·담보 섹션)도 같은 환산", () => {
    const loans = [{ id: "L1", name: "예금담보", type: "secured", balance: 7000000, interestRate: 4, linkedCashId: "C1" }];
    const out = gen({ USD: 1400, JPY: 900 }, { loans });
    expect(out).toContain("연계 예금: 달러예금 (140만원)");
    expect(out).toContain('예금 "달러예금" (140만원)');
    expect(out).toContain("담보비율 500.0%");
  });
  it("프롬프트 생성 중 네트워크 호출 0", () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    gen({ USD: 1400, JPY: 900 });
    expect(f).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
