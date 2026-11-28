// #382(5.186) 배당 라우트를 실제 finance-service 파서까지 돌린다 — KIS 원본 모양(fetch 목) → GET 응답.
// ① 빈도 중복 정리 전후 응답 diff 0(골든) ② KIS 호출 수 고정(추가 호출 0) ③ 국내 기준일 조회 모양의 연도 경계
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/cache-storage", () => ({ getCacheStorage: () => ({ getDividend: async () => null, setDividend: async () => {} }) }));
vi.mock("@/lib/finance/kis-token", () => ({ getKisAccessToken: async () => ({ token: "t" }) }));
vi.mock("@/server/api-guard", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/server/api-guard")>();
  return { ...mod, guardRequest: () => null, guardRateLimit: async () => null, withinUpstreamBudget: async () => true };
});

process.env.KIS_APP_KEY = "k";
process.env.KIS_APP_SECRET = "s";

// 국내: 예탁원 배당일정 — 조회 기간(F_DT 연도)은 기준일(record_date) 기준이라고 본다(5.186 qa-repro ③)
type Dom = { pay: string; rec: string; amt: number };
// 해외: 기간별권리 — 현지 기준일(acpl_bass_dt)
type Ovs = { bass: string; amt: number; pdno?: string };
const dom: Record<string, Dom[]> = {};
const ovs: Record<string, Ovs[]> = {};
let calls: string[] = [];

const ymd = (d: string) => d.replace(/-/g, "");
function kisFetch(url: string): Response {
  const u = new URL(url);
  calls.push(u.pathname.includes("ksdinfo") ? `dom:${u.searchParams.get("F_DT")}` : `ovs:${u.searchParams.get("PRDT_TYPE_CD")}:${u.searchParams.get("INQR_STRT_DT")}`);
  if (u.pathname.includes("ksdinfo")) {
    const key = `${u.searchParams.get("SHT_CD")}:${u.searchParams.get("F_DT")!.slice(0, 4)}`;
    const output1 = (dom[key] ?? []).map((r) => ({ record_date: ymd(r.rec), divi_pay_dt: r.pay.replace(/-/g, "/"), per_sto_divi_amt: String(r.amt), divi_kind: "현금" }));
    return new Response(JSON.stringify({ rt_cd: "0", msg1: "정상처리 되었습니다.", output1 }), { status: 200 });
  }
  const key = `${u.searchParams.get("PDNO")}:${u.searchParams.get("INQR_STRT_DT")!.slice(0, 4)}`;
  const isNas = u.searchParams.get("PRDT_TYPE_CD") === "512";
  const output = isNas ? (ovs[key] ?? []).map((r) => ({ pdno: r.pdno ?? u.searchParams.get("PDNO"), acpl_bass_dt: ymd(r.bass), alct_frcr_unpr: String(r.amt), crcy_cd: "USD" })) : [];
  return new Response(JSON.stringify({ rt_cd: "0", msg1: "정상처리 되었습니다.", output }), { status: 200 });
}

async function call(ticker: string, type: "domestic" | "foreign") {
  const { GET } = await import("../route");
  const p = GET(new NextRequest(`https://example.test/api/finance/dividend?ticker=${ticker}&type=${type}`));
  await vi.runAllTimersAsync();
  return (await (await p).json()).data as Array<{ payoutDate: string; amountPerShare: number; amountForeign?: number; frequency: string; isEstimated?: boolean }>;
}
const rows = (d: Awaited<ReturnType<typeof call>>) => d.map((p) => `${p.payoutDate} ${p.amountPerShare}${p.isEstimated ? " 추정" : ""} ${p.frequency}`);

function clock(iso: string) {
  vi.setSystemTime(new Date(iso));
}
beforeEach(() => {
  vi.useFakeTimers();
  clock("2026-11-28T03:00:00Z"); // KST 2026-11-28 12:00
  calls = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => kisFetch(url)));
  for (const k of Object.keys(dom)) delete dom[k];
  for (const k of Object.keys(ovs)) delete ovs[k];
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// 삼성전자형(12월 결산·분기) — 기준일 3/31·6/30·9/30·12/31, 지급 5·8·11·익년 4월
const SAMSUNG_2025: Dom[] = [
  { rec: "2025-03-31", pay: "2025-05-20", amt: 361 },
  { rec: "2025-06-30", pay: "2025-08-20", amt: 361 },
  { rec: "2025-09-30", pay: "2025-11-20", amt: 361 },
  { rec: "2025-12-31", pay: "2026-04-17", amt: 566 },
];
const SAMSUNG_2026: Dom[] = [
  { rec: "2026-09-30", pay: "2026-11-27", amt: 4601 },
  { rec: "2026-06-30", pay: "2026-08-28", amt: 374 },
  { rec: "2026-03-31", pay: "2026-05-29", amt: 372 },
];

