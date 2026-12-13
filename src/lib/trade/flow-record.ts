import type { AssetData, Cash, Loan, Stock } from "@/types/asset";
import type { CashTransaction, LoanTransaction } from "@/types/transaction";
import { todayKst } from "@/lib/tax-utils";
import { sameBroker, isUnassignedBroker } from "@/lib/asset/resync/match";
import { shouldWarnTxAfterResync } from "@/lib/asset/balance-edits";
import { cashBalanceFloor, isCashWithdrawalValid, pruneCashTransactions } from "./cash-tx-utils";
import { isLoanRepaymentValid, pruneLoanTransactions } from "./loan-tx-utils";
import { buildLink, FLOW_ID, isLinkDateAllowed, linkAmountIn, linkedTradeIdOf, roundMoney, type BuildLinkResult, type LinkChoice, type LinkTrade } from "./linked-record";

// #577 매수·매도 ↔ 현금·대출 '함께 기록' — 순수 함수 모음(저장은 호출 쪽 saveData 1회).
// 거래 1건에 짝은 현금 짝 1개만(buildLink 그대로). 부족분 입금·대출 추가·상환·출금은 모두 일반 기록(`FLOW_ID` 접두어)이라
// 거래를 지워도 짝 1개만 원복되고 나머지는 남는다. 새 필드·스키마·저장 키 0.

type Cur = "KRW" | "USD" | "JPY";

// ── 공통 ────────────────────────────────────────────────────────────
/** flow 기록 stamp = `<ms>_<소문자·숫자>` — 같은 저장의 짝 기록(부족분 입금·대출 추가)이 공유한다. 엔진 E2가 이 모양만 짝으로 읽는다 */
export function makeFlowStamp(now: Date = new Date(), salt = ""): string {
  const rand = Math.random().toString(36).slice(2, 7) || "0";
  return `${now.getTime()}_${rand}${salt}`.toLowerCase().replace(/[^a-z0-9_]/g, "");
}

const stampOf = (now: Date, tag: string) => ({ reflected: true, reflectedAt: now.toISOString(), reflectionId: `ref_${now.getTime()}_${tag}`, createdAt: now.toISOString() });

/** 통화 → 원 환산 배수(JPY는 100엔당). 맞추기 추정에서만 쓴다 */
export const krwPerUnit = (cur: Cur | undefined, rates: { USD: number; JPY: number }): number => (cur === "USD" ? rates.USD : cur === "JPY" ? rates.JPY / 100 : 1);

/** 부족분 = 금액 − 잔액 + 하한(CASH_FLOOR) — 입금하면 출금 뒤 잔액이 하한과 같아진다. 통화 최소 단위로 올림. 0 이하면 0 */
export function shortfallOf(balance: number, amount: number, currency: Cur): number {
  const need = amount - balance + cashBalanceFloor(currency);
  if (!(need > 1e-9)) return 0;
  return currency === "USD" ? Math.ceil(need * 100 - 1e-6) / 100 : Math.ceil(need - 1e-9);
}

// ── 1단계: 거래 경로 ─────────────────────────────────────────────────
export type SupplyChoice = { mode: "deposit" } | { mode: "loan"; loanId: string } | { mode: "none" };
export interface RepayChoice { loanId: string; amount: number }

/** 부족분 입금(현금) + (대출로 채우면) 대출 추가를 data에 얹는다. 대출은 원화 현금만. 실패(계좌 없음·외화 대출)면 null */
function addSupply(
  data: AssetData, cash: Cash, shortfall: number, supply: Exclude<SupplyChoice, { mode: "none" }>,
  o: { date: string; memo: string; stamp: string; now: Date },
): { data: AssetData; loan: { loanId: string; name: string; before: number; after: number } | null; records: number } | null {
  const cur: Cur = cash.currency || "KRW";
  const dep: CashTransaction = { id: `${FLOW_ID.supplyCash}${o.stamp}`, cashId: cash.id, type: "deposit", amount: shortfall, currency: cur, date: o.date, memo: o.memo, ...stampOf(o.now, "x") };
  let loans = data.loans;
  let loanTx = data.loanTransactions;
  let loanInfo: { loanId: string; name: string; before: number; after: number } | null = null;
  let records = 1;
  if (supply.mode === "loan") {
    const loan = (data.loans || []).find((l) => l.id === supply.loanId);
    if (cur !== "KRW" || !loan) return null;
    const borrow: LoanTransaction = { id: `${FLOW_ID.supplyLoan}${o.stamp}`, loanId: loan.id, type: "borrow", amount: shortfall, date: o.date, memo: o.memo, ...stampOf(o.now, "l") };
    loans = data.loans.map((l) => (l.id === loan.id ? { ...l, balance: l.balance + shortfall } : l));
    loanTx = pruneLoanTransactions([...(data.loanTransactions || []), borrow]);
    loanInfo = { loanId: loan.id, name: loan.name, before: loan.balance, after: loan.balance + shortfall };
    records += 1;
  }
  return {
    loan: loanInfo, records,
    data: {
      ...data, loans, loanTransactions: loanTx,
      cashTransactions: pruneCashTransactions([...(data.cashTransactions || []), dep]),
      cash: data.cash.map((c) => (c.id === cash.id ? { ...c, balance: roundMoney(c.balance + shortfall, cur) } : c)),
    },
  };
}

