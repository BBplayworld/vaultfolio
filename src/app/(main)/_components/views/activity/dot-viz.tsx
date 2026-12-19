"use client";

// 점 그래픽 3종(5.268 #595) — DotBoard(모든 자산 도트 판)·DotBand(주식 결과 점 띠)·BrailleAxis(월 결산 점자 추이)·DotMeter(5축 점 10개).
// CSS+SVG 없이 div 점만 쓴다(라이브러리 0). 값 계산은 lib/report/performance-dots.ts, 여기서는 그리기만.
// 점은 장식(aria-hidden) — 정본은 옆 텍스트와 role="img" aria-label. 점 점등 모션은 motion-safe에서 값이 바뀐 때만.
import { useEffect, useState, type ReactNode } from "react";
import { ASSET_THEME } from "@/config/theme";
import { type BoardDots, type TrendMonth, type TrendScale, dotLabel, trendDots, trendScale, meterDots, validTrendCount } from "@/lib/report/performance-dots";

export type DotTone = "profit" | "loss" | "zero";
export const dotToneClass = (tone: DotTone): string => (tone === "profit" ? ASSET_THEME.profit : tone === "loss" ? ASSET_THEME.loss : "text-foreground");

// ── 점등 모션 재생 판정 — 입력 값(signature)이 바뀐 때만. 같은 값 재마운트(세션 칸 복귀)에서는 재생하지 않는다 ──
const played = new Map<string, string>();
/** 테스트·재마운트 판정용 — 같은 id·같은 입력 값이면 이미 재생한 것(모듈 메모리, 저장 0) */
export const dotMotion = { isPlayed: (id: string, sig: string) => played.get(id) === sig, markPlayed: (id: string, sig: string) => { played.set(id, sig); }, reset: () => played.clear() };
function useDotMotion(id: string, sig: string): boolean {
  const [st, setSt] = useState(() => ({ sig, animate: !dotMotion.isPlayed(id, sig) }));
  if (st.sig !== sig) setSt({ sig, animate: true });
  useEffect(() => { dotMotion.markPlayed(id, sig); }, [id, sig]);
  // 점등이 끝나면 모션 클래스를 뗀다 — 클래스가 남아 있으면 숨김(`hidden`→보임)·재마운트마다 CSS 애니메이션이 다시 시작된다
  useEffect(() => {
    if (!st.animate) return;
    const t = setTimeout(() => setSt((cur) => (cur.sig === st.sig ? { ...cur, animate: false } : cur)), MOTION_MS);
    return () => clearTimeout(t);
  }, [st.animate, st.sig]);
  return st.animate;
}

const MOTION_MS = 1500; // 최대 지연 0.9초 + 0.3초 + 여유
const LIT_MOTION = "motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-50 motion-safe:duration-300";
const delayStyle = (i: number, animate: boolean) => (animate ? { animationDelay: `${Math.min(i, 40) * 22}ms`, animationFillMode: "backwards" as const } : undefined);

type DotKind = "base" | "lit" | "off" | "ring";

/** 25열 점 격자 — 칸 폭 = 안쪽 ÷ 25, 점은 칸 폭의 일정 비율(넣은 돈 40%·결과 85%·이자 34%) */
function DotGrid({ kinds, rowH, animate, startIndex = 0, toneClass }: { kinds: DotKind[]; rowH: string; animate: boolean; startIndex?: number; toneClass: string }) {
  return (
    <div aria-hidden className={`grid ${toneClass}`} style={{ gridTemplateColumns: "repeat(25, minmax(0, 1fr))" }}>
      {kinds.map((kind, i) => {
        const motion = kind === "base" || !animate ? "" : LIT_MOTION;
        const dot =
          kind === "base" ? "w-[40%] bg-foreground/20 dark:bg-foreground/20"
          : kind === "off" ? "w-[34%] bg-foreground/12"
          : kind === "ring" ? "w-[85%] border-[1.8px] border-current"
          : "w-[85%] bg-current";
        return (
          <span key={`${kind}-${i}`} className={`flex ${rowH} items-center justify-center`}>
            <span className={`aspect-square rounded-full ${dot} ${motion}`} style={delayStyle(startIndex + i, animate && kind !== "base")} />
          </span>
        );
      })}
    </div>
  );
}

/**
 * 모든 자산 도트 판 — 넣은 돈 100/k점(작고 흐림) 위에, 라벨 줄(legend) 아래로 결과 점(남긴 돈·이자)을 이어 붙인다.
 * 손실이면 결과 빈 원이 넣은 돈 점 끝을 교체한다(판 크기 불변).
 */
