"use client";

import { foldMotion } from "@/lib/fold-motion";
import { MARKET_COMPARE_ENABLED } from "@/config/market-compare";
import { useState, useEffect, useMemo, useRef } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useAssetData } from "@/contexts/asset-data-context";
import { formatShortCurrency, formatShortCurrencyDecimal, formatNarrowKRW, formatPriceByMode } from "@/lib/number-utils";
import { readDailySnapshots, readMonthlySnapshots } from "@/lib/asset/snapshot-storage";
import { readExchangeHistory } from "@/lib/finance/profit-utils";
import { formatAttributionDate, CAUSE_DISPLAY_MIN, type AttributionDisplayItem, type AttributionRecord } from "@/lib/report/asset-report";
import { ASSET_THEME, MAIN_PALETTE, getProfitLossColor, pickDonutLabelColor } from "@/config/theme";
import { realEstateTypes } from "@/config/asset-options";
import { PieChart, Pie, Cell, ResponsiveContainer, Sector } from "recharts";
import { DailyAssetSnapshot, SnapshotGrade } from "@/types/asset";
import { AttributionRecordList } from "../attribution-records";
import { PriceAsOfLine, homePriceAsOf, usePriceAsOfLine } from "../price-asof-line";
import type { PriceAsOfLineValue } from "@/lib/finance/price-freshness";
import { InlineSelector } from "../../layout/ui/inline-selector";
import { useNickname } from "@/hooks/use-nickname";
import { HomeTipBox } from "./home-tip-box";
import { HomeStoryLine } from "../detail/story/story-entry";
import { isTrialMode } from "@/lib/trial/trial-mode";
import { track } from "@/lib/analytics/ga";
import { useAssetNavigation } from "../../layout/navigation/navigation-context";
import { ChevronRight, ChevronDown, ChevronUp, Trophy } from "lucide-react";
import { tierLabel } from "@/lib/report/asset-grade";
import { TIER_STYLE } from "../activity/asset-report-view";
import { WaveGap, periodBarsFloor, formatAxisFloor } from "../activity/period-bars";
import { computeAttributionView, weekToday } from "../activity/week-attribution";
import { resetReportTab } from "../activity/report-tab";
import { useDividendTxIds } from "@/hooks/use-cash-tx-tags";
import type { ReactNode } from "react";
import { displayShareWidths, MIN_DONUT_PCT } from "@/lib/report/min-share";
import { hasHeldItems, hasReplacedSince } from "@/lib/asset/asset-storage";
import { pickTopCause, weekTrendDisplay, weekTrendTitle } from "@/lib/report/home-today";
import { CountUp } from "@/components/ui/count-up";
import { formatHeroDelta, formatHeroPct, heroCauseTexts, heroPct } from "@/lib/report/hero-cause-display";
import { marketLineState, type MarketLineState } from "@/lib/finance/market-compare";
import { CauseMarketSegment, MarketLine, causeMarketText, useMarketEntryValue, type MarketEntryValue } from "../activity/market-entry-line";
import { useLatestAssetGrade } from "@/hooks/use-latest-asset-grade";
import { useQuery } from "@tanstack/react-query";
import { SKELETON_FILL } from "@/components/ui/skeleton";
import { fetchProfitRef, readCompleteProfitCache } from "@/lib/finance/profit-utils";
import { InstallNudge } from "../../pwa/install-nudge";
import {
  buildMyStockRows, myStockAriaLabel, myStockLineState, myStockQueryKey, myStockTickerList, pickMyStockToday,
  type MyStockLineState, type MyStockPick,
} from "@/lib/finance/my-stock-today";

const LIABILITY_COLORS = { loans: MAIN_PALETTE[1], tenant: MAIN_PALETTE[2] } as const;
export { LIABILITY_COLORS };

function assignColors(items: { value: number }[]): string[] {
  if (items.length === 0) return [];
  const maxIdx = items.reduce((mi, it, i) => (it.value > items[mi].value ? i : mi), 0);
  let si = 0;
  return items.map((_, i) => (i === maxIdx ? MAIN_PALETTE[0] : MAIN_PALETTE[3 + (si++) % 7]));
}

