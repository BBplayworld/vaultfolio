"use client";

// 월 결산 추이 카드(5.268 #595 v5, 모션 시안 장면 3) — 큰 금액 + % 배지 + 월, SVG 선·y축 %·0% 점선·위 빨강/아래 파랑 영역.
// 달을 누르면 그 달이 고정되고(끌면 따라가고, 떼도 유지), 마우스는 올리면 미리 보기. 값 = 월 결산 스냅샷 확정월의 평가손익(이자 전).
// 월 금액 = breakdown 합 − cost.total, 월 % = 그 ÷ cost.total(`lib/report/performance-dots.ts`). 저장·서버 접근 0.
import { useId, useRef, useState, type PointerEvent } from "react";
import { TrendingUp } from "lucide-react";
import { ASSET_THEME } from "@/config/theme";
import type { TrendMonth } from "@/lib/report/performance-dots";
import { labelIndexesByX, monotonePath, tickLabel, trendAxis } from "@/lib/report/performance-flow";
import { SECTION, SectionHeader } from "../../layout/ui/report-section";
import { groupDigits, signChar, spring, usePlayOnce } from "./perf-motion-kit";

const T = { w: 326, h: 168, l: 36, r: 10, t: 12, b: 26 };
const monthNo = (ym: string) => `${Number(ym.split("-")[1])}월`;
const toneClass = (v: number) => (v > 0 ? ASSET_THEME.profit : v < 0 ? ASSET_THEME.loss : "text-foreground");
const rateText = (v: number) => `${signChar(v)}${Math.abs(v).toFixed(1)}%`;

