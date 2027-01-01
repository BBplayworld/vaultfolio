// #577 매수·매도 ↔ 현금·대출 함께 기록 — 1단계(부족분·상환·스크린샷 N건)·2단계(추정·반영·되돌리기) 순수 로직 테스트.
// 수용 기준 대응: A1(반영 전 바이트 불변)·A3(짝 1개)·A5(undo)·A6(이중 차감·하한)·C2·C3·C5·C6·C14·C15·C12.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyFlowItems, buildLinksBatch, buildLinkWithSupply, estimateFlows, flowDoubleDeduct, flowNoteApplies, makeFlowStamp, shortfallOf, sortCashByBroker, undoFlow } from "../trade/flow-record";
import { findLinkedRecord, FLOW_ID, linkedTradeIdOf, removeLink, type LinkTrade } from "../trade/linked-record";
import { defaultLinkValue, evaluateLink, LINK_NONE } from "../trade/link-text";
import { assetDataSchema, type AssetData, type Stock } from "@/types/asset";

const TODAY = "2026-12-13";
const NOW = new Date("2026-12-13T03:00:00Z");
const base = (o: Partial<AssetData> = {}): AssetData => ({
  realEstate: [], stocks: [], crypto: [], cash: [{ id: "a", type: "bank", name: "주거래", balance: 1_000_000, currency: "KRW" }],
  loans: [{ id: "l", type: "credit", name: "신용대출", balance: 5_000_000, interestRate: 4, startDate: "2025-01-01" }],
  yearlyNetAssets: [], transactions: [], cashTransactions: [], loanTransactions: [], cryptoTransactions: [],
  lastUpdated: "2026-01-01T00:00:00.000Z", nickname: "", ...o,
});
const trade = (type: "buy" | "sell", o: Partial<LinkTrade> = {}): LinkTrade => ({ id: "tx_1", type, quantity: 1, price: 1_350_000, currency: "KRW", date: "2026-12-10", name: "삼성전자", ...o });
const CASH = { kind: "cash" as const, cashId: "a" };
const opt = (o: object = {}) => ({ today: TODAY, now: NOW, stamp: "1765594800000_abc", ...o });
const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => { if (!r.ok) throw new Error(JSON.stringify(r)); return r as Extract<T, { ok: true }>; };
const ids = (d: AssetData) => [...d.cashTransactions.map((t) => t.id), ...d.loanTransactions.map((t) => t.id)];

describe("shortfallOf — 금액 − 잔액 + 하한", () => {
  it("원화는 1원 하한, 달러는 0.01, 충분하면 0", () => {
    expect(shortfallOf(1_000_000, 1_350_000, "KRW")).toBe(350_001);
    expect(shortfallOf(1_000_000, 1_000_000, "KRW")).toBe(1);
    expect(shortfallOf(1_000_000, 999_999, "KRW")).toBe(0);
    expect(shortfallOf(100, 150.5, "USD")).toBe(50.51);
  });
  it("makeFlowStamp = `<ms>_<소문자·숫자>` — 엔진 E2 정규식과 같은 모양", () => {
    expect(makeFlowStamp(NOW)).toMatch(/^\d+_[a-z0-9]+$/);
  });
});

describe("1단계 C2 — 부족분 입금 + 현금 짝 1개", () => {
  it("부족분 입금 후 출금: 잔액 = 하한, 기록 = 입금(flow_x) + 짝(link) 2건, 대출 짝 0", () => {
    const d = base();
    const r = ok(buildLinkWithSupply(d, trade("buy"), CASH, opt({ supply: { mode: "deposit" } })));
    expect(r.shortfall).toBe(350_001);
    expect(r.before).toBe(1_000_000);
    expect(r.after).toBe(1);
    expect(r.data.cash[0].balance).toBe(1);
    expect(ids(r.data).sort()).toEqual([`${FLOW_ID.supplyCash}1765594800000_abc`, "ctx_link_tx_1"].sort());
    expect(r.data.loanTransactions).toEqual([]);
    expect(d.cashTransactions).toEqual([]); // 입력 불변
  });
  it("부족하지 않으면 종전과 같다(부족분 0, flow 기록 0)", () => {
    const r = ok(buildLinkWithSupply(base(), trade("buy", { price: 500_000 }), CASH, opt({ supply: { mode: "deposit" } })));
    expect(r.shortfall).toBe(0);
    expect(ids(r.data)).toEqual(["ctx_link_tx_1"]);
    expect(r.data.cash[0].balance).toBe(500_000);
  });
  it("supply 없이 부족하면 종전 오류(balance)", () => {
    expect(buildLinkWithSupply(base(), trade("buy"), CASH, opt())).toEqual({ ok: false, reason: "balance" });
  });
  it("지난달 거래는 부족분도 만들지 않는다(month)", () => {
    expect(buildLinkWithSupply(base(), trade("buy", { date: "2026-11-30" }), CASH, opt({ supply: { mode: "deposit" } }))).toEqual({ ok: false, reason: "month" });
  });
});

