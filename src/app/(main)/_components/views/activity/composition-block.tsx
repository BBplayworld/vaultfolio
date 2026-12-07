"use client";

// 월 탭 자산 구성(#83, 4.51 → 5.191 통합 카드 접힘 줄) — 결산 구간 시작→끝 자산군 비중(총자산 기준). 계산은 computeMonthComposition.
// 금액·리본·범례 없음. 숨김이면 null.

import { hasHeldItems } from "@/lib/asset/asset-storage";
import { useEffect, useId, useRef, useState } from "react";
import { ChartColumn, ChevronDown } from "lucide-react";
import { MAIN_PALETTE, pickOnColor } from "@/config/theme";
import { trackScreen } from "@/lib/analytics/ga";
import {
  COMPOSITION_LABELS, computeMonthComposition, displayBarWidths, type CompositionBreakdown, type CompositionKey, type MonthCompositionItem,
} from "@/lib/report/composition";
import type { SettlementWindow } from "@/lib/report/settlement";
import { InfoHint } from "../../layout/ui/info-hint";

// change-hero의 CAUSE_BADGE와 같은 값(해당 파일 무변경 조건으로 비공개 상수를 복제하지 않고 값만 맞춘다)
const BADGE = "shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs font-semibold text-muted-foreground";
export const COMPOSITION_HINT = "홈 도넛은 부채도 함께 나눠 보여줘서 같은 항목도 %가 다를 수 있어요. 이 블록은 부동산·주식·암호화폐·현금성의 합을 100%로 봐요.";
// 실물이 비중에 들어 있을 때만 쓰는 문구(실물 0건은 위 COMPOSITION_HINT 그대로)
export const COMPOSITION_HINT_PHYSICAL = "홈 도넛은 부채도 함께 나눠 보여줘서 같은 항목도 %가 다를 수 있어요. 이 블록은 부동산·실물·주식·암호화폐·현금성의 합을 100%로 봐요.";
/** 자산군 고정 색 — 같은 자산군은 두 시점·모든 달에서 같은 색(실물 = 홈 도넛 실물 [8]) */
export const COMPOSITION_COLORS: Record<CompositionKey, string> = {
  realEstate: MAIN_PALETTE[0], physical: MAIN_PALETTE[8], stocks: MAIN_PALETTE[4], crypto: MAIN_PALETTE[3], cash: MAIN_PALETTE[5],
};
const ENTER = "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-left-2 motion-safe:duration-300";

function ariaRow(i: MonthCompositionItem): string {
  // 보이는 글자(startText·endText)와 같은 값을 읽는다(5.188 D1 소수 1자리 포함)
  if (i.delta === 0) return `${i.label} ${i.startText}에서 ${i.endText}, 변화 없음`;
  return `${i.label} ${i.startText}에서 ${i.endText}, ${Math.abs(i.delta)}%포인트 ${i.delta > 0 ? "증가" : "감소"}`;
}

function Bar({ side, items, delay }: { side: "start" | "end"; items: MonthCompositionItem[]; delay: number }) {
  // 안내용 막대: 표시 폭만 최소 비중 보장(숫자는 실제 값)
  const widths = displayBarWidths(items.map((it) => (side === "start" ? it.startRatio : it.endRatio)));
  return (
    <div
      data-testid={`composition-bar-${side}`}
      className={`flex h-8 w-full overflow-hidden rounded-lg sm:h-10 origin-left ${ENTER} [animation-fill-mode:backwards]`}
      style={{ animationDelay: `${delay}ms` }}
    >
      {items.map((it, idx) => {
        const ratio = side === "start" ? it.startRatio : it.endRatio;
        const pct = side === "start" ? it.startPct : it.endPct;
        if (ratio <= 0) return null;
        const width = widths[idx];
        const color = COMPOSITION_COLORS[it.key];
        return (
          <div
            key={it.key}
            data-testid={`composition-seg-${side}-${it.key}`}
            data-ratio={ratio}
            className={`flex items-center justify-center overflow-hidden whitespace-nowrap text-xs font-semibold tabular-nums motion-safe:transition-[width] motion-safe:duration-300 ${idx > 0 ? "shadow-[-2px_0_0_0_var(--card)]" : ""}`}
            style={{ width: `${width}%`, backgroundColor: color, color: pickOnColor(color) }}
          >
            {width >= 11 ? `${pct}%` : null}
          </div>
        );
      })}
    </div>
  );
}

