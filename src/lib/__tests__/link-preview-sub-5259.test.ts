// #577 U3 — 미리보기 보조 문구가 실제 before/after·상환·부족분 처리와 맞는다(6분기)
import { describe, expect, it, vi, afterEach } from "vitest";
import { evaluateLink, linkPreviewText } from "@/lib/trade/link-text";
import type { AssetData } from "@/types/asset";

afterEach(() => vi.useRealTimers());
const data = (balance: number, loan = 3_000_000): AssetData => ({
  realEstate: [], stocks: [], crypto: [], cash: [{ id: "a", type: "bank", name: "주거래", balance, currency: "KRW" }],
  loans: [{ id: "l", type: "credit", name: "신용대출", balance: loan, interestRate: 3, startDate: "2025-01-01" }],
  yearlyNetAssets: [], transactions: [], cashTransactions: [], loanTransactions: [], cryptoTransactions: [],
  lastUpdated: "x", nickname: "", ...{},
});
const trade = (o = {}) => ({ type: "buy" as const, quantity: 10, price: 100_000, currency: "KRW" as const, date: "2026-11-10", name: "삼성", ...o });
const sub = (d: AssetData, t: ReturnType<typeof trade>, o = {}) => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-12T03:00:00Z"));
  const ev = evaluateLink(d, t, "cash:a", true, o);
  if (ev.state !== "ok") throw new Error(JSON.stringify(ev));
  return linkPreviewText(ev, t.type, false);
};

describe("linkPreviewText 6분기", () => {
  it("일반 매수·매도는 기존 문구", () => {
    expect(sub(data(10_000_000), trade()).sub).toBe("거래 금액만큼 현금이 줄어요");
    expect(sub(data(10_000_000), trade({ type: "sell" })).sub).toBe("거래 금액만큼 현금이 늘어요");
  });
  it("상환 일부: 대금 중 일부를 상환에 쓴다고 안내, 숫자는 입금-상환", () => {
    const p = sub(data(10_000_000), trade({ type: "sell" }), { repay: { loanId: "l", amount: 400_000 } });
    expect(p.main).toEqual(["주거래", "10,000,000원", "10,600,000원"]);
    expect(p.sub).toBe("대금 중 400,000원은 신용대출 상환에 써요");
  });
  it("상환 전액: 현금 변화 0이면 '늘어요'가 나오지 않는다", () => {
    const p = sub(data(3_000_000), trade({ type: "sell" }), { repay: { loanId: "l", amount: 1_000_000 } });
    expect(p.main[1]).toBe("3,000,000원");
    expect(p.main[2]).toBe("3,000,000원");
    expect(p.sub).toBe("대금 전부를 신용대출 상환에 써요");
    expect(p.sub).not.toContain("늘어요");
  });
  it("부족분 입금: 잔액이 1원이 되어도 '줄어요'가 아니라 입금 기록 안내", () => {
    const p = sub(data(300_000), trade(), { supply: { mode: "deposit" } });
    expect(p.main[2]).toBe("1원");
    expect(p.sub).toBe("부족한 700,001원은 입금으로 함께 기록해요");
  });
  it("부족분 대출", () => {
    const p = sub(data(300_000), trade(), { supply: { mode: "loan", loanId: "l" } });
    expect(p.sub).toBe("부족한 700,001원은 신용대출에서 빌려 채워요");
  });
  it("수수료 꼬리는 새 문구에도 붙는다", () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-12T03:00:00Z"));
    const ev = evaluateLink(data(300_000), trade(), "cash:a", true, { supply: { mode: "deposit" } });
    if (ev.state !== "ok") throw new Error();
    expect(linkPreviewText(ev, "buy", true).sub.endsWith(" (수수료 포함)")).toBe(true);
  });
});
