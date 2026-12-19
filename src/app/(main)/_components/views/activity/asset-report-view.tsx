"use client";

import { hasHeldItems, replacedWithin } from "@/lib/asset/asset-storage";
import { useReplaceDates } from "@/hooks/use-replace-dates";
import { kstWindowStartMonth } from "@/lib/asset/kst-period";
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Trophy, Sprout, Star, TrendingUp, Sparkles, Banknote, PieChart, Globe2, Repeat, ChevronRight, ChevronDown, Wallet, Link2, type LucideIcon } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAssetData } from "@/contexts/asset-data-context";
import { formatPriceByMode, formatShortCurrency } from "@/lib/number-utils";
import { ASSET_THEME, getProfitLossColor, PAGE_TITLE, SEGMENT_TRACK_DARK, SEGMENT_ON_DARK, SEGMENT_PRESS } from "@/config/theme";
import { buildAssetReport, computeFxExposure, formatAttributionDate } from "@/lib/report/asset-report";
import { buildFxExposureLines } from "@/lib/report/composition";
import { computeAssetGrade, tierLabel, diffGrade, toSnapshotGrade, GRADE_THRESHOLDS, type AxisKey, type GradeTier } from "@/lib/report/asset-grade";
import { computeRecordStats } from "@/lib/report/record-streak";
import { listArchivedDates } from "@/lib/asset/snapshot-archive";
import { fetchProfitRef, computePeriodStockProfitTotal, anchorProfitRefToHeldPrices } from "@/lib/finance/profit-utils";
import { isTrialMode } from "@/lib/trial/trial-mode";
import { useProfitBasisStore } from "@/stores/profit-basis-store";
import type { ProfitRefResponse } from "@/app/api/finance/profit/route";
import { normalizeTicker } from "@/lib/finance/finance-service";
import { InfoHint } from "../../layout/ui/info-hint";
import { computeBreakdown } from "@/lib/xray/stock-xray";
import { computeStockTotals, groupStocksByTicker, mergeStockGroup } from "../detail/asset-detail-tabs";
import { CauseBarRows, type CauseBarRow } from "./change-hero";
import { BrailleAxis, DotBand, DotBoard, DotCountText, DotMeter, type DotTone } from "./dot-viz";
import { boardDots, chooseDotStep, dotCount, monthlyProfitTrend, TREND_MIN_MONTHS, validTrendCount } from "@/lib/report/performance-dots";
import { useAssetNavigation } from "../../layout/navigation/navigation-context";
import { PromptPreviewDialog } from "../../layout/ui/prompt-preview-dialog";
import { track } from "@/lib/analytics/ga";
import { AI_PROMPT_TEMPLATES, type AssetPromptContext } from "@/lib/ai-prompts";
import { useDividendAnnualTotals } from "./performance-hub";
import { DIVIDEND_FETCH_FAILED_MESSAGE, isDividendReady } from "@/lib/finance/dividend-client";
import { readDailySnapshots, readMonthlySnapshots } from "@/lib/asset/snapshot-storage";
import { SECTION, GROUP_BADGE, SectionHeader, SpecRow } from "../../layout/ui/report-section";
import { NetworthBenchmarkBlock } from "./networth-benchmark-block";
import { SettlementAiButton } from "./settlement-view";
import { StockLabelBlock } from "./stock-label-block";
import { getReportTab, setReportTab, type ReportTab } from "./report-tab";
import { useStockLabels } from "@/hooks/use-stock-labels";
import { buildGrowBoards, growStatus as growStatusOf } from "@/lib/asset/grow-kinds";
import { isPreviewEnv } from "@/lib/cloud-sync/config";
import { kstTodayString } from "@/lib/asset/import-inherit";

// 부호 색상 텍스트 (상승=빨강/하락=파랑)
/** 0(−0·0.0% 반올림 포함)은 부호·손익색 없이 — 손실인데 `+0원`으로 보이던 표기 정리 */
export const zeroSafe = (v: number, digits = 0) => (Math.abs(v) < 0.5 * 10 ** -digits ? 0 : v);
export const signPrefix = (v: number, digits = 0) => (zeroSafe(v, digits) > 0 ? "+" : "");
/**
 * 투입 대비 성과 결론 1줄 — 사실 문장만(5.268 #595, 평가어·5%/15% 구간 폐지: 크기는 점 개수와 %가 말한다).
 * 이자가 있으면 '이자'를 말하고, 남긴 돈 0이면 '변동 없음'.
 */
export function conclusionText(allNet: number, allNetRate: number | null, annualInterest: number): string {
  if (annualInterest > 0) return allNetRate === null || allNetRate < 0 ? "이자를 빼면 넣은 돈보다 줄었어요." : "이자를 내고도 넣은 돈보다 늘었어요.";
  if (allNetRate === null || Math.round(allNet) === 0) return "아직 늘거나 줄어든 돈이 없어요.";
  return allNetRate < 0 ? "넣은 돈보다 줄었어요." : "넣은 돈보다 늘었어요.";
}

function Signed({ value, className = "" }: { value: number; className?: string }) {
  const v = zeroSafe(value);
  return (
    <span className={`font-semibold tabular-nums ${getProfitLossColor(v)} ${className}`}>
      {signPrefix(v)}{formatPriceByMode(v)}
    </span>
  );
}

const SECTION_TITLE = "text-base font-bold text-foreground";
// 계산 근거의 값 앞 범위 뱃지 — 헤더 행 없이 각 금액이 어느 기준인지 그 자리에서 읽히게.
// brand 톤은 그룹 제목(GROUP_BADGE) 전용으로 예약하고, 범위 뱃지는 중성 2단으로 낮춰 구분한다.
const SCOPE_BADGE = "shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold";
const SCOPE_MAIN = `${SCOPE_BADGE} bg-foreground/10 text-foreground`;  // 주 — 전체 기준
const SCOPE_SUB = `${SCOPE_BADGE} bg-muted text-muted-foreground`;      // 보조 — 금융자산·연간
// 여러 줄 설명 캡션 — 가독성 위해 line-height ≥1.5(leading-relaxed). 단일 줄에도 무해.
const CAPTION = "text-sm text-muted-foreground leading-relaxed";