export function DotBoard({ id, dots, tone, ariaLabel, legend, testId = "report-board-all" }: {
  id: string; dots: BoardDots; tone: DotTone; ariaLabel: string; legend: ReactNode; testId?: string;
}) {
  const animate = useDotMotion(id, `${dots.k}|${dots.base}|${dots.lit}|${dots.off}|${dots.ring}`);
  const baseKinds: DotKind[] = Array.from({ length: dots.base }, (_, i) => (i >= dots.base - dots.ring ? "ring" : "base"));
  const resultKinds: DotKind[] = [...Array.from({ length: dots.lit }, (): DotKind => "lit"), ...Array.from({ length: dots.off }, (): DotKind => "off")];
  const toneClass = dotToneClass(tone);
  return (
    <div role="img" aria-label={ariaLabel} data-testid={testId} data-k={dots.k} data-base={dots.base} data-lit={dots.lit} data-off={dots.off} data-ring={dots.ring}>
      <DotGrid kinds={baseKinds} rowH="h-3" animate={animate} toneClass={toneClass} />
      {legend}
      {resultKinds.length > 0 && <div className="mt-0.5"><DotGrid kinds={resultKinds} rowH="h-[13px]" animate={animate} toneClass={toneClass} /></div>}
    </div>
  );
}

/** 주식 결과 점 띠 — 넣은 돈 점 없이 결과 점만(같은 25열·같은 k). 손실이면 파랑 빈 원 */
export function DotBand({ id, count, k, tone, ariaLabel, loss, testId = "report-band-stock" }: {
  id: string; count: number; k: number; tone: DotTone; ariaLabel: string; loss: boolean; testId?: string;
}) {
  const animate = useDotMotion(id, `${k}|${count}|${loss ? "r" : "l"}`);
  if (count <= 0) return null;
  const kinds: DotKind[] = Array.from({ length: count }, (): DotKind => (loss ? "ring" : "lit"));
  return (
    <div role="img" aria-label={ariaLabel} data-testid={testId} data-k={k} data-lit={loss ? 0 : count} data-ring={loss ? count : 0}>
      <DotGrid kinds={kinds} rowH="h-[13px]" animate={animate} toneClass={dotToneClass(tone)} />
    </div>
  );
}

/** 점 수 라벨 — `+7점`(이익색)·`−8점`(손실색) */
export function DotCountText({ count, sign, className = "text-sm font-bold" }: { count: number; sign: 1 | -1 | 0; className?: string }) {
  const tone: DotTone = sign > 0 ? "profit" : sign < 0 ? "loss" : "zero";
  return <span className={`${className} tabular-nums whitespace-nowrap ${dotToneClass(tone)}`}>{dotLabel(count, sign)}</span>;
}

const TREND_ROW = 11; // 행 피치(px)

const monthNo = (ym: string) => `${Number(ym.split("-")[1])}월`;
const zeroSafe = (v: number, digits = 0) => (Math.abs(v) < 0.5 * 10 ** -digits ? 0 : v); // asset-report-view와 같은 규칙(순환 import 방지)
const signPrefix = (v: number, digits = 0) => (zeroSafe(v, digits) > 0 ? "+" : "");
const pctText = (v: number) => `${signPrefix(v, 1)}${zeroSafe(v, 1).toFixed(1)}%`;
const rateTone = (v: number): DotTone => (zeroSafe(v, 1) > 0 ? "profit" : zeroSafe(v, 1) < 0 ? "loss" : "zero");

