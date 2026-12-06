"use client";

// 연 탭 변화 원인(5.124 #237 → 5.191 평탄화) — Hero 아래 첫 블록. 월·주·일과 같은 원인 막대 행(CauseBars).
// 합계의 정본은 Hero다(블록에 합계·%·시작→끝을 다시 쓰지 않는다. 1월 초는 Hero가 지난 해 결산을 보여 준다).
// 계산은 기존 연 체인·원인 함수를 그대로 부르고(`year-settlement.ts`가 구간만 나눈다) 저장·전송은 하지 않는다. views/activity 로컬 전용.

import { useEffect, useRef } from "react";
import { track } from "@/lib/analytics/ga";
import { buildLiveAttributionCurr } from "@/lib/report/asset-report";
import { resolveYearChain, SETTLEMENT_CAUSE_LABEL, snapshotDate } from "@/lib/report/settlement";
import {
  YEAR_SETTLE_COPY, buildYearConclusion, groupYearSettlement, hasReflectedCashIn, hasYearRows, isYearCashTracked, pickYearEndSnapshot,
  resolveFirstYearChain, resolveYearTarget, splitYearChain, yearConclusionText, yearGrowthSingleHint, yearHeadText, yearIncomeHint, yearHelpText, yearIncomeName,
  yearPeriodDateText, yearPeriodLabel, yearPeriodNoteText, yearPeriodPhrase, yearSettlementTitle,
  type YearGroups, type YearPeriodRow, type YearTarget,
} from "@/lib/report/year-settlement";
import type { AssetData, DailyAssetSnapshot, MonthlyAssetSnapshot } from "@/types/asset";
import { useAssetNavigation } from "../../layout/navigation/navigation-context";
import { CAUSE_CAPTION, CAUSE_HINT, CauseBars, computeChainCauses, type CauseBarRow } from "./change-hero";

export type YearSettlementState = "measured" | "mixed" | "estimated-only" | "first-year" | "closed";

export interface YearSettlementModel {
  target: YearTarget;
  state: YearSettlementState;
  split: "measured" | "mixed" | "estimated-only";
  title: string;
  total: number;                                    // 숨김 전 합 = 대상 해 증감(원)
  heroStart: number;                                // 증감의 시작값(첫 해 = 시작점 기록)
  firstStart: string | null;                        // 첫 해 시작일
  head: { text: string; delta: number } | null;     // 1월 초 머리 줄
  groups: YearGroups | null;
  period: YearPeriodRow | null;
  periodLabel: string | null;
  periodSub: string | null;                         // 기간 행 둘째 줄
  periodCashNote: boolean;
  conclusion: { n: number; m: number } | null;
  phrase: string;
  periodNote: string | null;                        // 결론 줄이 없고 나눈 기간이 제목과 다를 때
  incomeHint: string;
  help: string;
  showCashLink: boolean;
}

type Live = ReturnType<typeof buildLiveAttributionCurr>;

/**
 * 연 탭 결산 모델. null = 블록 없음(올해 값 없음·첫 해 시작점 없음). 읽기 전용 — 인자로 받은 값만 쓴다.
 * 열린 해: 앵커 → 올해 enrich 월 → 실시간. 닫힌 해(1/1~1/10): 끝점 = 그 해 마지막 enrich 월 기록, 끝값 = 년도별 그 해 항목.
 */
export function buildYearSettlementModel({ assetData, monthly, daily, rates, exchangeHistory, summary, today, dividendIds }: {
  assetData: AssetData;
  monthly: MonthlyAssetSnapshot[];
  daily: DailyAssetSnapshot[];
  rates: { USD: number; JPY: number };
  exchangeHistory: Record<string, { USD: number; JPY: number }>;
  summary: Parameters<typeof buildLiveAttributionCurr>[2];
  today: string;
  dividendIds?: ReadonlySet<string>; // 배당으로 적은 현금 거래 id(5.190) — 없으면 종전과 같다
}): YearSettlementModel | null {
  const target = resolveYearTarget(assetData.yearlyNetAssets ?? [], today);
  if (!target) return null;
  const { year, closed } = target;
  const endSnap = closed ? pickYearEndSnapshot(monthly, year) : null;
  const endDate = closed ? (endSnap ? snapshotDate(endSnap) : null) : today;
  const first = !target.start;

  // 체인 점 — 첫 해는 시작점 기록부터, 그 밖은 기존 연 체인(닫힌 해는 today 자리에 끝 기록일)
  let points: MonthlyAssetSnapshot[] | null = null;
  if (endDate) {
    points = first
      ? resolveFirstYearChain(monthly, closed ? null : daily, assetData, year, endDate)
      : resolveYearChain(monthly, target.start!.year, target.start!.netAsset, endDate);
  }
  if (first && !points) return null;

  const firstStart = first ? points![0].date! : null;
  const heroStart = first ? points![0].netAsset : target.start!.netAsset;
  const heroDelta = target.end.netAsset - heroStart;
  const live: Live | null = closed
    ? (endSnap ? ({ ...endSnap, _date: endDate, _display: endDate } as unknown as Live) : null)
    : buildLiveAttributionCurr(assetData, rates, summary);
  const liveCash = closed ? endSnap?.breakdown?.cash ?? 0 : summary.cashValue;
  const run = (pts: MonthlyAssetSnapshot[], deltaNet: number) =>
    computeChainCauses({ points: pts, live: live!, deltaNet, endDate: endDate!, liveCash, exchangeHistory, assetData, rates, dividendIds });
  const split = points && live
    ? splitYearChain(points, heroStart, heroDelta, run)
    : { kind: "estimated-only" as const, total: Math.round(heroDelta), period: null, measured: null };

  const groups = split.measured ? groupYearSettlement(split.measured.mapped) : null;
  const period = split.period;
  const skipped = !!target.start && target.start.year !== year - 1;
  const conclusion = buildYearConclusion(groups);
  const phrase = yearPeriodPhrase({ year, closed, period, firstStart });
  const measuredStart = points ? points[split.kind === "mixed" ? 1 : 0] : undefined;
  const hasGroupRows = hasYearRows(groups, null);
  return {
    target,
    state: split.kind === "estimated-only" ? "estimated-only" : closed ? "closed" : first ? "first-year" : split.kind,
    split: split.kind,
    title: yearSettlementTitle({ year, closed, firstStart }),
    total: split.total,
    heroStart,
    firstStart,
    head: closed ? { text: yearHeadText(target, firstStart), delta: split.total } : null,
    groups,
    period,
    periodLabel: period ? yearPeriodLabel(period, skipped) : null,
    periodSub: period ? (skipped ? yearPeriodDateText(period) : `${YEAR_SETTLE_COPY.periodSub} · ${yearPeriodDateText(period)}`) : null,
    periodCashNote: !!period && hasReflectedCashIn(assetData, period.from, period.until),
    conclusion,
    phrase,
    periodNote: !conclusion && period && hasGroupRows ? yearPeriodNoteText(period) : null,
    incomeHint: yearIncomeHint(phrase, isYearCashTracked(assetData, measuredStart, liveCash, endDate ?? today), groups?.income,
      !!split.measured?.mapped.causes.some((c) => c.key === "dividend")),
    help: yearHelpText(groups?.income),
    showCashLink: !closed && !!split.measured?.mapped.showUnrecordedHint && (assetData.cash?.length ?? 0) >= 1,
  };
}

