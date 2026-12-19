"use client";

// 5축 막대·점수 카운트업·등급 등장(5.268 #595 v5, 모션 시안 장면 4). 값·등급 계산은 그대로, 보여 주는 방식만 바꾼다.
// 막대 = MAIN_PALETTE[0] 단색 10px 트랙 + 20·40·60·80% 눈금. 측정불가는 점선 트랙 + 글자. 재생은 화면에 들어올 때 1회(usePlayOnce).
import { useEffect, useRef, type ReactNode } from "react";
import { MAIN_PALETTE } from "@/config/theme";
import { axisFill } from "@/lib/report/performance-flow";
import { countUp, prefersReducedMotion, spring, usePlayOnce } from "./perf-motion-kit";

const TICKS = [20, 40, 60, 80];

/** 축 막대 — 트랙 + 채움(score/5). index가 클수록 늦게 채워진다(stagger 0.09s) */
export function AxisBar({ id, index, label, score, pending = false }: { id: string; index: number; label: string; score: number | null; pending?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const fillRef = useRef<HTMLSpanElement>(null);
  const fill = axisFill(score);
  const latestFill = useRef(fill);
  latestFill.current = fill;
  const phase = usePlayOnce(ref, `axis-${id}`, String(score), (m) => {
    const el = fillRef.current;
    if (!el) return;
    return m.animate(el, { transform: ["scaleX(0)", `scaleX(${fill})`] }, spring(prefersReducedMotion(), 0.8, 0.15, index * 0.09 + 0.1)).finished.then(() => { el.style.transform = `scaleX(${latestFill.current})`; });
  });
  const text = score === null ? `${label} 측정불가` : `${label} ${score.toFixed(1)}점 / 5점${pending ? " 잠정" : ""}`;
  if (score === null) {
    return (
      <span ref={ref} data-testid={`grade-bar-${index}`} role="img" aria-label={text} className="flex h-2.5 w-full min-w-24 items-center rounded-full border border-dashed border-muted-foreground/40" />
    );
  }
  return (
    <span ref={ref} data-testid={`grade-bar-${index}`} data-fill={fill} role="img" aria-label={text} className="relative block h-2.5 w-full min-w-24 overflow-hidden rounded-full bg-foreground/10">
      <span
        ref={fillRef}
        aria-hidden
        className="absolute inset-0 origin-left rounded-full"
        style={{ background: MAIN_PALETTE[0], transform: phase === "idle" ? "scaleX(0)" : `scaleX(${fill})`, opacity: pending ? 0.6 : 1 }}
      />
      {TICKS.map((t) => (
        <span key={t} aria-hidden className="absolute inset-y-0 w-px bg-background/70" style={{ left: `${t}%` }} />
      ))}
    </span>
  );
}

/** 축 점수 숫자 — 들어올 때 0 → 값 카운트업(1회), 끝에서 목표값 대입 */
export function AxisScore({ id, index, score }: { id: string; index: number; score: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const latest = useRef(score);
  latest.current = score;
  useEffect(() => { if (ref.current) ref.current.textContent = score.toFixed(1); }, [score]); // 첫 재생 뒤 값 변경은 즉시 최종값
  usePlayOnce(ref, `axis-score-${id}`, String(score), (m) =>
    countUp(m, ref.current, score, (v) => v.toFixed(1), { delay: index * 0.09 + 0.1, duration: 0.9, reduced: prefersReducedMotion() }).then(() => { if (ref.current) ref.current.textContent = latest.current.toFixed(1); }),
  );
  return (
    <span ref={ref} data-testid={`grade-score-${index}`} className="text-sm font-bold tabular-nums text-foreground w-7 text-right">{score.toFixed(1)}</span>
  );
}

/** 등급 카드 안쪽 등장 — scale .92 → 1(.45s·bounce .3), 같은 값이면 다시 재생하지 않는다 */
export function TierEntrance({ sig, children }: { sig: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const phase = usePlayOnce(ref, "grade-tier", sig, (m) => {
    if (!ref.current) return;
    return m.animate(ref.current, { opacity: [0, 1], transform: ["scale(0.92)", "scale(1)"] }, spring(prefersReducedMotion(), 0.45, 0.3)).finished.then(() => undefined);
  });
  return (
    <div ref={ref} data-testid="grade-tier" style={phase === "idle" ? { opacity: 0, transform: "scale(0.92)" } : undefined}>
      {children}
    </div>
  );
}
