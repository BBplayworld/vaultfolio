"use client";

import { LOADING_LABEL } from "@/components/ui/loading-note";
import { SKELETON_FILL } from "@/components/ui/skeleton";
import { useEffect, useRef, useState } from "react";
import { Globe, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { InlineSelector } from "../../layout/ui/inline-selector";
import { InfoHint } from "../../layout/ui/info-hint";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useAssetData } from "@/contexts/asset-data-context";
import { formatShortCurrency, formatPriceByMode } from "@/lib/number-utils";
import { normalizeTicker } from "@/lib/finance/finance-service";
import { ASSET_THEME, MAIN_PALETTE, getProfitLossColor } from "@/config/theme";
import { PROFIT_BASIS_COPY, fetchProfitRef, getDailyClosingRefDate, getProfitCacheToken, getRatesForDate, computePeriodStockValues, indexTxsByStock, anchorProfitRefToHeldPrices, isAsofDateAllowed, asofForeignNominalDate } from "@/lib/finance/profit-utils";
import { beginLatestFetch, createFetchSlot, resetFetchSlot, type FetchSlot } from "@/lib/finance/profit-fetch-gate";
import { isKrHoliday } from "@/lib/finance/kr-holidays";
import { isUsHoliday } from "@/lib/finance/us-holidays";
import { useProfitBasisStore } from "@/stores/profit-basis-store";
import { isTrialMode } from "@/lib/trial/trial-mode";
import type { ProfitRefEntry, ProfitRefResponse } from "@/app/api/finance/profit/route";
import { groupStocksByTickerCategory, mergeStockGroup } from "../detail/asset-detail-tabs";
import { SECTION } from "../../layout/ui/report-section";
import { BODY_ENTER, ChangeHero, PROGRESS_BADGE } from "./change-hero";
import { StockGroupRows } from "./stock-group-rows";
import { weekToday } from "./week-attribution";
import { stockWindowTitle, useStockWindow, type StockPeriod, showProfitBasisRow } from "./use-stock-window";

// 화면 기간(선택·라벨). 기간 창(시작일·끝)은 전체 자산 탭과 같은 함수로 정한다 — useStockWindow(#565)
type ProfitPeriod = StockPeriod;

// 시세 전부 실패(429·5xx) 안내 — 원인 단정 없음(#170). 점검 문구와 별개
const FETCH_FAILED_MESSAGE = "지금은 불러오지 못했어요, 다음에 열면 다시 불러올게요";
const PROFIT_SYNC_COMPLETE_MSG = "보유 주식의 기간별 수익 동기화 완료";

// 세션 단위 toast 중복 방지: 같은 (period, tickerList) 조합으로 한 번 알린 뒤엔 재진입해도 안 띄움
// 페이지 새로고침 시 모듈 재로드 → Set 초기화 → 새 세션으로 간주
const notifiedKeysThisSession = new Set<string>();

const DOMESTIC_CATEGORIES = new Set(["domestic", "irp", "isa", "pension"]);

const CATEGORY_GROUPS = [
  { key: "domestic", label: "국내주식", color: MAIN_PALETTE[3] },
  { key: "foreign", label: "해외주식", color: MAIN_PALETTE[5] },
  { key: "irp", label: "IRP", color: MAIN_PALETTE[6] },
  { key: "isa", label: "ISA", color: MAIN_PALETTE[4] },
  { key: "pension", label: "연금저축", color: MAIN_PALETTE[7] },
] as const;

const PERIOD_LABELS: Record<ProfitPeriod, string> = {
  daily: "일별",
  weekly: "주간",
  monthly: "월간",
  yearly: "연간",
};

type MarketView = "all" | "kr" | "us";

const MARKET_LABELS: Record<MarketView, string> = {
  all: "전체",
  kr: "국내",
  us: "해외",
};

const MARKET_OPTIONS = (Object.keys(MARKET_LABELS) as MarketView[]).map((m) => ({
  value: m,
  label: MARKET_LABELS[m],
}));

// 주·월·연 Hero 아래 기준 한 줄(5.188 D2) — 하루는 상세 오늘 칩과 같은 값이라 대상 아님
export const PERIOD_PROFIT_NOTE = "거래 반영 · 산 값부터, 판 돈 포함";

// 기준 종가 구간 — 같은 해면 "10/27 → 10/28", 해가 다르면 "25.10.28 → 26.10.27"(연도 없이 거꾸로 읽히지 않게)
export function formatRefRange(from: string, to: string): string {
  const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
  const ymd = (d: string) => `${d.slice(2, 4)}.${Number(d.slice(5, 7))}.${Number(d.slice(8, 10))}`;
  return from.slice(0, 4) === to.slice(0, 4) ? `${md(from)} → ${md(to)}` : `${ymd(from)} → ${ymd(to)}`;
}

// 조회가 끝났는데 표시 종목 전부 기준가가 없으면 증감(0원)·시작→끝을 그리지 않는다(ui-review)
export function isRefMissing(isLoading: boolean, profits: readonly { hasRef: boolean }[]): boolean {
  return !isLoading && profits.length > 0 && profits.every((r) => !r.hasRef);
}

function formatRate(rate: number): string {
  const sign = rate >= 0 ? "+" : "";
  return `${sign}${rate.toFixed(2)}%`;
}

