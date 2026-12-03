"use client";

// R4.1: 연도별 수익률 격자 — 연대(열) × 끝자리(행) 색 농도 격자. 셀 = ±N.N(%) + 손익색 알파. 해를 누르거나 끌면 읽기 줄.
// 셀 높이 40, 가로는 카드 가장자리까지 펼쳐 390 약 49px, 320 S&P 7열은 39.4px(CEO 승인 예외: 320·7열 year-cell만, 39 미만이면 FAIL).
// 알파 = 0.10 + 0.50×min(|등락|/40, 1), 글자 foreground(대비 ≥4.5), 부호 글자로도 방향이 구분된다.
import { useRef, useState, type KeyboardEvent } from "react";
import type { IndexView } from "@/lib/invest/calc";
import { NOWRAP_YEAR_SUFFIX, NoBreak, ReadoutChips } from "./nowrap";
import { useElementWidth } from "./use-width";
import { READOUT_HINT, fmtLevel, fmtPct, readoutOf } from "@/lib/invest/text";
import { getProfitLossColor } from "@/config/theme";

// 칸 글자는 aria-label·표·읽기 줄과 같은 공통 fmtPct(`toFixed`) 한 벌에서 `%`만 뗀다(5.143 N1: 따로 반올림하면 .x5 칸이 0.1%p 어긋남)
const f1 = (v: number) => fmtPct(v).slice(0, -1);
export const gridAlpha = (retPct: number) => 0.1 + 0.5 * Math.min(Math.abs(retPct) / 40, 1);

