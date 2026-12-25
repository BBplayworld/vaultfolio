"use client";

// 핵심 금액 카운트업(5.271 #603) — 홈 순자산·상세 6화면·종목 평가금액 8곳만. 행·비중·보조 숫자는 굴리지 않는다.
// - rAF만 사용(motion 번들 미사용), 이징은 성적표와 같은 cubic-bezier(.16,1,.3,1), 길이 0.8s(성적표 1.1s)
// - 시작값은 실제 기준값일 때만(없음·같음·NaN이면 모션 0, 최종값 즉시). 90%·0 같은 연출용 값 금지
// - 재생은 키(playedRegistry)당 세션 1회(끝까지 재생한 뒤 기록). 첫 렌더는 항상 최종값이라 SSR·hydration 불일치 0
// - 캡처·공유·금액 숨김·reduced-motion은 호출부가 enabled=false로 넘기면 DOM 그대로(최종값)
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { playedRegistry, prefersReducedMotion } from "@/app/(main)/_components/views/activity/perf-motion-kit";

export const COUNT_UP_MS = 800;
/** cubic-bezier(.16,1,.3,1) 이징 — 뉴턴법 근사(성적표 motion ease와 같은 곡선) */
export function countUpEase(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const [x1, y1, x2, y2] = [0.16, 1, 0.3, 1];
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  let s = t;
  for (let i = 0; i < 8; i++) {
    const x = ((ax * s + bx) * s + cx) * s - t;
    const d = (3 * ax * s + 2 * bx) * s + cx;
    if (Math.abs(x) < 1e-5 || d === 0) break;
    s -= x / d;
  }
  s = Math.min(1, Math.max(0, s));
  return ((ay * s + by) * s + cy) * s;
}

/** 굴릴 시작값 판정(순수) — 실제 기준값이 있고 끝값과 다를 때만 숫자, 아니면 null(모션 0) */
export function resolveCountFrom(from: number | null | undefined, to: number): number | null {
  if (from == null || !Number.isFinite(from) || !Number.isFinite(to)) return null;
  return Math.round(from) === Math.round(to) ? null : from;
}

export function lerpCount(from: number, to: number, t: number): number {
  return from + (to - from) * countUpEase(t);
}

/**
 * 표시 값을 돌려준다. 첫 렌더·비활성·기준값 없음·재진입은 항상 `to`.
 * playKey당 세션 1회만 from→to로 굴리고, 굴리는 도중 to가 바뀌면 끝값만 최신으로 따라간다.
 */
export function useCountUp({ to, from, enabled, playKey, once = true, armed = true }: { to: number; from?: number | null; enabled: boolean; playKey: string; once?: boolean; armed?: boolean }): { value: number; playing: boolean; decided: boolean } {
  const [state, setState] = useState<{ v: number; playing: boolean }>({ v: to, playing: false });
  const toRef = useRef(to);
  toRef.current = to;
  const start = enabled ? resolveCountFrom(from, to) : null;
  const hasStart = start !== null;
  const sig = `${Math.round(from ?? NaN)}>${Math.round(to)}`;

  // armed=false인 동안은 저장값을 정적으로 보이고 굴리지 않는다(시작 창 10초 판정은 호출부 useHomeNetPin)
  // 시작 판정은 진입(armed가 처음 true가 되는 시점) 1회 — 굴림 여부와 무관하게 이후 필터·통화 전환으로 기준값이 달라져도 다시 굴리지 않는다(5.271 회귀 수정)
  const decidedRef = useRef(false);
  useLayoutEffect(() => {
    if (!enabled || !armed) return;
    if (decidedRef.current) return;
    decidedRef.current = true;
    if (start === null || prefersReducedMotion() || (once ? playedRegistry.has(playKey) : playedRegistry.isPlayed(playKey, sig))) return;
    setState({ v: start, playing: true });
    let raf = 0;
    let finished = false;
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / COUNT_UP_MS);
      if (t >= 1) { finished = true; playedRegistry.mark(playKey, sig); setState({ v: toRef.current, playing: false }); return; }
      setState({ v: lerpCount(start, toRef.current, t), playing: true });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); if (!finished) decidedRef.current = false; setState((s) => (s.playing ? { v: toRef.current, playing: false } : s)); };
    // 시작값은 진입 시점 1회만 판정한다(이후 값 갱신은 따라가기만)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, hasStart, armed]);

  return { value: state.playing ? state.v : to, playing: state.playing, decided: decidedRef.current };
}

/**
 * 금액 `<span>` — 폭은 최종 문자열을 보이지 않게 깔아 고정하고(굴러도 줄바꿈·폭 변화 0), 굴리는 쪽은 aria-hidden,
 * 스크린 리더에는 최종 금액만 1회(sr-only). 기준값이 없거나 재진입이면 모션 없이 최종값(재진입은 opacity 150ms 정착).
 */
export function CountUp({ value, from, enabled = true, playKey, once, armed, format, className, onPlaying }: {
  value: number; from?: number | null; enabled?: boolean; playKey: string; once?: boolean; armed?: boolean; format: (v: number) => string; className?: string;
  /** 굴림 시작·종료 알림 — 홈 변동 줄이 굴림 중 숨었다가 종료 시 따라 나타나는 데 쓴다 */
  onPlaying?: (playing: boolean) => void;
}) {
  const { value: shown, playing, decided } = useCountUp({ to: value, from, enabled, playKey, once, armed });
  const final = format(value);
  useLayoutEffect(() => { onPlaying?.(playing); }, [playing, onPlaying]);
  // 굴림이 아닌 값 변경(재진입·시세 도착 등)은 숫자를 즉시 바꾸지 않고 opacity 150ms로 정착(12-06 규칙) — 첫 마운트는 그대로
  const [fadeKey, setFadeKey] = useState(() => (enabled && playedRegistry.has(playKey) ? 1 : 0));
  const prevValue = useRef(value);
  const willPlay = enabled && !decided && armed !== false && resolveCountFrom(from, value) !== null && !playedRegistry.has(playKey);
  useEffect(() => {
    if (prevValue.current !== value && enabled && !playing && !willPlay) setFadeKey((k) => k + 1);
    prevValue.current = value;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, enabled, playing]);
  // 굴리지 않을 땐 부모 요소 안의 텍스트 그대로(래퍼 0 → 캡처·공유·기존 마크업 diff 0)
  if (!enabled || !playing) {
    if (enabled && fadeKey > 0) return <span key={fadeKey} data-count-fade="" className={`motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150 ${className ?? ""}`}>{final}</span>;
    return className ? <span className={className}>{final}</span> : <>{final}</>;
  }
  return (
    <span className={`relative inline-grid ${className ?? ""}`} data-count-up="playing">
      <span aria-hidden className="invisible col-start-1 row-start-1">{final}</span>
      <span aria-hidden className="col-start-1 row-start-1">{format(shown)}</span>
      <span className="sr-only">{final}</span>
    </span>
  );
}