describe("1단계 C3 — 대출 추가 + 입금 + 현금 짝 1개(대출 짝 0)", () => {
  it("같은 stamp를 공유하는 대출 추가·입금 + ctx_link_ 1개, ltx_link_ 0", () => {
    const r = ok(buildLinkWithSupply(base(), trade("buy"), CASH, opt({ supply: { mode: "loan", loanId: "l" } })));
    expect(r.shortfallLoan).toMatchObject({ loanId: "l", before: 5_000_000, after: 5_350_001 });
    expect(r.data.loans[0].balance).toBe(5_350_001);
    expect(ids(r.data).sort()).toEqual([`${FLOW_ID.supplyCash}1765594800000_abc`, `${FLOW_ID.supplyLoan}1765594800000_abc`, "ctx_link_tx_1"].sort());
    // A3: 어떤 거래에도 현금 짝과 대출 짝이 동시에 없다
    expect(ids(r.data).filter((id) => id.startsWith("ltx_link_"))).toEqual([]);
    expect(r.data.cashTransactions.filter((t) => linkedTradeIdOf(t) === "tx_1")).toHaveLength(1);
  });
  it("외화 현금은 대출 추가 불가(원화 대출)", () => {
    const d = base({ cash: [{ id: "a", type: "bank", name: "달러", balance: 100, currency: "USD" }] });
    const r = buildLinkWithSupply(d, trade("buy", { currency: "USD", quantity: 1, price: 150 }), CASH, opt({ supply: { mode: "loan", loanId: "l" } }));
    expect(r.ok).toBe(false);
  });
  it("거래 삭제(removeLink): 현금 짝 1개만 원복되고 부족분·대출 일반 기록과 그 잔액 변화는 남는다(신·구 공통 함수)", () => {
    const r = ok(buildLinkWithSupply(base(), trade("buy"), CASH, opt({ supply: { mode: "loan", loanId: "l" } })));
    const del = removeLink(r.data, "tx_1");
    expect(del.data.cashTransactions.map((t) => t.id)).toEqual([`${FLOW_ID.supplyCash}1765594800000_abc`]);
    expect(del.data.loanTransactions.map((t) => t.id)).toEqual([`${FLOW_ID.supplyLoan}1765594800000_abc`]);
    expect(del.data.cash[0].balance).toBe(1_350_001); // 입금은 남고 출금만 원복
    expect(del.data.loans[0].balance).toBe(5_350_001);
    expect(findLinkedRecord(del.data, "tx_1")).toBeNull();
  });
  it("삭제 확인창 1줄 대상 판정: 같은 날·같은 종목 부족분 기록이 있을 때만", () => {
    const r = ok(buildLinkWithSupply(base(), trade("buy"), CASH, opt({ supply: { mode: "deposit" } })));
    expect(flowNoteApplies(r.data, { date: "2026-12-10", name: "삼성전자" })).toBe(true);
    expect(flowNoteApplies(r.data, { date: "2026-12-10", name: "애플" })).toBe(false);
    expect(flowNoteApplies(base(), { date: "2026-12-10", name: "삼성전자" })).toBe(false);
  });
});

