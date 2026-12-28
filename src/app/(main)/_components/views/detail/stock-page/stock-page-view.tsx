"use client";

// 종목 한 장(#157) — 한 종목의 가격 흐름 + 합산 평단선 + 매수 점. 나만 보는 화면(캡처·공유 대상 아님).
// 머리 값은 상세·주식 행과 같은 계산(buildStockGroupHead), 새 숫자는 차트 구간 등락 하나뿐이다.
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LoadingNote, LOADING_LABEL } from "@/components/ui/loading-note";
import { SKELETON_FILL } from "@/components/ui/skeleton";
import { ASSET_THEME, getProfitLossColor } from "@/config/theme";
import { stockCategories } from "@/config/asset-options";
import { useAssetData } from "@/contexts/asset-data-context";
import { usePriceHistory } from "@/hooks/use-price-history";
import { normalizeTicker } from "@/lib/finance/finance-service";
import type { PriceRange } from "@/lib/finance/price-history";
import {
  buildStockGroupHead,
  buildTradeMarkers,
  computePriceChange,
  signedRate,
  hasPriceFlow,
  pickBuyTransactions,
  placeBuyDots,
} from "@/lib/finance/stock-page";
import { STORAGE_KEYS } from "@/lib/local-storage";
import { useStockPageStore } from "@/stores/stock-page-store";
import { useTradeViewStore } from "@/stores/trade-view-store";
import { InlineSelector } from "../../../layout/ui/inline-selector";
import { SECTION } from "../../../layout/ui/report-section";
import { toHash, useAssetNavigation } from "../../../layout/navigation/navigation-context";
import { BODY_ENTER } from "../../activity/change-hero";
import { formatCurrencyDisplay, formatByDisplayCurrency } from "../asset-detail-tabs";
import { formatPriceByCurrency } from "@/lib/number-utils";
import { fmtDot, PriceChart } from "./price-chart";
import { ForumBlock } from "../forum/forum-block";
import { factsFromPoints } from "@/lib/forum/client";
import { useStockLabelsRead } from "@/hooks/use-stock-labels";
import { isStockLabelKey, type StockLabels } from "@/lib/asset/stock-labels";
import { buildBoardRows } from "@/lib/asset/grow-board";
import { decisionRowsOf, dueEntryText, headDecisionOf, type HeadDecision } from "@/lib/asset/grow-decision";
import { DOT_WRAP_FIRST, DOT_WRAP_ROW, DotLead } from "../../../layout/ui/dot-wrap";
import { GrowDueEntry } from "../../activity/grow-due-entry";
import { useDividendData } from "../../activity/use-dividend-data";
import { nextDividendMonth } from "@/lib/finance/dividend-calc";
import { stockPageDividendYield } from "@/lib/finance/dividend-yield";
import { formatPriceByMode } from "@/lib/number-utils";
import { kstTodayString } from "@/lib/asset/import-inherit";
import { TRANSACTION_RETENTION_YEARS } from "@/lib/trade/trade-utils";
import { track } from "@/lib/analytics/ga";
import { isPreviewEnv } from "@/lib/cloud-sync/config";
import type { Stock } from "@/types/asset";
import { CountUp } from "@/components/ui/count-up";
import { useDetailCountFrom } from "@/lib/count-from";

const RANGE_OPTIONS: { value: PriceRange; label: string; testId: string }[] = [
  { value: "1y", label: "1년", testId: "stock-page-range-1y" },
  { value: "5y", label: "5년", testId: "stock-page-range-5y" },
];
const RANGE_LABEL: Record<PriceRange, string> = { "1y": "1년", "5y": "5년" };
const BOX_H = "h-48 min-[375px]:h-52 lg:h-72";
const STOCKS_VIEW = { type: "detail", tab: "stocks" } as const;