export function SectionBar({ items, total }: { items: { key: string; label: string; value: number; color: string }[]; total: number }) {
  if (items.length === 0 || total <= 0) return null;
  return (
    <div className="space-y-1.5">
      <div className="flex h-5 w-full rounded-full overflow-hidden gap-px">
        {items.map(({ key, label, value, color }, idx) => {
          const pct = (value / total) * 100;
          return (
            <div key={key} className="flex items-center justify-center overflow-hidden" style={{ width: `${displayShareWidths(items.map((b) => b.value), { total })[idx]}%`, backgroundColor: color }} title={`${label}: ${pct.toFixed(1)}%`}>
              {/* 바 내부 % 텍스트 제거 — 밝은 배경 위 흰글씨 저대비 방지. %는 아래 범례에서 크게 표기 */}
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {items.map(({ key, label, value, color }) => {
          const pct = (value / total) * 100;
          return (
            <div key={key} className="flex items-center gap-1">
              <span className="size-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: color }} />
              <span className="text-sm font-medium text-muted-foreground">{label}</span>
              <span className="text-sm font-semibold text-foreground">{formatShortCurrency(value)}</span>
              <span className="text-sm font-bold text-primary">({pct.toFixed(1)}%)</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export type TreemapItem = { key: string; name: string; value: number; color: string; pct: number };

const RADIAN = Math.PI / 180;

/** 라벨 상자(이름 글자수 기준)가 조각 안에 들어가는 최소 비율(%) — 3자 9 / 4자 11 / 5자 13 */
export const DONUT_LABEL_MIN_PCT = (name: string) => 9 + Math.max(0, name.length - 3) * 2;

// legacy(웰컴 미리보기, screenshotMode)는 기존 3줄 라벨을 그대로 유지한다. 홈은 이름+% 2줄, 조각색별 글자색.
// fitMin(웰컴 범례 켬, 5.197 R1): legacy 3줄 라벨도 홈과 같은 DONUT_LABEL_MIN_PCT 미만이면 숨김(조각 밖 넘침 방지 — 이름·값은 범례가 맡는다)
export function DonutLabel({ cx, cy, midAngle, innerRadius, outerRadius, name, pct, value, activeTab, itemKey, maskFn, legacy = false, fitMin = false, color }: {
  cx: number; cy: number; midAngle: number; innerRadius: number; outerRadius: number;
  name: string; pct: number; value: number; activeTab?: string; itemKey?: string;
  maskFn?: (v: number) => string; legacy?: boolean; fitMin?: boolean; color?: string;
}) {
  const fmt = maskFn ?? formatShortCurrency;
  if (legacy && !fitMin ? pct < 5 : pct < DONUT_LABEL_MIN_PCT(name)) return null;
  if (activeTab && activeTab !== "all" && itemKey !== activeTab) return null;
  const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
  const x = cx + radius * Math.cos(-midAngle * RADIAN);
  const y = cy + radius * Math.sin(-midAngle * RADIAN);
  if (!legacy) {
    const fill = pickDonutLabelColor(color ?? "#000000");
    return (
      <text x={x} y={y} textAnchor="middle" dominantBaseline="middle" style={{ pointerEvents: "none" }} data-testid={`donut-label-${itemKey}`}>
        <tspan x={x} dy="-7" fontSize={11} fontWeight={700} fill={fill}>{name}</tspan>
        <tspan x={x} dy="22" fontSize={13} fontWeight={700} fill={fill} style={{ fontVariantNumeric: "tabular-nums" }}>{pct.toFixed(1)}%</tspan>
      </text>
    );
  }
  return (
    <text x={x} y={y} textAnchor="middle" dominantBaseline="middle" style={{ pointerEvents: "none" }}>
      <tspan x={x - 1} dy="-16" fontSize={11} fontWeight={700} fill="white">{name}</tspan>
      <tspan x={x} dy="16" fontSize={13} fontWeight={700} fill="rgba(255, 255, 255, 1)">{fmt(value)}</tspan>
      <tspan x={x + 3} dy="16" fontSize={13} fontWeight={700} fill="rgba(255, 255, 255, 0.85)">{pct.toFixed(1)}%</tspan>
    </text>
  );
}

export function AssetDonutChart({ items, netAsset, activeTab, onSegmentClick, screenshotMode = false, showLegend = false, maskFn, stagger, onShowAll }: {
  items: TreemapItem[];
  netAsset: number;
  activeTab?: string;
  onSegmentClick?: (key: string) => void;
  /** 홈만 — 가운데 순자산을 누르면 전체로(#518). 없으면 DOM 변화 0 */
  onShowAll?: () => void;
  screenshotMode?: boolean;
  /** screenshotMode 범례 3줄 표시(웰컴 미리보기 전용, 5.197 R1) — 켜면 조각 라벨은 DONUT_LABEL_MIN_PCT 기준. 기본 false = 기존 그대로 */
  showLegend?: boolean;
  maskFn?: (v: number) => string;
  /** 홈 stagger 순서(#517) — 없으면 클래스·스타일 추가 0 */
  stagger?: number;
}) {
  const fmt = maskFn ?? formatShortCurrency;
  if (items.length === 0) return null;
  // 홈은 투명 카드 위라 조각 경계를 배경색으로, 웰컴 미리보기(screenshotMode)는 기존 card 색 유지
  const sliceStroke = screenshotMode ? "var(--card)" : "var(--background)";
  // 각도만 최소 비중 보장(항목 5개 이하, #148) — 라벨·중앙·범례 숫자와 라벨 표시 기준(DONUT_LABEL_MIN_PCT)은 실제 값 그대로
  const widths = displayShareWidths(items.map((it) => it.value), { minPct: MIN_DONUT_PCT });
  const shownItems = items.map((it, i) => ({ ...it, shown: widths[i] })).filter((it) => it.shown > 0);
  return (
    <div className={stagger ? "space-y-3 stagger-in" : "space-y-3"} style={stagger ? ({ "--i": stagger } as React.CSSProperties) : undefined} data-testid={screenshotMode ? undefined : "home-donut"}>
      {(() => {
        const chart = (
        <ResponsiveContainer width="100%" height={screenshotMode ? 220 : 260} className={`[&_*]:outline-none [&_path]:outline-none ${screenshotMode ? "" : "sm:!h-[360px]"}`} style={screenshotMode ? { pointerEvents: "none" } : undefined}>
          <PieChart style={{ outline: "none" }}>
            <Pie
              data={shownItems}
              dataKey="shown"
              nameKey="name"
              innerRadius={screenshotMode ? 45 : 55}
              outerRadius={screenshotMode ? 110 : 130}
              strokeWidth={2}
              stroke={sliceStroke}
              labelLine={false}
              label={({ key, ...props }) => <DonutLabel key={key} itemKey={key} activeTab={activeTab} maskFn={maskFn} legacy={screenshotMode} fitMin={showLegend} color={items.find((it) => it.key === key)?.color} {...props} value={items.find((it) => it.key === key)?.value ?? props.value} />}
              onClick={(data) => { if (!screenshotMode && data?.key && onSegmentClick) onSegmentClick(data.key as string); }}
              style={{ cursor: screenshotMode ? "default" : "pointer", outline: "none" }}
              rootTabIndex={-1}
              isAnimationActive={false}
              activeShape={(props: React.ComponentProps<typeof Sector>) => <Sector {...props} outerRadius={screenshotMode ? 110 : 130} strokeWidth={0} stroke="none" />}
            >
              {shownItems.map((item, i) => {
                const isAll = !activeTab || activeTab === "all";
                const isActive = item.key === activeTab;
                return (
                  <Cell
                    key={i}
                    fill={item.color}
                    stroke={sliceStroke}
                    strokeWidth={2}
                    tabIndex={-1}
                    style={{
                      opacity: isAll || isActive ? 1 : 0.1,
                      // 홈은 선택 시 밝기 필터 없음(라벨 대비·배경색 경계 보존), 웰컴(screenshotMode)만 기존 유지
                      filter: isActive && screenshotMode ? "brightness(1.15)" : undefined,
                      transition: "opacity 0.2s, filter 0.2s",
                      cursor: screenshotMode ? "default" : "pointer",
                      outline: "none",
                    }}
                  />
                );
              })}
            </Pie>
            {(() => {
              const isAll = !activeTab || activeTab === "all";
              const active = isAll ? null : items.find((it) => it.key === activeTab);
              return (
                <text x="50%" y="50%" textAnchor="middle" dominantBaseline="middle">
                  {active ? (
                    <>
                      <tspan x="50%" dy="-18" fontSize={12} fontWeight={700} fill="var(--muted-foreground)">{active.name}</tspan>
                      <tspan x="50%" dy="24" fontSize={18} fontWeight={700} fill="var(--foreground)">{fmt(active.value)}</tspan>
                      <tspan x="50%" dy="20" fontSize={14} fontWeight={600} fill="var(--muted-foreground)">{active.pct.toFixed(1)}%</tspan>
                    </>
                  ) : (
                    <>
                      <tspan x="50%" dy="-12" fontSize={12} fill="var(--muted-foreground)">순자산</tspan>
                      <tspan x="50%" dy="26" fontSize={18} fontWeight={700} fill={screenshotMode ? ASSET_THEME.importantHex : undefined} className={screenshotMode ? undefined : "fill-orange-700 dark:fill-orange-400"}>{fmt(netAsset)}</tspan>
                    </>
                  )}
                </text>
              );
            })()}
          </PieChart>
        </ResponsiveContainer>
        );
        if (!onShowAll || screenshotMode) return chart;
        const isAll = !activeTab || activeTab === "all";
        return (
          <div className="relative">
            {chart}
            {/* 가운데 순자산 = '전체 보기' 버튼(#518). 이미 전체면 무동작, 눌림은 면만(금액 scale 없음, tap-row) */}
            <button
              type="button"
              data-testid="donut-center-all"
              aria-label="전체 보기"
              aria-disabled={isAll || undefined}
              onClick={() => { if (isAll) return; onShowAll(); }}
              className="tap-row absolute left-1/2 top-1/2 min-h-10 min-w-10 h-20 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            />
          </div>
        );
      })()}
      {/* 범례 */}
      <div data-testid={showLegend ? "preview-donut-legend" : undefined} className={`grid gap-x-2 ${screenshotMode ? `${showLegend ? "" : "hidden "}gap-y-0.5 grid-cols-1 pointer-events-none` : "gap-y-0 grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2"}`}>
        {items.map(({ key, name, value, color, pct }) => {
          const isAll = !activeTab || activeTab === "all";
          const isActive = key === activeTab;
          if (screenshotMode) {
            return (
              <div
                key={name}
                className={`flex items-center gap-1 min-w-0 rounded-md transition-opacity px-1.5 py-2 cursor-pointer`}
                style={{ opacity: isAll || isActive ? 1 : 0.35 }}
                onClick={() => { if (!screenshotMode && onSegmentClick) onSegmentClick(key); }}
              >
                <span className={`rounded-full flex-shrink-0 size-2.5`} style={{ backgroundColor: color }} />
                <span className={`text-foreground truncate text-sm`}>{name}</span>
                <span className={`ml-auto text-sm ${showLegend ? "tabular-nums " : ""}${key === 'liability' ? ASSET_THEME.liability : ASSET_THEME.text.default}`}>{fmt(value)}</span>
                <span className="font-bold text-sm text-foreground tabular-nums">({pct.toFixed(1)}%)</span>
              </div>
            );
          }
          // 홈: 금액·% 열 정렬(tabular-nums, % 고정폭), 행 높이 40px(상하 gap 0으로 카드 높이 유지). % 글자는 foreground — 식별은 점이 맡는다(5.192 C3, §1.3)
          return (
            <div
              key={name}
              data-testid={`donut-legend-row-${key}`}
              className="flex items-center gap-2 min-w-0 min-h-10 rounded-md transition-opacity px-1.5 cursor-pointer"
              style={{ opacity: isAll || isActive ? 1 : 0.35 }}
              onClick={() => { if (onSegmentClick) onSegmentClick(key); }}
            >
              <span className="rounded-full flex-shrink-0 size-2.5" style={{ backgroundColor: color }} />
              <span className="text-foreground truncate text-sm min-w-0 whitespace-nowrap">{name}</span>
              <span data-testid={`donut-legend-amount-${key}`} className={`ml-auto text-sm tabular-nums whitespace-nowrap ${key === 'liability' ? ASSET_THEME.liability : ASSET_THEME.text.default}`}>{fmt(value)}</span>
              <span data-testid={`donut-legend-pct-${key}`} className="w-[4.5rem] shrink-0 text-right font-bold text-sm tabular-nums text-foreground">({pct.toFixed(1)}%)</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export type MyStockLineValue = { state: MyStockLineState; pick: MyStockPick | null; onOpen: () => void };

// 홈 '내 종목 오늘' 줄(#246) — 카드 아래 끝에 붙는 40px 히트(래퍼 -mx-4 -mb-4), 글줄 상자 20px 고정(h-10 − pt-1 − pb-4).
// off로 시작하면 DOM 0(줄 없는 홈 diff 0). 한 번 자리를 잡은 뒤 off가 되면 같은 노드가 위로만 접힌다(grid-rows·margin 200ms)
function MyStockLine({ value, underFold }: { value: MyStockLineValue; underFold: boolean }) {
  const { state, pick, onOpen } = value;
  const [mounted, setMounted] = useState(state !== "off");
  if (state !== "off" && !mounted) setMounted(true);
  if (!mounted) return null;
  const on = state === "on" && !!pick;
  const shown = state !== "off";
  return (
    <div
      data-testid="home-my-stock-slot"
      data-state={state}
      data-screenshot-hide
      inert={!on}
      aria-hidden={on ? undefined : true}
      className={`-mx-4 grid motion-safe:transition-[grid-template-rows,opacity,margin] ${foldMotion(shown)} ${shown ? `${underFold ? "mt-0" : "mt-2.5"} -mb-4 grid-rows-[1fr] opacity-100` : "mt-0 mb-0 grid-rows-[0fr] opacity-0"}`}
    >
      <div className="min-h-0 overflow-hidden">
        <button
          type="button"
          data-testid="home-my-stock"
          aria-label={on ? myStockAriaLabel(pick) : undefined}
          onClick={on ? onOpen : undefined}
          className="tap-row flex h-10 w-full items-center gap-1.5 whitespace-nowrap rounded-b-lg px-4 pt-1 pb-4 text-left text-sm text-muted-foreground hover:text-foreground active:text-foreground motion-safe:transition-colors motion-safe:duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
        >
          {on ? (
            <>
              <span className="min-w-0 truncate text-foreground">{pick.name}</span>
              <span className="shrink-0">{pick.label}</span>
              <span data-testid="home-my-stock-rate" data-sign={pick.sign} className={`shrink-0 font-semibold tabular-nums ${getProfitLossColor(pick.sign === "up" ? 1 : -1)}`}>{pick.rateText}</span>
              {/* 꼬리 칸 — 남은 폭에 `외 N종목`이 안 들어가면 둘째 줄로 넘겨 잘라 쉐브론만 남긴다(꼬리 먼저 숨김 → 그다음 이름 말줄임, JS 측정 0) */}
              <span className="-ml-1 flex h-5 min-w-4 flex-1 flex-row-reverse flex-wrap content-start justify-end overflow-hidden">
                <ChevronRight aria-hidden className="my-0.5 size-4 shrink-0" />
                {pick.more > 0 && (
                  <span data-testid="home-my-stock-more" className="shrink-0 pr-0.5 leading-5"><span aria-hidden className="ml-1 mr-1.5 opacity-60">·</span>외 {pick.more}종목</span>
                )}
              </span>
            </>
          ) : (
            <span aria-hidden className={`inline-block h-4 w-44 rounded ${SKELETON_FILL}`} />
          )}
        </button>
      </div>
    </div>
  );
}

// 홈 '내 종목 오늘' 조회(#246) — 상세·주식과 같은 queryKey의 useQuery 1개만. 상세·주식 데이터 훅·조회 취소 effect는 달지 않는다
// (요청 +1 경합 원인). 캐시 적중이면 initialData로 첫 렌더에 결과(자리 잡기 0). 조회 조건: 주식 있음·첫 저장 당일 아님
function useMyStockToday(hasHeaderChange: boolean, onOpen: () => void): MyStockLineValue {
  const { assetData, exchangeRates } = useAssetData();
  const tickerList = useMemo(() => myStockTickerList(assetData.stocks), [assetData.stocks]);
  const enabled = hasHeaderChange && tickerList.length > 0;
  const { data: refData, isFetching } = useQuery({
    queryKey: myStockQueryKey(tickerList),
    queryFn: ({ signal }) => fetchProfitRef(tickerList, "daily", { signal, caller: "home:my-stock", basis: "kstAccessDay" }),
    staleTime: 5 * 60 * 1000,
    enabled,
    initialData: () => readCompleteProfitCache(tickerList, "daily", "kstAccessDay") ?? undefined,
  });
  const pick = enabled && refData ? pickMyStockToday(buildMyStockRows(assetData.stocks, refData, exchangeRates)) : null;
  const state = myStockLineState({ hasHeaderChange, hasTickerStock: tickerList.length > 0, fetching: enabled && isFetching && !refData, picked: pick });
  return { state, pick, onOpen };
}

/** 금융 1종(주식 또는 암호화폐)만 있고 현금·대출·부동산·보증금·실물이 모두 없을 때 그 종류 — 홈 필터 대신 구성 사실 1줄(#250). 아니면 null */
export function netWorthComposeKind(
  s: { stockValue: number; cryptoValue: number; realEstateValue: number; tenantDepositTotal: number; physicalValue: number },
  a: { cash: readonly unknown[]; loans: readonly unknown[] },
): "stocks" | "crypto" | null {
  if (a.cash.length > 0 || a.loans.length > 0) return null;
  if (s.realEstateValue !== 0 || s.tenantDepositTotal !== 0 || s.physicalValue !== 0) return null;
  if (s.stockValue > 0 && s.cryptoValue <= 0) return "stocks";
  if (s.cryptoValue > 0 && s.stockValue <= 0) return "crypto";
  return null;
}

const COMPOSE_BTN = "relative rounded-sm px-0.5 text-sm leading-5 font-medium whitespace-nowrap text-brand dark:text-indigo-300 hover:text-brand/80 dark:hover:text-indigo-200 tap tap-btn motion-safe:duration-150 after:absolute after:content-[''] after:-inset-x-2 after:-top-1.5 after:-bottom-3.5";

/** 홈 필터 자리 블록(#250) — 순자산이 금융 1종만 더한 값이라는 사실 + 허브와 같은 추가 시트 진입 */
export function HomeCompose({ kind }: { kind: "stocks" | "crypto" }) {
  const open = (category: "cash" | "loan") => {
    track("feature_use", { category: category === "cash" ? "home_compose_cash" : "home_compose_loan" });
    window.dispatchEvent(new CustomEvent("open-add-asset-sheet", { detail: { category } }));
  };
  return (
    <div data-testid="home-compose" data-kind={kind} data-screenshot-hide className="-mt-1 flex flex-col items-center text-center">
      <p data-testid="home-compose-text" className="text-sm leading-5 text-muted-foreground break-keep text-balance">
        지금 순자산은 {kind === "stocks" ? "주식" : "암호화폐"}만 더한 값이에요
      </p>
      <div className="flex h-5 items-center justify-center">
        <button type="button" data-testid="home-compose-cash" className={COMPOSE_BTN} onClick={() => open("cash")}>현금 추가하기</button>
        <span aria-hidden className="mx-2 text-sm text-muted-foreground/60">·</span>
        <button type="button" data-testid="home-compose-loan" className={COMPOSE_BTN} onClick={() => open("loan")}>대출 추가하기</button>
      </div>
    </div>
  );
}

export function NetAssetSummaryBox({
  netAsset,
  totalAsset,
  totalLiability,
  nickname,
  change: changeProp,
  treemapData,
  activeTab = "all",
  onSegmentClick,
  onShowAll,
  screenshotMode = false,
  grade,
  onGradeClick,
  market,
  marketLine = "off",
  onMarketOpen,
  myStock,
  priceAsOf,
  staggerIn,
  countUpNet,
  countUpSeq,
  composeSlot,
  nudgeSlot,
  showLegend = false,
}: {
  netAsset: number;
  totalAsset?: number;
  totalLiability?: number;
  nickname?: string;
  change?: HeaderChange | null;
  treemapData: TreemapItem[];
  activeTab?: string;
  onSegmentClick?: (key: string) => void;
  /** 도넛 가운데 순자산(button)을 누르면 '전체'로 — 홈만 넘긴다(#518: 메뉴 UI를 지운 대신 복귀 경로) */
  onShowAll?: () => void;
  /** 필터 칸이 없을 때 그 자리에 그릴 블록(#250 홈 전용 — 웰컴·인증카드는 넘기지 않아 diff 0) */
  composeSlot?: ReactNode;
  /** Hero 상자 바로 아래에 겹쳐 띄울 설치 안내 카드(#418 홈 전용 — 웰컴·인증카드는 넘기지 않아 diff 0) */
  nudgeSlot?: ReactNode;
  screenshotMode?: boolean;
  /** 도넛 범례 표시(웰컴 미리보기만 true, 5.197 R1) — 인증카드·홈은 넘기지 않아 diff 0 */
  showLegend?: boolean;
  /** 자산 성적표 최신 등급(성적표 화면 방문 시 기록됨) — 있으면 우상단에 미니 트로피 배지 노출 */
  grade?: SnapshotGrade | null;
  onGradeClick?: () => void;
  /** 지수 종가 줄(4.90) — 홈 Dashboard가 판정(marketLineState)해 넘긴다. 캡처·웰컴 미리보기는 넘기지 않는다 */
  market?: MarketEntryValue;
  marketLine?: MarketLineState;
  onMarketOpen?: () => void;
  /** 내 종목 오늘 줄(#246) — 홈 Dashboard만 넘긴다. 인증카드·웰컴 미리보기는 넘기지 않아 DOM 0 */
  myStock?: MyStockLineValue;
  /** '언제 시세' 각주 줄(#309) — 홈 Dashboard만 넘긴다. 인증카드·웰컴 미리보기는 넘기지 않아 DOM 0 */
  priceAsOf?: PriceAsOfLineValue | null;
  /** 홈 첫 진입 stagger(#517) — 분포 블록(세그먼트·도넛·범례)만 순차 진입, 히어로는 즉시. 웰컴·인증카드는 넘기지 않아 diff 0 */
  staggerIn?: boolean;
  /** 순자산 카운트업(5.271 #603) — 홈 첫 진입 1회만 true. 시작값 = 변동 줄과 같은 기준(netAsset − deltaNet). 웰컴·인증카드는 넘기지 않아 diff 0 */
  countUpNet?: boolean;
  /** 시세 사슬 완료 횟수(`priceSyncSeq`) — 증가할 때마다 대기 중인 굴림을 즉시 flush(5.272 #607 R2) */
  countUpSeq?: number;
}) {
  // Hero·총액은 전액 표기(formatPriceByMode) — 도넛 라벨·범례·막대는 폭 제약상 축약 유지
  const hasRightSide = totalAsset !== undefined && totalLiability !== undefined;
  // 보류 중(#534 M2)·구간 안에 복원/불러오기로 통째로 바꿈(#542): 순자산만 남기고 증감·원인 줄 숨김(C220)
  // 홈 순자산 굴림(5.272 #607 R1~R10): 마운트는 저장값 정적, 값이 바뀌면 대기 → flush(사슬 완료 | 1.2s 무변화 | 4s) 때 현재 표시값→최신값 1회.
  // 변동 줄·도넛 중앙은 굴림이 끝나는 시점에 함께 확정(대기·굴림 중에는 직전 확정 기준 유지 — 3값 같은 기준)
  const heroRef = useRef<HTMLDivElement>(null);
  const rollOn = !!countUpNet && !screenshotMode;
  const [offscreen, setOffscreen] = useState(false);
  useEffect(() => {
    if (!rollOn || typeof IntersectionObserver === "undefined" || !heroRef.current) return;
    const io = new IntersectionObserver((es) => { for (const e of es) setOffscreen(!e.isIntersecting); });
    io.observe(heroRef.current);
    return () => io.disconnect();
  }, [rollOn]);
  const [committed, setCommitted] = useState({ net: netAsset, change: changeProp });
  const latestChange = useRef(changeProp);
  latestChange.current = changeProp;
  const flushChange = useRef(changeProp);
  const [rolling, setRolling] = useState(false);
  const onFlush = () => { flushChange.current = latestChange.current; };
  const onCommit = (net: number, how: "rolled" | "instant" | "same") => setCommitted({ net, change: how === "rolled" ? flushChange.current : latestChange.current });
  // 값은 같고 변동 문구만 바뀐 경우(대기·굴림 없음) 보조 값을 따라 맞춘다
  useEffect(() => {
    if (rollOn && !rolling && Math.round(committed.net) === Math.round(netAsset) && committed.change !== changeProp) setCommitted({ net: committed.net, change: changeProp });
  }, [rollOn, rolling, committed, netAsset, changeProp]);
  const changeSrc = rollOn ? committed.change : changeProp;
  const change = hasHeldItems() || changeSrc?.replaced ? null : changeSrc;
  const [causeOpen, setCauseOpen] = useState(false);
  // 순자산 굴림 중에는 변동 줄을 숨겼다가(레이아웃 유지) 끝나면 180ms로 따라 나타낸다(5.271 #603). 굴림이 없으면 처음부터 보인다
  const hasCause = !!change && !change.negligible && (!!change.sentence || change.estimated);
  // 가장 큰 원인 1줄(4.90 B) — 원인이 있으면 쉐브론 대신 이 줄이 펼침 입구. 원인 0개(예측만)는 현행 쉐브론 유지
  const top = hasCause && change ? pickTopCause(change.causes) : null;
  // 원인 행 글자는 Hero 증감(만원 버림)에 맞춰 배분한 값(#304) — 행 표시 합 = Hero, 원인 1개면 같은 글자. 색은 원 단위 c.amount 기준 유지
  const causeTexts = hasCause && change ? heroCauseTexts(change.causes.map((c) => c.amount), change.deltaNet) : [];
  const topText = top && change ? causeTexts[change.causes.indexOf(top)] : "";
  const showLine = !!top && !screenshotMode;
  // 보조 줄 지수 구간(5.105) — 라벨 `전일 대비`+지수 on일 때만. 기간이 다른 1일 지수를 나란히 두지 않는다
  const marketOn = !!market && marketLine !== "off";
  const inlineMarket = showLine && marketOn && change?.label === "전일 대비" && market ? market : null;
  const open = causeOpen || screenshotMode;
  const panelRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLButtonElement>(null);
  const focusTo = useRef<"panel" | "line" | null>(null);
  // 열 때만 home_cause_open 1건(닫을 때 제외) — B 줄·쉐브론 두 입구가 이 핸들러 1개를 공유
  const toggleCause = () => {
    if (!causeOpen) track("feature_use", { category: "home_cause_open" });
    setCauseOpen((v) => !v);
  };
  // 펼침 직후 포커스 = 패널, 접힘 직후(포커스가 패널 안이었을 때만) = B 줄(preventScroll)
  useEffect(() => {
    if (focusTo.current === "panel") panelRef.current?.focus({ preventScroll: true });
    else if (focusTo.current === "line") lineRef.current?.focus({ preventScroll: true });
    focusTo.current = null;
  }, [causeOpen]);

  return (
    <div className="space-y-4">
      <div ref={heroRef} className={`relative flex flex-col rounded-lg ${ASSET_THEME.primary.bgLight} px-4 py-4`}>
        {/* 상단 좌측 2px 단색 막대(다크 한정, 장식) — 파랑 60·하늘 25·노랑 15. 금액 줄과 분리된 면, 빨강 없음 */}
        <div data-testid="hero-accent-bar" aria-hidden="true" className="pointer-events-none absolute top-0 left-4 hidden h-0.5 w-10 overflow-hidden rounded-full dark:flex">
          <span className="h-full w-[60%] bg-[var(--accent-blue)]" />
          <span className="h-full w-[25%] bg-[var(--accent-sky)]" />
          <span className="h-full w-[15%] bg-[var(--accent-yellow)]" />
        </div>
        {/* 자산 성적표 미니 배지 — 성적표 화면이 기록해둔 최신 등급(재계산 없음)을 트로피+점수로
            압축 노출. hasRightSide(총자산/총부채 컬럼)와 자리가 겹치므로 그때는 생략(방어). */}
        {grade && !hasRightSide && onGradeClick && (
          <button
            type="button"
            onClick={onGradeClick}
            aria-label={`자산 성적표 보기 — ${tierLabel(grade.tier)} ${grade.overall}점`}
            className="tap tap-ctl absolute top-2 right-2 p-2 inline-flex items-center gap-1 sm:gap-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
          >
            <Trophy className={`size-4 sm:size-5 lg:size-6 ${TIER_STYLE[grade.tier].color} ${TIER_STYLE[grade.tier].shadow}`} strokeWidth={2} />
            <span className="text-sm md:text-base font-bold tabular-nums text-foreground">{grade.overall}</span>
          </button>
        )}
        <div className={hasRightSide ? "flex items-center justify-between" : ""}>
        <div>
          <div className="flex items-center gap-1.5">
            {nickname && (
              <span className={`text-sm font-semibold ${ASSET_THEME.primary.text}`}>{nickname}</span>
            )}
            <p className={`text-sm font-semibold ${ASSET_THEME.text.muted}`}>순자산</p>
          </div>

          <div className="mt-1">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <p className={`text-2xl md:text-3xl font-bold tabular-nums break-all leading-tight ${ASSET_THEME.importantText}`}>
                <CountUp value={netAsset} enabled={rollOn} instant={offscreen} defKey={activeTab} flushSeq={countUpSeq} onRolling={setRolling} onFlush={onFlush} onCommit={onCommit} playKey="home:net" format={formatPriceByMode} />
              </p>
              {change && change.negligible && (
                // 만원 미만 변동은 원 단위 금액·"+0만원" 원인이 깨져 보여, 정합되게 "변동 없음"으로 대체
                <span className="text-sm font-medium text-muted-foreground">{change.label} 변동 없음</span>
              )}
              {change && !change.negligible && (
                // 금액·%는 각각 한 덩어리(금액·단위 분리 방지), 좁은 폭에선 flex-wrap으로 %·라벨이 다음 행(#4.36)
                <span className={`inline-flex flex-wrap gap-y-0.5 items-center text-base font-bold tabular-nums ${getProfitLossColor(change.deltaNet)}${rollOn ? ` motion-safe:transition-opacity motion-safe:duration-[180ms] ${rolling ? "opacity-0" : "opacity-100"}` : ""}`}>
                  <span className="whitespace-nowrap">{formatHeroDelta(change.deltaNet)}</span>
                  {change.pct !== null && <span className="text-sm font-bold ml-1 whitespace-nowrap">({formatHeroPct(change.pct)})</span>}
                  {/* 라벨·쉐브론은 한 덩어리 — 쉐브론만 다음 줄에 떨어지지 않게(#4.36 ui-review R1) */}
                  <span className="inline-flex items-center ml-1.5">
                  <span className="text-sm font-medium text-muted-foreground break-keep">{change.label}</span>
                  {change.estimated && (
                    <span data-testid="home-cause-estimated" className="ml-1.5 shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">추정</span>
                  )}
                  {/* 원인 문구는 기본 접힘 — 헤더에 상시 노출하면 숫자보다 문장이 시선을 끈다 */}
                  {hasCause && !screenshotMode && !showLine && (
                    <button
                      type="button"
                      onClick={toggleCause}
                      aria-expanded={causeOpen}
                      aria-label="변동 원인 보기"
                      className="tap tap-icon ml-1 -my-2 p-2 text-muted-foreground hover:text-foreground"
                    >
                      <ChevronDown className={`size-3.5 tap-chev ${causeOpen ? "rotate-180" : ""}`} />
                    </button>
                  )}
                  </span>
                </span>
              )}
            </div>
          </div>
        </div>
        {hasRightSide && (
          <div className="text-right space-y-1.5 shrink-0">
            <div className="text-sm">
              <span className={ASSET_THEME.distributionCard.muted}>총 자산 </span>
              <span className={`font-bold ${ASSET_THEME.text.default}`}>{formatShortCurrency(totalAsset)}</span>
            </div>
            <div className="text-sm">
              <span className={ASSET_THEME.distributionCard.muted}>총 부채 </span>
              <span className={`font-bold ${ASSET_THEME.liability}`}>{formatShortCurrency(totalLiability)}</span>
            </div>
          </div>
        )}
        </div>
        {change && hasCause && (
          <div className="mt-1 w-full">
              <>
                {showLine && top && (
                  // B 가장 큰 원인 1줄 — 항상 마운트, 열리면 줄이 접히고 같은 자리에 목록이 열린다(같은 값 두 번 노출 0).
                  // 접힌 쪽은 inert(포커스·읽기 제외)로 숨긴다 — visibility 전환을 쓰면 열린 직후 프레임에 포커스가 안 들어간다
                  // 히트 40px(py-2.5)는 음수 마진으로 레이아웃 높이 20px 유지, 접힘 상태에서는 마진도 함께 전환(변동 줄과 간격 8px). 좌우 히트 확장(after:-inset-x-4)을 위해 x축은 클리핑하지 않는다
                  <div
                    inert={open}
                    className={`grid motion-safe:transition-[grid-template-rows,opacity,margin] ${foldMotion(!open)} ${open ? "grid-rows-[0fr] opacity-0" : "-mt-2.5 -mb-2.5 grid-rows-[1fr] opacity-100"}`}
                  >
                    <div className="min-h-0 overflow-y-clip">
                      <button
                        ref={lineRef}
                        type="button"
                        data-testid="home-cause-line"
                        data-cause-key={top.key}
                        aria-expanded={open}
                        aria-controls="home-cause-panel"
                        aria-label={`변동 원인 펼치기, ${top.label} ${topText}${change.causes.length > 1 ? ` 외 ${change.causes.length - 1}개` : ""}${inlineMarket?.ready && inlineMarket.values[0] ? `, ${causeMarketText(inlineMarket.values[0])}` : ""}`}
                        onClick={() => { focusTo.current = "panel"; toggleCause(); }}
                        className="tap-row @container relative flex min-h-5 w-full items-center gap-1.5 whitespace-nowrap py-2.5 text-left text-sm after:absolute after:-inset-x-4 after:inset-y-0 after:content-[''] active:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
                      >
                        <span className="min-w-0 truncate text-sm text-foreground">{top.label}</span>
                        <span className={`shrink-0 text-sm font-semibold tabular-nums ${getProfitLossColor(top.amount)}`}>{topText}</span>
                        {change.causes.length > 1 && (
                          <span data-testid="home-cause-more" className="shrink-0 text-sm text-muted-foreground @max-[260px]:hidden">외 {change.causes.length - 1}개</span>
                        )}
                        {inlineMarket && <CauseMarketSegment market={inlineMarket} />}
                        <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                      </button>
                    </div>
                  </div>
                )}
                <div
                  ref={panelRef}
                  id="home-cause-panel"
                  data-testid="home-cause-panel"
                  role="region"
                  aria-label="변동 원인"
                  tabIndex={-1}
                  inert={!open}
                  className={`grid outline-none motion-safe:transition-[grid-template-rows,opacity] ${foldMotion(open)} ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
                >
                  <div className="min-h-0 overflow-hidden">
                    <div className="space-y-1 pt-1">
                  {/* 비교 구간 — 오랜만의 접속에서도 어느 기간의 변화인지 바로 읽히게(S-4.33) */}
                  {change.rangeLabel && (
                    <p className="text-xs tabular-nums text-muted-foreground">{change.rangeLabel}</p>
                  )}
                  {/* 항목이 많아 한 줄 문장이 길어지므로 세로 리스트로 정렬 — 라벨(전경)·기록 날짜(muted)·금액(손익색) 분리.
                      시세·환율 → 기록 날짜순 → 날짜 없는 항목 순(sortCausesByDate) */}
                  <ul className="w-full max-w-xs space-y-0.5">
                    {change.causes.map((c, i) => (
                      <li key={c.key} className="flex items-baseline justify-between gap-3">
                        <span className="text-sm text-foreground break-keep">
                          {c.label}
                          {c.dateLabel && <span className="ml-1.5 text-xs tabular-nums text-muted-foreground">{c.dateLabel}</span>}
                        </span>
                        <span className={`text-sm font-semibold tabular-nums shrink-0 ${getProfitLossColor(c.amount)}`}>{causeTexts[i]}</span>
                      </li>
                    ))}
                  </ul>
                  {(change.offsetTotal ?? 0) >= CAUSE_DISPLAY_MIN && (
                    <p data-testid="home-cause-offset-caption" className="mt-1.5 text-sm text-muted-foreground break-keep text-pretty leading-relaxed max-w-xs">
                      자산 사이에 옮긴 돈은 원인에서 뺐어요
                    </p>
                  )}
                  {!screenshotMode && change.records && (
                    <AttributionRecordList records={change.records} className="w-full max-w-xs" />
                  )}
                      {showLine && marketOn && market && (
                        <MarketLine market={market} onOpen={onMarketOpen} variant="panel" />
                      )}
                      {showLine && (
                        <button
                          type="button"
                          data-testid="home-cause-collapse"
                          aria-label="변동 원인 접기"
                          onClick={() => {
                            focusTo.current = panelRef.current?.contains(document.activeElement) ? "line" : null;
                            toggleCause();
                          }}
                          className="tap-row flex min-h-10 w-full items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
                        >
                          접기
                          <ChevronUp aria-hidden className="size-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </>
          </div>
        )}
        {/* 원인 없는 날(변동 없음·예측만) 시장 줄은 카드 안에 둔다 — 카드 밖 0(5.120 #230). 원인 있는 날은 showLine 경로 */}
        {!screenshotMode && !showLine && market && marketLine !== "off" && (
          <div className="mt-1 w-full">
            <MarketLine market={market} onOpen={onMarketOpen} variant="card" />
          </div>
        )}
        {/* 내 종목 오늘(#246) — 카드 맨 끝 1곳. 원인 없는 날·접힘·펼침(`접기` 아래) 모두 같은 노드 */}
        {myStock && !screenshotMode && <MyStockLine value={myStock} underFold={showLine && open} />}
        {/* '언제 시세'(#309) — 카드 맨 아래 각주, 금액 전체의 출처라 숫자·변동·원인 뒤(ui.md 2장) */}
        {priceAsOf && !screenshotMode && <PriceAsOfLine value={priceAsOf} className="mt-2" />}
        {/* 설치 안내(#418) — Hero가 relative라 기준점. absolute라 레이아웃 이동 0, 탭 순서는 Hero 다음 */}
        {!screenshotMode && nudgeSlot}
      </div>

      {composeSlot}

      <AssetDonutChart
        items={treemapData}
        netAsset={rollOn ? committed.net : netAsset}
        activeTab={activeTab}
        onSegmentClick={onSegmentClick}
        screenshotMode={screenshotMode}
        showLegend={showLegend}
        stagger={staggerIn ? 1 : undefined}
        onShowAll={onShowAll}
      />
    </div>
  );
}

/**
 * 자산 분포 도닛차트에 필요한 treemapData를 계산하는 후크.

 * ShareCard 등 다른 컨포넌트에서 재사용 가능.
 */
export function useAssetTreemapData() {
  const { getAssetSummary } = useAssetData();
  const summary = getAssetSummary();

  const totalAsset = summary.realEstateValue + summary.physicalValue + summary.stockValue + summary.cryptoValue + summary.cashValue;
  const financialAssetValue = summary.stockValue + summary.cryptoValue + summary.cashValue;
  const liabilityValue = summary.loanBalance + summary.tenantDepositTotal;
  const grossTotal = totalAsset + liabilityValue;

  const treemapRawAssets = [
    { key: "realEstate", name: "부동산", value: summary.realEstateValue },
    { key: "financial", name: "금융자산", value: financialAssetValue },
  ].filter((d) => d.value > 0);

  const assetPaletteColors = assignColors(treemapRawAssets);
  // 실물(#58)은 assignColors 입력에서 빼고 색을 MAIN_PALETTE[8]로 고정 — 넣으면 [1] 빨강·[2] 주황이 배정돼 부채·순자산 의미색과 충돌하고
  // 부동산/금융자산의 기존 색 배정도 실물 유무에 따라 달라진다
  const physicalItem = summary.physicalValue > 0
    ? [{ key: "physical", name: "실물", value: summary.physicalValue, color: MAIN_PALETTE[8], pct: grossTotal > 0 ? (summary.physicalValue / grossTotal) * 100 : 0 }]
    : [];
  const treemapData: TreemapItem[] = [
    ...treemapRawAssets.map((d, i) => ({
      ...d,
      color: assetPaletteColors[i],
      pct: grossTotal > 0 ? (d.value / grossTotal) * 100 : 0,
    })),
    ...physicalItem,
    ...(liabilityValue > 0
      ? [{
        key: "liability",
        name: "부채",
        value: liabilityValue,
        color: LIABILITY_COLORS.loans,
        pct: grossTotal > 0 ? (liabilityValue / grossTotal) * 100 : 0,
      }]
      : []),
  ];

  return { treemapData, summary };
}

// 'YYYY-MM-DD' 요일 — 날짜 문자열은 UTC 자정으로 파싱되므로 getUTCDay로 읽어 기기 시간대와 무관(5.227)
const WEEKDAYS_KO = ["일", "월", "화", "수", "목", "금", "토"];
export function weekdayKo(date: string): string {
  return WEEKDAYS_KO[new Date(date).getUTCDay()];
}

// 최근 7일 일별 스냅샷 + 전일 대비 손익 (Dashboard / DailyNetAssetTrend 공용)
function useLast7DailySnapshots() {
  const { snapshotVersion } = useAssetData();
  const [snapshots, setSnapshots] = useState<DailyAssetSnapshot[]>([]);
  useEffect(() => {
    const all = readDailySnapshots();
    setSnapshots([...all].sort((a, b) => a.date.localeCompare(b.date)).slice(-7));
  }, [snapshotVersion]);
  return snapshots;
}

// Hero 통합 등락 뷰모델 — "지난 접속일 종가 → 실시간 현재"를 원인분해까지 한 줄에 표기.
interface HeaderChange {
  deltaNet: number;
  pct: number | null; // 시작값 ≤ 0이면 null(% 숨김, 5.234)
  isBig: boolean;
  negligible: boolean;      // |deltaNet| < 만원 → 원 단위 금액·원인 대신 "변동 없음" 표시
  label: string;            // "전일 대비" 또는 "지난 접속(M/D) 이후"
  estimated: boolean;
  sentence: string | null;  // 원인 전체를 한 줄로 결합(원인 유무 판정·스크린샷용)
  causes: AttributionDisplayItem[]; // 원인 리스트(항목별 색상 렌더)
  rangeLabel?: string;              // 비교 구간 "M/D → M/D"(S-4.33)
  records?: AttributionRecord[];    // 구간 내 반영 기록(입출금·매매·대출) 시간순(S-4.33)
  offsetTotal?: number;             // 내부 이동 상쇄 합(원) — 1만 이상이면 캡션(#103)
  replaced?: boolean;               // 비교 시작 뒤에 복원·불러오기로 통째로 바꿈 → 증감·원인 줄 숨김(5.250 #542)
}

// 헤더 통합 등락: 끝점을 실시간 현재값(buildLiveAttributionCurr)으로 잡아 Hero 순자산과 기준 일치.
// 시작점은 지난 접속일. 당일 재접속(previousVisitDate=오늘)이어도 직전 기록일(어제 등) 대비로 항상 노출.
// 비교할 과거 스냅샷이 하나도 없을 때만 null(첫날).
function useHeaderNetChange(): HeaderChange | null {
  const { assetData, exchangeRates, snapshotVersion, previousVisitDate, getAssetSummary } = useAssetData();
  const todayStr = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().split("T")[0];
  const dividendIds = useDividendTxIds(); // 배당 입금 줄(5.190)
  return useMemo(() => {
    const yesterday = new Date(Date.now() + 9 * 60 * 60 * 1000);
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().split("T")[0];
    // 지난 접속일이 유효(오늘 이전)면 그걸, 아니면(당일 재접속·미기록) 직전 기록일 기준으로 어제까지 소급
    const sinceDate = previousVisitDate && previousVisitDate < todayStr ? previousVisitDate : yesterdayStr;
    const summary = getAssetSummary();
    const view = computeAttributionView({
      assetData,
      rates: exchangeRates,
      summary,
      daily: readDailySnapshots(),
      monthly: readMonthlySnapshots(),
      exchangeHistory: readExchangeHistory(),
      sinceDate,
      dividendIds,
    });
    if (!view) return null;
    const { attr } = view;
    const prevNet = summary.netAsset - attr.deltaNet;
    const pct = heroPct(attr.deltaNet, prevNet);
    const label = attr.fromDate === yesterdayStr ? "전일 대비" : `${formatAttributionDate(attr.fromDate)} 이후`;
    return {
      deltaNet: attr.deltaNet,
      pct,
      isBig: pct !== null && Math.abs(pct) >= 5,
      negligible: Math.abs(attr.deltaNet) < CAUSE_DISPLAY_MIN,
      label,
      estimated: attr.estimated,
      sentence: view.sentence,
      causes: view.causes,
      offsetTotal: view.offsetTotal,
      rangeLabel: view.rangeLabel,
      records: view.records,
      ...(hasReplacedSince(attr.windowFrom ?? attr.fromDate) ? { replaced: true } : {}),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previousVisitDate, todayStr, assetData, exchangeRates, snapshotVersion, dividendIds]);
}

function DailyNetAssetTrend() {
  const snapshots = useLast7DailySnapshots();
  const { getAssetSummary } = useAssetData();
  // 오늘 칸 = Hero 순자산(5.202 #421, C65) — 저장 행은 종가 기준이라 장중 표시만 실시간 값으로
  return <WeekTrendCard snapshots={weekTrendDisplay(snapshots, weekToday(), getAssetSummary().netAsset)} />;
}

// 7일 순자산 막대 카드 — 기록 2개 이상이면 버튼(4.90). 표시만 하는 함수라 테스트가 기록을 직접 넣는다
export function WeekTrendCard({ snapshots }: { snapshots: DailyAssetSnapshot[] }) {
  const { navigate } = useAssetNavigation();

  // 자산 등록 직후엔 기록이 없어 이 영역이 통째로 비어버린다 → 언제부터 쌓이는지 알려준다
  if (snapshots.length === 0) {
    return (
      <div className="rounded-lg bg-muted/40 px-4 py-6 text-center space-y-1">
        <p className="text-sm font-semibold text-foreground">순자산 추이는 내일부터 그려져요</p>
        <p className="text-sm text-muted-foreground text-pretty">접속할 때마다 하루치가 자동으로 기록됩니다.</p>
      </div>
    );
  }

  // 축은 자산 변화 › 주(PeriodBars)와 같은 규칙 — 최솟값 < 최댓값 50%면 0부터, 아니면 잘라 최솟값 막대 ~35%(5.273 #610)
  const nets = snapshots.map((s) => s.netAsset);
  const maxVal = Math.max(...nets);
  const floor = periodBarsFloor(nets);
  const cut = floor > 0;
  const span = maxVal - floor;
  const MIN_BAR = cut ? 14 : 8; // 자를 때는 물결 틈이 최솟값 막대를 먹지 않도록
  const MAX_BAR = 72;

  // 기록 2개 이상이면 카드 전체가 자산 변화 › 전체·주로 가는 버튼(4.90 C). 0·1개는 안내만(비버튼)
  const clickable = snapshots.length >= 2;
  const Root = clickable ? "button" : "div";
  const rootProps = clickable
    ? {
        type: "button" as const,
        "data-testid": "home-week-card",
        "aria-label": "순자산 추이, 자산 변화 주 보기",
        onClick: () => {
          track("feature_use", { category: "change_week_all", source: "home_week" });
          navigate({ type: "activity", tab: "change", init: { scope: "all", period: "week" } });
        },
      }
    : {};

  return (
    <Root
      {...rootProps}
      className={`block w-full rounded-lg bg-brand/[0.03] px-4 py-3 text-left space-y-2.5 ${clickable ? "hover:bg-brand/[0.06] tap tap-card" : ""}`}
    >
      <div className="flex w-full items-center gap-1.5">
        <p data-testid="home-week-title" className="text-sm font-semibold text-muted-foreground">{weekTrendTitle(snapshots)}</p>
        {clickable && <ChevronRight aria-hidden className="ml-auto size-4 shrink-0 text-muted-foreground" />}
      </div>
      {cut && (
        <p data-testid="home-week-axis-floor" data-floor={floor} className="text-2xs text-muted-foreground tabular-nums break-keep text-pretty">
          높이 = 순자산(<span className="whitespace-nowrap font-semibold text-foreground">{formatAxisFloor(floor)}</span>부터)
        </p>
      )}
      {snapshots.length === 1 && (
        <p className="text-sm text-muted-foreground text-pretty">하루 더 쌓이면 날짜별 변화를 비교할 수 있어요.</p>
      )}
      <div className="flex gap-1">
        {snapshots.map((snap, i) => {
          const isLast = i === snapshots.length - 1;
          // 같은 축(floor~max) 위 비례 — 최댓값 72px, 순자산이 크면 막대도 크거나 같다(단조)
          const heightPx = span <= 0 ? MAX_BAR : Math.max(MIN_BAR, Math.max(0, snap.netAsset - floor) / span * MAX_BAR);
          const dow = weekdayKo(snap.date);

          return (
            <div key={snap.date} className="flex-1 min-w-0 flex flex-col items-center gap-0.5 relative">
              <div className="relative w-full flex flex-col items-center" style={{ height: MAX_BAR + 24 }}>
                <div style={{ flex: 1 }} />
                {/* 640 미만은 원 없는 11px 한 줄(4.96): <375 tiny / 375~639 기본 / 640 이상 기존 표기.
                    값·날짜는 차트 옆 라벨 — 768~1279(2열이 시작되는 1024 포함)에서 한 줄에 들어가도록 text-xs(#215 R4).
                    날짜는 767 이하에서 지금처럼 2줄(`10-18`/`(일)`)로 접힌다 — nowrap은 md부터 */}
                <span className="hidden text-2xs font-bold tabular-nums whitespace-nowrap tracking-tighter text-foreground leading-none mb-1 max-[375px]:inline">{formatNarrowKRW(snap.netAsset, { tiny: true })}</span>
                <span className="hidden text-2xs font-bold tabular-nums whitespace-nowrap tracking-tighter text-foreground leading-none mb-1 min-[375px]:max-sm:inline">{formatNarrowKRW(snap.netAsset)}</span>
                <span className="hidden text-sm md:text-xs font-bold whitespace-nowrap text-foreground leading-none mb-1 sm:inline">{/* 1억 미만은 앱 표준 `3,172만원`(formatShortCurrency) — 백만원 단위 표기 불일치 해소(#254) */}{Math.abs(snap.netAsset) < 100000000 ? formatShortCurrency(snap.netAsset) : formatShortCurrencyDecimal(snap.netAsset)}</span>
                {/* 순자산 막대 = 주황 1색·불투명(5.192 A3, 5.191 C5와 같음). 오늘은 x 라벨 굵기로만 구분 */}
                <div className={`w-full rounded-t-sm bg-current ${ASSET_THEME.important}`} style={{ height: heightPx }} />
                {cut && <span data-testid="home-week-wave" className="contents"><WaveGap /></span>}
              </div>
              <span className={`text-center text-2xs min-[375px]:text-xs ${isLast ? "font-bold text-foreground" : "text-muted-foreground"}`}>
                <span className="block md:inline whitespace-nowrap tabular-nums">{snap.date.slice(5)}</span>
                <span className="hidden md:inline">{" "}</span>
                <span className="block md:inline whitespace-nowrap">({dow})</span>
              </span>
            </div>
          );
        })}
      </div>
    </Root>
  );
}

// 탭 하단 요약 문장 → 해당 상세 화면으로 이동. 최소 히트영역 40px 확보(py-2.5)
function DrillDownRow({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center justify-between gap-2 text-left text-muted-foreground text-sm py-2.5 rounded-lg hover:text-foreground transition-colors tap-row"
    >
      <span className="min-w-0 text-pretty">{children}</span>
      <ChevronRight className="size-4 shrink-0" />
    </button>
  );
}

export type DrillLink = { tab: "stocks" | "crypto" | "cash" | "real-estate" | "loans"; label: string; count: number; unit: "개" | "건" };

// 금융 이동 줄: 0개 종류는 생략, 누른 종류의 탭으로 이동
export function financialDrillLinks(s: { stockCount: number; cryptoCount: number; cashCount: number }): DrillLink[] {
  return [
    { tab: "stocks", label: "주식", count: s.stockCount, unit: "개" },
    { tab: "crypto", label: "암호화폐", count: s.cryptoCount, unit: "개" },
    { tab: "cash", label: "현금성", count: s.cashCount, unit: "개" },
  ].filter((l) => l.count > 0) as DrillLink[];
}

// 부채 이동 줄: 대출 → loans, 임차보증금(부동산 상세 카드) → real-estate
export function liabilityDrillLinks(loanCount: number, tenantCount: number): DrillLink[] {
  return [
    { tab: "loans", label: "대출", count: loanCount, unit: "건" },
    { tab: "real-estate", label: "임차보증금", count: tenantCount, unit: "건" },
  ].filter((l) => l.count > 0) as DrillLink[];
}

// 1종: 현행 DrillDownRow 모양("N개 보유 중 >"), 2종 이상: 종류별 버튼(쉐브론이 구분자). 히트영역 40px(py-2.5)
export function DrillDownLinks({ links, onNavigate }: { links: DrillLink[]; onNavigate: (tab: DrillLink["tab"]) => void }) {
  if (links.length === 0) return null;
  const single = links.length === 1;
  return (
    <div data-testid="home-alloc-links" className={single ? undefined : "flex flex-wrap"}>
      {links.map((l) => (
        <button
          key={l.tab}
          type="button"
          data-testid={`home-alloc-link-${l.tab}`}
          aria-label={`${l.label} ${l.count}${l.unit} 상세 보기`}
          onClick={() => onNavigate(l.tab)}
          className={
            single
              ? "w-full flex items-center justify-between gap-2 text-left text-muted-foreground text-sm py-2.5 rounded-md hover:text-foreground tap tap-btn focus-visible:ring-2 focus-visible:ring-ring/50 outline-none"
              : "inline-flex items-center gap-0.5 py-2.5 pr-2 last:pr-0 text-sm text-muted-foreground rounded-md hover:text-foreground tap tap-btn focus-visible:ring-2 focus-visible:ring-ring/50 outline-none"
          }
        >
          <span className="min-w-0 text-pretty">
            {l.label} <span className="font-bold text-foreground tabular-nums">{l.count}{l.unit}</span>
            {single && l.unit === "개" && " 보유 중"}
          </span>
          <ChevronRight className="size-4 shrink-0" />
        </button>
      ))}
    </div>
  );
}

export type DashboardTab = { value: string; label: string };

export function useDashboardTabs(activeDetailTab: string): { visibleTabs: DashboardTab[]; resolvedTab: string } {
  const { getAssetSummary } = useAssetData();
  const summary = getAssetSummary();
  const financialTotal = summary.stockValue + summary.cryptoValue + summary.cashValue;
  const totalLiability = summary.loanBalance + summary.tenantDepositTotal;

  const TAB_META: DashboardTab[] = [
    { value: "all", label: "전체" },
    ...(financialTotal > 0 ? [{ value: "financial", label: "금융자산" }] : []),
    ...(summary.realEstateValue > 0 ? [{ value: "realEstate", label: "부동산" }] : []),
    ...(totalLiability > 0 ? [{ value: "liability", label: "부채" }] : []),
  ];

  const availableValues = TAB_META.map((t) => t.value);
  const resolvedTab = availableValues.includes(activeDetailTab) ? activeDetailTab : "all";

  return { visibleTabs: TAB_META, resolvedTab };
}

// 5.238 #517 — 홈 카드 순차 진입(2~6번째 fade + 6px, 40ms 간격)은 앱 시작 후 첫 홈 1회만. 히어로(첫 카드)는 모션 없이 즉시(LCP 보호).
// 모듈 변수라 탭 복귀·뒤로가기·재마운트에서는 재생하지 않고 새로고침하면 다시 1회(저장 0)
let homeEntered = false;
const staggerAt = (play: boolean, order: number): { className?: string; style?: React.CSSProperties } =>
  play ? { className: "stagger-in", style: { "--i": Math.min(order, 5) } as React.CSSProperties } : {};

export function Dashboard() {
  const [staggerPlay] = useState(() => !homeEntered);
  useEffect(() => { homeEntered = true; }, []);
  const [activeDetailTab, setActiveDetailTab] = useState("");
  const [nickname] = useNickname();
  const { assetData, getAssetSummary, priceSyncSeq } = useAssetData();
  const { navigate } = useAssetNavigation();
  const summary = getAssetSummary();
  // Hero 통합 등락 — 지난 접속일 종가 → 실시간 현재 (원인분해 포함)
  const headerChange = useHeaderNetChange();
  // 자산 성적표 미니 배지 — 저장된 최신 등급만 읽음(재계산 없음)
  const latestGrade = useLatestAssetGrade();
  // 지수 종가 줄(4.90 A) — 지수 조회·종목 마스터는 첫 저장 당일(headerChange null)·주식 없음이면 건너뛴다. 줄과 팁 억제가 같은 판정 1곳
  const market = useMarketEntryValue("daily", true, headerChange !== null);
  const marketLine = marketLineState({ hasHeaderChange: headerChange !== null, hasTickerStock: market.hasTickerStock, markets: market.markets });
  // 내 종목 오늘 줄(#246) — 누르면 상세·주식 목록(정렬 그대로)
  // 홈은 평소 줄 없음, 시세 받기 실패 때만 `N종목 이전 시세`(#516) — 기준 시각 정본은 상세·주식 요약
  const priceAsOf = homePriceAsOf(usePriceAsOfLine(assetData.stocks, "주식 "));
  const myStock = useMyStockToday(headerChange !== null, () => {
    track("feature_use", { category: "home_my_stock" });
    navigate({ type: "detail", tab: "stocks" });
  });

  const totalAsset = summary.realEstateValue + summary.physicalValue + summary.stockValue + summary.cryptoValue + summary.cashValue;
  const totalLiability = summary.loanBalance + summary.tenantDepositTotal;
  const grossTotal = totalAsset + totalLiability;

  // 홈 탭에 physical이 없으므로 실물 조각은 상세 실물 탭으로 이동, 그 외는 기존 필터 전환(탭 필터에도 "실물"은 넣지 않는다)
  const composeKind = netWorthComposeKind(summary, assetData);
  const handleSegmentClick = (key: string) => {
    if (key === "physical") navigate({ type: "detail", tab: "physical" });
    else if (composeKind && key === "financial") navigate({ type: "detail", tab: composeKind }); // 금융 1종만: 접힌 금융자산 탭 대신 상세로
    else setActiveDetailTab(key);
  };

  // 도넛 데이터는 공용 훅 재사용 (ShareCard 등과 동일 계산 — 로컬 복제 금지)
  const { treemapData } = useAssetTreemapData();

  const financialTotal = summary.stockValue + summary.cryptoValue + summary.cashValue;
  const finBase = [
    { key: "stocks", label: "주식", value: summary.stockValue },
    { key: "crypto", label: "암호화폐", value: summary.cryptoValue },
    { key: "cash", label: "현금성", value: summary.cashValue },
  ].filter((d) => d.value > 0);
  const finColors = assignColors(finBase);
  const financialBarItems = finBase.map((d, i) => ({ ...d, color: finColors[i] }));

  const liabTopBase = [
    { key: "loans", label: "대출", value: summary.loanBalance },
    { key: "tenant", label: "임차보증금", value: summary.tenantDepositTotal },
  ].filter((d) => d.value > 0).sort((a, b) => b.value - a.value);
  const liabTopItems = liabTopBase.map((d) => ({ ...d, color: LIABILITY_COLORS[d.key as keyof typeof LIABILITY_COLORS], pct: totalLiability > 0 ? (d.value / totalLiability) * 100 : 0 }));

  const realEstateCatBase = realEstateTypes
    .map(({ value: type, label }) => ({
      key: type,
      label,
      value: assetData.realEstate.filter((r) => r.type === type).reduce((s, r) => s + r.currentValue, 0),
    }))
    .filter((d) => d.value > 0);
  const realEstateCatColors = assignColors(realEstateCatBase);
  const realEstateCatBarItems = realEstateCatBase.map((d, i) => ({ ...d, color: realEstateCatColors[i] }));

  const tenantCount = assetData.realEstate.filter((re) => (re.tenantDeposit ?? 0) > 0).length;

  const tabs = useDashboardTabs(activeDetailTab);
  const resolvedTab = composeKind ? "all" : tabs.resolvedTab;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* 이야기 소개 줄(5.280) — 자산 카드 위, 닫으면 영구 숨김. 첫 저장 당일·체험 모드는 줄 0(아이콘만) */}
      <HomeStoryLine showable={headerChange !== null && !isTrialMode()} />
      {/* ── 자산 분포 카드 (통합) ── */}
      <Card className={`lg:col-span-2 gap-2 ${ASSET_THEME.contentCard}`}>
        <CardContent className={`pb-2 overflow-hidden ${ASSET_THEME.contentPad}`}>
          {/* 부채만 등록한 사용자도 순자산·구성이 보여야 하므로 자산+부채 합계로 판단 */}
          {grossTotal === 0 ? (
            <div className="flex h-36 items-center justify-center text-muted-foreground text-sm">등록된 자산이 없습니다.</div>
          ) : (
            <Tabs value={resolvedTab} onValueChange={setActiveDetailTab}>
              {/* ── 순자산 요약 + DonutChart / 세부 콘텐츠 2컬럼 ── */}
              <div className="py-3 grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                {/* col-1: 순자산 요약 + DonutChart */}
                <NetAssetSummaryBox
                  netAsset={summary.netAsset}
                  nickname={nickname}
                  change={headerChange}
                  treemapData={treemapData}
                  activeTab={resolvedTab}
                  onSegmentClick={handleSegmentClick}
                  onShowAll={() => setActiveDetailTab("all")}
                  composeSlot={composeKind ? <HomeCompose kind={composeKind} /> : undefined}
                  nudgeSlot={<InstallNudge />}
                  grade={latestGrade}
                  onGradeClick={() => { resetReportTab(); navigate({ type: "activity", tab: "report" }); }}
                  market={market}
                  marketLine={marketLine}
                  onMarketOpen={MARKET_COMPARE_ENABLED ? () => {
                    track("feature_use", { category: "home_market" });
                    navigate({ type: "activity", tab: "change-market", init: { period: "day" } });
                  } : undefined} // 시장과 비교 off(#587): 줄은 표시만, 누르는 동작 없음
                  myStock={myStock}
                  priceAsOf={priceAsOf}
                  staggerIn={staggerPlay}
                  countUpNet
                  countUpSeq={priceSyncSeq}
                />

                {/* col-2: 세부 분포 탭 콘텐츠 */}
                <div {...staggerAt(staggerPlay, 2)}>
                  <TabsContent value="all" className="mt-0 space-y-5 lg:pt-0 pt-2">
                    <DailyNetAssetTrend />
                  </TabsContent>

                  {financialTotal > 0 && (
                    <TabsContent value="financial" data-testid="home-alloc-financial" className="mt-0 space-y-5 pt-4">

                      <div className="space-y-2">
                        <p className={`text-sm font-semibold ${ASSET_THEME.text.default}`}>금융자산 구성</p>
                        <SectionBar items={financialBarItems} total={financialTotal} />
                      </div>

                      <DrillDownLinks links={financialDrillLinks(summary)} onNavigate={(tab) => navigate({ type: "detail", tab })} />
                    </TabsContent>
                  )}

                  {summary.realEstateValue > 0 && (
                    <TabsContent value="realEstate" data-testid="home-alloc-realestate" className="mt-0 space-y-5 pt-4">

                      {realEstateCatBarItems.length > 0 && (
                        <div className="space-y-2">
                          <p className={`text-sm font-semibold ${ASSET_THEME.text.default}`}>부동산 구성</p>
                          <SectionBar items={realEstateCatBarItems} total={summary.realEstateValue} />
                        </div>
                      )}

                      <DrillDownRow onClick={() => navigate({ type: "detail", tab: "real-estate" })}>
                        총 <span className="font-bold text-foreground">{summary.realEstateCount}개</span> 부동산 보유 중
                      </DrillDownRow>
                    </TabsContent>
                  )}

                  {totalLiability > 0 && (
                    <TabsContent value="liability" data-testid="home-alloc-liability" className="mt-0 space-y-5 pt-4">

                      {liabTopItems.length > 0 && (
                        <div className="space-y-2">
                          <p className={`text-sm font-semibold ${ASSET_THEME.text.default}`}>부채 구성</p>
                          <SectionBar items={liabTopItems} total={totalLiability} />
                        </div>
                      )}

                      <DrillDownLinks links={liabilityDrillLinks(summary.loanCount, tenantCount)} onNavigate={(tab) => navigate({ type: "detail", tab })} />
                    </TabsContent>
                  )}
                </div>
              </div>
            </Tabs>
          )}
        </CardContent>
      </Card>

      {/* ── 홈 알림/팁 통합 박스 (S-4.32 후속) — 백업·세금·자산 최신화·기능 팁 4종을 위험도 순으로
          1개만 노출. 전부 조건 미충족이면 스스로 null을 반환한다.
          첫 저장 당일(headerChange null — 지수 종가 줄 억제와 같은 판정)은 박스를 마운트하지 않는다(5.202 #420: 첫 홈은 내 홈만) ── */}
      {headerChange !== null && (
        <div {...(staggerPlay ? staggerAt(staggerPlay, 3) : {})} className={`lg:col-span-2 empty:hidden${staggerPlay ? " stagger-in" : ""}`}>
          <HomeTipBox marketLine={marketLine} />
        </div>
      )}
    </div>
  );
}