/** 월 결산 점자 추이 — 1열 = 1개월(12열), 0% 기준선 위 빨강·아래 파랑, 절대 눈금(점 1개 = d%p). 유효 월 3개 미만이면 null */
export function BrailleAxis({ id, months, minValid = 3 }: { id: string; months: readonly TrendMonth[]; minValid?: number }) {
  const valid = months.filter((m): m is TrendMonth & { rate: number } => m.rate !== null);
  const scale: TrendScale = trendScale(valid.map((m) => m.rate));
  const sig = `${scale.d}|${months.map((m) => (m.rate === null ? "x" : trendDots(m.rate, scale).n + trendDots(m.rate, scale).dir)).join(",")}`;
  const animate = useDotMotion(id, sig);
  if (validTrendCount(months) < minValid) return null;
  const first = valid[0];
  const last = valid[valid.length - 1];
  const dStr = String(scale.d);
  let seq = 0;
  return (
    <div
      role="img"
      aria-label={`월 결산 모든 자산 평가손익률(이자 전), ${monthNo(first.month)} ${pctText(first.rate)}에서 ${monthNo(last.month)} ${pctText(last.rate)}까지 ${valid.length}개월`}
      data-testid="report-trend"
      data-months={valid.length}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-2xs text-muted-foreground">
        <span className="text-pretty break-keep">월 결산 · 모든 자산 평가손익률(이자 전)</span>
        <span data-testid="report-trend-step" className="whitespace-nowrap tabular-nums">점 1개 = {dStr}%p</span>
      </div>
      <div className="relative mt-2 grid grid-cols-12" aria-hidden>
        {months.map((m) => {
          const dots = m.rate === null ? null : trendDots(m.rate, scale);
          const level = dots ? (dots.dir === "up" ? dots.n : dots.dir === "down" ? -dots.n : 0) : undefined;
          const tone = m.rate === null ? "zero" : rateTone(m.rate);
          return (
            <div
              key={m.month}
              data-testid="report-trend-col"
              data-month={m.month}
              data-value={m.rate === null ? undefined : Math.round(m.rate * 10) / 10}
              data-level={level}
              className={`flex flex-col items-center ${dotToneClass(tone)} ${m.rate === null ? "opacity-50" : ""}`}
            >
              {Array.from({ length: scale.up }, (_, r) => {
                const lit = !!dots && dots.dir === "up" && r >= scale.up - dots.n;
                return <TrendDot key={`u${r}`} lit={lit} animate={animate} i={lit ? seq++ : 0} />;
              })}
              {Array.from({ length: scale.down }, (_, r) => {
                const lit = !!dots && dots.dir === "down" && r < dots.n;
                return <TrendDot key={`d${r}`} lit={lit} animate={animate} i={lit ? seq++ : 0} />;
              })}
            </div>
          );
        })}
        <span className="pointer-events-none absolute inset-x-0 h-px bg-foreground/35" style={{ top: scale.up * TREND_ROW }} />
      </div>
      <div className="mt-1.5 flex items-baseline justify-between gap-2 text-2xs text-muted-foreground tabular-nums">
        <span className="whitespace-nowrap">{monthNo(first.month)} <b className={`font-bold ${dotToneClass(rateTone(first.rate))}`}>{pctText(first.rate)}</b></span>
        <span className="whitespace-nowrap">{monthNo(last.month)} <b className={`font-bold ${dotToneClass(rateTone(last.rate))}`}>{pctText(last.rate)}</b></span>
      </div>
    </div>
  );
}

function TrendDot({ lit, animate, i }: { lit: boolean; animate: boolean; i: number }) {
  return (
    <span className="flex items-center justify-center" style={{ height: TREND_ROW }}>
      <span
        className={lit ? `size-2 rounded-full bg-current ${animate ? LIT_MOTION : ""}` : "size-2 scale-[.45] rounded-full bg-foreground/14"}
        style={lit ? delayStyle(i, animate) : undefined}
      />
    </span>
  );
}

/** 5축 점 미터 — 점 10개(1점 = 0.5점). 켜진 점 foreground/88, 꺼진 점 /14, 잠정은 켜진 점 /45. 손익색·주황 0 */
export function DotMeter({ id, score, pending = false, label }: { id: string; score: number | null; pending?: boolean; label: string }) {
  const on = meterDots(score);
  const animate = useDotMotion(id, `${on}|${pending ? "p" : "f"}`);
  return (
    <span
      role="img"
      aria-label={score === null ? `${label} 측정불가` : `${label} ${score.toFixed(1)}점(5점 만점)${pending ? ", 잠정" : ""}`}
      data-testid={`report-grade-axis-${id}`}
      data-dots={on}
      className="inline-flex shrink-0 items-center gap-1 max-[400px]:gap-[3px]"
    >
      {Array.from({ length: 10 }, (_, i) => {
        const lit = i < on;
        return (
          <span
            key={i}
            aria-hidden
            className={`size-2.5 rounded-full max-[400px]:size-2 ${lit ? `${pending ? "bg-foreground/45" : "bg-foreground/88"} ${animate ? LIT_MOTION : ""}` : "bg-foreground/14"}`}
            style={lit ? delayStyle(i, animate) : undefined}
          />
        );
      })}
    </span>
  );
}