describe("골든 — 파서 포함 응답(빈도 정리 전후 동일)", () => {
  it("해외 분기(AAPL형) — 512 시장 1회 + 연도 2회", async () => {
    ovs["AAPL:2026"] = ["2026-02-10", "2026-05-10", "2026-08-10", "2026-11-10"].map((bass) => ({ bass, amt: 0.26 }));
    ovs["AAPL:2025"] = ["2025-02-10", "2025-05-10", "2025-08-10", "2025-11-10"].map((bass) => ({ bass, amt: 0.25 }));
    const d = await call("AAPL", "foreign");
    expect(rows(d)).toEqual(["2026-02-10 0.26 quarterly", "2026-05-10 0.26 quarterly", "2026-08-10 0.26 quarterly", "2026-11-10 0.26 quarterly"]);
    expect(d.every((p) => p.amountForeign === 0.26)).toBe(true);
    expect(calls).toEqual(["ovs:512:20260101", "ovs:512:20250101"]);
  });
  it("해외 다른 종목 행(pdno 불일치)은 거른다, 12월 추정 1건", async () => {
    ovs["NVDA:2026"] = [{ bass: "2026-03-11", amt: 0.01 }, { bass: "2026-06-11", amt: 9, pdno: "AMD" }];
    ovs["NVDA:2025"] = ["2025-03-11", "2025-06-11", "2025-09-11", "2025-12-11"].map((bass) => ({ bass, amt: 0.01 }));
    expect(rows(await call("NVDA", "foreign"))).toEqual(["2026-03-11 0.01 quarterly", "2026-12-15 0.01 추정 quarterly"]);
  });
  it("국내 월배당(TIGER형) 7·9월 누락 → 12월만 추정", async () => {
    dom["360750:2026"] = [1, 2, 3, 4, 5, 6, 8, 10, 11].map((m) => ({ rec: `2026-${String(m).padStart(2, "0")}-01`, pay: `2026-${String(m).padStart(2, "0")}-03`, amt: 50 }));
    dom["360750:2025"] = Array.from({ length: 12 }, (_, i) => ({ rec: `2025-${String(i + 1).padStart(2, "0")}-01`, pay: `2025-${String(i + 1).padStart(2, "0")}-03`, amt: 45 }));
    const d = await call("360750", "domestic");
    expect(d.filter((p) => p.isEstimated).map((p) => p.payoutDate)).toEqual(["2026-12-15"]);
    expect(d.every((p) => p.frequency === "monthly")).toBe(true);
    expect(calls).toEqual(["dom:20260101", "dom:20250101"]);
  });
  it("작년 0건이면 재작년까지 3회(호출 수 고정)", async () => {
    dom["069500:2026"] = [{ rec: "2026-04-01", pay: "2026-04-30", amt: 120 }];
    dom["069500:2024"] = [{ rec: "2024-07-01", pay: "2024-07-30", amt: 110 }];
    const d = await call("069500", "domestic");
    expect(rows(d)).toEqual(["2026-04-30 120 quarterly"]); // 올해 4월+재작년 7월 gap 3 → 분기, 남은 후보 달 없음
    expect(calls).toEqual(["dom:20260101", "dom:20250101", "dom:20240101"]);
  });
});

