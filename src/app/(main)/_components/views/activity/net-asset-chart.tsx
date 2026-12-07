"use client";

import { useReturnFocusOnClose } from "@/lib/restore-focus";
import { useState, useEffect, useCallback, useMemo } from "react";
import { withDisplayCurrentYear, yearlyAutoCaption, yearlyAutoCaptionText, yearlyEditDefaults } from "@/lib/asset/yearly-auto";
import { isTrialMode } from "@/lib/trial/trial-mode";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Textarea } from "@/components/ui/textarea";
import { useAssetData } from "@/contexts/asset-data-context";
import { YearlyNetAsset, DailyAssetSnapshot } from "@/types/asset";
import { existingYearNotice, yearlyNetAssetInputSchema } from "@/lib/asset/yearly-input";
import { formatCurrency } from "@/lib/number-utils";
import { STORAGE_KEYS } from "@/lib/asset/asset-storage";
import { computeRecordStats, type RecordStats } from "@/lib/report/record-streak";
import { listArchivedDates, listArchivedRecords } from "@/lib/asset/snapshot-archive";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { SECTION } from "../../layout/ui/report-section";
import { readDailySnapshots, readMonthlySnapshots } from "@/lib/asset/snapshot-storage";
import { readExchangeHistory } from "@/lib/finance/profit-utils";
import { useDividendTxIds } from "@/hooks/use-cash-tx-tags";
import { consumeYearlyNetAssetOpenRequest, dispatchOpenYearlyNetAsset } from "../../layout/navigation/asset-dispatch";
import { trackAssetSave } from "@/lib/analytics/ga";
import { BODY_ENTER, CauseBlock, ChangeHero, PROGRESS_BADGE } from "./change-hero";
import { mdOf } from "@/lib/report/year-settlement";
import { heroPct } from "@/lib/report/hero-cause-display";
import { useReplaceDates } from "@/hooks/use-replace-dates";
import { replacedWithin } from "@/lib/asset/asset-storage";
import { buildYearSettlementModel, YearSettlementBlock } from "./year-settlement-block";
import { DAY_EMPTY_MESSAGE, useDayHero } from "./use-day-hero";
import { PeriodBars, type PeriodBar } from "./period-bars";
import { prevRecordBefore } from "./week-attribution";
import { deleteConfirmMessage } from "@/lib/delete-confirm";
import { kstTodayString, isSundayDateStr } from "@/lib/asset/import-inherit";

// 막대 카드 도움말(5.191)
const DAY_BARS_HINT = "기록한 날마다 한 칸이에요. 막대 높이는 그날 순자산, 위 숫자는 바로 앞 기록보다 늘거나 줄어든 금액이에요. 오늘 칸은 지금 값이에요";
const YEAR_BARS_HINT = "연도마다 한 칸이에요. 막대 높이는 그해 말 순자산, 위 숫자는 앞 연도보다 늘거나 줄어든 금액이에요. 올해 칸은 지금까지 값이에요";

// 월별 막대·목록은 자산 변화 월 탭(월말 결산)으로 흡수되어 삭제(#32). 일·연 기록은 5.191부터 공용 막대(PeriodBars)
export type NetAssetView = "yearly" | "daily";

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
/**
 * 연도별 막대 칸(5.191) — 연도 항목마다 1칸, 증감 = 바로 앞 항목 대비. 올해 칸은 늘 진행 중(점선·`· 진행 중`) — 1/1~1/10에도(qa D-1).
 * closedYear(1/1~1/10 지난 해 결산)의 이름은 `N년 결산`
 */
export function buildYearBars(items: readonly YearlyNetAsset[], currentYear: number, closedYear: number | null, replaceDates: readonly string[] = []): PeriodBar[] {
  return items.map((y, i) => {
    const prev = i > 0 ? items[i - 1] : null;
    const current = y.year === currentYear;
    return {
      ...(prev && replacedWithin(replaceDates, String(prev.year), String(y.year)) ? { replaced: true } : {}), // 그 해 안에 복원·불러오기(#545)
      id: String(y.year), label: String(y.year), net: y.netAsset, diff: prev ? y.netAsset - prev.netAsset : null, current,
      name: `${y.year}년${current ? " · 진행 중" : closedYear === y.year ? " 결산" : ""}`,
      vsLabel: prev ? `${prev.year}년 말 대비` : undefined, ariaName: `${y.year}년`,
    };
  });
}

export const yearFirstHeroTitle = (firstStart: string) => `${mdOf(firstStart)} 이후`;

function YearlyAddLink() {
  return (
    <button
      type="button"
      data-testid="yearly-add-link"
      onClick={() => dispatchOpenYearlyNetAsset()}
      className="tap-row inline-flex min-h-10 items-center text-sm font-medium text-brand dark:text-indigo-300 underline underline-offset-2"
    >
      작년 말 순자산 넣기
    </button>
  );
}