// 종목별 응답일이 다를 수 있어 시장 단위 표시는 최빈 응답일 사용
function pickMajorityDate(dates: (string | undefined)[]): string | undefined {
  const counts = new Map<string, number>();
  for (const d of dates) if (d) counts.set(d, (counts.get(d) ?? 0) + 1);
  let best: string | undefined;
  let max = 0;
  for (const [d, c] of counts) if (c > max) { best = d; max = c; }
  return best;
}

const CLOSE_TABLE_COLS = "grid grid-cols-[2.25rem_1fr_1fr] gap-x-2";

// 시장 행: 라벨 + 시작/종료 날짜(연도 포함). 마감 시각은 표 하단 공통 안내로 일원화.
// 해외 일별만 적용 환율(startSub/endSub)을 날짜 아래 1줄로 표시.
function MarketDateRow({
  label, startDate, endDate, startSub, endSub, startNote,
}: { label: string; startDate?: string; endDate?: string; startSub?: string; endSub?: string; startNote?: string }) {
  const cell = (date?: string, align?: string, sub?: string, note?: string) =>
    date ? (
      <div className={`tabular-nums leading-tight ${align ?? ""}`}>
        <p className="text-sm">{date}</p>
        {note && (
          <p className={`text-sm leading-none mt-0.5 ${ASSET_THEME.warningText}`} title="휴장일이 있어 직전 영업일 종가로 비교됩니다">
            {note}
          </p>
        )}
        {sub && <p className="text-sm text-muted-foreground mt-1">{sub}</p>}
      </div>
    ) : <span className="text-muted-foreground/40">-</span>;
  return (
    <div className={`${CLOSE_TABLE_COLS} items-start py-1.5 border-b border-border dark:border-border/30`}>
      <span className="text-muted-foreground">{label}</span>
      {cell(startDate, undefined, startSub, startNote)}
      {cell(endDate, "text-right", endSub)}
    </div>
  );
}

// 창 시작일의 명목 종가일(주말이면 금요일) — 이 날이 그 시장 휴장일이면 시작 종가가 직전 영업일로 내려간 것(`휴장제외`)
export function nominalCloseDate(from: string): string {
  const d = new Date(`${from}T00:00:00.000Z`);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() - 1);
  return toDateStr(d);
}

