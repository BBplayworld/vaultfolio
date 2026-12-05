// 5.221 로고 실패 처리 — 재시도 대기 중 img 숨김, 404(서버 확정)는 재시도 없이 바로 폴백, 그 외 실패는 기존 유한 재시도.
// 테스트 환경이 node(DOM·jsdom 없음)라서 훅은 슬롯 기반 하네스로 흉내 낸다(category-scroll-row-362 방식).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ slots: [] as unknown[], i: 0, effects: [] as { fn: () => void | (() => void); deps?: unknown[]; prev?: unknown[]; cleanup?: void | (() => void) }[], dirty: false }));

vi.mock("react", async (importOriginal) => {
  const r = await importOriginal<typeof import("react")>();
  const useState = ((init: unknown) => {
    const i = h.i++;
    if (!(i in h.slots)) h.slots[i] = init;
    const set = (v: unknown) => {
      const next = typeof v === "function" ? (v as (c: unknown) => unknown)(h.slots[i]) : v;
      if (next !== h.slots[i]) { h.slots[i] = next; h.dirty = true; }
    };
    return [h.slots[i], set];
  }) as typeof r.useState;
  const useRef = ((init: unknown) => {
    const i = h.i++;
    if (!(i in h.slots)) h.slots[i] = { current: init };
    return h.slots[i];
  }) as typeof r.useRef;
  const useCallback = ((fn: unknown) => fn) as typeof r.useCallback;
  const useEffect = ((fn: () => void | (() => void), deps?: unknown[]) => {
    const i = h.i++;
    const slot = (h.slots[i] ??= { fn, deps, prev: undefined, cleanup: undefined }) as (typeof h.effects)[number];
    slot.fn = fn;
    slot.deps = deps;
    h.effects.push(slot);
  }) as typeof r.useEffect;
  const hooks = { useState, useRef, useCallback, useEffect };
  return { ...r, default: { ...r, ...hooks }, ...hooks };
});

import { useLogoSrc, isLogoNotFound } from "../use-logo-src";

// 렌더 → effect 실행(deps 변경 시) → 상태가 바뀌었으면 재렌더(안정될 때까지)
function render() {
  let out: ReturnType<typeof useLogoSrc>;
  for (let n = 0; n < 10; n++) {
    h.i = 0;
    h.effects = [];
    h.dirty = false;
    // eslint-disable-next-line react-hooks/rules-of-hooks -- 하네스가 렌더 루프를 흉내 낸다
    out = useLogoSrc("AAPL", "Apple", true);
    for (const e of h.effects) {
      const changed = !e.prev || !e.deps || e.deps.some((d, k) => d !== e.prev![k]);
      if (changed) {
        if (typeof e.cleanup === "function") e.cleanup();
        e.cleanup = e.fn();
        e.prev = e.deps;
      }
    }
    if (!h.dirty) break;
  }
  return out!;
}

const fetchMock = vi.fn();
beforeEach(() => {
  h.slots = [];
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("isLogoNotFound", () => {
  it("404만 true, 5xx·네트워크 오류는 false(HEAD 요청)", async () => {
    fetchMock.mockResolvedValueOnce({ status: 404 });
    expect(await isLogoNotFound("/api/logo?x=1")).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith("/api/logo?x=1", { method: "HEAD" });
    fetchMock.mockResolvedValueOnce({ status: 503 });
    expect(await isLogoNotFound("/api/logo?x=1")).toBe(false);
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    expect(await isLogoNotFound("/api/logo?x=1")).toBe(false);
  });
});

describe("useLogoSrc 실패 처리", () => {
  it("404면 재시도 0 — 곧바로 failed(img 없음)", async () => {
    fetchMock.mockResolvedValue({ status: 404 });
    const a = render();
    expect(a.imgProps).not.toBeNull();
    a.imgProps!.onError();
    await vi.advanceTimersByTimeAsync(0);
    const b = render();
    expect(b.failed).toBe(true);
    expect(b.imgProps).toBeNull();
    await vi.advanceTimersByTimeAsync(5000);
    expect(render().imgProps).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("그 외 실패는 대기 동안 img를 숨기고 백오프 뒤 &r=1로 다시 시도", async () => {
    fetchMock.mockResolvedValue({ status: 503 });
    const a = render();
    const first = a.imgProps!.src;
    a.imgProps!.onError();
    await vi.advanceTimersByTimeAsync(0);
    const waiting = render();
    expect(waiting.imgProps).toBeNull(); // 깨진 이미지·alt 글자 대신 호출부 폴백
    expect(waiting.failed).toBe(false);
    await vi.advanceTimersByTimeAsync(400);
    expect(render().imgProps?.src).toBe(`${first}&r=1`);
  });

  it("재시도 3회(400→800→1600ms) 소진 시 failed", async () => {
    fetchMock.mockResolvedValue({ status: 503 });
    let cur = render();
    for (const delay of [400, 800, 1600]) {
      cur.imgProps!.onError();
      await vi.advanceTimersByTimeAsync(delay);
      cur = render();
    }
    expect(cur.imgProps?.src).toContain("&r=3");
    cur.imgProps!.onError();
    await vi.advanceTimersByTimeAsync(0);
    const end = render();
    expect(end.failed).toBe(true);
    expect(end.imgProps).toBeNull();
  });

  it("성공 로드면 img 유지, 요청 0", async () => {
    const a = render();
    a.imgProps!.onLoad();
    await vi.advanceTimersByTimeAsync(5000);
    expect(render().imgProps).not.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