function YearlyNetAssetForm({ editData, onClose }: YearlyNetAssetFormProps) {
  const { assetData, addYearlyNetAsset, updateYearlyNetAsset } = useAssetData();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const schema = useMemo(() => yearlyNetAssetInputSchema(kstYear(), !!editData), [editData]);

  const form = useForm<YearlyNetAsset>({
    resolver: zodResolver(schema),
    defaultValues: editData ? yearlyEditDefaults(editData, kstYear()) : {
      year: kstYear() - 1,
      netAsset: 0,
      note: "",
    },
  });

  const watchedYear = form.watch("year");
  const yearNotice = existingYearNotice(assetData.yearlyNetAssets ?? [], watchedYear, !!editData, formatCurrency, kstYear());
  const showYearNotice = yearNotice && !form.formState.errors.year;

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
              {showYearNotice && <FormDescription className="text-pretty break-keep">{yearNotice}</FormDescription>}
              <FormMessage className="text-pretty break-keep" />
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
                  allowNegative
                  quickButtons={yearlyNetAssetQuickButtons}
                />
              </FormControl>
              <FormMessage className="text-pretty break-keep" />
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

// month = 이번 달 기록, all = 30일 롤링 전체(5.191 일별 막대 칸·증감)
function useDailySnapshots(snapshotVersion: number): { month: DailyAssetSnapshot[]; all: DailyAssetSnapshot[] } {
  const [snapshots, setSnapshots] = useState<{ month: DailyAssetSnapshot[]; all: DailyAssetSnapshot[] }>({ month: [], all: [] });
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.dailySnapshots);
      if (!raw) return;
      const all: DailyAssetSnapshot[] = JSON.parse(raw);
      const currentMonth = kstTodayString().substring(0, 7);
      // 화면 표시에서만 일요일 제외 — 저장소 원본은 건드리지 않는다
      const sundayRemoved = all.filter(s => !isSundayDateStr(s.date));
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
      const todayStr = kstTodayString();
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
    const list = withDisplayCurrentYear(assetData.yearlyNetAssets, kstYear(), summary.netAsset, { append: trial });
    return list === assetData.yearlyNetAssets ? assetData : { ...assetData, yearlyNetAssets: list };
  }, [trial, assetData, summary.netAsset]);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const returnFocus = useReturnFocusOnClose(isDialogOpen); // FAB 시트 경유로 열렸다면 닫힘 후 FAB로 복귀(#118)
  const [editingItem, setEditingItem] = useState<YearlyNetAsset | undefined>();
  const activeView: NetAssetView = view ?? "yearly";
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

  const { all: allDailySnapshots } = useDailySnapshots(snapshotVersion);
  const dayHero = useDayHero(activeView === "daily");
  const replaceDates = useReplaceDates(); // 바꾼 구간은 증감·원인 숨김(#545)
  const recordStats = useRecordStats(snapshotVersion);

  const handleDelete = (year: number) => {
    if (window.confirm(deleteConfirmMessage(`${year}년 순자산`))) {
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

  const currentYear = kstYear();

  // 올해 항목은 saveSnapshots에서 종가 기준으로 자동 upsert됨
  const allYearlyData = [...yearData.yearlyNetAssets].sort((a, b) => a.year - b.year);
  const [daySel, setDaySel] = useState<string | undefined>();
  const [yearSel, setYearSel] = useState<string | undefined>();

  // 선택된 뷰의 대비 금액 — 연: 연도별 마지막 2건, 일: 홈 Hero와 같은 계산(useDayHero)
  let diff: number | null = null;
  let diffPct: number | null = null;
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
    diffPct = diff !== null && prev ? heroPct(diff, prev.netAsset) : null;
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
  const todayKst = kstTodayString();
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
    diffPct = heroPct(diff, heroStart);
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
    diffPct = heroPct(diff, heroStart);
    // 5.251(#547): 닫힌 결산의 캡션·[고치기] 대상은 끝값(그해 마지막 기록) — 시작값 캡션은 이 모드에서 내린다
    heroPrev = t.end;
  }
  const yearModel = closedModel ?? firstYear ?? (openModel && heroPrevYear !== null && openModel.target.start?.year === heroPrevYear ? openModel : null);

  // 일별 막대(5.191) — 30일 원본(일요일 정리 후) 기록마다 1칸, 증감 = 바로 앞 기록 대비. 오늘 칸 = Hero(지금 값·Hero 증감, 점선)
  const dayBars = useMemo((): PeriodBar[] => {
    if (activeView !== "daily") return [];
    const live = dayHero.kind === "ok" ? dayHero : null;
    const recs = live ? allDailySnapshots.filter((r) => r.date < todayKst) : allDailySnapshots;
    // 첫 칸의 앞 기록(ui R2) — 30일 원본 밖(장기 아카이브·월 스냅숏)에 있으면 그 값 대비. 없으면 사용자 첫 기록, 연도 항목만 앞서 있으면 `—`
    const before = recs[0] ? prevRecordBefore(recs[0].date, listArchivedRecords(), readMonthlySnapshots()) : null;
    const olderYear = !!recs[0] && (assetData.yearlyNetAssets ?? []).some((y) => y.year < Number(recs[0].date.slice(0, 4)));
    const bars: PeriodBar[] = recs.map((r, i) => {
      const prev = i > 0 ? { netAsset: recs[i - 1].netAsset, label: `${mdOf(recs[i - 1].date)} 기록` } : before;
      const prevDate = i > 0 ? recs[i - 1].date : before?.date;
      return {
        ...(prevDate && replacedWithin(replaceDates, prevDate, r.date) ? { replaced: true } : {}),
        id: r.date, label: mdOf(r.date), net: r.netAsset, diff: prev ? r.netAsset - prev.netAsset : null, prevUnknown: !prev && olderYear,
        name: `${mdOf(r.date)} 기록`, vsLabel: prev ? `${prev.label} 대비` : undefined, ariaName: `${mdOf(r.date)} 기록`,
      };
    });
    if (live) {
      bars.push({
        ...(live.replaced ? { replaced: true } : {}),
        id: "today", label: "오늘", net: live.end, diff: live.delta, current: true,
        name: "오늘 · 지금", vsLabel: `${mdOf(live.startDate)} 기록 대비`, ariaName: "오늘 지금",
      });
    }
    return bars;
  }, [activeView, allDailySnapshots, dayHero, todayKst, assetData.yearlyNetAssets, snapshotVersion, replaceDates]);

  // 연도별 막대 — 연도 항목마다 1칸(buildYearBars). 1/1~1/10은 지난 해 결산 칸을 먼저 고른다
  const yearBars = buildYearBars(allYearlyData, kstYear(), closedModel?.target.year ?? null, replaceDates);
  // 연 Hero·원인 구간 = Hero와 같은 시작(직전 해 말 또는 첫 해 시작일) → 끝(닫힌 결산은 그 해 말, 진행 중은 지금)
  const yearFrom = closedModel
    ? (closedModel.target.start ? String(closedModel.target.start.year) : closedModel.firstStart)
    : firstYear ? firstYear.firstStart : heroPrevYear !== null ? String(heroPrevYear) : null;
  const heroReplaced = activeView === "daily"
    ? dayHero.kind === "ok" && !!dayHero.replaced
    : !!yearFrom && replacedWithin(replaceDates, yearFrom, closedModel ? String(closedModel.target.year) : undefined);
  const yearDefaultId = closedModel && yearBars.some((b) => b.id === String(closedModel.target.year))
    ? String(closedModel.target.year)
    : yearBars.at(-1)?.id ?? "";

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
          replaced={heroReplaced}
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
                  className="tap-row -my-2 inline-flex min-h-10 items-center align-baseline font-medium text-brand dark:text-indigo-300 underline underline-offset-2"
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
        : yearModel && !heroReplaced && <YearSettlementBlock key="year" model={yearModel} />}
      {activeView === "daily" && dayHero.kind === "ok" && !heroReplaced && <CauseBlock key="day" scope="week" period="day" mapped={dayHero.mapped} estimatedLabel="추정" />}
      {/* 기간 기록 막대(5.191) — 일 = 기록한 날마다 1칸 + 오늘(지금, 점선), 연 = 연도별. 높이 = 순자산, 숫자 = 앞 기록 대비 */}
      {activeView === "daily" ? (
        dayBars.length > 0 && (
          <PeriodBars
            key="day-bars"
            period="day"
            title="일별 기록"
            hint={DAY_BARS_HINT}
            headRight={recordStats && recordStats.streakDays > 0 ? (
              <span data-testid="day-record-stats">
                연속 <span className="font-semibold text-foreground">{recordStats.streakDays}일</span>
                <span className="mx-1">·</span>
                기록률 <span className="font-semibold text-foreground">{Math.round(recordStats.monthRate * 100)}%</span>
              </span>
            ) : undefined}
            legendTail="종가 기준"
            bars={dayBars}
            selectedId={daySel ?? dayBars[dayBars.length - 1].id}
            onSelect={setDaySel}
          />
        )
      ) : allYearlyData.length === 0 ? (
        <section className={`${SECTION} ${BODY_ENTER}`}>
          <div className="flex min-h-40 items-center justify-center rounded-lg bg-muted/30 px-4 py-6">
            <div className="text-center">
              <p className="text-muted-foreground text-sm">등록된 연도별 데이터가 없습니다.</p>
              <YearlyAddLink />
            </div>
          </div>
        </section>
      ) : (
        <PeriodBars
          key="year-bars"
          period="year"
          title="연도별 기록"
          hint={YEAR_BARS_HINT}
          bars={yearBars}
          selectedId={yearSel ?? yearDefaultId}
          onSelect={setYearSel}
          detail={(b) => {
            const item = allYearlyData.find((y) => String(y.year) === b.id);
            // 지난 해만 수정·삭제(올해 항목은 종가 기준 자동 기록)
            if (!item || item.year === currentYear) return null;
            return (
              <div className="mt-2 flex gap-2">
                <Button size="sm" variant="secondary" data-testid="period-detail-edit" className="min-h-10" onClick={() => handleEdit(item)}>수정</Button>
                <Button size="sm" variant="secondary" data-testid="period-detail-delete" className="min-h-10" onClick={() => handleDelete(item.year)}>삭제</Button>
              </div>
            );
          }}
        />
      )}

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