export type FlowBuildResult =
  | (Extract<BuildLinkResult, { ok: true }> & {
      /** 부족분 입금 금액(0이면 없음, 선택 계좌 통화) */
      shortfall: number;
      /** 부족분을 대출로 채운 경우 */
      shortfallLoan: { loanId: string; name: string; before: number; after: number } | null;
      /** 매도 후 상환 */
      repay: { loanId: string; name: string; amount: number; before: number; after: number } | null;
      /** 함께 만든 일반 기록 수(거래 짝 제외) */
      extraRecords: number;
    })
  | Extract<BuildLinkResult, { ok: false }>;

/**
 * 거래 짝(buildLink) + 부족분 입금(+대출 추가) 또는 매도 후 상환을 data에 적용한다. 거래 짝은 현금 1개뿐 — 나머지는 FLOW_ID 일반 기록.
 * 가드 실패 시 reason만 돌려주고 data는 쓰지 않는다. supply 없이 부족하면 buildLink 오류(balance·zero) 그대로.
 */
export function buildLinkWithSupply(
  data: AssetData,
  trade: LinkTrade,
  link: LinkChoice,
  opts: { supply?: SupplyChoice; repay?: RepayChoice | null; today?: string; now?: Date; stamp?: string } = {},
): FlowBuildResult {
  const today = opts.today ?? todayKst();
  const now = opts.now ?? new Date();
  const plain = (r: BuildLinkResult): FlowBuildResult => (r.ok ? { ...r, shortfall: 0, shortfallLoan: null, repay: null, extraRecords: 0 } : r);
  if (link.kind !== "cash") return plain(buildLink(data, trade, link, today, now));
  const cash = (data.cash || []).find((c) => c.id === link.cashId);
  if (!cash) return plain(buildLink(data, trade, link, today, now));
  const cur: Cur = cash.currency || "KRW";
  const stamp = opts.stamp ?? makeFlowStamp(now);
  const memoBase = `${trade.name} ${trade.type === "buy" ? "매수" : "매도"}`;
  let work = data;
  let shortfall = 0;
  let shortfallLoan: Extract<FlowBuildResult, { ok: true }>["shortfallLoan"] = null;
  let extra = 0;

  if (trade.type === "buy" && opts.supply && opts.supply.mode !== "none") {
    // 가드(월·환율·금액)는 buildLink가 같은 순서로 다시 검사한다 — 여기서는 부족할 때만 입금을 먼저 얹는다
    const amount = isLinkDateAllowed(trade.date, today) ? linkAmountIn(trade, cur) : "month";
    if (typeof amount === "number" && amount > 0) {
      shortfall = shortfallOf(cash.balance, amount, cur);
      if (shortfall > 0) {
        const s = addSupply(work, cash, shortfall, opts.supply, { date: trade.date, memo: `${memoBase} 부족분`, stamp, now });
        if (!s) return { ok: false, reason: "no-account" };
        work = s.data; shortfallLoan = s.loan; extra += s.records;
      }
    }
  }

  const b = buildLink(work, trade, link, today, now);
  if (!b.ok) return b;
  // 미리보기·잔액 이력의 '전'은 부족분 입금 전 값(사용자가 지금 보는 잔액)
  let result: Extract<FlowBuildResult, { ok: true }> = { ...b, before: cash.balance, shortfall, shortfallLoan, repay: null, extraRecords: extra };

  if (trade.type === "sell" && opts.repay && opts.repay.amount > 0) {
    if (cur !== "KRW") return { ok: false, reason: "currency" };
    const loan = (result.data.loans || []).find((l) => l.id === opts.repay!.loanId);
    if (!loan) return { ok: false, reason: "no-account" };
    const r = Math.round(opts.repay.amount);
    if (!(r > 0) || r > b.amount || !isLoanRepaymentValid(loan.balance, r)) return { ok: false, reason: "balance" };
    const cashAfterDeposit = result.data.cash.find((c) => c.id === cash.id)!;
    if (!isCashWithdrawalValid(cashAfterDeposit.balance, r) || cashAfterDeposit.balance - r < cashBalanceFloor("KRW")) return { ok: false, reason: "zero" };
    const out: CashTransaction = { id: `${FLOW_ID.repayCash}${stamp}`, cashId: cash.id, type: "withdrawal", amount: r, currency: "KRW", date: trade.date, memo: `${memoBase} 대금 대출 상환`, ...stampOf(now, "rc") };
    const rep: LoanTransaction = { id: `${FLOW_ID.repayLoan}${stamp}`, loanId: loan.id, type: "repay", amount: r, date: trade.date, memo: `${memoBase} 대금 상환`, ...stampOf(now, "rl") };
    result = {
      ...result,
      data: {
        ...result.data,
        cashTransactions: pruneCashTransactions([...(result.data.cashTransactions || []), out]),
        cash: result.data.cash.map((c) => (c.id === cash.id ? { ...c, balance: c.balance - r } : c)),
        loanTransactions: pruneLoanTransactions([...(result.data.loanTransactions || []), rep]),
        loans: result.data.loans.map((l) => (l.id === loan.id ? { ...l, balance: l.balance - r } : l)),
      },
      repay: { loanId: loan.id, name: loan.name, amount: r, before: loan.balance, after: loan.balance - r },
      after: roundMoney(cashAfterDeposit.balance - r, "KRW"), // 미리보기 `후` = 저장될 최종 현금 잔액(입금 − 상환)
      extraRecords: result.extraRecords + 2,
    };
  }
  return result;
}

