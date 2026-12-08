// 5.256 #565 profit 라우트 asof — 임의 날짜 이하 마지막 종가. 받는 값은 종목코드·날짜·basis뿐, 기존 period 경로는 그대로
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
  // 국내: 주말·휴장(2026-12-31)은 직전 거래일로 롤백
  domHist.mockReset().mockImplementation(async (_t: string, d: string) => ({ date: d === "2026-12-31" ? "2026-12-30" : d === "2026-10-31" ? "2026-10-30" : d, price: 53000 }));
  ovsHist.mockReset().mockImplementation(async (_t: string, d: string, ..._rest: unknown[]) => ({ date: d === "2026-10-31" ? "2026-10-30" : d, price: _rest[4] && d.startsWith("2025") ? 95 : 190 })); // 2025년 종가만 수정주가가 절반(이후 2:1 분할)
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-08T12:00:00+09:00"));
});
afterEach(() => { vi.useRealTimers(); });

describe("profit 라우트 asof — 날짜 인자 검증", () => {
  it.each([
    ["date 없음", "?tickers=AAPL&period=asof"],
    ["형식 다름", "?tickers=AAPL&period=asof&date=20261201"],
    ["없는 날짜", "?tickers=AAPL&period=asof&date=2026-02-30"],
    ["내일", "?tickers=AAPL&period=asof&date=2026-12-09"],
    ["허용 범위(1100일) 밖", "?tickers=AAPL&period=asof&date=2023-01-01"],
    ["주입 시도", "?tickers=AAPL&period=asof&date=2026-12-01%3Afoo"],
  ])("%s → 400, 외부 호출 0", async (_n, qs) => {
    expect((await GET(req(qs))).status).toBe(400);
    expect(domHist).not.toHaveBeenCalled();
    expect(ovsHist).not.toHaveBeenCalled();
  });

  it("기존 6개 기간은 date 없이 그대로 200(구 클라이언트 하위호환), date가 붙어도 무시", async () => {
    for (const p of ["daily", "weekly", "monthly", "yearly", "ytd", "mtd"]) {
      expect((await GET(req(`?tickers=005930&period=${p}`))).status).toBe(200);
    }
    domHist.mockClear();
    await GET(req("?tickers=000660&period=mtd&date=2020-01-01&basis=kstAccessDay"));
    expect(domHist.mock.calls[0][1]).toBe("2026-11-30"); // mtd 기준일 그대로
  });
});

