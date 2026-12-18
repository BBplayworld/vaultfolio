// #382(5.267) 국내 배당 연도 경계 — preview rawShape 실측(2026-12-18)을 픽스처로 쓴다. KIS는 기준일(record_date) 연도 범위로 조회하므로
// 작년 기준일 결산(005930 기준일 2025-12-31, 지급 2026-04-17)은 작년 조회에만 온다. 작년 조회분 중 지급일이 올해인 행을 합치고, 빈도·추정은 합치기 전 행으로 그대로.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { dropEstimatesInConfirmedMonths, mergeDomesticYearPayouts } from "@/lib/finance/dividend-year";
import type { DividendPayoutResult } from "@/lib/finance/finance-service";

const setDividend = vi.fn(async () => {});
vi.mock("@/lib/cache-storage", () => ({ getCacheStorage: () => ({ getDividend: async () => null, setDividend }) }));
vi.mock("@/lib/finance/kis-token", () => ({ getKisAccessToken: async () => ({ token: "t" }) }));
vi.mock("@/server/api-guard", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/server/api-guard")>();
  return { ...mod, guardRequest: () => null, guardRateLimit: async () => null, withinUpstreamBudget: async () => true };
});
process.env.KIS_APP_KEY = "k";
process.env.KIS_APP_SECRET = "s";

type Raw = [record: string, pay: string, amt: string];
// rawShape 스냅샷(2026-12-18, PR #594 preview)
const RAW: Record<string, Raw[]> = {
  "005930:2026": [["20261231", "", "0"], ["20260930", "2026/11/27", "4601"], ["20260630", "2026/08/28", "374"], ["20260331", "2026/05/29", "372"]],
  "005930:2025": [["20251231", "2026/04/17", "566"], ["20250930", "2025/11/19", "370"], ["20250630", "2025/08/20", "367"], ["20250331", "2025/05/20", "365"]],
  "000660:2026": [["20261231", "", "0"], ["20261130", "2026/12/30", "20000"], ["20260831", "2026/09/30", "375"], ["20260531", "2026/06/30", "375"], ["20260228", "2026/04/24", "1875"]],
  "000660:2025": [["20251231", "", "0"], ["20251130", "2025/12/30", "375"], ["20250831", "2025/09/30", "375"], ["20250531", "2025/06/27", "375"], ["20250228", "2025/04/25", "1304"]],
};
let calls: string[] = [];
function kisFetch(url: string): Response {
  const u = new URL(url);
  calls.push(u.searchParams.get("F_DT")!);
  const key = `${u.searchParams.get("SHT_CD")}:${u.searchParams.get("F_DT")!.slice(0, 4)}`;
  const output1 = (RAW[key] ?? []).map(([rec, pay, amt]) => ({ record_date: rec, divi_pay_dt: pay, per_sto_divi_amt: amt, divi_kind: "현금" }));
  return new Response(JSON.stringify({ rt_cd: "0", msg1: "정상처리 되었습니다.", output1 }), { status: 200 });
}
async function call(ticker: string) {
  const { GET } = await import("../route");
  const p = GET(new NextRequest(`https://example.test/api/finance/dividend?ticker=${ticker}&type=domestic`));
  await vi.runAllTimersAsync();
  return (await (await p).json()).data as DividendPayoutResult[];
}
const key = (d: DividendPayoutResult[]) => d.map((p) => `${p.payoutDate} ${p.amountPerShare}${p.isEstimated ? " 추정" : ""}${p.special ? " 특별" : ""} ${p.frequency}`);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-18T03:00:00Z")); // rawShape 수집일 KST 2026-12-18
  calls = [];
  setDividend.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string) => kisFetch(url)));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("rawShape 픽스처 → 라우트", () => {
  it("005930: 작년 기준일 결산 4/17(566원)이 포함돼 4건(4·5·8·11월), 11/27은 특별, 빈도는 quarterly 그대로", async () => {
    const d = await call("005930");
    expect(key(d)).toEqual(["2026-11-27 4601 특별 quarterly", "2026-08-28 374 quarterly", "2026-05-29 372 quarterly", "2026-04-17 566 quarterly"]);
    expect(d.some((p) => p.isEstimated)).toBe(false); // 12월 지급분은 기준일 12/31 미확정(0원)이라 행 없음·추정도 없음(기존과 같음)
  });
  it("000660 회귀: 4월(기준일 2월) 포함 4건, 20,000원만 특별 — 응답이 합치기 전과 같다", async () => {
    const d = await call("000660");
    expect(key(d)).toEqual(["2026-12-30 20000 특별 quarterly", "2026-09-30 375 quarterly", "2026-06-30 375 quarterly", "2026-04-24 1875 quarterly"]);
  });
  it("KIS 호출 수 불변(올해·작년 2회), 캐시 키 v16", async () => {
    await call("005930");
    expect(calls).toEqual(["20260101", "20250101"]);
    expect(setDividend).toHaveBeenCalledWith("005930-domestic-v16", expect.any(Array), undefined);
  });
  it("연초 경계(2027-01-02): 올해(2027) 조회분이 없어도 2026 지급 행이 2027 목록에 섞이지 않는다, 작년 기준일 결산의 2027 지급분만 합친다", async () => {
    vi.setSystemTime(new Date("2027-01-02T03:00:00Z"));
    RAW["005930:2027"] = [];
    RAW["005930:2026"] = [["20261231", "2027/04/16", "570"], ["20260930", "2026/11/27", "361"], ["20260630", "2026/08/28", "361"], ["20260331", "2026/05/29", "361"]];
    const d = await call("005930");
    expect(d.map((p) => p.payoutDate)).toEqual(["2027-04-16"]);
    expect(d.every((p) => p.payoutDate.startsWith("2027-"))).toBe(true);
  });
});

