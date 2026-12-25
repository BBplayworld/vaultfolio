// #607(5.272) 홈 순자산 굴림 R1~R10 — 순수 엔진을 가짜 타이머로 검증(rAF는 16ms 타이머로 대체)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoller, rollSession, ROLL_DEF_GRACE_MS, ROLL_FIRST_MS, ROLL_IDLE_MS, ROLL_MAX_WAIT_MS, ROLL_NEXT_MS } from "../count-roller";

let hidden = false;
let log: { shown: number[]; rolling: boolean[]; commits: [number, string][]; flushes: number[] };
function make(initial = 1000) {
  log = { shown: [], rolling: [], commits: [], flushes: [] };
  return createRoller({
    setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
    raf: (fn) => setTimeout(() => fn(performance.now()), 16), cancelRaf: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
    now: () => performance.now(), isHidden: () => hidden,
    onShown: (v) => log.shown.push(v), onRolling: (r) => log.rolling.push(r),
    onFlush: (t) => log.flushes.push(t), onCommit: (t, how) => log.commits.push([t, how]),
  }, initial);
}
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(0); hidden = false; rollSession.reset(); });
afterEach(() => { vi.useRealTimers(); });

describe("R1 마운트·R3 길이", () => {
  it("R1: 마운트는 저장값 정적 — 대기·굴림 0", () => {
    const r = make(1000);
    vi.advanceTimersByTime(20_000);
    expect(r.shown).toBe(1000);
    expect(log.shown).toEqual([]);
    expect(r.rolling).toBe(false);
  });
  it("R3: 세션 첫 굴림 0.8s, 이후 0.6s", () => {
    const r = make(1000);
    r.setTarget(2000); r.flush();
    vi.advanceTimersByTime(ROLL_FIRST_MS - 30);
    expect(r.rolling).toBe(true);
    vi.advanceTimersByTime(60);
    expect(r.rolling).toBe(false);
    expect(r.shown).toBe(2000);
    r.setTarget(3000); r.flush();
    vi.advanceTimersByTime(ROLL_NEXT_MS - 30);
    expect(r.rolling).toBe(true);
    vi.advanceTimersByTime(60);
    expect(r.rolling).toBe(false);
    expect(r.shown).toBe(3000);
  });
});

describe("R2 대기·합치기(flush 조건 3종)", () => {
  it("대기 중 표시값은 바뀌지 않고 중간값은 버려진다(부분합이 하나하나 보이지 않음)", () => {
    const r = make(1000);
    r.setTarget(1100); vi.advanceTimersByTime(500);
    r.setTarget(1300); vi.advanceTimersByTime(500);
    r.setTarget(1250);
    expect(r.shown).toBe(1000);
    expect(log.shown).toEqual([]);
    vi.advanceTimersByTime(ROLL_IDLE_MS + 2000);
    expect(r.shown).toBe(1250);
    expect(log.flushes).toEqual([1250]); // flush 1회, 최신 목표만
    expect(Math.max(...log.shown)).toBeLessThanOrEqual(1250); // 1300 같은 중간값으로 굴러가지 않는다
  });
  it("CEO 후속 결정: idle 대기는 2.5s(배치 간격 1s+응답 지연에도 합쳐지도록), 상한 4s", () => {
    expect(ROLL_IDLE_MS).toBe(2500);
    expect(ROLL_MAX_WAIT_MS).toBe(4000);
  });
  it("② 마지막 변화 뒤 2.5s 무변화 → flush", () => {
    const r = make(1000);
    r.setTarget(1100); vi.advanceTimersByTime(ROLL_IDLE_MS - 10);
    expect(log.flushes).toEqual([]);
    vi.advanceTimersByTime(20);
    expect(log.flushes).toEqual([1100]);
  });
  it("③ 변화가 계속 이어져도 첫 대기 변화 뒤 4s에는 flush(Hero 지연 상한)", () => {
    const r = make(1000);
    for (let i = 1; i <= 8; i++) { r.setTarget(1000 + i * 10); vi.advanceTimersByTime(900); } // 900ms마다 변화 → idle 2.5s에 걸리지 않음
    expect(log.flushes.length).toBeGreaterThanOrEqual(1);
    expect(log.flushes[0]).toBeLessThanOrEqual(1000 + 5 * 10); // 4s 부근 목표
    expect(ROLL_MAX_WAIT_MS).toBe(4000);
  });
  it("① 시세 사슬 완료 신호는 대기를 즉시 flush", () => {
    const r = make(1000);
    r.setTarget(1500); vi.advanceTimersByTime(100);
    r.flush();
    expect(log.flushes).toEqual([1500]);
    expect(r.rolling).toBe(true);
  });
});