/**
 * 거래 스크린샷 N건 연결(1회 계좌 선택) — 거래마다 현금 짝 1개씩(거래 id에서 파생한 짝 id), 부족분은 순매수 합계 기준 합산 1건.
 * 매도(입금)를 먼저 적용해 중간 잔액이 최종 잔액 아래로 내려가지 않게 한다. 대출 계좌 연결은 N건에서 지원하지 않는다(단건만).
 */
export function buildLinksBatch(
  data: AssetData,
  trades: readonly LinkTrade[],
  link: LinkChoice,
  opts: { supply?: SupplyChoice; today?: string; now?: Date; stamp?: string } = {},
): FlowBuildResult {
  if (trades.length === 1) return buildLinkWithSupply(data, trades[0], link, opts);
  const today = opts.today ?? todayKst();
  const now = opts.now ?? new Date();
  if (link.kind !== "cash") return { ok: false, reason: "no-account" };
  const cash = (data.cash || []).find((c) => c.id === link.cashId);
  if (!cash) return { ok: false, reason: "no-account" };
  const cur: Cur = cash.currency || "KRW";
  let net = 0;
  for (const t of trades) {
    if (!isLinkDateAllowed(t.date, today)) return { ok: false, reason: "month" };
    const a = linkAmountIn(t, cur);
    if (a === "rate") return { ok: false, reason: "rate" };
    if (!(a > 0)) return { ok: false, reason: "amount" };
    net += t.type === "buy" ? a : -a;
  }
  let work = data;
  let shortfall = 0;
  let shortfallLoan: Extract<FlowBuildResult, { ok: true }>["shortfallLoan"] = null;
  let extra = 0;
  if (net > 0 && opts.supply && opts.supply.mode !== "none") {
    shortfall = shortfallOf(cash.balance, net, cur);
    if (shortfall > 0) {
      const first = trades[0];
      const s = addSupply(work, cash, shortfall, opts.supply, { date: first.date, memo: `거래 ${trades.length}건 부족분`, stamp: opts.stamp ?? makeFlowStamp(now), now });
      if (!s) return { ok: false, reason: "no-account" };
      work = s.data; shortfallLoan = s.loan; extra += s.records;
    }
  }
  const ordered = [...trades].sort((a, b) => (a.type === b.type ? 0 : a.type === "sell" ? -1 : 1));
  for (const t of ordered) {
    const b = buildLink(work, t, link, today, now);
    if (!b.ok) return b;
    work = b.data;
  }
  const after = work.cash.find((c) => c.id === cash.id)!.balance;
  return { ok: true, data: work, amount: Math.abs(net), before: cash.balance, after, shortfall, shortfallLoan, repay: null, extraRecords: extra };
}

