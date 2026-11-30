"use client";

// 자산 변화 Hero(#32 r2) — 일·주·월·연·주식 5개 본문이 같은 4단 구조(이름 → 증감 → 시작→끝 → 기간 선택)로 그린다.
// 타이포는 홈 Hero(dashboard.tsx 순자산 헤더)와 같다. views/activity 로컬 전용(카탈로그 미등록).

import { SKELETON_FILL } from "@/components/ui/skeleton";
import { createContext, useContext, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ListChecks } from "lucide-react";
import { formatPriceByMode } from "@/lib/number-utils";
import { getProfitLossColor } from "@/config/theme";
import type { AssetData, MonthlyAssetSnapshot } from "@/types/asset";
import { computeAttributionBetween, dividendInflowOf, type buildLiveAttributionCurr } from "@/lib/report/asset-report";
import { estimateLoanInterest, isCashTrackedForTrades, mapSettlementCauses, SETTLEMENT_CAUSE_LABEL, splitLoanCause, type SettlementCause, type SettlementCauses, type SettlementWindow } from "@/lib/report/settlement";
import { linkedTradeIdOf } from "@/lib/trade/linked-record";
import { InfoHint } from "../../layout/ui/info-hint";
import { SECTION, SectionHeader, SpecRow } from "../../layout/ui/report-section";

// 본문 진입 — Hero 숫자는 자리 고정(fade만), Hero 아래 본문만 살짝 올라온다
export const BODY_ENTER = "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-300";

export const signed = (v: number) => `${v >= 0 ? "+" : ""}${formatPriceByMode(v)}`;

