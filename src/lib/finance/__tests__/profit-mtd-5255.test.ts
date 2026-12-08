// 5.255 #560 — 자산 변화 › 주식 월 탭 = 이번 달(지난달 마지막 거래일 종가 → 오늘, mtd), 주 탭 = 오늘 − 7일(전체 자산 주 탭과 같은 달력 기준).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computePeriodStockValues, getMtdRefDate, getProfitCacheKey, getProfitCacheToken, readCompleteProfitCache } from "../profit-utils";
import { prunePeriodProfitCache } from "../profit-cache-cleanup";
import { getPeriodRefDates, pickCloseOnOrBefore, resolveRefDates } from "../profit-dates";
import { secondsUntilNextRefBoundary } from "@/lib/cache-storage";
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

describe("이번 달(mtd) 기준일 — 지난달 마지막 거래일", () => {
  it.each([
    ["2026-12-08T10:00:00", "2026-11-30"], // 달 중간
    ["2026-12-31T23:30:00", "2026-11-30"], // 말일까지 같은 기준
    ["2026-12-01T12:00:00", "2026-11-30"], // 1일 낮(국내 장중 — 끝 종가도 11/30이라 0원)
    ["2026-11-02T10:00:00", "2026-10-30"], // 10/31 토요일 → 금요일
    ["2026-08-01T12:00:00", "2026-07-31"], // 1일이 토요일(첫 거래일 전)
    ["2027-01-01T10:00:00", "2026-12-31"], // 1/1 — 명목 12/31(국내는 휴장이라 12/30 종가로 롤백)
    ["2027-03-01T10:00:00", "2027-02-26"], // 2/28 일요일 → 금요일
  ])("%s → 국내·해외 명목 기준일 %s (최근 1개월 아님)", (now, expected) => {
    at(now);
    expect(getMtdRefDate("domestic")).toBe(expected);
    expect(getMtdRefDate("foreign")).toBe(expected);
    for (const basis of ["sameBusinessDay", "kstAccessDay"] as const) {
      const { kr, us } = resolveRefDates("mtd", basis);
      expect(kr).toEqual({ refDate: expected, refHoliday: false });
      expect(us).toEqual({ refDate: expected, refHoliday: false });
    }
  });

  it("달 안에서는 날짜가 지나도 기준일이 움직이지 않는다(monthly 최근 1개월과 다름)", () => {
    at("2026-12-08T10:00:00");
    const a = getPeriodRefDates("mtd", "domestic").refDate;
    const rolling = getPeriodRefDates("monthly", "domestic").refDate;
    at("2026-12-28T10:00:00");
    expect(getPeriodRefDates("mtd", "domestic").refDate).toBe(a);
    expect(getPeriodRefDates("monthly", "domestic").refDate).not.toBe(rolling);
  });

  it("해외는 미국 날짜 기준: 1일 새벽(미국 말일 장 마감 전)에는 확정된 최근 종가일, 컷오프 뒤 말일", () => {
    // 2026-12-01(화) 표준시 컷오프 07:00 — 05:00은 미국 11/30 장 진행 중
    at("2026-12-01T05:00:00");
    expect(getMtdRefDate("foreign")).toBe("2026-11-27");
    expect(getMtdRefDate("domestic")).toBe("2026-11-30"); // 국내 11/30 종가는 이미 확정
    expect(resolveRefDates("mtd", "kstAccessDay")).toMatchObject({ kr: { refDate: "2026-11-30" }, us: { refDate: "2026-11-27" } });
    // 같은 거래일 맞춤은 국내도 해외 날짜를 쓴다
    expect(resolveRefDates("mtd", "sameBusinessDay")).toMatchObject({ kr: { refDate: "2026-11-27" }, us: { refDate: "2026-11-27" } });
    at("2026-12-01T07:00:00");
    expect(getMtdRefDate("foreign")).toBe("2026-11-30");
    // 2026-08-01(토) 서머타임 컷오프 06:00 — 미국 7/31 장
    at("2026-08-01T05:59:00");
    expect(getMtdRefDate("foreign")).toBe("2026-07-30");
    at("2026-08-01T06:00:00");
    expect(getMtdRefDate("foreign")).toBe("2026-07-31");
  });

  it("휴장 말일은 그 이하 최근 종가: 2026-12-31 국내 휴장 → 12/30, 해외 12/31", () => {
    at("2027-01-04T10:00:00");
    const { kr, us } = resolveRefDates("mtd", "kstAccessDay");
    const KR = [{ date: "2026-12-29", price: 100 }, { date: "2026-12-30", price: 101 }, { date: "2027-01-04", price: 102 }];
    const US = [{ date: "2026-12-30", price: 200 }, { date: "2026-12-31", price: 201 }];
    expect(pickCloseOnOrBefore(KR, kr.refDate)?.date).toBe("2026-12-30");
    expect(pickCloseOnOrBefore(US, us.refDate)?.date).toBe("2026-12-31");
  });

  it("1일~첫 거래일 종가 전: 시작·끝 종가가 같은 날 → 0원(오류·빈 화면 아님)", () => {
    at("2026-12-01T12:00:00");
    const st = { id: "s", ticker: "005930", category: "domestic", name: "종목", quantity: 10, averagePrice: 100, currentPrice: 300, currency: "KRW", purchaseDate: "2024-03-04" } as Stock;
    const close = { refPrice: 300, refDate: "2026-11-30" };
    const v = computePeriodStockValues([st], close, { ...close, prevPrice: 299, prevDate: "2026-11-27" }, { USD: 1400, JPY: 900 });
    expect(v).toMatchObject({ refValue: 3000, currentValue: 3000, refDate: "2026-11-30", compareDate: "2026-11-30" });
  });

  it("이번 달에 산 종목은 평단부터(기존 기간 계산 그대로)", () => {
    at("2026-12-08T12:00:00");
    const st = { id: "s", ticker: "005930", category: "domestic", name: "종목", quantity: 10, averagePrice: 250, currentPrice: 300, currency: "KRW", purchaseDate: "2026-12-03" } as Stock;
    const v = computePeriodStockValues([st], { refPrice: 200, refDate: "2026-11-30" }, { refPrice: 300, refDate: "2026-12-07" }, { USD: 1400, JPY: 900 });
    expect(v).toMatchObject({ refValue: 2500, currentValue: 3000, fromPurchase: true });
  });
});