describe("R4 굴림 중 새 flush — 현재 화면 값에서 이어서(점프 0)·한 방향", () => {
  it("굴림 중 새 목표 flush 시 첫 프레임이 직전 화면 값에서 이어진다", () => {
    const r = make(1000);
    r.setTarget(2000); r.flush();
    vi.advanceTimersByTime(300);
    const before = r.shown;
    expect(before).toBeGreaterThan(1000);
    r.setTarget(3000); r.flush();
    vi.advanceTimersByTime(16);
    const first = log.shown.at(-1)!;
    expect(first).toBeGreaterThanOrEqual(before); // 뒤로 점프 0
    expect(first - before).toBeLessThan(300);       // 앞으로 점프도 없음(프레임 1개 분량)
    let prev = first;
    for (let i = 0; i < 60; i++) { vi.advanceTimersByTime(16); expect(r.shown).toBeGreaterThanOrEqual(prev); prev = r.shown; } // 단조 증가
    expect(r.shown).toBe(3000);
  });
  it("이어 굴림의 길이는 0.6s(처음부터 다시 0.8s 아님)", () => {
    const r = make(1000);
    r.setTarget(2000); r.flush(); vi.advanceTimersByTime(200);
    r.setTarget(3000); r.flush();
    vi.advanceTimersByTime(ROLL_NEXT_MS + 40);
    expect(r.rolling).toBe(false);
  });
});

describe("R5·R6 번쩍임 0·보조 값 동기", () => {
  it("엔진은 opacity를 다루지 않고, 굴림 종료에서 commit(rolled) 1회 — 보조 값 확정 시점", () => {
    const r = make(1000);
    r.setTarget(1500); r.flush();
    vi.advanceTimersByTime(ROLL_FIRST_MS + 50);
    expect(log.commits).toEqual([[1500, "rolled"]]);
    expect(log.rolling).toEqual([true, false]);
  });
  it("대기 중에는 commit이 없다(보조 값은 직전 확정 기준 유지)", () => {
    const r = make(1000);
    r.setTarget(1500); vi.advanceTimersByTime(500);
    expect(log.commits).toEqual([]);
    expect(r.pending).toBe(true);
  });
});

describe("R7 즉시 교체", () => {
  it("instant 모드(캡처·reduced-motion·화면 밖)에서는 목표 변화가 즉시 반영, 대기·굴림 0", () => {
    const r = make(1000);
    r.setInstant(true);
    r.setTarget(2000);
    expect(r.shown).toBe(2000);
    expect(log.commits.at(-1)).toEqual([2000, "instant"]);
    expect(r.pending).toBe(false);
    expect(r.rolling).toBe(false);
  });
  it("정의 전환(필터·달러·숨김)은 진행 중 굴림·대기를 취소하고 현재 목표를 바로 보인다", () => {
    const r = make(1000);
    r.setTarget(2000); r.flush(); vi.advanceTimersByTime(200);
    r.setTarget(5000);
    r.instantShow();
    expect(r.shown).toBe(5000);
    expect(r.rolling).toBe(false);
    expect(r.pending).toBe(false);
    vi.advanceTimersByTime(10_000);
    expect(r.shown).toBe(5000);
  });
  it("굴림 중 필터 3연타 — 매번 즉시 교체, 잔존 타이머·굴림 0(C234)", () => {
    const r = make(1000);
    r.setTarget(2000); r.flush();
    for (const v of [3000, 4000, 5000]) { vi.advanceTimersByTime(60); r.setTarget(v); r.instantShow(); expect(r.shown).toBe(v); }
    vi.advanceTimersByTime(10_000);
    expect(r.shown).toBe(5000);
    expect(r.rolling).toBe(false);
  });
});

