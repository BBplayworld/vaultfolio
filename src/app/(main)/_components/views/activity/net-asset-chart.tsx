"use client";

import { useReturnFocusOnClose } from "@/lib/restore-focus";
import { useState, useEffect, useCallback, useMemo } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { withDisplayCurrentYear, yearlyAutoCaption, yearlyAutoCaptionText, yearlyEditDefaults } from "@/lib/asset/yearly-auto";
import { isTrialMode } from "@/lib/trial/trial-mode";
import {
  Area, AreaChart,
  XAxis, YAxis, CartesianGrid, ResponsiveContainer,
  LabelList,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { InlineSelector } from "../../layout/ui/inline-selector";
import { useAssetData } from "@/contexts/asset-data-context";
import { formatNarrowKRW, formatShortCurrency, formatShortCurrencyDecimal, formatPriceByMode, getPriceLayout } from "@/lib/number-utils";
import { YearlyNetAsset, yearlyNetAssetSchema, DailyAssetSnapshot } from "@/types/asset";
import { STORAGE_KEYS } from "@/lib/asset/asset-storage";
import { computeRecordStats, type RecordStats } from "@/lib/report/record-streak";
import { listArchivedDates } from "@/lib/asset/snapshot-archive";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { ChartContainer, ChartTooltip, ChartTooltipContent, ChartConfig } from "@/components/ui/chart";
import { ASSET_THEME, getProfitLossColor, MAIN_PALETTE, PAGE_TITLE } from "@/config/theme";
import { SECTION } from "../../layout/ui/report-section";
import { readDailySnapshots, readMonthlySnapshots } from "@/lib/asset/snapshot-storage";
import { readExchangeHistory } from "@/lib/finance/profit-utils";
import { useDividendTxIds } from "@/hooks/use-cash-tx-tags";
import { consumeYearlyNetAssetOpenRequest, dispatchOpenYearlyNetAsset } from "../../layout/navigation/asset-dispatch";
import { trackAssetSave } from "@/lib/analytics/ga";
import { BODY_ENTER, CauseBlock, ChangeHero, PROGRESS_BADGE } from "./change-hero";
import { mdOf } from "@/lib/report/year-settlement";
import { buildYearSettlementModel, YearSettlementBlock } from "./year-settlement-block";
import { DAY_EMPTY_MESSAGE, prevDailyRecord, useDayHero } from "./use-day-hero";

const NET_COLOR = "#ffffffff";

// 월별 막대·목록은 자산 변화 월 탭(월말 결산)으로 흡수되어 삭제(#32)
export type NetAssetView = "yearly" | "daily";
const NET_ASSET_OPTIONS: { value: NetAssetView; label: string }[] = [
  { value: "yearly", label: "연도별" },
  { value: "daily", label: "일별" },
];

const chartConfig = {
  netAsset: {
    label: "순자산",
    color: NET_COLOR,
  },
  financialAsset: {
    label: "금융자산",
    color: NET_COLOR,
  },
} as ChartConfig;

const yearlyNetAssetQuickButtons = [
  { label: "1천만", value: 10000000 },
  { label: "5천만", value: 50000000 },
  { label: "1억", value: 100000000 },
  { label: "5억", value: 500000000 },
  { label: "10억", value: 1000000000 },
];

interface YearlyNetAssetFormProps {
  editData?: YearlyNetAsset;
  onClose: () => void;
}

// 연도별 순자산 입력 창 열기 인라인 링크(빈 상태·1점 Hero 공용, 새 버튼 아님)
// 연 Hero(5.108) — 마지막 연도 항목이 올해보다 앞이면(올해 항목 없음) 비교·원인·진행 중 배지 없이 안내만
export const kstYear = () => Number(new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 4));
export const yearlyHeroNoCurrentYear = (latestYear: number | undefined, currentYear: number) => latestYear !== undefined && latestYear < currentYear;
export const yearlyNoCurrentMessage = (latestYear: number) => `올해 순자산이 기록되면 ${latestYear}년 말과 비교해 드려요`;

const YEARLY_ADD_MESSAGE = "작년 말 순자산을 넣으면 올해와 비교할 수 있어요";
// 첫 해 Hero 제목(5.124) — 블록 제목 `M/D 이후 결산`과 같은 시작일
export const yearFirstHeroTitle = (firstStart: string) => `${mdOf(firstStart)} 이후`;