// ── 별점 (0~5, 0.5 단위 · 반개 지원) ──────────────────────────────────
function StarRating({ score, size = "sm", muted = false, tight = false }: { score: number | null; size?: "sm" | "lg"; muted?: boolean; tight?: boolean }) {
  const px = size === "lg" ? "size-6 sm:size-7" : tight ? "size-4 max-[390px]:size-3.5" : "size-4";
  const stars = [0, 1, 2, 3, 4];
  const val = score ?? 0;
  return (
    <span className={`inline-flex items-center ${tight ? "gap-0.5 max-[390px]:gap-px" : "gap-0.5"}`} role="img" aria-label={score === null ? "측정불가" : `5점 만점에 ${val}점`}>
      {stars.map((i) => {
        const fill = Math.min(1, Math.max(0, val - i)); // 0 / 0.5 / 1
        return (
          <span key={i} className={`relative inline-block ${px}`}>
            <Star className={`${px} ${muted || score === null ? "text-muted-foreground/30" : "text-muted-foreground/25"}`} />
            {fill > 0 && !muted && score !== null && (
              <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
                <Star className={`${px} text-amber-400 fill-current`} />
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

// 트로피 티어 색 — 테두리 대신 그림자(드롭섀도) 관례.
// 등급이 높을수록 채도·글로우가 강해진다(bronze 은은 → platinum 강렬한 블룸).
// export: 홈 화면 순자산 헤더의 미니 트로피 배지(dashboard.tsx)도 같은 팔레트 재사용.
// 등급색은 트로피 아이콘·그림자 전용 — 글자에 쓰지 않는다(5.192 E6: gold 흰 위 2.13 등 대비 미달). 등급 이름·점수 글자는 text-foreground
export const TIER_STYLE: Record<GradeTier, { color: string; shadow: string }> = {
  bronze: { color: "text-amber-700/80 dark:text-amber-600", shadow: "drop-shadow-[0_2px_6px_rgba(180,83,9,0.28)]" },
  silver: { color: "text-slate-400", shadow: "drop-shadow-[0_2px_9px_rgba(148,163,184,0.45)]" },
  gold: { color: "text-amber-500", shadow: "drop-shadow-[0_2px_13px_rgba(245,158,11,0.6)]" },
  platinum: { color: "text-indigo-500", shadow: "drop-shadow-[0_0_18px_rgba(99,102,241,0.8)]" },
};

// 등급 한 줄 — 채점 기준을 알리는 사실형(#239). 숫자는 GRADE_THRESHOLDS.tier를 그대로 써서 기준이 바뀌면 문장도 따라간다
const TIER_CUT = GRADE_THRESHOLDS.tier;
export const TIER_SUMMARY: Record<GradeTier, string> = {
  bronze: `종합 점수가 ${TIER_CUT.silver}점 미만이에요. 축을 펼치면 점수 기준이 보여요.`,
  silver: `종합 점수가 ${TIER_CUT.silver}점 이상이에요. ${TIER_CUT.gold}점부터 골드예요.`,
  gold: `종합 점수가 ${TIER_CUT.gold}점 이상이에요. ${TIER_CUT.platinum}점부터 플래티넘이에요.`,
  platinum: `종합 점수가 ${TIER_CUT.platinum}점 이상이에요.`,
};

// 축 링크 글자 — 축 문장은 채점 기준이라 링크로 쓰지 않고, 링크가 있는 3축만 도착지 이름을 따로 둔다(#239)
const AXIS_LINK_LABELS: Partial<Record<AxisKey, string>> = {
  diversification: "주식 X-Ray 보기",
  growth: "연도별 자산 변화 보기",
  habit: "현금 보기",
};

const AXIS_ICONS: Record<AxisKey, typeof TrendingUp> = {
  growth: TrendingUp,
  earningQuality: PieChart,
  leverage: Banknote,
  diversification: Globe2,
  habit: Repeat,
};

/** 상단 측정 문구 — 잠정 축이 있으면 '측정 완료'라 말하지 않는다 */
export function gradeCountCaption(grade: { measuredCount: number; axes: { pending?: boolean }[] }): string {
  const pending = grade.axes.filter((a) => a.pending).length;
  if (pending > 0) return `5축 중 ${pending}축 잠정`;
  return grade.measuredCount >= 5 ? "5축 모두 측정 완료" : `5축 중 ${grade.measuredCount}축 측정`;
}

/** 5축 카드 헤더 칩 — 잠정 축은 확정 측정에서 뺀다(상단 문구와 같은 판정) */
export function gradeChipLabel(grade: { measuredCount: number; axes: { pending?: boolean }[] }): string {
  const pending = grade.axes.filter((a) => a.pending).length;
  return `${Math.max(0, grade.measuredCount - pending)}/5 측정`;
}

export function AssetReportView() {
  const { assetData, getAssetSummary, exchangeRates, snapshotVersion, recordGradeSnapshot } = useAssetData();
  const { navigate } = useAssetNavigation();
  const summary = getAssetSummary();
  const report = useMemo(() => buildAssetReport(assetData, summary), [assetData, summary]);

  const [promptOpen, setPromptOpen] = useState(false);
  // 레버리지 근거·대출 상세는 기본 접힘 — 결론(이자 내고 남는 돈)까지 시선이 빨리 닿게
  const [leverageDetailOpen, setLeverageDetailOpen] = useState(false);
  const [howOpen, setHowOpen] = useState(false); // 접힘 A `모든 자산, 어떻게 나왔나`(5.268)
  const [openAxes, setOpenAxes] = useState<Set<AxisKey>>(() => new Set()); // 5축 줄 펼침(5.108 C5) — 기본 전부 접힘, 다중 펼침

  // 배당 (성과 허브·배당 차트와 동일 쿼리 키 → 캐시 공유)
  // 이자(연 환산)·주식(최근 1년)과 기간 길이를 맞추기 위해 배당도 올해 12개월(실적+예상)을 쓴다.
  // annualActual(올해 실지급분)만 쓰면 연중에는 약 N/12만 잡혀 레버리지 수익이 구조적으로 과소계상된다.
  // 조회 실패(failedCount>0)도 확정 아님 — 실패를 배당 0으로 계산해 등급·스냅샷에 기록하지 않는다
  const { isLoading: divLoading, failedCount: divFailed, annualTotal: annualDividend } = useDividendAnnualTotals();
  const divReady = isDividendReady(divLoading, divFailed);

  // 최근 1년 주식 시세차익 (1년 전 종가 대비, KIS 기준가 — period yearly. 자산 변화 주식 연 탭(올해 기준 ytd)과 정의가 다르다, #558)
  const tickerList = useMemo(
    () => Array.from(new Set(
      assetData.stocks
        .filter((s) => s.ticker && s.category !== "unlisted" && s.inactiveStatus !== "delisted")
        .map((s) => normalizeTicker(s))
        .filter(Boolean),
    )).sort().join(","),
    [assetData.stocks],
  );
  const profitBasis = useProfitBasisStore((s) => s.basis);
  const profitBasisHydrated = useProfitBasisStore((s) => s.hydrated);
  const hydrateProfitBasis = useProfitBasisStore((s) => s.hydrate);
  useEffect(() => { hydrateProfitBasis(); }, [hydrateProfitBasis]);

  const [yearlyRefData, setYearlyRefData] = useState<ProfitRefResponse | undefined>(undefined);
  const [kisUnavailable, setKisUnavailable] = useState(false);
  useEffect(() => {
    if (!profitBasisHydrated || !tickerList) return;
    const controller = new AbortController();
    setYearlyRefData(undefined);
    setKisUnavailable(false);
    fetchProfitRef(tickerList, "yearly", {
      signal: controller.signal,
      caller: "asset-report:yearly",
      basis: profitBasis,
      onProgress: (data) => setYearlyRefData({ ...data }),
      onKisUnavailable: () => setKisUnavailable(true),
    }).catch(() => { /* abort 등 무시 */ });
    return () => controller.abort();
  }, [profitBasisHydrated, tickerList, profitBasis]);

  // yearly 응답의 refPrice는 "1년 전 시점" 가격 — 현재가(daily)와 짝지어야 시세차익이 나옴
  const [dailyRefData, setDailyRefData] = useState<ProfitRefResponse | undefined>(undefined);
  useEffect(() => {
    if (!profitBasisHydrated || !tickerList) return;
    const controller = new AbortController();
    setDailyRefData(undefined);
    fetchProfitRef(tickerList, "daily", {
      signal: controller.signal,
      caller: "asset-report:yearly-daily-base",
      basis: profitBasis,
      onProgress: (data) => setDailyRefData({ ...data }),
      onKisUnavailable: () => setKisUnavailable(true),
    }).catch(() => { /* abort 등 무시 */ });
    return () => controller.abort();
  }, [profitBasisHydrated, tickerList, profitBasis]);

  // 체험은 종가 응답을 데모 현재가 눈금으로 옮긴다(5.189 D5, 자산 변화 › 주식과 같은 값). 운영·preview는 그대로
  const stockRef = isTrialMode() ? anchorProfitRefToHeldPrices(assetData.stocks, yearlyRefData, dailyRefData) : { period: yearlyRefData, daily: dailyRefData };
  const stockYearlyProfit = computePeriodStockProfitTotal(assetData.stocks, stockRef.period, stockRef.daily, exchangeRates, assetData.transactions);
  // 보유 주식 없으면 시세차익 0으로 즉시 확정(조회 대기 불필요)
  const stockYearlyReady = tickerList === "" || (yearlyRefData !== undefined && dailyRefData !== undefined && stockYearlyProfit !== null);
  const stockYearlyValue = tickerList === "" ? 0 : (stockYearlyProfit ?? 0);
  const interestCompareReady = !kisUnavailable && stockYearlyReady && divReady;
  // 레버리지 몫 투자 수익 = 총 투자수익(주식 1년+배당) × 대출 비율 — 빌린 돈이 벌어온 몫만 이자와 비교
  // 총 금융자산 1년 수익(주식 시세차익 + 올해 배당)과 그 수익률 — 들어오는 돈 계산 흐름을 투명하게 보여주기 위해 노출
  const totalFinReturn = stockYearlyValue + annualDividend;
  const totalFinReturnRate = report.financialInvestCost > 0 ? (totalFinReturn / report.financialInvestCost) * 100 : null;
  const leveragedReturn = totalFinReturn * report.investLeverageRatio;
  // 결론(이자 내고 남는 돈) — Hero와 등급 입력(coverage)이 같은 값을 쓰도록 여기서 1회 계산
  const netLeverage = leveragedReturn - report.annualInterestInvest;
  const netRate = report.investLoanBalance > 0 ? (netLeverage / report.investLoanBalance) * 100 : null;
  // ── 3기준 자본 분해 (누적·전 자산) ───────────────────────────────────
  // totalCost = equity + debt 가 정의상 항등식이라 완전 분해가 성립한다.
  // 수익은 자본 비중대로 귀속하고, 이자는 전부 빌린 돈이 진다 → 실투자금 + 레버리지 = 모든 자산.
  const allNet = summary.totalProfit - report.annualInterest;
  const allNetRate = summary.totalCost > 0 ? (allNet / summary.totalCost) * 100 : null;
  const debt = Math.max(0, summary.totalCost - report.equity); // 대출 잔액 + 임차보증금
  const equityShare = summary.totalCost > 0 ? summary.totalProfit * (report.equity / summary.totalCost) : 0;
  const debtShare = summary.totalProfit - equityShare;   // 차액으로 계산 → 반올림해도 합이 어긋나지 않는다
  const equityNet = equityShare;                          // 내 돈에는 이자가 붙지 않는다
  const debtNet = debtShare - report.annualInterest;      // 이자는 전부 빌린 돈 몫
  const equityNetRate = report.equity > 0 ? (equityNet / report.equity) * 100 : null;
  const debtNetRate = debt > 0 ? (debtNet / debt) * 100 : null;
  const debtRatioOfCost = summary.totalCost > 0 ? (debt / summary.totalCost) * 100 : 0;

  // ── 점 그래픽 입력(5.268 #595) — 값은 위 요약·computeStockTotals(KRW 고정, 상세 › 주식 `전체` 헤더와 같은 값)를 그대로 쓴다 ──
  const stockTotals = computeStockTotals(assetData.stocks, exchangeRates);
  const hasStockLine = stockTotals.totalCost > 0;
  // 주식만 보유(값 같음): 두 줄이 같은 숫자라 한 줄로 합친다 — 비주식 자산 0·이자 0·환차 0
  const stockOnly = hasStockLine && Math.abs(summary.totalCost - stockTotals.totalCost) < 1 && Math.abs(allNet - stockTotals.totalProfit) < 1;
  const profitPct = summary.totalCost > 0 ? (summary.totalProfit / summary.totalCost) * 100 : 0;
  const interestPct = summary.totalCost > 0 ? (report.annualInterest / summary.totalCost) * 100 : 0;
  const dotStep = chooseDotStep([profitPct, hasStockLine && !stockOnly ? stockTotals.totalProfitRate : 0]);
  const boardDotsAll = boardDots(allNetRate, profitPct, interestPct, dotStep.k);
  const allSign: 1 | -1 | 0 = zeroSafe(allNetRate ?? 0, 1) > 0 ? 1 : zeroSafe(allNetRate ?? 0, 1) < 0 ? -1 : 0;
  const allTone: DotTone = allSign > 0 ? "profit" : allSign < 0 ? "loss" : "zero";
  const allNetDots = allSign < 0 ? boardDotsAll.ring : boardDotsAll.lit;
  const boardAria = `${stockOnly ? "모든 자산 · 주식 평가손익" : "모든 자산 이자 낸 뒤 남긴 돈"} 넣은 돈의 ${allNetRate === null ? "0" : `${signPrefix(allNetRate, 1)}${zeroSafe(allNetRate, 1).toFixed(1)}`}%. 점 1개는 넣은 돈의 ${dotStep.k}%이고 ${allSign < 0 ? `손실 ${boardDotsAll.ring}점` : `남긴 돈 ${boardDotsAll.lit}점`}${boardDotsAll.off > 0 ? `, 이자 ${boardDotsAll.off}점` : ""}이에요.`;
  const stockSign: 1 | -1 | 0 = zeroSafe(stockTotals.totalProfitRate, 1) > 0 ? 1 : zeroSafe(stockTotals.totalProfitRate, 1) < 0 ? -1 : 0;
  const stockTone: DotTone = stockSign > 0 ? "profit" : stockSign < 0 ? "loss" : "zero";
  const stockDots = dotCount(stockTotals.totalProfitRate, dotStep.k);
  const stockAria = `주식 지금 가진 종목 평가손익 산 값의 ${signPrefix(stockTotals.totalProfitRate, 1)}${zeroSafe(stockTotals.totalProfitRate, 1).toFixed(1)}%. 점 1개는 넣은 돈의 ${dotStep.k}%이고 ${stockSign < 0 ? "손실" : "결과"} ${stockDots}점이에요.`;
  // 접힘 A 3행 — 평가손익 − 연간 이자 = 이자 내고 남긴 돈. 이자 행은 평가손익과 남긴 돈의 차이로 만들어 반올림해도 세 행이 맞는다
  const howNet = Math.round(allNet);
  const howProfit = Math.round(summary.totalProfit);
  const howRows: CauseBarRow[] = [
    { key: "profit", label: "모든 자산 평가손익", amount: howProfit },
    { key: "interest", label: "연간 이자", amount: -(howProfit - howNet) },
    { key: "net", label: "= 이자 내고 남긴 돈", amount: howNet, total: true },
  ];

  // 환노출 (분산 축 입력)
  const fxExposures = useMemo(
    () => computeFxExposure(assetData, exchangeRates, summary.totalValue),
    [assetData, exchangeRates, summary.totalValue],
  );
  const fxRatioSum = fxExposures.reduce((s, fx) => s + fx.ratio, 0);
  const fxLines = useMemo(() => buildFxExposureLines(fxExposures, summary.totalValue), [fxExposures, summary.totalValue]);

  // 주식 집중도 (X-Ray theme topShare — 분산 축 입력)
  const stockConcentration = useMemo(() => {
    if (assetData.stocks.length === 0) return null;
    const merged = Array.from(groupStocksByTicker(assetData.stocks).values()).map((g) => mergeStockGroup(g));
    return computeBreakdown("theme", merged, exchangeRates);
  }, [assetData.stocks, exchangeRates]);
  const topShare = stockConcentration && stockConcentration.total > 0 ? stockConcentration.topShare : null;

  // 스냅샷 (원인분해 + 습관 축 입력)
  const dailySnapshots = useMemo(
    () => readDailySnapshots(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [snapshotVersion],
  );
  const monthlySnapshots = useMemo(
    () => readMonthlySnapshots(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [snapshotVersion],
  );

  // 월 결산 점자 추이 — 확정월만(이번 달 제외), 저장 변경 0·읽기 전용
  const trendMonths = useMemo(() => monthlyProfitTrend(monthlySnapshots, kstTodayString().substring(0, 7)), [monthlySnapshots]);
  const trendShown = validTrendCount(trendMonths) >= TREND_MIN_MONTHS;

  // 기록 스트릭·기록률 (습관 축 입력 — 30일 원본 + 장기 아카이브에서 파생)
  const todayStr = kstTodayString();
  const recordStats = useMemo(
    () => computeRecordStats(dailySnapshots.map((s) => s.date), todayStr, listArchivedDates()),
    [dailySnapshots, todayStr],
  );

  // ── 종합 등급 ──
  // 저축 규칙성 — 최근 6개월 중 현금 입금이 관측된 개월 수(습관 축 '꾸준함' 근거). 입금 기록 없으면 null(순자산 상승 폴백).
  const savingsRhythm = useMemo(() => {
    const deposits = (assetData.cashTransactions || []).filter((t) => t.type === "deposit");
    if (deposits.length === 0) return null;
    const windowMonths = 6;
    const cutoffYM = kstWindowStartMonth(windowMonths);
    const months = new Set<string>();
    for (const t of deposits) {
      const ym = t.date.substring(0, 7);
      if (ym >= cutoffYM) months.add(ym);
    }
    return { depositMonths: months.size, windowMonths };
  }, [assetData.cashTransactions]);

  const grade = useMemo(() => computeAssetGrade({
    summary,
    report,
    yearlyNetAssets: assetData.yearlyNetAssets,
    monthlySnapshots,
    topShare,
    fxRatioSum,
    dividend: { annual: annualDividend, ready: divReady },
    // 커버리지 = 레버리지 몫 수익 − 투자 레버리지 이자 — 화면의 "이자 내고 남는 돈"과 동일 값
    coverage: { value: netLeverage, ready: interestCompareReady },
    // 기록률 — 일별 기록이 하나도 없으면 측정 전(레거시 배점 유지)
    recordRate: dailySnapshots.length > 0 ? recordStats.monthRate : null,
    savingsRhythm,
  }), [summary, report, assetData.yearlyNetAssets, dailySnapshots.length, monthlySnapshots, topShare, fxRatioSum, annualDividend, divReady, netLeverage, interestCompareReady, recordStats, savingsRhythm]);

  // ── 성적표 이력화: 전 축 확정(non-pending) 시 오늘자 스냅샷에 기록 ──
  // recordGradeSnapshot은 동일 값 재기록을 스킵하므로 effect 재실행에도 안전(idempotent)
  const gradeSettled = summary.totalValue > 0 && grade.axes.every((a) => !a.pending);
  useEffect(() => {
    if (!gradeSettled) return;
    recordGradeSnapshot(toSnapshotGrade(grade));
  }, [gradeSettled, grade, recordGradeSnapshot]);

  // 성적표 변화 — 기록이 있는 가장 최근 과거 daily(전일 등), 없으면 이전 달 monthly 대비
  const replaceDates = useReplaceDates();
  const gradeDelta = useMemo(() => {
    if (hasHeldItems()) return null; // 보류 중: 기록 대비 점수 변화 숨김(#534 M2)
    if (!gradeSettled) return null;
    // 비교 기록 뒤에 복원·불러오기로 상태를 통째로 바꿨으면 점수 차이는 변화가 아니다(#545)
    const keep = (d: ReturnType<typeof diffGrade>) => (replacedWithin(replaceDates, d.baseDate) ? null : d);
    const prevDaily = dailySnapshots
      .filter((s) => s.grade && s.date < todayStr)
      .sort((a, b) => a.date.localeCompare(b.date))
      .pop();
    if (prevDaily?.grade) return keep(diffGrade(prevDaily.grade, grade, prevDaily.date));
    const currentMonth = todayStr.substring(0, 7);
    const prevMonthly = monthlySnapshots
      .filter((s) => s.grade && s.month < currentMonth)
      .sort((a, b) => a.month.localeCompare(b.month))
      .pop();
    if (prevMonthly?.grade) return keep(diffGrade(prevMonthly.grade, grade, prevMonthly.month));
    return null;
  }, [gradeSettled, dailySnapshots, monthlySnapshots, grade, todayStr, replaceDates]);

  const getPromptContext = (): AssetPromptContext => ({
    data: assetData,
    summary,
    exchangeRates,
  });

  const hasAssets = summary.totalValue > 0;
  const tierStyle = TIER_STYLE[grade.tier];

  // ── 세그먼트 2칸(6차 ①): 내 자산 점검 | 자산 성적표. 블록과 같은 저장소 값(store)으로 둘째 줄을 그린다 ──
  // #242: 주식·코인·부동산·실물 중 하나라도 있으면 열린다. 둘째 줄 수는 전 종류 합(허브 셋째 카드와 같은 함수)
  const growStore = useStockLabels();
  const [growNow] = useState(() => Date.now());
  const growStatus = useMemo(
    () => growStatusOf(buildGrowBoards(assetData, exchangeRates, growStore.labels, growNow)),
    [assetData, exchangeRates, growStore.labels, growNow],
  );
  const showSegment = hasAssets && growStore.ready && growStatus.kind !== "empty";
  const [tab, setTab] = useState<ReportTab>(getReportTab);
  // 점검할 자산 행이 없으면 성적표만(행은 보유 자산에서 나오므로 저장소를 읽기 전에도 판정된다)
  const shownTab: ReportTab = growStatus.kind === "empty" ? "grade" : tab;
  // GA `내 자산 불리기·성적표 탭` — 성적표 칸을 연 화면 로드당 1회(통합이 성적표를 묻었는지 판독). preview 데모는 0회
  const gradeTabSent = useRef(false);
  const chooseTab = (t: ReportTab) => {
    setTab(t);
    setReportTab(t);
    if (t === "grade" && !gradeTabSent.current) {
      gradeTabSent.current = true;
      if (!isPreviewEnv()) track("feature_use", { category: "grow_grade_tab" });
    }
  };
  const growSub = growStatus.kind === "due"
    ? <>점검 차례 <span className="tabular-nums">{growStatus.due}{growStatus.unit}</span></>
    : growStatus.kind === "labeled"
      // 조각 2개를 nowrap으로 — 320에서 가운뎃점 뒤에서만 줄이 바뀐다(낱말 중간 끊김 방지)
      ? <span className="flex flex-wrap justify-center gap-x-1 tabular-nums"><span className="whitespace-nowrap">장기 보유 {growStatus.keep} ·</span><span className="whitespace-nowrap">점검 대상 {growStatus.check}</span></span>
      : `${growStatus.count}${growStatus.unit} · 정하기 전`;

  // 축별 액션 링크 (관련 화면 이동)
  const axisNavigate = (key: AxisKey) => {
    if (key === "diversification") navigate({ type: "detail", tab: "stocks-xray" });
    else if (key === "growth") navigate({ type: "activity", tab: "change", init: { scope: "all", period: "year", source: "menu" } });
    else if (key === "habit") navigate({ type: "detail", tab: "cash" });
  };
  const axisHasLink = (key: AxisKey) =>
    (key === "diversification" && assetData.stocks.length > 0) || key === "growth" ||
    (key === "habit" && assetData.cash.length > 0);

  // 5축 설명 ⓘ — 구획 제목 옆(세그먼트 없음) 또는 Hero 오른쪽 위(세그먼트 있음)에 같은 내용으로 한 번만 그린다
  const gradeHint = (
    <InfoHint summary="5개 축을 5점 만점으로 채점해 가중 평균한 종합 등급이에요.">
      <p className="text-pretty break-keep">5개 축(장기 순자산 성장·수익의 질·레버리지 건전성·분산·투자 습관)을 각 5점 만점으로 채점하고 가중 평균해 종합 등급을 계산합니다.</p>
      <p className="text-pretty break-keep">데이터가 부족한 축은 <span className="font-semibold text-foreground">측정불가</span>로 제외하고, 측정 가능한 축만으로 등급을 냅니다. 기록이 쌓이면 자동으로 정밀해집니다.</p>
      <p className="text-pretty break-keep">투자 조언이 아닌, 내 자산의 구조·습관을 일반적 자산관리 기준으로 비춰보는 참고 지표입니다.</p>
    </InfoHint>
  );

  return (
    <Card className={`min-w-0 ${ASSET_THEME.contentCard}`}>
      <CardHeader className={ASSET_THEME.contentPad}>
        <CardTitle className={`flex items-center gap-2 ${PAGE_TITLE}`}>
          <Sprout className="size-5 text-primary" />
          <span data-testid="grow-title">자산 성적표·불리기</span>
          <span data-testid="grow-hint" data-screenshot-hide className="inline-flex">
            <InfoHint summary="내 기준을 기록하고 내가 점검하는 화면이에요.">
              <p className="text-pretty break-keep">내 자산 점검에서는 장기 보유·점검 대상과 다시 볼 조건을 내가 정하고, 자산 성적표에서는 종합 등급을 봐요. 앱은 내 기록에서 나온 숫자만 보여 주고, 종목을 골라 주지 않아요.</p>
            </InfoHint>
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className={`space-y-4 min-w-0 ${ASSET_THEME.contentPad} motion-safe:animate-in motion-safe:fade-in motion-safe:duration-500`}>
        {!hasAssets ? (
          <p className={`${CAPTION} py-10 text-center`}>자산을 등록하면 성적표가 계산됩니다.</p>
        ) : (
          <>
            {/* ── 세그먼트 2칸(6차) — 두 칸의 결론 값이 첫 화면 맨 위에 보인다. 주식·코인·부동산·실물이 하나도 없으면 성적표만 ── */}
            {showSegment && (
              <div data-testid="report-tabs" role="tablist" aria-label="화면 칸" className={`grid grid-cols-2 gap-1 rounded-xl bg-muted/70 ${SEGMENT_TRACK_DARK} p-1`}>
                {([
                  { value: "grade" as const, title: "자산 성적표", sub: <><span className="text-foreground">{tierLabel(grade.tier)}</span> <span className="tabular-nums">{grade.overall.toFixed(1)}점</span></> },
                  { value: "grow" as const, title: "내 자산 점검", sub: growSub },
                ]).map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    role="tab"
                    data-testid={`report-tab-${t.value}`}
                    data-kind={t.value === "grow" ? growStatus.kind : undefined}
                    aria-selected={shownTab === t.value}
                    onClick={() => chooseTab(t.value)}
                    className={`flex min-h-12 flex-col items-center justify-center rounded-lg px-2 py-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${SEGMENT_PRESS} ${shownTab === t.value ? `bg-card ${SEGMENT_ON_DARK} shadow-sm text-foreground` : "text-muted-foreground hover:bg-background/50"}`}
                  >
                    <span className="text-sm font-bold">{t.title}</span>
                    <span className="text-xs text-muted-foreground">{t.sub}</span>
                  </button>
                ))}
              </div>
            )}

            {/* ── 내 자산 점검 칸(#239·#242) — 숨겨도 마운트는 유지(묶음 순서·펼침 상태 보존) ── */}
            <div hidden={shownTab !== "grow"} data-testid="report-panel-grow">
              <StockLabelBlock store={growStore} />
            </div>

            {/* ── 자산 성적표 칸 — 기존 구획 그대로 옮김(6차, 렌더 diff 0). 숨겨도 마운트 유지(등급 기록·세그먼트 값) ── */}
            <div hidden={shownTab !== "grade"} data-testid="report-panel-grade" className="space-y-5">

            {/* ── 자산 성적표 구획 제목 — 세그먼트가 보이면 둘째 칸 머리와 같은 낱말이라 제목 줄을 빼고 ⓘ만 Hero 오른쪽 위에 둔다(문구 그대로) ── */}
            {!showSegment && (
              <div className="pt-1">
                <SectionHeader icon={Trophy} title="자산 성적표" titleTestId="report-section-title">
                  {gradeHint}
                </SectionHeader>
              </div>
            )}

            {/* ── 투입 대비 성과 — 결과 점이 주인공(5.268 #595): 모든 자산 도트 판 → 월 결산 점자 추이 → 주식 결과 점 띠 → 접힘 2개 ── */}
            <div className={SECTION} data-testid="report-summary">
              <SectionHeader icon={Wallet} title="투입 대비 성과">
                <InfoHint summary="모든 자산은 이자를 낸 뒤 남긴 돈, 주식은 지금 가진 종목의 평가손익이에요.">
                  <p className="text-pretty break-keep">모든 자산은 대출 이자를 낸 뒤 남긴 돈이고, 주식은 지금 가진 종목의 평가손익이에요.</p>
                  <p className="text-pretty break-keep">점 하나는 넣은 돈의 일정 비율이에요. 아래 추이는 월 결산에 기록된 달만 그려요.</p>
                </InfoHint>
              </SectionHeader>

              <div data-testid="report-summary-all" className="space-y-1.5">
                <div>
                  <p className="text-sm font-semibold text-foreground break-keep">
                    <span className="whitespace-nowrap">{stockOnly ? "모든 자산 · 주식" : "모든 자산"}</span>
                    {stockOnly && <>{" "}<span className="whitespace-nowrap font-normal text-muted-foreground">(지금 가진 종목)</span></>}
                    <span className="text-2xs font-normal text-muted-foreground"> · {stockOnly ? "평가손익" : "이자 내고 남긴 돈"}</span>
                  </p>
                  <p className="flex flex-wrap items-baseline gap-x-2">
                    <Signed value={Math.round(allNet)} className="text-xl md:text-2xl font-bold whitespace-nowrap" />
                    {allNetRate !== null && (
                      <span className={`text-base font-bold tabular-nums ${getProfitLossColor(zeroSafe(allNetRate, 1))}`}>
                        ({signPrefix(allNetRate, 1)}{zeroSafe(allNetRate, 1).toFixed(1)}%)
                      </span>
                    )}
                  </p>
                </div>
                <DotBoard
                  id="all"
                  dots={boardDotsAll}
                  tone={allTone}
                  ariaLabel={boardAria}
                  legend={(
                    <div data-testid="report-board-legend" className="my-1 flex items-center gap-2 text-2xs text-muted-foreground tabular-nums">
                      <span className="whitespace-nowrap">넣은 돈 {boardDotsAll.base}점 · 1점 = {dotStep.k}%</span>
                      <span aria-hidden className="min-w-2 flex-1 border-t border-dashed border-foreground/20" />
                      <DotCountText count={allNetDots} sign={allSign} />
                      {boardDotsAll.off > 0 && <span className="whitespace-nowrap">이자 −{boardDotsAll.off}점</span>}
                    </div>
                  )}
                />
                <p className="text-2xs text-muted-foreground tabular-nums">넣은 돈 <span className="whitespace-nowrap">{formatPriceByMode(Math.round(summary.totalCost))} = 100%</span></p>
                {stockOnly && <p className="text-2xs text-muted-foreground text-pretty break-keep">지금 가진 종목의 산 값 대비 · 판 종목·배당 제외</p>}
                <p className="text-2xs text-muted-foreground text-pretty break-keep">{conclusionText(allNet, allNetRate, report.annualInterest)}</p>
                {dotStep.over && <p className="text-2xs text-muted-foreground">점은 +500%까지만 그려요</p>}
              </div>

              <BrailleAxis id="trend" months={trendMonths} />

              {hasStockLine && !stockOnly && (
                <div data-testid="report-summary-stock" className={`space-y-1.5${trendShown ? "" : " border-t border-border/40 pt-3"}`}>
                  <p className="text-sm font-semibold text-foreground break-keep">
                    <span className="whitespace-nowrap">주식 ·</span> <span className="whitespace-nowrap">지금 가진 종목</span>
                    <span className="text-2xs font-normal text-muted-foreground"> · 평가손익</span>
                  </p>
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="flex flex-wrap items-baseline gap-x-2">
                      <Signed value={Math.round(stockTotals.totalProfit)} className="text-lg font-bold whitespace-nowrap" />
                      <span className={`text-sm font-bold tabular-nums ${getProfitLossColor(zeroSafe(stockTotals.totalProfitRate, 1))}`}>
                        ({signPrefix(stockTotals.totalProfitRate, 1)}{zeroSafe(stockTotals.totalProfitRate, 1).toFixed(1)}%)
                      </span>
                    </p>
                    <DotCountText count={stockDots} sign={stockSign} />
                  </div>
                  <DotBand id="stock" count={stockDots} k={dotStep.k} tone={stockTone} loss={stockSign < 0} ariaLabel={stockAria} />
                  <p className="text-2xs text-muted-foreground tabular-nums">넣은 돈 <span className="whitespace-nowrap">{formatPriceByMode(Math.round(stockTotals.totalCost))}</span></p>
                  <p className="text-2xs text-muted-foreground text-pretty break-keep">산 값 대비 · 판 종목·배당 제외</p>
                  {Math.round(summary.stockCurrencyGain) !== 0 && <p className="text-2xs text-muted-foreground text-pretty break-keep">해외는 환율 변동 포함</p>}
                </div>
              )}

              {/* 접힘 A — 평가손익 − 연간 이자 = 이자 내고 남긴 돈(이자가 있을 때) */}
              {report.annualInterest > 0 && !stockOnly && (
                <Collapsible open={howOpen} onOpenChange={setHowOpen}>
                  <CollapsibleTrigger data-testid="report-how-trigger" className="flex min-h-10 w-full items-center justify-between gap-2 rounded-lg bg-muted/30 px-3 text-sm font-medium text-foreground">
                    <span>모든 자산, 어떻게 나왔나</span>
                    <ChevronDown aria-hidden className={`size-4 shrink-0 text-muted-foreground motion-safe:transition-transform motion-safe:duration-200 ${howOpen ? "rotate-180" : ""}`} />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="space-y-2 pt-3">
                    <CauseBarRows rows={howRows} total={howNet} groupEstimated={false} keepOrder still />
                    <p className="text-2xs text-muted-foreground text-pretty break-keep">평가손익은 산 뒤 누적, 연간 이자는 1년 기준이에요</p>
                  </CollapsibleContent>
                </Collapsible>
              )}

              {/* 접힘 B — 내 돈·빌린 돈으로 나눠 보기(부채가 있을 때). 계산 근거 표·대출별 이자는 종전 그대로 */}
              {debt > 0 && (
                <Collapsible open={leverageDetailOpen} onOpenChange={setLeverageDetailOpen}>
                  <CollapsibleTrigger data-testid="report-split-trigger" className="flex min-h-10 w-full items-center justify-between gap-2 rounded-lg bg-muted/30 px-3 text-sm font-medium text-foreground">
                    <span>내 돈·빌린 돈으로 나눠 보기</span>
                    <ChevronDown aria-hidden className={`size-4 shrink-0 text-muted-foreground motion-safe:transition-transform motion-safe:duration-200 ${leverageDetailOpen ? "rotate-180" : ""}`} />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="space-y-3 pt-3">
                    <div className="space-y-2">
                      {([
                        { key: "equity", label: "실투자금 · 내 돈", cost: report.equity, net: equityNet, rate: equityNetRate },
                        { key: "leverage", label: "레버리지 · 빌린 돈", cost: debt, net: debtNet, rate: debtNetRate },
                      ] as const).map((r) => (
                        <div key={r.key} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 rounded-lg bg-muted/30 px-3 py-2.5">
                          <span className="min-w-0">
                            <span className="block whitespace-nowrap text-sm font-medium text-foreground">{r.label}</span>
                            <span className="block text-2xs text-muted-foreground tabular-nums">넣은 돈 <span className="whitespace-nowrap">{formatPriceByMode(Math.round(r.cost))}</span></span>
                          </span>
                          <span className="ml-auto flex flex-col items-end whitespace-nowrap text-right">
                            <Signed value={Math.round(r.net)} className="text-sm font-bold" />
                            {r.rate !== null && (
                              <span className={`text-sm font-semibold tabular-nums ${getProfitLossColor(zeroSafe(r.rate, 1))}`}>
                                ({signPrefix(r.rate, 1)}{zeroSafe(r.rate, 1).toFixed(1)}%)
                              </span>
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                    <p className="text-2xs text-muted-foreground">실투자금 + 레버리지 = 모든 자산</p>
                    <div className={`space-y-5 ${ASSET_THEME.dividerAccent} pt-4`}>
                    {/* 그룹 1 — 두 관점을 같은 항목명으로 2열 대조.
                        동일한 7단계 계산(빌린돈÷투입원가=비율, 수익×비율=몫수익, 몫수익−이자=남긴돈)을
                        범위만 달리 적용한 것이라, 나란히 두면 금융자산·연간이 전 자산의 부분집합임이 드러난다. */}
                    <div className="space-y-1.5">
                      <p><span className={GROUP_BADGE}>계산 근거</span></p>
                      {(() => {
                        const annualOn = report.investLoanBalance > 0 && report.financialInvestCost > 0;
                        const money = (v: number) => formatShortCurrency(Math.round(v));
                        const signed = (v: number) => `${v >= 0 ? "+" : ""}${money(v)}`;
                        // [항목, 전체·누적, 금융자산·연간, KIS 시세 조회가 필요한 값인지]
                        // 잔액·원가·비율·이자는 즉시 계산되는 값이라 조회를 기다릴 이유가 없다(행별로 가린다).
                        const rows: [string, string, string, boolean][] = [
                          ["빌린 돈", money(debt), money(report.investLoanBalance), false],
                          ["투입 원가", money(summary.totalCost), money(report.financialInvestCost), false],
                          ["대출 비율", `${debtRatioOfCost.toFixed(0)}%`, `${(report.investLeverageRatio * 100).toFixed(0)}%`, false],
                          ["수익", signed(summary.totalProfit), signed(totalFinReturn), true],
                          ["레버리지 몫 수익", signed(debtShare), signed(leveragedReturn), true],
                          ["연간 이자", `−${money(report.annualInterest)}`, `−${money(report.annualInterestInvest)}`, false],
                          ["빌린 돈 몫 남긴 돈", signed(debtNet), signed(netLeverage), true],
                        ];
                        const ready = annualOn && interestCompareReady && !kisUnavailable;
                        const pendingLabel = kisUnavailable ? "점검 중" : divFailed > 0 ? "—" : "불러오는 중…";
                        return (
                          // 항목마다 '라벨 줄 + 값 줄' 고정 2줄 — wrap에 맡기면 값 길이에 따라 행 구조가 달라진다.
                          // 값은 2열 그리드라 뱃지 폭이 열마다 같아 금액이 세로로 정렬된다.
                          <div className="space-y-3">
                            {rows.map(([label, all, fin, needsKis], i) => {
                              const last = i === rows.length - 1;
                              // 산식 3단계 경계 — ②수익 배분(i=3), ③최종(i=5) 시작 앞에 amber 구분선으로 단락을 끊는다(별점 amber와 통일)
                              const groupStart = i === 3 || i === 5;
                              // 강조는 색이 아니라 굵기·구분선으로만 — 한 줄만 색이 튀지 않게 금액·라벨 색은 통일
                              const amount = `text-sm tabular-nums text-foreground${last ? " font-bold" : ""}`;
                              const finReady = !needsKis || ready; // 조회가 필요 없는 값은 즉시 노출
                              return (
                                <div key={label} className={`space-y-1 ${groupStart ? `${ASSET_THEME.dividerAccent} pt-3` : ""}${last ? "border-t border-border dark:border-border/40 pt-2.5" : ""}`}>
                                  <p className={`text-sm text-muted-foreground break-keep${last ? " font-medium" : ""}`}>{last ? <><span className="whitespace-nowrap">빌린 돈 몫</span> 남긴 돈</> : label}</p>
                                  <div className={`grid ${annualOn ? "grid-cols-2" : "grid-cols-1"} gap-x-3`}>
                                    <span className="flex min-w-0 items-baseline gap-1.5">
                                      <span className={SCOPE_MAIN}>전체·누적</span>
                                      <span className={amount}>{all}</span>
                                    </span>
                                    {annualOn && (
                                      <span className="flex min-w-0 items-baseline gap-1.5">
                                        <span className={SCOPE_SUB}>금융자산·연간</span>
                                        <span className={finReady ? amount : "text-xs text-muted-foreground"}>{finReady ? fin : pendingLabel}</span>
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>
                    {/* 그룹 2 — 대출별 이자. 계산 근거와 amber 구분선으로 큰 단락을 분리(별점 색과 통일) */}
                    {report.loanInterest.length > 0 && (
                      <div className={`space-y-1.5 ${ASSET_THEME.dividerAccent} pt-4`}>
                        <p><span className={GROUP_BADGE}>대출별 이자</span></p>
                        {/* 종합 — 전 자산 기준이 주(主)이므로 부동산 담보 포함 전체 이자. 아래 목록 합계와 일치한다 */}
                        <div className="flex items-baseline justify-between gap-2 rounded-md bg-muted/40 px-2 py-2">
                          <span className="text-sm font-semibold text-foreground">연간 이자 총합</span>
                          <span className={`text-sm md:text-base font-bold tabular-nums ${ASSET_THEME.liability}`}>
                            −{formatPriceByMode(Math.round(report.annualInterest))}<span className="text-muted-foreground font-medium">/년</span>
                          </span>
                        </div>
                        {report.loanInterest.map((l) => (
                          <button
                            key={l.id}
                            type="button"
                            aria-label={`${l.name} 대출 수정`}
                            onClick={() => window.dispatchEvent(new CustomEvent("trigger-edit-loan", { detail: { id: l.id } }))}
                            className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-2.5 text-sm text-left hover:bg-muted/40 tap-row duration-150"
                          >
                            {/* 이름만 말줄임하고 이율·뱃지는 shrink-0 + wrap — 좁은 폭에서 "부동산 연결" 어포던스가 잘려 사라지던 문제 방지 */}
                            <span className="min-w-0 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-muted-foreground">
                              <span className="min-w-0 max-w-full truncate">{l.name}</span>
                              <span className="shrink-0 tabular-nums">{l.rate}%</span>
                              {/* 부동산 연계 대출도 전 자산 기준에는 포함된다 — "비교 제외"가 아니라 연간 지표에서만 빠짐 */}
                              {l.isRealEstate ? (
                                <span className="shrink-0 text-xs text-muted-foreground/70">연간 지표 제외</span>
                              ) : (
                                <span className="shrink-0 inline-flex items-center gap-0.5 text-xs text-muted-foreground/70">
                                  <Link2 className="size-3" />부동산 연결
                                </span>
                              )}
                            </span>
                            {/* 모든 대출이 전 자산 기준 이자에 포함되므로 금액 색을 통일한다 */}
                            <span className={`shrink-0 font-semibold tabular-nums ${ASSET_THEME.liability}`}>
                              −{formatPriceByMode(Math.round(l.annual))}<span className="text-muted-foreground font-medium">/년</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              )}
            </div>

            {/* ── 등급 Hero: 트로피 티어 + 종합 별점 ── */}
            <div className="relative rounded-xl bg-card dark:shadow-xs p-5 sm:p-6 text-center space-y-3 motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-500">
              {showSegment && <span data-testid="report-grade-hint" className="absolute right-3 top-3 inline-flex">{gradeHint}</span>}
              <Trophy className={`mx-auto size-14 sm:size-16 ${tierStyle.color} ${tierStyle.shadow}`} strokeWidth={1.75} />
              <div>
                <p className="text-2xl font-bold text-foreground">{tierLabel(grade.tier)}</p>
                <div className="mt-1.5 flex items-center justify-center gap-2">
                  <StarRating score={grade.overall} size="lg" />
                  <span className="text-lg font-bold tabular-nums text-foreground">{grade.overall.toFixed(1)}</span>
                </div>
                {gradeDelta && gradeDelta.overallDiff !== 0 && (
                  <p className="mt-1 text-sm tabular-nums">
                    <span className={`font-semibold ${getProfitLossColor(gradeDelta.overallDiff)}`}>
                      {gradeDelta.overallDiff > 0 ? "▲" : "▼"} {Math.abs(gradeDelta.overallDiff).toFixed(1)}
                    </span>
                    <span className="text-muted-foreground"> {formatAttributionDate(gradeDelta.baseDate)} 대비</span>
                  </p>
                )}
                {gradeDelta?.tierChange && (
                  <p className={`mt-0.5 text-sm font-semibold ${gradeDelta.tierChange === "up" ? "text-foreground" : "text-muted-foreground"}`}>
                    {gradeDelta.tierChange === "up" ? `${tierLabel(grade.tier)} 승급!` : "등급이 내려갔어요"}
                  </p>
                )}
                <p className={`${CAPTION} mt-1 tabular-nums`}>{gradeCountCaption(grade)}</p>
              </div>
              <p className={`${CAPTION} text-pretty break-keep`}>{TIER_SUMMARY[grade.tier]}</p>
            </div>

            {/* ── 5축 측정 — 대주제 섹션으로 묶어 개별 축 카드들이 흩어져 보이지 않게 ── */}
            <div className={SECTION}>
              <SectionHeader
                icon={Star}
                title="5축 측정"
                tone="gold"
              />
              <div className="space-y-2">
                {grade.axes.map((axis, idx) => {
                  const Icon = AXIS_ICONS[axis.key];
                  const linked = axisHasLink(axis.key);
                  const open = openAxes.has(axis.key);
                  const panelId = `axis-panel-${axis.key}`;
                  // 배당 실패로 잠정인 축(수익의 질·레버리지)은 배당 0 기준 점수라 숫자를 보이지 않는다
                  const divUnknown = divFailed > 0 && !!axis.pending && (axis.key === "earningQuality" || axis.key === "leverage");
                  const d = gradeDelta?.axisDiffs[axis.key];
                  return (
                    <div
                      key={axis.key}
                      className="rounded-lg bg-muted/30 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-300"
                      style={{ animationDelay: `${idx * 60}ms` }}
                    >
                      <button
                        type="button"
                        aria-expanded={open}
                        aria-controls={panelId}
                        onClick={() => setOpenAxes((prev) => {
                          const next = new Set(prev);
                          if (next.has(axis.key)) next.delete(axis.key); else next.add(axis.key);
                          return next;
                        })}
                        className="tap-row flex min-h-12 w-full max-[400px]:flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring/50 motion-safe:transition-[background-color] motion-safe:duration-150"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Icon className="size-4 text-primary shrink-0 max-[390px]:hidden" />
                          <span className="text-sm md:text-base font-bold text-foreground whitespace-nowrap">{axis.label}</span>
                          {axis.pending && <span className="text-xs text-muted-foreground shrink-0">잠정</span>}
                        </span>
                        <span className="max-[400px]:order-last max-[400px]:basis-full">
                          <DotMeter id={axis.key} label={axis.label} score={divUnknown ? null : axis.score} pending={!!axis.pending} />
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          {d ? (
                            <span className={`text-xs font-semibold tabular-nums ${getProfitLossColor(d)}`}>
                              {d > 0 ? "▲" : "▼"}{Math.abs(d).toFixed(1)}
                            </span>
                          ) : null}
                          {divUnknown ? (
                            <span className="text-sm font-semibold text-muted-foreground w-7 text-right">—</span>
                          ) : axis.score !== null ? (
                            <span className="text-sm font-bold tabular-nums text-foreground w-7 text-right">{axis.score.toFixed(1)}</span>
                          ) : (
                            <span className="text-sm font-semibold text-muted-foreground min-w-14 whitespace-nowrap text-right">측정불가</span>
                          )}
                          <ChevronDown aria-hidden className={`size-4 shrink-0 text-muted-foreground motion-safe:transition-transform motion-safe:duration-200 ${open ? "rotate-180" : ""}`} />
                        </span>
                      </button>
                      {/* 항상 마운트 + grid-rows 0fr↔1fr(연타·중간 방향 전환 OK), 접힘은 inert·aria-hidden */}
                      <div
                        id={panelId}
                        {...(open ? {} : { inert: true, "aria-hidden": true })}
                        className={`grid ease-out motion-safe:transition-[grid-template-rows] motion-safe:duration-200 ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
                      >
                        <div className="min-h-0 overflow-hidden">
                          <div className="space-y-2 px-3 pb-3">
                            {/* 배당 조회 실패 시 수익의 질은 배당 0 기준 설명·조언 대신 실패 안내만(안내 한 곳) */}
                            <p className={`${CAPTION} text-pretty break-keep`}>{axis.key === "earningQuality" && divFailed > 0 ? DIVIDEND_FETCH_FAILED_MESSAGE : axis.reason}</p>
                            {axis.key === "diversification" && fxLines && (
                              <div data-testid="fx-exposure-lines" className="space-y-0.5">
                                <p className="text-sm font-medium text-foreground text-pretty break-keep tabular-nums">{fxLines.ratioLine}</p>
                                {fxLines.impactLine && <p className="text-sm font-medium text-foreground text-pretty break-keep tabular-nums">{fxLines.impactLine}</p>}
                                <p className="text-xs text-muted-foreground text-pretty break-keep">{fxLines.caption}</p>
                              </div>
                            )}
                            {/* 축 문장(채점 기준)은 일반 문단, 링크가 있는 3축만 그 아래 도착지 이름 링크(#239) — 도착지·노출 조건은 그대로 */}
                            {axis.key === "earningQuality" && divFailed > 0 ? null : (
                              <>
                                <p className="text-sm font-medium text-foreground text-pretty break-keep">{axis.action}</p>
                                {linked && (
                                  <button
                                    type="button"
                                    data-testid={`axis-link-${axis.key}`}
                                    onClick={() => axisNavigate(axis.key)}
                                    className="tap-row flex w-full min-h-10 items-center justify-between gap-2 text-left text-sm font-medium text-indigo-600 dark:text-primary hover:underline"
                                  >
                                    <span className="text-pretty break-keep">{AXIS_LINK_LABELS[axis.key]}</span>
                                    <ChevronRight className="size-4 shrink-0" />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <NetworthBenchmarkBlock netAsset={summary.netAsset} realEstateCount={assetData.realEstate.length} mine={summary} />

            {/* ── AI 평가 프롬프트(5.108 C7) — 결산 AI 버튼과 같은 1행 버튼, 설명은 대화상자 안 ── */}
            <SettlementAiButton name="" title="AI에게 전체 자산 진단 물어보기" testId={null} onOpen={() => setPromptOpen(true)} />
            </div>
          </>
        )}
      </CardContent>

      <PromptPreviewDialog
        open={promptOpen}
        onOpenChange={setPromptOpen}
        title={<><Sparkles className="size-5 text-primary" />AI 평가용 자산 종합 현황</>}
        description="아래 프롬프트를 복사하여 Grok·Gemini·GPT 등 AI에게 자산 구조·리스크 진단을 요청하세요."
        tabs={AI_PROMPT_TEMPLATES.map((t) => ({
          id: t.id,
          label: t.label,
          sublabel: t.sublabel,
          getPrompt: () => t.generate(getPromptContext()),
        }))}
        copySuccessMessage="AI 평가 프롬프트가 복사되었습니다."
        onCopy={() => track("feature_use", { category: "ai_prompt", method: "prompt_copy", source: "report" })}
      />
    </Card>
  );
}