export function TrendCard({ months, fx = false }: { months: readonly TrendMonth[]; fx?: boolean }) {
  const uid = useId().replace(/:/g, "");
  const rootRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const els = { lines: useRef<SVGGElement>(null), areas: useRef<SVGGElement>(null), base: useRef<SVGLineElement>(null), pulse: useRef<SVGCircleElement>(null) };

  // 유효한 달만 점으로 — x는 12칸 달력 위치(건너뛴 달은 비워 둔다)
  const pts = months.map((m, col) => ({ ...m, col })).filter((m): m is TrendMonth & { rate: number; amount: number; col: number } => m.rate !== null && m.amount !== null);
  const n = pts.length;
  const pw = T.w - T.l - T.r;
  const ph = T.h - T.t - T.b;
  const axis = trendAxis(pts.map((p) => p.rate));
  const X = (col: number) => T.l + (pw * col) / 11;
  const Y = (v: number) => T.t + ph * (1 - (v - axis.lo) / (axis.hi - axis.lo));
  const xs = pts.map((p) => X(p.col));
  const ys = pts.map((p) => Y(p.rate));
  const y0 = Y(0);
  const line = monotonePath(xs, ys);
  const area = n >= 2 ? `${line} L${xs[n - 1]},${y0} L${xs[0]},${y0} Z` : "";
  const sig = pts.map((p) => `${p.month}:${Math.round(p.rate * 10)}`).join(",");

  const [sel, setSel] = useState(n - 1);
  const [hover, setHover] = useState<number | null>(null);
  const cur = Math.min(Math.max(hover ?? sel, 0), n - 1);
  const p = pts[cur];

  const phase = usePlayOnce(rootRef, "trend-card", sig, async (m) => {
    if (rootRef.current) m.animate(rootRef.current, { opacity: [0, 1], y: [16, 0] }, spring(false, 0.6, 0.12));
    const g = els.lines.current; const a = els.areas.current; const b = els.base.current;
    if (b) m.animate(b, { opacity: [0, 1] }, { duration: 0.4 });
    await new Promise<void>((r) => setTimeout(r, 400));
    const paths = Array.from(g?.querySelectorAll("path") ?? []);
    await Promise.all(paths.map((el) => m.animate(el, { strokeDashoffset: [1, 0] }, { duration: 1.1, ease: [0.22, 0.8, 0.2, 1] }).finished));
    if (a) await m.animate(a, { opacity: [0, 1] }, { duration: 0.6 }).finished;
    const pl = els.pulse.current;
    if (pl) { pl.setAttribute("cx", String(xs[n - 1])); pl.setAttribute("cy", String(ys[n - 1])); m.animate(pl, { r: [4, 18], opacity: [0.8, 0] }, { duration: 1.1, ease: "easeOut" }); }
  });
  const idle = phase === "idle";

  const pick = (e: PointerEvent): number => {
    const r = boxRef.current?.getBoundingClientRect();
    if (!r || r.width === 0) return cur;
    const x = ((e.clientX - r.left) / r.width) * T.w;
    let best = 0;
    xs.forEach((px, i) => { if (Math.abs(px - x) < Math.abs(xs[best] - x)) best = i; });
    return best;
  };
  const down = useRef(false);
  const onDown = (e: PointerEvent) => { down.current = true; (e.currentTarget as Element).setPointerCapture?.(e.pointerId); const i = pick(e); setSel(i); setHover(null); };
  const onMove = (e: PointerEvent) => { if (down.current) setSel(pick(e)); else if (e.pointerType === "mouse") setHover(pick(e)); };
  const onUp = () => { down.current = false; };

  if (n < 1) return null;
  const aria = `모든 자산 월말 평가손익률(이자 전, 그달 넣은 돈 대비), ${monthNo(pts[0].month)} ${rateText(pts[0].rate)}에서 ${monthNo(pts[n - 1].month)} ${rateText(pts[n - 1].rate)}까지 ${n}개월`;
  const tipLeft = Math.min(Math.max((xs[cur] / T.w) * 100, 8), 92);

  return (
    <div ref={rootRef} data-testid="report-trend" data-months={n} className={SECTION} style={idle ? { opacity: 0 } : undefined}>
      <SectionHeader icon={TrendingUp} title="월 결산 추이" />
      <p data-testid="trend-sub" data-fx={fx ? "1" : "0"} className="-mt-2 text-2xs text-muted-foreground">모든 자산 월말 평가손익 · 이자 전{fx ? " · 환율 변동 제외" : ""}</p>
      <div>
        <p data-testid="trend-readout-amount" data-value={Math.round(p.amount)} style={{ fontSize: 28 }} className={`font-bold leading-[1.15] tracking-tight tabular-nums whitespace-nowrap ${toneClass(p.amount)}`}>
          {signChar(p.amount)}{groupDigits(p.amount)}원
        </p>
        <div className="mt-1.5 flex h-6 items-center gap-2">
          <span data-testid="trend-readout-rate" data-value={Math.round(p.rate * 10) / 10} className={`inline-flex h-6 items-center rounded-full px-2 text-sm font-bold leading-none tabular-nums ${toneClass(p.rate)}`} style={{ background: "color-mix(in srgb, currentColor 12%, transparent)" }}>{rateText(p.rate)}</span>
          <span className="text-xs leading-none text-muted-foreground">{monthNo(p.month)} · 그달 넣은 돈 대비</span>
        </div>
      </div>
      <div ref={boxRef} data-testid="trend-chart" className="relative mt-1 select-none" style={{ touchAction: "pan-y" }}>
        <svg viewBox={`0 0 ${T.w} ${T.h}`} role="img" aria-label={aria} className="block h-auto w-full overflow-visible">
          <defs>
            <linearGradient id={`${uid}u`} x1="0" y1="0" x2="0" y2="1" className={ASSET_THEME.profit}><stop offset="0" stopColor="currentColor" stopOpacity=".42" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></linearGradient>
            <linearGradient id={`${uid}d`} x1="0" y1="1" x2="0" y2="0" className={ASSET_THEME.loss}><stop offset="0" stopColor="currentColor" stopOpacity=".42" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></linearGradient>
            <clipPath id={`${uid}cu`}><rect x="-10" y="-10" width="350" height={Math.max(0, y0 + 10)} /></clipPath>
            <clipPath id={`${uid}cd`}><rect x="-10" y={y0} width="350" height={T.h} /></clipPath>
            <filter id={`${uid}f`} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3" /></filter>
          </defs>
          <g aria-hidden>
            {axis.ticks.map((tv) => (
              <g key={tv}>
                {tv !== 0 && <line x1={T.l} x2={T.w - T.r} y1={Y(tv)} y2={Y(tv)} stroke="currentColor" className="text-border/60" strokeWidth="1" />}
                <text x={T.l - 6} y={Y(tv) + 3.5} fontSize="10" textAnchor="end" className="fill-muted-foreground/80 tabular-nums">{tickLabel(tv)}</text>
              </g>
            ))}
          </g>
          <g ref={els.areas} aria-hidden style={idle ? { opacity: 0 } : undefined}>
            {area && <g clipPath={`url(#${uid}cu)`}><path d={area} fill={`url(#${uid}u)`} /></g>}
            {area && <g clipPath={`url(#${uid}cd)`}><path d={area} fill={`url(#${uid}d)`} /></g>}
          </g>
          <line ref={els.base} aria-hidden x1={T.l} x2={T.w - T.r} y1={y0} y2={y0} stroke="currentColor" className="text-muted-foreground/70" strokeWidth="1" strokeDasharray="3 4" style={idle ? { opacity: 0 } : undefined} />
          <g ref={els.lines} aria-hidden>
            {([["up", ASSET_THEME.profit, `${uid}cu`], ["dn", ASSET_THEME.loss, `${uid}cd`]] as const).map(([k, cls, clip]) => (
              <g key={k} clipPath={`url(#${clip})`} className={cls}>
                <path d={line} fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" opacity=".28" filter={`url(#${uid}f)`} pathLength={1} strokeDasharray="1" strokeDashoffset={idle ? 1 : 0} />
                <path d={line} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1" strokeDashoffset={idle ? 1 : 0} />
              </g>
            ))}
          </g>
          <g aria-hidden>
            {labelIndexesByX(xs).map((i) => (
              <text key={pts[i].month} x={xs[i]} y={T.h - 6} fontSize="10" textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} className="fill-muted-foreground/80">{monthNo(pts[i].month)}</text>
            ))}
          </g>
          {!idle && (
            <g aria-hidden className={toneClass(p.rate)}>
              <line x1={xs[cur]} x2={xs[cur]} y1={ys[cur]} y2={y0} stroke="currentColor" className="text-muted-foreground" strokeWidth="1" opacity=".5" />
              <circle cx={xs[cur]} cy={ys[cur]} r="5" stroke="currentColor" strokeWidth="2.5" className="fill-card" />
            </g>
          )}
          <circle ref={els.pulse} aria-hidden r="4" fill="none" stroke="currentColor" strokeWidth="2" opacity="0" className={toneClass(pts[n - 1].rate)} />
          <rect x="0" y="0" width={T.w} height={T.h} fill="transparent" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={() => { onUp(); setHover(null); }} />
        </svg>
        {!idle && (
          <div aria-hidden className="pointer-events-none absolute -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg bg-foreground px-2 py-1 text-xs font-bold text-background shadow-md tabular-nums" style={{ left: `${tipLeft}%`, top: `${(ys[cur] / T.h) * 100 - 6}%` }}>
            {monthNo(p.month)}
          </div>
        )}
      </div>
      <p className="text-2xs text-muted-foreground text-pretty break-keep">월 결산에 기록된 달만 그려요. 달을 누르면 그 달 금액이 고정돼요.</p>
    </div>
  );
}
