"use client";

// 자산 변화 · 전체 · 월 탭 = N월 결산(#32 r2). Hero(이름·증감·시작→끝·월 화살표, 기간 선택은 상위 고정) → 변화 원인 → 다음 달 준비.
// 계산은 전부 기기 안(로컬 스냅샷 + 엔진 래퍼). 서버로 보내는 값 없음 — GA는 source·result 열거형만.

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarPlus, ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAssetData } from "@/contexts/asset-data-context";
import { readDailySnapshots, readMonthlySnapshots } from "@/lib/asset/snapshot-storage";
import { readExchangeHistory } from "@/lib/finance/profit-utils";
import { useDividendTxIds } from "@/hooks/use-cash-tx-tags";
import { buildLiveAttributionCurr } from "@/lib/report/asset-report";
import {
  formatSettlementPoint, listSettlementMonths, SETTLEMENT_ICS_PATH, pickSettlementMonth,
  pickFirstRecordStart, resolveSettlementWindow, settlementGaResult, settlementRangeLabel, settlementWindowName,
  type SettlementCauses, type SettlementWindow,
} from "@/lib/report/settlement";
import { daysSinceRefresh, getStaleCategories, type RefreshCategory } from "@/lib/asset/asset-refresh-status";
import { track } from "@/lib/analytics/ga";
import { SECTION, GROUP_BADGE, SectionHeader } from "../../layout/ui/report-section";
import { CATEGORY_LABEL } from "../home/home-tip-box";
import { BODY_ENTER, CauseBlock, ChangeHero, computeSettlementCauses, PROGRESS_BADGE, settlementDelta, settlementName, STALE_BADGE } from "./change-hero";
import { CompositionBlock } from "./composition-block";
import { MonthlyLogBlock } from "./monthly-log-block";
import { buildMonthlyLog } from "@/lib/report/monthly-log";
import { PromptPreviewDialog } from "../../layout/ui/prompt-preview-dialog";
import { buildSettlementPrompt } from "@/lib/ai-prompts";
import type { ChangeInit } from "../../layout/navigation/navigation-context";
import { hasAnyAssets } from "@/lib/asset/asset-storage";

const kstToday = () => new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().split("T")[0];
const CAPTION = "text-sm text-muted-foreground text-pretty break-keep";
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

