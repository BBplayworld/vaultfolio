// #603(5.271) 홈 순자산 '저장값 고정 → 확정 순간 1회 굴림' H1~H9 — 상태기계를 가짜 타이머로 검증
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinMachine, decidePinEnd, HOME_SETTLE_MS, shouldPinAtMount } from "../use-home-net-pin";

// eslint-disable-next-line security/detect-non-literal-fs-filename
const src = (f: string) => readFileSync(path.join(process.cwd(), "src", f), "utf8");
let exhausted: string[] = [];
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(0); exhausted = []; });
afterEach(() => { vi.useRealTimers(); });
const make = (o: Partial<{ enabled: boolean; settled: boolean; online: boolean; exhausted: boolean; reduced: boolean }> = {}) =>
  createPinMachine({ enabled: true, settled: false, online: true, exhausted: false, ...o, reduced: () => o.reduced ?? false, now: () => Date.now(), onExhaust: (w) => exhausted.push(w) });

describe("H1 마운트·H7 오프라인", () => {
  it("H1: 완료 전·온라인·미소진이면 고정(저장값 정적), 켜지지 않았거나 이미 완료·소진이면 고정 0", () => {
    expect(make().phase).toBe("pinned");
    expect(make({ enabled: false }).phase).toBe("done");
    expect(make({ settled: true }).phase).toBe("done");
    expect(make({ exhausted: true }).phase).toBe("done");
  });
  it("H7: 오프라인이면 고정 안 함(모션 0)", () => {
    expect(make({ online: false }).phase).toBe("done");
    expect(shouldPinAtMount({ enabled: true, settled: false, online: false, exhausted: false })).toBe(false);
  });
});

describe("H3·H4 완료 신호 — 10초 안이면 1회 굴림", () => {
  it("3초·8초·10초에 완료 → roll(보이는 저장값→확정값), 굴림 끝나면 done", () => {
    for (const ms of [3000, 8000, HOME_SETTLE_MS]) {
      const m = make();
      vi.setSystemTime(ms);
      expect(m.settle(1000, 1100)).toBe("roll");
      expect(m.phase).toBe("roll");
      m.rollEnd();
      expect(m.phase).toBe("done");
    }
  });
  it("완료 신호는 고정 중 1회만 판정(두 번째 신호 무시 → 굴림 1회)", () => {
    const m = make();
    expect(m.settle(1000, 1100)).toBe("roll");
    expect(m.settle(1000, 1200)).toBeNull();
  });
});

describe("H5 10초 초과", () => {
  it("완료가 10초를 넘기면 굴림 0·고정 해제(opacity 150은 CountUp), 세션 소진", () => {
    const m = make();
    vi.setSystemTime(HOME_SETTLE_MS + 1);
    expect(m.settle(1000, 1100)).toBe("late");
    expect(m.phase).toBe("done");
    expect(exhausted).toEqual(["late"]);
  });
  it("완료 신호가 끝내 안 와도 10초 타이머가 고정을 푼다(잔존 고정 0)", () => {
    const m = make();
    expect(m.timeout()).toBe(true);
    expect(m.phase).toBe("done");
    expect(m.timeout()).toBe(false);
  });
});

describe("H6 차단·실패 · H9 값 동일", () => {
  it("완료 시점에 값이 그대로면 모션 0(same), 저장값 유지·세션 소진", () => {
    const m = make();
    expect(m.settle(1000, 1000)).toBe("same");
    expect(m.phase).toBe("done");
    expect(decidePinEnd(100, 1000.2, 1000, false)).toBe("same");
  });
  it("일부만 바뀌었으면 H4 규칙(roll), 값이 NaN이면 instant", () => {
    expect(decidePinEnd(100, 1000, 1500, false)).toBe("roll");
    expect(decidePinEnd(100, NaN, 1500, false)).toBe("instant");
  });
  it("reduced-motion이면 굴림 없이 즉시", () => {
    const m = make({ reduced: true });
    expect(m.settle(1000, 1100)).toBe("instant");
    expect(m.phase).toBe("done");
  });
});

describe("H8 고정 중 조작 — 즉시 해제·그 세션 굴림 소진", () => {
  it("필터·백그라운드·화면 밖·오프라인 전환·홈 이탈은 release로 즉시 done, 이후 완료 신호가 와도 굴림 0", () => {
    for (const why of ["filter", "env", "left"]) {
      exhausted = [];
      const m = make();
      expect(m.release(why)).toBe(true);
      expect(m.phase).toBe("done");
      expect(exhausted).toEqual([why]);
      expect(m.settle(1000, 1100)).toBeNull();
    }
  });
  it("이미 done이면 release 무동작(소진 기록 중복 0)", () => {
    const m = make({ settled: true });
    expect(m.release()).toBe(false);
    expect(exhausted).toEqual([]);
  });
});

describe("H2·H3 연결 소스 가드", () => {
  const D = "app/(main)/_components/views/home/dashboard.tsx";
  it("Hero: 확정 전 순자산·변동 줄·도넛 중앙만 pin 값, 굴림 중 도넛은 저장값·종료 시 확정값", () => {
    const d = src(D);
    expect(d).toContain('const changeSrc = pin.phase === "pinned" || pin.phase === "roll" ? pin.pinnedChange : changeProp;'); // D1: 굴림 중에도 저장 문구, 종료 후 확정 문구
    expect(d).toContain('value={pin.phase === "pinned" ? pin.pinnedNet : netAsset}');
    expect(d).toContain('from={pin.phase === "roll" ? pin.pinnedNet : null}');
    expect(d).toContain('netAsset={pin.phase === "pinned" || counting ? pin.pinnedNet : netAsset}');
    expect(d).toContain('armed={pin.phase === "roll"}');
  });
  it("컨텍스트: 시세 사슬 성공·실패·중단은 finally, 자산 없음·차단 종료도 settled 신호(필수)", () => {
    const c = src("contexts/asset-data-context.tsx");
    expect(c.match(/if \(priceChainBusyRef\.current === 0\) setPriceSyncSettled\(true\)/g)).toHaveLength(2);
    expect(c).toContain("if (!hasAssets) { setPriceSyncSettled(true); return; }");
    expect(c).toContain("if (isBackgroundWorkBlocked()) { setPriceSyncSettled(true); return; }");
  });
  it("훅: 필터·백그라운드·오프라인·IntersectionObserver·언마운트 해제 경로, 창 10초", () => {
    const h = src("hooks/use-home-net-pin.ts");
    for (const k of ["visibilitychange", '"offline"', "IntersectionObserver", 'm.release("left")', 'm.release("filter")', "HOME_SETTLE_MS = 10_000"]) expect(h).toContain(k);
  });
});
