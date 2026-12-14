"use client";

// 자산 변화 · 전체 · 월 탭 = N월 결산(#32 r2). Hero(이름·증감·시작→끝·월 화살표, 기간 선택은 상위 고정) → 변화 원인 → 다음 달 준비.
// 계산은 전부 기기 안(로컬 스냅샷 + 엔진 래퍼). 서버로 보내는 값 없음 — GA는 source·result 열거형만.

import { hasHeldItems } from "@/lib/asset/asset-storage";
import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarPlus, ChevronLeft, ChevronRight, Clock, Sparkles, CalendarRange } from "lucide-react";
import { useAssetData } from "@/contexts/asset-data-context";
import { readDailySnapshots, readMonthlySnapshots } from "@/lib/asset/snapshot-storage";
import { readExchangeHistory } from "@/lib/finance/profit-utils";
import { useDividendTxIds } from "@/hooks/use-cash-tx-tags";
import { buildLiveAttributionCurr } from "@/lib/report/asset-report";
import {
  listSettlementMonths, SETTLEMENT_ICS_PATH, pickDefaultSettlementMonth,
  pickFirstRecordStart, resolveSettlementWindow, settlementGaResult, settlementHeroRange, settlementRangeLabel, settlementWindowName,
  settlementWaitMessage, SETTLEMENT_PAST_FIRST_MONTH_MESSAGE,
  type SettlementCauses, type SettlementWindow,
} from "@/lib/report/settlement";
import { daysSinceRefresh, getStaleCategories, type RefreshCategory } from "@/lib/asset/asset-refresh-status";
import { track } from "@/lib/analytics/ga";
import { SECTION } from "../../layout/ui/report-section";
import { CATEGORY_LABEL } from "../home/home-tip-box";
import { BODY_ENTER, CauseBlock, ChangeHero, computeSettlementCauses, PROGRESS_BADGE, settlementDelta, settlementName, settlementReplaced, STALE_BADGE } from "./change-hero";
import { useReplaceDates } from "@/hooks/use-replace-dates";
import { WaitMessage } from "./wait-message";
import { CompositionBlock } from "./composition-block";
import { MonthlyLogBlock } from "./monthly-log-block";
import { buildMonthlyLog } from "@/lib/report/monthly-log";
import { PromptPreviewDialog } from "../../layout/ui/prompt-preview-dialog";
import { buildSettlementPrompt } from "@/lib/ai-prompts";
import type { ChangeInit } from "../../layout/navigation/navigation-context";
import { hasAnyAssets } from "@/lib/asset/asset-storage";
import { yearEntryYear } from "@/lib/report/year-settlement";
import { kstTodayString } from "@/lib/asset/import-inherit";
import { ASSET_THEME } from "@/config/theme";

const kstToday = () => kstTodayString();
const PREP_ID = "settlement-prep";

interface SettlementResult {
  window: SettlementWindow;
  prevValue: number;
  currValue: number;
  delta: number;
  pct: number | null;
  mapped: SettlementCauses;
  live: ReturnType<typeof buildLiveAttributionCurr>;
  estimatedLabel: "추정" | "일부 추정";
  cashTracked: boolean;
}