describe("R8 복귀·visibility — 소진 없음", () => {
  it("숨김 동안 바뀐 값은 굴리지 않고, 복귀(visible) 직후 대기 → 굴림 1회", () => {
    const r = make(1000);
    hidden = true;
    r.setTarget(2000);
    vi.advanceTimersByTime(30_000);
    expect(r.shown).toBe(1000);
    expect(log.flushes).toEqual([]);
    hidden = false;
    r.visible();
    vi.advanceTimersByTime(ROLL_IDLE_MS + ROLL_FIRST_MS + 100);
    expect(r.shown).toBe(2000);
    expect(log.flushes).toEqual([2000]);
  });
  it("hidden 1회 뒤에도 다음 갱신이 굴러간다(영구 소진 0)", () => {
    const r = make(1000);
    hidden = true; r.visible(); hidden = false; r.visible();
    r.setTarget(2000); r.flush();
    vi.advanceTimersByTime(ROLL_FIRST_MS + 50);
    expect(r.shown).toBe(2000);
    r.setTarget(2500); r.flush();
    expect(r.rolling).toBe(true);
  });
  it("홈 재진입(마운트)에서 표시값=목표면 모션 0", () => {
    const r = make(1234);
    r.visible(); r.flush();
    vi.advanceTimersByTime(5000);
    expect(log.rolling).toEqual([]);
  });
});

describe("R10 미세 변화·같은 값", () => {
  it("차이가 0(표시 단위 같음)이면 모션 0, 1원이라도 다르면 굴린다", () => {
    const r = make(1000);
    r.setTarget(1000.3); r.flush(); vi.advanceTimersByTime(5000);
    expect(log.rolling).toEqual([]);
    r.setTarget(1001); r.flush();
    expect(r.rolling).toBe(true);
  });
  it("진입 굴림(상세): 실제 기준값 → 목표 1회, 같으면 무동작", () => {
    const r = make(2000);
    r.rollFrom(2000);
    expect(r.rolling).toBe(false);
    r.rollFrom(1500);
    expect(r.rolling).toBe(true);
    vi.advanceTimersByTime(ROLL_FIRST_MS + 50);
    expect(r.shown).toBe(2000);
  });
});

describe("R2 + R4 합성 — 중형 시나리오(배치 5개 + 코인 지터, 완료 신호)", () => {
  it("부분합이 1초 간격으로 올라도 굴림 횟수는 사슬 길이÷4s+1 이하, 끝값=최종 목표, 완료 뒤 값 변화 0", () => {
    const r = make(1000);
    const steps = [1100, 1200, 1300, 1400, 1500, 1450];
    steps.forEach((v) => { r.setTarget(v); vi.advanceTimersByTime(1000); });
    r.flush(); // 사슬 완료
    vi.advanceTimersByTime(ROLL_FIRST_MS + 100);
    const rolls = log.rolling.filter(Boolean).length;
    expect(rolls).toBeLessThanOrEqual(Math.floor(6 / 4) + 1);
    expect(r.shown).toBe(1450);
    const n = log.shown.length;
    vi.advanceTimersByTime(20_000);
    expect(log.shown.length).toBe(n);
  });
});

describe("R7 정의 전환 직후 늦게 도착하는 값(비동기 필터 계산) — 5.272 QA F2", () => {
  it("defSwitch 직후 유예 안에 도착한 값은 대기·굴림 없이 즉시 교체", () => {
    const r = make(1000);
    r.setTarget(1000); // 전환 렌더에서 아직 이전 값
    r.defSwitch();
    vi.advanceTimersByTime(100);
    r.setTarget(700);  // 늦게 도착한 새 정의 값
    expect(r.shown).toBe(700);
    expect(r.pending).toBe(false);
    expect(r.rolling).toBe(false);
    expect(log.rolling).toEqual([]);
    vi.advanceTimersByTime(10_000);
    expect(r.shown).toBe(700);
  });
  it("유예가 지난 뒤의 일반 변화는 다시 대기→flush 굴림", () => {
    const r = make(1000);
    r.defSwitch();
    vi.advanceTimersByTime(ROLL_DEF_GRACE_MS + 50);
    r.setTarget(1500);
    expect(r.shown).toBe(1000);
    expect(r.pending).toBe(true);
  });
  it("굴림 중 정의 전환은 굴림을 취소하고 새 목표를 바로 보인다", () => {
    const r = make(1000);
    r.setTarget(2000); r.flush(); vi.advanceTimersByTime(200);
    r.setTarget(500); r.defSwitch();
    expect(r.shown).toBe(500);
    expect(r.rolling).toBe(false);
  });
});
