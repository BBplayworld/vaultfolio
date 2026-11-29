// #386(5.187) 국내 특별배당 표시 — 행·금액은 그대로 두고 직전 정기 회차 ×8 초과에 special:true. 합계에 포함, 최근 1주당·서버 예상은 정기 기준
// 픽스처 출처: 운영 실측 2026-11-29 11:4x KST, www.secretasset.xyz/api/finance/dividend?type=domestic (.memory/issues/5.187-386-dividend-outlier/qa-diag.md 1절)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { computeDividends, latestPerSharePayout, roundedAnnual } from "@/lib/finance/dividend-calc";
import { markDomesticSpecials, DOMESTIC_SPECIAL_RATIO } from "@/lib/finance/dividend-outlier";
import type { DividendPayoutResult } from "@/lib/finance/finance-service";
import type { Stock } from "@/types/asset";

type Raw = { payoutDate: string; amountPerShare: number; amountForeign?: number; currency?: string };
const kis: Record<string, Raw[]> = {};
const setDividend = vi.fn();

vi.mock("@/lib/cache-storage", () => ({ getCacheStorage: () => ({ getDividend: async () => null, setDividend: (...a: unknown[]) => setDividend(...a) }) }));
vi.mock("@/lib/finance/kis-token", () => ({ getKisAccessToken: async () => ({ token: "t" }) }));
vi.mock("@/server/api-guard", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/server/api-guard")>();
  return { ...mod, guardRequest: () => null, guardRateLimit: async () => null, withinUpstreamBudget: async () => true };
});
vi.mock("@/lib/finance/finance-service", () => ({
  fetchDividendDomestic: async (t: string, f: string) => (kis[`${t}:${f.slice(0, 4)}`] ?? []).map((r) => ({ ...r, currency: "KRW" })),
  fetchDividendOverseas: async (t: string, _e: string, f: string) => kis[`${t}:${f.slice(0, 4)}`] ?? [],
}));

process.env.KIS_APP_KEY = "k";
process.env.KIS_APP_SECRET = "s";

// 운영 실측 2026-11-29 — 응답 행 순서 그대로(모두 확정, isEstimated 없음)
const SK_2026: Raw[] = [
  { payoutDate: "2026-12-29", amountPerShare: 20000 },
  { payoutDate: "2026-09-30", amountPerShare: 375 },
  { payoutDate: "2026-06-30", amountPerShare: 375 },
  { payoutDate: "2026-04-24", amountPerShare: 1875 },
];
// 운영 실측 2026-11-29
const SAMSUNG_2026: Raw[] = [
  { payoutDate: "2026-11-27", amountPerShare: 4601 },
  { payoutDate: "2026-08-28", amountPerShare: 374 },
  { payoutDate: "2026-05-29", amountPerShare: 372 },
];

type Out = DividendPayoutResult;
async function call(ticker: string, type: "domestic" | "foreign" = "domestic"): Promise<{ data: Out[] }> {
  const { GET } = await import("../route");
  const p = GET(new NextRequest(`https://example.test/api/finance/dividend?ticker=${ticker}&type=${type}`));
  await vi.runAllTimersAsync();
  return (await p).json();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-29T02:40:00Z")); // KST 11-29 11:40
  for (const k of Object.keys(kis)) delete kis[k];
  setDividend.mockReset();
});
afterEach(() => vi.useRealTimers());

const sk = { id: "s1", ticker: "000660", name: "SK하이닉스", category: "domestic", currency: "KRW", quantity: 2, purchaseDate: "2026-06-24", averagePrice: 1, currentPrice: 1 } as Stock;