// showPeriod(5.200, 기본 true): false면 기간 밑줄·`아래 기간 수익률에서 고른 기간` 범례 없음(기간 카드가 없는 화면)
export function YearGrid({ view, period, showLevels, question, onYear, showPeriod = true }: { view: IndexView; period: { sy: number; ey: number }; showLevels: boolean; question?: string; onYear?: () => void; showPeriod?: boolean }) {
  const [sel, setSelRaw] = useState<number | null>(null);
  // 해 선택은 어느 경로(탭·끌기·키보드)든 한 곳으로 — GA 집계용 콜백(연도 값은 넘기지 않는다)
  const setSel = (y: number) => { setSelRaw(y); onYear?.(); };
  const first = view.start + 1, last = view.last;
  const decs: number[] = [];
  for (let t = Math.floor(first / 10) * 10; t <= Math.floor(last / 10) * 10; t += 10) decs.push(t);
  const ref = useRef<HTMLDivElement>(null);
  // D-9: 격자 폭으로 열 머리(`1960년대`/`60년대`)·행 라벨(`0년`/`0`) 길이를 정한다. 320 셀 폭 39 미만 금지
  const gw = useElementWidth(ref);
  // 5.200 ui-review 권고6: 1280+ 루트 글자 14px에서 `1960년/대`·`0/년` 2줄 방지 — 머리는 칸 64px부터, 행 라벨 칸 24px(14px `0년` 실측 약 23px)
  const rowW = gw >= 328 ? 24 : 12, cellW = gw > 0 ? (gw - rowW) / decs.length : 0, longHead = cellW >= 64;
  const dragging = useRef(false);
  const cellAt = (x: number, y: number) => (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>("[data-y]");
  const pick = (x: number, y: number) => { const c = cellAt(x, y); if (c) { const Y = +c.dataset.y!; if (Y !== sel) setSel(Y); } };
  const move = (e: KeyboardEvent, Y: number) => {
    const d = e.key === "ArrowLeft" ? -10 : e.key === "ArrowRight" ? 10 : e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    if (!d) return;
    const to = Y + d;
    if (to < first || to > last) return;
    e.preventDefault();
    setSel(to);
    ref.current?.querySelector<HTMLElement>(`[data-y="${to}"]`)?.focus();
  };
  const ro = sel != null ? readoutOf(view, sel) : null;
  const cap = "해마다 연말 기준 등락(%) · 배당 제외";
  return (
    <section data-testid="yearly-grid" className="rounded-2xl bg-card p-4 shadow-sm dark:shadow-none">
      {question && <p data-testid="q-grid" className="mb-2 text-xs text-muted-foreground text-balance break-keep">{question}</p>}
      <h3 data-testid="yearly-grid-title" className="text-base font-bold">{view.label} 연도별 수익률</h3>
      <p className="mt-1 text-xs leading-snug text-muted-foreground text-pretty break-keep">{cap}</p>
      <div
        ref={ref} role="grid" aria-label={`${view.label} 연도별 수익률, 열은 연대·행은 끝자리`} data-testid="year-grid"
        style={{ gridTemplateColumns: `${rowW}px repeat(${decs.length}, minmax(0, 1fr))`, touchAction: "pan-y" }}
        className="-mx-4 mt-3 grid [--gl:37_99_235] [--gp:225_29_72] dark:[--gl:96_165_250] dark:[--gp:251_113_133]"
        onPointerDown={(e) => { dragging.current = true; pick(e.clientX, e.clientY); }}
        onPointerMove={(e) => { if (dragging.current) pick(e.clientX, e.clientY); }}
        onPointerUp={() => { dragging.current = false; }} onPointerCancel={() => { dragging.current = false; }} onPointerLeave={() => { dragging.current = false; }}
      >
        <div className="h-7" />
        {decs.map((t) => <div key={t} role="columnheader" aria-label={`${t}년대`} className="flex h-7 items-center justify-center text-xs font-semibold tabular-nums text-muted-foreground">{longHead ? `${t}년대` : `${String(t).slice(2)}년대`}</div>)}
        {Array.from({ length: 10 }, (_, k) => (
          <FragmentRow key={k} rowLabel={rowW > 12 ? `${k}년` : `${k}`} k={k} decs={decs} first={first} last={last} view={view} period={showPeriod ? period : null} sel={sel} onKey={move} onSel={setSel} />
        ))}
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-2">
          <span aria-hidden className="flex h-2.5 shrink-0 overflow-hidden rounded-sm [--gl:37_99_235] [--gp:225_29_72] dark:[--gl:96_165_250] dark:[--gp:251_113_133]">
            {[-40, -20, -5].map((v) => <i key={v} className="block h-full w-3" style={{ background: `rgb(var(--gl) / ${gridAlpha(v)})` }} />)}
            <i className="block h-full w-3 bg-secondary" />
            {[5, 20, 40].map((v) => <i key={v} className="block h-full w-3" style={{ background: `rgb(var(--gp) / ${gridAlpha(v)})` }} />)}
          </span>
          <span className="text-balance break-keep">진할수록 많이 움직인 해</span>
        </span>
        {showPeriod && <span className="inline-flex items-center gap-1.5"><i aria-hidden className="inline-block h-[3px] w-4 rounded-sm bg-brand" /><span data-testid="yearly-legend-period">아래 기간 수익률에서 고른 기간</span></span>}
      </div>
      <div data-testid="invest-readout-grid" aria-live="polite" className="mt-2 min-h-12 text-sm max-[360px]:min-h-16">
        {ro && showLevels ? (
          <div className="flex flex-wrap items-center gap-x-1.5">
            <ReadoutChips ro={ro} />
            {ro.events && <div className="basis-full pt-0.5 text-xs leading-snug break-keep" data-testid="readout-events"><span className="text-muted-foreground">사건</span> <NoBreak text={ro.events} phrases={[]} tails={NOWRAP_YEAR_SUFFIX} /></div>}
          </div>
        ) : <p className="flex h-7 items-center text-xs text-muted-foreground">{READOUT_HINT}</p>}
      </div>
    </section>
  );
}

function FragmentRow({ rowLabel, k, decs, first, last, view, period, sel, onKey, onSel }: {
  rowLabel: string; k: number; decs: number[]; first: number; last: number; view: IndexView; period: { sy: number; ey: number } | null; sel: number | null;
  onKey: (e: KeyboardEvent, Y: number) => void; onSel: (y: number) => void;
}) {
  const tabbable = sel ?? last;
  return (
    <>
      <div role="rowheader" className="flex h-10 items-center justify-center text-xs tabular-nums text-muted-foreground">{rowLabel}</div>
      {decs.map((t) => {
        const Y = t + k;
        if (Y < first || Y > last) return <div key={t} aria-hidden className="h-10" />;
        const r = view.ret[Y - view.start] as number, near0 = Math.abs(r) < 0.05, inP = period != null && Y > period.sy && Y <= period.ey, on = sel === Y;
        const shadow = [on ? "inset 0 0 0 2px var(--foreground)" : "", inP ? "inset 0 -3px 0 var(--brand)" : "", "inset -1px -1px 0 var(--card)"].filter(Boolean).join(",");
        return (
          <button
            key={t} type="button" role="gridcell" data-testid="year-cell" data-y={Y} data-ret={r} tabIndex={Y === tabbable ? 0 : -1}
            aria-label={`${Y}년 ${fmtPct(r)}${on ? ", 선택됨" : ""}`}
            onClick={() => onSel(Y)} onKeyDown={(e) => onKey(e, Y)}
            style={{ background: near0 ? "var(--secondary)" : `rgb(var(${r > 0 ? "--gp" : "--gl"}) / ${gridAlpha(r).toFixed(3)})`, boxShadow: shadow }}
            className="h-10 min-w-0 text-xs font-semibold tabular-nums text-foreground outline-none motion-safe:transition-[box-shadow,transform] motion-safe:duration-100 active:scale-[0.96] focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-inset"
          >{f1(r)}</button>
        );
      })}
    </>
  );
}
