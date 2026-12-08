// 5.255 #560 profit 라우트 mtd — 지난달 말일 종가 1회 조회(미수정, monthly와 같은 경로), 기간별 요청일 색인 분리
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const domHist = vi.fn();
const ovsHist = vi.fn();
const prices = new Map<string, number>();
const reqMap = new Map<string, string>();
const setCalls: { t: string; d: string; period: string; adj: boolean }[] = [];

vi.mock("@/lib/cache-storage", () => ({
  getCacheStorage: () => ({
    getRefDateForRequest: async (t: string, d: string, p: string) => reqMap.get(`${t}|${p}|${d}`) ?? null,
    getRefPrice: async (t: string, d: string, adj?: boolean) => prices.get(`${adj ? "adj:" : ""}${t}|${d}`) ?? null,
    setRefPrice: async (t: string, d: string, p: number, period: string, adj?: boolean) => {
      setCalls.push({ t, d, period, adj: !!adj });
      prices.set(`${adj ? "adj:" : ""}${t}|${d}`, p);
    },
    setRefDateForRequest: async (t: string, d: string, a: string, p: string) => { reqMap.set(`${t}|${p}|${d}`, a); },
    getStock: async () => null,
  }),
}));
vi.mock("@/lib/finance/finance-service", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/lib/finance/finance-service")>();
  return { ...mod, fetchDomesticHistoricalPrice: (...a: unknown[]) => domHist(...a), fetchOverseasHistoricalPrice: (...a: unknown[]) => ovsHist(...a) };
});
vi.mock("@/lib/finance/kis-token", () => ({
  getKisAccessToken: async () => ({ token: "t", unavailable: false }),
  recordKisFailure: async () => false,
  recordKisSuccess: async () => {},
}));
vi.mock("@/server/api-guard", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/server/api-guard")>();
  return { ...mod, guardRequest: () => null, guardRateLimit: async () => null, withinUpstreamBudget: async () => true };
});

import { GET } from "../route";

const req = (qs: string) => new NextRequest(`https://example.test/api/finance/profit${qs}`);

beforeEach(() => {
  prices.clear(); reqMap.clear(); setCalls.length = 0;
  domHist.mockReset().mockImplementation(async (_t: string, d: string) => ({ date: d, price: 53000 }));
  ovsHist.mockReset().mockImplementation(async (_t: string, d: string) => ({ date: d, price: 190 }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-08T12:00:00+09:00"));
});
afterEach(() => { vi.useRealTimers(); });

describe("profit 라우트 mtd", () => {
  it("mtd는 허용, 임의 기간은 여전히 400", async () => {
    expect((await GET(req("?tickers=AAPL&period=mtd"))).status).toBe(200);
    expect((await GET(req("?tickers=AAPL&period=month"))).status).toBe(400);
  });

  it("국내·해외 모두 지난달 말일(11/30) 종가를 종목당 1회 조회, 미수정 키·mtd 기간으로 저장", async () => {
    const body = await (await GET(req("?tickers=AAPL,005930&period=mtd&basis=kstAccessDay"))).json();
    expect(body).toEqual({ AAPL: { refPrice: 190, refDate: "2026-11-30" }, "005930": { refPrice: 53000, refDate: "2026-11-30" } });
    expect(domHist).toHaveBeenCalledTimes(1);
    expect(ovsHist).toHaveBeenCalledTimes(1); // ytd와 달리 수정주가 추가 조회 없음
    expect(domHist.mock.calls[0][1]).toBe("2026-11-30");
    expect(ovsHist.mock.calls[0][1]).toBe("2026-11-30");
    expect(setCalls).toEqual(expect.arrayContaining([
      { t: "AAPL", d: "2026-11-30", period: "mtd", adj: false },
      { t: "005930", d: "2026-11-30", period: "mtd", adj: false },
    ]));
    // 두 번째 요청은 서버 캐시 적중 — KIS 호출 0
    await GET(req("?tickers=AAPL,005930&period=mtd&basis=kstAccessDay"));
    expect(domHist).toHaveBeenCalledTimes(1);
    expect(ovsHist).toHaveBeenCalledTimes(1);
  });

  it("1일 새벽(미국 11/30 장 마감 전): 해외는 확정된 11/27 종가를 요청하고, 컷오프 뒤 11/30으로 바뀐다", async () => {
    vi.setSystemTime(new Date("2026-12-01T05:00:00+09:00"));
    const early = await (await GET(req("?tickers=AAPL&period=mtd&basis=kstAccessDay"))).json();
    expect(ovsHist.mock.calls[0][1]).toBe("2026-11-27");
    expect(early.AAPL.refDate).toBe("2026-11-27");
    vi.setSystemTime(new Date("2026-12-01T07:00:00+09:00"));
    const later = await (await GET(req("?tickers=AAPL&period=mtd&basis=kstAccessDay"))).json();
    expect(ovsHist.mock.calls[1][1]).toBe("2026-11-30");
    expect(later.AAPL.refDate).toBe("2026-11-30");
  });

  it("monthly(최근 1개월)는 그대로 — 시장과 비교가 쓰는 기간", async () => {
    await GET(req("?tickers=005930&period=monthly&basis=kstAccessDay"));
    expect(domHist.mock.calls[0][1]).toBe("2026-11-06"); // 11/8 일요일 → 금요일
  });
});