describe("운영 실측 응답 → 라우트", () => {
  it("000660: 행 4개·금액 그대로, 12-29 20,000만 special, 04-24 1,875(5배)는 정기", async () => {
    kis["000660:2026"] = SK_2026;
    const { data } = await call("000660");
    expect(data.map((d) => [d.payoutDate, d.amountPerShare, !!d.special])).toEqual([
      ["2026-12-29", 20000, true],
      ["2026-09-30", 375, false],
      ["2026-06-30", 375, false],
      ["2026-04-24", 1875, false],
    ]);
    // 서버 예상 추정 0건 — 특별 회차 금액으로 예상을 만들지 않는다
    expect(data.filter((d) => d.isEstimated)).toEqual([]);
    expect(setDividend).toHaveBeenCalledWith("000660-domestic-v15", data, undefined);
  });
  it("005930: 11-27 4,601만 special, 05·08월 정기 유지", async () => {
    kis["005930:2026"] = SAMSUNG_2026;
    const { data } = await call("005930");
    expect(data.filter((d) => d.special).map((d) => [d.payoutDate, d.amountPerShare])).toEqual([["2026-11-27", 4601]]);
    expect(data).toHaveLength(3);
  });
  it("작년 중앙값 375가 기준일 때도 04월 1,875(5배)는 정기", async () => {
    kis["000660:2026"] = SK_2026;
    kis["000660:2025"] = [375, 375, 375, 375].map((a, i) => ({ payoutDate: `2025-${String(i * 3 + 3).padStart(2, "0")}-30`, amountPerShare: a }));
    const { data } = await call("000660");
    expect(data.find((d) => d.payoutDate === "2026-04-24")?.special).toBeUndefined();
    expect(data.find((d) => d.payoutDate === "2026-12-29")?.special).toBe(true);
  });
  it("해외 경로는 special을 붙이지 않는다", async () => {
    kis["AAPL:2026"] = [{ payoutDate: "2026-02-10", amountPerShare: 0.25, amountForeign: 0.25, currency: "USD" }, { payoutDate: "2026-05-10", amountPerShare: 3, amountForeign: 3, currency: "USD" }];
    kis["AAPL:2025"] = [{ payoutDate: "2025-02-10", amountPerShare: 0.24, amountForeign: 0.24, currency: "USD" }];
    const { data } = await call("AAPL", "foreign");
    expect(data.some((d) => "special" in d)).toBe(false);
  });
});

describe("화면 계산 — SK하이닉스 2주(매수 06-24)", () => {
  const marked = markDomesticSpecials(SK_2026.map((r) => ({ ...r, currency: "KRW" })), []);
  it("올해 합계 41,500(특별 포함, 운영과 같은 숫자)·지급 1,500", () => {
    const d = computeDividends([{ stock: sk, payouts: marked }], [], 1400, "2026-11-29").byStock.get("000660:domestic")!;
    expect(Math.round(d.paid)).toBe(1500);
    expect(Math.round(d.paid + d.expected)).toBe(41500);
  });
  it.each(["2026-11-29", "2026-12-01", "2026-12-30"])("%s: 최근 1주당 375(특별 20,000 아님)", (today) => {
    expect(latestPerSharePayout(marked, today)!.amountPerShare).toBe(375);
  });
  it("12-30에는 41,500 전부 지급", () => {
    expect(roundedAnnual(computeDividends([{ stock: sk, payouts: marked }], [], 1400, "2026-12-30")).paid).toBe(41500);
  });
});

describe("markDomesticSpecials 규칙", () => {
  const r = (d: string, a: number, isEstimated?: boolean): DividendPayoutResult => ({ payoutDate: d, amountPerShare: a, ...(isEstimated ? { isEstimated } : {}) });
  it("배수는 8 — 정확히 8배는 정기, 넘으면 특별", () => {
    expect(DOMESTIC_SPECIAL_RATIO).toBe(8);
    expect(markDomesticSpecials([r("2026-03-01", 100), r("2026-06-01", 800)], []).map((x) => !!x.special)).toEqual([false, false]);
    expect(markDomesticSpecials([r("2026-03-01", 100), r("2026-06-01", 801)], []).map((x) => !!x.special)).toEqual([false, true]);
  });
  it("특별 회차는 다음 기준이 아니다(뒤 정기 회차가 특별로 오판되지 않음, 연속 특별도 직전 정기 기준)", () => {
    const out = markDomesticSpecials([r("2026-03-01", 100), r("2026-06-01", 5000), r("2026-07-01", 5000), r("2026-09-01", 110)], []);
    expect(out.map((x) => !!x.special)).toEqual([false, true, true, false]);
  });
  it("005930 2021형 특별(작년 361 대비 1,932 ≈ 5.4배)은 정기로 남는다", () => {
    expect(markDomesticSpecials([r("2021-04-20", 1932)], [r("2020-05-20", 361), r("2020-08-20", 361), r("2020-11-20", 361)])[0].special).toBeUndefined();
  });
  it("기준 없음(작년 0건·첫 회차)이면 판정하지 않는다, 추정 행은 판정 안 함", () => {
    expect(markDomesticSpecials([r("2026-12-29", 20000)], [])[0].special).toBeUndefined();
    expect(markDomesticSpecials([r("2026-03-01", 100), r("2026-12-15", 5000, true)], [])[1].special).toBeUndefined();
  });
});