/** 거래 id의 짝(현금 1개)이 있는 거래에 대해, 같은 날 부족분·상환 일반 기록이 있어 삭제 확인창에 한 줄을 더 보여야 하는가 */
export function flowNoteApplies(data: Pick<AssetData, "cashTransactions" | "loanTransactions">, trade: { date: string; name: string }): boolean {
  const mine = (id: string, date: string, memo: string | undefined) => date === trade.date && !!memo && memo.startsWith(trade.name);
  return (data.cashTransactions || []).some((t) => (t.id.startsWith(FLOW_ID.supplyCash) || t.id.startsWith(FLOW_ID.repayCash)) && mine(t.id, t.date, t.memo))
    || (data.loanTransactions || []).some((t) => (t.id.startsWith(FLOW_ID.supplyLoan) || t.id.startsWith(FLOW_ID.repayLoan)) && mine(t.id, t.date, t.memo));
}

// ── 2단계: 맞추기 돈의 흐름 ──────────────────────────────────────────
export type FlowSide = "buy" | "sell";
export interface FlowEstimate {
  kind: "stock" | "crypto";
  /** 증권사(코인은 거래소) 이름. 미지정은 "" */
  broker: string;
  side: FlowSide;
  /** 순매수·순매도 추정(원, 양수) */
  amountKrw: number;
}
export interface FlowEstimateResult {
  rows: FlowEstimate[];
  /** 같은 증권사에 사고판 것이 함께 있어 순액이 소액이라 묻지 않은 경우(C6·C14) */
  sameNote: boolean;
}

export const FLOW_MIN_WON = 10_000;
export const FLOW_NET_RATIO = 0.01;

const costKrw = (s: Pick<Stock, "quantity" | "averagePrice" | "currency">, rates: { USD: number; JPY: number }) => s.quantity * s.averagePrice * krwPerUnit(s.currency as Cur, rates);

/**
 * 맞추기 적용 전·후 보유로 증권사(코인은 거래소)별 순매수·순매도 추정(보완 2).
 * - 늘어난 종목: 원가 증감 Δ(수량×평단). 액면분할·무상증자는 원가가 같아 0 → 묻지 않는다(C15).
 * - 줄어든 종목: 줄어든 수량 × 현재가(약). 원가가 거의 그대로(역분할·합병)면 제외.
 * - 제외: 증권사 이관으로 옮긴 종목(C10), 지난달 날짜로 새로 만든 종목(C10), 그 증권사에 맞추기 전 보유가 하나도 없던 첫 등록(C10).
 * - 증권사별 |순액| < max(1만 원, (산 금액+판 금액)×1%)이면 묻지 않는다(C6·C14).
 */
