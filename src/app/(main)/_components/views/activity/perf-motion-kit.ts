"use client";

// 성적표 모션 공용(5.268 #595, 대표 승인 2026-12-19: Motion은 자산 성적표 화면 한정).
// - motion 패키지는 이 화면이 그려질 때만 동적 import(번들 분리). 불러오지 못하면 모션 없이 최종 상태를 보인다.
// - 재생은 화면에 들어올 때 1회. 같은 값으로 다시 마운트하거나(탭 복귀·세션 칸 복귀) 숨겼다 보여도(접힘·탭) 다시 재생하지 않는다.
//   (qa D1: 모션 클래스·상태가 남아 있으면 display 전환마다 애니메이션이 처음부터 다시 시작) — 모듈 메모리만 쓴다, 저장 키 0.
// - reduced-motion이면 모션·카운트업 없이 최종값.
import { useEffect, useRef, useState, type RefObject } from "react";

export type MotionLib = typeof import("motion");
let lib: Promise<MotionLib> | null = null;
/** motion 동적 import(1회 캐시) */
export const loadMotion = (): Promise<MotionLib> => (lib ??= import("motion"));

export const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const played = new Map<string, string>();
/** 재생 기록(모듈 메모리) — 같은 id·같은 입력 값이면 이미 재생한 것 */
export const playedRegistry = {
  isPlayed: (id: string, sig: string) => played.get(id) === sig,
  /** 값과 무관하게 이 화면에서 이미 재생했는가 — 재생은 진입 1회만(값이 바뀌어도 다시 카운트업하지 않는다) */
  has: (id: string) => played.has(id),
  mark: (id: string, sig: string) => { played.set(id, sig); },
  reset: () => played.clear(),
};

/** 스프링 옵션 — reduced-motion이면 duration 0 */
export const spring = (reduced: boolean, visualDuration = 0.55, bounce = 0.18, delay = 0) =>
  reduced ? { duration: 0 } : { type: "spring" as const, visualDuration, bounce, delay };

/**
 * 화면에 들어올 때 1회 재생. 반환 phase가 "done"이면 최종 상태를 그린다("idle" = 재생 전, 카드는 숨김).
 * run이 끝나면 done. 이미 재생했거나 reduced-motion이면 처음부터 done. motion을 못 불러오면 done(모션 없이).
 */
export function usePlayOnce(ref: RefObject<HTMLElement | null>, id: string, sig: string, run: (m: MotionLib) => Promise<void> | void): "idle" | "done" {
  const [phase, setPhase] = useState<"idle" | "done">(() => (prefersReducedMotion() || playedRegistry.has(id) ? "done" : "idle"));
  const alive = useRef(true);
  const fired = useRef(phase === "done"); // 이 인스턴스가 재생을 시작했는가 — 값이 바뀌어도 재시작·취소하지 않는다
  const running = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (fired.current) {
      playedRegistry.mark(id, sig);
      if (!running.current) setPhase("done");
      return;
    }
    let cancelled = false;
    let stop: (() => void) | null = null;
    loadMotion()
      .then((m) => {
        const el = ref.current;
        if (cancelled || !el) return;
        stop = m.inView(el, () => {
          if (fired.current) return;
          fired.current = true;
          running.current = true;
          stop?.();
          playedRegistry.mark(id, sig);
          Promise.resolve(run(m)).catch(() => {}).finally(() => { running.current = false; if (alive.current) setPhase("done"); });
        }, { amount: 0.25 });
      })
      .catch(() => { if (!cancelled) { fired.current = true; playedRegistry.mark(id, sig); setPhase("done"); } });
    return () => { cancelled = true; stop?.(); };
    // run은 최초 1회 재생용이라 의존성에서 제외
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, id, sig]);
  return phase;
}

/** 숫자 카운트업 — 텍스트만 교체, 끝에서 목표값 강제 대입. reduced-motion이면 최종값만 */
export async function countUp(m: MotionLib, el: HTMLElement | null, to: number, format: (v: number) => string, opt: { delay?: number; duration?: number; reduced: boolean; alive?: () => boolean }): Promise<void> {
  if (!el) return;
  if (opt.reduced) { el.textContent = format(to); return; }
  el.textContent = format(0);
  await m.animate(0, to, { duration: opt.duration ?? 1.1, delay: opt.delay ?? 0, ease: [0.16, 1, 0.3, 1], onUpdate: (v: number) => { if (opt.alive && !opt.alive()) return; el.textContent = format(v); } }).finished;
  if (opt.alive && !opt.alive()) return;
  el.textContent = format(to);
}

/** 정수 금액 3자리 쉼표 — 시안과 같은 en-US 표기 */
export const groupDigits = (n: number): string => Math.round(Math.abs(n)).toLocaleString("en-US");
export const signChar = (v: number): string => (v > 0 ? "+" : v < 0 ? "−" : "");
