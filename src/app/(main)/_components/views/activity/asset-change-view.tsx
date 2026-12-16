"use client";

// 성과 · 자산 변화(#32) — 순자산·수익 화면을 기간(일·주·월·연) × 범위(전체·주식) 하나로 합친 셸.
// 기존 화면은 분해하지 않고 제어 prop(view/period)만 넘긴다. 전체·월 = 월말 결산, 전체·주 = 최근 7일 원인 분해.

import { useEffect, useMemo, useRef, useState } from "react";
import { useAssetData } from "@/contexts/asset-data-context";
import { ASSET_THEME, PAGE_TITLE } from "@/config/theme";
import { readDailySnapshots, readMonthlySnapshots } from "@/lib/asset/snapshot-storage";
import { listArchivedRecords } from "@/lib/asset/snapshot-archive";
import { track } from "@/lib/analytics/ga";
import { recordVisit } from "@/lib/feature-usage";
import { CHANGE_WEEK_VISIT_KEY, rememberChangeInit, useAssetNavigation, type ChangeInit, type ChangePeriod, type ChangeScope } from "../../layout/navigation/navigation-context";
import { InlineSelector } from "../../layout/ui/inline-selector";
import { CauseBlock, ChangeHero, ChangeHeroFrame } from "./change-hero";
import { buildWeekBarPoints, mapWeekCauses, prevRecordBefore, weekStartDate } from "./week-attribution";
import { PeriodBars, type PeriodBar } from "./period-bars";
import { useWeekHero, WEEK_EMPTY_MESSAGE, WEEK_INSUFFICIENT_MESSAGE } from "./use-week-hero";
import { AttributionRecordList } from "../attribution-records";
import { YearlyNetAssetChart } from "./net-asset-chart";
import { ProfitCard } from "./profit-chart";
import type { StockPeriod } from "./use-stock-window";
import { MARKET_COMPARE_ENABLED } from "@/config/market-compare";
import { MarketTile, hasComparableStock } from "./market-entry-line";
import { SettlementView } from "./settlement-view";
import { heroPct } from "@/lib/report/hero-cause-display";
import { useReplaceDates } from "@/hooks/use-replace-dates";
import { replacedWithin } from "@/lib/asset/asset-storage";

const SCOPES: { value: ChangeScope; label: string; testId: string }[] = [
  { value: "all", label: "전체 자산", testId: "change-scope-all" },
  { value: "stock", label: "주식", testId: "change-scope-stock" },
];
const PERIODS: { value: ChangePeriod; label: string; testId: string }[] = [
  { value: "day", label: "일", testId: "change-period-day" },
  { value: "week", label: "주", testId: "change-period-week" },
  { value: "month", label: "월", testId: "change-period-month" },
  { value: "year", label: "연", testId: "change-period-year" },
];
const PROFIT_PERIOD: Record<ChangePeriod, StockPeriod> = { day: "daily", week: "weekly", month: "monthly", year: "yearly" };
// 시장과 비교 타일 기간(연 탭은 값 없이 `올해 지수와 나란히 보기`만, #150 — 주식 Hero도 올해 기준이 됐지만 타일 구성은 그대로, #558)
const COMPARE_PERIOD = { day: "daily", week: "weekly", month: "monthly", year: "ytd" } as const;
const WEEK_BARS_HINT = "오늘에서 7일씩 끊은 칸이에요. 막대 높이는 그 7일 끝 순자산, 위 숫자는 앞 칸보다 늘거나 줄어든 금액이에요. 오늘 칸은 지금 값이에요";


