"use client";

// 기간 기록 막대(5.191) — 자산 변화 일·주·월·연 4칸 공용. 막대 높이 = 순자산 수준, 막대 위 숫자 = 앞 기록 대비 증감(만원).
// 차이가 보이도록 축을 자를 수 있고(가장 낮은 막대 ≈35%), 자르면 범례 `N억부터` + 모든 막대 아래 물결 틈으로 알린다.
// DOM 막대(recharts 아님)·읽기 전용 — 계산은 호출처가 넘긴 값만 쓴다. 정확 금액(원)은 아래 상세 패널(PeriodDetail)에만.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { ChartColumn } from "lucide-react";
import { hasHeldItems } from "@/lib/asset/asset-storage";
import { ASSET_THEME, getProfitLossColor } from "@/config/theme";
import { formatNarrowKRW, formatPriceByMode } from "@/lib/number-utils";
import { InfoHint } from "../../layout/ui/info-hint";
import { SECTION } from "../../layout/ui/report-section";
import { edgeOf, fadeClass, type Edge } from "../detail/tabs/category-scroll-row";
import { BODY_ENTER, signed } from "./change-hero";

export type PeriodBarsPeriod = "day" | "week" | "month" | "year";

export interface PeriodBar {
  id: string;            // 기간 id(날짜·YYYY-MM·연도·"today")
  label: string;         // x 라벨(`11/28`·`~11/23`·`11월`·`2026`·`오늘`)
  subLabel?: string;     // x 라벨 둘째 줄(해 넘김 1월 칸의 연도)
  net: number;           // 순자산(원)
  diff: number | null;   // 앞 기록 대비(원). null = 첫 기록(또는 prevUnknown)
  prevUnknown?: boolean; // 앞 기록이 있었지만 값을 얻을 수 없음 — 라벨 muted `—`, 패널 `이전 기록 없음`(5.191 ui R2)
  current?: boolean;     // 진행 중(점선) — 맨 오른쪽 지금 값
  name: string;          // 상세 패널 1줄 이름(`11월 · 진행 중`)
  vsLabel?: string;      // 상세 패널 2줄 라벨(`10/28 기록 대비`·`2025년 말 대비`)
  ariaName: string;      // 스크린 리더 이름(`10월`)
  replaced?: boolean;    // 앞 기록과 이 칸 사이에 복원·불러오기로 상태를 통째로 바꿨다 — 숫자 라벨 muted `—`, 패널 증감 줄 숨김(#545, 새 문구 0)
}

// 막대 색 상수 — 한 곳에서만 바꾼다. 막대 = 순자산 수준이라 순자산 색 important(주황, 대표 결정 2026-11-30 '상세·성과 전반 순자산은 주황', 색 점검 C5).
// 선택 링은 brand(액션), 숫자 라벨은 손익색. 진행 중 = 면 40% + 점선 테두리
export const BAR_FILL = `${ASSET_THEME.important} bg-current`;
export const BAR_CURRENT = `${ASSET_THEME.important} border-[1.5px] border-b-0 border-dashed border-current bg-current/40`;
export const BAR_SELECTED = "ring-2 ring-inset ring-brand";

const PLOT = 100;          // 플롯 높이(px) — 위 여백 4(선택 링 2px와 라벨 사이, ui R1) + 라벨 22 + 플롯 100 + x 라벨 26 = 152 고정(연 경계 칸은 보조 라벨 12px이 더해져 줄 전체가 159로 늘어난다 — 5.224 D2)
const MIN_BAR = 6;
const EOK = 1e8;
const FLOOR_UNIT = 1e7;    // 축 시작 반올림 단위 0.1억

/**
 * 축 시작값(원). 최솟값이 최댓값의 50% 미만(또는 0 이하)·값이 모두 같으면 0부터(자르지 않음).
 * 아니면 가장 낮은 막대가 약 35% 높이가 되도록 min − (max − min)/3 을 0.1억 단위로 내림.
 */
export function periodBarsFloor(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const max = Math.max(...values);
  const min = Math.min(...values);
  if (min <= 0 || max <= 0 || min === max || min < max * 0.5) return 0; // 값이 모두 같으면(기록 1개 포함) 자를 이유가 없다 — 0부터
  const raw = min - (max - min) / 3;
  const floor = Math.floor(raw / FLOOR_UNIT) * FLOOR_UNIT;
  return floor > 0 && floor < min ? floor : 0;
}

