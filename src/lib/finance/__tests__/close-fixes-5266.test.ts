// 5.266 #573 닫힌 창 환율 = 끝일 환율, #572 비재시도 4xx에서 로딩 고착 대신 실패 알림
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProfitRefResponse } from "@/app/api/finance/profit/route";
import { STORAGE_KEYS } from "@/lib/local-storage";

const mem = new Map<string, string>();
(globalThis as any).window = globalThis;
(globalThis as any).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear() };

describe("#573 ratesForWindowEnd", () => {
  const live = { USD: 1500, JPY: 950 };
  beforeEach(() => mem.clear());
  it("진행 중(null)은 현재 환율", async () => {
    const { ratesForWindowEnd } = await import("../profit-utils");
    expect(ratesForWindowEnd(null, live)).toEqual(live);
  });
  it("닫힌 창은 끝일 기록 환율 — 오늘 환율이 바뀌어도 같은 값", async () => {
    const { ratesForWindowEnd } = await import("../profit-utils");
    localStorage.setItem(STORAGE_KEYS.exchangeHistory, JSON.stringify({ "2026-11-30": { USD: 1400, JPY: 930 } }));
    expect(ratesForWindowEnd("2026-11-30", live)).toEqual({ USD: 1400, JPY: 930 });
    expect(ratesForWindowEnd("2026-11-30", { USD: 1600, JPY: 990 })).toEqual({ USD: 1400, JPY: 930 });
  });
  it("끝일 기록이 없으면 현재 환율(기록 0 기기 보호), 무효 JPY 0은 현재 JPY", async () => {
    const { ratesForWindowEnd } = await import("../profit-utils");
    expect(ratesForWindowEnd("2026-11-30", live)).toEqual(live);
    localStorage.setItem(STORAGE_KEYS.exchangeHistory, JSON.stringify({ "2026-11-30": { USD: 1400, JPY: 0 } }));
    expect(ratesForWindowEnd("2026-11-30", live)).toEqual({ USD: 1400, JPY: 950 });
  });
  it("닫힌 해외 종목의 끝 값은 끝일 환율로 계산되고 현재 환율 변화에 흔들리지 않는다", async () => {
    const { computePeriodStockValues, ratesForWindowEnd } = await import("../profit-utils");
    localStorage.setItem(STORAGE_KEYS.exchangeHistory, JSON.stringify({ "2026-11-30": { USD: 1400, JPY: 930 } }));
    const st = [{ id: "a", ticker: "AAPL", category: "foreign_stock", currency: "USD", quantity: 10, averagePrice: 100, currentPrice: 200, purchaseDate: "2020-01-01" }] as any;
    const ref = { refPrice: 100, refDate: "2026-10-31" };
    const base = { refPrice: 110, refDate: "2026-11-30" };
    const a = computePeriodStockValues(st, ref, base, ratesForWindowEnd("2026-11-30", { USD: 1500, JPY: 950 }), undefined, true)!;
    const b = computePeriodStockValues(st, ref, base, ratesForWindowEnd("2026-11-30", { USD: 1700, JPY: 950 }), undefined, true)!;
    expect(a.currentValue).toBe(110 * 10 * 1400);
    expect(b.currentValue).toBe(a.currentValue);
  });
  it("화면은 ratesForWindowEnd(to, 현재 환율)을 쓰고 일별·진행 중 경로는 그대로", () => {
    const src = readFileSync(path.join(process.cwd(), "src/app/(main)/_components/views/activity/profit-chart.tsx"), "utf8");
    expect(src).toContain("const currentRates = ratesForWindowEnd(to, { USD: usdRate, JPY: jpyRate });");
  });
});

describe("#572 비재시도 4xx", () => {
  let store: Map<string, string>;
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    store = new Map();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  const run = async (status: number, ac = new AbortController()) => {
    vi.stubGlobal("fetch", async (url: string) => {
      if (status !== 200) return new Response("{}", { status });
      const body: ProfitRefResponse = {};
      for (const t of new URL(url, "http://x").searchParams.get("tickers")!.split(",")) body[t] = { refPrice: 1, refDate: "2026-10-01" } as ProfitRefResponse[string];
      return new Response(JSON.stringify(body), { status: 200 });
    });
    const { fetchProfitRef } = await import("../profit-utils");
    const failed: string[] = [];
    const completes: boolean[] = [];
    const p = fetchProfitRef("T1,T2", "asof", { signal: ac.signal, caller: "t", asOf: "2026-10-01", onFailed: () => failed.push("f"), onComplete: (c) => completes.push(c) });
    await vi.advanceTimersByTimeAsync(10000);
    return { data: await p, failed, completes };
  };

  it.each([400, 404])("%i는 onFailed 1회·완료 처리 없음·캐시 저장 없음", async (st) => {
    const { data, failed, completes } = await run(st);
    expect(data).toEqual({});
    expect(failed).toHaveLength(1);
    expect(completes).toEqual([]);
    expect(store.size).toBe(0);
  });
  it("정상 200은 onFailed 없음·완료 1회", async () => {
    const { failed, completes } = await run(200);
    expect(failed).toHaveLength(0);
    expect(completes).toEqual([false]);
  });
  it("abort된 조회는 onFailed 없음", async () => {
    const ac = new AbortController();
    ac.abort();
    const { failed } = await run(400, ac);
    expect(failed).toHaveLength(0);
  });
});