describe("profit 라우트 asof — 그 날짜 이하 마지막 종가", () => {
  it("창 시작일(12/1) 종가: 국내 12/1, 해외는 전날(11/30) — 전체 탭 12/1 기록에 든 미국 종가(R1)", async () => {
    const body = await (await GET(req("?tickers=AAPL,005930&period=asof&date=2026-12-01&basis=kstAccessDay"))).json();
    expect(body).toEqual({ AAPL: { refPrice: 190, refDate: "2026-11-30" }, "005930": { refPrice: 53000, refDate: "2026-12-01" } });
    expect(domHist.mock.calls[0][1]).toBe("2026-12-01");
    expect(ovsHist.mock.calls.every((c) => c[1] === "2026-11-30")).toBe(true);
    // 요청일 색인·종가는 asof 기간으로 저장(TTL 다음 자정)
    expect(setCalls).toEqual(expect.arrayContaining([{ t: "005930", d: "2026-12-01", period: "asof", adj: false }]));
    // 두 번째 요청은 서버 캐시 적중 — KIS 호출 0
    const calls = domHist.mock.calls.length + ovsHist.mock.calls.length;
    await GET(req("?tickers=AAPL,005930&period=asof&date=2026-12-01&basis=kstAccessDay"));
    expect(domHist.mock.calls.length + ovsHist.mock.calls.length).toBe(calls);
  });

  it("휴장·주말이면 그 이전 마지막 거래일 종가(10/31 토 → 10/30, 12/31 국내 휴장 → 12/30·해외는 전날 12/30)", async () => {
    const oct = await (await GET(req("?tickers=AAPL,005930&period=asof&date=2026-10-31&basis=kstAccessDay"))).json();
    expect(oct.AAPL.refDate).toBe("2026-10-30");
    expect(oct["005930"].refDate).toBe("2026-10-30");
    vi.setSystemTime(new Date("2027-01-05T12:00:00+09:00"));
    const dec = await (await GET(req("?tickers=AAPL,005930&period=asof&date=2026-12-31&basis=kstAccessDay"))).json();
    expect(dec["005930"].refDate).toBe("2026-12-30");
    expect(dec.AAPL.refDate).toBe("2026-12-30");
  });

  it("해외는 미수정·수정 종가를 함께 받아 분할 수준일 때만 수정주가(ytd와 같은 판정) — 연 시작 종가가 액면분할에 틀어지지 않게", async () => {
    const body = await (await GET(req("?tickers=AAPL&period=asof&date=2025-12-31&basis=kstAccessDay"))).json();
    expect(ovsHist).toHaveBeenCalledTimes(2);
    expect(body.AAPL).toEqual({ refPrice: 95, refDate: "2025-12-30" }); // raw 190 · adj 95 → 2:1 분할로 보고 adj
  });

  it("요청일의 장이 아직 안 끝났으면 확정된 최근 종가일로 당긴다: 오늘(12/8) 요청, 새벽 5시 → 해외 12/4, 컷오프 뒤 12/7. 어제(12/7) 요청은 컷오프와 무관하게 12/4", async () => {
    vi.setSystemTime(new Date("2026-12-08T05:00:00+09:00"));
    await GET(req("?tickers=AAPL,005930&period=asof&date=2026-12-07&basis=kstAccessDay"));
    expect(ovsHist.mock.calls[0][1]).toBe("2026-12-04");
    expect(domHist.mock.calls[0][1]).toBe("2026-12-07"); // 국내 12/7 종가는 확정
    ovsHist.mockClear(); domHist.mockClear();
    // 같은 거래일 맞춤이어도 asof 국내는 기록 규칙 그대로(해외 확정일로 당기지 않는다 — qa 증분 결함)
    await GET(req("?tickers=000660&period=asof&date=2026-12-07&basis=sameBusinessDay"));
    expect(domHist.mock.calls[0][1]).toBe("2026-12-07");
    vi.setSystemTime(new Date("2026-12-08T07:00:00+09:00"));
    await GET(req("?tickers=NVDA&period=asof&date=2026-12-07&basis=kstAccessDay"));
    expect(ovsHist.mock.calls[0][1]).toBe("2026-12-04"); // 12/7 기록의 미국 종가 = 12/4(금)
    ovsHist.mockClear();
    await GET(req("?tickers=TSLA&period=asof&date=2026-12-08&basis=kstAccessDay"));
    expect(ovsHist.mock.calls[0][1]).toBe("2026-12-07");
    vi.setSystemTime(new Date("2026-12-08T05:30:00+09:00"));
    ovsHist.mockClear();
    await GET(req("?tickers=MSFT&period=asof&date=2026-12-08&basis=kstAccessDay"));
    expect(ovsHist.mock.calls[0][1]).toBe("2026-12-04");
  });

  it("오늘 날짜 요청: 국내 장 마감(16:00) 전에는 어제 종가", async () => {
    await GET(req("?tickers=005930&period=asof&date=2026-12-08&basis=kstAccessDay"));
    expect(domHist.mock.calls[0][1]).toBe("2026-12-07");
  });

  it("라우트가 읽는 질의 인자는 tickers·period·basis·date뿐이다(수량·금액 인자 없음)", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/app/api/finance/profit/route.ts", "utf8");
    const keys = [...src.matchAll(/searchParams\.get\("([a-zA-Z]+)"\)/g)].map((m) => m[1]).sort();
    expect([...new Set(keys)]).toEqual(["basis", "date", "period", "tickers"]);
  });
});