/** 막대 높이(px) — 같은 축(floor~max) 위 순자산 비례, 최소 6px. 순자산이 크면 높이도 크다(단조) */
export function periodBarHeight(net: number, floor: number, max: number): number {
  const span = max - floor;
  if (span <= 0) return PLOT;
  const ratio = Math.max(0, net - floor) / span;
  return Math.max(MIN_BAR, Math.round(ratio * PLOT));
}

/** 범례 축 값 — `5.3억`·`5억`·`3,000만` */
export function formatAxisFloor(floor: number): string {
  if (floor >= EOK) return `${(Math.round(floor / FLOOR_UNIT) / 10).toString()}억`;
  return `${Math.round(floor / 1e4).toLocaleString("en-US")}만`;
}

/** 막대 위 숫자 라벨 — 만원 단위, 1천원 미만은 `0`(muted) */
export function periodBarLabel(diff: number): string {
  return formatNarrowKRW(diff, { signed: true, unit: "man" });
}

function ariaOf(b: PeriodBar, held = false): string {
  const net = `순자산 ${Math.round(b.net).toLocaleString("ko-KR")}원`;
  if (held || b.replaced) return `${b.ariaName}, ${net}`;
  if (b.diff === null) return `${b.ariaName}, ${net}, ${b.prevUnknown ? "이전 기록 없음" : "첫 기록"}`;
  const d = Math.round(b.diff);
  if (d === 0) return `${b.ariaName}, ${net}, 앞 기록과 같음`;
  return `${b.ariaName}, ${net}, 앞 기록보다 ${Math.abs(d).toLocaleString("ko-KR")}원 ${d > 0 ? "늘어남" : "줄어듦"}`;
}

// 물결 틈 — '잘린 막대' 표시. 카드색 선이라 막대를 가로지르는 틈처럼 보인다
export function WaveGap() {
  return (
    <svg aria-hidden viewBox="0 0 26 6" preserveAspectRatio="none" className="pointer-events-none absolute inset-x-0 bottom-[7px] h-1.5 w-full">
      <path d="M0 3 Q3.25 0 6.5 3 T13 3 T19.5 3 T26 3" fill="none" stroke="var(--card)" strokeWidth="2.5" />
    </svg>
  );
}