export function StockPageView() {
  const { assetData } = useAssetData();
  const target = useStockPageStore((s) => s.target);
  const { navigate } = useAssetNavigation();

  const groupStocks = useMemo(
    () => (target ? assetData.stocks.filter((s) => target.groupStockIds.includes(s.id)) : []),
    [assetData.stocks, target],
  );
  const missing = !target || groupStocks.length === 0;

  // 새로고침·직접 URL·그룹 종목 삭제 — 상세·주식으로(주소를 바꿔 뒤로가기가 이 화면으로 되돌아오지 않게)
  useEffect(() => {
    if (!missing) return;
    window.history.replaceState(null, "", toHash(STOCKS_VIEW));
    navigate(STOCKS_VIEW);
  }, [missing, navigate]);

  if (missing) return null;
  return <StockPageBody target={target} />;
}

/**
 * 머리의 내 결정 문장(#245) — `{내 결정} · {정한 날 대비|점검일 대비} {%} · {조건 절}`. 읽기 전용(결정·조건은 점검 칸에서만 바꾼다).
 * 조각 단위로만 줄이 바뀌고 줄 끝에 가운뎃점이 남지 않는다(dot-wrap). 조건 절은 폭이 모자라면 `또는` 앞에서만 끊긴다.
 * 360 미만에서 하한·상한이 둘 다면 조건 절을 뺀다(그대로 두면 3줄)
 */
export function StockPageDecision({ value }: { value: HeadDecision }) {
  const s = value.since;
  const [planHead, planTail] = value.plan?.both ? value.plan.value.split(" 또는 ") : [value.plan?.value ?? "", ""];
  return (
    <p
      data-testid="stock-page-decision"
      data-kind={value.kind}
      data-since={s.state}
      className={`-mt-2 flex flex-wrap gap-x-1 gap-y-0.5 text-sm text-muted-foreground tabular-nums ${DOT_WRAP_ROW}`}
    >
      <span className={`whitespace-nowrap font-semibold text-foreground ${DOT_WRAP_FIRST}`}>{value.label}</span>
      {s.state === "today" && <span className="whitespace-nowrap"><DotLead />{s.text}</span>}
      {(s.state === "set" || s.state === "checked") && (
        <span className="whitespace-nowrap"><DotLead />{s.label} <span className={`font-semibold ${Math.round(s.pct * 10) === 0 ? "text-muted-foreground" : getProfitLossColor(s.pct)}`}>{s.text}</span></span>
      )}
      {value.plan && (
        <span data-testid="stock-page-decision-plan" className={`ml-2 min-w-0${value.plan.both ? " max-[360px]:hidden" : ""}`}>
          <span className="whitespace-nowrap"><DotLead inset />{value.plan.prefix} <span className="font-medium text-foreground">{planHead}</span></span>
          {planTail && <>{" "}<span className="whitespace-nowrap font-medium text-foreground">또는 {planTail}</span></>}
        </span>
      )}
    </p>
  );
}

/**
 * 종목 한 장 배당 줄(#317, 5.159) — 그 그룹의 (ticker, type)만 조회하고, 금액은 computeDividends 결과(byStock)만 읽는다.
 * 조회 중·무배당·대상 아님은 줄 0, 실패·엔화는 안내 한 줄(누름 없음), 배당 있음은 누르면 성과 › 배당.
 * 둘째 줄 `세전 추정` 자리는 투입 대비(#371, 5.181)가 1:1로 대신한다 — 숨김 조건(stockPageDividendYield null)이면 `세전 추정` 그대로.
 */
