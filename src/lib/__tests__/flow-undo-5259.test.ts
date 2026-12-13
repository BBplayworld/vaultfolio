// #577 QA D1 — 반영 뒤 되돌리기는 어떤 잔액·금액 조합에서도 정확히 원래 잔액으로 돌아온다(계좌별 순변화 합산 후 한 번에 역가감).
import { describe, expect, it } from "vitest";
import { applyFlowItems, undoFlow, type FlowApplyItem } from "../trade/flow-record";
import { emptyData } from "./physical-fixtures";
import type { AssetData } from "@/types/asset";

const NOW = new Date("2026-12-13T03:00:00Z");
const TODAY = "2026-12-13";
const mk = (cash: number, loan: number, cur: "KRW" | "USD" = "KRW"): AssetData => ({
  ...emptyData(),
  cash: [{ id: "a", type: "bank", name: "주거래", balance: cash, currency: cur }],
  loans: [{ id: "l", type: "credit", name: "신용대출", balance: loan, interestRate: 4, startDate: "2025-01-01" }],
});
// 결정적 의사난수(mulberry32)
const rng = (seed: number) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

describe("D1 되돌리기 정확성", () => {
  it("재현: 현금 1,000,000 + 입금 1,564,214 출처 → 반영 → 되돌리기 = 1,000,000", () => {
    const r = applyFlowItems(mk(1_000_000, 0), [{ kind: "stock", side: "buy", broker: "삼성증권", source: { t: "deposit", cashId: "a" }, amount: 1_564_214 }], { today: TODAY, now: NOW });
    if (!r.ok) throw new Error(r.reason);
    const u = undoFlow(r.data, r.created);
    expect(u.data.cash[0].balance).toBe(1_000_000);
    expect(u.restored).toBe(2);
    expect(u.data.cashTransactions).toHaveLength(0);
  });

  it("property: 잔액<금액 포함 임의 조합, 출처(현금·입금·대출)·매수/매도별 되돌리면 원래 잔액·기록", () => {
    const rand = rng(577);
    const sources = ["cash", "deposit", "loan"] as const;
    for (let i = 0; i < 400; i++) {
      const cash0 = Math.floor(rand() * 3_000_000) + 1;
      const loan0 = Math.floor(rand() * 3_000_000);
      const n = 1 + Math.floor(rand() * 3);
      const items: FlowApplyItem[] = Array.from({ length: n }, () => {
        const side = rand() < 0.5 ? "buy" : "sell";
        const t = sources[Math.floor(rand() * 3)];
        const amount = Math.floor(rand() * 2_500_000) + 1;
        return { kind: rand() < 0.5 ? "stock" : "crypto", side, broker: "증권사", amount, source: t === "loan" ? { t, loanId: "l" } : { t, cashId: "a" } } as FlowApplyItem;
      });
      const base = mk(cash0, loan0);
      const r = applyFlowItems(base, items, { today: TODAY, now: NOW });
      if (!r.ok) continue; // 가드(잔액 부족·상환 초과)로 거절된 조합은 아무것도 적용되지 않는다
      const u = undoFlow(r.data, r.created);
      expect(u.skipped).toBe(0);
      expect(u.data.cash[0].balance).toBe(cash0);
      expect(u.data.loans[0].balance).toBe(loan0);
      expect(u.data.cashTransactions).toHaveLength(0);
      expect(u.data.loanTransactions).toHaveLength(0);
    }
  });

  it("USD 계좌(소수 하한 0.01)에서도 입금 출처 되돌리기가 원래 잔액", () => {
    const r = applyFlowItems(mk(500, 0, "USD"), [{ kind: "stock", side: "buy", broker: "증권사", source: { t: "deposit", cashId: "a" }, amount: 1_200.55 }], { today: TODAY, now: NOW });
    if (!r.ok) throw new Error(r.reason);
    expect(undoFlow(r.data, r.created).data.cash[0].balance).toBe(500);
  });
});