export function SettlementView({ initialMonth, source, focus }: { initialMonth?: string; source: NonNullable<ChangeInit["source"]>; focus?: ChangeInit["focus"] }) {
  const { assetData, exchangeRates, getAssetSummary, snapshotVersion } = useAssetData();
  // getAssetSummary는 자산·환율이 바뀔 때만 새로 만들어지므로 요약도 그때만 다시 계산한다(매 렌더 재계산 방지)
  const summary = useMemo(() => getAssetSummary(), [getAssetSummary]);
  const today = kstToday();
  // snapshotVersion이 바뀌면(저장·복원) 다시 읽는다
  const monthly = useMemo(() => (snapshotVersion >= 0 ? readMonthlySnapshots() : []), [snapshotVersion]);
  // 처음 맞는 결산(4.94) 시작점 — 팁·허브와 같은 입력(일별 기록·자산 id)이라 같은 구간이 나온다
  const firstRecord = useMemo(() => (snapshotVersion >= 0 ? pickFirstRecordStart(readDailySnapshots(), assetData, today) : null), [snapshotVersion, assetData, today]);
  const [month, setMonth] = useState(() => initialMonth ?? pickSettlementMonth(readMonthlySnapshots(), kstToday()));
  const [aiOpen, setAiOpen] = useState(false);
  const dividendIds = useDividendTxIds(); // 배당 입금 줄(5.190)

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
  const logShown = !!computed.ok && computed.value.window.kind !== "first_month" && !computed.value.window.firstRecord && log.recordedCount >= 2;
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

  if (monthly.length === 0 || !hasAssets) {
    return (
      <div data-testid="settlement-root" className="flex flex-col gap-3 sm:gap-4">
        <ChangeHero
          message={<span data-testid="settlement-empty">아직 기록된 달이 없어요. 앱을 계속 쓰면 다음 달부터 결산이 열려요</span>}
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
  const { name: windowName, inProgress } = settlementWindowName(w, today);

  return (
    <div data-testid="settlement-root" className="flex flex-col gap-3 sm:gap-4">
      <ChangeHero
        title={windowName}
        titleTestId="settlement-title"
        rangeTestId="settlement-range"
        range={firstMonth ? undefined : w.end === null || w.endDate === today ? `${formatSettlementPoint(w.startDate, w.startLegacy ? w.start?.month : undefined)} → 오늘` : settlementRangeLabel(w)}
        badge={inProgress ? <span data-testid="settlement-inprogress" className={PROGRESS_BADGE}>진행 중</span> : undefined}
        actions={arrows}
        delta={firstMonth ? null : delta}
        pct={pct}
        start={prevValue}
        end={currValue}
        message={<span data-testid="settlement-first-month">다음 달부터 결산이 열려요</span>}
        aside={stale && !firstMonth ? (
          <button
            type="button"
            data-testid="hero-stale-badge"
            data-screenshot-hide
            onClick={() => document.getElementById(PREP_ID)?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className={`relative ${STALE_BADGE} hover:text-foreground after:absolute after:-inset-x-1 after:-inset-y-2.5 after:content-['']`}
          >
            일부 이전 값
          </button>
        ) : undefined}
        note={w.longGap ? <span data-testid="settlement-gap-note">기록 간격이 길어 {w.gapDays}일 구간이에요</span> : undefined}
        contentKey={month}
      />

      {!firstMonth && <CauseBlock key={month} scope="month" mapped={mapped} estimatedLabel={estimatedLabel} cashTracked={cashTracked} />}

      {!limited && <CompositionBlock key={`composition-${month}`} w={w} liveBreakdown={live.breakdown} />}

      {/* 월별 기록(#127 R3) — 기록된 달(저장된 달 ∪ 이번 달) 2개 이상일 때만 인라인 카드. key 없음(월 이동에 리마운트하지 않음) */}
      {!limited && log.recordedCount >= 2 && <MonthlyLogBlock log={log} today={today} />}

      {!limited && (() => {
        // AI 질문(#54) — 화면에 보이는 결산 값만 담아 복사. 서버 전송 없음(클립보드만)
        const name = settlementName(w.month, today, false);
        return (
          <>
            <SettlementAiButton name={name} onOpen={() => setAiOpen(true)} />
            <PromptPreviewDialog
              open={aiOpen}
              onOpenChange={setAiOpen}
              title={<><Sparkles className="size-5 text-primary" />{name} 변화 AI 질문</>}
              description={<><span className="break-keep">아래 질문을 복사해 Grok·Gemini·GPT 등 AI에 붙여넣어 보세요.</span><span data-testid="settlement-ai-notice" className="mt-1 block break-keep font-medium text-orange-600 dark:text-orange-400">질문에 내 순자산 금액이 들어 있어요. 붙여넣기 전에 확인하세요.</span></>}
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
          </>
        );
      })()}

      <PrepBlock />
    </div>
  );
}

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
      className={`${AI_ROW_SURFACE} flex w-full min-h-14 items-center gap-3 px-4 py-3 text-left hover:bg-muted/40 motion-safe:active:scale-[0.99] motion-safe:transition-[background-color,scale] motion-safe:duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${BODY_ENTER}`}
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
      className="flex size-10 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40 motion-safe:transition-[background-color,color,transform] motion-safe:duration-150 motion-safe:active:scale-[0.96] outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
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

// 블록 7 — 다음 달 준비(개인 조작 요소라 공유 캡처에서 숨김)
function PrepBlock() {
  const { assetData } = useAssetData();
  const rows = getStaleRows(assetData);
  return (
    <section id={PREP_ID} className={`${SECTION} scroll-mt-20`} data-screenshot-hide>
      <SectionHeader icon={CalendarPlus} title="다음 달 준비" tone="info" />
      {rows.length === 0 ? (
        <p data-testid="prep-stale-empty" className={CAPTION}>모든 자산이 최근 값이에요</p>
      ) : (
        <div className="flex flex-col">
          {rows.map((r) => (
            <button
              key={r.category}
              type="button"
              data-testid="prep-stale-row"
              onClick={() => window.dispatchEvent(new CustomEvent("open-add-asset-sheet", { detail: { category: r.category } }))}
              className="flex min-h-10 items-center justify-between gap-3 rounded-lg px-1 py-2 text-left hover:bg-muted/40 active:scale-[0.98] transition-[background-color,transform] duration-150"
            >
              <span className="text-sm font-medium text-foreground">{CATEGORY_LABEL[r.category]}</span>
              <span className="ml-auto text-sm text-muted-foreground tabular-nums">
                {r.days !== null ? `${r.days}일 전 값 기준` : "갱신 기록 없음"}
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </button>
          ))}
        </div>
      )}
      {/* blob·download 속성 대신 같은 출처 정적 .ics URL로 이동 — iOS 웨일·크롬 등 WKWebView에서도 캘린더로 넘어간다(C19) */}
      <Button asChild variant="brand" className="w-full min-h-10">
        <a data-testid="prep-ics-button" href={SETTLEMENT_ICS_PATH} onClick={() => track("feature_use", { category: "settlement_ics" })}>캘린더에 매월 결산일 추가</a>
      </Button>
      <p data-testid="prep-ics-note" className={CAPTION}>캘린더 앱에서 매월 말일 저녁에 반복 일정을 추가해 주세요</p>
    </section>
  );
}