export function SettlementView({ initialMonth, source, focus, onOpenYear }: { initialMonth?: string; source: NonNullable<ChangeInit["source"]>; focus?: ChangeInit["focus"]; onOpenYear?: () => void }) {
  const { assetData, exchangeRates, getAssetSummary, snapshotVersion } = useAssetData();
  // getAssetSummary는 자산·환율이 바뀔 때만 새로 만들어지므로 요약도 그때만 다시 계산한다(매 렌더 재계산 방지)
  const summary = useMemo(() => getAssetSummary(), [getAssetSummary]);
  const today = kstToday();
  // snapshotVersion이 바뀌면(저장·복원) 다시 읽는다
  const monthly = useMemo(() => (snapshotVersion >= 0 ? readMonthlySnapshots() : []), [snapshotVersion]);
  // 처음 맞는 결산(4.94) 시작점 — 팁·허브와 같은 입력(일별 기록·자산 id)이라 같은 구간이 나온다
  const firstRecord = useMemo(() => (snapshotVersion >= 0 ? pickFirstRecordStart(readDailySnapshots(), assetData, today) : null), [snapshotVersion, assetData, today]);
  const [month, setMonth] = useState(() => initialMonth ?? pickDefaultSettlementMonth(readMonthlySnapshots(), kstToday(), firstRecord));
  const [aiOpen, setAiOpen] = useState(false);
  const dividendIds = useDividendTxIds(); // 배당 입금 줄(5.190)
  const replaceDates = useReplaceDates(); // 바꾼 구간은 증감·원인·구성·AI 숨김(#545)

  const computed = useMemo((): { ok: true; value: SettlementResult } | { ok: false; error: unknown } => {
    try {
      const w = resolveSettlementWindow(monthly, month, today, firstRecord);
      const start = w.start;
      const live = buildLiveAttributionCurr(assetData, exchangeRates, summary);
      const { prevValue, currValue, delta, pct } = settlementDelta(w, summary.netAsset);
      const { mapped, estimatedLabel, cashTracked } = computeSettlementCauses({
        start, end: w.end, live, deltaNet: delta, startDate: w.startDate, endDate: w.endDate,
        liveCash: summary.cashValue, exchangeHistory: readExchangeHistory(), assetData, rates: exchangeRates, dividendIds,
      });
      return { ok: true, value: { window: w, prevValue, currValue, delta, pct, mapped, live, estimatedLabel, cashTracked } };
    } catch (error) {
      return { ok: false, error };
    }
  }, [monthly, month, today, firstRecord, assetData, exchangeRates, summary, dividendIds]);

  // 결산 계산 실패 — 화면 마운트당 console 1회, 오류 이름·메시지만(자산 값·월 값은 남기지 않는다, #311). GA 변경 0
  const errorLoggedRef = useRef(false);
  useEffect(() => {
    if (computed.ok || errorLoggedRef.current) return;
    errorLoggedRef.current = true;
    const e = computed.error;
    console.error("[settlement] 결산 계산 실패", e instanceof Error ? `${e.name}: ${e.message}` : typeof e);
  }, [computed]);

  // 월별 기록(#127) — 선택 달과 무관(월 화살표로 바뀌지 않음). 이번 달 줄 = 결산과 같은 live breakdown·summary.netAsset
  const liveBreakdown = computed.ok ? computed.value.live.breakdown : undefined;
  const log = useMemo(
    () => buildMonthlyLog(monthly, today, { breakdown: liveBreakdown, netAsset: summary.netAsset }),
    [monthly, today, liveBreakdown, summary.netAsset],
  );

  // settlement_view — 월 탭 진입(마운트)당 1회. 월 화살표 이동으로는 다시 보내지 않는다.
  const sentRef = useRef(false);
  useEffect(() => {
    if (sentRef.current || !computed.ok) return;
    sentRef.current = true;
    track("settlement_view", { source, result: settlementGaResult(computed.value.window) });
  }, [computed, source]);

  // 월별 기록 바로 가기(4.83) — 월 탭 렌더 후 카드로 1회 스크롤(reduced-motion이면 즉시). 해시·저장에는 남기지 않는다
  const focusedRef = useRef(false);
  // 5.191: 기록된 달이 1개 이상이면 월별 막대(첫 달은 `첫 기록` 칸 1개)
  const logShown = !!computed.ok && log.recordedCount >= 1;
  useEffect(() => {
    if (focus !== "monthly-log" || focusedRef.current || !logShown) return;
    focusedRef.current = true;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("monthly-log-block")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [focus, logShown]);

  // 월 화살표 — 기록 없는 달은 건너뛰고, 끝(13개월 보존 범위·이번 달)에서는 비활성
  const enabledMonths = listSettlementMonths(monthly, today).filter((i) => i.enabled).map((i) => i.month);
  const prevMonth = [...enabledMonths].reverse().find((m) => m < month);
  const nextMonth = enabledMonths.find((m) => m > month);
  const arrows = (
    <div data-screenshot-hide className="flex items-center gap-1">
      <MonthArrow dir="prev" target={prevMonth} onMove={setMonth} />
      <MonthArrow dir="next" target={nextMonth} onMove={setMonth} />
    </div>
  );

  const hasAssets = hasAnyAssets(assetData);
  // 1월 연 결산 입구(5.218) — 연 탭의 닫힌 결산 판정 재사용. 연 탭 이동 콜백이 없으면 숨김
  const entryYear = onOpenYear ? yearEntryYear(assetData.yearlyNetAssets ?? [], today, month, monthly) : null;

  if (monthly.length === 0 || !hasAssets) {
    return (
      <div data-testid="settlement-root" className="flex flex-col gap-3 sm:gap-4">
        <ChangeHero
          message={<span data-testid="settlement-empty"><WaitMessage text={settlementWaitMessage(assetData, readDailySnapshots(), today)} /></span>}
        />
      </div>
    );
  }

  if (!computed.ok) {
    return (
      <div data-testid="settlement-root" className="flex flex-col gap-3 sm:gap-4">
        <ChangeHero
          title={settlementName(month, today, false)}
          titleTestId="settlement-title"
          actions={arrows}
          message={<span data-testid="settlement-error">결산을 계산하지 못했어요. 다시 열어도 같으면 &apos;의견·요청 보내기&apos;로 알려 주세요</span>}
          contentKey={month}
        />
      </div>
    );
  }

  const { window: w, prevValue, currValue, delta, pct, mapped, live, estimatedLabel, cashTracked } = computed.value;
  const stale = getStaleRows(assetData).length > 0;
  const firstMonth = w.kind === "first_month";
  // 처음 맞는 결산(4.94)은 Hero·원인까지만 — 구성·월별 기록·AI는 숨김
  const limited = firstMonth || !!w.firstRecord;
  // 선택 달 구간(시작 기록 → 끝 기록·지금) 안에 복원·불러오기가 있으면 그 차이는 변화가 아니다 — 보류와 같은 자리에서 숨긴다(#545)
  const replaced = !firstMonth && settlementReplaced(replaceDates, w);
  const aiHidden = limited || hasHeldItems() || replaced; // 보류 중·바꾼 구간: 증감·원인이 든 AI 질문 숨김(#534 M2)
  const { name: windowName, inProgress } = settlementWindowName(w, today);

  return (
    <div data-testid="settlement-root" className="flex flex-col gap-3 sm:gap-4">
      <ChangeHero
        title={windowName}
        titleTestId="settlement-title"
        rangeTestId="settlement-range"
        range={settlementHeroRange(w, today)}
        badge={inProgress ? <span data-testid="settlement-inprogress" className={PROGRESS_BADGE}>진행 중</span> : undefined}
        actions={arrows}
        delta={firstMonth ? null : delta}
        pct={pct}
        start={prevValue}
        end={currValue}
        replaced={replaced}
        message={<span data-testid="settlement-first-month">{w.month === today.slice(0, 7) ? <WaitMessage text={settlementWaitMessage(assetData, readDailySnapshots(), today)} /> : SETTLEMENT_PAST_FIRST_MONTH_MESSAGE}</span>}
        aside={stale && !firstMonth ? (
          <button
            type="button"
            data-testid="hero-stale-badge"
            data-screenshot-hide
            onClick={() => document.getElementById(PREP_ID)?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className={`tap-row relative ${STALE_BADGE} hover:text-foreground after:absolute after:-inset-x-1 after:-inset-y-2.5 after:content-['']`}
          >
            일부 이전 값
          </button>
        ) : undefined}
        note={w.longGap ? <span data-testid="settlement-gap-note">기록 간격이 길어 {w.gapDays}일 구간이에요</span> : undefined}
        contentKey={month}
      />

      {!firstMonth && !replaced && <CauseBlock key={month} scope="month" mapped={mapped} estimatedLabel={estimatedLabel} cashTracked={cashTracked} />}

      {/* 월별 막대(5.191) — 기록된 달마다 1칸, 칸 선택 = 선택 달(Hero ‹ ›와 같은 상태). key 없음(월 이동에 리마운트하지 않음) */}
      {logShown && <MonthlyLogBlock log={log} today={today} month={month} onSelect={setMonth} monthly={monthly} firstRecord={firstRecord} replaceDates={replaceDates} />}

      {/* 월 하단 통합 카드(5.191) — 오래된 값·자산 구성·AI 질문·캘린더 행 1장. ①④는 지금 기준, ②③은 선택 달. 개인 조작 요소라 공유 캡처에서 숨김 */}
      <section id={PREP_ID} data-testid="settlement-prep" data-screenshot-hide className="rounded-xl bg-card px-4 py-1 dark:shadow-sm scroll-mt-20">
        {entryYear !== null && (
          <div className={EXTRA_ITEM}>
            <button
              type="button"
              data-testid="year-entry-row"
              onClick={() => { track("feature_use", { category: "year_settle_entry" }); onOpenYear?.(); }}
              className={EXTRA_ROW}
            >
              <CalendarRange aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{entryYear}년 결산 보기</span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            </button>
          </div>
        )}
        {getStaleRows(assetData).map((r) => (
          <div key={r.category} className={EXTRA_ITEM}>
            <button
              type="button"
              data-testid={`prep-stale-row-${r.category}`}
              onClick={() => window.dispatchEvent(new CustomEvent("open-add-asset-sheet", { detail: { category: r.category } }))}
              className={EXTRA_ROW}
            >
              <Clock aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{CATEGORY_LABEL[r.category]}</span>
              <span className={`shrink-0 whitespace-nowrap tabular-nums ${STALE_BADGE}`}>{r.days !== null ? `${r.days}일 전 값` : "갱신 기록 없음"}</span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            </button>
          </div>
        ))}
        {!limited && !replaced && (
          <CompositionBlock key={`composition-${month}`} w={w} liveBreakdown={live.breakdown} itemClass={EXTRA_ITEM} rowClass={EXTRA_ROW} />
        )}
        {!aiHidden && (
          <div className={EXTRA_ITEM}>
            <button type="button" data-testid="ai-ask-row" onClick={() => setAiOpen(true)} className={EXTRA_ROW}>
              <Sparkles aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">AI에게 {settlementName(w.month, today, false)} 변화 물어보기</span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            </button>
          </div>
        )}
        <div className={EXTRA_ITEM}>
          {/* blob·download 속성 대신 같은 출처 정적 .ics URL로 이동 — iOS 웨일·크롬 등 WKWebView에서도 캘린더로 넘어간다(C19) */}
          <a data-testid="prep-ics-row" href={SETTLEMENT_ICS_PATH} onClick={() => track("feature_use", { category: "settlement_ics" })} className={EXTRA_ROW}>
            <CalendarPlus aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-brand dark:text-indigo-300">매월 결산일을 캘린더에 추가</span>
            <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          </a>
        </div>
      </section>

      {!aiHidden && (() => {
        // AI 질문(#54) — 화면에 보이는 결산 값만 담아 복사. 서버 전송 없음(클립보드만)
        const name = settlementName(w.month, today, false);
        return (
          <PromptPreviewDialog
            open={aiOpen}
            onOpenChange={setAiOpen}
            title={<><Sparkles className="size-5 text-primary" />{name} 변화 AI 질문</>}
            description={<><span className="break-keep">아래 질문을 복사해 Grok·Gemini·GPT 등 AI에 붙여넣어 보세요.</span><span data-testid="settlement-ai-notice" className={`mt-1 block break-keep font-medium ${ASSET_THEME.warningText}`}>질문에 내 순자산 금액이 들어 있어요. 붙여넣기 전에 확인하세요.</span></>}
            tabs={[{
              id: "settlement",
              label: "결산",
              getPrompt: () => buildSettlementPrompt({
                name, rangeLabel: settlementRangeLabel(w), kind: w.kind, longGap: w.longGap, gapDays: w.gapDays,
                prevValue, currValue, delta, pct, causes: mapped.causes, estimatedLabel,
              }),
            }]}
            copySuccessMessage="결산 질문이 복사되었습니다."
            onCopy={() => track("feature_use", { category: "ai_prompt", method: "prompt_copy", source: "settlement" })}
          />
        );
      })()}
    </div>
  );
}

// 월 하단 통합 카드 행(5.191) — 줄 전체 버튼·링크, press scale 없음, hover 면·포커스 링. 행 사이 헤어라인
const EXTRA_ITEM = "border-b border-border dark:border-border/40 last:border-0";
const EXTRA_ROW = "-mx-4 flex min-h-11 w-[calc(100%+2rem)] items-center gap-2.5 px-4 text-left outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50 motion-safe:transition-[background-color] motion-safe:duration-150";

// SECTION 외피(면·hairline·그림자·radius)만 재사용 — 섹션 안쪽 패딩·간격은 행 버튼에 맞게 따로
const AI_ROW_SURFACE = SECTION.replace(" p-4 space-y-3", "");

// AI 질문 행 버튼(#54) — 보조 카드형(brand 아님: 아래 "캘린더 추가"가 주 버튼). 외피는 SECTION과 같은 면·그림자
// title·testId는 성적표(5.108 C7)가 재사용할 때만 넘긴다 — testId={null}이면 data-testid 없음. 결산 사용처는 기본값 그대로
export function SettlementAiButton({ name, onOpen, title, testId = "settlement-ai-button" }: { name: string; onOpen: () => void; title?: string; testId?: string | null }) {
  return (
    <button
      type="button"
      data-testid={testId ?? undefined}
      data-screenshot-hide
      onClick={onOpen}
      className={`${AI_ROW_SURFACE} flex w-full min-h-14 items-center gap-3 px-4 py-3 text-left hover:bg-muted/40 tap-row motion-safe:duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${BODY_ENTER}`}
      style={{ animationDelay: "160ms", animationFillMode: "backwards" }}
    >
      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400">
        <Sparkles className="size-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-bold text-foreground text-pretty break-keep">{title ?? `AI에게 ${name} 변화 물어보기`}</span>
        <span className="block text-sm text-muted-foreground break-keep">복사해서 외부 AI에 붙여넣기</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );
}

// 월 이동 화살표 — 40×40 원형, 이동할 달이 없으면 비활성
function MonthArrow({ dir, target, onMove }: { dir: "prev" | "next"; target?: string; onMove: (m: string) => void }) {
  const Icon = dir === "prev" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      data-testid={dir === "prev" ? "settlement-prev-month" : "settlement-next-month"}
      aria-label={dir === "prev" ? "이전 달" : "다음 달"}
      title={target ? undefined : "기록이 없는 달이에요"}
      disabled={!target}
      onClick={() => target && onMove(target)}
      className="flex size-10 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40 motion-safe:duration-150 tap tap-btn outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <Icon className="size-4" />
    </button>
  );
}

// 갱신이 필요한 자산 — 홈 넛지와 같은 기준(getStaleCategories). 보유하지 않은 카테고리는 뺀다.
function getStaleRows(assetData: ReturnType<typeof useAssetData>["assetData"]): { category: RefreshCategory; days: number | null }[] {
  const owned: Record<RefreshCategory, boolean> = {
    stock: assetData.stocks.length > 0,
    crypto: assetData.crypto.length > 0,
    cash: assetData.cash.length > 0,
    loan: assetData.loans.length > 0,
  };
  return getStaleCategories(assetData.lastUpdated)
    .filter((c) => owned[c])
    .map((category) => ({ category, days: daysSinceRefresh(category) }));
}