/**
 * 연 원인 행 평탄화(5.191) — 3묶음 머리·결론 문장 없이 월·주·일과 같은 원인 행으로. 계산 0(모델 값을 그대로 행으로 옮긴다).
 * 넣은 돈 → `순유입` 행, 불어난 돈 하위 줄(시세 변동·평가 갱신·환율 효과·배당 입금) → 각 행, 빠져나간 돈 → `대출` 행,
 * 기록 안 된 변화 그대로, 월 기록 전 기간 → `1~9월(기록 전)` 행 1개. 행 합 = 현행 묶음·기간 행 합.
 */
export function yearCauseRows(model: YearSettlementModel): CauseBarRow[] {
  const { groups, period } = model;
  const rows: CauseBarRow[] = [];
  if (groups?.income !== null && groups?.income !== undefined) rows.push({ key: "income", label: SETTLEMENT_CAUSE_LABEL.income, amount: groups.income, hint: model.incomeHint });
  for (const c of groups?.growth?.rows ?? []) rows.push({ key: c.key, label: SETTLEMENT_CAUSE_LABEL[c.key], amount: c.amount, hint: CAUSE_HINT.year[c.key] });
  if (groups?.loan !== null && groups?.loan !== undefined) rows.push({ key: "loan", label: SETTLEMENT_CAUSE_LABEL.loan, amount: groups.loan, hint: YEAR_SETTLE_COPY.loanHint });
  if (groups?.unrecorded) rows.push({ key: "unrecorded", label: SETTLEMENT_CAUSE_LABEL.unrecorded, amount: groups.unrecorded.amount, hint: CAUSE_HINT.year.unrecorded });
  if (period && model.periodLabel) {
    const label = model.periodLabel.endsWith("기록 전") ? model.periodLabel : `${model.periodLabel}(기록 전)`;
    rows.push({
      key: "period", label, amount: period.amount, hint: YEAR_SETTLE_COPY.periodHint,
      hintBody: model.periodCashNote ? <p data-testid="year-settle-period-cash-note" className="text-pretty break-keep">{YEAR_SETTLE_COPY.periodCashNote}</p> : undefined,
    });
  }
  return rows;
}

export function YearSettlementBlock({ model, status }: { model?: YearSettlementModel | null; status?: "error" }) {
  const { navigate } = useAssetNavigation();
  const hasRows = !!model && hasYearRows(model.groups, model.period);
  // 값과 함께 그려졌을 때(행 1개 이상) 연 탭 진입당 1회. 금액·비율·상태 값은 보내지 않는다
  const sent = useRef(false);
  useEffect(() => {
    if (!hasRows || sent.current) return;
    sent.current = true;
    track("feature_use", { category: "year_settlement" });
  }, [hasRows]);

  if (status === "error" || !model) {
    return <CauseBars period="year" rows={null} caption={<p data-testid="cause-error" className={CAUSE_CAPTION}>{YEAR_SETTLE_COPY.error}</p>} />;
  }
  return (
    <CauseBars
      period="year"
      rows={hasRows ? yearCauseRows(model) : null}
      total={model.total}
      caption={(
        <p data-testid="year-settle-empty" className={CAUSE_CAPTION}>
          {model.split === "estimated-only" ? YEAR_SETTLE_COPY.empty : "뚜렷한 변화 원인이 없어요"}
        </p>
      )}
      after={hasRows && model.showCashLink ? (
        <button
          type="button"
          data-testid="year-settle-cash-link"
          onClick={() => navigate({ type: "detail", tab: "cash" })}
          className="tap-row relative z-10 inline-flex min-h-10 items-center text-left text-sm font-medium text-brand underline underline-offset-2 dark:text-indigo-300"
        >
          {YEAR_SETTLE_COPY.cashLink}
        </button>
      ) : undefined}
      attrs={{ "data-state": model.state, "data-split": model.split }}
    />
  );
}