// 월 증감 단일 계산 — 허브 자산 변화 카드와 결산 Hero가 같은 함수를 쓴다(지표 대조표 #5).
// 증감 = 화면 금액(원 반올림)끼리의 차 — Hero 시작→끝 금액·월별 기록 변화와 원 단위까지 같다(COO R3 F1)
export function settlementDelta(w: SettlementWindow, liveNet: number): { prevValue: number; currValue: number; delta: number; pct: number | null } {
  const prevValue = w.start?.netAsset ?? 0;
  const currValue = w.end ? w.end.netAsset : liveNet;
  const delta = Math.round(currValue) - Math.round(prevValue);
  const pct = w.start && prevValue !== 0 ? (delta / Math.abs(prevValue)) * 100 : null;
  return { prevValue, currValue, delta, pct };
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

export function ChangeHero({ title, titleTestId, range, rangeTestId, badge, actions, delta = null, pct = null, start, end, loading, message, aside, note, contentKey, period }: ChangeHeroProps) {
  const slot = useContext(HeroSlotContext);
  const content = (
    <>
        {(title || actions) && <div className="flex min-h-10 items-center gap-2">
          <p className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span data-testid={titleTestId ?? "change-hero-title"} className="text-sm font-semibold text-foreground">{title}</span>
            {range && <span data-testid={rangeTestId} className="text-sm text-muted-foreground tabular-nums">{range}</span>}
          </p>
          {badge}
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
                    {pct >= 0 ? "+" : ""}{pct.toFixed(1)}%
                  </span>
                )}
              </div>
              {start !== undefined && end !== undefined && (
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <p className="text-sm text-muted-foreground tabular-nums">
                    <span data-testid="change-hero-start" data-value={Math.round(start)}>{formatPriceByMode(start)}</span>
                    {" → "}
                    <span data-testid="change-hero-end" data-value={Math.round(end)}>{formatPriceByMode(end)}</span>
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
}

/** 짝 내역(#103) — 결산 `matchedTransfer`와 홈 헤더 상쇄의 단일 출처. 규칙은 matchRecordedTransfers 주석과 같다 */
export function matchRecordedTransferDetail(assetData: AssetData, from: string | null, to: string, rates: { USD: number; JPY: number }): RecordedTransferDetail {
  const detail: RecordedTransferDetail = { out: { stock: 0, crypto: 0, physical: 0, loan: 0 }, in: { stock: 0, crypto: 0 }, viaLoan: { buy: 0, sell: 0 } };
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

export function matchRecordedTransfers(assetData: AssetData, from: string | null, to: string, rates: { USD: number; JPY: number }): number {
  const { out, in: inn } = matchRecordedTransferDetail(assetData, from, to, rates);
  return out.stock + out.crypto + out.physical + out.loan - inn.stock - inn.crypto; // 연결 입금 짝은 음수 기여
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
  const mapped = withLoanCause(mapSettlementCauses(
    effects,
    {
      deltaNet, cashTracked, matchedTransfer: matchRecordedTransfers(assetData, startDate, endDate, rates),
      hasCashRecords: hasCash, estimatedPriceAsUnrecorded: true,
      ...(attr && dividendIds?.size ? { dividend: dividendInflowOf(attr, assetData, dividendIds, rates, false) } : {}),
    },
  ), effects, assetData, startDate, endDate, hasCash, matchRecordedTransferDetail(assetData, startDate, endDate, rates).viaLoan);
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
  const mapped = withLoanCause(mapSettlementCauses(
    effects.length ? effects : [{ key: "cash", amount: deltaNet, estimated: true }],
    {
      deltaNet, cashTracked, matchedTransfer: matchRecordedTransfers(assetData, startDate, endDate, rates),
      hasCashRecords: hasCash, estimatedPriceAsUnrecorded: true,
      ...(dividend !== 0 ? { dividend } : {}),
    },
  ), effects, assetData, startDate, endDate, hasCash, matchRecordedTransferDetail(assetData, startDate, endDate, rates).viaLoan);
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

// 원인 행 1개 — 연·주·월 공용(행 등장 stagger는 i x 40ms)
export function CauseRow({ c, i, hints, groupEstimated, estimatedLabel, animate = true }: {
  c: SettlementCause; i: number; hints: Partial<Record<string, string>>; groupEstimated: boolean; estimatedLabel?: string; animate?: boolean;
}) {
  return (
    // 원인 행 40ms 간격 등장(motion-safe) — 지연 동안은 첫 프레임 상태로 둔다
    <div
      data-testid={CAUSE_TESTID[c.key]}
      data-value={c.amount}
      className={animate ? "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-300" : undefined}
      style={animate ? { animationDelay: `${i * 40}ms`, animationFillMode: "backwards" } : undefined}
    >
      <SpecRow
        label={
          <span className="inline-flex flex-wrap items-center gap-1.5">
            {SETTLEMENT_CAUSE_LABEL[c.key]}
            {hints[c.key] && (
              <span data-screenshot-hide><InfoHint summary={hints[c.key]!} /></span>
            )}
            {c.estimated && !groupEstimated && <span data-testid="cause-estimated-badge" className={CAUSE_BADGE}>{estimatedLabel}</span>}
          </span>
        }
      >
        <span className={getProfitLossColor(c.amount)}>{signed(c.amount)}</span>
      </SpecRow>
    </div>
  );
}

// 월 탭 표시 순서(5.108 A2) — |amount| 내림차순, 같으면 mapped 기존 순서(안정 정렬). mapped 자체는 바꾸지 않는다
export const MONTH_CAUSE_VISIBLE = 2;
export function orderMonthCauses(causes: readonly SettlementCause[]): SettlementCause[] {
  return causes.map((c, i) => ({ c, i })).sort((a, b) => Math.abs(b.c.amount) - Math.abs(a.c.amount) || a.i - b.i).map((x) => x.c);
}

// 월 탭 4행 이상 — 상위 2행 + `외 N개`(나머지 합 = deltaNet − 상위 2행 합, 보이는 줄 합 = Hero 증감) 접기
function MonthCauseRows({ mapped, estimatedLabel, groupEstimated, hints }: {
  mapped: SettlementCauses; estimatedLabel?: string; groupEstimated: boolean; hints: Partial<Record<string, string>>;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const ordered = orderMonthCauses(mapped.causes);
  const top = ordered.slice(0, MONTH_CAUSE_VISIBLE);
  const rest = ordered.slice(MONTH_CAUSE_VISIBLE);
  const restSum = mapped.deltaNet - top.reduce((s, c) => s + c.amount, 0);
  // 그룹 배지가 없고 예측 행이 접힌 쪽에만 있을 때 `외 N개` 줄에 같은 문구 배지
  const restOnlyEstimated = !groupEstimated && rest.some((c) => c.estimated) && !top.some((c) => c.estimated);
  return (
    <>
      {top.map((c, i) => <CauseRow key={c.key} c={c} i={i} hints={hints} groupEstimated={groupEstimated} estimatedLabel={estimatedLabel} />)}
      <div>
      <div
        id={panelId}
        {...(open ? {} : { inert: true, "aria-hidden": true })}
        className={`grid ease-out motion-safe:transition-[grid-template-rows] motion-safe:duration-200 ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="space-y-3 py-3">
            {rest.map((c) => <CauseRow key={c.key} c={c} i={0} hints={hints} groupEstimated={groupEstimated} estimatedLabel={estimatedLabel} animate={false} />)}
          </div>
        </div>
      </div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="-mx-2 flex min-h-10 w-[calc(100%+1rem)] items-center gap-2 rounded-lg px-2 text-left text-sm outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring/50 motion-safe:transition-[background-color] motion-safe:duration-150"
      >
        <span className="inline-flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-muted-foreground">
          {open ? "접기" : `외 ${rest.length}개`}
          {!open && restOnlyEstimated && <span className={CAUSE_BADGE}>{estimatedLabel}</span>}
        </span>
        {!open && <span className={`shrink-0 font-semibold tabular-nums ${restSum === 0 ? "text-muted-foreground" : getProfitLossColor(restSum)}`} data-value={restSum}>{restSum === 0 ? formatPriceByMode(0) : signed(restSum)}</span>}
        <span data-screenshot-hide aria-hidden className="flex size-4 shrink-0">
          <ChevronDown className={`size-4 text-muted-foreground motion-safe:transition-transform motion-safe:duration-200 ${open ? "rotate-180" : ""}`} />
        </span>
      </button>
      </div>
    </>
  );
}

// 변화 원인 블록(5항목). 매수·매도·상환 문구는 쓰지 않는다. 연 탭은 5.124부터 올해 결산 블록(year-settlement-block.tsx)을 쓴다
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
export function CauseBlock({ scope, mapped, estimatedLabel, status, footer, cashTracked }: {
  scope: "month" | "year" | "week";
  mapped?: SettlementCauses;
  estimatedLabel?: string;
  status?: "insufficient" | "error";
  footer?: ReactNode;
  cashTracked?: boolean;
}) {
  const hints = causeHintsFor(scope, mapped, cashTracked);
  // 예측 행이 2개 이상이면 행마다 같은 배지를 반복하지 않고 제목 옆에 1개만 둔다(연 탭 B안은 첫 구간이 늘 예측, ui-review)
  const groupEstimated = !status && (mapped?.causes.filter((c) => c.estimated).length ?? 0) >= 2;
  return (
    <section data-testid="cause-block" data-scope={scope} className={`${SECTION} ${BODY_ENTER}`}>
      <SectionHeader
        icon={ListChecks}
        title="변화 원인"
        badge={groupEstimated ? <span data-testid="cause-estimated-badge" className={CAUSE_BADGE}>{estimatedLabel}</span> : undefined}
      />
      {status === "insufficient" ? (
        <p data-testid="cause-insufficient" className={CAUSE_CAPTION}>올해 기록이 쌓이면 원인을 나눠 보여드려요</p>
      ) : status === "error" || !mapped ? (
        <p data-testid="cause-error" className={CAUSE_CAPTION}>변화 원인을 불러오지 못했어요</p>
      ) : mapped.causes.length === 0 ? (
        <p className={CAUSE_CAPTION}>뚜렷한 변화 원인이 없어요</p>
      ) : (
        scope === "month" && mapped.causes.length > MONTH_CAUSE_VISIBLE + 1 ? (
          <MonthCauseRows mapped={mapped} estimatedLabel={estimatedLabel} groupEstimated={groupEstimated} hints={hints} />
        ) : (
          (scope === "month" ? orderMonthCauses(mapped.causes) : mapped.causes).map((c, i) => (
            <CauseRow key={c.key} c={c} i={i} hints={hints} groupEstimated={groupEstimated} estimatedLabel={estimatedLabel} />
          ))
        )
      )}
      {!status && mapped?.showUnrecordedHint && (
        <p data-testid="cause-unrecorded-hint" className={CAUSE_CAPTION}>입출금을 기록하면 더 정확해져요</p>
      )}
      {footer}
    </section>
  );
}
