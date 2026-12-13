import type { AssetData } from "@/types/asset";
import { cashBalanceFloor } from "./cash-tx-utils";
import { buildLinksBatch, buildLinkWithSupply, shortfallOf, type FlowBuildResult, type RepayChoice, type SupplyChoice } from "./flow-record";
import { linkAccountCurrency, linkAmount, linkAmountIn, linkCandidates, linkedTradeIdOf, needsKrwConversion, type LinkChoice, type LinkTrade, type RemoveLinkPlan } from "./linked-record";

// 연결 계좌 화면 문구·선택값 해석(#103). 금지어(연동·계좌 연결·자동 반영·자동 차감·자동·동기화)는 쓰지 않는다(ui.md 5절).

export const LINK_NONE = "none";
export const linkValueOf = (c: LinkChoice): string => (c.kind === "cash" ? `cash:${c.cashId}` : `loan:${c.loanId}`);
export function parseLinkValue(v: string): LinkChoice | null {
  if (v.startsWith("cash:")) return { kind: "cash", cashId: v.slice(5) };
  if (v.startsWith("loan:")) return { kind: "loan", loanId: v.slice(5) };
  return null;
}

/**
 * 미리 고를 연결 계좌(#103 변경 · #577 C1) — 후보가 1개면 그것, 아니면 이번 달 가장 최근 연결 짝의 계좌(후보에 있을 때), 없으면 `연결 안 함`.
 * 새 저장 키 없이 기존 짝 기록(거래 짝 id)의 계좌만 읽는다.
 */