export function AssetChangeView({ init }: { init?: ChangeInit }) {
  const { navigate } = useAssetNavigation();
  const [scope, setScope] = useState<ChangeScope>(init?.scope ?? "all");
  const [period, setPeriod] = useState<ChangePeriod>(init?.period ?? "month");
  // 결산 진입 정보 — 화면이 열린 채로 다시 진입(FAB·카드)하면 key를 올려 월 탭을 새로 연다
  const [entry, setEntry] = useState({ key: 0, month: init?.month, source: init?.source ?? "menu", focus: init?.focus });
  const firstInit = useRef(init);
  useEffect(() => {
    if (!init || init === firstInit.current) return;
    setScope(init.scope ?? "all");
    setPeriod(init.period ?? "month");
    setEntry((e) => ({ key: e.key + 1, month: init.month, source: init.source ?? "menu", focus: init.focus }));
  }, [init]);

  // 탭으로 진입·전환하는 경우의 월 탭은 메뉴 진입으로 본다
  // 이미 선택된 칸을 다시 눌러도 결산을 새로 열지 않는다(settlement_view 중복 발화 방지)
  const changePeriod = (v: ChangePeriod) => {
    if (v === period) return;
    // 전체 범위에서 사용자가 주를 눌렀을 때만 1건(복원·첫 진입은 init으로 들어와 여기를 거치지 않는다, 4.79)
    if (v === "week" && scope === "all") {
      track("feature_use", { category: "change_week_all" });
      recordVisit(CHANGE_WEEK_VISIT_KEY); // 주 탭 방문 집계(4.83 — init 진입은 navigate가 기록)
    }
    setPeriod(v);
    setEntry((e) => ({ key: e.key + 1, month: undefined, source: "menu", focus: undefined }));
  };
  const changeScope = (v: ChangeScope) => {
    if (v === scope) return;
    // 사용자가 주식 범위를 눌렀을 때만 1건(복원·첫 진입은 init으로 들어와 여기를 거치지 않는다, #132)
    if (v === "stock") track("feature_use", { category: "change_scope_stock" });
    setScope(v);
    setEntry((e) => ({ key: e.key + 1, month: undefined, source: "menu", focus: undefined }));
  };

  // 기간 선택 — Hero 틀(ChangeHeroFrame) 맨 아래에 1회만 렌더해 본문이 바뀌어도 같은 노드로 유지(썸 슬라이드).
  // 공유 캡처에도 상태 표시로 남김
  const periodSelector = (
    <InlineSelector fullWidth value={period} onChange={changePeriod} options={PERIODS} ariaLabel="기간 선택" className="w-full sm:max-w-md" />
  );

  return (
    <div className={`flex flex-col gap-3 sm:gap-4 ${ASSET_THEME.contentPad}`}>
      <div className="flex h-11 items-center justify-between gap-3">
        <h2 className={PAGE_TITLE}>자산 변화</h2>
        <InlineSelector fullWidth value={scope} onChange={changeScope} options={SCOPES} ariaLabel="범위 선택" className="w-[164px] md:w-[176px] xl:w-[188px] shrink-0" />
      </div>

      <ChangeHeroFrame period={periodSelector}>
      {scope === "stock" ? (
        <>
          {MARKET_COMPARE_ENABLED && <MarketTile
            testId="change-market-entry"
            period={COMPARE_PERIOD[period]}
            onOpen={() => {
              // 뒤로(pop) 때 범위 = 주식·지금 기간으로 다시 열리게 현재 history 항목에 싣는다(K3)
              rememberChangeInit({ scope: "stock", period });
              navigate({ type: "activity", tab: "change-market" });
            }}
          />}
          <ProfitCard isActive period={PROFIT_PERIOD[period]} />
        </>
      ) : period === "month" ? (
        <SettlementView key={entry.key} initialMonth={entry.month} source={entry.source} focus={entry.focus} onOpenYear={() => changePeriod("year")} />
      ) : period === "week" ? (
        <WeekList />
      ) : (
        <YearlyNetAssetChart view={period === "year" ? "yearly" : "daily"} />
      )}
      </ChangeHeroFrame>
    </div>
  );
}