export function PeriodBars({ period, title, hint, headRight, legendTail, bars, selectedId, onSelect, detail, id, sectionRef }: {
  period: PeriodBarsPeriod;
  title: string;
  hint: string;
  headRight?: ReactNode;          // 머리 오른쪽(일: 연속 N일 · 기록률 N%)
  legendTail?: string;            // 범례 꼬리(`종가 기준`·`7일 단위`)
  bars: readonly PeriodBar[];     // 오래된 → 최근(오른쪽)
  selectedId: string;
  onSelect: (id: string) => void;
  detail?: (bar: PeriodBar) => ReactNode; // 상세 패널 추가 줄(월 종류별 보기·연 수정/삭제)
  id?: string;
  sectionRef?: Ref<HTMLElement>;
}) {
  // 보류 중: 막대 높이(순자산)만 남기고 앞 기록 대비 숫자·상세 증감은 숨긴다(#534 M2) — 호출처별 판정 없이 여기서 한 번
  const held = hasHeldItems();
  const nets = bars.map((b) => b.net);
  const floor = periodBarsFloor(nets);
  const max = nets.length ? Math.max(...nets) : 0;
  const cut = floor > 0;
  const selected = bars.find((b) => b.id === selectedId) ?? bars[bars.length - 1];

  const rowRef = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState<Edge>({ start: false, end: false });
  const syncEdge = useCallback(() => {
    const el = rowRef.current;
    if (!el) return;
    const next = edgeOf(el);
    setEdge((cur) => (cur.start === next.start && cur.end === next.end ? cur : next));
  }, []);
  // 첫 렌더 = 오른쪽 끝(최근)부터
  useLayoutEffect(() => {
    const el = rowRef.current;
    if (!el) return;
    el.scrollLeft = el.scrollWidth;
    syncEdge();
  }, [syncEdge, bars.length]);
  useEffect(() => {
    const el = rowRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(syncEdge);
    ro.observe(el);
    return () => ro.disconnect();
  }, [syncEdge]);
  // 선택 칸이 바뀌면 줄 안에 보이게(즉시, smooth 금지 — 연타해도 마지막 선택으로 수렴)
  const prevSel = useRef(selectedId);
  useEffect(() => {
    if (prevSel.current === selectedId) return;
    prevSel.current = selectedId;
    rowRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [selectedId]);

  // 막대는 처음에 기준선에서 오른다(motion-safe). 마운트 다음 프레임에 실제 높이로
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    const r = requestAnimationFrame(() => setGrown(true));
    return () => cancelAnimationFrame(r);
  }, []);

  // 칸은 52(md 64)에서 늘어나되 최대 112 — 칸이 적은 넓은 화면에서 막대 하나가 카드 절반을 차지하지 않게, 남는 폭은 양쪽 auto 여백(넘칠 땐 여백 0이라 잘림 없음)
  // ←/→ roving tabindex
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const i = bars.findIndex((b) => b.id === selected?.id);
    const next = bars[Math.min(bars.length - 1, Math.max(0, i + (e.key === "ArrowRight" ? 1 : -1)))];
    if (!next || next.id === selected?.id) return;
    e.preventDefault();
    onSelect(next.id);
    requestAnimationFrame(() => (rowRef.current?.querySelector(`[data-bar-id="${CSS.escape(next.id)}"]`) as HTMLElement | null)?.focus());
  };

  if (!selected) return null;
  const titleId = `period-bars-title-${period}`;
  return (
    <section
      id={id}
      ref={sectionRef}
      data-testid="period-bars"
      data-period={period}
      data-floor={floor}
      aria-labelledby={titleId}
      className={`${SECTION} ${BODY_ENTER} scroll-mt-20`}
      style={{ animationDelay: "120ms", animationFillMode: "backwards" }}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <ChartColumn aria-hidden className="size-5 shrink-0 text-primary" />
        <span id={titleId} data-testid="period-bars-title" className="text-base font-bold text-foreground">{title}</span>
        <span data-screenshot-hide className="inline-flex"><InfoHint summary={hint} /></span>
        {headRight && <span className="ml-auto text-sm text-muted-foreground tabular-nums">{headRight}</span>}
      </div>
      <p data-testid="period-bars-legend" className="text-2xs text-muted-foreground tabular-nums break-keep text-pretty">
        {/* 줄 머리 `·` 0(C152): 점을 앞 조각 끝에 붙이고 조각마다 nowrap — 줄은 조각 사이에서만 바뀐다 */}
        <span className="whitespace-nowrap">높이 = 순자산{cut && <>(<span className="font-semibold text-foreground">{formatAxisFloor(floor)}</span>부터)</>}{held && !legendTail ? "" : " ·"}</span>{" "}
        {!held && <span className="whitespace-nowrap">숫자 = 앞 기록 대비(만원){legendTail ? " ·" : ""}</span>}
        {legendTail ? <>{" "}<span className="whitespace-nowrap">{legendTail}</span></> : null}
      </p>

      <div
        ref={rowRef}
        role="group"
        aria-label={`${title} 막대`}
        onScroll={syncEdge}
        onKeyDown={onKey}
        className={`flex snap-x overflow-x-auto scroll-px-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*:first-child]:ml-auto [&>*:last-child]:mr-auto ${fadeClass(edge)}`}
      >
        {bars.map((b, i) => {
          const isSel = b.id === selected.id;
          const h = periodBarHeight(b.net, floor, max);
          const zero = b.diff !== null && Math.abs(b.diff) < 1e3;
          return (
            <button
              key={b.id}
              type="button"
              data-bar-id={b.id}
              data-testid={`period-bar-${b.id}`}
              data-net={Math.round(b.net)}
              data-diff={held || b.replaced || b.diff === null ? undefined : Math.round(b.diff)}
              data-replaced={b.replaced ? "" : undefined}
              data-current={b.current ? "" : undefined}
              data-selected={isSel ? "" : undefined}
              data-first={!held && !b.replaced && b.diff === null && !b.prevUnknown ? "" : undefined}
              aria-pressed={isSel}
              aria-label={ariaOf(b, held)}
              tabIndex={isSel ? 0 : -1}
              onClick={() => onSelect(b.id)}
              className={`tap-row relative flex min-h-[152px] shrink-0 grow basis-13 md:basis-16 max-w-28 snap-start flex-col items-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring/50 motion-safe:transition-[box-shadow] motion-safe:duration-150 ${isSel ? BAR_SELECTED : ""}`}
            >
              {/* 위 라벨 22 + 플롯 104 — 라벨은 막대 위 6px */}
              <span className="flex h-[126px] w-full flex-col items-center justify-end">
                {!held && <span
                  data-testid={`period-bar-label-${b.id}`}
                  className={`mb-1.5 whitespace-nowrap text-xs font-semibold tabular-nums leading-4 ${b.replaced || b.diff === null ? "font-normal text-muted-foreground" : zero ? "text-muted-foreground" : getProfitLossColor(b.diff)}`}
                >
                  {b.replaced ? "—" : b.diff === null ? (b.prevUnknown ? "—" : "첫 기록") : periodBarLabel(b.diff)}
                </span>}
                <span
                  aria-hidden
                  className={`relative block w-6.5 overflow-hidden rounded-t-[4px] motion-safe:transition-[height] motion-safe:duration-300 motion-safe:ease-out ${b.current ? BAR_CURRENT : BAR_FILL}`}
                  style={{ height: grown ? h : MIN_BAR, transitionDelay: grown ? `${Math.min(i, 12) * 30}ms` : undefined }}
                >
                  {cut && <WaveGap />}
                </span>
              </span>
              {/* 바닥 기준선 1px */}
              <span aria-hidden className="block h-px w-full bg-foreground/20" />
              <span className={`flex min-h-[25px] flex-col items-center justify-start pt-1 text-xs tabular-nums leading-4 ${isSel ? "font-bold text-foreground" : "text-muted-foreground"}`}>
                <span className="whitespace-nowrap">{b.label}</span>
                {b.subLabel && <span className="whitespace-nowrap text-2xs leading-3">{b.subLabel}</span>}
              </span>
            </button>
          );
        })}
      </div>

      <PeriodDetail bar={selected} extra={detail?.(selected)} held={held || !!selected.replaced} />
    </section>
  );
}

