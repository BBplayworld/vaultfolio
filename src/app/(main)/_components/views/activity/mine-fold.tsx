"use client";

// `내 돈 기준으로 보기` 접힘(5.269 대표 수정 2차) — 모든 자산 탭에서만(주식 탭 DOM 0). 정적 행(카운트업·순차 재생 없음, 펼침 높이 전환만), 설명 문장 0.
// 행 = 원장과 같은 패턴. 값은 `mineRows`(원장과 같은 반올림, 항등식 3개 원 단위).
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ASSET_THEME } from "@/config/theme";
import { formatPriceByMode } from "@/lib/number-utils";
import type { MineRows } from "@/lib/report/performance-basis";

interface LoanItem { id: string; name: string; rate: number; annual: number }
const money = (v: number, signed = false) => `${v < 0 ? "−" : signed && v > 0 ? "+" : ""}${formatPriceByMode(Math.abs(v))}`;
const rate = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}%`;
const tone = (v: number) => (v > 0 ? ASSET_THEME.profit : v < 0 ? ASSET_THEME.loss : "text-foreground");

interface RowProps { id: string; value: number; label: string; amount: string; amountClass?: string; total?: boolean; sub?: string; first?: boolean; dot?: string; asButton?: { open: boolean; onClick: () => void } }
function Row({ id, value, label, amount, amountClass = "text-foreground", total, sub, first, dot = "bg-foreground/30", asButton }: RowProps) {
  const inner = (
    <>
      <span aria-hidden className={`size-2 rounded-full ${dot}`} />
      <span className={`flex min-w-0 items-center gap-1 text-sm ${asButton ? "" : "whitespace-nowrap"} ${total ? "font-bold text-foreground" : "text-muted-foreground"}`}>
        {label}
        {asButton && <ChevronDown aria-hidden className={`size-3.5 motion-safe:transition-transform motion-safe:duration-200 ${asButton.open ? "rotate-180" : ""}`} />}
      </span>
      <span className="flex flex-col items-end">
        <span className={`whitespace-nowrap text-sm tabular-nums ${total ? "font-bold" : "font-semibold"} ${amountClass}`}>{amount}</span>
        {sub && <span className="whitespace-nowrap text-2xs tabular-nums text-muted-foreground">{sub}</span>}
      </span>
    </>
  );
  const cls = `grid min-h-10 w-full grid-cols-[12px_1fr_auto] items-center gap-2 text-left ${first ? "" : total ? "border-t border-foreground/20" : "border-t border-border/40"}`;
  return asButton
    ? <button type="button" data-testid={id} data-value={value} aria-expanded={asButton.open} onClick={asButton.onClick} className={`${cls} outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring/50`}>{inner}</button>
    : <div data-testid={id} data-value={value} className={cls}>{inner}</div>;
}

export function MineFold({ rows, loans }: { rows: MineRows; loans: LoanItem[] }) {
  const [open, setOpen] = useState(false);
  const [loansOpen, setLoansOpen] = useState(false);
  const hasInterest = rows.interest > 0;
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger data-testid="report-mine-trigger" className="flex min-h-10 w-full items-center justify-between gap-2 rounded-lg bg-muted/30 px-3 text-sm font-medium text-foreground">
        <span>내 돈 기준으로 보기</span>
        <ChevronDown aria-hidden className={`size-4 shrink-0 text-muted-foreground motion-safe:transition-transform motion-safe:duration-200 ${open ? "rotate-180" : ""}`} />
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-2">
        <div role="list" className="flex flex-col" data-testid="mine-rows">
          <Row first id="mine-row-base" value={rows.base} label="넣은 돈" amount={money(rows.base)} />
          {rows.loan !== 0 && <Row id="mine-row-loan" value={-rows.loan} label="− 대출" amount={money(-rows.loan)} />}
          {rows.deposit !== 0 && <Row id="mine-row-deposit" value={-rows.deposit} label="− 받은 보증금" amount={money(-rows.deposit)} />}
          <Row id="mine-row-equity" value={rows.equity} label="= 내 돈" amount={money(rows.equity)} total dot="bg-foreground/60" />
          <Row id="mine-row-gain" value={rows.gain} label={rows.gain < 0 ? "− 평가손익" : "+ 평가손익"} amount={money(rows.gain, true)} amountClass={tone(rows.gain)} dot={`${tone(rows.gain)} bg-current`} sub={rows.gainRate !== null ? `${rate(rows.gainRate)} 내 돈 대비` : undefined} />
          <Row id="mine-row-net" value={rows.net} label="= 순자산" amount={money(rows.net)} amountClass={`font-bold ${ASSET_THEME.importantText}`} total dot="bg-foreground/60" />
          {hasInterest && (
            <>
              <p className="mt-2 border-t border-border/60 pt-2 text-2xs text-muted-foreground">1년 이자 빼면</p>
              <Row first id="mine-row-interest" value={-rows.interest} label="− 1년 이자(추정)" amount={money(-rows.interest)}
                dot="bg-foreground/30" asButton={loans.length > 0 ? { open: loansOpen, onClick: () => setLoansOpen((v) => !v) } : undefined} />
              {loans.length > 0 && (
                <div className={`grid motion-safe:transition-[grid-template-rows] motion-safe:duration-200 ${loansOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`} {...(loansOpen ? {} : { inert: true, "aria-hidden": true })}>
                  <div className="min-h-0 overflow-hidden">
                    {loans.map((l) => (
                      <button key={l.id} type="button" data-testid="mine-loan-item" aria-label={`${l.name} 대출 수정`}
                        onClick={() => window.dispatchEvent(new CustomEvent("trigger-edit-loan", { detail: { id: l.id } }))}
                        className="grid min-h-10 w-full grid-cols-[1fr_auto] items-center gap-2 border-t border-border/40 pl-5 text-left text-sm outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring/50">
                        <span className="flex min-w-0 items-baseline gap-1.5 text-muted-foreground"><span className="min-w-0 truncate">{l.name}</span><span className="shrink-0 tabular-nums">{l.rate}%</span></span>
                        <span className="whitespace-nowrap font-semibold tabular-nums text-foreground">{`−${formatPriceByMode(Math.round(l.annual))}/년`}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <Row id="mine-row-after" value={rows.after} label="= 이자 뺀 평가손익" amount={money(rows.after, true)} amountClass={tone(rows.after)} total dot={`${tone(rows.after)} bg-current`} sub={rows.afterRate !== null ? `${rate(rows.afterRate)} 내 돈 대비` : undefined} />
            </>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
