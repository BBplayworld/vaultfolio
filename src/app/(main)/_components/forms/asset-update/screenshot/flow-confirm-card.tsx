"use client";

// 맞추기 결과 화면의 '돈의 흐름' 확인 카드(#577, ui.md 4절) — 주식·코인 공용.
// 앱이 순매수·순매도 추정과 출처를 미리 채우고, 사용자가 `반영`을 1번 누르면 현금·대출 기록이 생긴다.
// `기록 안 함`·닫기·되돌리기 전에는 현금·대출 데이터를 바꾸지 않는다(이 컴포넌트는 순수 입력 상태만 갖는다). 반영 계산은 flow-record.ts.
import { useMemo, useState } from "react";
import { AlertCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ASSET_THEME } from "@/config/theme";
import { fmtMoney } from "@/lib/trade/link-text";
import { cashBalanceFloor } from "@/lib/trade/cash-tx-utils";
import {
  flowDoubleDeduct, flowSourceValue, krwPerUnit, parseFlowSource, repayableLoans, sortCashByBroker,
  type FlowApplyItem, type FlowEstimate, type FlowSource,
} from "@/lib/trade/flow-record";
import type { AssetData } from "@/types/asset";

type Cur = "KRW" | "USD" | "JPY";

/** 카드에 그릴 행 — 증권사별 최대 2행, 3곳 이상은 합산 1행(C12) */
interface RowModel {
  key: string;
  testId: string;
  title: string;
  /** 요약 줄(합산 행의 증권사별 내역 `삼성 외 2곳`) */
  summary?: string;
  side: "buy" | "sell";
  amountKrw: number;
  broker: string;
}

export function buildRowModels(rows: readonly FlowEstimate[], brokerLabel: string): RowModel[] {
  if (rows.length <= 2) {
    return rows.map((r, i) => ({ key: `${r.broker}|${r.side}`, testId: `flow-row-${i}`, title: r.broker || `${brokerLabel} 미지정`, side: r.side, amountKrw: r.amountKrw, broker: r.broker }));
  }
  const net = rows.reduce((s, r) => s + (r.side === "buy" ? r.amountKrw : -r.amountKrw), 0);
  const first = rows[0].broker || `${brokerLabel} 미지정`;
  return [{ key: "sum", testId: "flow-row-sum", title: `전체 ${rows.length}곳 합산`, summary: `${first} 외 ${rows.length - 1}곳`, side: net >= 0 ? "buy" : "sell", amountKrw: Math.round(Math.abs(net)), broker: `전체 ${rows.length}곳` }];
}

const digits = (cur: Cur, v: string) => {
  if (cur !== "USD") return v.replace(/[^\d]/g, "").replace(/^0+(?=\d)/, "");
  const c = v.replace(/[^\d.]/g, "");
  const dot = c.indexOf(".");
  return dot < 0 ? c.replace(/^0+(?=\d)/, "") : `${c.slice(0, dot) || "0"}.${c.slice(dot + 1).replace(/\./g, "").slice(0, 2)}`;
};
const fmtInput = (v: string) => { if (!v) return ""; const [i, f] = v.split("."); const h = Number(i || "0").toLocaleString("ko-KR"); return f === undefined ? h : `${h}.${f}`; };

interface RowState { source: string; text: string; cur: Cur }