export function defaultLinkValue(data: Pick<AssetData, "cash" | "loans" | "cashTransactions" | "loanTransactions">, trade: Pick<LinkTrade, "type" | "currency" | "date">, cashOnly = false): string {
  const cands0 = linkCandidates(data, trade);
  const cands = cashOnly ? { ...cands0, loans: [] } : cands0;
  const all: LinkChoice[] = [...cands.cash.map((c) => ({ kind: "cash" as const, cashId: c.id })), ...cands.loans.map((l) => ({ kind: "loan" as const, loanId: l.id }))];
  if (all.length === 1) return linkValueOf(all[0]);
  const month = trade.date.slice(0, 7);
  const recent = [
    ...(data.cashTransactions || []).filter((t) => linkedTradeIdOf(t) !== null && t.date.startsWith(month)).map((t) => ({ at: t.createdAt, v: linkValueOf({ kind: "cash", cashId: t.cashId }) })),
    ...(data.loanTransactions || []).filter((t) => linkedTradeIdOf(t) !== null && t.date.startsWith(month)).map((t) => ({ at: t.createdAt, v: linkValueOf({ kind: "loan", loanId: t.loanId }) })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const valid = new Set(all.map(linkValueOf));
  return recent.find((r) => valid.has(r.v))?.v ?? LINK_NONE;
}

export const fmtMoney = (n: number, currency: "KRW" | "USD" | "JPY" = "KRW"): string => {
  if (currency === "USD") return `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  if (currency === "JPY") return `¥${Math.round(n).toLocaleString("en-US")}`;
  return `${Math.round(n).toLocaleString("ko-KR")}원`;
};

/** 외화 거래 → 원화 계좌 환산 정보(미리보기 환산식·저장 시 체결 환율 채움용) */
export interface LinkConversion { tradeCurrency: "USD" | "JPY"; tradeAmount: number; rate: number }

/** 부족분 정보(#577) — 선택 현금 잔액이 매수 금액에 모자랄 때. amount는 선택 계좌 통화, canLoan = 원화 현금이고 대출 후보가 있음 */
export interface ShortfallInfo { amount: number; currency: "KRW" | "USD" | "JPY"; canLoan: boolean }

export type LinkEval =
  | { state: "none"; shortfall?: ShortfallInfo } // 연결 안 함이거나 선택이 후보에 없음: 저장은 연결 없이(부족분 `연결 안 함` 선택이면 shortfall 동반)
  | { state: "ok"; choice: LinkChoice; result: Extract<FlowBuildResult, { ok: true }>; name: string; currency: "KRW" | "USD" | "JPY"; conv: LinkConversion | null; shortfall?: ShortfallInfo }
  | { state: "error"; choice: LinkChoice; testId: "cash-link-error" | "loan-link-error"; message: string };

export interface LinkEvalOpts {
  /** 부족분 처리(기본 입금). 부족하지 않으면 쓰이지 않는다 */
  supply?: SupplyChoice;
  /** 매도 후 상환(현금 입금 짝 + 일반 상환·출금) */
  repay?: RepayChoice | null;
  /** 거래 스크린샷 N건 연결 — trade는 대표값(통화·날짜)만 쓰고 금액은 trades 합계 */
  batch?: readonly Omit<LinkTrade, "id">[];
}

function shortfallInfoOf(data: AssetData, trades: readonly Omit<LinkTrade, "id">[], choice: LinkChoice, cands: ReturnType<typeof linkCandidates>): ShortfallInfo | null {
  if (choice.kind !== "cash") return null;
  const cash = cands.cash.find((c) => c.id === choice.cashId);
  if (!cash) return null;
  const cur = cash.currency || "KRW";
  let net = 0;
  for (const t of trades) {
    const a = linkAmountIn({ ...t, id: "_" }, cur);
    if (a === "rate" || !(a > 0)) return null; // 환율 없음·금액 0은 아래 buildLink 오류로 안내
    net += t.type === "buy" ? a : -a;
  }
  if (!(net > 0)) return null;
  const amount = shortfallOf(cash.balance, net, cur);
  return amount > 0 ? { amount, currency: cur, canLoan: cur === "KRW" && (data.loans || []).length > 0 } : null;
}

/** 선택값 + 입력 중 거래로 연결 가능 여부·미리보기·오류 문구를 계산(화면 표시와 제출 차단이 같은 함수) */
export function evaluateLink(data: AssetData, trade: Omit<LinkTrade, "id">, value: string, reflected: boolean, opts: LinkEvalOpts = {}): LinkEval {
  const choice = reflected ? parseLinkValue(value) : null;
  if (!choice) return { state: "none" };
  const cands = linkCandidates(data, trade);
  const acct = choice.kind === "cash" ? cands.cash.find((c) => c.id === choice.cashId) : cands.loans.find((l) => l.id === choice.loanId);
  if (!acct) return { state: "none" };
  const trades = opts.batch && opts.batch.length > 1 ? opts.batch : [trade];
  const sf = shortfallInfoOf(data, trades, choice, cands);
  const supply: SupplyChoice = opts.supply ?? { mode: "deposit" };
  if (sf && supply.mode === "none") return { state: "none", shortfall: sf };
  const effSupply = sf ? (supply.mode === "loan" && !(sf.canLoan && (data.loans || []).some((l) => l.id === supply.loanId)) ? { mode: "deposit" as const } : supply) : undefined;
  const r = trades.length > 1
    ? buildLinksBatch(data, trades.map((t, i) => ({ ...t, id: `__link_preview_${i}__` })), choice, { supply: effSupply })
    : buildLinkWithSupply(data, { ...trade, id: "__link_preview__" }, choice, { supply: effSupply, repay: trade.type === "sell" ? opts.repay : null });
  const testId = choice.kind === "cash" ? "cash-link-error" : "loan-link-error";
  const currency = linkAccountCurrency(data, choice) ?? "KRW"; // 표시 통화 = 선택 계좌 통화(#119)
  if (r.ok) {
    const conv: LinkConversion | null = needsKrwConversion(trade.currency, currency) && trade.currency !== "KRW" && trade.exchangeRate
      ? { tradeCurrency: trade.currency, tradeAmount: linkAmount(trade), rate: trade.exchangeRate }
      : null;
    return { state: "ok", choice, result: r, name: acct.name, currency, conv, ...(sf ? { shortfall: sf } : {}) };
  }
  if (r.reason === "rate") return { state: "error", choice, testId: "cash-link-error", message: "환율을 확인할 수 없어요. 체결 환율을 입력하거나 연결 안 함을 골라 주세요." };
  if (opts.repay && trade.type === "sell" && (r.reason === "balance" || r.reason === "zero")) {
    return { state: "error", choice, testId: "loan-link-error", message: r.reason === "balance" ? "대출 잔액보다 많이 갚을 수 없어요" : "상환액이 입금액보다 클 수 없어요" };
  }
  if (r.reason === "balance") {
    return {
      state: "error", choice, testId,
      message: choice.kind === "cash"
        ? `${acct.name} 잔액이 부족해요. 부족분 처리를 고르거나 연결 안 함을 골라 주세요.`
        : `${acct.name} 잔액보다 많이 갚을 수 없어요. 다른 계좌를 고르거나 연결 안 함을 골라 주세요.`,
    };
  }
  if (r.reason === "zero") return { state: "error", choice, testId, message: `${acct.name} 잔액을 ${fmtMoney(0, currency)}으로 둘 수 없어요. 연결 안 함을 고르거나 맞추기로 잔액을 고쳐 주세요.` };
  if (r.reason === "amount") return { state: "error", choice, testId: "cash-link-error", message: "연결할 금액이 0원 이하예요. 수수료를 확인하거나 연결 안 함을 골라 주세요." };
  return { state: "error", choice, testId, message: "이 계좌는 연결할 수 없어요. 다른 계좌를 고르거나 연결 안 함을 골라 주세요." };
}

/** 상환·부족분·변화 0 미리보기 보조 문구. 해당 없으면 null(기존 문구 유지) */
function flowPreviewSub(result: Extract<FlowBuildResult, { ok: true }>, currency: "KRW" | "USD" | "JPY", type: "buy" | "sell"): string | null {
  if (type === "sell" && result.repay) {
    const full = result.repay.amount >= Math.round(result.amount);
    return full ? `대금 전부를 ${result.repay.name} 상환에 써요` : `대금 중 ${fmtMoney(result.repay.amount)}은 ${result.repay.name} 상환에 써요`;
  }
  if (type === "buy" && result.shortfall > 0) {
    return result.shortfallLoan
      ? `부족한 ${fmtMoney(result.shortfall, currency)}은 ${result.shortfallLoan.name}에서 빌려 채워요`
      : `부족한 ${fmtMoney(result.shortfall, currency)}은 입금으로 함께 기록해요`;
  }
  if (result.before === result.after) return "현금 잔액은 그대로예요";
  return null;
}

/** 미리보기 [계좌명, 이전 잔액, 이후 잔액] + 보조 1줄 */
export function linkPreviewText(ev: Extract<LinkEval, { state: "ok" }>, type: "buy" | "sell", hasFee: boolean): { main: [string, string, string]; sub: string; formula?: string } {
  const { choice, result, name, currency, conv } = ev;
  // 환산이면 보조 줄 앞에 환산식(`$1,235.73 × 1,390원`)을 둔다 — 화면은 이 덩어리를 줄바꿈 없이 보여 준다(ui.md 2절)
  const formula = conv ? `${fmtMoney(conv.tradeAmount, conv.tradeCurrency)} × ${fmtRate(conv)}` : undefined;
  const lead = formula ? `${formula}만큼` : "거래 금액만큼";
  const fee = hasFee ? " (수수료 포함)" : "";
  // 상환·부족분 기록이 함께 켜지면 '거래 금액만큼 늘어요/줄어요'가 숫자와 어긋나므로 실제 처리 결과로 설명한다(#577 U3)
  const flowSub = choice.kind === "cash" ? flowPreviewSub(result, currency, type) : null;
  const sub = flowSub ? `${flowSub}${fee}` : choice.kind === "cash"
    ? `${lead} 현금이 ${type === "buy" ? "줄어요" : "늘어요"}${fee}`
    : formula ? `${lead} 대출이 ${type === "buy" ? "늘어요" : "줄어요"}${fee}` : type === "buy" ? "대출이 늘어요" : "대출이 줄어요";
  return { main: [name, fmtMoney(result.before, currency), fmtMoney(result.after, currency)], sub, formula };
}

/** 환율 표기: USD `1,390원`, JPY `100엔당 905원` */
const fmtRate = (c: LinkConversion): string => {
  const n = `${c.rate.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}원`;
  return c.tradeCurrency === "JPY" ? `100엔당 ${n}` : n;
};

/** 저장 성공 토스트 */
export const linkSavedToast = (type: "buy" | "sell", kind: "cash" | "loan", extra?: { deposit: boolean; loan: boolean }) =>
  extra && (extra.deposit || extra.loan)
    ? `${type === "buy" ? "매수" : "매도"} 거래를 기록했어요. ${extra.loan ? "현금·대출" : "현금 입금"} 기록도 함께 남겼어요`
    : `${type === "buy" ? "매수" : "매도"} 거래를 기록했어요. ${kind === "cash" ? "현금" : "대출"} 기록도 남겼어요`;

/** 거래 스크린샷 N건 저장 토스트(연결 시) */
export const batchLinkToast = (count: number) => `거래 ${count}건을 기록했어요. 현금 기록도 함께 남겼어요`;

/** 거래 삭제 확인창 추가 1줄 — 부족분·상환 일반 기록은 거래와 별개라 남는다(#577, 짝 1개 원칙) */
export const FLOW_KEEP_NOTE = "함께 남긴 입금·대출 기록은 그대로예요";

/** 삭제 확인 안내 1줄(하한 꼬리 포함, ui.md 3절). plan.delta = 실제 잔액 변화 */
export function revertNoteText(plan: RemoveLinkPlan): string {
  const kindLabel = plan.kind === "cash" ? "현금" : "대출";
  const head = `연결된 ${kindLabel} 기록도 함께 지워져요.`;
  if (plan.clamped && plan.delta === 0) return plan.kind === "cash" ? `${head} ${plan.accountName} 잔액은 더 줄지 않아요` : `${head} ${plan.accountName} 잔액은 이미 0원이에요`;
  const sign = plan.delta > 0 ? "+" : plan.delta < 0 ? "-" : "";
  const amount = `${plan.accountName} 잔액 ${sign}${fmtMoney(Math.abs(plan.delta), plan.currency)}`;
  if (!plan.clamped) return `${head} ${amount}`;
  return `${head} ${amount}, ${plan.kind === "cash" ? `잔액이 부족해 ${fmtMoney(cashBalanceFloor(plan.currency), plan.currency)}만 남아요` : "남은 대출보다 커서 0원이 돼요"}`;
}

/** 삭제 완료 토스트 꼬리 */
export const revertToastSuffix = (kind: "cash" | "loan") => ` 연결된 ${kind === "cash" ? "현금" : "대출"} 기록도 지웠어요`;