export function estimateFlows(
  kind: "stock" | "crypto",
  before: readonly Stock[],
  result: { stocks: readonly Stock[]; addedIds: readonly string[]; transfers: readonly { fromId: string; toId: string }[] },
  opts: { today: string; rates: { USD: number; JPY: number } },
): FlowEstimateResult {
  const { today, rates } = opts;
  const moved = new Set(result.transfers.flatMap((t) => [t.fromId, t.toId]));
  const beforeMap = new Map(before.map((s) => [s.id, s]));
  const afterMap = new Map(result.stocks.map((s) => [s.id, s]));
  const added = new Set(result.addedIds);
  const brokerKey = (b: string | undefined) => (isUnassignedBroker(b) ? "" : (b ?? "").trim());
  const acc = new Map<string, { buy: number; sell: number }>();
  const bump = (broker: string, side: FlowSide, v: number) => {
    if (!(v > 0)) return;
    const cur = acc.get(broker) ?? { buy: 0, sell: 0 };
    cur[side] += v;
    acc.set(broker, cur);
  };
  const monthOk = (d: string | undefined) => !d || d === `${today.slice(0, 4)}-01-01` || isLinkDateAllowed(d, today);
  const ids = new Set([...beforeMap.keys(), ...afterMap.keys()]);
  const brokersBefore = new Set(before.map((s) => brokerKey(s.broker)));
  for (const id of ids) {
    if (moved.has(id)) continue;
    const b = beforeMap.get(id);
    const a = afterMap.get(id);
    const broker = brokerKey((a ?? b)?.broker);
    if (!brokersBefore.has(broker)) continue; // 첫 등록
    if (!b && a) { // 새로 만든 종목
      if (!added.has(id) || !monthOk(a.purchaseDate)) continue;
      bump(broker, "buy", costKrw(a, rates));
      continue;
    }
    if (b && !a) { bump(broker, "sell", b.quantity * b.currentPrice * krwPerUnit(b.currency as Cur, rates)); continue; }
    if (!b || !a) continue;
    const dq = a.quantity - b.quantity;
    const cb = costKrw(b, rates);
    const ca = costKrw(a, rates);
    if (dq > 0) bump(broker, "buy", Math.max(0, ca - cb));
    else if (dq < 0 && cb > 0 && Math.abs(ca - cb) / cb >= 0.01) bump(broker, "sell", Math.abs(dq) * (a.currentPrice || b.currentPrice) * krwPerUnit(a.currency as Cur, rates));
  }
  const rows: FlowEstimate[] = [];
  let sameNote = false;
  for (const [broker, v] of acc) {
    const net = v.buy - v.sell;
    const gross = v.buy + v.sell;
    if (Math.abs(net) < Math.max(FLOW_MIN_WON, gross * FLOW_NET_RATIO)) {
      if (v.buy > 0 && v.sell > 0) sameNote = true;
      continue;
    }
    rows.push({ kind, broker, side: net > 0 ? "buy" : "sell", amountKrw: Math.round(Math.abs(net)) });
  }
  rows.sort((x, y) => y.amountKrw - x.amountKrw || x.broker.localeCompare(y.broker));
  return { rows, sameNote };
}

export type FlowSource = { t: "cash"; cashId: string } | { t: "deposit"; cashId: string } | { t: "loan"; loanId: string } | { t: "none" };
export const flowSourceValue = (s: FlowSource): string => (s.t === "none" ? "none" : s.t === "deposit" ? `deposit:${s.cashId}` : s.t === "cash" ? `cash:${s.cashId}` : `loan:${s.loanId}`);
export function parseFlowSource(v: string): FlowSource {
  if (v.startsWith("cash:")) return { t: "cash", cashId: v.slice(5) };
  if (v.startsWith("deposit:")) return { t: "deposit", cashId: v.slice(8) };
  if (v.startsWith("loan:")) return { t: "loan", loanId: v.slice(5) };
  return { t: "none" };
}

/** 증권사(거래소) 이름과 같은 현금(cma·bank)을 앞으로 — 같은 이름이 없으면 원래 순서(C13·C17) */
export function sortCashByBroker(cash: readonly Cash[], broker: string): Cash[] {
  const same = cash.filter((c) => !!broker && (c.type === "cma" || c.type === "bank") && (sameBroker(c.name, broker) || c.name.includes(broker) || broker.includes(c.name)));
  return [...same, ...cash.filter((c) => !same.includes(c))];
}

export interface DoubleDeduct { reason: "refreshed" | "similar" }

/**
 * 이중 차감 판정(보완 5) — 이미 현금 잔액에 들어갔을 수 있는 계좌. 둘 중 하나면 기본값을 `기록 안 함`으로 둔다.
 * ① 오늘(KST) 현금 잔액을 맞춘 범주(범주 단위 — 계좌별 시각은 저장하지 않는다) ② 이번 달 같은 방향·±1% 금액의 비연결·비 flow 입출금이 이미 있는 계좌.
 */