// 전체·주 — 최근 7일(today−7 이후) 원인 분해(4.79 #153). 계산은 홈 Hero와 같은 computeAttributionView, 6줄은 합산만.
// 기간 기록은 5.191부터 주별 막대(PeriodBars) — 날짜별 마감 기록 접힘 카드는 일 탭 일별 막대가 대신한다.
export function WeekList() {
  const { assetData, snapshotVersion } = useAssetData();
  const { navigate } = useAssetNavigation();
  // Hero 값은 성과 허브 `최근 7일` 행과 같은 훅(useWeekHero) — 같은 함수·같은 입력(C65)
  const { today, view, hero, decomposed, delta, end, replaced } = useWeekHero();
  const replaceDates = useReplaceDates(); // 바꾼 구간의 칸은 증감 숨김(#545)
  const mapped = useMemo(() => (decomposed ? mapWeekCauses(decomposed) : null), [decomposed]);

  // 홈 Hero와 같은 끝(실시간 순자산)·같은 % 식(deltaNet ÷ (끝 − deltaNet))
  const start = delta !== null ? end - delta : undefined;
  const startDate = decomposed ? weekStartDate(decomposed) : undefined;

  // 주별 막대(5.191) — 오늘에서 7일씩 끊은 경계의 기록(30일 원본 + 장기 아카이브, 읽기만) + 오늘 칸(Hero 끝값·Hero 증감, 점선)
  const [weekSel, setWeekSel] = useState<string | undefined>();
  const weekBars = useMemo((): PeriodBar[] => {
    if (snapshotVersion < 0) return [];
    const byDate = new Map<string, number>();
    for (const r of listArchivedRecords()) byDate.set(r.date, r.netAsset);
    for (const r of readDailySnapshots()) byDate.set(r.date, r.netAsset); // 30일 원본 우선
    const records = [...byDate].map(([date, netAsset]) => ({ date, netAsset })).filter((r) => r.date < today);
    const points = buildWeekBarPoints(records, today, startDate !== undefined && start !== undefined ? { date: startDate, netAsset: start } : null);
    const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
    // 첫 칸의 앞 기록(ui R2) — 막대 밖 더 이른 기록(일별·아카이브·월 스냅숏)이 있으면 그 값 대비, 없으면 사용자 첫 기록
    const first = points[0];
    const before = first ? prevRecordBefore(first.date, records, readMonthlySnapshots()) : null;
    const olderYear = !!first && (assetData.yearlyNetAssets ?? []).some((y) => y.year < Number(first.date.slice(0, 4)));
    const bars: PeriodBar[] = points.map((p, i) => {
      const prev = i > 0 ? { netAsset: points[i - 1].netAsset, label: `${md(points[i - 1].date)} 기록` } : before;
      const prevDate = i > 0 ? points[i - 1].date : before?.date;
      return {
        ...(prevDate && replacedWithin(replaceDates, prevDate, p.date) ? { replaced: true } : {}),
        id: p.date, label: `~${md(p.date)}`, net: p.netAsset, diff: prev ? p.netAsset - prev.netAsset : null, prevUnknown: !prev && olderYear,
        name: `${md(p.date)} 기록`, vsLabel: prev ? `${prev.label} 대비` : undefined, ariaName: `${md(p.date)}까지 7일`,
      };
    });
    const last = points.at(-1);
    if (last) {
      bars.push({
        ...((delta !== null ? replaced : replacedWithin(replaceDates, last.date)) ? { replaced: true } : {}),
        id: "today", label: "오늘", net: end, diff: delta ?? end - last.netAsset, current: true,
        name: hero.kind === "recent" ? `${hero.title} · ${hero.range}` : "오늘 · 지금", vsLabel: `${md(last.date)} 기록 대비`, ariaName: "오늘까지 7일",
      });
    }
    return bars;
  }, [snapshotVersion, today, startDate, start, end, delta, hero, assetData.yearlyNetAssets, replaceDates, replaced]);
  const pct = delta !== null && start !== undefined ? heroPct(delta, start) : null;
  const records = decomposed?.records ?? [];

  return (
    <>
      <ChangeHero
        title={hero.title}
        titleTestId="week-title"
        range={hero.kind === "recent" ? hero.range : undefined}
        rangeTestId="week-range"
        delta={delta}
        pct={pct}
        start={start}
        end={delta !== null ? end : undefined}
        replaced={replaced}
        message={hero.kind === "insufficient"
          ? <span data-testid="week-insufficient">{WEEK_INSUFFICIENT_MESSAGE}</span>
          : hero.kind === "empty" ? <span data-testid="week-empty">{WEEK_EMPTY_MESSAGE}</span> : undefined}
        note={hero.kind === "insufficient" ? "기록이 쌓이면 원인을 나눠 보여드려요" : undefined}
        contentKey="week"
      />
      {mapped && !replaced && (
        <CauseBlock
          scope="week"
          mapped={mapped}
          estimatedLabel="추정"
          footer={records.length > 0 ? (
            <div className="flex flex-wrap items-start justify-between gap-x-3 border-t border-border dark:border-border/40 pt-1">
              {records.length > 0 && <div data-testid="week-records" className="min-w-0 flex-1 has-[[aria-expanded=true]]:basis-full"><AttributionRecordList records={records} /></div>}
            </div>
          ) : undefined}
        />
      )}
      {hero.kind !== "empty" && weekBars.length > 0 && (
        <PeriodBars
          period="week"
          title="주별 기록"
          hint={WEEK_BARS_HINT}
          legendTail="7일 단위"
          bars={weekBars}
          selectedId={weekSel ?? weekBars[weekBars.length - 1].id}
          onSelect={setWeekSel}
        />
      )}
    </>
  );
}