describe("1단계 C5 — 매도 입금 짝 + 일반 상환·출금", () => {
  it("상환액 ≤ 대출 잔액·대금: 입금 짝 + ctx_flow_r_ 출금 + ltx_flow_r_ 상환(대출 짝 0)", () => {
    const r = ok(buildLinkWithSupply(base(), trade("sell"), CASH, opt({ repay: { loanId: "l", amount: 800_000 } })));
    expect(r.repay).toMatchObject({ amount: 800_000, before: 5_000_000, after: 4_200_000 });
    expect(r.data.cash[0].balance).toBe(1_000_000 + 1_350_000 - 800_000);
    expect(r.data.loans[0].balance).toBe(4_200_000);
    expect(ids(r.data).sort()).toEqual(["ctx_link_tx_1", `${FLOW_ID.repayCash}1765594800000_abc`, `${FLOW_ID.repayLoan}1765594800000_abc`].sort());
    expect(ids(r.data).filter((id) => id.startsWith("ltx_link_"))).toEqual([]);
  });
  it("대출 잔액 초과·대금 초과 상환은 거부(저장 0)", () => {
    expect(buildLinkWithSupply(base(), trade("sell"), CASH, opt({ repay: { loanId: "l", amount: 5_000_001 } })).ok).toBe(false);
    expect(buildLinkWithSupply(base(), trade("sell", { price: 100_000 }), CASH, opt({ repay: { loanId: "l", amount: 200_000 } })).ok).toBe(false);
  });
  it("상환 없으면 종전(입금 짝 1건)", () => {
    expect(ids(ok(buildLinkWithSupply(base(), trade("sell"), CASH, opt())).data)).toEqual(["ctx_link_tx_1"]);
  });
});

describe("거래 스크린샷 N건 — 계좌 1회 선택, 거래마다 짝 1개, 부족분 합산 1건", () => {
  const t = (id: string, type: "buy" | "sell", price: number): LinkTrade => ({ ...trade(type, { price }), id });
  it("매수 2건 + 매도 1건: 짝 3개, 부족분 입금 1건(순매수 합계 기준)", () => {
    const r = ok(buildLinksBatch(base(), [t("tx_a", "buy", 900_000), t("tx_b", "buy", 700_000), t("tx_c", "sell", 300_000)], CASH, opt({ supply: { mode: "deposit" } })));
    expect(r.data.cashTransactions.filter((x) => x.id.startsWith("ctx_link_"))).toHaveLength(3);
    expect(r.data.cashTransactions.filter((x) => x.id.startsWith(FLOW_ID.supplyCash))).toHaveLength(1);
    expect(r.shortfall).toBe(300_001); // 순매수 1,300,000 − 잔액 1,000,000 + 1
    expect(r.data.cash[0].balance).toBe(1);
    expect(r.extraRecords).toBe(1);
  });
  it("부족하지 않으면 부족분 0건, 짝은 거래 수만큼", () => {
    const r = ok(buildLinksBatch(base(), [t("tx_a", "buy", 100_000), t("tx_b", "buy", 100_000)], CASH, opt({ supply: { mode: "deposit" } })));
    expect(r.data.cashTransactions).toHaveLength(2);
    expect(r.data.cash[0].balance).toBe(800_000);
  });
  it("이번 달이 아닌 거래가 섞이면 전체 거부(호출 쪽이 그 거래를 빼고 넘긴다)", () => {
    expect(buildLinksBatch(base(), [t("tx_a", "buy", 1), { ...t("tx_b", "buy", 1), date: "2026-11-01" }], CASH, opt()).ok).toBe(false);
  });
  it("1건이면 단건 경로와 같다", () => {
    const a = ok(buildLinksBatch(base(), [t("tx_a", "buy", 1_350_000)], CASH, opt({ supply: { mode: "deposit" } })));
    expect(a.shortfall).toBe(350_001);
  });
});

