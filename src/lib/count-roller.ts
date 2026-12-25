// 값 갱신 굴림 엔진(5.272 #607, CEO R1~R10) — 순수(시계·타이머 주입), React 없음. `components/ui/count-up.tsx`가 감싼다.
// 목표값이 바뀌면 표시값을 바로 바꾸지 않고 '대기'로 두었다가, (시세 사슬 완료 | 마지막 변화 뒤 2.5s 무변화 | 첫 대기 변화 뒤 4s) 중
// 먼저 오는 때 '현재 표시값 → 최신 목표'로 1회 굴린다. 굴림 중 새 flush는 현재 화면 값에서 이어서 굴린다(점프 0).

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

export const ROLL_FIRST_MS = 800;
export const ROLL_NEXT_MS = 600;
export const ROLL_IDLE_MS = 2500;
export const ROLL_MAX_WAIT_MS = 4000;
/** 정의 전환(필터·통화) 직후 이 시간 안에 늦게 도착하는 값(비동기 필터 계산)은 굴림 없이 즉시 교체 */
export const ROLL_DEF_GRACE_MS = 600;

let sessionRolled = false;
/** 세션에서 굴림이 한 번이라도 있었는가(첫 굴림 0.8s, 이후 0.6s) — 모듈 메모리, 저장 0 */
export const rollSession = { rolled: () => sessionRolled, mark: () => { sessionRolled = true; }, reset: () => { sessionRolled = false; } };

export interface RollerDeps {
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (id: unknown) => void;
  raf: (fn: (now: number) => void) => unknown;
  cancelRaf: (id: unknown) => void;
  now: () => number;
  isHidden: () => boolean;
  onShown: (v: number) => void;
  /** 굴림 시작(true)·종료(false) */
  onRolling: (rolling: boolean) => void;
  /** flush가 확정된 순간(보조 값 스냅샷용) */
  onFlush?: (target: number) => void;
  /** 표시값이 목표에 맞춰졌다(굴림 종료·즉시 교체·같은 값) */
  onCommit: (target: number, how: "rolled" | "instant" | "same") => void;
}

const same = (a: number, b: number) => Math.round(a) === Math.round(b);

export function createRoller(d: RollerDeps, initial: number) {
  let shown = initial;
  let target = initial;
  let idleT: unknown = null;
  let maxT: unknown = null;
  let pending = false;
  let anim: { id: unknown; from: number; to: number; t0: number; dur: number } | null = null;
  let instant = false;
  let graceUntil = 0;

  const clearTimers = () => {
    if (idleT !== null) d.clearTimer(idleT);
    if (maxT !== null) d.clearTimer(maxT);
    idleT = maxT = null;
    pending = false;
  };
  const stopAnim = () => { if (anim) { d.cancelRaf(anim.id); anim = null; d.onRolling(false); } };
  const show = (v: number) => { shown = v; d.onShown(v); };

  const startAnim = (from: number, to: number) => {
    const dur = rollSession.rolled() ? ROLL_NEXT_MS : ROLL_FIRST_MS;
    rollSession.mark();
    const wasRolling = anim !== null;
    if (anim) d.cancelRaf(anim.id);
    anim = { id: null, from, to, t0: d.now(), dur };
    if (!wasRolling) d.onRolling(true);
    const step = (now: number) => {
      if (!anim) return;
      const t = Math.min(1, (now - anim.t0) / anim.dur);
      if (t >= 1) {
        const end = anim.to; anim = null; show(end); d.onRolling(false); d.onCommit(end, "rolled"); return;
      }
      show(lerpCount(anim.from, anim.to, t));
      anim.id = d.raf(step);
    };
    anim.id = d.raf(step);
  };

  const flush = () => {
    clearTimers();
    if (instant) return;
    if (d.isHidden()) return; // 숨김 중에는 굴리지 않는다 — visible()에서 다시 대기
    d.onFlush?.(target);
    if (same(shown, target)) { stopAnim(); show(target); d.onCommit(target, "same"); return; }
    startAnim(shown, target);
  };

  const schedule = () => {
    if (instant || d.isHidden()) return;
    if (!pending) { pending = true; maxT = d.setTimer(flush, ROLL_MAX_WAIT_MS); }
    if (idleT !== null) d.clearTimer(idleT);
    idleT = d.setTimer(flush, ROLL_IDLE_MS);
  };

  return {
    get shown() { return shown; },
    get target() { return target; },
    get rolling() { return anim !== null; },
    get pending() { return pending; },
    /** 목표가 바뀌었다 */
    setTarget(v: number) {
      target = v;
      if (instant || d.now() < graceUntil) { stopAnim(); clearTimers(); show(v); d.onCommit(v, "instant"); return; }
      if (!anim && !pending && same(shown, v)) { show(v); d.onCommit(v, "same"); return; }
      schedule();
    },
    /** 시세 사슬 완료 신호 등 — 대기 중이거나 표시값이 목표와 다르면 즉시 flush */
    flush() { if (pending || !same(shown, target) || anim) flush(); },
    /** 진입 굴림(상세 Hero: 실제 기준값 → 목표). 같은 값이면 무동작 */
    rollFrom(from: number) {
      if (instant || same(from, target)) return;
      show(from);
      d.onFlush?.(target);
      startAnim(from, target);
    },
    /** R7 즉시 교체 — 정의 전환·캡처·reduced-motion·화면 밖. 진행 중 대기·굴림을 취소하고 현재 목표를 바로 보인다 */
    instantShow() { stopAnim(); clearTimers(); show(target); d.onCommit(target, "instant"); },
    /** R7 정의 전환(필터·통화·달러·숨김) — 즉시 교체 + 직후 짧은 유예 동안 도착하는 값도 즉시 교체 */
    defSwitch() { this.instantShow(); graceUntil = d.now() + ROLL_DEF_GRACE_MS; },
    /** instant 모드 — 켜져 있는 동안 목표 변화는 모두 즉시 교체 */
    setInstant(v: boolean) { instant = v; if (v) this.instantShow(); },
    /** R8 복귀 — 숨김 동안 바뀐 값은 복귀 직후 대기 → flush */
    visible() { if (!instant && !anim && !same(shown, target)) schedule(); },
    dispose() { stopAnim(); clearTimers(); },
  };
}
