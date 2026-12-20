"use client";

// 자산 변화 Hero(#32 r2) — 일·주·월·연·주식 5개 본문이 같은 4단 구조(이름 → 증감 → 시작→끝 → 기간 선택)로 그린다.
// 타이포는 홈 Hero(dashboard.tsx 순자산 헤더)와 같다. views/activity 로컬 전용(카탈로그 미등록).

import { SKELETON_FILL } from "@/components/ui/skeleton";
import { createContext, useContext, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ListChecks } from "lucide-react";
import { formatPriceByMode } from "@/lib/number-utils";
import { ASSET_THEME, ENTER_VIEW, getProfitLossColor } from "@/config/theme";
import type { AssetData, MonthlyAssetSnapshot } from "@/types/asset";
import { formatHeroPct, heroPct } from "@/lib/report/hero-cause-display";
import { computeAttributionBetween, dividendInflowOf, type buildLiveAttributionCurr } from "@/lib/report/asset-report";
import { estimateLoanInterest, isCashTrackedForTrades, mapSettlementCauses, SETTLEMENT_CAUSE_LABEL, splitLoanCause, type SettlementCause, type SettlementCauses, type SettlementWindow } from "@/lib/report/settlement";
import { FLOW_ID, linkedTradeIdOf } from "@/lib/trade/linked-record";
import { InfoHint } from "../../layout/ui/info-hint";
import { SECTION, SectionHeader, SpecRow } from "../../layout/ui/report-section";
import { hasHeldItems, replacedWithin } from "@/lib/asset/asset-storage";

// 본문 진입 — Hero 숫자는 자리 고정(fade만), Hero 아래 본문만 살짝 올라온다
export const BODY_ENTER = ENTER_VIEW;

// 진행 중 배지(5.191) — 면 없는 점선 테두리. 기간 막대의 진행 중 점선과 같은 뜻
export const PROGRESS_BADGE = "shrink-0 whitespace-nowrap rounded border border-dashed border-foreground/45 px-1.5 text-2xs font-semibold leading-4 text-foreground";
// 오래된 값 배지(5.191 색 점검 C4) — Hero `일부 이전 값`과 월 통합 카드 `N일 전 값`이 같은 모양이라 도착지가 눈으로 이어진다
export const STALE_BADGE = "rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground";

export const signed = (v: number) => `${v >= 0 ? "+" : ""}${formatPriceByMode(v)}`;

// 월 증감 단일 계산 — 허브 자산 변화 카드와 결산 Hero가 같은 함수를 쓴다(지표 대조표 #5).
// 증감 = 화면 금액(원 반올림)끼리의 차 — Hero 시작→끝 금액·월별 기록 변화와 원 단위까지 같다(COO R3 F1)
export function settlementDelta(w: SettlementWindow, liveNet: number): { prevValue: number; currValue: number; delta: number; pct: number | null } {
  const prevValue = w.start?.netAsset ?? 0;
  const currValue = w.end ? w.end.netAsset : liveNet;
  const delta = Math.round(currValue) - Math.round(prevValue);
  const pct = w.start ? heroPct(delta, prevValue) : null;
  return { prevValue, currValue, delta, pct };
}

/** 결산 구간(시작 기록 → 끝 기록·지금) 안에 복원·불러오기로 상태를 통째로 바꿨는가(#545) — 결산 Hero·원인·구성·AI 행과 허브 카드가 같은 판정을 쓴다 */
export function settlementReplaced(replaceDates: readonly string[], w: Pick<SettlementWindow, "start" | "end" | "startDate" | "endDate">): boolean {
  const from = w.startDate ?? w.start?.month;
  return !!from && replacedWithin(replaceDates, from, w.end === null ? undefined : w.endDate);
}

// 결산 이름 — "10월 결산"(진행 중·첫 달은 "11월"), 올해가 아니면 "25년 10월 결산"
export function settlementName(month: string, today: string, settled: boolean): string {
  const prefix = month.slice(0, 4) === today.slice(0, 4) ? "" : `${month.slice(2, 4)}년 `;
  return `${prefix}${Number(month.slice(5, 7))}월${settled ? " 결산" : ""}`;
}

export interface ChangeHeroProps {
  title?: ReactNode;         // 없으면 이름 줄 생략(빈 상태)
  titleTestId?: string;
  range?: ReactNode;         // 이름 옆 구간 "9/28 → 10/28"
  rangeTestId?: string;      // 구간 요소 testId(주 탭 week-range)
  badge?: ReactNode;         // 이름 줄 배지(진행 중)
  actions?: ReactNode;       // 이름 줄 오른쪽 끝(월 화살표)
  delta?: number | null;     // null이면 증감 줄 대신 message
  pct?: number | null;
  start?: number;
  end?: number;
  loading?: ReactNode;       // 증감 자리 스켈레톤 + 문구
  message?: ReactNode;       // 오류·빈·첫 달·기록 부족
  aside?: ReactNode;         // 시작→끝 줄 오른쪽(일부 이전 값 배지)
  replaced?: boolean;        // 이 구간 안에 복원·불러오기로 상태를 통째로 바꿨다 — 보류와 같이 순자산 숫자만 남기고 증감 줄 숨김(#545)
  note?: ReactNode;          // Hero 아래 보조 문구(간격 안내)
  contentKey?: string;       // 바뀌면 숫자 영역만 fade-in(위치 고정)
  period?: ReactNode;        // 기간 선택 — ChangeHeroFrame 밖에서 단독으로 쓸 때만
}

// Hero 틀 — 자산 변화 화면이 1회 렌더한다. 본문(일·주·월·연·주식)의 ChangeHero 내용은 슬롯으로 포털되고
// 기간 선택은 틀 맨 아래에 고정돼 본문 전환에도 다시 마운트되지 않는다(썸이 칸 사이를 미끄러짐)
const HeroSlotContext = createContext<HTMLDivElement | null | undefined>(undefined);

