"use client";

import { useMediaQuery } from "../../invest/use-width";
import { legendCutCount } from "@/lib/report/legend-cut";
import React from "react";
import { Pencil, Trash2, Calendar, Clock, CreditCard, ChevronDown, ChevronRight, Scissors, Globe, ArrowLeftRight, History } from "lucide-react";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { FoldPanel } from "@/components/ui/fold-panel";
import { InlineSelector } from "../../../layout/ui/inline-selector";
import { useState, useMemo, useEffect, useRef } from "react";
import { useAssetData } from "@/contexts/asset-data-context";
import { formatHoldingPeriod, formatShortCurrency } from "@/lib/number-utils";
import { deleteConfirmMessage } from "@/lib/delete-confirm";
import { ASSET_THEME, ASSET_THEME_SHOT, ASSET_THEME_SHOT_BIG, MAIN_PALETTE, SHARE_ETC_COLOR, getProfitLossColor, PAGE_TITLE } from "@/config/theme";
import { stockCategories, securitiesFirms } from "@/config/asset-options";
import { normalizeTicker } from "@/lib/finance/finance-service";
import { DetailSummaryHeader, ProfitMetric, profitTone } from "../detail-summary-header";
import { AnnualizedReturn } from "../annualized-return";
import { StockToolTiles } from "../stock-tools";
import { StockPageEntry } from "../stock-row-flow";
import { Stock, Loan } from "@/types/asset";
import { assignColors, getMultiplier, formatCurrencyDisplay, computeStockMetrics, computeStockTotals, groupStocksByTickerCategory, groupStocksByTicker, mergeStockGroup, hasMixedPurchaseRate, formatByDisplayCurrency, StockDisplayCurrency } from "../asset-detail-tabs";
import { fetchProfitRef } from "@/lib/finance/profit-utils";
import { computeTodayChip, todayChipLabel } from "@/lib/finance/today-chip";
import { cancelThenRefetchProfit } from "@/lib/finance/profit-fetch-gate";
import { track } from "@/lib/analytics/ga";
import { captureLogoSize, getLogoInitial } from "@/lib/finance/logo-source";
import { useLogoSrc } from "@/hooks/use-logo-src";
import { STORAGE_KEYS } from "@/lib/local-storage";
import { dispatchAddTrade } from "../../../layout/navigation/asset-dispatch";
import { useAssetNavigation } from "../../../layout/navigation/navigation-context";
import { useTradeViewStore } from "@/stores/trade-view-store";
import { useStockPageStore } from "@/stores/stock-page-store";
import { displayShareWidths } from "@/lib/report/min-share";
import { useStockLabelsRead } from "@/hooks/use-stock-labels";
import { isStockLabelKey, type StockLabels } from "@/lib/asset/stock-labels";
import { buildBoardRows } from "@/lib/asset/grow-board";
import { DECISION_TEXT, decisionKindOf, decisionRowsOf, dueEntryText, type DecisionKind } from "@/lib/asset/grow-decision";
import { isPreviewEnv } from "@/lib/cloud-sync/config";
import { heldCategories, partitionSoldOut, visibleSubItems } from "@/lib/asset/sold-out";
import { DOT_WRAP_FIRST, DOT_WRAP_ROW, DotLead } from "../../../layout/ui/dot-wrap";
import { DUE_TEXT, GrowDueEntry } from "../../activity/grow-due-entry";
import { BrokerTotalsBlock } from "./broker-totals-block";
import { CategoryScrollRow } from "./category-scroll-row";
import { PriceAsOfLine, usePriceAsOfLine } from "../../price-asof-line";
import { NumberInputHint, useGuardHints } from "@/components/ui/number-input";
import { KRW_PRICE_MAX, QTY_MAX, USD_PRICE_MAX } from "@/lib/number-input-guard";
import type { PriceAsOfLineValue } from "@/lib/finance/price-freshness";

export const CATEGORY_TABS = [
  { value: "all", label: "전체" },
  { value: "domestic", label: "국내" },
  { value: "foreign", label: "해외" },
  { value: "irp", label: "IRP" },
  { value: "isa", label: "ISA" },
  { value: "pension", label: "연금" },
  { value: "unlisted", label: "비상장" },
] as const;

export function StockIcon({ ticker, name, isForeign, color, screenshotMode = false, shotBig = false }: { ticker: string; name: string; isForeign: boolean; color: string; screenshotMode?: boolean; shotBig?: boolean }) {
  const initial = getLogoInitial(ticker, name);
  const shotTok = shotBig ? ASSET_THEME_SHOT_BIG : ASSET_THEME_SHOT;

  // 인증카드 로고 요청은 표시 px 기준(프리뷰 28 / 저장 PNG 34). 실사용 아바타는 옵션 미전달.
  const { imgProps } = useLogoSrc(
    ticker,
    name,
    isForeign,
    screenshotMode ? { size: captureLogoSize(shotBig ? 34 : 28) } : undefined,
  );

  // 인증카드(캡처 DOM)는 뷰포트 반응형 금지 — SHOT 토큰 고정(R25). shotBig=저장 PNG(×SHOT_BIG_SCALE).
  const sizeCls = screenshotMode ? shotTok.icon : "size-6 sm:size-7";
  const initialCls = screenshotMode ? shotTok.iconInitial : "text-[10px]";

  return (
    <div className={`${sizeCls} rounded-full flex items-center justify-center flex-shrink-0 overflow-hidden`} style={{ backgroundColor: color }}>
      {imgProps ? (
        <img key={imgProps.src} {...imgProps} alt={name} className={`${sizeCls} rounded-full object-cover`} />
      ) : (
        // 로고 URL 없음(도메인 매핑 없음) 또는 재시도 소진 → 이니셜 폴백
        <span className={`${initialCls} font-bold text-white`}>{initial}</span>
      )}
    </div>
  );
}

// 인증카드에서 재사용하는 공유 타입
export interface StockRowData {
  stock: Stock;
  color: string;
  pct: number;
  currentVal: number;
  profit: number;
  profitRate: number;
}