describe("#382 국내 연도 경계 — 작년 기준일·올해 지급 합치기", () => {
  it("005930 2026: 확정 4건(4·5·8·11월), 빈도 quarterly 그대로(main과 같음), KIS 호출 2회(추가 0)", async () => {
    dom["005930:2026"] = SAMSUNG_2026;
    dom["005930:2025"] = SAMSUNG_2025;
    const d = await call("005930", "domestic");
    // 행 수·월로 판정(11월 주당은 운영값이 4,601이라 금액 가정 없이)
    expect(d.filter((p) => !p.isEstimated).map((p) => p.payoutDate.slice(5, 7)).sort()).toEqual(["04", "05", "08", "11"]);
    expect(d.filter((p) => p.isEstimated)).toEqual([]);
    expect(d.every((p) => p.frequency === "quarterly")).toBe(true);
    expect(rows(d)).toEqual(["2026-11-27 4601 quarterly", "2026-08-28 374 quarterly", "2026-05-29 372 quarterly", "2026-04-17 566 quarterly"]);
    expect(calls).toEqual(["dom:20260101", "dom:20250101"]);
  });

  it("두 조회에 같은 회차가 와도(지급일 필터 가설) 1번만", async () => {
    dom["005930:2026"] = [{ rec: "2025-12-31", pay: "2026-04-17", amt: 566 }, ...SAMSUNG_2026];
    dom["005930:2025"] = SAMSUNG_2025;
    const d = await call("005930", "domestic");
    expect(d.filter((p) => p.payoutDate === "2026-04-17")).toHaveLength(1);
    expect(d.filter((p) => !p.isEstimated)).toHaveLength(4);
  });

  it("올해 조회에 내년 지급 행이 와도 결과에서 뺀다(방어)", async () => {
    dom["005930:2026"] = [...SAMSUNG_2026, { rec: "2026-12-31", pay: "2027-04-16", amt: 500 }];
    dom["005930:2025"] = SAMSUNG_2025;
    const d = await call("005930", "domestic");
    expect(d.some((p) => !p.payoutDate.startsWith("2026-"))).toBe(false);
  });

  it("해외는 작년 조회분을 합치지 않는다(현지 기준일이 곧 연도)", async () => {
    ovs["AAPL:2026"] = [{ bass: "2026-02-10", amt: 0.26 }];
    ovs["AAPL:2025"] = [{ bass: "2025-11-10", amt: 0.25 }, { bass: "2025-08-10", amt: 0.25 }];
    const d = await call("AAPL", "foreign");
    expect(d.some((p) => p.payoutDate.startsWith("2025-"))).toBe(false);
  });

  describe("시계 2027-01-02 KST", () => {
    beforeEach(() => clock("2027-01-02T03:00:00Z"));
    it("기준일 모양: 작년(2026) 기준·올해 4월 지급 1회만, 2026 지급 행 0, 추정 0", async () => {
      dom["005930:2027"] = [];
      dom["005930:2026"] = [...SAMSUNG_2026, { rec: "2026-12-31", pay: "2027-04-16", amt: 500 }];
      const d = await call("005930", "domestic");
      expect(rows(d)).toEqual(["2027-04-16 500 annual"]);
      expect(calls).toEqual(["dom:20270101", "dom:20260101"]);
    });
    it("겹침 모양: 두 조회 모두 1·4월 회차 → 각 1회, 4월 추정은 확정과 겹치므로 버림, 빈도는 main과 같은 quarterly", async () => {
      const both: Dom[] = [
        { rec: "2026-12-15", pay: "2027-01-15", amt: 100 },
        { rec: "2026-12-31", pay: "2027-04-16", amt: 120 },
      ];
      dom["Q00001:2027"] = both;
      dom["Q00001:2026"] = [
        { rec: "2026-03-31", pay: "2026-04-15", amt: 90 },
        { rec: "2026-06-30", pay: "2026-07-15", amt: 90 },
        { rec: "2026-09-30", pay: "2026-10-15", amt: 90 },
        ...both,
      ];
      const d = await call("Q00001", "domestic");
      expect(d.filter((p) => p.payoutDate === "2027-01-15")).toHaveLength(1);
      expect(d.filter((p) => p.payoutDate.startsWith("2027-04"))).toEqual([expect.objectContaining({ payoutDate: "2027-04-16", amountPerShare: 120 })]);
      expect(d.filter((p) => p.isEstimated).map((p) => p.payoutDate)).toEqual(["2027-07-15", "2027-10-15"]);
      expect(d.every((p) => p.frequency === "quarterly" && p.payoutDate.startsWith("2027-"))).toBe(true);
    });
  });
});