describe("mergeDomesticYearPayouts / dropEstimatesInConfirmedMonths", () => {
  const r = (payoutDate: string, amountPerShare: number, extra: Partial<DividendPayoutResult> = {}): DividendPayoutResult => ({ payoutDate, amountPerShare, currency: "KRW", ...extra });
  it("작년 조회분 중 지급일이 올해인 행만 더한다", () => {
    expect(mergeDomesticYearPayouts([r("2026-05-29", 372)], [r("2026-04-17", 566), r("2025-11-19", 370)], 2026).map((p) => p.payoutDate)).toEqual(["2026-05-29", "2026-04-17"]);
  });
  it("같은 지급일·같은 주당 금액 중복은 1건, 같은 날 다른 금액은 둘 다 유지", () => {
    expect(mergeDomesticYearPayouts([r("2026-04-17", 566)], [r("2026-04-17", 566)], 2026)).toHaveLength(1);
    expect(mergeDomesticYearPayouts([r("2026-04-17", 566)], [r("2026-04-17", 100)], 2026)).toHaveLength(2);
  });
  it("올해 조회분에 섞인 내년 지급 행은 뺀다(연말 경계)", () => {
    expect(mergeDomesticYearPayouts([r("2026-12-30", 375), r("2027-04-16", 570)], [], 2026).map((p) => p.payoutDate)).toEqual(["2026-12-30"]);
  });
  it("추정 행·입력은 바꾸지 않는다", () => {
    const a = [r("2026-05-29", 372), r("2026-06-15", 372, { isEstimated: true })];
    const copy = JSON.stringify(a);
    expect(mergeDomesticYearPayouts(a, [], 2026)).toHaveLength(1);
    expect(JSON.stringify(a)).toBe(copy);
  });
  it("확정 행이 있는 달의 추정은 버린다", () => {
    const est = [r("2026-04-15", 566, { isEstimated: true }), r("2026-12-15", 566, { isEstimated: true })];
    expect(dropEstimatesInConfirmedMonths([r("2026-04-17", 566)], est).map((p) => p.payoutDate)).toEqual(["2026-12-15"]);
  });
});