describe("2단계 estimateFlows — 원가 증감 기준, 소액·분할·이관·첫 등록 제외", () => {
  const stock = (o: Partial<Stock> & { id: string }): Stock => ({ category: "domestic", name: "삼성전자", ticker: "005930", quantity: 10, averagePrice: 70_000, currentPrice: 72_000, currency: "KRW", purchaseDate: "2025-01-01", broker: "삼성증권", ...o });
  const run = (before: Stock[], after: Stock[], addedIds: string[] = [], transfers: { fromId: string; toId: string }[] = []) =>
    estimateFlows("stock", before, { stocks: after, addedIds, transfers }, { today: TODAY, rates: { USD: 1400, JPY: 900 } });
  it("C7 순매수: 수량·평단이 늘면 원가 증감(수량×평단 Δ)", () => {
    const r = run([stock({ id: "s1" })], [stock({ id: "s1", quantity: 20, averagePrice: 75_000 })]);
    expect(r.rows).toEqual([{ kind: "stock", broker: "삼성증권", side: "buy", amountKrw: 800_000 }]); // 1,500,000 − 700,000
  });
  it("C8 순매도: 줄어든 수량 × 현재가(약)", () => {
    const r = run([stock({ id: "s1" })], [stock({ id: "s1", quantity: 5 })]);
    expect(r.rows).toEqual([{ kind: "stock", broker: "삼성증권", side: "sell", amountKrw: 360_000 }]);
  });
  it("C15 액면분할·무상증자: 원가가 같아 카드 없음", () => {
    expect(run([stock({ id: "s1" })], [stock({ id: "s1", quantity: 100, averagePrice: 7_000 })]).rows).toEqual([]);
  });
  it("역분할(수량↓·원가 그대로)은 매도로 보지 않는다", () => {
    expect(run([stock({ id: "s1", quantity: 100, averagePrice: 7_000 })], [stock({ id: "s1" })]).rows).toEqual([]);
  });
  it("평단만 변경: 수량 같으면 0", () => {
    expect(run([stock({ id: "s1" })], [stock({ id: "s1", averagePrice: 60_000 })]).rows).toEqual([]);
  });
  it("C6·C14 같은 증권사 매수·매도가 섞여 순액이 소액이면 묻지 않고 sameNote", () => {
    const r = run([stock({ id: "s1" }), stock({ id: "s2", ticker: "X", name: "B" })], [stock({ id: "s1", quantity: 20 }), stock({ id: "s2", ticker: "X", name: "B", quantity: 0.1 })]);
    // s1 +700,000 매수, s2 −(9.9×72,000=712,800) 매도 → 순액 12,800 ≥ 1만 원이지만 (gross 1,412,800 × 1%=14,128)보다 작아 제외
    expect(r.rows).toEqual([]);
    expect(r.sameNote).toBe(true);
  });
  it("C10 증권사 이관·첫 등록·지난달 날짜 신규는 제외, 이번 달 신규는 매수", () => {
    const a = stock({ id: "a" });
    expect(run([a], [{ ...a, id: "b", broker: "키움증권", quantity: 50 }], [], [{ fromId: "a", toId: "b" }]).rows).toEqual([]); // 이관
    expect(run([a], [a, stock({ id: "n1", broker: "키움증권", quantity: 50 })], ["n1"]).rows).toEqual([]); // 키움은 맞추기 전 보유 0 = 첫 등록
    expect(run([a], [a, stock({ id: "n2", quantity: 10, purchaseDate: "2026-11-02" })], ["n2"]).rows).toEqual([]); // 지난달 날짜
    expect(run([a], [a, stock({ id: "n3", quantity: 10, purchaseDate: "2026-12-05" })], ["n3"]).rows).toEqual([{ kind: "stock", broker: "삼성증권", side: "buy", amountKrw: 700_000 }]);
    expect(run([a], [a, stock({ id: "n4", quantity: 10, purchaseDate: "2026-01-01" })], ["n4"]).rows).toHaveLength(1); // 기본값 1월 1일 = 오늘 등록으로 본다
  });
  it("C16 해외 USD 원가는 오늘 환율(약)로 원화 환산", () => {
    const us = (q: number) => stock({ id: "u", category: "foreign", currency: "USD", quantity: q, averagePrice: 100, currentPrice: 110, broker: "토스증권" });
    expect(run([us(10)], [us(20)]).rows).toEqual([{ kind: "stock", broker: "토스증권", side: "buy", amountKrw: 1_400_000 }]);
  });
  it("삭제(다 팜)는 매도 추정", () => {
    expect(run([stock({ id: "s1" }), stock({ id: "s2", ticker: "Y", name: "C" })], [stock({ id: "s2", ticker: "Y", name: "C" })]).rows).toMatchObject([{ side: "sell", amountKrw: 720_000 }]);
  });
});