// 상세 패널 — 항상 마운트, 글자만 바뀐다. 라이트 = 면 없이 위 헤어라인, 다크 = muted 면(5.191 색 점검 C2: 라이트 손익색 대비 4.5 확보)
export const DETAIL_SURFACE = "border-t border-border pt-2 dark:border-t-0 dark:rounded-lg dark:bg-muted/50 dark:px-3 dark:py-2";
export function PeriodDetail({ bar, extra, held = false }: { bar: PeriodBar; extra?: ReactNode; held?: boolean }) {
  return (
    <div data-testid="period-detail" data-id={bar.id} aria-live="polite" className={`${DETAIL_SURFACE} tabular-nums`}>
      <div className="flex items-baseline justify-between gap-3">
        <span data-testid="period-detail-name" className="min-w-0 text-sm font-semibold text-foreground break-keep">{bar.name}</span>
        <span data-testid="period-detail-net" data-value={Math.round(bar.net)} className={`shrink-0 whitespace-nowrap text-sm font-semibold ${ASSET_THEME.importantText}`}>
          {formatPriceByMode(Math.round(bar.net))}
        </span>
      </div>
      {!held && <div className="mt-0.5 flex items-baseline justify-between gap-3">
        <span className="min-w-0 text-sm text-muted-foreground break-keep">{bar.diff === null ? (bar.prevUnknown ? "이전 기록 없음" : "첫 기록") : bar.vsLabel}</span>
        {bar.diff !== null && (
          <span
            data-testid="period-detail-diff"
            data-value={Math.round(bar.diff)}
            className={`shrink-0 whitespace-nowrap text-sm font-semibold ${Math.round(bar.diff) === 0 ? "text-muted-foreground" : getProfitLossColor(bar.diff)}`}
          >
            {signed(Math.round(bar.diff))}
          </span>
        )}
      </div>}
      {extra}
    </div>
  );
}
