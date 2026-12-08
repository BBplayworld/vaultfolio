// 5.254 #558 — 주식 연 탭 올해 기준(ytd 재사용)·기간 기준일 캐시 고착 수정.
// 대표 화면: `1년 주식 수익 25.11.14 → 26.12.7` — 연 토큰이 YYYY라 11/14 첫 계산의 기준일이 12월까지 재사용됐다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computePeriodStockValues, getProfitCacheKey, getProfitCacheToken, readCompleteProfitCache } from "../profit-utils";
import { prunePeriodProfitCache } from "../profit-cache-cleanup";
import { getPeriodRefDates, pickCloseOnOrBefore, resolveRefDates } from "../profit-dates";
import { STORAGE_KEY_PREFIXES } from "@/lib/local-storage";
import type { Stock } from "@/types/asset";

const ls: Record<string, string> = Object.create(null);
const at = (kst: string) => vi.setSystemTime(new Date(`${kst}+09:00`));

beforeEach(() => {
  for (const k of Object.keys(ls)) delete ls[k];
  vi.stubGlobal("window", {});
  vi.stubGlobal("localStorage", new Proxy(ls, {
    get: (t, k: string) => {
      if (k === "getItem") return (key: string) => (key in t ? t[key] : null);
      if (k === "setItem") return (key: string, v: string) => { t[key] = v; };
      if (k === "removeItem") return (key: string) => { delete t[key]; };
      return t[k];
    },
  }));
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("기간 캐시 토큰 — 기준일과 함께 갱신(고착 방지)", () => {
  it("월: 12/1 첫 계산값이 12/28에 적중하지 않는다", () => {
    at("2026-12-01T12:00:00");
    const k1 = getProfitCacheKey("005930", "monthly", "sameBusinessDay");
    localStorage.setItem(k1, JSON.stringify({ "005930": { refPrice: 1, refDate: "2026-10-30" } }));
    expect(readCompleteProfitCache("005930", "monthly", "sameBusinessDay")).not.toBeNull();
    at("2026-12-28T12:00:00");
    expect(getProfitCacheKey("005930", "monthly", "sameBusinessDay")).not.toBe(k1);
    expect(readCompleteProfitCache("005930", "monthly", "sameBusinessDay")).toBeNull();
    // monthly(최근 1개월 — 시장과 비교 등) 서버 기준일은 약 1개월 전(11/28 토요일 → 11/27 금요일). 주식 월 탭은 #560부터 mtd
    expect(getPeriodRefDates("monthly", "domestic").refDate).toBe("2026-11-27");
    expect(getPeriodRefDates("mtd", "domestic").refDate).toBe("2026-11-30");
  });

  it("연(성적표 등 최근 1년): 11/14 첫 계산값이 12/8에 적중하지 않는다", () => {
    at("2026-11-16T12:00:00");
    const k1 = getProfitCacheKey("005930", "yearly", "sameBusinessDay");
    localStorage.setItem(k1, JSON.stringify({ "005930": { refPrice: 1, refDate: "2025-11-14" } }));
    at("2026-12-08T12:00:00");
    expect(readCompleteProfitCache("005930", "yearly", "sameBusinessDay")).toBeNull();
    expect(getPeriodRefDates("yearly", "domestic").refDate).toBe("2025-12-08");
  });

  it("토큰: 월·연 = KST 오늘 날짜, 주·올해 = 날짜(회귀), 일 = 국내_해외 기준일(회귀)", () => {
    at("2026-12-08T12:00:00");
    expect(getProfitCacheToken("monthly")).toBe("2026-12-08");
    expect(getProfitCacheToken("yearly")).toBe("2026-12-08");
    expect(getProfitCacheToken("weekly")).toBe("2026-12-08");
    expect(getProfitCacheToken("ytd")).toBe("2026-12-08");
    expect(getProfitCacheToken("mtd")).toBe("2026-12-08_2026-11-30"); // 날짜 + 해외 기준일(#560)
    expect(getProfitCacheToken("daily", "kstAccessDay")).toBe("2026-12-07_2026-12-07");
    expect(getProfitCacheToken("daily", "sameBusinessDay")).toBe("2026-12-07_2026-12-07");
    at("2026-12-08T16:30:00");
    expect(getProfitCacheToken("daily", "kstAccessDay")).toBe("2026-12-08_2026-12-07");
  });

  it("구 키 정리: 달·연 토큰으로 남은 옛 키는 진입 정리에서 지워지고 오늘 키는 남는다", () => {
    at("2026-12-08T12:00:00");
    const p = STORAGE_KEY_PREFIXES.profit;
    const old = [`${p}sameBusinessDay:monthly:2026-12:005930`, `${p}sameBusinessDay:yearly:2026:005930`, `${p}kstAccessDay:yearly:2026:005930`];
    const keep = [`${p}sameBusinessDay:monthly:2026-12-08:005930`, `${p}sameBusinessDay:yearly:2026-12-08:005930`, `${p}sameBusinessDay:weekly:2026-12-08:005930`];
    for (const k of [...old, ...keep]) localStorage.setItem(k, "{}");
    expect(prunePeriodProfitCache()).toBe(old.length);
    for (const k of old) expect(k in ls).toBe(false);
    for (const k of keep) expect(k in ls).toBe(true);
  });
});

describe("올해(ytd) 기준일 — 직전 해 마지막 거래일", () => {
  // 2025 연말 국내 종가 행(12/31 휴장), 미국은 12/31 거래
  const KR = [{ date: "2025-12-29", price: 100 }, { date: "2025-12-30", price: 101 }, { date: "2026-01-02", price: 102 }];
  const US = [{ date: "2025-12-30", price: 200 }, { date: "2025-12-31", price: 201 }, { date: "2026-01-02", price: 202 }];

  it.each(["2026-01-02T10:00:00", "2026-06-15T10:00:00", "2026-12-08T10:00:00", "2026-12-31T23:30:00"])("%s → 명목일 2025-12-31, 국내 12/30·해외 12/31 종가", (now) => {
    at(now);
    for (const basis of ["sameBusinessDay", "kstAccessDay"] as const) {
      const { kr, us } = resolveRefDates("ytd", basis);
      expect(kr.refDate).toBe("2025-12-31");
      expect(us.refDate).toBe("2025-12-31");
      expect(pickCloseOnOrBefore(KR, kr.refDate)?.date).toBe("2025-12-30");
      expect(pickCloseOnOrBefore(US, us.refDate)?.date).toBe("2025-12-31");
    }
  });

  it("해가 바뀐 1/1(첫 거래일 전): 기준 = 방금 끝난 해 마지막 거래일, 끝 종가와 같은 날 → 0원", () => {
    at("2027-01-01T10:00:00");
    expect(getPeriodRefDates("ytd", "domestic").refDate).toBe("2026-12-31");
    const st = { id: "s", ticker: "005930", category: "domestic", name: "종목", quantity: 10, averagePrice: 100, currentPrice: 300, currency: "KRW", purchaseDate: "2024-03-04" } as Stock;
    const close = { refPrice: 300, refDate: "2026-12-30" };
    const v = computePeriodStockValues([st], close, { ...close, prevPrice: 299, prevDate: "2026-12-29" }, { USD: 1400, JPY: 900 });
    expect(v).toMatchObject({ refValue: 3000, currentValue: 3000, refDate: "2026-12-30", compareDate: "2026-12-30", fromPurchase: false });
  });
});
