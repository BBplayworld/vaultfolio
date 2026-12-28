// 5.274 #612 시세 사슬 타이밍 — 배치 간격 500ms·코인 지터 0~1500ms·주식→코인→스냅샷 직렬
import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { STOCK_BATCH_DELAY_MS, CRYPTO_JITTER_MAX_MS, cryptoJitterMs } from "../price-sync-timing";

const ctx = readFileSync(path.join(process.cwd(), "src/contexts/asset-data-context.tsx"), "utf8");

afterEach(() => vi.useRealTimers());

describe("5.274 타이밍 상수", () => {
  it("배치 간격 500ms, 지터 상한 1500ms", () => {
    expect(STOCK_BATCH_DELAY_MS).toBe(500);
    expect(CRYPTO_JITTER_MAX_MS).toBe(1500);
  });
  it("지터는 0 이상 1500 미만", () => {
    expect(cryptoJitterMs(() => 0)).toBe(0);
    expect(cryptoJitterMs(() => 0.999999)).toBeLessThan(1500);
    for (let i = 0; i < 200; i++) {
      const j = cryptoJitterMs();
      expect(j).toBeGreaterThanOrEqual(0);
      expect(j).toBeLessThan(1500);
    }
  });
  it("지터 대기는 fake timers에서 1500ms 안에 풀린다", async () => {
    vi.useFakeTimers();
    let done = false;
    const p = new Promise<void>((r) => setTimeout(r, cryptoJitterMs(() => 0.999999))).then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(1499);
    expect(done).toBe(true);
    await p;
  });
});

describe("5.274 사슬 배선(소스)", () => {
  it("배치 대기·지터가 상수를 쓴다(옛 1초·5초 직접 값 없음), 배치 크기 3·시작 지연 1s 유지", () => {
    expect(ctx).toContain("const BATCH_DELAY_MS = STOCK_BATCH_DELAY_MS;");
    expect(ctx).toContain("const jitter = cryptoJitterMs();");
    expect(ctx).not.toContain("Math.random() * 5000");
    expect(ctx).toContain("const BATCH_SIZE = 3;");
    expect(ctx).toContain("const INITIAL_SYNC_DELAY_MS = 1_000;");
  });
  it("주식 → 코인 → 스냅샷 직렬(await 순서)", () => {
    const a = ctx.indexOf("const stockSynced = await syncTodayStockPrices(data, { silent });");
    const b = ctx.indexOf("const finalData = await syncTodayCryptoPrices(stockSynced);", a);
    const c = ctx.indexOf("await saveSnapshots(finalData, exchangeRatesRef.current, { silent });", b);
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
  });
});