export function StockPageDividendRow({ stocks }: { stocks: readonly Stock[] }) {
  const { navigate } = useAssetNavigation();
  const { assetData, exchangeRates } = useAssetData();
  const { groups, calc, isLoading, failedCount, jpyCount } = useDividendData({ stocks });
  if (groups.length === 0) {
    if (jpyCount === 0) return null;
    return (
      <div data-testid="stock-page-dividend" data-state="jpy" className="border-t border-border/40 -mx-4 px-4">
        <p data-testid="stock-page-dividend-jpy" className="flex min-h-12 flex-wrap items-center gap-x-1 text-sm text-muted-foreground">
          <span className="whitespace-nowrap">배당 조회 안 됨</span>
          <span className="whitespace-nowrap"><span aria-hidden>·</span>&nbsp;엔화 종목</span>
        </p>
      </div>
    );
  }
  if (isLoading) return null;
  if (failedCount > 0) {
    return (
      <div data-testid="stock-page-dividend" data-state="failed" className="border-t border-border/40 -mx-4 px-4">
        <p data-testid="stock-page-dividend-failed" className="flex min-h-12 items-center text-sm text-muted-foreground">배당을 불러오지 못했어요</p>
      </div>
    );
  }
  // 배당 표 행(키)별 반올림의 합 — 표 행 합계(Math.round(paid+expected))를 더한 값과 같게(D1)
  const keys = groups.map((g) => g.key);
  let paid = 0;
  let total = 0;
  for (const k of keys) {
    const r = calc.byStock.get(k);
    if (!r) continue;
    paid += Math.round(r.paid);
    total += Math.round(r.paid + r.expected);
  }
  const expected = total - paid;
  if (paid + expected <= 0) return null;
  const next = nextDividendMonth(calc, kstTodayString(), keys);
  // 탭 '투입 대비 배당'과 같은 함수·같은 .text(C150) — 그 그룹만 넣으므로 탭(포트폴리오) 값과 다른 것이 정상
  const dividendYield = stockPageDividendYield(groups, assetData.transactions ?? [], exchangeRates.USD, calc);
  const open = () => {
    if (!isPreviewEnv()) track("feature_use", { category: "stock_dividend" });
    navigate({ type: "activity", tab: "dividend" });
  };
  return (
    <div data-testid="stock-page-dividend" data-state="ready" data-yield={dividendYield ? "shown" : "hidden"} className="border-t border-border/40 -mx-4 px-4 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200">
      <button
        type="button"
        data-testid="stock-page-dividend-link"
        onClick={open}
        className="tap-row flex min-h-12 w-full items-center justify-between gap-2 py-2.5 text-left outline-none transition-[background-color] active:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-brand/40"
      >
        <div className="min-w-0">
          <p className={`flex flex-wrap gap-x-1 gap-y-0.5 text-sm tabular-nums ${DOT_WRAP_ROW}`}>
            {paid > 0 && (
              <span className={`whitespace-nowrap ${DOT_WRAP_FIRST}`}>
                올해 배당 지급 <span data-testid="stock-page-dividend-paid" data-value={paid} className="font-semibold text-foreground">{formatPriceByMode(paid)}</span>
              </span>
            )}
            {expected > 0 && (
              <span className={`whitespace-nowrap text-muted-foreground ${paid > 0 ? "" : DOT_WRAP_FIRST}`}>
                {paid > 0 ? <DotLead /> : "올해 배당 "}예상 <span data-testid="stock-page-dividend-expected" data-value={expected} className="font-semibold">{formatPriceByMode(expected)}</span>
              </span>
            )}
          </p>
          <p className={`mt-0.5 flex flex-wrap gap-x-1 gap-y-0.5 text-xs text-muted-foreground ${DOT_WRAP_ROW}`}>
            {next && <span data-testid="stock-page-dividend-next" data-month={next.month} className={`whitespace-nowrap ${DOT_WRAP_FIRST}`}>다음 지급 {next.month}월</span>}
            {dividendYield ? (
              <span data-testid="stock-page-dividend-yield" data-pct={dividendYield.pct} className={`whitespace-nowrap tabular-nums ${next ? "" : DOT_WRAP_FIRST}`}>{next && <DotLead />}투입 대비 {dividendYield.text}(세전)</span>
            ) : (
              <span data-testid="stock-page-dividend-note" className={`whitespace-nowrap ${next ? "" : DOT_WRAP_FIRST}`}>{next && <DotLead />}세전 추정</span>
            )}
          </p>
        </div>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </button>
    </div>
  );
}