export function flowDoubleDeduct(
  data: Pick<AssetData, "cashTransactions" | "loanTransactions">,
  src: FlowSource,
  side: FlowSide,
  amount: number,
  ctx: { today: string; cashRefreshedAtIso: string | null | undefined; loanRefreshedAtIso: string | null | undefined },
): DoubleDeduct | null {
  if (src.t === "none") return null;
  const iso = src.t === "loan" ? ctx.loanRefreshedAtIso : ctx.cashRefreshedAtIso;
  if (shouldWarnTxAfterResync({ txDate: ctx.today, reflected: true, refreshedAtIso: iso })) return { reason: "refreshed" };
  const near = (x: number) => amount > 0 && Math.abs(x - amount) <= amount * 0.01;
  const month = ctx.today.slice(0, 7);
  const isManual = (id: string) => linkedTradeIdOf({ id }) === null && !id.startsWith("ctx_flow_") && !id.startsWith("ltx_flow_");
  if (src.t === "loan") {
    const type = side === "buy" ? "borrow" : "repay";
    if ((data.loanTransactions || []).some((t) => t.reflected && t.loanId === src.loanId && t.type === type && t.date.startsWith(month) && isManual(t.id) && near(t.amount))) return { reason: "similar" };
    return null;
  }
  const type = side === "buy" ? "withdrawal" : "deposit";
  if ((data.cashTransactions || []).some((t) => t.reflected && t.cashId === src.cashId && t.type === type && t.date.startsWith(month) && isManual(t.id) && near(t.amount))) return { reason: "similar" };
  return null;
}

export interface FlowApplyItem {
  kind: "stock" | "crypto";
  side: FlowSide;
  broker: string;
  source: FlowSource;
  /** 선택 계좌 통화 단위(대출은 원) */
  amount: number;
}
export interface FlowCreated { cash: CashTransaction[]; loan: LoanTransaction[] }
export type FlowApplyResult = { ok: true; data: AssetData; created: FlowCreated } | { ok: false; reason: "no-account" | "balance" | "amount" | "none" };

/** 확인 카드 `반영` — 행마다 출처 1개의 기록을 만들어 data에 적용(저장 1회는 호출 쪽). 가드 하나라도 실패하면 전부 미적용 */
export function applyFlowItems(data: AssetData, items: readonly FlowApplyItem[], opts: { today?: string; now?: Date } = {}): FlowApplyResult {
  const today = opts.today ?? todayKst();
  const now = opts.now ?? new Date();
  const live = items.filter((i) => i.source.t !== "none" && i.amount > 0);
  if (live.length === 0) return { ok: false, reason: "none" };
  let cashList = data.cash || [];
  let loanList = data.loans || [];
  const cashTx: CashTransaction[] = [];
  const loanTx: LoanTransaction[] = [];
  let n = 0;
  for (const it of live) {
    const stamp = makeFlowStamp(new Date(now.getTime()), `${n++}`);
    const prefix = it.kind === "stock" ? FLOW_ID.cashStock : FLOW_ID.cashCrypto;
    const memo = `${it.broker || (it.kind === "stock" ? "증권사" : "거래소")} 보유 맞추기 ${it.side === "buy" ? "매수" : "매도"}`;
    const src = it.source;
    if (src.t === "loan") {
      const loan = loanList.find((l) => l.id === src.loanId);
      if (!loan) return { ok: false, reason: "no-account" };
      const amount = Math.round(it.amount);
      if (!(amount > 0)) return { ok: false, reason: "amount" };
      if (it.side === "sell" && !isLoanRepaymentValid(loan.balance, amount)) return { ok: false, reason: "balance" };
      loanTx.push(it.side === "buy"
        ? { id: `${FLOW_ID.supplyLoan}${stamp}`, loanId: loan.id, type: "borrow", amount, date: today, memo, ...stampOf(now, `fl${n}`) }
        : { id: `${FLOW_ID.repayLoan}${stamp}`, loanId: loan.id, type: "repay", amount, date: today, memo, ...stampOf(now, `fl${n}`) });
      loanList = loanList.map((l) => (l.id === loan.id ? { ...l, balance: l.balance + (it.side === "buy" ? amount : -amount) } : l));
      continue;
    }
    if (src.t === "none") continue;
    const cash = cashList.find((c) => c.id === src.cashId);
    if (!cash) return { ok: false, reason: "no-account" };
    const cur: Cur = cash.currency || "KRW";
    const amount = roundMoney(it.amount, cur);
    if (!(amount > 0)) return { ok: false, reason: "amount" };
    if (it.side === "buy") {
      if (src.t === "cash" && (cash.balance - amount < cashBalanceFloor(cur) - 1e-9)) return { ok: false, reason: "balance" };
      if (src.t === "deposit") {
        cashTx.push({ id: `${FLOW_ID.supplyCash}${stamp}`, cashId: cash.id, type: "deposit", amount, currency: cur, date: today, memo: `${memo} 입금`, ...stampOf(now, `fd${n}`) });
      }
      cashTx.push({ id: `${prefix}${stamp}`, cashId: cash.id, type: "withdrawal", amount, currency: cur, date: today, memo, ...stampOf(now, `fw${n}`) });
      if (src.t === "cash") cashList = cashList.map((c) => (c.id === cash.id ? { ...c, balance: roundMoney(c.balance - amount, cur) } : c));
    } else {
      cashTx.push({ id: `${prefix}${stamp}`, cashId: cash.id, type: "deposit", amount, currency: cur, date: today, memo, ...stampOf(now, `fd${n}`) });
      cashList = cashList.map((c) => (c.id === cash.id ? { ...c, balance: roundMoney(c.balance + amount, cur) } : c));
    }
  }
  return {
    ok: true, created: { cash: cashTx, loan: loanTx },
    data: {
      ...data, cash: cashList, loans: loanList,
      cashTransactions: cashTx.length ? pruneCashTransactions([...(data.cashTransactions || []), ...cashTx]) : data.cashTransactions,
      loanTransactions: loanTx.length ? pruneLoanTransactions([...(data.loanTransactions || []), ...loanTx]) : data.loanTransactions,
    },
  };
}

