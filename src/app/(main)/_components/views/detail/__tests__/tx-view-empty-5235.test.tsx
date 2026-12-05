// 5.235 B 거래 내역 빈 목록 — 전체 0건(기록 없음) vs 필터 결과 0건(조건 불일치) 문구 구분
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "fs";
import path from "path";

const h = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  target: {} as Record<string, string>,
}));
vi.mock("@/contexts/asset-data-context", () => ({
  useAssetData: () => ({ assetData: h.data }),
}));
vi.mock("@/stores/cash-tx-view-store", () => ({ useCashTxViewStore: (sel: (s: unknown) => unknown) => sel({ target: h.target }) }));
vi.mock("@/stores/crypto-tx-view-store", () => ({ useCryptoTxViewStore: (sel: (s: unknown) => unknown) => sel({ target: h.target }) }));
vi.mock("@/stores/loan-tx-view-store", () => ({ useLoanTxViewStore: (sel: (s: unknown) => unknown) => sel({ target: h.target }) }));
vi.mock("../../../forms/asset-update/relink/relink-entry", () => ({ RelinkEntry: () => null }));
vi.mock("../../../layout/navigation/asset-dispatch", () => ({
  dispatchAddCryptoTx: vi.fn(), dispatchAddCashTx: vi.fn(), dispatchAddLoanTx: vi.fn(),
}));

import { CashTxView } from "../cash-tx/cash-tx-view";
import { CryptoTxView } from "../crypto-tx/crypto-tx-view";
import { LoanTxView } from "../loan-tx/loan-tx-view";

const FILTERED = "이 조건에 맞는 기록이 없어요";
const base = { realEstate: [], stocks: [], transactions: [], yearlyNetAssets: [] };

describe("5.235 B 빈 목록 문구", () => {
  beforeEach(() => { h.target = {}; });

  it("현금: 전체 0건 = 아직 기록 없음", () => {
    h.target = { cashId: "c1", name: "통장" };
    h.data = { ...base, cash: [{ id: "c1", name: "통장", balance: 0, currency: "KRW" }], crypto: [], loans: [], cashTransactions: [], cryptoTransactions: [], loanTransactions: [] };
    const html = renderToStaticMarkup(<CashTxView />);
    expect(html).toContain("아직 입출금 기록이 없어요");
    expect(html).not.toContain(FILTERED);
  });
  it("현금: 다른 계좌 기록만 있어도 이 계좌는 기록 없음", () => {
    h.target = { cashId: "c1", name: "통장" };
    h.data = { ...base, cash: [{ id: "c1", name: "통장", balance: 0, currency: "KRW" }], crypto: [], loans: [], cryptoTransactions: [], loanTransactions: [],
      cashTransactions: [{ id: "t", cashId: "c2", type: "deposit", amount: 1, date: "2026-01-01", createdAt: "x" }] };
    expect(renderToStaticMarkup(<CashTxView />)).toContain("아직 입출금 기록이 없어요");
  });
  it("코인: 전체 0건 = 아직 기록 없음", () => {
    h.target = { cryptoId: "k1", name: "비트" };
    h.data = { ...base, cash: [], loans: [], crypto: [{ id: "k1", name: "비트", quantity: 0, averagePrice: 0, currentPrice: 0, purchaseDate: "2026-01-01" }], cashTransactions: [], cryptoTransactions: [], loanTransactions: [] };
    const html = renderToStaticMarkup(<CryptoTxView />);
    expect(html).toContain("아직 매수/매도 기록이 없어요");
    expect(html).not.toContain(FILTERED);
  });
  it("대출: 전체 0건 = 아직 기록 없음", () => {
    h.target = { loanId: "l1", name: "대출" };
    h.data = { ...base, cash: [], crypto: [], loans: [{ id: "l1", name: "대출", balance: 0, principal: 0 }], cashTransactions: [], cryptoTransactions: [], loanTransactions: [] };
    const html = renderToStaticMarkup(<LoanTxView />);
    expect(html).toContain("아직 상환/대출 기록이 없어요");
    expect(html).not.toContain(FILTERED);
  });
  it("세 화면 모두 필터 0건 분기 문구를 가진다(소스 고정, 필터 상태는 내부 useState)", () => {
    for (const f of ["cash-tx/cash-tx-view.tsx", "crypto-tx/crypto-tx-view.tsx", "loan-tx/loan-tx-view.tsx"]) {
      const src = readFileSync(path.join(__dirname, "..", f), "utf8");
      expect(src).toContain(FILTERED);
      expect(src).not.toContain("없습니다.</p>");
    }
  });
  it("주식 거래 화면: 필터 문구를 같은 말투로 맞춤", () => {
    const src = readFileSync(path.join(__dirname, "../trades/stock-trades-view.tsx"), "utf8");
    expect(src).toContain(FILTERED);
    expect(src).not.toContain("해당 조건의 거래내역이 없습니다");
  });
});