describe("mtd 캐시 — 토큰·정리·서버 TTL", () => {
  it("토큰 = KST 날짜 + 해외 기준일: 날이 바뀌거나 1일 미국 컷오프를 지나면 다시 받는다", () => {
    at("2026-12-01T05:00:00");
    const k1 = getProfitCacheKey("AAPL", "mtd", "sameBusinessDay");
    expect(getProfitCacheToken("mtd")).toBe("2026-12-01_2026-11-27");
    localStorage.setItem(k1, JSON.stringify({ AAPL: { refPrice: 1, refDate: "2026-11-27" } }));
    expect(readCompleteProfitCache("AAPL", "mtd", "sameBusinessDay")).not.toBeNull();
    at("2026-12-01T07:00:00");
    expect(getProfitCacheToken("mtd")).toBe("2026-12-01_2026-11-30");
    expect(readCompleteProfitCache("AAPL", "mtd", "sameBusinessDay")).toBeNull();
    at("2026-12-02T09:00:00");
    expect(getProfitCacheToken("mtd")).toBe("2026-12-02_2026-11-30");
  });

  it("옛 키 정리: 지난 mtd 키와 주식 월 탭이 쓰던 지난 monthly 키는 지워지고 오늘 키는 남는다", () => {
    at("2026-12-08T12:00:00");
    const p = STORAGE_KEY_PREFIXES.profit;
    const old = [
      `${p}sameBusinessDay:mtd:2026-12-07_2026-11-30:005930`,
      `${p}kstAccessDay:mtd:2026-11-30_2026-10-30:005930`,
      `${p}sameBusinessDay:monthly:2026-12-07:005930`,
      `${p}sameBusinessDay:monthly:2026-12:005930`,
    ];
    const keep = [`${p}sameBusinessDay:mtd:2026-12-08_2026-11-30:005930`, `${p}sameBusinessDay:monthly:2026-12-08:005930`];
    for (const k of [...old, ...keep]) localStorage.setItem(k, "{}");
    expect(prunePeriodProfitCache()).toBe(old.length);
    for (const k of old) expect(k in ls).toBe(false);
    for (const k of keep) expect(k in ls).toBe(true);
  });

  it("서버 기준가 TTL: mtd = monthly와 같은 다음 달 1일(기준 종가는 달 내내 같다)", () => {
    at("2026-12-08T12:00:00");
    expect(secondsUntilNextRefBoundary("mtd")).toBe(secondsUntilNextRefBoundary("monthly"));
    expect(secondsUntilNextRefBoundary("mtd")).toBeGreaterThan(secondsUntilNextRefBoundary("ytd"));
  });
});

describe("주(weekly) 기준일 — 오늘 − 7일(주말이면 금요일)", () => {
  it.each([
    ["2026-12-08T10:00:00", "2026-12-01"], // 화 — 종전 5거래일 전과 같은 날
    ["2026-12-11T10:00:00", "2026-12-04"], // 금
    ["2026-12-12T10:00:00", "2026-12-04"], // 토 — 종전 12/7(4거래일 구간) → 12/5 토 → 금 12/4(온전한 1주)
    ["2026-12-13T10:00:00", "2026-12-04"], // 일 — 12/6 일 → 금 12/4
  ])("%s → 국내 %s", (now, expected) => {
    at(now);
    expect(getPeriodRefDates("weekly", "domestic").refDate).toBe(expected);
  });

  it("해외 컷오프 전 보정은 그대로(하루 앞 거래일)", () => {
    at("2026-12-12T06:00:00"); // 토 새벽, 미국 금요일 장 마감 전(표준시 컷오프 07:00)
    expect(getPeriodRefDates("weekly", "foreign").refDate).toBe("2026-12-03");
    at("2026-12-12T07:00:00");
    expect(getPeriodRefDates("weekly", "foreign").refDate).toBe("2026-12-04");
  });
});