function YearlyAddLink() {
  return (
    <button
      type="button"
      data-testid="yearly-add-link"
      onClick={() => dispatchOpenYearlyNetAsset()}
      className="inline-flex min-h-10 items-center text-sm font-medium text-brand dark:text-indigo-300 underline underline-offset-2"
    >
      작년 말 순자산 넣기
    </button>
  );
}

function YearlyNetAssetForm({ editData, onClose }: YearlyNetAssetFormProps) {
  const { addYearlyNetAsset, updateYearlyNetAsset } = useAssetData();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const form = useForm<YearlyNetAsset>({
    resolver: zodResolver(yearlyNetAssetSchema),
    defaultValues: editData ? yearlyEditDefaults(editData, new Date().getFullYear()) : {
      year: new Date().getFullYear() - 1,
      netAsset: 0,
      note: "",
    },
  });

  const onSubmit = async (data: YearlyNetAsset) => {
    setIsSubmitting(true);
    try {
      if (editData) {
        const success = updateYearlyNetAsset(editData.year, data);
        if (success) {
          // 연도별 순자산은 보유 건수에 안 세므로 prevAssetCount=1로 first_asset_saved를 막는다
          trackAssetSave({ asset_type: "yearly_net_asset", method: "manual", result: "update" }, 1);
          toast.success("연도별 순자산이 수정되었습니다.");
          onClose();
        } else {
          toast.error("저장에 실패했습니다.");
        }
      } else {
        const success = addYearlyNetAsset(data);
        if (success) {
          trackAssetSave({ asset_type: "yearly_net_asset", method: "manual", result: "create" }, 1);
          toast.success("연도별 순자산이 추가되었습니다.");
          onClose();
        } else {
          toast.error("저장에 실패했습니다.");
        }
      }
    } catch {
      toast.error("오류가 발생했습니다.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <FormField
          control={form.control}
          name="year"
          render={({ field }) => (
            <FormItem>
              <FormLabel>연도 *</FormLabel>
              <FormControl>
                <Input
                  type="number"
                  placeholder="예: 2023"
                  {...field}
                  onChange={(e) => field.onChange(parseInt(e.target.value))}
                  disabled={!!editData}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="netAsset"
          render={({ field }) => (
            <FormItem>
              <FormLabel>순자산 *</FormLabel>
              <FormControl>
                <NumberInput
                  value={field.value}
                  onChange={field.onChange}
                  placeholder="0"
                  quickButtons={yearlyNetAssetQuickButtons}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="note"
          render={({ field }) => (
            <FormItem>
              <FormLabel>메모</FormLabel>
              <FormControl>
                <Textarea placeholder="추가 메모..." {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <DialogFooter className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button type="submit" variant="brand" disabled={isSubmitting}>
            {isSubmitting ? "저장 중..." : editData ? "수정" : "추가"}
          </Button>
          <Button type="button" variant="secondary" onClick={onClose}>취소</Button>
        </DialogFooter>
      </form>
    </Form>
  );
}

// month = 이번 달 기록(달력 칸), all = 30일 롤링 전체(달력 칸 증감의 직전 기록 탐색용, 4.95)
function useDailySnapshots(snapshotVersion: number): { month: DailyAssetSnapshot[]; all: DailyAssetSnapshot[] } {
  const [snapshots, setSnapshots] = useState<{ month: DailyAssetSnapshot[]; all: DailyAssetSnapshot[] }>({ month: [], all: [] });
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.dailySnapshots);
      if (!raw) return;
      const all: DailyAssetSnapshot[] = JSON.parse(raw);
      const currentMonth = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().split("T")[0].substring(0, 7);
      const sundayRemoved = all.filter(s => new Date(s.date).getDay() !== 0);
      if (sundayRemoved.length !== all.length) {
        localStorage.setItem(STORAGE_KEYS.dailySnapshots, JSON.stringify(sundayRemoved));
      }
      const sorted = [...sundayRemoved].sort((a, b) => a.date.localeCompare(b.date));
      setSnapshots({ month: sorted.filter(s => s.date.startsWith(currentMonth)), all: sorted });
    } catch { /* 무시 */ }
  }, [snapshotVersion]);
  return snapshots;
}

// 기록 스트릭·기록률 — 30일 원본 목록(월 경계 무관) + 장기 아카이브에서 파생
function useRecordStats(snapshotVersion: number): RecordStats | null {
  const [stats, setStats] = useState<RecordStats | null>(null);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.dailySnapshots);
      const all: DailyAssetSnapshot[] = raw ? JSON.parse(raw) : [];
      if (all.length === 0) return;
      const todayStr = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().split("T")[0];
      setStats(computeRecordStats(all.map(s => s.date), todayStr, listArchivedDates()));
    } catch { /* 무시 */ }
  }, [snapshotVersion]);
  return stats;
}



// view를 넘기면 바깥(자산 변화 기간 탭)이 제어한다(#32). 이때 자체 제목·"현재 순자산" Hero 대신
// 자산 변화 공통 Hero(ChangeHero)에 기존 대비 계산값을 그린다(r2)
export function YearlyNetAssetChart({ view }: { view?: NetAssetView } = {}) {
  const { assetData, deleteYearlyNetAsset, snapshotVersion, getAssetSummary, exchangeRates } = useAssetData();
  // 자산·환율이 바뀔 때만 다시 계산(연 원인 useMemo가 매 렌더 무효화되지 않게)
  const summary = useMemo(() => getAssetSummary(), [getAssetSummary]);
  // 체험은 스냅샷 쓰기가 막혀 올해 항목이 없다 — 표시용으로만 올해 항목(지금 순자산)을 더한다(5.189 D4, 저장 0). 운영은 저장된 값 그대로
  const trial = isTrialMode();
  const dividendIds = useDividendTxIds(); // 올해 결산 배당 입금(5.190)
  const yearData = useMemo(() => {
    const list = trial ? withDisplayCurrentYear(assetData.yearlyNetAssets, kstYear(), summary.netAsset) : assetData.yearlyNetAssets;
    return list === assetData.yearlyNetAssets ? assetData : { ...assetData, yearlyNetAssets: list };
  }, [trial, assetData, summary.netAsset]);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const returnFocus = useReturnFocusOnClose(isDialogOpen); // FAB 시트 경유로 열렸다면 닫힘 후 FAB로 복귀(#118)
  const [editingItem, setEditingItem] = useState<YearlyNetAsset | undefined>();
  const [innerView, setActiveView] = useState<NetAssetView>("yearly");
  const activeView = view ?? innerView;
  const openAddDialog = useCallback(() => {
    setEditingItem(undefined);
    setIsDialogOpen(true);
  }, []);

  // FAB의 열기 요청은 마운트 시·이벤트 수신 시 모두 확인하되 1회만 소비(입력창 2개 불가)
  useEffect(() => {
    if (consumeYearlyNetAssetOpenRequest()) openAddDialog();
    const onTrigger = () => {
      if (consumeYearlyNetAssetOpenRequest()) openAddDialog();
    };
    window.addEventListener("trigger-add-yearly-net-asset", onTrigger);
    return () => window.removeEventListener("trigger-add-yearly-net-asset", onTrigger);
  }, [openAddDialog]);

  const { month: dailySnapshots, all: allDailySnapshots } = useDailySnapshots(snapshotVersion);
  const dayHero = useDayHero(activeView === "daily");
  const recordStats = useRecordStats(snapshotVersion);

  const handleDelete = (year: number) => {
    if (window.confirm("정말 삭제하시겠습니까?")) {
      const success = deleteYearlyNetAsset(year);
      if (success) toast.success("연도별 순자산이 삭제되었습니다.");
      else toast.error("삭제에 실패했습니다.");
    }
  };

  const handleEdit = (item: YearlyNetAsset) => {
    setEditingItem(item);
    setIsDialogOpen(true);
  };

  const handleDialogClose = () => {
    setIsDialogOpen(false);
    setEditingItem(undefined);
  };

  const currentYear = new Date().getFullYear();

  // 올해 항목은 saveSnapshots에서 종가 기준으로 자동 upsert됨
  const allYearlyData = [...yearData.yearlyNetAssets].sort((a, b) => a.year - b.year);
  const last5YearsData = allYearlyData.slice(-5);

  const dailyChartData = dailySnapshots.map(s => ({
    date: s.date.slice(5).replace("-", "/"),
    netAsset: s.netAsset,
    financialAsset: s.financialAsset,
  }));

  const commonAxisProps = {
    tick: { fill: "hsl(var(--muted-foreground))", fontSize: 11 },
    tickLine: false,
    axisLine: false,
  };

  // 선택된 뷰의 대비 금액 — 연: 연도별 마지막 2건, 일: 홈 Hero와 같은 계산(useDayHero)
  let diff: number | null = null;
  let diffPct: number | null = null;
  let comparisonLabel = "대비";
  let heroTitle = "";
  let heroRange: string | undefined; // 이름 옆 구간(5.191 — 일 `어제 → 지금`, 연 `2025년 말 → 오늘`)
  let heroInProgress = false;        // 연 진행 중 점선 배지
  let heroStart: number | undefined;
  let heroEnd: number | undefined;
  let heroPrevYear: number | null = null; // 연: Hero 직전 해(원인 시작 = 그해 12월 스냅샷)
  let heroPrev: YearlyNetAsset | null = null; // 연: Hero 비교 기준 항목(자동 기록 캡션 판정)

  // 올해 항목이 아직 없으면(마지막 항목이 올해보다 앞) 마지막 항목을 '진행 중'으로 오인하지 않는다(5.108 연 Hero)
  const yearlyNoCurrent = activeView === "yearly" && yearlyHeroNoCurrentYear(allYearlyData.at(-1)?.year, kstYear());
  const yearlyLatestYear = allYearlyData.at(-1)?.year ?? null;

  if (activeView === "yearly") {
    const lastIdx = allYearlyData.length - 1;
    const latest = lastIdx >= 0 ? allYearlyData[lastIdx] : null;
    const prev = lastIdx >= 1 && !yearlyNoCurrent ? allYearlyData[lastIdx - 1] : null;
    diff = (latest && prev) ? latest.netAsset - prev.netAsset : null;
    diffPct = diff !== null && prev && prev.netAsset !== 0
      ? (diff / Math.abs(prev.netAsset)) * 100
      : null;
    comparisonLabel = "전년 대비";
    // 5.191: 이름 = 그 해(`2026년`) + 진행 중 배지 + 구간 `2025년 말 → 오늘`
    heroTitle = prev && latest ? `${latest.year}년` : "전년 대비";
    heroRange = prev ? `${prev.year}년 말 → 오늘` : undefined;
    heroInProgress = !!prev;
    heroPrevYear = prev ? prev.year : null;
    heroPrev = prev;
    heroStart = prev?.netAsset;
    heroEnd = latest?.netAsset;
  } else if (activeView === "daily") {
    // 홈 Hero와 같은 계산(useDayHero, 4.95) — 비교 시작 = 어제, 끝 = 실시간 순자산
    comparisonLabel = "전일 대비";
    heroTitle = dayHero.kind === "ok" ? dayHero.title : "오늘";
    heroRange = dayHero.kind === "ok" ? dayHero.range : undefined;
    if (dayHero.kind === "ok") {
      diff = dayHero.delta;
      diffPct = dayHero.pct;
      heroStart = dayHero.start;
      heroEnd = dayHero.end;
    }
  }

  // 연 탭 올해 결산(5.124) — 작년 값(또는 전년 12월 기록) → 올해 enrich 월 → 오늘 체인을 3묶음 + 월 기록 전 기간 행으로. 합계 = Hero 증감.
  // 읽기 전용 계산(저장 0). 올해 항목이 없으면 블록 없음
  const todayKst = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().split("T")[0];
  const yearSettle = useMemo(() => {
    if (!view || activeView !== "yearly") return null;
    try {
      const ver = snapshotVersion >= 0;
      const model = buildYearSettlementModel({
        assetData: yearData, monthly: ver ? readMonthlySnapshots() : [], daily: ver ? readDailySnapshots() : [],
        rates: exchangeRates, exchangeHistory: readExchangeHistory(), summary, today: todayKst, dividendIds,
      });
      return { model, error: false };
    } catch {
      return { model: null, error: true };
    }
  }, [view, activeView, snapshotVersion, todayKst, yearData, exchangeRates, summary, dividendIds]);
  // 첫 해(직전 해 값 없음) — 시작점 기록이 있으면 Hero 제목·증감·시작값을 블록과 같은 점으로 채운다(같은 객체 → AC-8)
  const openModel = yearSettle?.model && !yearSettle.model.target.closed && allYearlyData.at(-1)?.year === yearSettle.model.target.year ? yearSettle.model : null;
  const firstYear = openModel?.firstStart && heroPrevYear === null ? openModel : null;
  if (firstYear) {
    heroTitle = `${firstYear.target.year}년`;
    heroRange = `${mdOf(firstYear.firstStart!)} → 오늘`;
    heroInProgress = true;
    heroStart = firstYear.heroStart;
    heroEnd = firstYear.target.end.netAsset;
    diff = heroEnd - heroStart;
    diffPct = heroStart !== 0 ? (diff / Math.abs(heroStart)) * 100 : null;
  }
  // 블록은 Hero와 같은 비교일 때만 그린다. 1/1~1/10은 직전 해 결산을 유지한다 — Hero(새해 기준·문구 상태)와 무관하게 뜨고 새해 원인 블록은 1/11부터
  const closedModel = yearSettle?.model?.target.closed ? yearSettle.model : null;
  // 1/1~1/10(5.191) — Hero도 블록과 같은 지난 해 결산(`2025년 결산`·`2024년 말 → 2025년 말`)을 보여 준다. 값은 블록 모델 그대로(계산 0)
  if (closedModel) {
    const t = closedModel.target;
    heroTitle = `${t.year}년 결산`;
    heroRange = t.start ? `${t.start.year}년 말 → ${t.year}년 말` : closedModel.firstStart ? `${mdOf(closedModel.firstStart)} → ${t.year}년 말` : undefined;
    heroInProgress = false;
    heroStart = closedModel.heroStart;
    heroEnd = t.end.netAsset;
    diff = closedModel.total;
    diffPct = heroStart !== 0 ? (diff / Math.abs(heroStart)) * 100 : null;
    heroPrev = t.start;
  }
  const yearModel = closedModel ?? firstYear ?? (openModel && heroPrevYear !== null && openModel.target.start?.year === heroPrevYear ? openModel : null);

  // 렌더마다 prev.note를 재판정(동기화로 값이 바뀌어도 저장 0)
  const autoCaption = view && activeView === "yearly" ? yearlyAutoCaption(heroPrev, snapshotVersion >= 0 ? readMonthlySnapshots() : []) : null;

  return (
    <div className="grid grid-cols-1 gap-3 sm:gap-4">
      {view && (
        <ChangeHero
          title={heroTitle}
          titleTestId={activeView === "daily" ? "day-title" : undefined}
          range={heroRange}
          delta={diff}
          pct={diffPct}
          start={heroStart}
          end={heroEnd}
          message={activeView === "daily"
            ? <span data-testid="day-empty" className="text-pretty break-keep">{DAY_EMPTY_MESSAGE}</span>
            : yearlyNoCurrent && yearlyLatestYear !== null
              ? <>{yearlyNoCurrentMessage(yearlyLatestYear)}</>
              : <>{YEARLY_ADD_MESSAGE}<br /><YearlyAddLink /></>}
          badge={activeView === "yearly" && heroInProgress
            ? <span data-testid="year-inprogress" className={PROGRESS_BADGE}>진행 중</span>
            : undefined}
          note={autoCaption && heroPrev ? (
            <span data-testid="yearly-auto-caption" data-screenshot-hide className="leading-5 break-keep">
              {yearlyAutoCaptionText(autoCaption)}{" "}
              <span className="whitespace-nowrap">
                <span aria-hidden="true">· </span>
                <button
                  type="button"
                  data-testid="yearly-auto-caption-fix"
                  aria-label={`${autoCaption.year}년 말 값 고치기`}
                  onClick={() => handleEdit(heroPrev as YearlyNetAsset)}
                  className="-my-2 inline-flex min-h-10 items-center align-baseline font-medium text-brand dark:text-indigo-300 underline underline-offset-2"
                >
                  고치기
                </button>
              </span>
            </span>
          ) : firstYear ? (
            <span data-testid="year-first-note" data-screenshot-hide className="break-keep">
              {YEARLY_ADD_MESSAGE}{" "}
              <YearlyAddLink />
            </span>
          ) : undefined}
          contentKey={activeView}
        />
      )}
      {yearSettle?.error
        ? <YearSettlementBlock key="year" status="error" />
        : yearModel && <YearSettlementBlock key="year" model={yearModel} />}
      {activeView === "daily" && dayHero.kind === "ok" && <CauseBlock key="day" scope="week" period="day" mapped={dayHero.mapped} estimatedLabel="추정" />}
      <Card className={view ? `${SECTION} ${BODY_ENTER} py-4 gap-0` : ASSET_THEME.contentCard}>
        {!view && <CardHeader className={ASSET_THEME.contentPad}>
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-1.5">
                <CardTitle className={PAGE_TITLE}>순자산 변화</CardTitle>
              </div>
              <CardDescription>순자산 추이와 이번 달 일별 변화</CardDescription>
            </div>
            <InlineSelector
              value={activeView}
              onChange={setActiveView}
              options={NET_ASSET_OPTIONS}
              ariaLabel="기간 선택"
            />
          </div>
        </CardHeader>}
        <CardContent className={`space-y-6 ${ASSET_THEME.contentPad}`}>
          {/* Hero — 현재 순자산 + 선택된 뷰에 따른 대비 금액(비제어 모드만, 제어 모드는 위 ChangeHero) */}
          {!view && (() => {
            const netAssetLayout = getPriceLayout(summary.netAsset);
            return (
              <div>
                <p className="text-sm text-muted-foreground font-semibold">현재 순자산</p>
                <p className={`text-2xl font-bold tabular-nums ${ASSET_THEME.important}`}>{netAssetLayout.primary}</p>
                {netAssetLayout.secondary && (
                  <p className="text-sm text-foreground">{netAssetLayout.secondary}</p>
                )}
                {diff !== null && diffPct !== null && (
                  <p className="text-sm mt-1">
                    <span className="text-muted-foreground">{comparisonLabel} </span>
                    <span className={`font-semibold tabular-nums ${getProfitLossColor(diff)}`}>
                      {diff >= 0 ? "+" : ""}{formatPriceByMode(diff)} ({diff >= 0 ? "+" : ""}{diffPct.toFixed(1)}%)
                    </span>
                  </p>
                )}
              </div>
            );
          })()}

          <Tabs value={activeView} onValueChange={(v) => setActiveView(v as NetAssetView)}>

            {/* ── 연도별 탭 ── */}
            <TabsContent value="yearly">
              {last5YearsData.length === 0 ? (
                <div className="flex h-64 items-center justify-center rounded-lg border border-dashed">
                  <div className="text-center">
                    <p className="text-muted-foreground text-sm">등록된 연도별 데이터가 없습니다.</p>
                    <YearlyAddLink />
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  <ChartContainer config={chartConfig} className="h-[260px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={last5YearsData} margin={{ top: 28, right: 20, bottom: 5, left: 10 }}>
                        <defs>
                          <linearGradient id="gradNetAsset" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={NET_COLOR} stopOpacity={0.3} />
                            <stop offset="95%" stopColor={NET_COLOR} stopOpacity={0.05} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                        <XAxis dataKey="year" {...commonAxisProps} />
                        <YAxis
                          {...commonAxisProps}
                          tickFormatter={(v) => formatShortCurrency(v)}
                          width={55}
                        />
                        <ChartTooltip
                          content={
                            <ChartTooltipContent
                              formatter={(value) => formatShortCurrency(value as number)}
                            />
                          }
                        />
                        <Area
                          type="monotone"
                          dataKey="netAsset"
                          strokeWidth={3}
                          fill="url(#gradNetAsset)"
                          stroke={MAIN_PALETTE[0]}
                          dot={{
                            fill: MAIN_PALETTE[0],
                            r: 5,
                            stroke: MAIN_PALETTE[0],
                            strokeWidth: 2,
                          }}
                          activeDot={{
                            fill: MAIN_PALETTE[0],
                            r: 5,
                            stroke: MAIN_PALETTE[0],
                            strokeWidth: 2,
                          }}
                        >
                          <LabelList
                            dataKey="netAsset"
                            position="top"
                            offset={13}
                            formatter={(v: number) => formatShortCurrency(v)}
                            style={{ fill: "var(--foreground)", fontSize: 12, fontWeight: 600 }}
                          />
                        </Area>
                      </AreaChart>
                    </ResponsiveContainer>
                  </ChartContainer>

                  <div className="space-y-2">
                    <h4 className="text-sm font-semibold text-muted-foreground">연도별 순자산</h4>
                    <div className="space-y-2">
                      {allYearlyData.map((item, idx) => {
                        const isCurrentYear = item.year === currentYear;
                        const prev = allYearlyData[idx - 1];
                        const diff = prev ? item.netAsset - prev.netAsset : null;
                        const diffPct = prev && prev.netAsset !== 0
                          ? ((diff! / Math.abs(prev.netAsset)) * 100).toFixed(1)
                          : null;
                        return (
                          <div
                            key={item.year}
                            className={`group flex items-center justify-between rounded-lg p-3 ${isCurrentYear ? "bg-primary/5" : ""}`}
                          >
                            <div className="flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-semibold text-muted-foreground">{item.year}년</span>
                                {isCurrentYear && (
                                  <Badge variant="outline" className={`${ASSET_THEME.categoryBox} text-foreground`}>
                                    올해
                                  </Badge>
                                )}
                                {diff !== null && diffPct !== null && (
                                  <span className={`text-sm font-medium ${getProfitLossColor(diff)}`}>
                                    {diff >= 0 ? "+" : ""}{formatPriceByMode(diff)} ({diff >= 0 ? "+" : ""}{diffPct}%)
                                  </span>
                                )}
                              </div>
                              <p className={`text-sm font-bold ${isCurrentYear ? ASSET_THEME.important : ASSET_THEME.text.default}`}>
                                {formatPriceByMode(item.netAsset)}
                              </p>
                            </div>
                            {!isCurrentYear && (
                              <div className="flex gap-2">
                                <Button size="icon" variant="secondary" className={ASSET_THEME.cardActionButton} title="수정" aria-label="순자산 수정" onClick={() => handleEdit(item)}>
                                  <Pencil className="size-3.5" />
                                </Button>
                                <Button size="icon" variant="secondary" className={ASSET_THEME.cardActionButton} title="삭제" aria-label="순자산 삭제" onClick={() => handleDelete(item.year)}>
                                  <Trash2 className="size-3.5" />
                                </Button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </TabsContent>

            {/* ── 일별 탭 (7×5 달력 그리드) ── */}
            <TabsContent value="daily">
              {(() => {
                const currentMonthStr = new Date(Date.now() + 9 * 60 * 60 * 1000)
                  .toISOString().split("T")[0].substring(0, 7);
                const todayStr = new Date(Date.now() + 9 * 60 * 60 * 1000)
                  .toISOString().split("T")[0].slice(5).replace("-", "/");
                const firstDayOfWeek = new Date(`${currentMonthStr}-01`).getDay();
                const cells = Array.from({ length: 35 }, (_, i) => {
                  const dayNum = i - firstDayOfWeek + 1;
                  if (dayNum < 1 || dayNum > 31) return null;
                  const dateStr = `${currentMonthStr.slice(5)}/${String(dayNum).padStart(2, "0")}`;
                  const found = dailyChartData.find(d => d.date === dateStr);
                  return found ?? { date: dateStr, netAsset: null as unknown as number, financialAsset: null as unknown as number };
                });

                if (dailyChartData.length === 0) {
                  return (
                    <div className="flex h-64 items-center justify-center rounded-lg border border-dashed">
                      <div className="text-center">
                        <p className="text-muted-foreground text-sm">올해 일별 데이터가 없습니다.</p>
                        <p className="text-muted-foreground text-sm">페이지 접속 시 자동으로 기록됩니다.</p>
                      </div>
                    </div>
                  );
                }

                const [yearStr, monthStr] = currentMonthStr.split("-");
                return (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                      <p className="text-sm font-semibold text-muted-foreground">
                        {yearStr}년 {parseInt(monthStr)}월
                        {/* 달력은 마감 기록, 위 Hero는 실시간 — 기준 차이 캡션(4.95, 기존 헤더 칩 문구 재사용) */}
                        <span data-testid="day-calendar-basis" className="ml-1.5 whitespace-nowrap text-2xs font-normal">종가 기준</span>
                      </p>
                      {recordStats && recordStats.streakDays > 0 && (
                        <p className="text-sm text-muted-foreground tabular-nums">
                          연속 <span className="font-semibold text-foreground">{recordStats.streakDays}일</span> 기록
                          <span className="mx-1">·</span>
                          기록률 <span className="font-semibold text-foreground">{Math.round(recordStats.monthRate * 100)}%</span>
                        </p>
                      )}
                    </div>
                    <div className="space-y-0.5">
                      {/* 요일 헤더 */}
                      <div className="grid grid-cols-7 gap-0.5">
                        {["일", "월", "화", "수", "목", "금", "토"].map(d => (
                          <div key={d} className="text-center text-xs font-medium text-muted-foreground py-1">{d}</div>
                        ))}
                      </div>
                      {/* 주 단위 행 */}
                      {Array.from({ length: Math.ceil(cells.length / 7) }, (_, weekIdx) => (
                        <div key={weekIdx} className="grid grid-cols-7 gap-0.5">
                          {cells.slice(weekIdx * 7, weekIdx * 7 + 7).map((cell, i) => {
                            if (!cell) {
                              return <div key={`empty-${weekIdx}-${i}`} className="rounded-md bg-muted/5 h-12 sm:h-14" />;
                            }
                            const hasData = cell.netAsset !== null;
                            const isToday = cell.date === todayStr;
                            // 직전 기록 = 30일 롤링 전체에서 찾는다(월초 1일 칸도 전달 마지막 기록 대비, 4.95)
                            const prev = hasData ? prevDailyRecord(allDailySnapshots, `${currentMonthStr}-${cell.date.slice(3)}`) : null;
                            const diff = hasData && prev ? cell.netAsset - prev.netAsset : null;
                            // 모바일 셀 텍스트 가용폭은 약 42.6px = (390 − layout px-3 24 − gap 12) / 7 − p-1 8.
                            // 금액은 text-xs로 그 안에 들어가지만, overflow-hidden으로 예상 못 한 자릿수가
                            // 나와도 옆 칸을 침범하지 않게 봉쇄한다. (단위가 둘째 줄로 wrap되는 2줄 레이아웃이라
                            // whitespace-nowrap은 쓰지 않는다 — 한 줄로 묶으면 오히려 확실히 넘친다)
                            return (
                              <div
                                key={cell.date}
                                className={`rounded-md border p-1 max-sm:px-0 flex flex-col transition-colors relative overflow-hidden ${hasData ? "h-24 sm:h-28" : "h-12 sm:h-14"} ${isToday ? "border-primary bg-primary/5" : hasData ? "border-border hover:bg-muted/30" : "border-transparent bg-muted/5"}`}
                              >
                                <p className={`absolute top-1 left-1 text-xs font-medium tabular-nums leading-none ${isToday ? "text-foreground font-semibold" : hasData ? "text-muted-foreground" : "text-muted-foreground/90"}`}>
                                  {parseInt(cell.date.split("/")[1])}
                                </p>
                                {hasData ? (
                                  <div className="flex flex-col items-center justify-center gap-[5px] pt-[17px] sm:pt-[25px] w-full">
                                    <p className={`text-2xs md:text-xs tracking-tighter sm:tracking-normal font-bold leading-none text-center tabular-nums w-full ${ASSET_THEME.important}`}>
                                      <span className="hidden max-[375px]:inline">{formatNarrowKRW(cell.netAsset, { tiny: true })}</span>
                                      <span className="hidden min-[375px]:max-sm:inline">{formatNarrowKRW(cell.netAsset)}</span>
                                      <span className="hidden sm:inline">{formatShortCurrencyDecimal(cell.netAsset)}</span>
                                    </p>
                                    {diff !== null ? (
                                      <p data-testid="day-cell-diff" className={`text-2xs md:text-xs tracking-tighter sm:tracking-normal font-semibold leading-none text-center tabular-nums sm:pt-1 w-full ${getProfitLossColor(diff)}`}>
                                        <span className="hidden max-[375px]:inline">{formatNarrowKRW(diff, { signed: true, tiny: true })}</span>
                                        <span className="hidden min-[375px]:max-sm:inline">{formatNarrowKRW(diff, { signed: true })}</span>
                                        <span className="hidden sm:inline">{diff > 0 ? "+" : ""}{formatShortCurrency(diff)}</span>
                                      </p>
                                    ) : null}
                                  </div>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                    <div className="text-sm text-muted-foreground text-right border-t border-border dark:border-border/40 pt-2">
                      총 {dailyChartData.length}일 기록됨
                    </div>
                  </div>
                );
              })()}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      {/* 연도별 추가/수정 다이얼로그 — 트리거는 외부(CustomEvent)에서 발화 */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent onCloseAutoFocus={returnFocus}>
          <DialogHeader>
            <DialogTitle>{editingItem ? "연도별 순자산 수정" : "연도별 순자산 추가"}</DialogTitle>
            <DialogDescription>
              {editingItem
                ? "연도별 순자산 정보를 수정합니다."
                : "과거 연도의 순자산을 입력하세요. (올해는 자동 계산됩니다)"}
            </DialogDescription>
          </DialogHeader>
          <YearlyNetAssetForm editData={editingItem} onClose={handleDialogClose} />
        </DialogContent>
      </Dialog>
    </div>
  );
}