describe("이중 차감 판정(보완 5)", () => {
  const data = (o: Partial<AssetData> = {}) => base(o);
  const ctx = { today: TODAY, cashRefreshedAtIso: null, loanRefreshedAtIso: null };
  it("오늘(KST) 현금 잔액을 맞춘 범주 → refreshed", () => {
    expect(flowDoubleDeduct(data(), { t: "cash", cashId: "a" }, "buy", 500_000, { ...ctx, cashRefreshedAtIso: "2026-12-13T01:00:00Z" })).toEqual({ reason: "refreshed" });
    expect(flowDoubleDeduct(data(), { t: "cash", cashId: "a" }, "buy", 500_000, ctx)).toBeNull();
  });
  it("이번 달 같은 방향·±1% 비연결 입출금 → similar, 연결·flow 기록·다른 방향은 무시", () => {
    const rec = (id: string, type: "withdrawal" | "deposit", amount: number, date = "2026-12-02") => ({ id, cashId: "a", type, amount, currency: "KRW" as const, date, reflected: true, createdAt: "x" });
    const hit = data({ cashTransactions: [rec("ctx_100_a", "withdrawal", 504_000)] });
    expect(flowDoubleDeduct(hit, { t: "cash", cashId: "a" }, "buy", 500_000, ctx)).toEqual({ reason: "similar" });
    expect(flowDoubleDeduct(data({ cashTransactions: [rec("ctx_100_a", "withdrawal", 520_000)] }), { t: "cash", cashId: "a" }, "buy", 500_000, ctx)).toBeNull(); // 4% 차
    expect(flowDoubleDeduct(data({ cashTransactions: [rec("ctx_link_tx_9", "withdrawal", 500_000), rec(`${FLOW_ID.cashStock}1_a`, "withdrawal", 500_000)] }), { t: "cash", cashId: "a" }, "buy", 500_000, ctx)).toBeNull();
    expect(flowDoubleDeduct(data({ cashTransactions: [rec("ctx_100_a", "deposit", 500_000)] }), { t: "cash", cashId: "a" }, "buy", 500_000, ctx)).toBeNull();
    expect(flowDoubleDeduct(data({ cashTransactions: [rec("ctx_100_a", "withdrawal", 500_000, "2026-11-20")] }), { t: "cash", cashId: "a" }, "buy", 500_000, ctx)).toBeNull(); // 지난달
  });
  it("기록 안 함 출처는 판정 대상 아님", () => {
    expect(flowDoubleDeduct(data(), { t: "none" }, "buy", 1, { ...ctx, cashRefreshedAtIso: "2026-12-13T01:00:00Z" })).toBeNull();
  });
  it("C13·C17 증권사 이름과 같은 현금이 1순위", () => {
    const cash = [{ id: "x", type: "bank" as const, name: "국민은행", balance: 1, currency: "KRW" as const }, { id: "y", type: "cma" as const, name: "삼성증권 CMA", balance: 1, currency: "KRW" as const }];
    expect(sortCashByBroker(cash, "삼성증권").map((c) => c.id)).toEqual(["y", "x"]);
    expect(sortCashByBroker(cash, "").map((c) => c.id)).toEqual(["x", "y"]);
  });
});