export function ChangeHeroFrame({ period, children }: { period: ReactNode; children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  return (
    <HeroSlotContext.Provider value={slot}>
      <section data-testid="change-hero" className={SECTION}>
        <div>
          <div ref={setSlot} />
          <div className="mt-4">{period}</div>
        </div>
      </section>
      {children}
    </HeroSlotContext.Provider>
  );
}

export function ChangeHero({ title, titleTestId, range, rangeTestId, badge, actions, delta = null, pct = null, start, end, loading, message, aside, replaced, note, contentKey, period }: ChangeHeroProps) {
  const slot = useContext(HeroSlotContext);
  const hold = hasHeldItems() || !!replaced; // 보류 중·바꾼 구간(#545): 순자산 숫자만 남기고 증감 줄 숨김(새 문구 0)
  const content = (
    <>
        {/* 이름 줄(5.191) — [이름 굵게] [상태 배지] [구간 muted], 월만 오른쪽 ‹ › */}
        {(title || actions) && <div className="flex min-h-10 items-center gap-2">
          <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span data-testid="change-hero-name" className="text-base font-bold text-foreground">
              <span data-testid={titleTestId ?? "change-hero-title"}>{title}</span>
            </span>
            {badge && <span data-testid="change-hero-badge" className="inline-flex">{badge}</span>}
            {range && (
              <span data-testid="change-hero-range" className="whitespace-nowrap text-sm text-muted-foreground tabular-nums">
                {rangeTestId ? <span data-testid={rangeTestId}>{range}</span> : range}
              </span>
            )}
          </p>
          {actions && <div className="ml-auto sm:ml-2 flex shrink-0 items-center gap-1">{actions}</div>}
        </div>}

        <div key={contentKey} aria-live="polite" className="motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200">
          {loading ? (
            <div data-testid="change-hero-loading" className="mt-1">
              <div aria-hidden className={`h-8 w-44 rounded-md ${SKELETON_FILL}`} />
              <p className="mt-1 text-sm text-muted-foreground">{loading}</p>
            </div>
          ) : delta === null ? (
            message && <div className="mt-1 text-sm text-muted-foreground text-pretty break-keep">{message}</div>
          ) : hold ? (
            end !== undefined && (
              <p className="mt-1 text-sm text-muted-foreground tabular-nums">
                <span data-testid="change-hero-end" data-value={Math.round(end)} className={`font-semibold ${ASSET_THEME.importantText}`}>{formatPriceByMode(end)}</span>
              </p>
            )
          ) : (
            <>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
                <p
                  data-testid="change-hero-delta"
                  data-value={Math.round(delta)}
                  className={`text-2xl font-bold tabular-nums leading-tight ${getProfitLossColor(delta)}`}
                >
                  {signed(delta)}
                </p>
                {pct !== null && (
                  <span className={`text-base font-bold tabular-nums ${getProfitLossColor(delta)}`}>
                    {formatHeroPct(pct)}
                  </span>
                )}
              </div>
              {start !== undefined && end !== undefined && (
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <p className="text-sm text-muted-foreground tabular-nums">
                    <span data-testid="change-hero-start" data-value={Math.round(start)}>{formatPriceByMode(start)}</span>
                    {" → "}
                    <span data-testid="change-hero-end" data-value={Math.round(end)} className={`font-semibold ${ASSET_THEME.importantText}`}>{formatPriceByMode(end)}</span>
                  </p>
                  {aside}
                </div>
              )}
            </>
          )}
          {note && <p className="mt-1 text-sm text-muted-foreground text-pretty break-keep">{note}</p>}
        </div>
    </>
  );
  // 틀 안이면 슬롯으로 포털(슬롯 준비 전 첫 렌더는 비움), 틀 밖이면 단독 섹션
  if (slot !== undefined) return slot ? createPortal(content, slot) : null;
  return (
    <section data-testid="change-hero" className={SECTION}>
      <div>
        {content}
        {period && <div className="mt-4">{period}</div>}
      </div>
    </section>
  );
}

// ── 변화 원인(월 탭 = 그 달, 연 탭 = 올해) — 계산·표시 공용(#32 보완) ──

// 구간 (from, to] 현금 거래 존재 여부 — 시작일 당일은 앞 구간 몫(C15)
function hasCashIn(assetData: AssetData, from: string | null, to: string): boolean {
  return !!from && (assetData.cashTransactions ?? []).some((t) => t.date > from && t.date <= to);
}

// 대출 항목 후처리 — 이자 추정(현재 잔액×금리×구간 일수)과 엔진 대출 순증(B)으로 기록 안 된 변화에서 대출 몫만 뗀다
function withLoanCause(
  mapped: SettlementCauses,
  effects: readonly { key: string; amount: number; estimated?: boolean }[],
  assetData: AssetData,
  startDate: string | null,
  endDate: string,
  hasCashRecords: boolean,
  viaLoan: { buy: number; sell: number } = { buy: 0, sell: 0 },
): SettlementCauses {
  const debts = effects.filter((e) => e.key === "debt");
  // 연결 대출 증가↔매수·상환↔매도 id 짝은 매수·매도 대금이 오간 것이므로 '대출 순증' 몫에서 뺀다(#103)
  const debtNet = debts.reduce((s, e) => s + e.amount, 0) + viaLoan.buy - viaLoan.sell;
  return splitLoanCause(mapped, {
    interest: startDate ? estimateLoanInterest(assetData.loans ?? [], dayDiff(startDate, endDate)) : 0,
    debtIncrease: Math.max(0, -debtNet),
    debtEstimated: debts.some((e) => e.estimated),
    hasCashRecords,
  });
}

const MATCH_DAYS = 3;
const dayDiff = (a: string, b: string) => Math.round(Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);

/**
 * 기록된 출금 ↔ 기록된 매수(주식·코인)·대출 상환·실물 신규 등록 짝짓기(qa R4·R5, cto 판정 b). 구간 (from, to]의 반영 거래만 본다.
 * 출금을 날짜순(같으면 id순)으로, 각 출금은 ±3일 안 후보 중 날짜가 가장 가까운 것부터(같으면 날짜·id순) 남은 금액 한도까지 짝짓는다.
 * 후보 금액은 여러 출금에 나눠 쓸 수 있으나 합계를 넘지 않는다. 금액 허용 오차·메모는 쓰지 않는다. 결정적.
 */
export interface RecordedTransferDetail {
  out: { stock: number; crypto: number; physical: number; loan: number }; // 출금 ↔ 매수·실물 등록·상환 짝 금액(KRW)
  in: { stock: number; crypto: number };                                   // 연결 입금 ↔ 매도 id 짝 금액(비연결 추정 짝은 만들지 않음)
  viaLoan: { buy: number; sell: number };                                  // 연결 대출 증가 ↔ 매수 / 상환 ↔ 매도 id 짝 금액(현금을 거치지 않음)
  /** 부족분 입금 ↔ 대출 추가 id 짝 금액(#577 E2, KRW). stamp 공유 쌍만 — 날짜·금액 추정 금지 */
  viaLoanDeposit: number;
  /** 맞추기 출금·입금(`ctx_flow_s|c_`, #577 E1) 중 out·in에 이미 더한 몫 — 결산이 effects로 상한을 씌울 때 구분용 */
  flow: { out: { stock: number; crypto: number }; in: { stock: number; crypto: number } };
}

/** 짝 내역(#103) — 결산 `matchedTransfer`와 홈 헤더 상쇄의 단일 출처. 규칙은 matchRecordedTransfers 주석과 같다 */
export function matchRecordedTransferDetail(assetData: AssetData, from: string | null, to: string, rates: { USD: number; JPY: number }): RecordedTransferDetail {
  const detail: RecordedTransferDetail = {
    out: { stock: 0, crypto: 0, physical: 0, loan: 0 }, in: { stock: 0, crypto: 0 }, viaLoan: { buy: 0, sell: 0 },
    viaLoanDeposit: 0, flow: { out: { stock: 0, crypto: 0 }, in: { stock: 0, crypto: 0 } },
  };
  if (!from) return detail;
  type Kind = keyof RecordedTransferDetail["out"];
  const inWin = (d: string) => d > from && d <= to;
  const krw = (cur: string | undefined) => (cur === "USD" ? rates.USD : cur === "JPY" ? rates.JPY / 100 : 1);
  const outs = (assetData.cashTransactions ?? [])
    .filter((t) => t.reflected && t.type === "withdrawal" && inWin(t.date))
    .map((t) => ({ id: t.id, date: t.date, left: t.amount * krw(t.currency) }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const cands: { id: string; date: string; left: number; kind: Kind }[] = [
    ...(assetData.transactions ?? []).filter((t) => t.reflected && t.type === "buy" && inWin(t.date)).map((t) => ({
      id: `s:${t.id}`, date: t.date, kind: "stock" as const,
      // 엔진 reflectedTradeFlow와 같은 환산 — 체결 환율 우선(JPY 100엔당), 없으면 현재 환율
      left: t.quantity * t.price * (t.exchangeRate && t.exchangeRate > 0 ? (t.currency === "JPY" ? t.exchangeRate / 100 : t.currency === "KRW" ? 1 : t.exchangeRate) : krw(t.currency)),
    })),
    ...(assetData.cryptoTransactions ?? []).filter((t) => t.reflected && t.type === "buy" && inWin(t.date)).map((t) => ({ id: `c:${t.id}`, date: t.date, kind: "crypto" as const, left: t.quantity * t.price })),
    ...(assetData.loanTransactions ?? []).filter((t) => t.reflected && t.type === "repay" && inWin(t.date)).map((t) => ({ id: `l:${t.id}`, date: t.date, kind: "loan" as const, left: t.amount })),
    // 실물(#58): 거래내역이 없으므로 구간 안 매입일이 있는 신규분을 후보로 둔다(금액 = 매입가, 엔진 buy:physical과 같은 값)
    ...(assetData.physicalAssets ?? []).filter((p) => p.purchaseDate && inWin(p.purchaseDate) && p.purchasePrice > 0).map((p) => ({ id: `p:${p.id}`, date: p.purchaseDate, kind: "physical" as const, left: p.purchasePrice })),
  ];
  // 0단계(#103 연결 계좌): 짝 기록 id로 거래와 정확히 짝지은 몫을 먼저 쓰고 양쪽 left에서 뺀다 — 같은 날짜라 달 경계 분리 없음.
  // 남은 몫만 아래 ±3일 추정(기존 코드, 무변경)으로 간다. 연결 기록이 없으면 이 단계는 아무것도 하지 않는다.
  const stockTx = new Map((assetData.transactions ?? []).filter((t) => t.reflected && inWin(t.date)).map((t) => [t.id, t]));
  const cryptoTx = new Map((assetData.cryptoTransactions ?? []).filter((t) => t.reflected && inWin(t.date)).map((t) => [t.id, t]));
  const tradeOf = (txId: string) => {
    const s = stockTx.get(txId);
    if (s) return { type: s.type, kind: "stock" as const, cand: `s:${s.id}`, krw: s.quantity * s.price * (s.exchangeRate && s.exchangeRate > 0 ? (s.currency === "JPY" ? s.exchangeRate / 100 : s.currency === "KRW" ? 1 : s.exchangeRate) : krw(s.currency)) };
    const c = cryptoTx.get(txId);
    if (c) return { type: c.type, kind: "crypto" as const, cand: `c:${c.id}`, krw: c.quantity * c.price };
    return null;
  };
  const sellLeft = new Map<string, number>(); // 매도 거래별 id 짝에 쓰고 남은 금액(여러 짝 기록이 같은 거래를 두 번 쓰지 않도록)
  for (const t of assetData.cashTransactions ?? []) {
    const txId = t.reflected && inWin(t.date) ? linkedTradeIdOf(t) : null;
    const tr = txId ? tradeOf(txId) : null;
    if (!tr || !txId) continue;
    const o = outs.find((x) => x.id === t.id);
    if (t.type === "withdrawal" && tr.type === "buy" && o) {
      const c = cands.find((x) => x.id === tr.cand);
      if (!c) continue;
      const m = Math.min(o.left, c.left);
      if (m > 0) { o.left -= m; c.left -= m; detail.out[tr.kind] += m; }
    } else if (t.type === "deposit" && tr.type === "sell") {
      // 같은 외화 현금 계좌 연결 입금(4.65 #122): 엔진 매도 줄이 입금과 같은 환산(realizedSellGains)이라 짝 금액도 입금 환산으로 맞춘다
      const sameFx = t.currency !== "KRW" && stockTx.get(txId)?.currency === t.currency;
      const left = sellLeft.get(txId) ?? (sameFx ? t.amount * krw(t.currency) : tr.krw);
      const m = Math.min(t.amount * krw(t.currency), left);
      if (m > 0) { sellLeft.set(txId, left - m); detail.in[tr.kind] += m; }
    }
  }
  for (const t of assetData.loanTransactions ?? []) {
    const txId = t.reflected && inWin(t.date) ? linkedTradeIdOf(t) : null;
    const tr = txId ? tradeOf(txId) : null;
    if (!tr || !txId) continue;
    if (t.type === "borrow" && tr.type === "buy") {
      const c = cands.find((x) => x.id === tr.cand);
      const m = Math.min(t.amount, c ? c.left : 0);
      if (c && m > 0) { c.left -= m; detail.viaLoan.buy += m; }
    } else if (t.type === "repay" && tr.type === "sell") {
      const c = cands.find((x) => x.id === `l:${t.id}`);
      const left = sellLeft.get(txId) ?? tr.krw;
      const m = Math.min(t.amount, left);
      if (m > 0) { sellLeft.set(txId, left - m); detail.viaLoan.sell += m; if (c) c.left -= Math.min(m, c.left); }
    }
  }
  // #577 E1: 맞추기 2단계 출금·입금은 수동 매매(맞추기로 늘고 준 보유)의 짝이다 — ±3일 추정 후보에서 빼고 stock·crypto 몫으로 바로 더한다.
  // 홈은 pairOut·pairIn 한도가, 결산은 capFlowMatch(effects 상한)가 항등식을 지킨다. flow id가 없으면 이 블록은 아무것도 하지 않는다.
  const flowKindOf = (id: string) => (id.startsWith(FLOW_ID.cashStock) ? "stock" as const : id.startsWith(FLOW_ID.cashCrypto) ? "crypto" as const : null);
  for (const o of outs) {
    const k = flowKindOf(o.id);
    if (k && o.left > 0) { detail.out[k] += o.left; detail.flow.out[k] += o.left; o.left = 0; }
  }
  for (const t of assetData.cashTransactions ?? []) {
    const k = t.reflected && t.type === "deposit" && inWin(t.date) ? flowKindOf(t.id) : null;
    if (k) { const m = t.amount * krw(t.currency); detail.in[k] += m; detail.flow.in[k] += m; }
  }
  // #577 E2: 부족분 입금(ctx_flow_x_<stamp>) ↔ 대출 추가(ltx_flow_<stamp>) — 같은 stamp 쌍만. 짝 금액 = min(입금, 대출 추가)
  const FLOW_STAMP = /^\d+_[a-z0-9]+$/;
  const borrowByStamp = new Map<string, number>();
  for (const t of assetData.loanTransactions ?? []) {
    if (!t.reflected || t.type !== "borrow" || !inWin(t.date) || !t.id.startsWith(FLOW_ID.supplyLoan)) continue;
    const st = t.id.slice(FLOW_ID.supplyLoan.length);
    if (FLOW_STAMP.test(st)) borrowByStamp.set(st, (borrowByStamp.get(st) ?? 0) + t.amount);
  }
  if (borrowByStamp.size > 0) {
    for (const t of assetData.cashTransactions ?? []) {
      if (!t.reflected || t.type !== "deposit" || !inWin(t.date) || !t.id.startsWith(FLOW_ID.supplyCash)) continue;
      const st = t.id.slice(FLOW_ID.supplyCash.length);
      const b = borrowByStamp.get(st);
      if (!b || !FLOW_STAMP.test(st)) continue;
      const m = Math.min(t.amount * krw(t.currency), b);
      if (m > 0) { detail.viaLoanDeposit += m; borrowByStamp.set(st, b - m); }
    }
  }
  for (const o of outs) {
    const near = cands
      .filter((c) => c.left > 0 && dayDiff(c.date, o.date) <= MATCH_DAYS)
      .sort((a, b) => dayDiff(a.date, o.date) - dayDiff(b.date, o.date) || a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    for (const c of near) {
      if (o.left <= 0) break;
      const m = Math.min(o.left, c.left);
      o.left -= m; c.left -= m; detail.out[c.kind] += m;
    }
  }
  return detail;
}

/**
 * 결산 E1 상한(#577) — 맞추기 flow 출금·입금이 effects의 매매 효과(buy:stock·sell:stock·코인 대칭)를 넘지 않게 자른다.
 * 사용자가 금액을 키웠을 때 '순유입'이 아니라 '기록 안 된 변화'로 갈리는 것을 막는다(홈은 pairOut·pairIn 한도가 이미 보호).
 * flow 몫이 0이면 입력 그대로.
 */
export function capFlowMatch(d: RecordedTransferDetail, effects: readonly { key: string; amount: number }[]): RecordedTransferDetail {
  const f = d.flow;
  if (f.out.stock + f.out.crypto + f.in.stock + f.in.crypto <= 0) return d;
  const sum = (k: string) => effects.filter((e) => e.key === k).reduce((s, e) => s + e.amount, 0);
  const room = (total: number, flow: number, effect: number) => Math.min(flow, Math.max(0, effect - (total - flow)));
  const out = { ...d.out }, inn = { ...d.in };
  for (const k of ["stock", "crypto"] as const) {
    out[k] = d.out[k] - f.out[k] + room(d.out[k], f.out[k], sum(`buy:${k}`));
    inn[k] = d.in[k] - f.in[k] + room(d.in[k], f.in[k], -sum(`sell:${k}`));
  }
  return { ...d, out, in: inn };
}

/** 결산 matchedTransfer = 출금 ↔ 매수·상환 짝(+) − 연결·맞추기 입금 ↔ 매도 짝(−) − 부족분 입금 ↔ 대출 추가 짝(−, #577 E2) */
const matchedTransferOf = (d: RecordedTransferDetail) => d.out.stock + d.out.crypto + d.out.physical + d.out.loan - d.in.stock - d.in.crypto - d.viaLoanDeposit;
/** 결산 대출 몫에서 뺄 '현금을 거치지 않은 쌍' — 연결 대출 짝 + 부족분 대출 추가(입금과 상쇄된 만큼, #577 E2) */
const viaLoanOf = (d: RecordedTransferDetail) => ({ buy: d.viaLoan.buy + d.viaLoanDeposit, sell: d.viaLoan.sell });

export function matchRecordedTransfers(assetData: AssetData, from: string | null, to: string, rates: { USD: number; JPY: number }, effects?: readonly { key: string; amount: number }[]): number {
  const d = matchRecordedTransferDetail(assetData, from, to, rates);
  return matchedTransferOf(effects ? capFlowMatch(d, effects) : d);
}

/**
 * 구간 원인 5항목 — 월·연이 같은 규칙을 쓴다. 시작일 당일 거래는 앞 구간(앞 달 결산·12월 결산)에 이미 포함이라
 * 제외(includeStartDay=false, C15). deltaNet은 화면 Hero 증감 — 스냅샷 효과와의 차이는 "기록 안 된 변화"로 흡수.
 * 시작이 없거나 끝이 레거시라 분해할 수 없으면 전액을 "기록 안 된 변화"(예측)로 둔다(합계 항등식 유지).
 */
export function computeSettlementCauses({ start, end, live, deltaNet, startDate, endDate, liveCash, exchangeHistory, assetData, rates, dividendIds }: {
  start: MonthlyAssetSnapshot | null;
  end: MonthlyAssetSnapshot | null;          // null = 끝이 오늘 실시간
  live: ReturnType<typeof buildLiveAttributionCurr>;
  deltaNet: number;
  startDate: string | null;
  endDate: string;
  liveCash: number;
  exchangeHistory: Record<string, { USD: number; JPY: number }>;
  assetData: AssetData;
  rates: { USD: number; JPY: number };
  dividendIds?: ReadonlySet<string>; // 배당으로 적은 현금 거래 id(5.190) — 호출처가 읽어 넘긴다. 없으면 종전과 같다
}): { mapped: SettlementCauses; estimatedLabel: "추정" | "일부 추정"; cashTracked: boolean } {
  const attr = start ? computeAttributionBetween(start, end ?? live, exchangeHistory, assetData, rates, false) : null;
  // 결정 4-4 예외 판정: 시작·끝 현금이 모두 0이고 구간 안 입출금 기록도 없으면 현금 미등록 사용자
  const endCash = end ? end.breakdown?.cash ?? 0 : liveCash;
  const hasCashRecords = (assetData.cashTransactions ?? []).some(
    (t) => !!startDate && t.date >= startDate && t.date <= endDate,
  );
  const cashTracked = isCashTrackedForTrades(assetData, { startCash: start?.breakdown?.cash ?? 0, endCash, hasCashRecords, startDate, endDate });
  const effects = attr ? attr.effects : [{ key: "cash" as const, amount: deltaNet, estimated: true }];
  const hasCash = hasCashIn(assetData, startDate, endDate);
  const detail = capFlowMatch(matchRecordedTransferDetail(assetData, startDate, endDate, rates), effects);
  const mapped = withLoanCause(mapSettlementCauses(
    effects,
    {
      deltaNet, cashTracked, matchedTransfer: matchedTransferOf(detail),
      hasCashRecords: hasCash, estimatedPriceAsUnrecorded: true,
      ...(attr && dividendIds?.size ? { dividend: dividendInflowOf(attr, assetData, dividendIds, rates, false) } : {}),
    },
  ), effects, assetData, startDate, endDate, hasCash, viaLoanOf(detail));
  return { mapped, estimatedLabel: !attr || attr.estimated ? "추정" : "일부 추정", cashTracked };
}

/**
 * 연 탭 원인 — 체인 점(앵커 → 올해 enrich 월 …) → 실시간을 구간마다 월 탭과 같은 함수·경계(시작일 제외)로 분해해
 * effects를 이어 붙인다. 실측 구간의 원인은 해당 달 월 탭 원인의 합과 같다. 합계는 deltaNet(Hero 증감)으로 맞춘다.
 */
export function computeChainCauses({ points, live, deltaNet, endDate, liveCash, exchangeHistory, assetData, rates, dividendIds }: {
  points: MonthlyAssetSnapshot[];
  live: ReturnType<typeof buildLiveAttributionCurr>;
  deltaNet: number;
  endDate: string;
  liveCash: number;
  exchangeHistory: Record<string, { USD: number; JPY: number }>;
  assetData: AssetData;
  rates: { USD: number; JPY: number };
  dividendIds?: ReadonlySet<string>; // 배당으로 적은 현금 거래 id(5.190) — 구간마다 월 탭과 같은 함수로 D를 더한다
}): { mapped: SettlementCauses; estimatedLabel: "추정" | "일부 추정" } {
  const effects: Parameters<typeof mapSettlementCauses>[0] = [];
  let estimatedSegments = 0;
  let dividend = 0;
  for (let i = 0; i < points.length; i++) {
    const attr = computeAttributionBetween(points[i], points[i + 1] ?? live, exchangeHistory, assetData, rates, false);
    if (!attr) continue; // 끝점 레거시(체인은 enrich만이라 실시간 끝 외엔 없음) — 차이는 기록 안 된 변화로 흡수
    if (attr.estimated) estimatedSegments++;
    effects.push(...attr.effects);
    if (dividendIds?.size) dividend += dividendInflowOf(attr, assetData, dividendIds, rates, false);
  }
  const start = points[0];
  const startDate = start ? (start.date ?? null) : null;
  const hasCash = hasCashIn(assetData, startDate, endDate);
  const cashTracked = isCashTrackedForTrades(assetData, { startCash: start?.breakdown?.cash ?? 0, endCash: liveCash, hasCashRecords: hasCash, startDate, endDate });
  const detail = capFlowMatch(matchRecordedTransferDetail(assetData, startDate, endDate, rates), effects);
  const mapped = withLoanCause(mapSettlementCauses(
    effects.length ? effects : [{ key: "cash", amount: deltaNet, estimated: true }],
    {
      deltaNet, cashTracked, matchedTransfer: matchedTransferOf(detail),
      hasCashRecords: hasCash, estimatedPriceAsUnrecorded: true,
      ...(dividend !== 0 ? { dividend } : {}),
    },
  ), effects, assetData, startDate, endDate, hasCash, viaLoanOf(detail));
  return { mapped, estimatedLabel: effects.length === 0 || estimatedSegments === points.length ? "추정" : "일부 추정" };
}

const CAUSE_TESTID: Record<string, string> = {
  price: "cause-row-price", valuation: "cause-row-valuation", fx: "cause-row-fx", dividend: "cause-row-dividend", income: "cause-row-income", loan: "cause-row-loan", unrecorded: "cause-row-unrecorded",
};
// 항목 설명(InfoHint) — 대출에는 "상환"·"매수" 문구를 쓰지 않는다(앱 안 이동은 원인이 아님)
const UNRECORDED_HINT = "새로 등록한 자산이나 직접 고친 잔액처럼, 시세·환율·입출금·대출로 설명되지 않는 금액이에요";
// 배당 입금(5.190) — 월·연·주 공통. 배당 입금 줄이 보일 때(D ≥ 10원)만 순유입 도움말을 INCOME_HINT_WITH_DIVIDEND로 바꾼다
export const DIVIDEND_HINT = "현금 입금에 배당으로 적은 금액이에요";
export const INCOME_HINT_WITH_DIVIDEND = "배당 입금을 뺀 입금에서 출금을 뺀 금액이에요";
// 주·일 순유입은 짝 없는 매매를 포함한다(주 정의 유지, qa D-1·ui R-1)
export const WEEK_INCOME_HINT_WITH_DIVIDEND = "넣고 뺀 돈에서 배당 입금을 뺀 금액이에요. 입출금 기록 없이 사고판 금액도 여기에 들어가요";
export const CAUSE_HINT: Record<"month" | "year" | "week", Partial<Record<string, string>>> = {
  month: {
    dividend: DIVIDEND_HINT,
    income: "입금에서 출금을 뺀 금액이에요",
    loan: "대출 이자(추정)와, 늘어난 대출 중 자산에 남지 않은 몫이에요",
    unrecorded: UNRECORDED_HINT,
  },
  year: {
    dividend: DIVIDEND_HINT,
    income: "입금에서 출금을 뺀 금액이에요",
    loan: "대출 이자(추정)와, 늘어난 대출 중 자산에 남지 않은 몫이에요",
    unrecorded: UNRECORDED_HINT,
  },
  // 주 탭(4.79) — 홈 Hero와 같은 정의(짝 없는 매매 포함 순유입, 대출 잔액 변화 양·음 모두). 이자 추정 없음
  week: {
    dividend: DIVIDEND_HINT,
    income: "넣고 뺀 돈이에요. 입출금 기록 없이 사고판 금액도 여기에 들어가요",
    loan: "이 기간 대출 잔액 변화예요. 갚아서 줄면 +, 늘면 −로 보여요",
    unrecorded: UNRECORDED_HINT,
  },
};
const CAUSE_BADGE = "shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs font-semibold text-muted-foreground";
export const CAUSE_CAPTION = "text-sm text-muted-foreground text-pretty";

// 표시 순서(5.108 A2 → 5.191 4기간 공통) — |amount| 내림차순, 같으면 입력 순서(안정 정렬). 입력 배열은 바꾸지 않는다
export const MONTH_CAUSE_VISIBLE = 2;
export function orderMonthCauses<T extends { amount: number }>(causes: readonly T[]): T[] {
  return causes.map((c, i) => ({ c, i })).sort((a, b) => Math.abs(b.c.amount) - Math.abs(a.c.amount) || a.i - b.i).map((x) => x.c);
}

// ── 변화 원인 막대 행(5.191 CauseBars) — 일·주·월·연 4기간 같은 행 모양 ──
export const CAUSE_TITLE_HINT = "넣은 돈은 순유입, 나머지는 불어난 돈이에요";
export interface CauseBarRow {
  key: string;
  label: string;
  amount: number;          // 원 단위 정수
  estimated?: boolean;     // 행 이름 뒤 `추정` 배지(그룹 배지가 없을 때만)
  hint?: string;           // 행 이름 뒤 도움말(InfoHint summary)
  hintBody?: ReactNode;    // 도움말 본문(연 기간 행 입출금 안내)
  total?: boolean;         // 합계 행(성적표 접힘 A, #595) — 위 헤어라인 + 이름 굵게. 없으면 종전
}
// 행 열 = 이름 | 트랙 | 금액 | 쉐브론. 금액 열 폭은 블록 안 모든 행이 같은 값(`--cause-amt`, CauseBarRows가 가장 긴 금액으로 정함)이라
// 행마다 트랙 폭이 같다(ui R5 — 100% 막대 끝 = 다른 행 트랙 끝). md 이상 트랙 상한 24rem + 왼쪽 정렬(ui R3·R4 — 금액이 트랙 바로 옆),
// 360 미만(max-[360px], 경계 규약 #332)은 이름 열 5.5rem·이름 줄바꿈 허용(320 트랙 확보). md 이상 이름 열 9rem(5.194 — 1280 `1~10월(기록 전) ⓘ`·`대출 ⓘ 일부 추정` 한 줄)
const CAUSE_GRID = "grid min-h-8 grid-cols-[minmax(0,7rem)_minmax(0,1fr)_var(--cause-amt,auto)_1rem] max-[360px]:grid-cols-[minmax(0,5.5rem)_minmax(0,1fr)_var(--cause-amt,auto)_1rem] md:grid-cols-[minmax(0,9rem)_minmax(0,24rem)_var(--cause-amt,auto)_1rem] md:justify-start items-center gap-x-2 text-sm";
/** 금액 열 폭(ui R5) — 가장 긴 금액 문자열 기준. 숫자·부호 1ch, 쉼표 0.45ch, 끝 `원`+여유 1.2em(320 실측: `+10,000,000원` 글자 103px ↔ 열 ≈104px) */
export function causeAmountWidth(texts: readonly string[]): string {
  const ch = Math.max(1, ...texts.map((t) => {
    const body = t.replace(/원$/, "");
    const commas = (body.match(/,/g) ?? []).length;
    return body.length - commas + commas * 0.45;
  }));
  return `calc(${Math.round(ch * 100) / 100}ch + 1.2em)`;
}
/** 막대 길이(%) — |값| ÷ 보이는 행 최댓값, 최소 3% */
export function causeBarWidth(amount: number, max: number): number {
  if (max <= 0) return 3;
  return Math.max(3, Math.round((Math.abs(amount) / max) * 1000) / 10);
}

/**
 * 행 이름 줄바꿈 자리(5.194 #401 B, C114) — 괄호 묶음(`1~10월(기록 전)` → `1~10월` | `(기록 전)`) 또는 마지막 띄어쓰기(`기록 안 된` | `변화`)에서만 꺾는다.
 * `기록 전`은 2어절 한 묶음(`10월` | `기록 전`). 꼬리(tail)는 ⓘ와 한 nowrap 묶음이라 괄호 안 줄바꿈·ⓘ 홀로 남기가 없다. 꺾을 자리가 없으면 head는 빈 문자열
 */
const CAUSE_LABEL_KEEP_TAILS = ["기록 전", "남긴 돈"] as const;
export function splitCauseLabel(label: string): { head: string; sep: "" | " "; tail: string } {
  const paren = /^(.+?)(\([^()]*\))$/.exec(label);
  if (paren) return { head: paren[1], sep: "", tail: paren[2] };
  // 2어절 꼬리 묶음 — `N월 기록 전`(해 건너뜀 기간 행)은 `N월` | `기록 전 ⓘ`(`전`만 홀로 남지 않게)
  const keep = CAUSE_LABEL_KEEP_TAILS.find((t) => label.endsWith(` ${t}`));
  const i = keep ? label.length - keep.length - 1 : label.lastIndexOf(" ");
  return i > 0 ? { head: label.slice(0, i), sep: " ", tail: label.slice(i + 1) } : { head: "", sep: "", tail: label };
}

function CauseBarLine({ row, max, groupEstimated, estimatedLabel, i, animate = true, minusSign = false }: {
  row: CauseBarRow; max: number; groupEstimated: boolean; estimatedLabel?: string; i: number; animate?: boolean; minusSign?: boolean;
}) {
  const width = causeBarWidth(row.amount, max);
  const tone = getProfitLossColor(row.amount);
  const { head, sep, tail } = splitCauseLabel(row.label);
  return (
    <div
      data-testid="cause-row"
      data-key={row.key}
      data-value={row.amount}
      data-width={width}
      className={`${CAUSE_GRID}${row.total ? " mt-1 border-t border-border/40 pt-1" : ""} ${animate ? "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-300" : ""}`}
      style={animate ? { animationDelay: `${Math.min(i, 5) * 40}ms`, animationFillMode: "backwards" } : undefined}
    >
      <span className={`flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5 text-sm ${row.total ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
        <span className="min-w-0 break-keep">
          {head && <span className="whitespace-nowrap max-[360px]:whitespace-normal">{head}</span>}
          {head && (sep === " " ? " " : <wbr />)}
          <span className="inline-flex items-center gap-x-1 whitespace-nowrap">
            {tail}
            {row.hint && <span data-screenshot-hide className="inline-flex"><InfoHint summary={row.hint}>{row.hintBody}</InfoHint></span>}
          </span>
        </span>
        {row.estimated && !groupEstimated && <span data-testid="cause-estimated-badge" className={CAUSE_BADGE}>{estimatedLabel}</span>}
      </span>
      <span aria-hidden className={`block h-1.5 overflow-hidden rounded-full bg-foreground/8 ${tone}`}>
        <span className="block h-full rounded-full bg-current opacity-85" style={{ width: `${width}%` }} />
      </span>
      <span className={`whitespace-nowrap text-right text-sm font-bold tabular-nums ${tone}`}>{minusSign ? signed(row.amount).replace(/^-/, "−") : signed(row.amount)}</span>
      <span aria-hidden />
    </div>
  );
}

/** 원인 막대 행 목록 — 4줄 이상이면 상위 2줄 + `외 N개`(나머지 합 = total − 상위 합, 보이는 줄 합 = Hero 증감) */
export function CauseBarRows({ rows, total, groupEstimated, estimatedLabel, keepOrder = false, still = false }: {
  rows: readonly CauseBarRow[]; total?: number; groupEstimated: boolean; estimatedLabel?: string;
  /** true면 |값| 내림차순 재정렬 없이 받은 순서 그대로(성적표 `평가손익 − 이자 = 남긴 돈`, #595). 기본 false = 종전 */
  keepOrder?: boolean;
  /** true면 행 진입 모션 없음(접힘 안 — 열 때마다 재생되지 않게, #595). 기본 false = 종전 */
  still?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const ordered = keepOrder ? [...rows] : orderMonthCauses(rows);
  const folded = ordered.length > MONTH_CAUSE_VISIBLE + 1;
  const top = folded ? ordered.slice(0, MONTH_CAUSE_VISIBLE) : ordered;
  const rest = folded ? ordered.slice(MONTH_CAUSE_VISIBLE) : [];
  const sum = total ?? rows.reduce((a, r) => a + r.amount, 0);
  const restSum = sum - top.reduce((a, r) => a + r.amount, 0);
  // 보이는 행 최댓값 — 접힘이면 상위 행 + 외 줄, 펼침이면 전체
  const max = Math.max(...(open ? ordered : top).map((r) => Math.abs(r.amount)), folded && !open ? Math.abs(restSum) : 0);
  // 그룹 배지가 없고 추정 행이 접힌 쪽에만 있을 때 `외 N개` 줄에 같은 문구 배지
  const restOnlyEstimated = !groupEstimated && rest.some((c) => c.estimated) && !top.some((c) => c.estimated);
  const restWidth = causeBarWidth(restSum, max);
  // 금액 열 폭 공유 — 보이는 행·펼침 행·`외 N개` 금액 중 가장 긴 문자열
  const amtWidth = causeAmountWidth([...ordered.map((r) => signed(r.amount)), ...(folded ? [restSum === 0 ? formatPriceByMode(0) : signed(restSum)] : [])]);
  return (
    <div data-testid="cause-rows" style={{ "--cause-amt": amtWidth } as React.CSSProperties}>
      {top.map((r, i) => <CauseBarLine key={r.key} row={r} max={max} groupEstimated={groupEstimated} estimatedLabel={estimatedLabel} i={i} animate={!still} minusSign={still} />)}
      {folded && (
        <>
          <div
            id={panelId}
            {...(open ? {} : { inert: true, "aria-hidden": true })}
            className={`grid ease-out motion-safe:transition-[grid-template-rows] motion-safe:duration-200 ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
          >
            <div className="min-h-0 overflow-hidden">
              {rest.map((r) => <CauseBarLine key={r.key} row={r} max={max} groupEstimated={groupEstimated} estimatedLabel={estimatedLabel} i={0} animate={false} />)}
            </div>
          </div>
          <button
            type="button"
            data-testid="cause-more"
            data-value={restSum}
            data-width={open ? undefined : restWidth}
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((v) => !v)}
            className={`tap-row -mx-2 w-[calc(100%+1rem)] rounded-lg px-2 text-left outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring/50 motion-safe:transition-[background-color] motion-safe:duration-150 ${CAUSE_GRID} min-h-10`}
          >
            <span className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5 text-sm text-muted-foreground">
              <span className="whitespace-nowrap">{open ? "접기" : `외 ${rest.length}개`}</span>
              {!open && restOnlyEstimated && <span className={CAUSE_BADGE}>{estimatedLabel}</span>}
            </span>
            {open ? <span aria-hidden /> : (
              <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-foreground/8">
                <span className="block h-full rounded-full bg-foreground/45" style={{ width: `${restWidth}%` }} />
              </span>
            )}
            {open ? <span aria-hidden /> : (
              <span className={`whitespace-nowrap text-right text-sm font-bold tabular-nums ${restSum === 0 ? "text-muted-foreground" : "text-foreground"}`}>
                {restSum === 0 ? formatPriceByMode(0) : signed(restSum)}
              </span>
            )}
            <span data-screenshot-hide aria-hidden className="flex size-4 shrink-0">
              <ChevronDown className={`size-4 text-muted-foreground motion-safe:transition-transform motion-safe:duration-200 ${open ? "rotate-180" : ""}`} />
            </span>
          </button>
        </>
      )}
    </div>
  );
}

/** 변화 원인 카드 틀 — 4기간 같은 제목·도움말·행. 행이 없으면 caption */
export function CauseBars({ period, rows, total, estimatedLabel, groupBadge, caption, after, footer, attrs }: {
  period: "day" | "week" | "month" | "year";
  rows: readonly CauseBarRow[] | null;   // null = caption만
  total?: number;
  estimatedLabel?: string;
  groupBadge?: boolean;                  // 추정 행이 2개 이상 — 제목 옆 배지 1개
  caption?: ReactNode;                   // 행 없음·오류·부족 안내
  after?: ReactNode;                     // 행 아래 안내(입출금 기록 권유 등)
  footer?: ReactNode;
  attrs?: Record<`data-${string}`, string>; // 기간별 qa 속성(연 data-state·data-split)
}) {
  if (hasHeldItems()) return null; // 보류 중에는 원인 줄도 숨긴다(#534 M2)
  return (
    <section data-testid="cause-bars" data-period={period} {...attrs} className={`${SECTION} ${BODY_ENTER}`}>
      <SectionHeader
        icon={ListChecks}
        title="변화 원인"
        badge={<>
          <span data-screenshot-hide className="inline-flex"><InfoHint summary={CAUSE_TITLE_HINT} /></span>
          {groupBadge && <span data-testid="cause-estimated-badge" className={CAUSE_BADGE}>{estimatedLabel}</span>}
        </>}
      />
      {rows && rows.length > 0
        ? <CauseBarRows rows={rows} total={total} groupEstimated={!!groupBadge} estimatedLabel={estimatedLabel} />
        : caption}
      {after}
      {footer}
    </section>
  );
}

// 변화 원인 블록(5항목) — 월·주·일은 엔진 원인을 CauseBars 행으로 그린다. 매수·매도·상환 문구는 쓰지 않는다. 연은 year-settlement-block이 같은 CauseBars로 평탄화
// footer: 원인 줄 아래 슬롯(주 탭 — 기록 내역·종목 등락 보기, 4.79). 없으면 렌더 diff 0
// cashTracked: 월 탭 — computeSettlementCauses가 계산에 쓴 값. false면 순유입 도움말을 실제 계산(사고판 금액 순액)에 맞춘다
const MONTH_INCOME_HINT_UNTRACKED = "입출금 기록이 없어 사고판 금액의 차이로 계산했어요";
/** 원인 줄 도움말 — 월 현금 미등록 갈래 + 배당 입금 줄이 있을 때 순유입 문구(5.190).
 *  배당 입금 줄이 없으면 종전 객체 그대로. 주·일은 주 정의 문구, 월 현금 미등록 도움말은 덮지 않는다 */
export function causeHintsFor(scope: "month" | "year" | "week", mapped: SettlementCauses | undefined, cashTracked?: boolean): Partial<Record<string, string>> {
  const untracked = scope === "month" && cashTracked === false;
  const base = untracked ? { ...CAUSE_HINT.month, income: MONTH_INCOME_HINT_UNTRACKED } : CAUSE_HINT[scope];
  if (untracked || !mapped?.causes.some((c) => c.key === "dividend")) return base;
  return { ...base, income: scope === "week" ? WEEK_INCOME_HINT_WITH_DIVIDEND : INCOME_HINT_WITH_DIVIDEND };
}
export function CauseBlock({ scope, period, mapped, estimatedLabel, status, footer, cashTracked }: {
  scope: "month" | "year" | "week";
  period?: "day" | "week" | "month" | "year"; // 표시 칸(일은 scope=week 정의를 쓴다)
  mapped?: SettlementCauses;
  estimatedLabel?: string;
  status?: "insufficient" | "error";
  footer?: ReactNode;
  cashTracked?: boolean;
}) {
  const hints = causeHintsFor(scope, mapped, cashTracked);
  // 추정 행이 2개 이상이면 행마다 같은 배지를 반복하지 않고 제목 옆에 1개만 둔다
  const groupEstimated = !status && (mapped?.causes.filter((c) => c.estimated).length ?? 0) >= 2;
  const rows: CauseBarRow[] | null = status || !mapped ? null : mapped.causes.map((c) => ({
    key: c.key, label: SETTLEMENT_CAUSE_LABEL[c.key], amount: c.amount, estimated: c.estimated, hint: hints[c.key],
  }));
  return (
    <CauseBars
      period={period ?? (scope === "year" ? "year" : scope)}
      rows={rows}
      total={mapped?.deltaNet}
      estimatedLabel={estimatedLabel}
      groupBadge={groupEstimated}
      caption={status === "insufficient" ? (
        <p data-testid="cause-insufficient" className={CAUSE_CAPTION}>올해 기록이 쌓이면 원인을 나눠 보여드려요</p>
      ) : status === "error" || !mapped ? (
        <p data-testid="cause-error" className={CAUSE_CAPTION}>변화 원인을 불러오지 못했어요</p>
      ) : (
        <p className={CAUSE_CAPTION}>뚜렷한 변화 원인이 없어요</p>
      )}
      after={!status && mapped?.showUnrecordedHint ? (
        <p data-testid="cause-unrecorded-hint" className={CAUSE_CAPTION}>입출금을 기록하면 더 정확해져요</p>
      ) : undefined}
      footer={footer}
    />
  );
}