/** 접힌 줄 결론 낱말 — 가장 큰 |%p| 1개(`현금성 +1%p`), 모두 0이면 `거의 같아요`. 값은 행 delta 그대로(계산 0) */
export function compositionSummary(items: readonly MonthCompositionItem[]): string {
  const top = items.filter((i) => i.delta !== 0).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0];
  return top ? `${top.label} ${top.deltaText}` : "거의 같아요";
}

// 5.191: 월 통합 카드 안 접힘 줄(`자산 구성` + 결론 낱말) → 펼치면 현행 두 막대 + 자산군 행(문장 줄 삭제). 기본 접힘·저장 안 함.
// GA 화면 키 activity:change:composition은 '블록이 보임' → '처음 펼침'으로 의미가 바뀐다(판독 경계 = 머지 시각)
export function CompositionBlock({ w, liveBreakdown, itemClass = "", rowClass = "flex min-h-11 w-full items-center gap-2.5 text-left" }: {
  w: SettlementWindow; liveBreakdown?: CompositionBreakdown | null;
  itemClass?: string; // 통합 카드 행 사이 헤어라인
  rowClass?: string;  // 통합 카드 행 버튼 모양(settlement-view가 다른 행과 같은 상수를 넘긴다)
}) {
  const c = computeMonthComposition(w, liveBreakdown);
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const sent = useRef(false);
  useEffect(() => {
    if (!open || sent.current) return;
    sent.current = true;
    trackScreen("activity:change:composition");
  }, [open]);
  if (!c || hasHeldItems()) return null; // 보류 중: 유효 항목만의 비중 비교는 오귀속(%p) → 블록 숨김(#534 M2)

  return (
    <div data-testid="composition-block" className={itemClass}>
      <button
        type="button"
        data-testid="composition-fold"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className={rowClass}
      >
        <ChartColumn aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <span id="composition-title" data-testid="composition-title" className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">자산 구성</span>
        <span data-testid="composition-fold-summary" className="shrink-0 whitespace-nowrap text-sm text-muted-foreground tabular-nums">{compositionSummary(c.items)}</span>
        <ChevronDown aria-hidden className={`size-4 shrink-0 text-muted-foreground motion-safe:transition-transform motion-safe:duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      <div
        id={panelId}
        role="region"
        aria-labelledby="composition-title"
        {...(open ? {} : { inert: true, "aria-hidden": true })}
        className={`grid ease-out motion-safe:transition-[grid-template-rows] motion-safe:duration-200 ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="space-y-3 pb-3">
            <div className="flex items-center gap-1.5">
              <span data-testid="composition-badge" className={BADGE}>총자산 기준</span>
              <span data-screenshot-hide data-testid="composition-hint"><InfoHint summary={c.items.some((i) => i.key === "physical") ? COMPOSITION_HINT_PHYSICAL : COMPOSITION_HINT} /></span>
            </div>
            <div data-testid="composition-compare" aria-hidden="true" className="space-y-1.5">
              <div data-testid="composition-label-start" className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">{c.startLabel}</div>
              <Bar side="start" items={c.items} delay={0} />
              <Bar side="end" items={c.items} delay={60} />
              <div data-testid="composition-label-end" className="text-xs font-semibold text-foreground tabular-nums whitespace-nowrap">{c.endLabel}</div>
            </div>
            <span data-testid="composition-sr-range" className="sr-only">{c.startLabel}부터 {c.endLabel}까지 비교</span>
            <ul data-testid="composition-rows" className="pt-1 sm:grid sm:grid-cols-2 sm:gap-x-8">
              {c.items.map((it, i) => (
                <li
                  key={it.key}
                  data-testid={`composition-row-${it.key}`}
                  aria-label={ariaRow(it)}
                  className={`grid grid-cols-[auto_1fr_auto_auto] items-center gap-x-2 py-1.5 text-sm ${ENTER} [animation-fill-mode:backwards]`}
                  style={{ animationDelay: `${i * 25}ms` }}
                >
                  <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: COMPOSITION_COLORS[it.key] }} />
                  <span aria-hidden className="text-muted-foreground break-keep">{COMPOSITION_LABELS[it.key]}</span>
                  <span aria-hidden className="tabular-nums text-foreground whitespace-nowrap">{it.startText} → {it.endText}</span>
                  <span
                    aria-hidden
                    data-testid={`composition-delta-${it.key}`}
                    className={`min-w-14 text-right tabular-nums whitespace-nowrap ${it.delta === 0 ? "font-normal text-muted-foreground" : "font-semibold text-foreground"}`}
                  >
                    {it.deltaText}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
