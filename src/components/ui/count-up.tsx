"use client";

// 핵심 금액 굴림(5.271 #603 → 5.272 #607 CEO R1~R10) — 홈 순자산·상세 6화면·종목 평가금액 8곳만. 행·비중·보조 숫자는 굴리지 않는다.
// - 엔진은 `lib/count-roller.ts`(순수·가짜 타이머 테스트). 여기는 React 껍데기: rAF·타이머를 주입하고 표시값을 state로 비춘다.
// - 첫 렌더는 항상 최종값(SSR·hydration 불일치 0, R1). 값이 바뀌면 대기 → flush(사슬 완료 | 2.5s 무변화 | 4s) 때 현재 표시값 → 최신값 1회 굴림.
// - Hero 숫자 opacity는 항상 1.0(R5, 번쩍임 폐지). 굴릴 수 없는 조건(R7)은 페이드 없이 즉시 교체.
// - 폭(R9): 굴림 구간 동안 본 가장 긴 문자열을 보이지 않게 깔아 고정(이어 굴림에서 커질 때만 늘어남). 굴림 중 줄어들지 않는다.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { playedRegistry, prefersReducedMotion } from "@/app/(main)/_components/views/activity/perf-motion-kit";
import { createRoller, rollSession, resolveCountFrom, countUpEase, lerpCount, ROLL_FIRST_MS } from "@/lib/count-roller";

export { resolveCountFrom, countUpEase, lerpCount };
export const COUNT_UP_MS = ROLL_FIRST_MS;

type Roller = ReturnType<typeof createRoller>;

interface UseRollerOpts {
  to: number;
  enabled: boolean;
  /** 정의 키 — 바뀌면(필터·통화·달러·금액 숨김 전환) 진행 중 대기·굴림을 취소하고 현재값을 즉시 표시(R7) */
  defKey: string;
  /** 시세 사슬 완료 신호(증가할 때마다 flush) */
  flushSeq?: number;
  /** 진입 굴림 시작값(상세 Hero: 마지막 스냅샷·세션 직전 값) — 없으면 진입 굴림 없음(홈 R1) */
  from?: number | null;
  playKey: string;
  once?: boolean;
  /** 화면 밖·캡처 등 외부 즉시 교체 조건 */
  instant?: boolean;
  onFlush?: (target: number) => void;
  onCommit?: (target: number, how: "rolled" | "instant" | "same") => void;
}

export function useRoller(o: UseRollerOpts): { shown: number; rolling: boolean } {
  const [shown, setShown] = useState(o.to);
  const [rolling, setRolling] = useState(false);
  const cb = useRef(o);
  cb.current = o;
  const roller = useRef<Roller | null>(null);
  if (roller.current === null) {
    roller.current = createRoller({
      setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
      raf: (fn) => requestAnimationFrame(fn), cancelRaf: (id) => cancelAnimationFrame(id as number),
      now: () => performance.now(), isHidden: () => typeof document !== "undefined" && document.visibilityState === "hidden",
      onShown: setShown, onRolling: setRolling,
      onFlush: (t) => cb.current.onFlush?.(t), onCommit: (t, how) => cb.current.onCommit?.(t, how),
    }, o.to);
  }
  const r = roller.current;
  const off = !o.enabled || !!o.instant || prefersReducedMotion();

  // 진입(마운트) 1회 판정 — 굴림 여부와 무관하게 이후 정의 전환·필터가 진입 굴림을 되살리지 못한다(5.271 F2 회귀 수정 유지)
  useLayoutEffect(() => {
    r.setInstant(off);
    const from = cb.current.from;
    if (!off && from != null && resolveCountFrom(from, cb.current.to) !== null && !(cb.current.once ?? true ? playedRegistry.has(cb.current.playKey) : false)) {
      r.rollFrom(from);
      playedRegistry.mark(cb.current.playKey, "entry");
    }
    return () => r.dispose();
    // 마운트 1회
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) return;
    r.setInstant(off);
  }, [off, r]);

  useLayoutEffect(() => {
    if (first.current) return;
    r.setTarget(o.to);
  }, [o.to, r]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    if (first.current) return;
    r.instantShow();
  }, [o.defKey, r]); // eslint-disable-line react-hooks/exhaustive-deps

  const seq = useRef(o.flushSeq ?? 0);
  useEffect(() => {
    if ((o.flushSeq ?? 0) !== seq.current) { seq.current = o.flushSeq ?? 0; r.flush(); }
  }, [o.flushSeq, r]);

  useEffect(() => {
    const onVis = () => { if (document.visibilityState === "visible") r.visible(); };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [r]);

  useEffect(() => { first.current = false; }, []);
  // 대기(pending)·굴림 중에는 항상 엔진의 표시값(저장값 유지, 목표로 앞질러 바뀌지 않는다 — R2·R5). 정적 상태에서는 shown === to
  return { shown: o.enabled ? shown : o.to, rolling };
}

/** 정적·대기 상태에서 화면에 보일 문자열(순수) — 활성이면 엔진 표시값(대기 중 직전 확정값), 비활성이면 목표값. 목표로 앞질러 바뀌지 않는다(R2·R5) */
export const stillText = (o: { enabled: boolean; shown: number; value: number; format: (v: number) => string }): string => (o.enabled ? o.format(o.shown) : o.format(o.value));

/**
 * 금액 `<span>` — 굴리지 않을 땐 부모 요소 안의 텍스트 그대로(래퍼 0 → 캡처·공유·기존 마크업 diff 0).
 * 굴릴 땐 폭 고정용 `invisible` 문자열 + `aria-hidden` 굴림 + `sr-only` 최종값.
 */
export function CountUp({ value, from, enabled = true, playKey, once, defKey, flushSeq, instant, format, className, onRolling, onFlush, onCommit }: {
  value: number; from?: number | null; enabled?: boolean; playKey: string; once?: boolean; defKey?: string; flushSeq?: number; instant?: boolean;
  format: (v: number) => string; className?: string;
  /** 굴림 시작·종료 알림 — 홈 변동 줄이 굴림 중 숨었다가 종료 시 따라 나타나는 데 쓴다 */
  onRolling?: (rolling: boolean) => void;
  onFlush?: (target: number) => void;
  onCommit?: (target: number, how: "rolled" | "instant" | "same") => void;
}) {
  const { shown, rolling } = useRoller({ to: value, enabled, defKey: defKey ?? playKey, flushSeq, from, playKey, once, instant, onFlush, onCommit });
  const final = format(value);
  useLayoutEffect(() => { onRolling?.(rolling); }, [rolling, onRolling]);
  // 이 굴림 구간에서 본 가장 긴 문자열 — 굴림 중 줄어들지 않는다(R9)
  const widest = useRef("");
  const cur = format(shown);
  if (!rolling) widest.current = "";
  else for (const s of [cur, final]) if (s.length > widest.current.length) widest.current = s;
  // 굴림이 아닌 정적·대기 상태: 엔진 표시값(대기 중에는 직전 확정값)을 그대로 — 목표값으로 먼저 바뀌지 않는다
  const still = stillText({ enabled, shown, value, format });
  if (!enabled || !rolling) return className ? <span className={className}>{still}</span> : <>{still}</>;
  return (
    <span className={`relative inline-grid ${className ?? ""}`} data-count-up="playing">
      <span aria-hidden className="invisible col-start-1 row-start-1">{widest.current}</span>
      <span aria-hidden className="col-start-1 row-start-1">{cur}</span>
      <span className="sr-only">{final}</span>
    </span>
  );
}

/** 세션 굴림 기록 초기화(테스트) */
export const __resetCountUpSession = () => { rollSession.reset(); };
