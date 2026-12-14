"use client";

// 거래 입력 '연결 계좌' 행(#103, ui.md 2절) — 주식·코인 수동 입력 폼 공용.
// 즉시 반영 박스 바로 아래 별도 박스. 후보(같은 통화 현금 + 외화 거래의 원화 현금 + 대출)가 없으면 행 자체를 숨긴다.
import { useCallback, useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { ResyncTxWarning } from "../asset-update/resync-tx-warning";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { lastRefreshedAt } from "@/lib/asset/asset-refresh-status";
import { shouldWarnTxAfterResync } from "@/lib/asset/balance-edits";
import { todayKst } from "@/lib/tax-utils";
import { isLinkDateAllowed, linkAmount, linkCandidates, type LinkTrade } from "@/lib/trade/linked-record";
import { defaultLinkValue, fmtMoney, LINK_NONE, linkPreviewText, linkValueOf, type LinkEval } from "@/lib/trade/link-text";
import { repayableLoans, type RepayChoice, type SupplyChoice } from "@/lib/trade/flow-record";
import type { AssetData } from "@/types/asset";

/** 부족분 처리·매도 후 상환 입력 상태(#577) — 거래 입력 폼이 들고 있다가 evaluateLink·저장에 넘긴다. 저장 키 없음(메모리) */
export interface LinkFlowState {
  supply: SupplyChoice;
  setSupply: (s: SupplyChoice) => void;
  repayOn: boolean;
  setRepayOn: (v: boolean) => void;
  repayLoanId: string;
  setRepayLoanId: (v: string) => void;
  /** 비어 있으면 기본값(min(매도 대금, 대출 잔액)) */
  repayText: string;
  setRepayText: (v: string) => void;
  reset: () => void;
}
/** 사용자 선택값으로 인정할지(빈 값·후보 밖 값 제외) */
export const isPickableLinkValue = (v: string, inList: (v: string) => boolean): boolean => v !== "" && inList(v);

export function useLinkFlowState(): LinkFlowState {
  const [supply, setSupply] = useState<SupplyChoice>({ mode: "deposit" });
  const [repayOn, setRepayOn] = useState(false);
  const [repayLoanId, setRepayLoanId] = useState("");
  const [repayText, setRepayText] = useState("");
  const reset = useCallback(() => { setSupply({ mode: "deposit" }); setRepayOn(false); setRepayLoanId(""); setRepayText(""); }, []);
  return { supply, setSupply, repayOn, setRepayOn, repayLoanId, setRepayLoanId, repayText, setRepayText, reset };
}

/** 매도 후 상환 입력 → 평가용 RepayChoice. 켜지 않았거나 매도가 아니면 null */
export function resolveRepay(flow: LinkFlowState, data: Pick<AssetData, "loans">, trade: Omit<LinkTrade, "id"> | null): RepayChoice | null {
  if (!flow.repayOn || !trade || trade.type !== "sell") return null;
  const loans = repayableLoans(data.loans || []);
  const loan = loans.find((l) => l.id === flow.repayLoanId) ?? loans[0];
  if (!loan) return null;
  const typed = flow.repayText.replace(/[^\d]/g, "");
  const amount = typed !== "" ? Number(typed) : Math.min(trade.currency === "KRW" ? linkAmount(trade) : 0, loan.balance);
  return { loanId: loan.id, amount };
}

export function LinkAccountRow({ data, trade, reflected, value, onChange, ev, hasFee = false, hideResyncWarning = false, flow, batchCount }: {
  data: AssetData;
  trade: Omit<LinkTrade, "id">;
  reflected: boolean;
  value: string;
  onChange: (v: string) => void;
  ev: LinkEval;
  hasFee?: boolean;
  hideResyncWarning?: boolean; // 과거 날짜 질문에 아직 답하지 않았으면 경고를 숨긴다(주식 폼, #311). 기본 false = 기존 그대로
  flow?: LinkFlowState; // 부족분 처리·매도 후 상환(#577). 없으면 부족 시 오류 문구만(종전)
  batchCount?: number; // 거래 스크린샷 N건 연결 — 보조 줄을 `거래 N건을 한 번에 반영해요`로
}) {
  // 거래 스크린샷 N건 연결은 현금 계좌만(대출 짝은 거래 1건 단건에서만)
  const cashOnly = !!batchCount && batchCount > 1;
  const cands0 = linkCandidates(data, trade);
  const cands = cashOnly ? { ...cands0, loans: [] } : cands0;
  const visible = reflected && (cands.cash.length > 0 || cands.loans.length > 0);
  const inList = value === LINK_NONE
    || cands.cash.some((c) => value === linkValueOf({ kind: "cash", cashId: c.id }))
    || cands.loans.some((l) => value === linkValueOf({ kind: "loan", loanId: l.id }));
  const inList0 = (v: string) => v === LINK_NONE || cands.cash.some((c) => v === linkValueOf({ kind: "cash", cashId: c.id })) || cands.loans.some((l) => v === linkValueOf({ kind: "loan", loanId: l.id }));
  // 반영 해제·종목/통화/날짜 변경으로 후보에서 사라지면 '연결 안 함'으로 복귀
  useEffect(() => {
    if (value !== LINK_NONE && (!visible || !inList)) onChange(LINK_NONE);
  }, [visible, inList, value, onChange]);
  // 후보가 1개거나 이번 달 최근 연결 계좌가 있으면 미리 고른다(#577 C1, #103 변경). 사용자가 직접 고른 뒤에는 건드리지 않는다
  const touched = useRef(false);
  const preValue = visible ? defaultLinkValue(data, trade, cashOnly) : LINK_NONE;
  useEffect(() => {
    if (!touched.current && visible && value === LINK_NONE && preValue !== LINK_NONE) onChange(preValue);
  }, [visible, value, preValue, onChange]);
  // Radix 숨은 native select가 마운트 시 보내는 빈 change·후보 밖 값은 사용자 선택이 아니므로 무시한다(D2)
  const pick = (v: string) => { if (!isPickableLinkValue(v, inList0)) return; touched.current = true; onChange(v); };
  // 후보는 있는데 거래일이 이번 달이 아니어서 숨기는 경우만 안내 1줄(즉시 반영 끔·후보 0개는 줄 없음, #119)
  const showNote = reflected && !visible && trade.date.length >= 7 && !isLinkDateAllowed(trade.date)
    && (() => { const c = linkCandidates(data, { ...trade, date: todayKst() }); return c.cash.length + c.loans.length > 0; })();
  if (!visible) {
    return showNote ? (
      <p data-testid="account-link-note" className="px-1 text-xs text-muted-foreground break-keep text-pretty">지난달 거래는 계좌 잔액을 바꾸지 않아요</p>
    ) : null;
  }

  // 현금 그룹: 외화 거래는 같은 통화 현금(달러·엔화) → 원화 현금, 원화 거래는 현금 계좌 하나(ui.md 1절)
  const foreignLabel = trade.currency === "USD" ? "달러 현금" : "엔화 현금";
  const cashGroups = trade.currency === "KRW"
    ? [{ label: "현금 계좌", items: cands.cash }]
    : [
        { label: foreignLabel, items: cands.cash.filter((c) => (c.currency || "KRW") === trade.currency) },
        { label: "원화 현금", items: cands.cash.filter((c) => (c.currency || "KRW") === "KRW") },
      ].filter((g) => g.items.length > 0);
  const chosenKind = ev.state === "none" ? null : ev.choice.kind;
  const preview = ev.state === "ok" ? linkPreviewText(ev, trade.type, hasFee) : null;
  const warnResync = !hideResyncWarning && chosenKind !== null && shouldWarnTxAfterResync({ txDate: trade.date, reflected, refreshedAtIso: lastRefreshedAt(chosenKind) });

  return (
    <>
      <div data-testid="account-link-row" className={`py-2`}>
        <div className="flex items-center gap-2">
          <span className="shrink-0 whitespace-nowrap text-sm font-medium">연결 계좌</span>
          <Select value={value} onValueChange={pick}>
            <SelectTrigger data-testid="account-link-select" aria-label="연결 계좌" className="min-w-0 flex-1 [&>span]:truncate">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={LINK_NONE}>연결 안 함</SelectItem>
              {cashGroups.map((g) => (
                <SelectGroup key={g.label}>
                  <SelectLabel>{g.label}</SelectLabel>
                  {g.items.map((c) => <SelectItem key={c.id} value={linkValueOf({ kind: "cash", cashId: c.id })}>{c.name}</SelectItem>)}
                </SelectGroup>
              ))}
              {cands.loans.length > 0 && (
                <SelectGroup>
                  <SelectLabel>대출</SelectLabel>
                  {cands.loans.map((l) => <SelectItem key={l.id} value={linkValueOf({ kind: "loan", loanId: l.id })}>{l.name}</SelectItem>)}
                </SelectGroup>
              )}
            </SelectContent>
          </Select>
        </div>
        {/* 잔액 미리보기: 항상 마운트, 펼침만 전환(연타 시 재마운트 0) */}
        <div className={`grid motion-safe:transition-[grid-template-rows,opacity] motion-safe:duration-300 ${preview ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
          <div className="overflow-hidden" inert={!preview} aria-hidden={!preview}>
            <p data-testid="cash-link-preview" aria-live="polite" className="mt-2 break-keep text-sm tabular-nums">
              {preview && (
                <>
                  <span>{preview.main[0]} </span>
                  {/* 금액은 각각 한 덩어리(nowrap), 화살표 앞뒤 공백에서만 줄바꿈 — 320px에서 10억 이상도 넘치지 않게 */}
                  <span data-testid="link-preview-before" className="whitespace-nowrap">{preview.main[1]}</span>
                  <span className="text-muted-foreground"> → </span>
                  <span data-testid="link-preview-after" className="whitespace-nowrap font-semibold">{preview.main[2]}</span>
                </>
              )}
            </p>
            <p className="break-keep text-pretty text-xs text-muted-foreground">
              {batchCount && batchCount > 1 ? `거래 ${batchCount}건을 한 번에 반영해요` : preview?.formula && preview.sub.startsWith(preview.formula) ? (
                <>
                  <span className="whitespace-nowrap">{preview.formula}</span>
                  {preview.sub.slice(preview.formula.length)}
                </>
              ) : preview?.sub}
            </p>
          </div>
        </div>
        {flow && <ShortfallBlock data={data} ev={ev} flow={flow} />}
        {flow && trade.type === "sell" && <RepayBlock data={data} trade={trade} ev={ev} flow={flow} />}
      </div>
      {/* 접힘 상태에서는 렌더하지 않는다: 높이 0 래퍼도 부모 space-y 간격을 한 칸 더 만든다(ui-review) */}
      {chosenKind && warnResync && (
        <ResyncTxWarning
          category={chosenKind}
          show
          refreshedAtIso={lastRefreshedAt(chosenKind)}
          todayKst={todayKst()}
          id="link-resync-warning"
          linkVariant
        />
      )}
      {ev.state === "error" && (
        <div role="alert" data-testid={ev.testId} className="py-2 text-sm text-destructive font-medium break-keep text-pretty">
          {ev.message}
        </div>
      )}
    </>
  );
}

// ── 부족분 처리(#577, ui.md 2절) — 잔액이 모자라면 저장을 막는 대신 세 선택지. 항상 마운트, 펼침만 전환(재마운트 0) ──
function ShortfallBlock({ data, ev, flow }: { data: AssetData; ev: LinkEval; flow: LinkFlowState }) {
  const sf = ev.state === "ok" || ev.state === "none" ? ev.shortfall : undefined;
  const mode = flow.supply.mode;
  const loans = data.loans || [];
  const loanId = flow.supply.mode === "loan" ? flow.supply.loanId : loans[0]?.id ?? "";
  const opts: { key: "deposit" | "loan" | "none"; testId: string; label: string; sub: string }[] = [
    { key: "deposit", testId: "link-shortfall-deposit", label: "입금으로 함께 기록", sub: "현금 입금 기록을 함께 남겨요" },
    ...(sf?.canLoan ? [{ key: "loan" as const, testId: "link-shortfall-loan", label: "대출에서 추가", sub: "대출 추가와 입금을 함께 남겨요" }] : []),
    { key: "none", testId: "link-shortfall-none", label: "연결 안 함", sub: "잔액은 그대로 두고 거래만 저장해요" },
  ];
  const choose = (k: "deposit" | "loan" | "none") => flow.setSupply(k === "loan" ? { mode: "loan", loanId } : { mode: k });
  return (
    <div data-screenshot-hide data-testid="link-shortfall" className={`grid motion-safe:transition-[grid-template-rows,opacity] motion-safe:duration-300 ${sf ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
      <div className="overflow-hidden" inert={!sf} aria-hidden={!sf}>
        {sf && (
          <div className="space-y-1 pt-3">
            <p aria-live="polite" className="text-sm font-medium tabular-nums">부족분 약 <span className="whitespace-nowrap">{fmtMoney(sf.amount, sf.currency)}</span></p>
            <div role="radiogroup" aria-label="부족분 처리" className="space-y-0.5">
              {opts.map((o) => {
                const on = (o.key === mode) || (o.key === "deposit" && mode === "loan" && !sf.canLoan);
                return (
                  <button
                    key={o.key} type="button" role="radio" aria-checked={on} data-testid={o.testId} onClick={() => choose(o.key)}
                    className={`tap-row flex min-h-10 w-full items-start gap-2 rounded-lg px-3 py-2 text-left motion-safe:transition-[background-color] ${on ? "bg-muted" : ""}`}
                  >
                    <span className="min-w-0 flex-1 break-keep text-pretty">
                      <span className="block text-sm">{o.label}</span>
                      <span className="block text-xs text-muted-foreground">{o.sub}</span>
                    </span>
                    {on && <Check className="mt-0.5 size-4 shrink-0" aria-hidden />}
                  </button>
                );
              })}
            </div>
            {mode === "loan" && sf.canLoan && (
              <Select value={loanId} onValueChange={(v) => flow.setSupply({ mode: "loan", loanId: v })}>
                <SelectTrigger data-testid="link-shortfall-loan-select" aria-label="추가할 대출" className="min-w-0 w-full data-[size=default]:h-10 [&>span]:truncate"><SelectValue /></SelectTrigger>
                <SelectContent>{loans.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
              </Select>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ── 매도 후 대출 상환(#577, ui.md 2절) — 입금 짝 + 일반 상환·출금. 상환액 ≤ 대출 잔액 ──
function RepayBlock({ data, trade, ev, flow }: { data: AssetData; trade: Omit<LinkTrade, "id">; ev: LinkEval; flow: LinkFlowState }) {
  const loans = repayableLoans(data.loans || []);
  // 원화 매도를 원화 현금에 입금할 때만. 오류 상태(상환액 초과)에서도 토글·입력은 남겨 고칠 수 있게 한다
  const choice = ev.state === "none" ? null : ev.choice;
  const acct = choice?.kind === "cash" ? (data.cash || []).find((c) => c.id === choice.cashId) : undefined;
  const ok = !!acct && (acct.currency || "KRW") === "KRW" && trade.currency === "KRW";
  if (!ok || loans.length === 0) return null;
  const repay = ev.state === "ok" ? ev.result.repay : null;
  const loan = loans.find((l) => l.id === flow.repayLoanId) ?? loans[0];
  const sellAmount = linkAmount(trade);
  return (
    <div data-screenshot-hide className="space-y-2 pt-3">
      <label className="flex min-h-10 cursor-pointer items-center justify-between gap-3">
        <span id="link-repay-label" className="text-sm font-medium">이 중 대출 상환</span>
        <Switch data-testid="link-repay-toggle" aria-labelledby="link-repay-label" checked={flow.repayOn} onCheckedChange={flow.setRepayOn} />
      </label>
      {flow.repayOn && (
        <div className="space-y-2">
          {loans.length > 1 && (
            <Select value={loan.id} onValueChange={flow.setRepayLoanId}>
              <SelectTrigger aria-label="상환할 대출" className="min-w-0 w-full data-[size=default]:h-10 [&>span]:truncate"><SelectValue /></SelectTrigger>
              <SelectContent>{loans.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
            </Select>
          )}
          <label className="flex items-center gap-2 text-sm">
            <span className="shrink-0 font-medium">상환액</span>
          <Input
            data-testid="link-repay-amount" aria-label="상환액" inputMode="numeric" className="h-10 min-w-0 flex-1 text-right tabular-nums"
            value={flow.repayText !== "" ? Number(flow.repayText).toLocaleString("ko-KR") : Math.min(sellAmount, loan.balance).toLocaleString("ko-KR")}
            onChange={(e) => flow.setRepayText(e.target.value.replace(/[^\d]/g, ""))}
          />
            <span className="shrink-0 text-muted-foreground">원</span>
          </label>
          {repay && (
            <p aria-live="polite" className="break-keep text-sm tabular-nums">
              <span>{repay.name} </span>
              <span className="whitespace-nowrap">{fmtMoney(repay.before)}</span>
              <span className="text-muted-foreground"> → </span>
              <span className="whitespace-nowrap font-semibold">{fmtMoney(repay.after)}</span>
            </p>
          )}
          {repay && repay.amount < sellAmount && (
            <p data-testid="link-repay-note" className="break-keep text-pretty text-xs text-muted-foreground">남은 약 <span className="whitespace-nowrap">{fmtMoney(sellAmount - repay.amount)}</span>은 입금으로 기록해요</p>
          )}
        </div>
      )}
    </div>
  );
}