// 환차손익 분해 팝오버 — 데스크톱은 마우스 hover, 모바일은 터치(탭)로 열림(바깥 탭/Esc로 닫힘)
// fxApplied=false(주/월/연간)면 현재환율 단일 적용이라 환차손익 0 → 수익이 모두 주가손익임을 안내
function FxBreakdown({ priceGain, fxGain, fxApplied }: { priceGain: number; fxGain: number; fxApplied: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="환차손익 보기"
          onPointerEnter={(e) => { if (e.pointerType === "mouse") setOpen(true); }}
          onPointerLeave={(e) => { if (e.pointerType === "mouse") setOpen(false); }}
          className="tap tap-icon text-sky-600 dark:text-sky-400/70 hover:text-sky-700 dark:hover:text-sky-300 transition-colors"
        >
          <Globe className="size-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent side="left" sideOffset={4} className="w-auto p-2.5 text-sm tabular-nums">
        <div className="space-y-0.5 text-left">
          <p>주가손익: <span className={getProfitLossColor(priceGain)}>{priceGain >= 0 ? "+" : ""}{formatPriceByMode(priceGain)}</span></p>
          <p>환차손익: <span className={getProfitLossColor(fxGain)}>{fxGain >= 0 ? "+" : ""}{formatPriceByMode(fxGain)}</span></p>
          {!fxApplied && <p className="text-muted-foreground text-xs">현재환율 적용 · 기간 환차 미반영</p>}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function toDateStr(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

// 기간은 바깥(자산 변화 기간 탭)이 정한다(#32). 제목·설명·요약 박스 대신 자산 변화 공통 Hero에 합계를 그린다(r2)
export function ProfitCard({ isActive = true, period }: { isActive?: boolean; period: ProfitPeriod }) {
  const { assetData, exchangeRates, dataResetVersion } = useAssetData();
  const usdRate = exchangeRates.USD;
  const jpyRate = exchangeRates.JPY;
  const [marketView, setMarketView] = useState<MarketView>("all");
  // 기준 종가 비교 표 접힘 상태 (기본 접힘 — 종목별 손익에 시선 집중)
  const [closeTableOpen, setCloseTableOpen] = useState(false);
  const profitBasis = useProfitBasisStore((s) => s.basis);
  const profitBasisHydrated = useProfitBasisStore((s) => s.hydrated);
  const hydrateProfitBasis = useProfitBasisStore((s) => s.hydrate);
  useEffect(() => { hydrateProfitBasis(); }, [hydrateProfitBasis]);

  // 컷오프 경계 자동 재조회: 토큰은 render 시점에만 재계산되므로 저빈도 tick으로 재렌더 유도
  // (deps에 넣지 않음 → 매 분 재렌더되지만 토큰이 실제로 바뀌는 컷오프 시점에만 fetch effect 재실행)
  const [, setRefreshTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setRefreshTick((t) => t + 1), 60_000);
    return () => clearInterval(id);
  }, []);

  // 기간 창 — 전체 자산 탭이 고른 창 그대로(이름·구간·시작일·끝, #565). 60초 tick으로 자정·컷오프 뒤 다시 계산한다
  const win = useStockWindow(period);
  const today = weekToday();
  const heroTitle = stockWindowTitle(win);
  const from: string | null = win.from;
  const to = win.to; // null = 진행 중 창(끝 = 지금 현재가)
  const closed = to !== null;
  // 조회 허용 범위 밖(아주 오래된 시작일)이면 조회하지 않고 기준가 없음으로 보여 준다
  const fetchable = from !== null && isAsofDateAllowed(from) && (to === null || isAsofDateAllowed(to));
  // 조회 토큰: 컷오프를 지나 실제 조회일이 바뀌면 값이 달라져 effect가 다시 돈다(캐시 키와 같은 기준)
  const startToken = from ? `${from}:${getProfitCacheToken("asof", profitBasis, from)}` : "";
  const endToken = to ? `${to}:${getProfitCacheToken("asof", profitBasis, to)}` : "";
  // 체험만 최근 확정 종가(daily)를 함께 받는다 — 데모 현재가 눈금 배율용(5.189 D5)
  const trial = isTrialMode();
  const dailyRefToken = `${getDailyClosingRefDate("domestic")}_${getDailyClosingRefDate("foreign")}`;

  // tickerList: currentPrice 무관, ticker가 있고 unlisted/상장폐지 아닌 종목 전체
  // → 첫 mount부터 풀세트로 고정 → 캐시 키 안정 (syncTodayStockPrices가 백그라운드로 currentPrice를 채워도 영향 없음)
  // 거래정지는 ref 종가 조회를 시도해 "기준가 없음"으로 표시되도록 포함
  const tickerList = Array.from(
    new Set(
      assetData.stocks
        .filter((s) => s.ticker && s.category !== "unlisted" && s.inactiveStatus !== "delisted")
        .map((s) => normalizeTicker(s))
        .filter(Boolean),
    ),
  ).sort().join(",");

  // 화면 표시/계산용: 현재가가 채워진 종목만 (기존 동작 유지) + 상장폐지 제외
  const stocksWithPrice = assetData.stocks.filter(
    (s) => s.ticker && s.category !== "unlisted" && s.currentPrice && s.currentPrice > 0 && s.inactiveStatus !== "delisted"
  );

  const groupedMap = groupStocksByTickerCategory(stocksWithPrice);
  // 병합 행의 원래 항목도 함께 둔다(기간 중 산 항목을 평단부터 세려면 항목별 매수일이 필요, 5.188 D2)
  const mergedGroups = Array.from(groupedMap.values()).map((g) => ({ stock: mergeStockGroup(g), items: g }));
  const mergedStocks = mergedGroups.map((g) => g.stock);
  const groupItemsById = new Map(mergedGroups.map((g) => [g.stock.id, g.items] as const));

  // 점진 노출: 배치 응답이 올 때마다 누적된 결과를 state에 반영
  // 각 종목은 데이터가 채워지는 순서대로 화면에 표시됨
  const [refData, setRefData] = useState<ProfitRefResponse | undefined>(undefined);
  // 닫힌 창(지난달 결산·지난해 결산)의 끝일 종가
  const [endData, setEndData] = useState<ProfitRefResponse | undefined>(undefined);
  // 체험 배율용 최근 확정 종가
  const [anchorData, setAnchorData] = useState<ProfitRefResponse | undefined>(undefined);
  // KIS 외부 API 일시 오류(5회 이상 토큰 실패) — 정보없음 노출용
  const [kisUnavailable, setKisUnavailable] = useState(false);
  // 429·5xx로 받은 종목 0(전부 실패, #170) — 점검과 달리 원인 단정 없는 문구. 점검이 항상 우선
  const [fetchFailed, setFetchFailed] = useState(false);
  // 조회 슬롯(#137): 같은 key 재실행은 진행 보존, 다른 key(기간 전환 등)면 이전 요청 abort + 늦은 응답 버림.
  // 데이터 삭제/불러오기 시에도 이 슬롯으로 abort
  const refSlotRef = useRef<FetchSlot>(createFetchSlot());
  const endSlotRef = useRef<FetchSlot>(createFetchSlot());
  const anchorSlotRef = useRef<FetchSlot>(createFetchSlot());
  // 완료 알림: 필요한 조회(시작 + 닫힌 창 끝 + 체험 배율)가 모두 끝났을 때 한 번만 toast
  // 캐시 hit(fromCache=true)이면 알림 생략 (사용자가 인지할 액션 없음)
  const refDoneRef = useRef(false);
  const endDoneRef = useRef(false);
  const anchorDoneRef = useRef(false);
  const notifiedKeyRef = useRef<string | null>(null);

  const maybeNotifyComplete = (key: string) => {
    if (!refDoneRef.current) return;
    if (closed && !endDoneRef.current) return;
    if (trial && !anchorDoneRef.current) return;
    if (notifiedKeyRef.current === key) return;
    notifiedKeyRef.current = key;
    // 세션 내 동일 (period, tickerList)로 이미 알린 적 있으면 재진입 시 생략
    if (notifiedKeysThisSession.has(key)) return;
    notifiedKeysThisSession.add(key);
    toast.info(`${PERIOD_LABELS[period]} ${PROFIT_SYNC_COMPLETE_MSG}`);
  };

  // 데이터 삭제/불러오기/캐시 초기화 시 진행 중인 ref/daily fetch 강제 abort
  // 메인 fetch useEffect보다 먼저 선언 — dataResetVersion 변화 시 abort가 새 fetch 시작보다 먼저 실행되도록
  const prevResetVersionRef = useRef(dataResetVersion);
  useEffect(() => {
    if (prevResetVersionRef.current === dataResetVersion) return;
    prevResetVersionRef.current = dataResetVersion;
    resetFetchSlot(refSlotRef.current);
    resetFetchSlot(endSlotRef.current);
    resetFetchSlot(anchorSlotRef.current);
    setRefData(undefined);
    setEndData(undefined);
    setAnchorData(undefined);
    setKisUnavailable(false);
    setFetchFailed(false);
  }, [dataResetVersion]);

  const fetchKey = `${profitBasis}:${period}:${startToken}:${endToken}:${tickerList}`;
  const ready = isActive && profitBasisHydrated && mergedStocks.length > 0 && !!tickerList && fetchable;

  // 창 시작일 종가 점진 로드 — 서버로는 종목코드·날짜·basis만 나간다
  useEffect(() => {
    if (!ready || !from) return;
    const req = beginLatestFetch(refSlotRef.current, fetchKey); // 같은 key 진행 중이면 null(보존), 아니면 이전 기간 요청 abort
    if (!req) return;
    // 새 조회 시작: 완료 플래그 리셋 (key가 바뀌면 다시 알림)
    refDoneRef.current = false;
    endDoneRef.current = false;
    anchorDoneRef.current = false;
    notifiedKeyRef.current = null;
    setRefData(undefined);
    setKisUnavailable(false);
    setFetchFailed(false);
    fetchProfitRef(tickerList, "asof", {
      asOf: from,
      signal: req.controller.signal,
      caller: `profit-chart:start(${period})`,
      basis: profitBasis,
      // 마지막으로 고른 기간의 응답만 반영(#137 — 연→주 빠른 전환 때 1년 값이 주 제목 아래 남던 문제)
      onProgress: (partial) => { if (req.isCurrent()) setRefData(partial); },
      onKisUnavailable: () => { if (req.isCurrent()) setKisUnavailable(true); },
      onFailed: () => { if (req.isCurrent()) setFetchFailed(true); },
      onComplete: () => {
        if (!req.isCurrent()) return;
        refDoneRef.current = true;
        maybeNotifyComplete(fetchKey);
      },
    }).finally(req.done);
  }, [ready, from, fetchKey, tickerList, period, profitBasis, dataResetVersion]);

  // 닫힌 창의 끝일 종가(진행 중 창은 지금 현재가를 쓰므로 조회 없음)
  useEffect(() => {
    if (!ready || !to) return;
    const req = beginLatestFetch(endSlotRef.current, `end:${fetchKey}`);
    if (!req) return;
    setEndData(undefined);
    setKisUnavailable(false);
    setFetchFailed(false);
    fetchProfitRef(tickerList, "asof", {
      asOf: to,
      signal: req.controller.signal,
      caller: `profit-chart:end(${period})`,
      basis: profitBasis,
      onProgress: (partial) => { if (req.isCurrent()) setEndData(partial); },
      onKisUnavailable: () => { if (req.isCurrent()) setKisUnavailable(true); },
      onFailed: () => { if (req.isCurrent()) setFetchFailed(true); },
      onComplete: () => {
        if (!req.isCurrent()) return;
        endDoneRef.current = true;
        maybeNotifyComplete(fetchKey);
      },
    }).finally(req.done);
  }, [ready, to, fetchKey, tickerList, period, profitBasis, dataResetVersion]);

  // 체험 전용: 최근 확정 종가(배율용)
  useEffect(() => {
    if (!ready || !trial) return;
    const req = beginLatestFetch(anchorSlotRef.current, `anchor:${profitBasis}:${dailyRefToken}:${tickerList}`);
    if (!req) return;
    setAnchorData(undefined);
    fetchProfitRef(tickerList, "daily", {
      signal: req.controller.signal,
      caller: "profit-chart:anchor(trial)",
      basis: profitBasis,
      onProgress: (partial) => { if (req.isCurrent()) setAnchorData(partial); },
      onKisUnavailable: () => { if (req.isCurrent()) setKisUnavailable(true); },
      onFailed: () => { if (req.isCurrent()) setFetchFailed(true); },
      onComplete: () => {
        if (!req.isCurrent()) return;
        anchorDoneRef.current = true;
        maybeNotifyComplete(fetchKey);
      },
    }).finally(req.done);
  }, [ready, trial, fetchKey, tickerList, profitBasis, dailyRefToken, dataResetVersion]);

  // 첫 응답이 오기 전까지만 스켈레톤. 한 종목이라도 데이터가 채워지면 즉시 부분 노출
  const isLoading = fetchable && (refData === undefined || (closed && endData === undefined) || (trial && anchorData === undefined));

  if (mergedStocks.length === 0) {
    return <ChangeHero title={heroTitle} message="현재가가 등록된 주식이 없어요" contentKey={period} />;
  }

  // KIS 외부 API 일시 오류 → 항상 통일된 배너 노출 (캐시 히트로 isLoading이 꺼져도
  // 종목별 "기준가 없음"으로 새지 않도록 우선순위를 최상단에 둠)
  if (kisUnavailable || fetchFailed) {
    const failedOnly = !kisUnavailable;
    return (
      <ChangeHero
        title={heroTitle}
        message={
          failedOnly ? (
            <span className="break-keep text-balance">{FETCH_FAILED_MESSAGE}</span>
          ) : (
            <>점검 중 · 외부 증권 API 점검으로 정보를 불러올 수 없어요</>
          )
        }
        contentKey={period}
      />
    );
  }

  // 종목별 수익 계산 (병합 기준) — 창 시작일 종가 vs 끝(닫힌 창 = 끝일 종가, 진행 중 = 지금 현재가). 계산식은 종전 그대로:
  // 일 = 지금 수량 × (끝 − 시작), 시작은 그날 환율·끝은 현재 환율. 주·월·연 = computePeriodStockValues(거래 반영, 현재 환율)
  const currentRates = { USD: usdRate, JPY: jpyRate };
  // 체험은 보유 현재가가 데모 고정값 — 종가 응답을 데모 현재가 눈금으로 옮긴다(5.189 D5). 운영·preview는 그대로
  // 조회하지 않는 창(허용 범위 밖)은 앞 기간의 응답이 남아 있어도 쓰지 않는다
  const startData = fetchable ? refData : undefined;
  const startRef = trial ? anchorProfitRefToHeldPrices(assetData.stocks, startData, anchorData).period : startData;
  const endRef = trial ? anchorProfitRefToHeldPrices(assetData.stocks, endData, anchorData).period : endData;
  // 5.209: 기간 중 사고판 수량 반영용 거래 색인(읽기 전용)
  const txsByStock = indexTxsByStock(assetData.transactions);
  const stockProfits = mergedStocks.map((stock) => {
    const ticker = normalizeTicker(stock);
    const ref = startRef?.[ticker];
    const currentPrice = stock.currentPrice ?? 0;
    // 진행 중 창의 끝 = 전체 자산 탭 summary와 같은 현재가
    const end: ProfitRefEntry | null | undefined = closed ? endRef?.[ticker] : { refPrice: currentPrice, refDate: today };
    const isUS = stock.currency === "USD" && !DOMESTIC_CATEGORIES.has(stock.category);
    const isJP = stock.currency === "JPY" && !DOMESTIC_CATEGORIES.has(stock.category);
    const rateFor = (rates: { USD: number; JPY: number }) =>
      isUS ? rates.USD : isJP ? rates.JPY / 100 : 1;
    const currentRate = rateFor(currentRates);
    const fallbackCurrent = currentPrice * stock.quantity * currentRate;
    const noRef = { stock, ticker, profitAmount: 0, profitRate: null as number | null, currentValue: fallbackCurrent, refValue: 0, hasRef: false, refDate: undefined as string | undefined, compareDate: undefined as string | undefined, fxGain: 0, isForeign: false, fromPurchase: false, withSellProceeds: false };

    if (!ref || !end || ref.refPrice === undefined || !ref.refDate) return noRef;

    // 주·월·연: 성적표와 같은 단일 식(기간 중 산 항목은 평단부터, 5.188 D2). 닫힌 창은 끝 종가일 뒤 거래를 창 밖으로 둔다
    if (period !== "daily") {
      const v = computePeriodStockValues(groupItemsById.get(stock.id) ?? [stock], ref, end, currentRates, txsByStock, closed);
      if (!v) return noRef;
      const profitAmount = v.currentValue - v.refValue;
      const profitRate = v.refValue > 0 ? (profitAmount / v.refValue) * 100 : 0;
      return { ...noRef, profitAmount, profitRate, currentValue: v.currentValue, refValue: v.refValue, hasRef: true, refDate: v.refDate, compareDate: v.compareDate, isForeign: isUS || isJP, fromPurchase: v.fromPurchase, withSellProceeds: v.withSellProceeds };
    }

    // 일: 시작은 창 시작일(KST) 환율, 끝은 현재 환율 — 전체 탭의 시작일 기록이 그날 환율로 저장되므로 같은 날짜를 쓴다.
    // 해외 시작 종가일은 창 시작일 전날(R1)이지만 환율은 미국 날짜가 아니라 기록한 KST 날짜 기준
    const startRate = rateFor(getRatesForDate(from ?? ref.refDate, currentRates));
    const refValue = ref.refPrice * stock.quantity * startRate;
    const currentValue = end.refPrice * stock.quantity * currentRate;
    const profitAmount = currentValue - refValue;
    const profitRate = refValue > 0 ? (profitAmount / refValue) * 100 : 0;
    // 환차손익(표시 증감액 중 환율분) — 일별 해외만. priceGain + fxGain = profitAmount (정확)
    const fxGain = isUS || isJP ? ref.refPrice * stock.quantity * (currentRate - startRate) : 0;
    return { ...noRef, profitAmount, profitRate, currentValue, refValue, hasRef: true, refDate: ref.refDate, compareDate: end.refDate, fxGain, isForeign: isUS || isJP };
  });

  const filteredProfits = stockProfits.filter((p) => {
    if (marketView === "all") return true;
    const isKr = DOMESTIC_CATEGORIES.has(p.stock.category);
    return marketView === "kr" ? isKr : !isKr;
  });

  const totalCurrentValue = filteredProfits.reduce((s, r) => s + r.currentValue, 0);
  const totalProfit = filteredProfits.filter((r) => r.hasRef).reduce((s, r) => s + r.profitAmount, 0);
  const totalRefValue = totalCurrentValue - totalProfit;
  const totalRate = totalRefValue > 0 ? (totalProfit / totalRefValue) * 100 : 0;


  // 시장별 합계 (daily 비교쌍 표시용) — marketView 필터 무시, 전체 stocks 기준
  const krProfits = stockProfits.filter((r) => r.hasRef && DOMESTIC_CATEGORIES.has(r.stock.category));
  const usProfits = stockProfits.filter((r) => r.hasRef && !DOMESTIC_CATEGORIES.has(r.stock.category));
  const krRefSum = krProfits.reduce((s, r) => s + r.refValue, 0);
  const krCurrentSum = krProfits.reduce((s, r) => s + r.currentValue, 0);
  const usRefSum = usProfits.reduce((s, r) => s + r.refValue, 0);
  const usCurrentSum = usProfits.reduce((s, r) => s + r.currentValue, 0);
  // 시장별 종목들이 서로 다른 응답일을 가질 수 있으므로 최빈값으로 표시
  const krRefDate = pickMajorityDate(krProfits.map((r) => r.refDate));
  const usRefDate = pickMajorityDate(usProfits.map((r) => r.refDate));
  const krCompareDate = pickMajorityDate(krProfits.map((r) => r.compareDate));
  const usCompareDate = pickMajorityDate(usProfits.map((r) => r.compareDate));

  // 시작 종가가 휴장으로 직전 영업일에 폴백된 경우 "휴장제외" 최소 표시 — 창 시작일의 명목 종가일(주말 보정)이 그 시장 휴장일인지로 판정
  const nominalStart = from ? nominalCloseDate(from) : undefined;
  const krHolidayExcluded = !!nominalStart && isKrHoliday(nominalStart);
  // 해외 시작 종가의 명목일 = 창 시작일 전날(전체 탭 기록 규칙, asofForeignNominalDate)
  const usNominalStart = from ? asofForeignNominalDate(from) : undefined;
  const usHolidayExcluded = !!usNominalStart && isUsHoliday(usNominalStart);
  // 종료 칸: 닫힌 창은 실제 끝 종가일, 진행 중 창은 날짜 대신 `현재가`
  const endCell = (date?: string) => (closed ? date : "현재가");

  // 해외 행에 실제 적용된 USD 환율 표시 (표시값=적용값)
  // - 일별: 시작=시작 종가일 환율(history 없으면 현재환율 fallback), 종료=현재환율
  // - 주/월/연간: 시작·종료 모두 현재환율 단일 적용 (환차 미반영과 일관)
  const usdText = (rate: number): string | undefined => (rate > 0 ? `$1=₩${Math.round(rate).toLocaleString()}` : undefined);
  // 일별은 시작·종료 환율이 달라 둘 다 표기, 비일별은 현재환율 단일이라 종료에만 1회 표기(중복 제거)
  const usStartRateText = period === "daily" && usRefDate ? usdText(getRatesForDate(from ?? usRefDate, currentRates).USD) : undefined;
  const usEndRateText = usRefDate ? usdText(currentRates.USD) : undefined;

  const grouped = CATEGORY_GROUPS.map(({ key, label, color }) => {
    const items = filteredProfits
      .filter((r) => r.stock.category === key)
      .sort((a, b) => b.currentValue - a.currentValue);
    const catProfit = items.filter((r) => r.hasRef).reduce((s, r) => s + r.profitAmount, 0);
    const catRef = items.filter((r) => r.hasRef).reduce((s, r) => s + r.refValue, 0);
    const catCurrent = items.filter((r) => r.hasRef).reduce((s, r) => s + r.currentValue, 0);
    const catRate = catRef > 0 ? (catProfit / catRef) * 100 : null;
    return { key, label, color, items, catProfit, catRef, catCurrent, catRate };
  }).filter(({ items }) => items.length > 0);


  // Hero 시작→끝 — 아래 "기준 종가 비교" 합계와 같은 값(전체=합계, 국내/해외=해당 시장)
  const heroStart = marketView === "all" ? totalRefValue : marketView === "kr" ? krRefSum : usRefSum;
  const heroEnd = marketView === "all" ? totalCurrentValue : marketView === "kr" ? krCurrentSum : usCurrentSum;

  return (
    <div className="grid grid-cols-1 gap-3 sm:gap-4">
      <ChangeHero
        title={`${marketView === "all" ? "" : `${MARKET_LABELS[marketView]} · `}${heroTitle}`}
        range={win.range}
        badge={win.inProgress ? <span data-testid="stock-inprogress" className={PROGRESS_BADGE}>진행 중</span> : undefined}
        loading={isLoading ? LOADING_LABEL.price : undefined}
        delta={isRefMissing(isLoading, filteredProfits) ? null : totalProfit}
        message="기준가를 불러오지 못했어요. 잠시 후 다시 확인해 주세요"
        pct={totalRate}
        start={heroStart}
        end={heroEnd}
        note={period !== "daily" ? PERIOD_PROFIT_NOTE : undefined}
        contentKey={`${period}-${marketView}`}
      />
      <Card className={`${SECTION} ${BODY_ENTER} py-4 gap-0`}>
        <CardContent className={`space-y-4 ${ASSET_THEME.contentPad}`}>
          <Tabs value={period}>
            {(Object.keys(PERIOD_LABELS) as ProfitPeriod[]).map((p) => (
              <TabsContent key={p} value={p} forceMount className="data-[state=inactive]:hidden space-y-4">
                <div className="flex items-center justify-end">
                  <InlineSelector
                    value={marketView}
                    onChange={setMarketView}
                    options={MARKET_OPTIONS}
                    size="sm"
                    ariaLabel="시장 선택"
                  />
                </div>
                {isLoading ? (
                  <div className="space-y-3">
                    {/* Hero가 합계 스켈레톤·안내를 맡는다 */}
                    {mergedStocks.slice(0, 5).map((stock) => (
                      <div key={stock.id}>
                        <div className="flex items-center justify-between py-2.5 border-b border-border dark:border-border/40">
                          <div className="flex items-center gap-2">
                            <span className="inline-block w-2 h-2 rounded-full bg-muted" />
                            <div className={`h-3 w-16 rounded ${SKELETON_FILL}`} />
                          </div>
                          <div className={`h-3 w-20 rounded ${SKELETON_FILL}`} />
                        </div>
                        <div className="divide-y divide-border dark:divide-border/40">
                          {[stock].map((s) => (
                            <div key={s.id} className="grid grid-cols-[1fr_6rem] gap-x-2 pl-4 py-2.5 items-center">
                              <div className={`h-3 w-24 rounded ${SKELETON_FILL}`} />
                              <div className={`h-3 w-16 rounded ${SKELETON_FILL} ml-auto`} />
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <>
                    {/* 전체 요약은 Hero가 대신하고 기준 종가 비교만 남긴다 */}
                    <div>
                      {(() => {
                        const isAll = marketView === "all";
                        const isKr = marketView === "kr";
                        const isUs = marketView === "us";
                        const hasKr = krProfits.length > 0;
                        const hasUs = usProfits.length > 0;
                        const showKrDate = (isAll || isKr) && hasKr;
                        const showUsDate = (isAll || isUs) && hasUs;
                        // 좌측 금액: 전체=합계, 국내/해외 탭=해당 시장만
                        const leftSum = isAll ? totalRefValue : isKr ? krRefSum : usRefSum;
                        const rightSum = isAll ? totalCurrentValue : isKr ? krCurrentSum : usCurrentSum;
                        // `같은 거래일` 값은 표의 국내·해외 날짜가 실제로 같을 때만 보인다 — 다른 날짜 위에 같은 거래일로 읽히지 않게(5.256 R2). 설정 값은 그대로
                        const showBasisRow = showProfitBasisRow({
                          basis: profitBasis, bothMarkets: showKrDate && showUsDate,
                          krStart: krRefDate, usStart: usRefDate,
                          krEnd: closed ? krCompareDate : undefined, usEnd: closed ? usCompareDate : undefined,
                        });
                        return (
                          <div className="space-y-1.5">
                            {/* 기준 종가 비교: 단일 진입점. 펼치면 날짜 맞춤 값(글자) + 종가 비교 표 */}
                            <Collapsible open={closeTableOpen} onOpenChange={setCloseTableOpen}>
                              <CollapsibleTrigger asChild>
                                <button type="button" data-testid="profit-close-trigger" className="tap-row flex items-center gap-0 -ml-1 px-1 min-h-10 text-sm font-medium text-foreground transition-colors">
                                  <ChevronDown className={`size-4 transition-transform ${closeTableOpen ? "rotate-180" : ""}`} />
                                  기준 종가 비교
                                </button>
                              </CollapsibleTrigger>
                              <CollapsibleContent className="text-sm mt-2 space-y-2">
                                {/* 국내·해외 날짜 맞춤: 현재 값만 표시, 변경은 더보기 › 설정 › 표시(#288 R1) */}
                                {showBasisRow && (
                                <div className="flex flex-col gap-1.5 min-[440px]:flex-row min-[440px]:items-center min-[440px]:justify-between">
                                <div className="flex items-center gap-1.5">
                                  <span data-testid="profit-basis-label" className="text-sm font-medium whitespace-nowrap">{PROFIT_BASIS_COPY.name}</span>
                                  <InfoHint summary={PROFIT_BASIS_COPY.summary}>
                                    {PROFIT_BASIS_COPY.notes.map((n) => (
                                      <p key={n.text} className={n.label ? "break-keep" : "text-muted-foreground break-keep"}>
                                        {n.label && <span className="font-semibold text-foreground">{n.label} — </span>}
                                        {n.text}
                                      </p>
                                    ))}
                                    {period === "daily" && <p className="text-muted-foreground break-keep">일별 해외는 시작·종료에 어제·오늘 환율을 각각 적용합니다.</p>}
                                    <p className="text-muted-foreground break-keep">더보기 › 설정 › 표시에서 바꿔요.</p>
                                  </InfoHint>
                                </div>
                                {profitBasisHydrated && (
                                  <span data-testid="profit-basis-value" className="text-sm text-muted-foreground whitespace-nowrap">
                                    {PROFIT_BASIS_COPY.options.find((o) => o.value === profitBasis)?.label}
                                  </span>
                                )}
                                </div>
                                )}
                                {/* 헤더 */}
                                <div className={`${CLOSE_TABLE_COLS} pb-1.5 border-b border-border dark:border-border/50 text-muted-foreground`}>
                                  <span />
                                  <span className="font-medium">시작 종가</span>
                                  <span className="text-right font-medium">{closed ? "종료 종가" : "지금"}</span>
                                </div>
                                {/* 시장별 날짜 */}
                                {showKrDate && (
                                  <MarketDateRow label="국내" startDate={krRefDate} endDate={endCell(krCompareDate)} startNote={krHolidayExcluded ? "휴장제외" : undefined} />
                                )}
                                {showUsDate && (
                                  <MarketDateRow label="해외" startDate={usRefDate} endDate={endCell(usCompareDate)} startSub={usStartRateText} endSub={usEndRateText} startNote={usHolidayExcluded ? "휴장제외" : undefined} />
                                )}
                                {/* 합계 */}
                                <div data-testid="profit-close-table" className={`${CLOSE_TABLE_COLS} pt-1.5 tabular-nums`}>
                                  <span className="text-muted-foreground font-normal">합계</span>
                                  <span className="font-semibold text-foreground">{formatPriceByMode(leftSum)}</span>
                                  <span className="text-right font-semibold text-foreground">{formatPriceByMode(rightSum)}</span>
                                </div>
                                <p className="pt-1.5 text-sm text-muted-foreground text-pretty break-keep">마감 기준: <span className="whitespace-nowrap">국내 16:00</span> · <span className="whitespace-nowrap">해외 익일 새벽 (KST)</span></p>
                              </CollapsibleContent>
                            </Collapsible>
                          </div>
                        );
                      })()}
                    </div>

                    {/* 종목별 목록 */}
                    <div className="space-y-5">
                      {grouped.map(({ key, label, color, items, catProfit, catRef, catCurrent, catRate }) => (
                        <div key={key} data-testid="profit-stock-group" data-group={key}>
                          {/* 정렬선 3개(5.191): 점 = 본문선, 묶음·종목 이름 = 같은 선(점 8 + 간격 8), 숫자 = 오른쪽 끝 */}
                          <div className="flex items-start justify-between gap-x-3 pb-2 border-b border-border dark:border-border/40">
                            <div className="flex min-h-5 items-center gap-2 shrink-0">
                              <span className="inline-block w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
                              <span data-testid="profit-group-name" className="text-sm font-semibold text-foreground whitespace-nowrap">{label}</span>
                            </div>
                            {catRate !== null && !(items.length === 1 && items[0].hasRef) && (
                              <div className="min-w-0 text-right">
                                <p data-testid="profit-group-pnl" className={`text-sm tabular-nums break-keep ${getProfitLossColor(catProfit)}`}>
                                  <span className="whitespace-nowrap">{catProfit >= 0 ? "+" : ""}{formatPriceByMode(catProfit)}</span>{" "}
                                  <span className="whitespace-nowrap">({formatRate(catRate)})</span>
                                </p>
                                <p className="text-sm text-muted-foreground tabular-nums break-keep">
                                  <span className="whitespace-nowrap">{formatPriceByMode(catRef)}</span>{" "}
                                  <span className="whitespace-nowrap">→ {formatPriceByMode(catCurrent)}</span>
                                </p>
                              </div>
                            )}
                          </div>
                          <StockGroupRows
                            key={`${marketView}-${key}`}
                            active={p === period}
                            items={items}
                            renderRow={({ stock, ticker, profitAmount, profitRate, currentValue, refValue, hasRef, fxGain, isForeign, fromPurchase, withSellProceeds }) => {
                              const startText = <>{formatPriceByMode(refValue)}{fromPurchase && <>{" "}<span data-testid="profit-stock-from-purchase" className="whitespace-nowrap">산 값<span className="sr-only">(기간 중 산 종목이라 시작 값은 평단 기준)</span></span></>}</>;
                              const priceGain = profitAmount - fxGain;
                              const showFx = hasRef && isForeign;
                              return (
                                <div
                                  key={stock.id}
                                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 py-2.5 pl-4 pr-0 items-start"
                                  data-testid="profit-stock-row"
                                >
                                  <p data-testid="profit-stock-name" className="min-w-0 text-sm font-semibold line-clamp-2 break-keep">{stock.name || ticker}</p>
                                  {hasRef ? (
                                    <>
                                      <div className="flex shrink-0 items-center justify-end gap-1">
                                        {showFx && <FxBreakdown priceGain={priceGain} fxGain={fxGain} fxApplied={period === "daily"} />}
                                        <p data-testid="profit-stock-pnl" className={`whitespace-nowrap text-sm tabular-nums font-semibold ${getProfitLossColor(profitAmount)}`}>
                                          {profitAmount >= 0 ? "+" : ""}{formatPriceByMode(profitAmount)} ({profitRate !== null ? formatRate(profitRate) : "--"})
                                        </p>
                                      </div>
                                      <p className="col-span-2 text-right text-sm text-muted-foreground tabular-nums">
                                        {withSellProceeds ? <span className="whitespace-nowrap">{startText}</span> : startText}
                                        {/* 기간 중 산 종목은 시작 값이 기준 종가가 아니라 평단×수량(5.188 qa R-1) — 같은 muted 글자, 새 색·모양 0 */}
                                        {/* 앞 공백은 글자로 둔다 — ml-1만 있으면 DOM·스크린 리더가 `…원산 값`으로 붙여 읽는다(5.188 ui-review 권고, 시각 여백은 같은 수준) */}
                                        {withSellProceeds ? (
                                          // 둘 다 있으면 [시작 값 산 값] / [→ 끝 값 판 돈 포함] 두 덩어리로 묶어 숫자·라벨이 갈라지지 않게 한다(5.209 ui.md)
                                          <>{" "}<span className="whitespace-nowrap">→ {formatPriceByMode(currentValue)}{" "}<span data-testid="profit-stock-with-sale">판 돈 포함<span className="sr-only">(기간 중 판 금액을 끝 값에 더함)</span></span></span></>
                                        ) : (
                                          <>{" "}→ {formatPriceByMode(currentValue)}</>
                                        )}
                                      </p>
                                    </>
                                  ) : (
                                    <div className="flex justify-end"><Badge variant="outline" className="text-xs px-1 py-0 h-4 md:h-5">기준가 없음</Badge></div>
                                  )}
                                </div>
                              );
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </TabsContent>
            ))}
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