// labelStore = 테스트가 이름표 값을 직접 넣는 자리(정적 렌더는 effect가 돌지 않아 훅이 늘 읽기 전이다)
export function StockPageBody({ target, labelStore }: { target: NonNullable<ReturnType<typeof useStockPageStore.getState>["target"]>; labelStore?: { labels: StockLabels; ready: boolean } }) {
  const { assetData, exchangeRates } = useAssetData();
  const ownLabelStore = useStockLabelsRead();
  const { labels, ready: labelsReady } = labelStore ?? ownLabelStore;
  const [growNow] = useState(() => Date.now());
  const { navigate } = useAssetNavigation();
  const setTradeTarget = useTradeViewStore((s) => s.setTarget);
  const setTradesFromStockPage = useStockPageStore((s) => s.setTradesFromStockPage);

  const groupStocks = useMemo(
    () => assetData.stocks.filter((s) => target.groupStockIds.includes(s.id)),
    [assetData.stocks, target],
  );
  const head = useMemo(
    () => buildStockGroupHead(groupStocks, exchangeRates, target.displayCurrency),
    [groupStocks, exchangeRates, target.displayCurrency],
  );
  // 평가금액 카운트업(5.271 #603) — 이 페이지에 전일 종가 값이 없어 기준 = 이 세션에서 직전에 본 같은 종목 값(없으면 모션 0)
  const valueFrom = useDetailCountFrom(`stock:${target.groupStockIds.join(",")}:${target.displayCurrency}`, head.currentVal);

  // 내 결정(#245) — 점검 칸 주식 보기와 같은 행(티커 전체·원화 기준)을 이름표 키로 찾아 읽기만 한다. 이름표를 읽기 전·미정 종목은 아무것도 그리지 않는다
  const decisionRow = useMemo(() => {
    if (!labelsReady || !head.merged.ticker || !groupStocks.some((s) => s.inactiveStatus !== "delisted" && s.quantity > 0)) return undefined;
    const key = normalizeTicker(head.merged);
    if (!isStockLabelKey(key)) return undefined;
    return decisionRowsOf(buildBoardRows(assetData.stocks, exchangeRates, labels, growNow, assetData.transactions ?? [])).get(key);
  }, [labelsReady, head.merged, groupStocks, assetData.stocks, assetData.transactions, exchangeRates, labels, growNow]);
  const dueEntry = decisionRow ? dueEntryText(decisionRow) : null;
  const headDecision = headDecisionOf(decisionRow, labels, growNow);

  const ticker = normalizeTicker(head.merged).toUpperCase();
  const flow = !!ticker && groupStocks.some(hasPriceFlow);
  const currency = head.merged.currency || "KRW";

  const [range, setRange] = useState<PriceRange>("1y");
  const [visited5y, setVisited5y] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const q1 = usePriceHistory(ticker, "1y", flow, { heldPrice: head.merged.currentPrice }); // 체험만 끝값을 데모 현재가로(5.276 #617)
  const q5 = usePriceHistory(ticker, "5y", flow && visited5y, { heldPrice: head.merged.currentPrice });
  const q = range === "1y" ? q1 : q5;

  const changeRange = useCallback((next: PriceRange) => {
    if (next === "5y") setVisited5y(true);
    setRange(next);
    setSelected(null);
  }, []);

  const data = q.data;
  const points = useMemo(() => data?.points ?? [], [data]);
  const state: "loading" | "ready" | "error" | "empty" = !flow
    ? "empty"
    : q.isError
      ? "error"
      : !data
        ? "loading"
        : points.length === 0
          ? "empty"
          : "ready";

  // 점 = 거래 기록(매수 빨강 원·매도 파랑 마름모). 평단·성적표 계산은 건드리지 않는다(점 표시 전용)
  const buys = useMemo(() => pickBuyTransactions(assetData.transactions ?? [], target.groupStockIds), [assetData.transactions, target.groupStockIds]);
  const sells = useMemo(() => pickBuyTransactions(assetData.transactions ?? [], target.groupStockIds, "sell"), [assetData.transactions, target.groupStockIds]);
  const { markers, outsideCount } = useMemo(() => {
    if (!data) return { markers: [], outsideCount: 0 };
    const from = data.from ?? "0000-01-01";
    const b = placeBuyDots(points, buys, from, data.interval);
    const sl = placeBuyDots(points, sells, from, data.interval);
    return { markers: buildTradeMarkers(b.dots, sl.dots), outsideCount: b.outsideCount + sl.outsideCount };
  }, [data, points, buys, sells]);
  const hasSell = sells.length > 0;
  const hasBuyDot = markers.some((m) => m.kind === "buy");
  const hasSellDot = markers.some((m) => m.kind === "sell");
  const tradeNoun = hasSell ? "거래" : "매수"; // 매수만 기록한 종목은 기존 문구 그대로
  const change = useMemo(() => computePriceChange(points), [points]);
  const changeColor = change === null ? "" : getProfitLossColor(change);
  const avg = head.averagePrice > 0 ? head.averagePrice : null;

  const markets = useMemo<Record<string, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.stockMarkets) ?? "{}") as Record<string, string>;
    } catch {
      return {};
    }
  }, []);
  const marketLabel = ticker ? markets[ticker] : undefined;
  const categoryLabels = Array.from(new Set(groupStocks.map((s) => s.category))).map(
    (c) => stockCategories.find((x) => x.value === c)?.label ?? c,
  );

  const tradeCount = useMemo(() => {
    const ids = new Set(target.groupStockIds);
    return (assetData.transactions ?? []).filter((tx) => ids.has(tx.stockId)).length;
  }, [assetData.transactions, target.groupStockIds]);

  const openTrades = () => {
    setTradeTarget({
      groupStockIds: target.groupStockIds,
      name: target.name,
      ticker: target.ticker,
      category: target.category,
      initialStockId: null,
    });
    setTradesFromStockPage(true);
    navigate({ type: "detail", tab: "stocks-trades" });
  };

  const selectedDot = selected === null ? null : markers.find((m) => m.key === selected) ?? null;
  const rangeLabel = RANGE_LABEL[range];
  const longName = head.merged.name.length > 40 ? head.merged.name : undefined;
  const basis = [
    `${range === "1y" ? "일별" : "주별"} 종가 기준이에요.`,
    `액면분할 등을 반영한 가격이에요. 점은 기록한 ${hasSellDot ? "매수·매도" : "매수"} 날짜에 찍혀요.`,
    currency === "USD" ? "달러 가격 기준이에요." : "",
    data?.listedFrom ? "상장 이후 기간만 있어요." : "",
  ].filter(Boolean).join(" ");
  const chartAria = `${rangeLabel} 주가 흐름${change !== null ? `, 등락 ${signedRate(change)}` : ""}${avg ? `, 내 평단 ${formatPriceByCurrency(avg, currency)}` : ""}`;

  return (
    <div data-testid="stock-page" className="flex flex-col gap-5 min-w-0 break-keep">
      {/* 머리 — 제목 역할. 평가·내 수익은 상세·주식 행과 같은 계산 */}
      <section data-testid="stock-page-head" className={`${SECTION} ${BODY_ENTER} flex flex-col !gap-1`} style={{ animationFillMode: "backwards" }}>
        <h2 className="text-base font-semibold break-keep [overflow-wrap:anywhere] line-clamp-2" title={longName}>{head.merged.name}</h2>
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-2xs text-muted-foreground">
          {ticker && <span className="font-mono">({head.merged.ticker}{marketLabel ? ` · ${marketLabel}` : ""})</span>}
          {categoryLabels.map((l) => (
            <Badge key={l} variant="outline" className={`${ASSET_THEME.categoryBox} text-2xs py-0 leading-tight`}>{l}</Badge>
          ))}
        </div>
        <p data-testid="stock-page-value" className="mt-1 text-2xl font-bold tabular-nums leading-tight text-foreground"><CountUp value={head.currentVal} from={valueFrom.from} once={false} playKey={`stock:${target.groupStockIds.join(",")}`} defKey={`stock:${target.groupStockIds.join(",")}:${target.displayCurrency}`} format={(v) => formatByDisplayCurrency(v, target.displayCurrency, exchangeRates.USD)} /></p>
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-sm text-muted-foreground">내 수익</span>
          <span data-testid="stock-page-profit" className={`text-base font-semibold tabular-nums ${head.colorClass}`}>
            {head.profitText} {head.rateText}
          </span>
          <span data-testid="stock-page-quantity" className="ml-auto text-sm text-muted-foreground tabular-nums">총 {head.quantity.toLocaleString()}주</span>
        </div>
        {/* 내 결정(#245) — 차례면 문장 대신 점검 한 장 진입(둘을 같이 그리지 않는다). 미정 종목은 없음 */}
        {dueEntry && decisionRow?.labelKey
          ? <GrowDueEntry name={head.merged.name} text={dueEntry} labelKey={decisionRow.labelKey} at="head" className="-mt-1" />
          : headDecision && <StockPageDecision value={headDecision} />}
      </section>

      <section
        data-testid="stock-page-chart-card"
        className={`${SECTION} ${BODY_ENTER} !space-y-0 flex flex-col gap-3`}
        style={{ animationDelay: "40ms", animationFillMode: "backwards" }}
      >
        {state !== "empty" ? (
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 min-h-10">
            <div className="flex items-baseline gap-2">
              <span className="text-sm font-semibold">{rangeLabel} 주가 등락</span>
              {state === "loading" && <span aria-hidden className={`inline-block h-4 w-12 rounded ${SKELETON_FILL}`} />}
              {state === "ready" && change !== null && (
                <span data-testid="stock-page-change" className={`text-sm font-semibold tabular-nums ${changeColor}`}>{signedRate(change)}</span>
              )}
            </div>
            <div data-testid="stock-page-range">
              <InlineSelector value={range} onChange={changeRange} options={RANGE_OPTIONS} size="sm" ariaLabel="기간 선택" />
            </div>
          </div>
        ) : null}

        <div
          data-testid="stock-page-chart"
          data-state={state}
          aria-busy={state === "loading"}
          className={`relative w-full ${BOX_H} ${state === "ready" ? "" : "rounded-lg bg-muted/40"} overflow-hidden`}
        >
          {state === "ready" && data && (
            <PriceChart
              points={points}
              markers={markers}
              avg={avg}
              currentPrice={head.merged.currentPrice}
              currentText={formatCurrencyDisplay(head.merged.currentPrice, head.merged.currency || "KRW")}
              currency={data.currency}
              interval={data.interval}
              colorClass={changeColor}
              selectedKey={selected}
              onSelect={setSelected}
              ariaLabel={chartAria}
            />
          )}
          {state === "loading" && (
            <>
              <div className="flex h-full flex-col justify-evenly px-4" aria-hidden>
                <span className={`h-px ${SKELETON_FILL}`} />
                <span className={`h-px ${SKELETON_FILL}`} />
                <span className={`h-px ${SKELETON_FILL}`} />
              </div>
              <svg aria-hidden viewBox="0 0 100 40" preserveAspectRatio="none" className="absolute inset-x-4 top-1/4 h-1/2 w-[calc(100%-2rem)] stroke-foreground/[0.13] motion-safe:animate-pulse">
                <path d="M0,28 C12,26 16,12 28,16 S44,30 56,22 S78,6 100,10" fill="none" strokeWidth={2.5} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              </svg>
              <LoadingNote active chip label={LOADING_LABEL.flow} className="absolute inset-0 flex min-h-0 items-center justify-center" />
            </>
          )}
          {state === "error" && (
            <div data-testid="stock-page-error" className="flex h-full flex-col items-center justify-center gap-2">
              <p className="text-sm text-muted-foreground">가격 흐름을 불러오지 못했어요</p>
              <Button size="sm" variant="secondary" className="min-h-10" onClick={() => void q.refetch()}>다시 시도</Button>
            </div>
          )}
          {state === "empty" && (
            <div data-testid="stock-page-no-price" className="flex h-full items-center justify-center">
              <p className="text-sm text-muted-foreground">가격 흐름이 없는 종목이에요</p>
            </div>
          )}
        </div>

        {/* 상태 줄 — 선택한 점 > 거래 0건 > 창 밖. 차트 아래에 두어 차트가 움직이지 않게 */}
        {state !== "empty" && (
          <div aria-live="polite" className="min-h-10 text-sm flex flex-col justify-center motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150" key={selectedDot ? selectedDot.index : "idle"}>
            {state !== "ready" ? null : selectedDot ? (
              <div data-testid="stock-page-buy-detail" className="flex flex-col gap-0.5 tabular-nums">
                {selectedDot.txs.slice(0, 3).map((b) => (
                  <p key={b.id} className="flex items-center gap-1.5">
                    <span aria-hidden className={`inline-block size-2 shrink-0 ${selectedDot.kind === "sell" ? "rotate-45 bg-blue-500" : "rounded-full bg-rose-500"}`} />
                    <span>{fmtDot(b.date)} {selectedDot.kind === "sell" ? "매도" : "매수"} {b.quantity.toLocaleString()}주 · {formatPriceByCurrency(b.price, b.currency)}</span>
                  </p>
                ))}
                {selectedDot.txs.length > 3 && <p className="text-muted-foreground">외 {selectedDot.txs.length - 3}건</p>}
              </div>
            ) : buys.length + sells.length === 0 ? (
              <p data-testid="stock-page-no-trades" className="text-xs text-muted-foreground">매수를 기록하면 산 날이 점으로 표시돼요</p>
            ) : outsideCount > 0 ? (
              range === "1y" ? (
                <button
                  type="button"
                  data-testid="stock-page-outside"
                  data-clickable="true"
                  onClick={() => changeRange("5y")}
                  className="tap-row min-h-10 w-full text-left text-sm"
                >
                  1년보다 전 {tradeNoun} {outsideCount}건 · <span className="font-medium text-brand dark:text-indigo-300">5년에서 보기</span>
                </button>
              ) : (
                <p data-testid="stock-page-outside" data-clickable="false" className="text-sm text-muted-foreground">5년보다 전 {tradeNoun} {outsideCount}건</p>
              )
            ) : markers.length > 0 ? (
              <>
                {hasBuyDot && hasSellDot && (
                  <p data-testid="chart-legend" className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1"><span aria-hidden className="inline-block size-2 rounded-full bg-rose-500" />매수</span>
                    <span className="flex items-center gap-1"><span aria-hidden className="inline-block size-2 rotate-45 bg-blue-500" />매도</span>
                  </p>
                )}
                <p data-testid="stock-page-dot-hint" className="text-xs text-muted-foreground">
                  점을 누르면 {hasBuyDot && hasSellDot ? "매수·매도" : hasSellDot ? "매도" : "매수"} 기록을 볼 수 있어요
                </p>
              </>
            ) : null}
          </div>
        )}

        {state !== "empty" && (
          <p data-testid="stock-page-basis" className="text-2xs text-muted-foreground text-pretty">{basis}</p>
        )}

        <div className="border-t border-border/40 -mx-4 px-4">
          <button
            type="button"
            data-testid="stock-page-trades-link"
            onClick={openTrades}
            className="tap-row flex min-h-12 w-full items-center justify-between text-sm font-medium active:bg-muted/40 transition-[background-color]"
          >
            <span className="tabular-nums">최근 {TRANSACTION_RETENTION_YEARS}년 거래 {tradeCount.toLocaleString()}건</span>
            <ChevronRight className="size-4 text-muted-foreground" />
          </button>
        </div>
        <StockPageDividendRow stocks={groupStocks} />
      </section>

      {/* 종목 이야기(5.277 #616) — 차트 카드 직후 별도 카드(구조 변경 0). 끄기·오류는 DOM 0 */}
      {ticker && (
        <div className={BODY_ENTER} style={{ animationDelay: "80ms", animationFillMode: "backwards" }}>
          <ForumBlock ticker={ticker} domestic={groupStocks.some((s) => ["domestic", "isa", "irp", "pension"].includes(s.category))} facts={{ state: state === "error" ? "error" : state === "loading" ? "loading" : "ready", ...factsFromPoints(points) }} />
        </div>
      )}
    </div>
  );
}
