// 5.275 #614 오늘 행 저장 경로만 profit 배치 대기 500ms — 다른 호출자는 기본 1000ms, 결과 내용 불변
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { ProfitRefResponse } from "@/app/api/finance/profit/route";

const TICKERS = "T1,T2,T3,T4,T5,T6,T7"; // 배치 3+3+1
let stamps: number[];
let store: Map<string, string>;

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  stamps = [];
  store = new Map();
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } });
  vi.stubGlobal("fetch", async (url: string) => {
    stamps.push(Date.now());
    const body: ProfitRefResponse = {};
    for (const t of new URL(url, "http://x").searchParams.get("tickers")!.split(",")) {
      body[t] = { refPrice: 100, refDate: "2026-10-01" } as ProfitRefResponse[string];
    }
    return new Response(JSON.stringify(body), { status: 200 });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function run(extra: { batchDelayMs?: number }) {
  const { fetchProfitRef } = await import("../profit-utils");
  const ac = new AbortController();
  const p = fetchProfitRef(TICKERS, "daily", { signal: ac.signal, caller: "t", ...extra });
  await vi.advanceTimersByTimeAsync(10000);
  return p;
}
const gaps = () => stamps.slice(1).map((t, i) => t - stamps[i]);

describe("5.275 profit 배치 대기", () => {
  it("옵션 미전달(다른 호출자) = 1000ms 간격", async () => {
    const data = await run({});
    expect(gaps()).toEqual([1000, 1000]);
    expect(Object.keys(data).sort()).toEqual(["T1", "T2", "T3", "T4", "T5", "T6", "T7"]);
  });
  it("saveSnapshots 상수 500 전달 시 500ms 간격, 결과 내용은 같다", async () => {
    const { SNAPSHOT_PROFIT_BATCH_DELAY_MS } = await import("../profit-utils");
    expect(SNAPSHOT_PROFIT_BATCH_DELAY_MS).toBe(500);
    const data = await run({ batchDelayMs: SNAPSHOT_PROFIT_BATCH_DELAY_MS });
    expect(gaps()).toEqual([500, 500]);
    expect(Object.keys(data).sort()).toEqual(["T1", "T2", "T3", "T4", "T5", "T6", "T7"]);
    expect(data.T1).toEqual({ refPrice: 100, refDate: "2026-10-01" });
  });
});

describe("5.275 호출처 배선(소스)", () => {
  const read = (p: string) => readFileSync(path.join(process.cwd(), "src", p), "utf8");
  it("saveSnapshots만 batchDelayMs를 전달하고 다른 호출자는 전달하지 않는다", () => {
    const ctx = read("contexts/asset-data-context.tsx");
    expect(ctx).toMatch(/caller: "saveSnapshots",\s*\n\s*batchDelayMs: SNAPSHOT_PROFIT_BATCH_DELAY_MS/);
    for (const f of [
      "app/(main)/_components/views/detail/tabs/stock-tab.tsx",
      "app/(main)/_components/views/activity/profit-chart.tsx",
      "app/(main)/_components/views/activity/asset-report-view.tsx",
      "app/(main)/_components/views/activity/market-compare-view.tsx",
      "app/(main)/_components/views/home/dashboard.tsx",
    ]) expect(read(f)).not.toContain("batchDelayMs");
  });
});