// 주식 비중 바 + 범례
export function StockBarChart({ items, total }: {
  items: { stock: Stock; value: number; color: string }[];
  total: number;
}) {
  if (items.length === 0 || total <= 0) return null;
  return (
    <div className="space-y-2">
      <div className="flex h-6 w-full rounded-full overflow-hidden gap-px">
        {items.map(({ stock, value: v, color }, idx) => {
          const pct = (v / total) * 100;
          return (
            <div key={stock.id} className="flex items-center justify-center overflow-hidden" style={{ width: `${displayShareWidths(items.map((b) => b.value), { total: total })[idx]}%`, backgroundColor: color }} title={`${stock.name}: ${pct.toFixed(1)}%`}>
              {/* 바 내부 % 텍스트 제거 — 밝은 배경 위 흰글씨 저대비 방지. %는 아래 범례에서 크게 표기 */}
            </div>
          );
        })}
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 px-2">
        {items.map(({ stock, value: v, color }) => {
          const pct = (v / total) * 100;
          return (
            <div key={stock.id} className="flex items-center gap-1">
              <span className="size-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: color }} />
              <span className="text-sm text-foreground truncate">{stock.name}</span>
              <span className="text-sm font-bold text-muted-foreground shrink-0">{pct.toFixed(1)}%</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
const DOMESTIC_CATEGORIES = new Set(["domestic", "irp", "isa", "pension"]);

// 환차손익 Hint — Globe 아이콘 + hover/터치 팝오버 (가이드 §3 패턴)
function CurrencyGainHint({ value, formatter }: { value: number; formatter: (v: number) => string }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="환차손익 보기"
          onPointerEnter={(e) => { if (e.pointerType === "mouse") setOpen(true); }}
          onPointerLeave={(e) => { if (e.pointerType === "mouse") setOpen(false); }}
          className="tap tap-icon text-sky-600 dark:text-sky-400/70 hover:text-sky-700 dark:hover:text-sky-300 transition-colors outline-none focus:outline-none focus-visible:outline-none focus-visible:ring-0"
        >
          <Globe className="size-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent side="left" sideOffset={4} className="w-auto p-2.5 text-sm tabular-nums">
        <p>
          <span className="text-muted-foreground">환차손익 </span>
          <span className={getProfitLossColor(value)}>{value >= 0 ? "+" : ""}{formatter(value)}</span>
          <span className="text-muted-foreground"> 포함</span>
        </p>
      </PopoverContent>
    </Popover>
  );
}


/**
 * 선택된 카테고리의 주식 데이터 계산 훅.
 * ShareCard, StockTab 등에서 공통 사용.
 */
export function useFilteredStockData(activeCategory: string, displayCurrency: StockDisplayCurrency = "KRW") {
  const { assetData, exchangeRates, getAssetSummary, dataResetVersion } = useAssetData();
  const summary = getAssetSummary();
  const queryClient = useQueryClient();

  const mul = (currency?: string) => getMultiplier(currency, exchangeRates);

  const stocksWithTicker = assetData.stocks.filter(
    (s) => s.ticker && s.category !== "unlisted" && s.currentPrice > 0 && s.inactiveStatus !== "delisted",
  );
  // 중복 제거 + 알파벳 정렬 → 다른 컴포넌트(profit-chart 등)와 동일한 캐시 키 보장
  const tickerList = Array.from(new Set(stocksWithTicker.map((s) => normalizeTicker(s)).filter(Boolean))).sort().join(",");

  // '오늘' 칩 전용 — 설정 '기간 수익 종가 기준'과 무관하게 시장별 자기 날짜(kstAccessDay) 종가쌍을 쓴다(#134).
  // 기존 캐시 프리픽스 안의 기존 변형(profit:kstAccessDay:daily:…)이라 새 저장 키 아님
  const { data: refData } = useQuery({
    queryKey: ["profit", "daily", "kstAccessDay", tickerList],
    queryFn: ({ signal }) => fetchProfitRef(tickerList, "daily", { signal, caller: "stock-tab:useQuery", basis: "kstAccessDay" }),
    staleTime: 5 * 60 * 1000,
    enabled: tickerList.length > 0,
  });

  // 데이터 삭제/불러오기·시작 시세 동기화 시 진행 중인 profit 쿼리를 취소하고, 화면에 붙은 쿼리는 다시 부른다
  // (#138 — 취소만 하면 pending으로 남아 '오늘' 칩·등락률 순이 화면을 다시 열 때까지 비었다)
  const prevResetVersionRef = useRef(dataResetVersion);
  useEffect(() => {
    if (prevResetVersionRef.current === dataResetVersion) return;
    prevResetVersionRef.current = dataResetVersion;
    void cancelThenRefetchProfit(queryClient);
  }, [dataResetVersion, queryClient]);

  const marketMap = useMemo<Record<string, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.stockMarkets) ?? "{}") as Record<string, string>;
    } catch { return {}; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tickerList]);

  const filteredStocks = useMemo(() => {
    const base =
      activeCategory === "all"
        ? assetData.stocks
        : assetData.stocks.filter((s) => s.category === activeCategory);
    return [...base].sort(
      (a, b) =>
        b.quantity * b.currentPrice * mul(b.currency) -
        a.quantity * a.currentPrice * mul(a.currency),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetData.stocks, activeCategory, exchangeRates]);

  // 상장폐지(delisted) 종목은 평가·매입원가 합계에서 제외(asset-data-context.tsx getAssetSummary와 동일 정책) — 리스트 표시는 filteredStocks 그대로 유지
  // USD 모드: 매입환율 대신 항상 현재환율로 원가 계산 → 환차익 소거. 내 자산 불리기 결론 카드와 같은 공용 함수(#239)
  const { totalValue, totalCost, totalProfit, totalProfitRate } = computeStockTotals(filteredStocks, exchangeRates, displayCurrency);

  const groupByTickerOnly = activeCategory === "all";
  const groupKeyOf = (s: Stock) =>
    groupByTickerOnly
      ? (s.ticker ? `t:${s.ticker}` : s.id)
      : (s.ticker ? `${s.ticker}:${s.category}` : s.id);

  const groupedStocks = useMemo(
    () => groupByTickerOnly ? groupStocksByTicker(filteredStocks) : groupStocksByTickerCategory(filteredStocks),
    [filteredStocks, groupByTickerOnly],
  );

  // 그룹 대표(병합) 목록 — KRW 환산 금액 기준 재정렬
  const allMerged = useMemo(() => {
    const seen = new Set<string>();
    const reps: Stock[] = [];
    for (const s of filteredStocks) {
      const key = groupKeyOf(s);
      if (seen.has(key)) continue;
      seen.add(key);
      reps.push(mergeStockGroup(groupedStocks.get(key) ?? [s], exchangeRates));
    }
    return reps.sort(
      (a, b) =>
        b.quantity * b.currentPrice * mul(b.currency) -
        a.quantity * a.currentPrice * mul(a.currency),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredStocks, groupedStocks, exchangeRates]);

  // 다 판 묶음(#576)은 목록·비중 바·범례·인증카드에서 빼고 따로 돌려준다. 묶음 전체 항목(groupedStocks)·합계(filteredStocks)는 그대로
  const { held: mergedStocks, soldOut: soldOutStocks } = useMemo(
    () => partitionSoldOut(allMerged, groupedStocks, groupKeyOf),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allMerged, groupedStocks, groupByTickerOnly],
  );

  const barValues = mergedStocks.map((st) => ({ value: st.quantity * st.currentPrice * mul(st.currency) }));
  const barColors = assignColors(barValues);
  const barItems = mergedStocks.map((st, idx) => ({
    stock: st,
    value: barValues[idx].value,
    color: barColors[idx],
  }));

  // 헤더 '오늘' 칩 — 선택된 카테고리(filteredStocks)의 종목 칩 등락률을 원화 평가액(현재 환율)으로 가중
  const todayChip = useMemo(() => {
    const chip = computeTodayChip(filteredStocks, refData, exchangeRates);
    return chip ? { rate: chip.rate, label: todayChipLabel(chip, "header") } : null;
  }, [refData, filteredStocks, exchangeRates]);

  return { filteredStocks, groupedStocks, groupKeyOf, mergedStocks, soldOutStocks, totalValue, totalCost, totalProfit, totalProfitRate, barItems, barColors, summary, mul, exchangeRates, todayChip, refData, marketMap };
}

// 칩 표시값 — 라벨은 장중 `오늘`, 장 종료 후 `M/D 종가`(헤더 `종가`). today-chip.ts TODAY_CHIP_LABELS가 정본
export type TodayChipView = { rate: number; label: string };

// 오늘 등락 칩 — 누적 손익과 구분되게 뮤트 배경 칩에 담고, 방향(▲빨강/▼파랑)만 값에 색.
function TodayChangeChip({ rate, label, className = "" }: { rate: number; label: string; className?: string }) {
  return (
    <span className={`${ASSET_THEME.todayBox} ${className}`}>
      <span className="text-muted-foreground">{label}</span>
      <span className={getProfitLossColor(rate)}>{rate >= 0 ? "▲" : "▼"}{Math.abs(rate).toFixed(1)}%</span>
    </span>
  );
}

// 아이콘 + 이름/수량/비중 + 금액/손익 공통 헤더
export function StockRowHeader({ stock, color, pct, currentVal, profit, profitRate, categoryLabels, maskFn, screenshotMode = false, shotBig = false, displayCurrency = "KRW", usdRate = 1, todayChip, decision }: StockRowData & {
  /** 내 결정 표시(#245) — 정한 종목만. 없으면 마크업이 그대로다(미정 종목 diff 0). 인증카드는 넘기지 않는다 */
  decision?: DecisionKind;
  categoryLabels?: string[];
  maskFn?: (v: number) => string;
  screenshotMode?: boolean;
  shotBig?: boolean;
  displayCurrency?: StockDisplayCurrency;
  usdRate?: number;
  todayChip?: TodayChipView | null;
}) {
  const fmt = maskFn ?? ((v: number) => formatByDisplayCurrency(v, displayCurrency, usdRate));
  const hideAmounts = !!maskFn && maskFn(123456).includes("•");
  const tone = profitTone(profit, profitRate);
  const isForeign = stock.category === "foreign" && stock.currency !== "KRW";
  // 인증카드(캡처 DOM)는 뷰포트 반응형 금지 — SHOT 토큰 고정(R25). shotBig=저장 PNG(×SHOT_BIG_SCALE).
  const shotTok = shotBig ? ASSET_THEME_SHOT_BIG : ASSET_THEME_SHOT;
  const nameCls = screenshotMode ? shotTok.cardInfoName : ASSET_THEME.cardInfoName;
  const amountCls = screenshotMode ? shotTok.cardAmountMain : ASSET_THEME.cardAmountMain;
  const badgeCls = screenshotMode ? shotTok.badge : "text-2xs px-1 py-0 sm:ml-1 leading-tight";
  const subCls = screenshotMode ? `${shotTok.bodyText} font-bold tabular-nums` : ASSET_THEME.cardAmountSub;
  const qtyCls = screenshotMode ? shotTok.bodyText : "text-sm";
  return (
    <>
      <StockIcon ticker={normalizeTicker(stock)} name={stock.name} isForeign={isForeign} color={color} screenshotMode={screenshotMode} shotBig={shotBig} />
      <div className={`${ASSET_THEME.cardInfoLeft} min-w-0`} data-testid={screenshotMode ? undefined : "stock-row-left"}>
        <div className={ASSET_THEME.cardInfoTitle}>
          {/* 이름은 모바일·PC 공통 전체 노출하되 최대 2줄, 2줄 초과분만 말줄임(하드컷 제거) */}
          <span className={`${nameCls} line-clamp-2${!screenshotMode && stock.inactiveStatus ? " max-sm:line-clamp-1" : ""}`} title={stock.name.length > 10 ? stock.name : undefined}>
            {stock.name}
          </span>
          {stock.inactiveStatus === "halted" && (
            <Badge variant="outline" className={`${ASSET_THEME.warningText} border-amber-600 ${badgeCls}`}>거래정지</Badge>
          )}
          {stock.inactiveStatus === "delisted" && (
            <Badge variant="outline" className={`text-destructive border-destructive ${badgeCls}`}>상장폐지</Badge>
          )}
        </div>
        {/* 5.171 #343: 일반 화면은 늘 dot-wrap 줄(`수량 · 비중 · 점검 차례`, 조각 nowrap — 줄은 조각 사이에서만 바뀌고 줄 머리·끝에 `·` 없음, C152). 인증카드는 기존 그대로 */}
        <div className={`${ASSET_THEME.cardInfoMeta} flex-wrap${!screenshotMode || decision ? ` ${DOT_WRAP_ROW}` : ""}`}>
          {/* 인증카드 금액 숨김(maskFn이 ••• 반환) 시 수량도 가림 — 수량×현재가로 평가금액 역산 차단(#155) */}
          <span className={`${qtyCls} text-foreground tabular-nums${screenshotMode ? (decision ? ` ${DOT_WRAP_FIRST}` : "") : ` whitespace-nowrap ${DOT_WRAP_FIRST}`}`}>{screenshotMode && hideAmounts ? maskFn!(stock.quantity) : stock.quantity.toLocaleString()}주</span>
          {/* 보유 비중 — 모바일 포함 모든 폭(5.171, 범례가 상위 3 + 그 외로 줄어 행이 비중 정본). 인증카드는 비중 정보를 상단 범례로 통합 — 리스트 행에서는 % 미노출 */}
          {!screenshotMode && (
            <span data-testid="stock-row-share" className="whitespace-nowrap text-sm font-semibold text-foreground tabular-nums"><DotLead />{pct.toFixed(1)}%</span>
          )}
          {/* 내 결정(#245) — 차례면 `점검 차례`만. 줄이 바뀌어도 가운뎃점이 줄 머리·줄 끝에 남지 않는다(dot-wrap). 480 미만은 차례 행에만(좁은 폭 행 높이 +0, #245 qa D-1 · 5.195 #403 390→480: 390~445 이름 2줄 행 최대 3줄) */}
          {!screenshotMode && decision && (
            <span data-testid="stock-row-decision" data-kind={decision} className={`whitespace-nowrap text-sm ${decision === "due" ? DUE_TEXT : "text-muted-foreground max-[480px]:hidden"}`}>
              <DotLead />{DECISION_TEXT[decision]}
            </span>
          )}
          {/* 종목별 오늘 등락 — 우측이 3줄로 늘어지지 않게 좌측 메타 줄에 배치. 장중 미확정/기준가 없으면 미표시 */}
          {!screenshotMode && todayChip && (
            <TodayChangeChip rate={todayChip.rate} label={todayChip.label} className="text-2xs max-sm:hidden" />
          )}
        </div>
      </div>
      <div className={`${ASSET_THEME.cardInfoRight}${screenshotMode ? "" : " max-[360px]:max-w-[45%] min-[360px]:max-sm:max-w-[60%]"}`} data-testid={screenshotMode ? undefined : "stock-row-right"}>
        <p className={`${amountCls} ${ASSET_THEME.text.default}`}>{fmt(currentVal)}</p>
        <div data-testid="profit-text" data-zero={tone.isZero} className={`${ASSET_THEME.cardAmountProfitRow}${screenshotMode ? "" : " max-sm:flex-wrap max-sm:justify-end"}`}>
          <span className={`${subCls} ${tone.colorClass}${screenshotMode ? "" : " whitespace-nowrap"}`}>
            {!hideAmounts && tone.sign}{fmt(Math.round(tone.amount))}
          </span>
          <span className={`${subCls} ${tone.colorClass}${screenshotMode ? "" : " whitespace-nowrap"}`}>({tone.sign}{tone.rate.toFixed(1)}%)</span>
        </div>
        {/* 모바일 전용 — 좌측 3줄 초과 방지로 오늘 등락 칩을 손익 줄 아래 우측 정렬(PC는 좌측 인라인) */}
        {!screenshotMode && todayChip && (
          <div className="mt-1 flex justify-end sm:hidden">
            <TodayChangeChip rate={todayChip.rate} label={todayChip.label} className="text-2xs" />
          </div>
        )}
      </div>
    </>
  );
}

// 종목 단일 로우 (인증카드용 — 편집/삭제 버튼 없음)
export function StockRowItem({ stock, color, pct, currentVal, profit, profitRate, maskFn, screenshotMode = false }: StockRowData & { maskFn?: (v: number) => string; screenshotMode?: boolean }) {
  return (
    <div className={`flex items-center gap-3 py-2 ${ASSET_THEME.primary.bgLight} px-2 rounded-md w-full min-w-0`}>
      <StockRowHeader stock={stock} color={color} pct={pct} currentVal={currentVal} profit={profit} profitRate={profitRate} maskFn={maskFn} screenshotMode={screenshotMode} />
    </div>
  );
}

// 주식 요약 헤더
export function StockSummaryHeader({ totalValue, totalProfit, totalProfitRate, currencyGain, maskFn, screenshotMode = false, shotBig = false, displayCurrency, onDisplayCurrencyChange, usdRate = 1, disableUsd = false, todayChip, priceAsOf, countKey }: {
  totalValue: number;
  totalProfit: number;
  totalProfitRate: number;
  currencyGain?: number;
  maskFn?: (v: number) => string;
  screenshotMode?: boolean;
  shotBig?: boolean;
  displayCurrency?: StockDisplayCurrency;
  onDisplayCurrencyChange?: (v: StockDisplayCurrency) => void;
  usdRate?: number;
  disableUsd?: boolean;
  todayChip?: TodayChipView | null;
  /** '언제 시세' 줄(#309) — 상세 주식 탭만 넘긴다(인증카드 DOM 0) */
  priceAsOf?: PriceAsOfLineValue | null;
  /** 굴림 정의 키 — 분류 칩(전체·국내·해외…). 바뀌면 굴림 없이 즉시 교체(5.272 R7) */
  countKey?: string;
}) {
  const currency = displayCurrency ?? "KRW";
  const fmtFull = maskFn ?? ((v: number) => formatByDisplayCurrency(v, currency, usdRate, "full"));
  const fmt = maskFn ?? ((v: number) => formatByDisplayCurrency(v, currency, usdRate));
  const hideAmounts = !!maskFn && maskFn(123456).includes("•");
  return (
    <DetailSummaryHeader
      label="총 주식 평가금액"
      value={totalValue}
      countUp={{ id: `detail:stocks:${countKey ?? "all"}:${currency}`, snapshotKey: currency === "KRW" && (countKey ?? "all") === "all" ? "stocks" : undefined }}
      valueClass={ASSET_THEME.text.default}
      formatFull={fmtFull}
      formatShort={fmt}
      screenshotMode={screenshotMode}
      shotBig={shotBig}
      headerAction={!screenshotMode ? (
        <div className="min-h-7 flex items-center">
          {onDisplayCurrencyChange && (
            <InlineSelector
              size="sm"
              value={currency}
              onChange={onDisplayCurrencyChange}
              options={[{ value: "KRW", label: "원화" }, { value: "USD", label: "달러" }] as const}
              disabledValues={disableUsd ? (["USD"] as const) : undefined}
              disabledTitle="해외주식 보유 시 이용 가능"
              ariaLabel="주식 표시 화폐 선택"
            />
          )}
        </div>
      ) : undefined}
      inline={
        <span className="inline-flex items-baseline gap-x-2 flex-wrap">
          <ProfitMetric
            label="평가손익"
            profit={totalProfit}
            rate={totalProfitRate}
            formatShort={fmt}
            hideAmountSign={hideAmounts}
            screenshotMode={screenshotMode}
            shotBig={shotBig}
            prefix={!screenshotMode && currencyGain !== undefined && currencyGain !== 0
              ? <CurrencyGainHint value={Math.round(currencyGain)} formatter={fmt} />
              : undefined}
          />
          {!screenshotMode && todayChip && (
            <TodayChangeChip rate={todayChip.rate} label={todayChip.label} className="text-xs" />
          )}
        </span>
      }
      footnote={!screenshotMode && priceAsOf ? <PriceAsOfLine value={priceAsOf} className="mt-2" /> : undefined}
    />
  );
}

interface StockCardProps {
  stock: Stock;
  color: string;
  pct: number;
  currentVal: number;
  profit: number;
  profitRate: number;
  isForeign: boolean;
  krwMul: number;
  currencyGain: number;
  currencyGainRate: number;
  linkedLoans: Loan[];
  onDelete: (id: string) => void;
  onDeleteGroup?: (ids: string[]) => void;
  categoryLabels: string[];
  defaultOpen?: boolean;
  onFirstInteract?: () => void;
  isFirstVisit?: boolean;
  subItems?: Stock[];
  exchangeRates?: { USD: number; JPY: number };
  totalValue?: number;
  groupItems?: Stock[];
  marketMap?: Record<string, string>;
  screenshotMode?: boolean;
  shotBig?: boolean;
  maskFn?: (v: number) => string;
  displayCurrency?: StockDisplayCurrency;
  todayChip?: TodayChipView | null;
  /** 내 결정(#245) — 정한 종목만. entry = 차례 행의 점검 한 장 진입(문장·이름표 키) */
  decision?: { kind: DecisionKind; entry: { text: string; labelKey: string } | null };
}

interface SplitItem {
  quantity: string;
  averagePrice: string;
  broker: string;
  avgPriceInKrw: boolean;
}

function SplitStockDialog({ stock, groupItems, open, onClose }: { stock: Stock; groupItems: Stock[]; open: boolean; onClose: () => void }) {
  const { saveData, assetData, exchangeRates } = useAssetData();
  const isForeign = stock.category === "foreign";
  const maxQty = stock.quantity;
  const groupIds = new Set(groupItems.map((s) => s.id));

  const makeInitialItems = (): SplitItem[] => {
    // 이미 증권사 정보가 있으면(분할됐거나 단일 증권사 지정) 기존 항목 로드
    if (groupItems.length > 1 || groupItems[0]?.broker) {
      return groupItems.map((s) => ({
        quantity: String(s.quantity),
        averagePrice: String(s.averagePrice),
        broker: s.broker || "__none__",
        avgPriceInKrw: false,
      }));
    }
    return [
      { quantity: "", averagePrice: String(stock.averagePrice), broker: stock.broker || "__none__", avgPriceInKrw: false },
      { quantity: "", averagePrice: String(stock.averagePrice), broker: "__none__", avgPriceInKrw: false },
    ];
  };

  const [items, setItems] = useState<SplitItem[]>(makeInitialItems);

  const totalEntered = items.reduce((s, it) => {
    const v = parseFloat(it.quantity);
    return s + (isNaN(v) ? 0 : v);
  }, 0);
  const remaining = Math.round((maxQty - totalEntered) * 1e6) / 1e6;
  // 증권사 유니크 검증 — 미지정(__none__) 제외
  const selectedBrokers = items.map((it) => it.broker).filter((b) => b !== "__none__");
  const hasDupBroker = new Set(selectedBrokers).size !== selectedBrokers.length;
  const isValid = items.every((it) => {
    const v = parseFloat(it.quantity);
    return !isNaN(v) && v > 0;
  }) && Math.abs(remaining) < 1e-9 && !hasDupBroker;

  const editHints = useGuardHints(); // 수량·평단 입력 거부 안내(5.246 #533)
  const updateItem = (idx: number, field: keyof SplitItem, val: string | boolean) => {
    setItems((prev) => prev.map((it, i) => i === idx ? { ...it, [field]: val } : it));
  };

  const addRow = () => setItems((prev) => [...prev, { quantity: "", averagePrice: String(stock.averagePrice), broker: "__none__", avgPriceInKrw: false }]);
  const removeRow = (idx: number) => setItems((prev) => prev.filter((_, i) => i !== idx));

  const handleSplit = () => {
    if (!isValid) return;
    const baseStock = groupItems[0];
    const usdRate = exchangeRates.USD;
    const newItems: Stock[] = items.map((it, idx) => {
      let avg = it.averagePrice ? parseFloat(it.averagePrice) : baseStock.averagePrice;
      if (isForeign && it.avgPriceInKrw && usdRate) {
        avg = Math.round(avg / usdRate * 10000) / 10000;
      }
      // 매입환율은 기존 항목 값을 보존(증권사별 환율 덮어쓰기 방지). 새로 추가된 행만 첫 항목 값을 기본 상속
      const existing = groupItems[idx];
      return {
        ...baseStock,
        id: existing?.id ?? `stock_${Date.now()}_${idx}`,
        quantity: parseFloat(it.quantity),
        averagePrice: avg,
        broker: it.broker === "__none__" ? undefined : it.broker,
        purchaseExchangeRate: existing ? existing.purchaseExchangeRate : baseStock.purchaseExchangeRate,
      };
    });
    const otherStocks = assetData.stocks.filter((s) => !groupIds.has(s.id));
    saveData({ ...assetData, stocks: [...otherStocks, ...newItems] });
    toast.success(`${items.length}개 항목으로 나뉘었습니다.`);
    onClose();
  };

  const getAvgPlaceholder = (item: SplitItem) => isForeign && !item.avgPriceInKrw ? `$${stock.averagePrice}` : `₩${(isForeign ? Math.round(stock.averagePrice * exchangeRates.USD) : stock.averagePrice).toLocaleString()}`;

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-sm w-[calc(100vw-2rem)]">
        <DialogHeader>
          <DialogTitle>{stock.name} 나누기</DialogTitle>
        </DialogHeader>
        <div className="space-y-2 py-1">
          <p className="text-sm text-muted-foreground">총 {maxQty.toLocaleString()}주를 항목별로 나눕니다.</p>
          {items.map((it, idx) => (
            <div key={idx} className="rounded-md border border-border dark:border-border/60 bg-muted/5 dark:bg-muted/20 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-muted-foreground">항목 {idx + 1}</span>
                {items.length > 2 && (
                  <Button size="icon" variant="ghost" className="relative size-6 -mr-1 after:absolute after:-inset-2 after:content-['']" aria-label={`항목 ${idx + 1} 삭제`} onClick={() => removeRow(idx)}>
                    <Trash2 className="size-3" />
                  </Button>
                )}
              </div>
              {isForeign && (
                <label className="flex items-center gap-1.5 text-sm text-muted-foreground cursor-pointer select-none w-fit">
                  <Checkbox checked={it.avgPriceInKrw} onCheckedChange={(v) => updateItem(idx, "avgPriceInKrw", !!v)} className="size-3.5" />
                  원화로 입력 (저장 시 달러 환산)
                </label>
              )}
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-sm text-muted-foreground">수량</label>
                  <div className="flex items-center gap-1">
                    <Input
                      className="h-8 text-sm tabular-nums"
                      placeholder="0"
                      value={it.quantity}
                      aria-invalid={editHints.hints[`${idx}-q`] ? true : undefined}
                      aria-describedby={editHints.hints[`${idx}-q`] ? `stock-edit-hint-${idx}-q` : undefined}
                      onChange={(e) => {
                        // 소수점·부호는 조용히 지우지 않고 거부 + 안내(5.246 #533). 국내는 정수, 해외는 소수 허용
                        const next = editHints.guard(`${idx}-q`, e.target.value, String(it.quantity ?? ""), { allowDecimals: isForeign, maxDecimals: isForeign ? 6 : 0, max: QTY_MAX }, "주");
                        if (next !== null) updateItem(idx, "quantity", next);
                      }}
                      onBlur={() => editHints.clear(`${idx}-q`)}
                    />
                    <span className="text-sm text-muted-foreground shrink-0">주</span>
                  </div>
                  <NumberInputHint id={`stock-edit-hint-${idx}-q`} message={editHints.hints[`${idx}-q`] ?? null} />
                </div>
                <div className="space-y-1">
                  <label className="text-sm text-muted-foreground">
                    평단가{isForeign && (it.avgPriceInKrw ? " (KRW)" : " (USD)")}
                  </label>
                  <Input
                    className="h-8 text-sm tabular-nums"
                    placeholder={getAvgPlaceholder(it)}
                    value={it.averagePrice}
                    aria-invalid={editHints.hints[`${idx}-p`] ? true : undefined}
                    aria-describedby={editHints.hints[`${idx}-p`] ? `stock-edit-hint-${idx}-p` : undefined}
                    onChange={(e) => {
                      const usd = isForeign && !it.avgPriceInKrw;
                      const next = editHints.guard(`${idx}-p`, e.target.value, String(it.averagePrice ?? ""), { allowDecimals: usd, maxDecimals: usd ? 3 : 0, max: usd ? USD_PRICE_MAX : KRW_PRICE_MAX }, usd ? "달러" : "원");
                      if (next !== null) updateItem(idx, "averagePrice", next);
                    }}
                    onBlur={() => editHints.clear(`${idx}-p`)}
                  />
                  <NumberInputHint id={`stock-edit-hint-${idx}-p`} message={editHints.hints[`${idx}-p`] ?? null} />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-sm text-muted-foreground">증권사</label>
                <Select value={it.broker} onValueChange={(v) => updateItem(idx, "broker", v)}>
                  <SelectTrigger className="h-8 text-sm w-full"><SelectValue placeholder="선택 안 함" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">선택 안 함</SelectItem>
                    {securitiesFirms.map((g) => g.items.map((f) => (
                      <SelectItem key={f} value={f} className="text-sm">{f}</SelectItem>
                    )))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          ))}
          <Button variant="outline" size="sm" className="w-full h-8 text-sm" onClick={addRow}>+ 항목 추가</Button>
          <p className={`text-sm tabular-nums ${Math.abs(remaining) < 1e-9 ? "text-muted-foreground" : "text-destructive font-semibold"}`}>
            남은 수량: {remaining.toLocaleString()}주
          </p>
          {hasDupBroker && (
            <p className="text-sm text-destructive font-semibold">동일 증권사를 중복 선택할 수 없습니다.</p>
          )}
        </div>
        <DialogFooter className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button size="sm" disabled={!isValid} onClick={handleSplit} style={{ backgroundColor: MAIN_PALETTE[0] }} className="text-white hover:opacity-90 border-none">나누기</Button>
          <Button variant="secondary" size="sm" onClick={onClose}>취소</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function StockDetailGrid({ stock, isForeign, krwMul, currencyGain, currencyGainRate, displayCurrency = "KRW", usdRate = 1, partialRate = false }: {
  stock: Stock; isForeign: boolean; krwMul: number; currencyGain: number; currencyGainRate: number;
  displayCurrency?: StockDisplayCurrency; usdRate?: number;
  partialRate?: boolean; // 합친 행에 매입환율 있음·없음이 섞임 — 지금 환율이 섞인 숫자를 입력값처럼 보이지 않게(#348)
}) {
  // 종목 원통화(primary)와 선택 화폐가 다를 때만 환산 보조줄 노출 (중복 정보 방지)
  const showSecondary = displayCurrency !== stock.currency;
  const secondaryText = (rawValue: number) => {
    const krw = rawValue * krwMul;
    return displayCurrency === "USD" ? formatByDisplayCurrency(krw, "USD", usdRate) : `₩${krw.toLocaleString("ko-KR", { maximumFractionDigits: 0 })}`;
  };
  const currencyGainDisplay = displayCurrency === "USD" ? formatByDisplayCurrency(currencyGain, "USD", usdRate) : formatCurrencyDisplay(Math.round(currencyGain));
  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-4 px-4 py-2.5 gap-4 bg-muted/10 dark:bg-transparent">
        <div>
          <p className={ASSET_THEME.cardDetailLabel}>평단가</p>
          <p className={ASSET_THEME.cardDetailValue}>{formatCurrencyDisplay(stock.averagePrice, stock.currency)}</p>
          {showSecondary && <p className={ASSET_THEME.cardDetailPriceKRW}>{secondaryText(stock.averagePrice)}</p>}
        </div>
        <div>
          <p className={ASSET_THEME.cardDetailLabel}>총 매입금액</p>
          <p className={ASSET_THEME.cardDetailValue}>{formatCurrencyDisplay(stock.averagePrice * stock.quantity, stock.currency)}</p>
          {showSecondary && <p className={ASSET_THEME.cardDetailPriceKRW}>{secondaryText(stock.averagePrice * stock.quantity)}</p>}
        </div>
        <div>
          <div className="flex items-center gap-1.5">
            <p className={ASSET_THEME.cardDetailLabel}>현재가</p>
          </div>
          <p className={ASSET_THEME.cardDetailValueBold} style={{ color: "var(--accent-teal)" }}>{formatCurrencyDisplay(stock.currentPrice, stock.currency)}</p>
          {showSecondary && <p className={ASSET_THEME.cardDetailPriceKRW} style={{ color: "var(--accent-teal)" }}>{secondaryText(stock.currentPrice)}</p>}
        </div>
        <div>
          <p className={ASSET_THEME.cardDetailLabel}>총 평가금액</p>
          <p className={ASSET_THEME.cardDetailValueBold} style={{ color: "var(--accent-teal)" }}>{formatCurrencyDisplay(stock.currentPrice * stock.quantity, stock.currency)}</p>
          {showSecondary && <p className={ASSET_THEME.cardDetailPriceKRW} style={{ color: "var(--accent-teal)" }}>{secondaryText(stock.currentPrice * stock.quantity)}</p>}
        </div>
      </div>
      {isForeign && displayCurrency !== "USD" && (
        <div className="grid grid-cols-2 px-4 py-2.5 gap-4 bg-muted/5 dark:bg-transparent">
          <div>
            <p className={ASSET_THEME.cardDetailLabel}>환차손익</p>
            <p className={`${ASSET_THEME.cardDetailValueBold} ${getProfitLossColor(currencyGain)}`}>
              {currencyGainDisplay}
              <span className="block text-sm font-semibold">({currencyGainRate >= 0 ? "+" : ""}{currencyGainRate.toFixed(2)}%)</span>
            </p>
          </div>
          <div>
            <p className={ASSET_THEME.cardDetailLabel}>매입환율</p>
            <p className={`${ASSET_THEME.cardDetailValue} tabular-nums`}>
              {partialRate
                ? <>일부 미입력 <span className="whitespace-nowrap">(현재환율)</span></>
                : stock.purchaseExchangeRate && stock.purchaseExchangeRate > 0
                ? stock.currency === "JPY" ? `¥100=₩${stock.purchaseExchangeRate.toLocaleString()}` : `$1=₩${stock.purchaseExchangeRate.toLocaleString()}`
                : "미입력 (현재환율)"}
            </p>
          </div>
        </div>
      )}
    </>
  );
}

function TradeActionRow({ stock, onViewTrades }: { stock: Stock; onViewTrades: (id: string) => void }) {
  return (
    <div className="px-3 dark:px-4 py-2 flex items-center gap-2 bg-muted/5 dark:bg-transparent">
      <Button variant="secondary" size="sm" className="h-8 flex-1 text-sm gap-1" onClick={() => dispatchAddTrade(stock.id)}>
        <ArrowLeftRight className="size-3.5" /> 거래입력
      </Button>
      <Button variant="secondary" size="sm" className="h-8 flex-1 text-sm gap-1" onClick={() => onViewTrades(stock.id)}>
        <History className="size-3.5" /> 거래내역
      </Button>
    </div>
  );
}

function SubStockCard({ stock, idx, onDelete, exchangeRates, totalValue, onViewTrades, displayCurrency = "KRW" }: {
  stock: Stock; idx: number; onDelete: (id: string) => void;
  exchangeRates: { USD: number; JPY: number }; totalValue: number;
  onViewTrades: (stockId: string) => void;
  displayCurrency?: StockDisplayCurrency;
}) {
  const [open, setOpen] = useState(false);
  const m = computeStockMetrics(stock, exchangeRates, totalValue, displayCurrency);
  const tone = profitTone(m.profit, m.profitRate);
  const usdRate = exchangeRates.USD;
  const fmt = (v: number) => formatByDisplayCurrency(v, displayCurrency, usdRate);
  const label = stock.broker || `항목 ${idx + 1}`;
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <div data-testid="detail-sub-tile" className={ASSET_THEME.subCard}>
        <div className={`flex items-center gap-1 sm:gap-2 px-1.5 sm:px-3 py-2 ${ASSET_THEME.subCardHeader}`}>
          <CollapsibleTrigger asChild>
            <button className="tap-row flex items-center gap-2 sm:gap-3 flex-1 min-w-0 text-left">
              <ChevronDown className={`size-3.5 sm:size-4 text-muted-foreground flex-shrink-0 tap-chev ${open ? "rotate-180" : ""}`} />
              <div className={`${ASSET_THEME.cardInfoLeft} min-w-0`}>
                <div className={ASSET_THEME.cardInfoTitle}>
                  <span className={`${ASSET_THEME.cardInfoName} truncate !line-clamp-1`}>{label}</span>
                </div>
                <div className={`${ASSET_THEME.cardInfoMeta} flex-wrap`}>
                  <span className="text-sm text-foreground tabular-nums">{stock.quantity.toLocaleString()}주</span>
                  <span className="text-sm text-muted-foreground">·</span>
                  <Badge variant="outline" className={`${ASSET_THEME.categoryBox} text-2xs py-0 leading-tight shrink-0`}>
                    {stockCategories.find((c) => c.value === stock.category)?.shortLabel ?? stock.category}
                  </Badge>
                </div>
              </div>
              <div className="flex flex-col items-end ml-auto mr-2 sm:mr-4 shrink-0">
                <span className="text-sm font-medium text-foreground tabular-nums">{fmt(Math.round(m.currentVal))}</span>
                <span data-testid="profit-text" data-zero={tone.isZero} className={`text-sm font-bold tabular-nums ${tone.colorClass}`}>
                  {tone.sign}{fmt(Math.round(tone.amount))} ({tone.sign}{tone.rate.toFixed(1)}%)
                </span>
              </div>
            </button>
          </CollapsibleTrigger>
        </div>
        <CollapsibleContent>
          <div className={ASSET_THEME.cardExpandBox}>
            <StockDetailGrid stock={stock} isForeign={m.isForeign} krwMul={m.krwMul} currencyGain={m.currencyGain} currencyGainRate={m.currencyGainRate} displayCurrency={displayCurrency} usdRate={usdRate} />
            <TradeActionRow stock={stock} onViewTrades={onViewTrades} />
            <div className={ASSET_THEME.cardActions}>
              <Button size="icon" variant="secondary" className={ASSET_THEME.cardActionButton} title="수정" onClick={() => window.dispatchEvent(new CustomEvent("trigger-edit-stock", { detail: { id: stock.id } }))}>
                <Pencil className="size-3.5" />
              </Button>
              <Button size="icon" variant="secondary" className={ASSET_THEME.cardActionButton} title="삭제" onClick={() => {
                if (!confirm(deleteConfirmMessage(stock.name))) return;
                onDelete(stock.id);
              }}>
                <Trash2 className="size-3.5" />
              </Button>
            </div>
            <div className="px-4 py-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground bg-muted/5 dark:bg-transparent">
              <span className="flex items-center gap-1"><Clock className="size-3" /><span className={`font-medium ${ASSET_THEME.text.default}`}>{formatHoldingPeriod(stock.purchaseDate)} 보유</span></span>
              <span className="flex items-center gap-1"><Calendar className="size-3" /><span className={`font-medium ${ASSET_THEME.text.default}`}>{stock.purchaseDate} 매수</span></span>
              <AnnualizedReturn totalRatePct={m.profitRate} sinceDate={stock.purchaseDate} />
              {stock.description && <span className="w-full text-primary truncate"># {stock.description}</span>}
            </div>
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}

export function StockCard({ stock, color, pct, currentVal, profit, profitRate, isForeign, krwMul, currencyGain, currencyGainRate, linkedLoans, onDelete, onDeleteGroup, categoryLabels, defaultOpen = false, onFirstInteract, subItems, exchangeRates = { USD: 1, JPY: 1 }, totalValue = 0, groupItems, marketMap, screenshotMode = false, shotBig = false, maskFn, displayCurrency = "KRW", todayChip, decision }: StockCardProps) {
  const [open, setOpen] = useState(defaultOpen);
  const usdRate = exchangeRates.USD;
  const [splitOpen, setSplitOpen] = useState(false);
  const hasSubItems = !!subItems && subItems.length > 0;
  const effectiveGroupItems = groupItems ?? [stock];
  // #576: 0주를 뺀 보이는 하위 항목이 1개뿐이면 그 항목을 수정한다(대표 stock.id는 0주 항목일 수 있다). 2개 이상이면 현행대로 막는다
  const editBlocked = hasSubItems && effectiveGroupItems.length > 1 && subItems!.length !== 1;
  const editTargetId = hasSubItems && subItems!.length === 1 ? subItems![0].id : stock.id;

  const { navigate } = useAssetNavigation();
  const setTradeTarget = useTradeViewStore((s) => s.setTarget);
  const setStockPageTarget = useStockPageStore((s) => s.setTarget);
  const setTradesFromStockPage = useStockPageStore((s) => s.setTradesFromStockPage);
  // 종목 한 장(#157) — 누른 행의 그룹(groupKeyOf 기준 groupItems)·누른 시점 원/달러 토글을 그대로 넘긴다
  const openStockPage = () => {
    setStockPageTarget({
      groupStockIds: effectiveGroupItems.map((s) => s.id),
      name: stock.name,
      ticker: stock.ticker || "",
      category: stock.category,
      displayCurrency,
      origin: "stocks",
    });
    navigate({ type: "detail", tab: "stocks-item" });
  };
  const openTrades = (initialStockId: string | null) => {
    setTradesFromStockPage(false); // 거래내역 뒤로 = 상세·주식(종목 한 장에서 연 경우만 종목 한 장)
    setTradeTarget({
      groupStockIds: effectiveGroupItems.map((s) => s.id),
      name: stock.name,
      ticker: stock.ticker || "",
      category: stock.category,
      initialStockId,
    });
    navigate({ type: "detail", tab: "stocks-trades" });
  };

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    onFirstInteract?.();
  };

  // 인증카드 모드 — 헤더 + 비중 그라데이션 바만 노출 (펼침·상세·버튼 미렌더)
  if (screenshotMode) {
    return (
      <div className={`${ASSET_THEME.cardWrapper} mb-3`}>
        <div className={ASSET_THEME_SHOT.cardHeader}>
          <div className={ASSET_THEME_SHOT.cardTriggerButton}>
            <StockRowHeader
              stock={stock}
              color={color}
              pct={pct}
              currentVal={currentVal}
              profit={profit}
              profitRate={profitRate}
              categoryLabels={categoryLabels}
              maskFn={maskFn}
              screenshotMode
              shotBig={shotBig}
            />
          </div>
        </div>
        <div className="h-0.5 w-full bg-muted">
          <div className="h-full" style={{ width: `${pct}%`, backgroundColor: color }} />
        </div>
      </div>
    );
  }

  return (
    <>
      <Collapsible open={open} onOpenChange={handleOpenChange} className={`mb-2 dark:mb-0 ${ASSET_THEME.cardOpenDivider}`}>
        <div className={ASSET_THEME.cardWrapper}>
          <div className={ASSET_THEME.cardHeader}>
            <CollapsibleTrigger asChild>
              <button className={ASSET_THEME.cardTriggerButton}>
                <StockRowHeader stock={stock} color={color} pct={pct} currentVal={currentVal} profit={profit} profitRate={profitRate} categoryLabels={categoryLabels} displayCurrency={displayCurrency} usdRate={usdRate} todayChip={todayChip} decision={decision?.kind} />
                <ChevronDown className={`size-3.5 sm:size-4 text-muted-foreground flex-shrink-0 tap-chev ${open ? "rotate-180" : ""}`} />
              </button>
            </CollapsibleTrigger>
          </div>
          <div className="h-0.5 w-full bg-muted dark:mx-4 dark:mb-3 dark:w-auto dark:rounded-full dark:overflow-hidden">
            <div className="h-full" style={{ width: `${pct}%`, backgroundColor: color }} />
          </div>
          {!open && (
            <div className="h-1.5 bg-muted/20 dark:hidden" />
          )}
          <CollapsibleContent>
            <div className={ASSET_THEME.cardExpandBox}>
              {/* 차례 행만 — 점검 한 장 진입(#245). 종목 한 장 머리와 같은 컴포넌트 */}
              {decision?.entry && (
                <div className="px-4 pt-1 pb-2">
                  <GrowDueEntry name={stock.name} text={decision.entry.text} labelKey={decision.entry.labelKey} at="row" />
                </div>
              )}
              {/* 이름 줄 전체 = 종목 한 장 입구(4.83). 1년 요청은 펼쳤을 때만 — 총 N주는 접힌 행·증권사별 항목이 정본이라 뺐다 */}
              <StockPageEntry
                stock={stock}
                groupItems={effectiveGroupItems}
                displayCurrency={displayCurrency}
                exchangeRates={exchangeRates}
                open={open}
                screenshotMode={screenshotMode}
                categoryLabels={categoryLabels}
                marketLabel={marketMap?.[normalizeTicker(stock)]}
                onOpen={openStockPage}
              />
              <div>
                <StockDetailGrid stock={stock} isForeign={isForeign} krwMul={krwMul} currencyGain={currencyGain} currencyGainRate={currencyGainRate} displayCurrency={displayCurrency} usdRate={usdRate} partialRate={hasMixedPurchaseRate(effectiveGroupItems)} />
              </div>
              {/* 비분할 종목: 라벨형 거래입력·거래내역. 분할 종목은 각 증권사 항목에 노출 */}
              {!hasSubItems && <TradeActionRow stock={stock} onViewTrades={openTrades} />}
              <div className={ASSET_THEME.cardActions}>
                <Button size="icon" variant="secondary" className={ASSET_THEME.cardActionButton} title="증권사별 나누기" onClick={() => setSplitOpen(true)}>
                  <Scissors className="size-3.5" />
                </Button>
                <Button size="icon" variant="secondary" className={`${ASSET_THEME.cardActionButton}${editBlocked ? " !opacity-20 cursor-not-allowed" : ""}`} disabled={editBlocked} title="수정" onClick={() => window.dispatchEvent(new CustomEvent("trigger-edit-stock", { detail: { id: editTargetId } }))}>
                  <Pencil className="size-3.5" />
                </Button>
                <Button size="icon" variant="secondary" className={ASSET_THEME.cardActionButton} title="삭제" onClick={() => {
                  if (!confirm(deleteConfirmMessage(stock.name, { count: effectiveGroupItems.length }))) return;
                  if (effectiveGroupItems.length === 1) {
                    onDelete(effectiveGroupItems[0].id);
                  } else {
                    onDeleteGroup?.(effectiveGroupItems.map((s) => s.id));
                  }
                }}>
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
              {linkedLoans.length > 0 && (
                <div className={ASSET_THEME.cardLoanSection}>
                  <p className={ASSET_THEME.cardLoanTitle}><CreditCard className="size-3" />주식담보대출</p>
                  {linkedLoans.map((loan) => (
                    <div key={loan.id} className={ASSET_THEME.cardLoanItem}>
                      <span className={ASSET_THEME.cardLoanName}>{loan.name}</span>
                      <div className="flex items-center gap-2 flex-shrink-0 ml-2">
                        <span className={`font-bold tabular-nums ${ASSET_THEME.liability}`}>-{formatByDisplayCurrency(loan.balance, displayCurrency, usdRate, "full")}</span>
                        <span className={ASSET_THEME.cardLoanRate}>{loan.interestRate}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {!hasSubItems && (
                <div className={`px-4 py-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground ${ASSET_THEME.cardSectionMeta}`}>
                  <span className="flex items-center gap-1"><Clock className="size-3" /><span className={`font-medium ${ASSET_THEME.text.default}`}>{formatHoldingPeriod(stock.purchaseDate)} 보유</span></span>
                  <span className="flex items-center gap-1"><Calendar className="size-3" /><span className={`font-medium ${ASSET_THEME.text.default}`}>{stock.purchaseDate} 매수</span></span>
                  <AnnualizedReturn totalRatePct={profitRate} sinceDate={stock.purchaseDate} />
                  {stock.description && <span className="w-full text-primary truncate"># {stock.description}</span>}
                </div>
              )}
              {hasSubItems && (
                <div data-testid="detail-subitems" className={`px-3 py-2.5 space-y-1.5 ${ASSET_THEME.subItemsWell}`}>
                  <p className="text-sm font-semibold text-muted-foreground px-1 pb-0.5">증권사별 항목</p>
                  {subItems!.map((sub, idx) => (
                    <SubStockCard key={sub.id} stock={sub} idx={idx} onDelete={onDelete} exchangeRates={exchangeRates} totalValue={totalValue} onViewTrades={openTrades} displayCurrency={displayCurrency} />
                  ))}
                </div>
              )}
            </div>
          </CollapsibleContent>
        </div>
      </Collapsible>
      {splitOpen && <SplitStockDialog stock={stock} groupItems={effectiveGroupItems} open={splitOpen} onClose={() => setSplitOpen(false)} />}
    </>
  );
}

// 카테고리 탭 + 비중바 + 종목 목록 — 주식 상세/인증카드 공통 영역
export interface StockCategorySectionProps {
  activeCategory: string;
  onCategoryChange: (cat: string) => void;
  filteredStocks: Stock[];
  totalValue: number;
  barItems: { stock: Stock; value: number; color: string }[];
  barColors: string[];
  emptyMessage?: string;
  screenshotMode: boolean;
  /** 캡처 저장 PNG 전용 — 텍스트 ×SHOT_BIG_SCALE */
  shotBig?: boolean;
  renderItem: (stock: Stock, isFirstOverall: boolean, color: string) => React.ReactNode;
  /** 종목 리스트 최대 노출 개수 — 초과분은 "외 N종목" 요약행. 비중바도 같은 개수로 축약(인증카드용) */
  maxItems?: number;
  /** 일반 화면(screenshotMode 아님) 비중 바·범례 최대 칸 수(5.171) — 종목이 이보다 많으면 상위 (legendMax−1) + `그 외 N종목`. 목록은 줄이지 않는다 */
  legendMax?: number;
  /** PC(lg 1024px 이상) 최대 칸 수(5.204) — 상위 (N−1) + `그 외`, 비중 2% 미만은 순위 안이어도 `그 외`로 합산. 미지정 시 legendMax 그대로. 첫 렌더는 모바일 규칙 → 마운트 후 전환 */
  legendMaxWide?: number;
  /** 금액 마스킹 함수(인증카드 "금액 표시" 오프) — "외 N종목" 요약행 금액에 적용 */
  maskFn?: (v: number) => string;
  /** "외 N종목" 손익 합산용 — 미전달 시 요약행은 평가금액만 노출 */
  exchangeRates?: { USD: number; JPY: number };
  /** 목록 박스 아래 `다 판 종목` 구역(#576) — 상세·주식 화면만 넘긴다. 인증카드는 넘기지 않아 DOM 0 */
  soldOutSlot?: React.ReactNode;
}

export function StockCategorySection({
  activeCategory,
  onCategoryChange,
  filteredStocks,
  totalValue,
  barItems,
  barColors,
  emptyMessage = "등록된 주식이 없습니다.",
  screenshotMode = false,
  shotBig = false,
  renderItem,
  maxItems,
  legendMax,
  legendMaxWide,
  maskFn,
  exchangeRates,
  soldOutSlot,
}: StockCategorySectionProps) {
  // 서버·첫 렌더 false(= 모바일 규칙, 하이드레이션 일치) → 마운트 후 lg 이상이면 PC 규칙
  const isWide = useMediaQuery("(min-width: 1024px)");
  const colorOf = (stock: Stock) => {
    const idx = barItems.findIndex((b) => b.stock.id === stock.id);
    return idx >= 0 ? barColors[idx] : MAIN_PALETTE[0];
  };
  const shotTok = shotBig ? ASSET_THEME_SHOT_BIG : ASSET_THEME_SHOT;
  const legendTextCls = screenshotMode ? shotTok.legendText : "text-sm";

  return (
    <div className={`${screenshotMode ? "px-0" : "px-1 sm:px-2"} space-y-3`}>
      {/* 비중 바 — maxItems 지정 시 상위 N개 + "기타" 집계(인증카드 축약).
          범례(색점 + 이름 + 비중%)는 주식 탭·인증카드 공통으로 노출한다.
          인증카드는 캡처 폭 480px 고정이라 반응형 대신 SHOT 토큰 값을 쓴다(R25). */}
      {barItems.length > 0 && totalValue > 0 && (() => {
        // 일반 화면 legendMax(5.171): N > legendMax면 상위 legendMax−1 + 그 외(기존 그 외 경로·계산 재사용). 인증카드는 maxItems 경로 그대로
        const legendCut = screenshotMode ? undefined : legendCutCount(barItems.map((b) => b.value), totalValue, { wide: isWide, legendMax, legendMaxWide });
        const barCut = legendCut ?? maxItems;
        const barShown = barCut ? barItems.slice(0, barCut) : barItems;
        const barRest = barCut ? barItems.slice(barCut) : [];
        const restValue = barRest.reduce((s, b) => s + b.value, 0);
        const restPct = (restValue / totalValue) * 100;
        // 인증카드(screenshotMode)는 포트폴리오와 같은 그 외 색(SHARE_ETC_COLOR), 상세 화면은 기존 회색 유지
        const ETC_COLOR = screenshotMode ? SHARE_ETC_COLOR : "#9ca3af";
        // 표시 폭만 최소 비중 보장(그 외 구간 포함 5개 이하일 때, 숫자는 실제 값 — #148)
        const barWidths = displayShareWidths([...barShown.map((b) => b.value), ...(barRest.length > 0 && restPct > 0 ? [restValue] : [])], { total: totalValue });
        return (
          <div className="space-y-2">
            <div className="flex h-6 w-full rounded-full overflow-hidden gap-px">
              {barShown.map(({ stock, value: v, color }, idx) => {
                const pct = (v / totalValue) * 100;
                return (
                  <div key={stock.id} className="overflow-hidden" style={{ width: `${barWidths[idx]}%`, backgroundColor: color }} title={`${stock.name}: ${pct.toFixed(1)}%`} />
                );
              })}
              {barRest.length > 0 && restPct > 0 && (
                <div className="overflow-hidden" style={{ width: `${barWidths[barShown.length]}%`, backgroundColor: ETC_COLOR }} title={`그 외: ${restPct.toFixed(1)}%`} />
              )}
            </div>
            <div data-testid={screenshotMode ? undefined : "stock-legend"} className={screenshotMode ? ASSET_THEME_SHOT.legendGrid : "grid grid-cols-2 sm:grid-cols-4 gap-x-4 max-[360px]:gap-x-2 gap-y-2 px-2"}>
              {barShown.map(({ stock, value: v, color }) => {
                const pct = (v / totalValue) * 100;
                return (
                  <div key={stock.id} data-testid={screenshotMode ? undefined : "stock-legend-item"} className={`flex items-center gap-1${screenshotMode ? "" : " min-w-0"}`}>
                    <span className="size-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: color }} />
                    <span className={`${legendTextCls} text-foreground truncate`}>{stock.name}</span>
                    {/* % 글자는 foreground — 팔레트 색 글자는 라이트에서 4.5:1 미달(5.174). 색은 점·막대가 전한다 */}
                    <span className={`${legendTextCls} text-foreground font-bold tabular-nums shrink-0`}>{pct.toFixed(1)}%</span>
                  </div>
                );
              })}
              {barRest.length > 0 && restPct > 0 && (
                <div data-testid={screenshotMode ? undefined : "stock-legend-rest"} data-count={screenshotMode ? undefined : barRest.length} className="flex items-center gap-1">
                  <span className="size-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: ETC_COLOR }} />
                  <span className={`${legendTextCls} text-muted-foreground ${screenshotMode ? "truncate" : "whitespace-nowrap shrink-0"}`}>그 외 {barRest.length}종목</span>
                  <span className={`${legendTextCls} font-bold shrink-0 text-muted-foreground${screenshotMode ? "" : " tabular-nums"}`}>{restPct.toFixed(1)}%</span>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* 종목 리스트 — 주식 상세/인증카드 공통 */}
      {filteredStocks.length === 0 ? (
        <div className="flex h-36 items-center justify-center rounded-lg border border-dashed">
          <p data-testid="stock-empty-message" className="text-muted-foreground text-sm">{emptyMessage}</p>
        </div>
      ) : (() => {
        const shown = maxItems ? filteredStocks.slice(0, maxItems) : filteredStocks;
        const rest = maxItems ? filteredStocks.slice(maxItems) : [];
        const restValue = rest.reduce((sum, s) => sum + (barItems.find((b) => b.stock.id === s.id)?.value ?? 0), 0);
        // 종합 수익률 = (Σ평가 − Σ원가) / Σ원가 — 개별 수익률 평균이 아님(useFilteredStockData와 동일 공식).
        // 상장폐지 종목은 총계 기준과 맞추기 위해 합산에서 제외한다.
        const restActive = exchangeRates ? rest.filter((s) => s.inactiveStatus !== "delisted") : [];
        const restCost = restActive.reduce((sum, s) => sum + computeStockMetrics(s, exchangeRates!).cost, 0);
        const restCurrentVal = restActive.reduce((sum, s) => sum + computeStockMetrics(s, exchangeRates!).currentVal, 0);
        const restProfit = restCurrentVal - restCost;
        const restProfitRate = restCost > 0 ? (restProfit / restCost) * 100 : 0;
        const restTone = profitTone(restProfit, restProfitRate);
        const fmt = maskFn ?? formatShortCurrency;
        const hideAmounts = !!maskFn && maskFn(123456).includes("•");
        const restAmountCls = screenshotMode ? shotTok.cardAmountMain : ASSET_THEME.cardAmountMain;
        const restSubCls = screenshotMode ? `${shotTok.bodyText} font-bold tabular-nums` : ASSET_THEME.cardAmountSub;
        // 범례~목록 간격: 일반 화면 16px(5.171, 위 블록 space-y-4와 같은 리듬) / 인증카드 40px 그대로
        return (
          <div data-testid="detail-list-box-stocks" className={`space-y-2 ${screenshotMode ? "mt-10 " : `mt-4 ${ASSET_THEME.listBox}`}`}>
            {shown.map((s, i) => renderItem(s, i === 0, colorOf(s)))}
            {/* "외 N종목" 요약 — 별도 박스를 두지 않고 위 종목 카드와 같은 래퍼·아이콘 자리(spacer)를 써서 좌우·상하 정렬을 맞춘다 */}
            {rest.length > 0 && (
              <div className={ASSET_THEME.cardWrapper}>
                <div className={screenshotMode ? ASSET_THEME_SHOT.cardHeader : ASSET_THEME.cardHeader}>
                  <div className={screenshotMode ? ASSET_THEME_SHOT.cardTriggerButton : ASSET_THEME.cardTriggerButton}>
                    <span className={`${screenshotMode ? shotTok.icon : "size-6 sm:size-7"} shrink-0`} aria-hidden />
                    <div className={`${ASSET_THEME.cardInfoLeft} min-w-0`}>
                      <span className={`${screenshotMode ? shotTok.bodyText : "text-sm"} text-muted-foreground`}>그 외 {rest.length}종목</span>
                    </div>
                    <div className={ASSET_THEME.cardInfoRight}>
                      <p className={`${restAmountCls} ${ASSET_THEME.text.default}`}>{fmt(restValue)}</p>
                      {exchangeRates && restCost > 0 && (
                        <div data-testid="profit-text" data-zero={restTone.isZero} className={ASSET_THEME.cardAmountProfitRow}>
                          <span className={`${restSubCls} ${restTone.colorClass}`}>
                            {!hideAmounts && restTone.sign}{fmt(Math.round(restTone.amount))}
                          </span>
                          <span className={`${restSubCls} ${restTone.colorClass}`}>({restTone.sign}{restTone.rate.toFixed(1)}%)</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}
      {soldOutSlot}
    </div>
  );
}

// 다 판 종목 줄 처음 펼침 — 페이지 수명당 1회(저장 키 0). 티커·종목명·수량·금액·개수는 보내지 않는다(#576)
let soldOutOpenSent = false;
/** 테스트 전용 — 세션당 1회 플래그 초기화 */
export function __resetSoldOutOpenSent() { soldOutOpenSent = false; }

// `다 판 종목 N` 접힘 줄 + 펼친 행(이름·티커). 행 누름 = 종목 한 장, 삭제 = 기존 확인 문구·keepTx 삭제 그대로(#576)
export function SoldOutSection({ items, groupedStocks, groupKeyOf, onDelete, onDeleteGroup }: {
  items: Stock[];
  groupedStocks: Map<string, Stock[]>;
  groupKeyOf: (s: Stock) => string;
  onDelete: (id: string) => void;
  onDeleteGroup: (ids: string[]) => void;
}) {
  const { navigate } = useAssetNavigation();
  const setStockPageTarget = useStockPageStore((s) => s.setTarget);
  if (items.length === 0) return null;
  const sorted = [...items].sort((a, b) => a.name.localeCompare(b.name, "ko"));
  const openPage = (stock: Stock, groupItems: Stock[], displayCurrency: StockDisplayCurrency = "KRW") => {
    setStockPageTarget({
      groupStockIds: groupItems.map((s) => s.id),
      name: stock.name,
      ticker: stock.ticker || "",
      category: stock.category,
      displayCurrency,
      origin: "stocks",
    });
    navigate({ type: "detail", tab: "stocks-item" });
  };
  const handleToggle = (open: boolean) => {
    if (!open || soldOutOpenSent) return;
    soldOutOpenSent = true;
    if (!isPreviewEnv()) track("feature_use", { category: "sold_out_list", method: "open" });
  };
  return (
    <div data-testid="sold-out-section" data-screenshot-hide className="mt-5">
      <FoldPanel
        testId="sold-out"
        onToggle={handleToggle}
        buttonClassName="px-1 text-sm font-semibold text-foreground/70 hover:text-foreground"
        label={<>다 판 종목 <span data-testid="sold-out-count" className="tabular-nums">{sorted.length}</span></>}
      >
        <div className={`pt-1 space-y-2 ${ASSET_THEME.listBox} dark:divide-y dark:divide-border/40`}>
          {sorted.map((stock) => {
            const groupItems = groupedStocks.get(groupKeyOf(stock)) ?? [stock];
            const del = () => {
              if (!confirm(deleteConfirmMessage(stock.name, { count: groupItems.length }))) return;
              if (groupItems.length === 1) onDelete(groupItems[0].id);
              else onDeleteGroup(groupItems.map((s) => s.id));
            };
            return (
              <div key={stock.id} data-testid={`sold-out-row-${stock.id}`} className="flex items-center gap-3 px-3 dark:px-4 py-2.5 dark:py-3 rounded-lg dark:rounded-none bg-muted/20 dark:bg-transparent">
                <button
                  type="button"
                  data-testid={`sold-out-open-${stock.id}`}
                  aria-label={`${stock.name} 종목 보기`}
                  onClick={() => openPage(stock, groupItems)}
                  className="flex flex-1 min-w-0 min-h-10 items-center gap-2 text-left rounded-md hover:bg-muted/40 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  <span className="text-sm font-medium truncate">{stock.name}</span>
                  {stock.ticker && <span className="text-xs text-muted-foreground tabular-nums shrink-0">{stock.ticker}</span>}
                  <ChevronRight aria-hidden className="size-4 text-muted-foreground ml-auto shrink-0" />
                </button>
                <Button size="icon" variant="secondary" data-testid={`sold-out-delete-${stock.id}`} aria-label={`${stock.name} 삭제`} className={`${ASSET_THEME.cardActionButton} relative shrink-0 after:absolute after:-inset-[5px] sm:after:-inset-[3px] after:content-['']`} title="삭제" onClick={del}>
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            );
          })}
        </div>
      </FoldPanel>
    </div>
  );
}

// `상세·주식·내 결정 보임`(#245) — 페이지 수명당 1회(저장 키 0)
let decisionViewSent = false;

// labelStore = 테스트가 이름표 값을 직접 넣는 자리(정적 렌더는 effect가 돌지 않아 훅이 늘 읽기 전이다 — 점검 블록 store 선례)
export function StockTab({ labelStore, showSoldOut = true }: { labelStore?: { labels: StockLabels; ready: boolean }; /** 다 판 종목 줄 표시(#576) — 공유로 받은 화면 등 읽기 전용에서는 false로 DOM에서 뺀다 */ showSoldOut?: boolean } = {}) {
  const { assetData, deleteStock, deleteStocks, saveData } = useAssetData();
  const ownLabelStore = useStockLabelsRead();
  const { labels, ready: labelsReady } = labelStore ?? ownLabelStore;
  const [growNow] = useState(() => Date.now());
  const { navigate } = useAssetNavigation();
  const [activeCategory, setActiveCategory] = useState("all");
  const [hasInteracted, setHasInteracted] = useState(() => {
    try { return !!localStorage.getItem(STORAGE_KEYS.collapsibleUsed); } catch { return true; }
  });
  const [displayCurrency, setDisplayCurrency] = useState<StockDisplayCurrency>(() => {
    try { return localStorage.getItem(STORAGE_KEYS.stockDisplayCurrency) === "USD" ? "USD" : "KRW"; } catch { return "KRW"; }
  });

  // 해외주식(환율 적용 대상) 보유 여부 — 없으면 달러 선택 불가, 원화로 고정
  const hasForeignStock = useMemo(
    () => assetData.stocks.some((s) => s.category === "foreign" && s.currency !== "KRW"),
    [assetData.stocks],
  );
  // 원/달러 기능은 "해외" 카테고리 탭에서만 노출·적용
  const showCurrencyToggle = activeCategory === "foreign" && hasForeignStock;
  const effectiveDisplayCurrency: StockDisplayCurrency = showCurrencyToggle ? displayCurrency : "KRW";

  const handleDisplayCurrencyChange = (v: StockDisplayCurrency) => {
    setDisplayCurrency(v);
    try { localStorage.setItem(STORAGE_KEYS.stockDisplayCurrency, v); } catch { /* ignore */ }
  };

  // 비해외주식의 currency/purchaseExchangeRate 정리 (1회성 마이그레이션)
  useEffect(() => {
    const dirty = assetData.stocks.filter(
      (s) => s.category !== "foreign" && (s.currency !== "KRW" || s.purchaseExchangeRate != null)
    );
    if (dirty.length === 0) return;
    const fixed = assetData.stocks.map((s) => {
      if (s.category === "foreign") return s;
      const next = { ...s, currency: "KRW" as const };
      delete next.purchaseExchangeRate;
      return next;
    });
    // saveData 유지 — API 파생값이 아니라 실제 사용자 데이터(currency·purchaseExchangeRate)를
    // 정정하는 것이라 타 기기 전파가 옳고, dirty가 비면 1회로 수렴한다.
    // refreshData()로 바꾸면 진행 중 시세 sync를 abort하고 saveSnapshotsBlockedRef를 세워
    // 그 세션의 오늘자 스냅샷 저장이 통째로 스킵된다(해제는 syncTodayStockPrices 안에서만 일어남).
    saveData({ ...assetData, stocks: fixed });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFirstInteract = () => {
    if (hasInteracted) return;
    setHasInteracted(true);
    try { localStorage.setItem(STORAGE_KEYS.collapsibleUsed, "1"); } catch { /* ignore */ }
  };

  const visibleCategories = useMemo(() => {
    // 보유 중인 묶음이 하나 이상 있는 분류만(#576 — 0주만 남은 분류는 칩 없음)
    const activeCats = heldCategories(assetData.stocks);
    return CATEGORY_TABS.filter((tab) => {
      if (tab.value === "all") return true;
      return activeCats.has(tab.value);
    });
  }, [assetData.stocks]);

  useEffect(() => {
    if (!visibleCategories.some((tab) => tab.value === activeCategory)) {
      setActiveCategory("all");
    }
  }, [visibleCategories, activeCategory]);

  const { groupedStocks, groupKeyOf, mergedStocks, soldOutStocks, totalValue, totalProfit, totalProfitRate, barItems, barColors, summary, exchangeRates, refData, todayChip, marketMap } =
    useFilteredStockData(activeCategory, effectiveDisplayCurrency);
  // '언제 시세'(#309) — 지금 고른 분류 탭 종목 기준(전체 탭 = 홈과 같은 값)
  const tabStocks = useMemo(
    () => (activeCategory === "all" ? assetData.stocks : assetData.stocks.filter((s) => s.category === activeCategory)),
    [assetData.stocks, activeCategory],
  );
  const priceAsOf = usePriceAsOfLine(tabStocks);

  const getCategoryLabel = (cat: string) => stockCategories.find((c) => c.value === cat)?.label ?? cat;

  // 내 결정(#245) — 점검 칸 주식 보기와 같은 행을 1번 만들어(buildBoardRows) 행 표시·차례 진입이 함께 읽는다. 새 판정 0.
  // 차례·%는 티커 전체·원화 기준이다(카테고리 탭·달러 보기의 부분 묶음과 다를 수 있다 — 정본은 점검 칸)
  const boardRows = useMemo(
    () => buildBoardRows(assetData.stocks, exchangeRates, labels, growNow, assetData.transactions ?? []),
    [assetData.stocks, assetData.transactions, exchangeRates, labels, growNow],
  );
  const decisions = useMemo(() => (labelsReady ? decisionRowsOf(boardRows) : null), [labelsReady, boardRows]);
  const decisionOf = (stock: Stock) => {
    if (!decisions || !stock.ticker || stock.inactiveStatus === "delisted" || !(stock.quantity > 0)) return undefined;
    const key = normalizeTicker(stock);
    const row = isStockLabelKey(key) ? decisions.get(key) : undefined;
    if (!row) return undefined;
    const text = dueEntryText(row);
    return { kind: decisionKindOf(row), entry: text ? { text, labelKey: key } : null };
  };

  // 관찰용 `·내 결정 보임` — 이름표를 읽은 뒤 지금 목록에 정한 종목 행이 1개 이상이면 1회(표시를 그렸는지가 아니라 — 390 미만 비차례 행은 표시를 안 그린다)
  const hasDecisionRow = !!decisions && mergedStocks.some((st) => decisionOf(st) !== undefined);
  useEffect(() => {
    if (!hasDecisionRow || decisionViewSent) return;
    decisionViewSent = true;
    if (!isPreviewEnv()) track("feature_use", { category: "stock_decision_view" });
  }, [hasDecisionRow]);

  const handleDelete = (id: string) => {
    toast.success("삭제되었습니다.");
    deleteStock(id);
  };

  const handleDeleteGroup = (ids: string[]) => {
    deleteStocks(ids);
    toast.success("삭제되었습니다.");
  };

  return (
    <Card className={ASSET_THEME.contentCard}>
      <CardHeader className={ASSET_THEME.contentPad}>
        <CardTitle className={PAGE_TITLE}>주식</CardTitle>
      </CardHeader>
      <CardContent className={`space-y-4 ${ASSET_THEME.contentPad}`}>
        {/* 요약 헤더 */}
        <StockSummaryHeader
          totalValue={totalValue}
          totalProfit={totalProfit}
          totalProfitRate={totalProfitRate}
          currencyGain={effectiveDisplayCurrency === "USD" ? 0 : (activeCategory === "foreign" || activeCategory === "all" ? summary.stockCurrencyGain : 0)}
          displayCurrency={effectiveDisplayCurrency}
          onDisplayCurrencyChange={activeCategory === "foreign" ? handleDisplayCurrencyChange : undefined}
          usdRate={exchangeRates.USD}
          disableUsd={!hasForeignStock}
          todayChip={todayChip}
          priceAsOf={priceAsOf}
          countKey={activeCategory}
        />

        {/* 내 주식 도구 타일(X-Ray 1개, 4.83·5.170·5.171 — 인증카드 제외) */}
        <StockToolTiles stocks={assetData.stocks} exchangeRates={exchangeRates} />

        {/* 카테고리 selector — 목록은 늘 평가금 순(#288 R1). 부동산·현금·대출과 같은 줄(5.178 이관: 끝 페이드·조밀·선택/포커스 스크롤) */}
        <CategoryScrollRow value={activeCategory} onChange={setActiveCategory} options={visibleCategories} ariaLabel="주식 카테고리 선택" testId="stock-category-row" />

        {/* 증권사별 합계(#319) — 묶음 2개 이상일 때만, 접힘 기본. 지금 탭·달러 보기 기준. 인증카드 DOM 0.
            현금 줄(#335)은 '전체' 탭에서만 — 현금은 계좌 유형이 없어 국내·해외·IRP 등 탭에 붙이면 오해된다 */}
        <BrokerTotalsBlock stocks={tabStocks} exchangeRates={exchangeRates} displayCurrency={effectiveDisplayCurrency} cash={activeCategory === "all" ? assetData.cash : undefined} />

        {/* 비중바 + 종목 목록 (인증카드과 공통) — 범례는 최대 4칸(상위 3 + 그 외, 5.171), 행마다 비중 % */}
        <StockCategorySection
          activeCategory={activeCategory}
          onCategoryChange={setActiveCategory}
          filteredStocks={mergedStocks}
          totalValue={totalValue}
          barItems={barItems}
          barColors={barColors}
          emptyMessage={showSoldOut && soldOutStocks.length > 0 ? "지금 가진 주식이 없어요" : undefined}
          soldOutSlot={showSoldOut ? <SoldOutSection items={soldOutStocks} groupedStocks={groupedStocks} groupKeyOf={groupKeyOf} onDelete={handleDelete} onDeleteGroup={handleDeleteGroup} /> : null}
          screenshotMode={false}
          legendMax={4}
          legendMaxWide={8}
          renderItem={(stock, isFirst, color) => {
            const groupKey = groupKeyOf(stock);
            const groupItems = groupedStocks.get(groupKey) ?? [stock];
            const m = computeStockMetrics(stock, exchangeRates, totalValue, effectiveDisplayCurrency);
            const linkedLoans = groupItems.flatMap((s) => assetData.loans.filter((l) => l.linkedStockId === s.id));
            const categoryLabels = Array.from(new Set(groupItems.map((s) => s.category))).map(getCategoryLabel);
            // 종목별 오늘 등락 — 현지 통화 가격 등락률(같은 티커 묶음 = 한 값). 두 종가를 못 구하면 칩 없음
            const rowChip = computeTodayChip(groupItems, refData, exchangeRates);
            const rowTodayChip = rowChip ? { rate: rowChip.rate, label: todayChipLabel(rowChip, "row") } : null;
            return (
              <StockCard
                key={groupKey}
                stock={stock}
                color={color}
                pct={m.pct}
                currentVal={m.currentVal}
                profit={m.profit}
                profitRate={m.profitRate}
                todayChip={rowTodayChip}
                isForeign={m.isForeign}
                krwMul={m.krwMul}
                currencyGain={m.currencyGain}
                currencyGainRate={m.currencyGainRate}
                linkedLoans={linkedLoans}
                onDelete={handleDelete}
                onDeleteGroup={handleDeleteGroup}
                categoryLabels={categoryLabels}
                defaultOpen={isFirst && !hasInteracted}
                onFirstInteract={isFirst && !hasInteracted ? handleFirstInteract : undefined}
                isFirstVisit={isFirst && !hasInteracted}
                subItems={groupItems.length > 1 || (groupItems.length > 0 && !!groupItems[0]?.broker) ? visibleSubItems(groupItems) : undefined}
                groupItems={groupItems}
                exchangeRates={exchangeRates}
                totalValue={totalValue}
                marketMap={marketMap}
                displayCurrency={effectiveDisplayCurrency}
                decision={decisionOf(stock)}
              />
            );
          }}
        />
      </CardContent>
    </Card>
  );
}