export function FlowConfirmCard({ rows, kind, data, rates, today, cashRefreshedAtIso, loanRefreshedAtIso, open, onApply, onSkip }: {
  rows: readonly FlowEstimate[];
  kind: "stock" | "crypto";
  /** 현재(맞추기 적용 직후) 자산 — 현금·대출 후보와 이중 차감 판정에 쓴다 */
  data: AssetData;
  rates: { USD: number; JPY: number };
  today: string;
  cashRefreshedAtIso: string | null;
  loanRefreshedAtIso: string | null;
  /** 접힘 전환용(반영·기록 안 함 뒤 false) — 항상 마운트, 재마운트 0 */
  open: boolean;
  onApply: (items: FlowApplyItem[]) => boolean;
  onSkip: () => void;
}) {
  const brokerLabel = kind === "stock" ? "증권사" : "거래소";
  const models = useMemo(() => buildRowModels(rows, brokerLabel), [rows, brokerLabel]);
  const cashAll = data.cash || [];
  const loanAll = data.loans || [];
  const curOf = (id: string): Cur => (cashAll.find((c) => c.id === id)?.currency as Cur | undefined) || "KRW";
  const defaultText = (m: RowModel, cur: Cur) => {
    const v = m.amountKrw / krwPerUnit(cur, rates);
    return cur === "USD" ? String(Math.round(v * 100) / 100) : String(Math.round(v));
  };

  // 행 기본값: 매수 = 같은 이름 현금(없으면 첫 현금) 1순위, 매도 = 기록 안 함. 이중 차감 계좌는 기록 안 함(보완 5).
  const initial = useMemo(() => {
    const out: Record<string, RowState> = {};
    let doubled = false;
    let soldDefault = false;
    let short = false;
    for (const m of models) {
      let source = { t: "none" } as FlowSource;
      if (m.side === "buy") {
        // 잔액이 충분한 현금만 기본 출처 후보(부족한 계좌로 열어 오류·비활성 반영이 처음부터 보이지 않게). 없으면 기록 안 함 + 안내
        const first = sortCashByBroker(cashAll, m.broker).find((c) => c.balance - m.amountKrw / krwPerUnit((c.currency as Cur | undefined) || "KRW", rates) >= cashBalanceFloor((c.currency as Cur | undefined) || "KRW"));
        if (first) source = { t: "cash", cashId: first.id };
        else if (cashAll.length > 0) short = true;
        else if (loanAll[0]) source = { t: "loan", loanId: loanAll[0].id };
      } else if (m.side === "sell") soldDefault = true;
      if (source.t !== "none") {
        const cur: Cur = source.t === "cash" ? curOf(source.cashId) : "KRW";
        const amt = Number(defaultText(m, cur));
        if (flowDoubleDeduct(data, source, m.side, amt, { today, cashRefreshedAtIso, loanRefreshedAtIso })) { source = { t: "none" }; doubled = true; }
      }
      const cur: Cur = source.t === "cash" || source.t === "deposit" ? curOf(source.cashId) : "KRW";
      out[m.key] = { source: flowSourceValue(source), text: defaultText(m, cur), cur };
    }
    return { state: out, doubled, soldDefault, short };
    // 카드는 맞추기 직후 1번 만든다 — 이후 입력은 상태가 들고 있다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [models]);
  const [state, setState] = useState<Record<string, RowState>>(initial.state);
  const [warn] = useState<"double" | "sell" | "short" | null>(() => (initial.doubled ? "double" : initial.short ? "short" : initial.soldDefault ? "sell" : null));
  // 처음 '기록 안 함'으로 열린 행의 출처를 모두 고르면 경고를 거둔다(C8)
  const initialNone = useMemo(() => models.filter((m) => parseFlowSource(initial.state[m.key].source).t === "none").map((m) => m.key), [models, initial]);
  const sellAmount = models.filter((m) => m.side === "sell").reduce((s, m) => s + m.amountKrw, 0);

  const patch = (key: string, p: Partial<RowState>) => setState((prev) => ({ ...prev, [key]: { ...prev[key], ...p } }));
  const changeSource = (m: RowModel, value: string) => {
    const src = parseFlowSource(value);
    const cur: Cur = src.t === "cash" || src.t === "deposit" ? curOf(src.cashId) : "KRW";
    // 통화가 같으면 사용자가 고친 금액을 유지하고, 다르면 오늘 환율 기준 추정으로 다시 채운다(C16)
    patch(m.key, { source: value, ...(cur !== state[m.key].cur ? { text: defaultText(m, cur), cur } : {}) });
  };

  // 행 검사(오류 문구 role="alert") — 잔액 초과·대출 잔액 초과
  const check = (m: RowModel): { amount: number; src: FlowSource; error: string | null; preview: string | null } => {
    const st = state[m.key];
    const src = parseFlowSource(st.source);
    const amount = Number(st.text) || 0;
    if (src.t === "none" || !(amount > 0)) return { amount, src, error: null, preview: null };
    if (src.t === "loan") {
      const loan = loanAll.find((l) => l.id === src.loanId);
      if (!loan) return { amount, src, error: "대출을 찾을 수 없어요", preview: null };
      const after = loan.balance + (m.side === "buy" ? amount : -amount);
      if (m.side === "sell" && amount > loan.balance) return { amount, src, error: "대출 잔액보다 많이 갚을 수 없어요", preview: null };
      return { amount, src, error: null, preview: `${loan.name} ${fmtMoney(loan.balance)} → ${fmtMoney(after)}` };
    }
    const cash = cashAll.find((c) => c.id === src.cashId);
    if (!cash) return { amount, src, error: "현금 계좌를 찾을 수 없어요", preview: null };
    const cur = (cash.currency as Cur | undefined) || "KRW";
    if (m.side === "buy" && src.t === "cash" && cash.balance - amount < cashBalanceFloor(cur) - 1e-9) return { amount, src, error: "잔액보다 많이 쓸 수 없어요", preview: null };
    if (src.t === "deposit") return { amount, src, error: null, preview: `${cash.name} 입금과 출금을 함께 기록해요` };
    const after = m.side === "buy" ? cash.balance - amount : cash.balance + amount;
    return { amount, src, error: null, preview: `${cash.name} ${fmtMoney(cash.balance, cur)} → ${fmtMoney(after, cur)}` };
  };
  const checks = models.map((m) => ({ m, c: check(m) }));
  const anyLive = checks.some(({ c }) => c.src.t !== "none" && c.amount > 0);
  const anyError = checks.some(({ c }) => c.error);
  const net = models.reduce((s, m) => s + (m.side === "buy" ? m.amountKrw : -m.amountKrw), 0);
  const titleId = "flow-confirm-title";

  const apply = () => {
    if (!anyLive || anyError) return;
    const items: FlowApplyItem[] = checks
      .filter(({ c }) => c.src.t !== "none" && c.amount > 0)
      .map(({ m, c }) => ({ kind, side: m.side, broker: m.broker, source: c.src, amount: c.amount }));
    onApply(items);
  };

  return (
    <div className={`grid motion-safe:transition-[grid-template-rows,opacity] motion-safe:duration-300 ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
      <div className="overflow-hidden" inert={!open} aria-hidden={!open}>
        <div
          data-screenshot-hide data-testid="flow-confirm-card" role="group" aria-labelledby={titleId}
          className="mt-3 space-y-3 border-t border-border/40 pt-3 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-200"
        >
          <div className="space-y-1">
            <h3 id={titleId} className="text-sm font-semibold">돈의 흐름</h3>
            <p className="text-sm tabular-nums">
              <span className={net >= 0 ? ASSET_THEME.profit : ASSET_THEME.loss}>{net >= 0 ? "순매수" : "순매도"}</span>{" "}
              약 <span className="whitespace-nowrap">{fmtMoney(Math.abs(net))}</span>
            </p>
            <p className="break-keep text-pretty text-xs text-muted-foreground">맞춘 보유 변화로 추정했어요. 실제와 다르면 금액을 고쳐 주세요</p>
          </div>

          {warn && initialNone.some((k) => parseFlowSource(state[k]?.source ?? "none").t === "none") && (
            <p data-testid="flow-warning" className={`flex items-start gap-1.5 break-keep text-pretty text-sm ${ASSET_THEME.importantText}`}>
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                {warn === "double"
                  ? "이미 맞춘 현금 잔액에 들어간 금액일 수 있어요. 아니면 출처를 골라 주세요"
                  : warn === "short"
                  ? "현금 잔액이 모자라요. 출처를 골라 주세요"
                  : <>매도 대금으로 약 <span className="whitespace-nowrap">{fmtMoney(sellAmount)}</span>이 생겼을 수 있어요. 출처를 고르면 반영해요</>}
              </span>
            </p>
          )}

          <div className="divide-y divide-border/40">
            {checks.map(({ m, c }, i) => {
              const st = state[m.key];
              const cashSorted = sortCashByBroker(cashAll, m.broker);
              const loans = m.side === "sell" ? repayableLoans(loanAll) : loanAll;
              const cur = st.cur;
              return (
                <div key={m.key} data-testid={m.testId} className="space-y-2 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      <span className={m.side === "buy" ? ASSET_THEME.profit : ASSET_THEME.loss}>{m.side === "buy" ? "매수" : "매도"}</span> {m.title}
                    </p>
                    {m.summary && <p className="text-xs text-muted-foreground">{m.summary}</p>}
                  </div>
                  <div className="flex flex-col gap-2 min-[375px]:flex-row">
                    <Select value={st.source} onValueChange={(v) => changeSource(m, v)}>
                      <SelectTrigger data-testid={`flow-source-select-${i}`} aria-label={`${m.title} 출처`} className="min-w-0 flex-1 data-[size=default]:h-10 [&>span]:truncate">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {cashSorted.length > 0 && (
                          <SelectGroup>
                            <SelectLabel>{m.side === "buy" ? "현금 계좌" : "입금 받은 곳"}</SelectLabel>
                            {cashSorted.map((a) => <SelectItem key={a.id} value={flowSourceValue({ t: "cash", cashId: a.id })}>{a.name}</SelectItem>)}
                          </SelectGroup>
                        )}
                        {m.side === "buy" && cashSorted.length > 0 && <SelectItem value={flowSourceValue({ t: "deposit", cashId: cashSorted[0].id })}>입금(월급 등)</SelectItem>}
                        {loans.length > 0 && (
                          <SelectGroup>
                            <SelectLabel>대출</SelectLabel>
                            {loans.map((l) => <SelectItem key={l.id} value={flowSourceValue({ t: "loan", loanId: l.id })}>{m.side === "buy" ? "대출 추가" : "대출 상환"} · {l.name}</SelectItem>)}
                          </SelectGroup>
                        )}
                        <SelectItem value="none">기록 안 함</SelectItem>
                      </SelectContent>
                    </Select>
                    <div className="relative min-[375px]:w-44">
                      <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">약</span>
                      <Input
                        data-testid={`flow-amount-input-${i}`} aria-label={`${m.title} 금액`} inputMode={cur === "USD" ? "decimal" : "numeric"}
                        className="h-10 pl-8 text-right tabular-nums" value={fmtInput(st.text)}
                        onChange={(e) => patch(m.key, { text: digits(cur, e.target.value) })}
                      />
                    </div>
                  </div>
                  {cur !== "KRW" && c.src.t !== "none" && <p className="text-xs text-muted-foreground">오늘 환율 기준이라 약이에요 · {cur === "USD" ? "$" : "¥"} 단위</p>}
                  {c.preview && <p data-testid={`flow-row-preview-${i}`} aria-live="polite" className="break-keep text-xs tabular-nums text-muted-foreground">{c.preview}</p>}
                  {c.error && <p role="alert" className="break-keep text-xs font-medium text-destructive">{c.error}</p>}
                </div>
              );
            })}
          </div>

          <div className="flex gap-2 max-sm:[&>button]:flex-1 sm:justify-end">
            <Button type="button" variant="brand" className="h-10" data-testid="flow-apply" disabled={!anyLive || anyError} onClick={apply}>반영</Button>
            <Button type="button" variant="secondary" className="h-10" data-testid="flow-skip" onClick={onSkip}>기록 안 함</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
