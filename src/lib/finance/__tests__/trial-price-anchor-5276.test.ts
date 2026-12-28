// 5.276 #617 체험 종목 차트 — 이력 끝값을 데모 현재가로 환산(5.189 D5 방식), 운영·preview는 무변경
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PriceHistory } from "../price-history";
import { anchorPriceHistoryToHeldPrice } from "../trial-price-anchor";

const hist = (currency: "KRW" | "USD", cs: number[]): PriceHistory => ({
  ticker: "005930", range: "1y", currency, interval: "D",
  points: cs.map((c, i) => ({ d: `2026-12-${String(i + 1).padStart(2, "0")}`, c })),
});

describe("anchorPriceHistoryToHeldPrice", () => {
  it("삼성전자 눈금 20만~30만·현재가 7만 → 끝값 = 현재가, 같은 배율, 형태(등락률) 유지", () => {
    const h = hist("KRW", [200_000, 250_000, 300_000]);
    const a = anchorPriceHistoryToHeldPrice(h, 70_000);
    expect(a.points.map((p) => p.c)).toEqual([46_667, 58_333, 70_000]);
    // 입력 불변
    expect(h.points[2].c).toBe(300_000);
    // 구간 등락률 보존(원 반올림 오차 이내)
    expect(a.points[0].c / a.points[2].c).toBeCloseTo(200_000 / 300_000, 3);
  });
  it("USD는 반올림 없이 배율만, 날짜·통화·간격 필드 유지", () => {
    const a = anchorPriceHistoryToHeldPrice(hist("USD", [100, 150, 200]), 150);
    expect(a.points.map((p) => p.c)).toEqual([75, 112.5, 150]);
    expect(a.currency).toBe("USD");
    expect(a.points[0].d).toBe("2026-12-01");
  });
  it("현재가 없음·0·이력 비어 있음·마지막 종가 0이면 그대로(같은 객체)", () => {
    const h = hist("KRW", [100, 200]);
    expect(anchorPriceHistoryToHeldPrice(h, undefined)).toBe(h);
    expect(anchorPriceHistoryToHeldPrice(h, 0)).toBe(h);
    const empty = hist("KRW", []);
    expect(anchorPriceHistoryToHeldPrice(empty, 100)).toBe(empty);
    const zero = hist("KRW", [100, 0]);
    expect(anchorPriceHistoryToHeldPrice(zero, 100)).toBe(zero);
  });
  it("이미 끝값 = 현재가면 배율 1(값 불변)", () => {
    expect(anchorPriceHistoryToHeldPrice(hist("KRW", [10, 20]), 20).points.map((p) => p.c)).toEqual([10, 20]);
  });
});

describe("usePriceHistory 옵션 — 체험에서만 select", () => {
  afterEach(() => { vi.resetModules(); vi.doUnmock("@/lib/trial/trial-mode"); });
  it("체험이면 select가 이력 끝값을 현재가로, 아니면 select 없음(운영 무변경)", async () => {
    vi.doMock("@/lib/trial/trial-mode", () => ({ isTrialMode: () => true }));
    const trial = (await import("@/hooks/use-price-history")).priceHistoryQueryOptions("005930", "1y", true, { heldPrice: 70_000 }) as { select?: (h: PriceHistory) => PriceHistory };
    expect(trial.select!(hist("KRW", [200_000, 300_000])).points[1].c).toBe(70_000);
    vi.resetModules();
    vi.doMock("@/lib/trial/trial-mode", () => ({ isTrialMode: () => false }));
    const real = (await import("@/hooks/use-price-history")).priceHistoryQueryOptions("005930", "1y", true, { heldPrice: 70_000 }) as { select?: unknown };
    expect(real.select).toBeUndefined();
    const noHeld = (await import("@/hooks/use-price-history")).priceHistoryQueryOptions("005930", "1y", true) as { select?: unknown };
    expect(noHeld.select).toBeUndefined();
  });
});