describe("2단계 applyFlowItems·undoFlow", () => {
  const items = (o: object = {}) => ({ kind: "stock" as const, side: "buy" as const, broker: "삼성증권", source: { t: "cash" as const, cashId: "a" }, amount: 400_000, ...o });
  const run = (it: ReturnType<typeof items>[], d = base()) => ok(applyFlowItems(d, it, { today: TODAY, now: NOW }));
  it("A1 반영 전·`기록 안 함`·금액 0은 data를 만들지 않는다(바이트 불변)", () => {
    const d = base();
    const before = JSON.stringify(d);
    expect(applyFlowItems(d, [items({ source: { t: "none" } })], { today: TODAY, now: NOW })).toEqual({ ok: false, reason: "none" });
    expect(applyFlowItems(d, [items({ amount: 0 })], { today: TODAY, now: NOW })).toEqual({ ok: false, reason: "none" });
    expect(JSON.stringify(d)).toBe(before);
  });
  it("C7 기존 현금: ctx_flow_s_ 출금 1건·잔액 −", () => {
    const r = run([items()]);
    expect(r.created.cash).toHaveLength(1);
    expect(r.created.cash[0]).toMatchObject({ type: "withdrawal", amount: 400_000, date: TODAY, reflected: true });
    expect(r.created.cash[0].id.startsWith(FLOW_ID.cashStock)).toBe(true);
    expect(r.data.cash[0].balance).toBe(600_000);
    expect(r.data.loanTransactions).toEqual([]);
  });
  it("코인은 ctx_flow_c_, 매도는 입금(잔액 +)", () => {
    expect(run([items({ kind: "crypto" })]).created.cash[0].id.startsWith(FLOW_ID.cashCrypto)).toBe(true);
    const r = run([items({ side: "sell" })]);
    expect(r.created.cash[0].type).toBe("deposit");
    expect(r.data.cash[0].balance).toBe(1_400_000);
  });
  it("입금(월급 등): 입금(ctx_flow_x_) + 출금(ctx_flow_s_) 쌍, 잔액 그대로", () => {
    const r = run([items({ source: { t: "deposit", cashId: "a" } })]);
    expect(r.created.cash.map((t) => t.type).sort()).toEqual(["deposit", "withdrawal"]);
    expect(r.data.cash[0].balance).toBe(1_000_000);
    expect(r.created.cash.some((t) => t.id.startsWith(FLOW_ID.supplyCash))).toBe(true);
  });
  it("대출 추가(매수)·대출 상환(매도)은 대출 기록 1건(현금을 거치지 않음)", () => {
    const b = run([items({ source: { t: "loan", loanId: "l" } })]);
    expect(b.created.loan).toHaveLength(1);
    expect(b.created.cash).toEqual([]);
    expect(b.created.loan[0].id.startsWith(FLOW_ID.supplyLoan)).toBe(true);
    expect(b.data.loans[0].balance).toBe(5_400_000);
    const s = run([items({ side: "sell", source: { t: "loan", loanId: "l" } })]);
    expect(s.data.loans[0].balance).toBe(4_600_000);
    expect(applyFlowItems(base(), [items({ side: "sell", source: { t: "loan", loanId: "l" }, amount: 5_000_001 })], { today: TODAY, now: NOW })).toMatchObject({ ok: false, reason: "balance" });
  });
  it("잔액을 넘는 출금은 거부 — 하한 1원 포함", () => {
    expect(applyFlowItems(base(), [items({ amount: 1_000_000 })], { today: TODAY, now: NOW })).toMatchObject({ ok: false, reason: "balance" });
    expect(applyFlowItems(base(), [items({ amount: 999_999 })], { today: TODAY, now: NOW }).ok).toBe(true);
  });
  it("2행: 한 행이라도 가드 실패면 전부 미적용", () => {
    const r = applyFlowItems(base(), [items(), items({ source: { t: "cash", cashId: "zz" } })], { today: TODAY, now: NOW });
    expect(r.ok).toBe(false);
  });
  it("A5 되돌리기: 기록·잔액이 반영 전과 같다", () => {
    const d = base();
    const r = run([items(), items({ side: "sell", kind: "crypto", source: { t: "loan", loanId: "l" }, amount: 200_000 })], d);
    const u = undoFlow(r.data, r.created);
    expect(u).toMatchObject({ restored: 2, skipped: 0 });
    expect(JSON.stringify({ c: u.data.cash, l: u.data.loans, ct: u.data.cashTransactions, lt: u.data.loanTransactions })).toBe(JSON.stringify({ c: d.cash, l: d.loans, ct: d.cashTransactions, lt: d.loanTransactions }));
  });
  it("A5 그 사이 고친 기록 1건은 건드리지 않고 skipped=1", () => {
    const r = run([items(), items({ kind: "crypto", amount: 100_000 })]);
    const edited = { ...r.data, cashTransactions: r.data.cashTransactions.map((t, i) => (i === 0 ? { ...t, amount: 410_000 } : t)) };
    const u = undoFlow(edited, r.created);
    expect(u).toMatchObject({ restored: 1, skipped: 1 });
    expect(u.data.cashTransactions).toHaveLength(1);
    // 지운 1건(100,000)만 잔액 역가감
    expect(u.data.cash[0].balance).toBe(edited.cash[0].balance + 100_000);
  });
  it("그 사이 지운 기록도 skipped, 잔액은 건드리지 않는다", () => {
    const r = run([items()]);
    const gone = { ...r.data, cashTransactions: [] };
    const u = undoFlow(gone, r.created);
    expect(u).toMatchObject({ restored: 0, skipped: 1 });
    expect(u.data).toBe(gone);
  });
  it("flow 기록은 zod를 통과하고 id가 ctx_/ltx_ 접두 + 정규식 안이다(A2)", () => {
    const r = run([items(), items({ source: { t: "loan", loanId: "l" }, kind: "crypto" })]);
    expect(assetDataSchema.safeParse(r.data).success).toBe(true);
    for (const t of r.created.cash) expect(t.id).toMatch(/^ctx_[A-Za-z0-9_.:-]{1,80}$/);
    for (const t of r.created.loan) expect(t.id).toMatch(/^ltx_[A-Za-z0-9_.:-]{1,80}$/);
    for (const t of [...r.created.cash, ...r.created.loan]) expect(linkedTradeIdOf(t)).toBeNull(); // 거래 삭제 경로가 건드리지 않는다
  });
});

