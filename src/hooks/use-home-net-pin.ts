"use client";

// 홈 순자산 '저장값 고정 → 확정 순간 1회 굴림'(5.271 #603, CEO 재결정 H1~H9). 저장·서버 0, 기존 컨텍스트 신호(`priceSyncSettled`) 재사용.
// - H1 마운트: 저장값 정적 표시 · H2 확정 전 Hero 순자산·변동 줄·도넛 중앙만 저장값에 고정(호출부가 pin 값을 쓴다)
// - H4 마운트 뒤 10초 안 완료 → 보이는 저장값→확정값 0.8s 1회 · H5 10초 초과 → 고정 해제(opacity 150ms는 CountUp이 처리, 굴림 0)
// - H7 오프라인 → 고정 안 함 · H8 필터·백그라운드·화면 밖·오프라인 전환·홈 이탈 → 즉시 해제 + 그 세션 굴림 소진 · H9 값 같으면 모션 0
import { useEffect, useRef, useState } from "react";
import { playedRegistry, prefersReducedMotion } from "@/app/(main)/_components/views/activity/perf-motion-kit";

export const HOME_SETTLE_MS = 10_000;
export const HOME_NET_KEY = "home:net";

export type PinEnd = "roll" | "same" | "late" | "instant";

/** 완료 신호 시점 판정(순수) — 10초 초과 late, 값 같음 same(H9), reduced-motion instant, 그 외 roll */
export function decidePinEnd(elapsedMs: number, pinnedNet: number, currentNet: number, reduced: boolean): PinEnd {
  if (elapsedMs > HOME_SETTLE_MS) return "late";
  if (!Number.isFinite(pinnedNet) || !Number.isFinite(currentNet)) return "instant";
  if (Math.round(pinnedNet) === Math.round(currentNet)) return "same";
  return reduced ? "instant" : "roll";
}

/** 마운트 시 고정할 것인가(순수) — 켜짐·완료 전·온라인·이 세션 굴림 미소진 */
export function shouldPinAtMount(o: { enabled: boolean; settled: boolean; online: boolean; exhausted: boolean }): boolean {
  return o.enabled && !o.settled && o.online && !o.exhausted;
}

export type PinPhase = "pinned" | "roll" | "done";

/** 고정 상태기계(순수, 테스트용 시계 주입) — 훅은 이것을 감싸 phase만 state로 비춘다 */
export function createPinMachine(o: {
  enabled: boolean; settled: boolean; online: boolean; exhausted: boolean; reduced: () => boolean; now: () => number; onExhaust: (why: string) => void;
}) {
  let phase: PinPhase = shouldPinAtMount(o) ? "pinned" : "done";
  const mountedAt = o.now();
  const finish = (why: string) => { phase = "done"; o.onExhaust(why); };
  return {
    get phase() { return phase; },
    /** H3 완료 신호(성공·실패·중단 공통). 고정 중일 때만 판정 */
    settle(pinnedNet: number, currentNet: number): PinEnd | null {
      if (phase !== "pinned") return null;
      const end = decidePinEnd(o.now() - mountedAt, pinnedNet, currentNet, o.reduced());
      if (end === "roll") phase = "roll"; else finish(end);
      return end;
    },
    /** H5 마운트 뒤 10초 타이머 */
    timeout(): boolean { if (phase !== "pinned") return false; finish("late"); return true; },
    /** H8 즉시 해제 — 필터·백그라운드·화면 밖·오프라인 전환·홈 이탈. 그 세션 굴림 소진 */
    release(why = "released"): boolean { if (phase === "done") return false; finish(why); return true; },
    /** 굴림이 끝났다(소진 기록은 CountUp이 한다) */
    rollEnd(): void { if (phase === "roll") phase = "done"; },
  };
}

export function useHomeNetPin<C>({ enabled, settled, netAsset, change, activeTab, heroRef }: {
  enabled: boolean; settled: boolean; netAsset: number; change: C; activeTab?: string; heroRef: { current: HTMLElement | null };
}): { phase: PinPhase; pinnedNet: number; pinnedChange: C; onRollEnd: () => void } {
  const pin = useRef({ net: netAsset, change });
  const machine = useRef<ReturnType<typeof createPinMachine> | null>(null);
  if (machine.current === null) {
    machine.current = createPinMachine({
      enabled, settled, online: typeof navigator === "undefined" || navigator.onLine !== false, exhausted: playedRegistry.has(HOME_NET_KEY),
      reduced: prefersReducedMotion, now: () => (typeof performance === "undefined" ? 0 : performance.now()),
      onExhaust: (why) => playedRegistry.mark(HOME_NET_KEY, why),
    });
  }
  const m = machine.current;
  const [phase, setPhase] = useState<PinPhase>(m.phase);
  const sync = () => setPhase(m.phase);

  // H5 10초 타이머 · H8 홈 이탈(언마운트)
  useEffect(() => {
    if (m.phase === "done") return;
    const t = setTimeout(() => { if (m.timeout()) sync(); }, HOME_SETTLE_MS + 1);
    return () => { clearTimeout(t); m.release("left"); };
    // 마운트 1회
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // H3 완료 신호
  useEffect(() => {
    if (!settled) return;
    if (m.settle(pin.current.net, netAsset) !== null) sync();
    // 완료 신호가 올라온 그 시점의 값만 본다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settled]);

  // H8 필터 전환
  const firstTab = useRef(activeTab);
  useEffect(() => {
    if (activeTab !== firstTab.current && m.release("filter")) sync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  // H8 백그라운드·오프라인 전환·Hero 화면 밖
  useEffect(() => {
    if (phase === "done") return;
    const rel = () => { if (m.release("env")) sync(); };
    const onVis = () => { if (document.visibilityState === "hidden") rel(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("offline", rel);
    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined" && heroRef.current) {
      io = new IntersectionObserver((es) => { if (es.some((e) => !e.isIntersecting)) rel(); });
      io.observe(heroRef.current);
    }
    return () => { document.removeEventListener("visibilitychange", onVis); window.removeEventListener("offline", rel); io?.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, heroRef]);

  return { phase, pinnedNet: pin.current.net, pinnedChange: pin.current.change, onRollEnd: () => { m.rollEnd(); sync(); } };
}