/** 대출 후보 중 잔액이 있는 것(매도 상환 출처) */
export const repayableLoans = (loans: readonly Loan[]): Loan[] => loans.filter((l) => l.balance > 0);

// ── 되돌리기(undoRef 사본) ─────────────────────────────────────────
const sameRec = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * 반영으로 만든 기록을 지우고 잔액을 역가감한다(planRemoveLink 방식: 기록의 '현재' 금액으로, 하한 clamp).
 * 그 사이 고치거나 지운 기록(사본과 다름·없음)은 건드리지 않고 skipped로 센다. 입출금 목록에서 기록이 사라지지 않은 것만 되돌려 잔액·기록이 어긋나지 않는다.
 */
export function undoFlow(data: AssetData, created: FlowCreated): { data: AssetData; restored: number; skipped: number } {
  let cash = data.cash || [];
  let loans = data.loans || [];
  const cashRemove = new Set<string>();
  const loanRemove = new Set<string>();
  // 계좌별 순변화를 모아 한 번에 역가감한다(중간 하한 적용 금지: 입금→출금 순서 때문에 잔액이 어긋나지 않게)
  const cashNet = new Map<string, number>();
  const loanNet = new Map<string, number>();
  let restored = 0, skipped = 0;
  for (const rec of created.cash) {
    const cur = (data.cashTransactions || []).find((t) => t.id === rec.id);
    const acct = cash.find((c) => c.id === rec.cashId);
    if (!cur || !acct || !sameRec(cur, rec)) { skipped++; continue; }
    cashNet.set(acct.id, (cashNet.get(acct.id) ?? 0) + (rec.type === "deposit" ? -rec.amount : rec.amount));
    cashRemove.add(rec.id);
    restored++;
  }
  for (const rec of created.loan) {
    const cur = (data.loanTransactions || []).find((t) => t.id === rec.id);
    const acct = loans.find((l) => l.id === rec.loanId);
    if (!cur || !acct || !sameRec(cur, rec)) { skipped++; continue; }
    loanNet.set(acct.id, (loanNet.get(acct.id) ?? 0) + (rec.type === "borrow" ? -rec.amount : rec.amount));
    loanRemove.add(rec.id);
    restored++;
  }
  cash = cash.map((c) => {
    const net = cashNet.get(c.id);
    if (net === undefined) return c;
    const currency: Cur = c.currency || "KRW";
    const floor = net < 0 ? cashBalanceFloor(currency) : 0;
    return { ...c, balance: roundMoney(Math.max(floor, c.balance + net), currency) };
  });
  loans = loans.map((l) => {
    const net = loanNet.get(l.id);
    return net === undefined ? l : { ...l, balance: Math.max(0, l.balance + net) };
  });
  if (restored === 0) return { data, restored, skipped };
  return {
    restored, skipped,
    data: {
      ...data, cash, loans,
      cashTransactions: (data.cashTransactions || []).filter((t) => !cashRemove.has(t.id)),
      loanTransactions: (data.loanTransactions || []).filter((t) => !loanRemove.has(t.id)),
    },
  };
}