describe("시간 고정", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW); });
  afterEach(() => vi.useRealTimers());
  it("today·now 생략 시에도 같은 달 거래로 동작", () => {
    expect(buildLinkWithSupply(base(), trade("buy", { price: 100_000 }), CASH, { stamp: "1_a" }).ok).toBe(true);
  });
});

describe("C1 미리 고르는 연결 계좌(defaultLinkValue)", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW); }); // "이번 달" 판정이 실제 날짜에 매이지 않게 고정
  afterEach(() => { vi.useRealTimers(); });
  const t = { type: "buy" as const, currency: "KRW" as const, date: "2026-12-10" };
  it("후보가 정확히 1개면 그것(현금 1 + 대출 0)", () => {
    expect(defaultLinkValue(base({ loans: [] }), t)).toBe("cash:a");
  });
  it("후보가 2개 이상이고 이번 달 연결 기록이 없으면 `연결 안 함`(#103 유지)", () => {
    expect(defaultLinkValue(base(), t)).toBe(LINK_NONE);
  });
  it("이번 달 가장 최근 연결 짝의 계좌를 고른다. 지난달·후보 밖 계좌는 무시", () => {
    const rec = (id: string, cashId: string, date: string, createdAt: string) => ({ id, cashId, type: "withdrawal" as const, amount: 1, currency: "KRW" as const, date, reflected: true, createdAt });
    const d = base({
      cash: [{ id: "a", type: "bank", name: "A", balance: 5, currency: "KRW" }, { id: "b", type: "bank", name: "B", balance: 5, currency: "KRW" }],
      cashTransactions: [rec("ctx_link_t1", "a", "2026-12-02", "2026-12-02T01:00:00Z"), rec("ctx_link_t2", "b", "2026-12-05", "2026-12-05T01:00:00Z"), rec("ctx_link_t3", "a", "2026-11-28", "2026-11-28T01:00:00Z"), rec("ctx_9_x", "a", "2026-12-08", "2026-12-08T01:00:00Z")],
    });
    expect(defaultLinkValue(d, t)).toBe("cash:b");
    expect(defaultLinkValue({ ...d, cash: [d.cash[0], { ...d.cash[1], id: "c" }] }, t)).toBe("cash:a"); // 가장 최근(b)이 후보 밖이면 그다음 최근(a)
  });
  it("지난달 거래는 후보가 없어 `연결 안 함`", () => {
    expect(defaultLinkValue(base({ loans: [] }), { ...t, date: "2026-11-30" })).toBe(LINK_NONE);
  });
});

describe("미리보기 = 저장값(모든 분기: 입금·부족분 입금·부족분 대출·상환·잔여 입금)", () => {
  const cases: { name: string; type: "buy" | "sell"; price: number; o: Parameters<typeof buildLinkWithSupply>[3] }[] = [
    { name: "매수(충분)", type: "buy", price: 500_000, o: {} },
    { name: "매수 부족분 입금", type: "buy", price: 1_350_000, o: { supply: { mode: "deposit" } } },
    { name: "매수 부족분 대출", type: "buy", price: 1_350_000, o: { supply: { mode: "loan", loanId: "l" } } },
    { name: "매도 입금", type: "sell", price: 1_350_000, o: {} },
    { name: "매도 일부 상환(잔여 입금)", type: "sell", price: 1_350_000, o: { repay: { loanId: "l", amount: 800_000 } } },
    { name: "매도 전액 상환", type: "sell", price: 1_350_000, o: { repay: { loanId: "l", amount: 1_350_000 } } },
  ];
  for (const c of cases) {
    it(c.name, () => {
      const r = ok(buildLinkWithSupply(base(), trade(c.type, { price: c.price }), CASH, opt(c.o)));
      expect(r.after).toBe(r.data.cash[0].balance);
      expect(r.before).toBe(1_000_000);
      if (r.repay) expect(r.repay.after).toBe(r.data.loans[0].balance);
      if (r.shortfallLoan) expect(r.shortfallLoan.after).toBe(r.data.loans[0].balance);
      // 화면 미리보기(evaluateLink)도 같은 값
      vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW);
      const ev = evaluateLink(base(), trade(c.type, { price: c.price }), "cash:a", true, { supply: c.o?.supply, repay: c.o?.repay });
      vi.useRealTimers();
      expect(ev.state === "ok" && ev.result.after).toBe(r.data.cash[0].balance);
    });
  }
});
