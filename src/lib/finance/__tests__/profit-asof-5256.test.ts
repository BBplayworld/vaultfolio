// 5.256 #565 — 주식 탭 기간 창 조회(asof)·닫힌 창 계산·연 탭 끝 값 +680,000원 재현.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ASOF_MAX_DAYS, computePeriodStockValues, fetchProfitRef, getAsofRefDate, getDailyClosingRefDates, getProfitCacheKey, getProfitCacheToken, indexTxsByStock,
  isAsofDateAllowed, readCompleteProfitCache,
} from "../profit-utils";
import { prunePeriodProfitCache } from "../profit-cache-cleanup";
import { resolveRefDates } from "../profit-dates";
import { secondsUntilNextRefBoundary } from "@/lib/cache-storage";
import { STORAGE_KEY_PREFIXES } from "@/lib/local-storage";
import { materializeDemo } from "@/lib/preview/demo-payload";
import type { AssetData, Stock, Transaction } from "@/types/asset";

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

describe("asof 날짜 검증 — 서버·화면 공용", () => {
  it("실제 날짜·오늘 이하·허용 범위 안만 통과", () => {
    at("2026-12-08T12:00:00");
    expect(isAsofDateAllowed("2026-12-08")).toBe(true);
    expect(isAsofDateAllowed("2025-12-31")).toBe(true);
    expect(isAsofDateAllowed("2024-12-31")).toBe(true); // 전전년 말(1월 초 연 결산·건너뛴 해)
    expect(isAsofDateAllowed("2026-12-09")).toBe(false);
    expect(isAsofDateAllowed("2026-02-30")).toBe(false);
    expect(isAsofDateAllowed("2026-12-1")).toBe(false);
    expect(isAsofDateAllowed("2026-12-01:x")).toBe(false);
    expect(isAsofDateAllowed(null)).toBe(false);
    expect(isAsofDateAllowed(undefined)).toBe(false);
    const edge = new Date(Date.parse("2026-12-08T00:00:00Z") - ASOF_MAX_DAYS * 86_400_000).toISOString().slice(0, 10);
    expect(isAsofDateAllowed(edge)).toBe(true);
    expect(isAsofDateAllowed(new Date(Date.parse(`${edge}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10))).toBe(false);
  });
});

describe("asof 실제 조회일 — 국내 min(요청일, 국내 확정일) · 해외 min(요청일 전날, 미국 확정일), basis 무관", () => {
  it("지난 날짜: 국내는 그대로, 해외는 전날(주말이면 금요일) — basis와 무관", () => {
    at("2026-12-08T12:00:00");
    for (const basis of ["sameBusinessDay", "kstAccessDay"] as const) {
      expect(resolveRefDates("asof", basis, "2026-12-01")).toEqual({ kr: { refDate: "2026-12-01", refHoliday: false }, us: { refDate: "2026-11-30", refHoliday: false } });
      expect(resolveRefDates("asof", basis, "2025-12-31").kr.refDate).toBe("2025-12-31");
      expect(resolveRefDates("asof", basis, "2025-12-31").us.refDate).toBe("2025-12-30");
    }
  });
  // CEO 기대값(시계 12/8 화 10:00): 요청일 → 조회일. 국내 주말(11/28 토)은 금요일로, 휴장(2025-12-31)은 서버가 그 이하 종가로 내린다(12/30)
  it.each([
    ["일", "2026-12-07", "2026-12-07", "2026-12-04"],
    ["주", "2026-12-01", "2026-12-01", "2026-11-30"],
    ["월 시작", "2026-10-28", "2026-10-28", "2026-10-27"],
    ["월 끝", "2026-11-28", "2026-11-27", "2026-11-27"],
    ["연", "2025-12-31", "2025-12-31", "2025-12-30"],
  ])("R1 기대값 %s 창 %s → 국내 %s · 해외 %s", (_n, d, kr, us) => {
    at("2026-12-08T10:00:00");
    for (const basis of ["sameBusinessDay", "kstAccessDay"] as const) {
      expect(getAsofRefDate(d, "domestic", basis)).toBe(kr);
      expect(getAsofRefDate(d, "foreign", basis)).toBe(us);
    }
  });
  it("R1 기대값 토요일(12/12 10:00) 일 창 12/11 → 국내 12/11 · 해외 12/10", () => {
    at("2026-12-12T10:00:00");
    expect(getAsofRefDate("2026-12-11", "domestic")).toBe("2026-12-11");
    expect(getAsofRefDate("2026-12-11", "foreign")).toBe("2026-12-10");
  });
  // qa 증분 결함 표 — 해외 컷오프 전 새벽에도 국내 시작 종가일은 d일 기록의 국내 종가일
  it.each([
    ["12/8 03:00", "2026-12-08T03:00:00", "2026-12-07", "2026-12-07"],
    ["12/8 06:30", "2026-12-08T06:30:00", "2026-12-07", "2026-12-07"],
    ["12/7(월) 03:00", "2026-12-07T03:00:00", "2026-12-06", "2026-12-04"],
    ["12/14(월) 03:00", "2026-12-14T03:00:00", "2026-12-13", "2026-12-11"],
    ["7/14 05:00(DST)", "2026-07-14T05:00:00", "2026-07-13", "2026-07-13"],
  ])("qa 표 %s: d=%s(3번째) → 국내 %s(4번째)", (_n, kst, d, kr) => {
    at(kst);
    for (const basis of ["sameBusinessDay", "kstAccessDay"] as const) expect(getAsofRefDate(d, "domestic", basis)).toBe(kr);
    expect(getAsofRefDate(d, "domestic")).toBe(kr);
  });
  // 국내도 같은 방식: d일 기록의 국내 종가일(getDailyClosingRefDates("domestic")) == asof 국내 조회일, 두 basis 모두
  describe("기록이 쓰는 국내 종가일 == asof 국내 조회일", () => {
    const cases: [string, string][] = [
      ["화 03:00(해외 컷오프 전)", "2026-12-08T03:00:00"],
      ["화 06:30(해외 컷오프 전)", "2026-12-08T06:30:00"],
      ["화 07:00(해외 컷오프 뒤)", "2026-12-08T07:00:00"],
      ["화 15:59(국내 마감 전)", "2026-12-08T15:59:00"],
      ["화 16:00(국내 마감 뒤)", "2026-12-08T16:00:00"],
      ["월 03:00", "2026-12-07T03:00:00"],
      ["월 10:00", "2026-12-07T10:00:00"],
      ["월 17:00", "2026-12-14T17:00:00"],
      ["금 23:30", "2026-12-11T23:30:00"],
      ["토 05:00", "2026-12-12T05:00:00"],
      ["토 17:00", "2026-12-12T17:00:00"],
      ["일 10:00", "2026-12-13T10:00:00"],
      ["DST 화 05:00", "2026-07-14T05:00:00"],
      ["DST 화 16:30", "2026-07-14T16:30:00"],
      ["DST 월 03:00", "2026-07-13T03:00:00"],
      ["연말 12/31 17:00", "2026-12-31T17:00:00"],
      ["1/1 10:00", "2027-01-01T10:00:00"],
    ];
    it.each(cases)("%s — 그 시각에 저장되는 기록과 같다", (_n, kst) => {
      at(kst);
      const d = kst.slice(0, 10);
      const recorded = getDailyClosingRefDates("domestic").refDate;
      for (const basis of ["sameBusinessDay", "kstAccessDay"] as const) expect(getAsofRefDate(d, "domestic", basis)).toBe(recorded);
    });
    it.each(cases)("%s — 그날 마지막 기록(23:59)과 다음 날 새벽·며칠 뒤 조회가 같다", (_n, kst) => {
      const d = kst.slice(0, 10);
      at(`${d}T23:59:00`);
      const finalRecorded = getDailyClosingRefDates("domestic").refDate;
      // 다음 날 03:00·06:30(해외 컷오프 전), 그 뒤 1·2·7·40일
      const base = new Date(`${d}T00:00:00+09:00`).getTime();
      for (const offsetH of [27, 30.5, 34, 58, 7 * 24 + 10, 40 * 24 + 10]) {
        vi.setSystemTime(new Date(base + offsetH * 3_600_000));
        for (const basis of ["sameBusinessDay", "kstAccessDay"] as const) expect(getAsofRefDate(d, "domestic", basis)).toBe(finalRecorded);
      }
    });
  });
  // 전체 탭 d일 기록은 saveSnapshots가 getDailyClosingRefDates("foreign")로 저장한다 — 같은 KST 날짜에서 기록이 쓰는 해외 종가일과 asof 조회일이 같아야 한다
  describe("기록이 쓰는 해외 종가일 == asof 해외 조회일", () => {
    const cases: [string, string][] = [
      ["STD 컷오프 전(화 06:59)", "2026-12-08T06:59:00"],
      ["STD 컷오프 뒤(화 07:00)", "2026-12-08T07:00:00"],
      ["DST 컷오프 전(화 05:59)", "2026-07-14T05:59:00"],
      ["DST 컷오프 뒤(화 06:00)", "2026-07-14T06:00:00"],
      ["DST 06:30(STD였다면 컷오프 전)", "2026-07-14T06:30:00"],
      ["월요일 새벽", "2026-12-07T03:00:00"],
      ["월요일 낮", "2026-12-07T10:00:00"],
      ["토요일 새벽", "2026-12-12T05:00:00"],
      ["토요일 낮", "2026-12-12T10:00:00"],
      ["일요일 낮", "2026-12-13T10:00:00"],
      ["추수감사절 다음 날(11/27 금)", "2026-11-27T10:00:00"],
      ["추수감사절 당일 KST(11/26 목)", "2026-11-26T10:00:00"],
      ["성탄절 다음 날(12/26 토)", "2026-12-26T10:00:00"],
      ["성탄절 당일 KST(12/25 금)", "2026-12-25T23:30:00"],
      ["새해 다음 날(1/2 토)", "2027-01-02T10:00:00"],
      ["새해 첫날(1/1 금) 새벽", "2027-01-01T05:00:00"],
      ["새해 첫날(1/1 금) 낮", "2027-01-01T10:00:00"],
      // qa 재점검 결함: 일·월요일 해외 컷오프 전(KST 어제가 주말)
      ["일요일 03:00(STD)", "2026-11-22T03:00:00"],
      ["월요일 03:00(STD)", "2026-11-23T03:00:00"],
      ["일요일 05:00(DST)", "2026-07-12T05:00:00"],
      ["월요일 05:00(DST)", "2026-07-13T05:00:00"],
      ["토요일 03:00(금요일 미국 장 진행 중)", "2026-11-21T03:00:00"],
    ];
    // d가 토·일이고 지금이 일·월 컷오프 전: 그날 마지막 기록(금요일 종가)과 같아야 한다 — 목요일로 당겨지면 안 된다
    it.each([
      ["일 03:00, d=토", "2026-11-22T03:00:00", "2026-11-21", "2026-11-20"],
      ["월 03:00, d=일", "2026-11-23T03:00:00", "2026-11-22", "2026-11-20"],
      ["월 03:00, d=토", "2026-11-23T03:00:00", "2026-11-21", "2026-11-20"],
      ["DST 일 05:00, d=토", "2026-07-12T05:00:00", "2026-07-11", "2026-07-10"],
      ["DST 월 05:00, d=일", "2026-07-13T05:00:00", "2026-07-12", "2026-07-10"],
      ["토 03:00, d=금(평일은 종전대로 목)", "2026-11-21T03:00:00", "2026-11-20", "2026-11-19"],
    ])("%s → 해외 %s(4번째)", (_n, kst, d, us) => {
      at(`${d}T23:59:00`);
      expect(getDailyClosingRefDates("foreign").refDate).toBe(us); // 그날 마지막 기록
      at(kst);
      for (const basis of ["sameBusinessDay", "kstAccessDay"] as const) expect(getAsofRefDate(d, "foreign", basis)).toBe(us);
    });
    it.each(cases)("%s — 그 시각에 저장되는 기록과 같다", (_n, kst) => {
      at(kst);
      const d = kst.slice(0, 10);
      const recorded = getDailyClosingRefDates("foreign").refDate;
      for (const basis of ["sameBusinessDay", "kstAccessDay"] as const) expect(getAsofRefDate(d, "foreign", basis)).toBe(recorded);
    });
    it.each(cases)("%s — 그날 마지막 기록(23:59)과 며칠 뒤 조회가 같다", (_n, kst) => {
      const d = kst.slice(0, 10);
      at(`${d}T23:59:00`);
      const finalRecorded = getDailyClosingRefDates("foreign").refDate;
      for (const later of [1, 2, 7, 40]) {
        vi.setSystemTime(new Date(new Date(`${d}T10:00:00+09:00`).getTime() + later * 86_400_000));
        for (const basis of ["sameBusinessDay", "kstAccessDay"] as const) expect(getAsofRefDate(d, "foreign", basis)).toBe(finalRecorded);
      }
    });
  });
  it("어제 요청 + 해외 컷오프 전: 해외는 확정된 직전 거래일, 국내는 날짜 맞춤 설정과 무관하게 어제(qa 증분 결함)", () => {
    at("2026-12-08T05:00:00"); // 화 새벽 — 미국 12/7 장 진행 중
    expect(getAsofRefDate("2026-12-07", "foreign")).toBe("2026-12-04");
    expect(getAsofRefDate("2026-12-07", "domestic")).toBe("2026-12-07");
    expect(getAsofRefDate("2026-12-07", "domestic", "sameBusinessDay")).toBe("2026-12-07"); // 12/7 기록의 국내 종가 = 12/7
    at("2026-12-08T07:00:00");
    expect(getAsofRefDate("2026-12-07", "foreign")).toBe("2026-12-04"); // 12/7 기록의 미국 종가 = 12/4(금). 컷오프와 무관
    // 오늘(12/8) 요청은 컷오프 전 12/4 → 뒤 12/7
    expect(getAsofRefDate("2026-12-08", "foreign")).toBe("2026-12-07");
    at("2026-12-08T06:59:00");
    expect(getAsofRefDate("2026-12-08", "foreign")).toBe("2026-12-04");
  });
  it("오늘 요청: 국내 16:00 전 어제, 뒤 오늘", () => {
    at("2026-12-08T15:59:00");
    expect(getAsofRefDate("2026-12-08", "domestic")).toBe("2026-12-07");
    at("2026-12-08T16:00:00");
    expect(getAsofRefDate("2026-12-08", "domestic")).toBe("2026-12-08");
  });
});

// 재발 방지 스윕(qa 재점검 방식) — 개별 시각 표에 없는 시간대까지 30분 간격으로 훑는다.
// (a) 지금 저장되는 기록의 종가일 == d=오늘 조회일, (b) 어제 23:59 기록의 종가일 == 지금 d=어제 조회일
describe("기록 종가일 == asof 조회일 스윕(국내·해외 × 두 basis × 30분 간격)", () => {
  const DAYS = 50;
  const STEP_MIN = 30;
  const spans: [string, string][] = [
    ["평상시 STD(11/20~, 추수감사절·주말)", "2026-11-20"],
    ["DST(7/1~, 독립기념일·주말)", "2026-07-01"],
    ["연말연초(12/25~, 성탄·1/1)", "2026-12-25"],
    ["DST 전환(3/1~, 3/8 시작)", "2026-03-01"],
    ["DST 전환(10/20~, 11/1 끝)", "2026-10-20"],
  ];
  const kstYmd = (ms: number) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
  it.each(spans)("%s — 불일치 0", (_n, start) => {
    const startMs = new Date(`${start}T00:00:00+09:00`).getTime();
    const mismatches: string[] = [];
    let checks = 0;
    let weekendDawn = 0;
    for (const market of ["domestic", "foreign"] as const) {
      for (let day = 0; day < DAYS; day++) {
        const dayMs = startMs + day * 86_400_000;
        const today = kstYmd(dayMs);
        const yesterday = kstYmd(dayMs - 86_400_000);
        vi.setSystemTime(new Date(dayMs - 60_000)); // 어제 23:59
        const yesterdayFinal = getDailyClosingRefDates(market).refDate;
        for (let min = 0; min < 1440; min += STEP_MIN) {
          vi.setSystemTime(new Date(dayMs + min * 60_000));
          const recordedNow = getDailyClosingRefDates(market).refDate;
          const dow = new Date(`${today}T00:00:00.000Z`).getUTCDay();
          if (market === "foreign" && (dow === 0 || dow === 1) && min < 360) weekendDawn++;
          for (const basis of ["sameBusinessDay", "kstAccessDay"] as const) {
            const a = getAsofRefDate(today, market, basis);
            if (a !== recordedNow) mismatches.push(`(a) ${market} ${basis} ${today} ${min}분: 기록 ${recordedNow} 조회 ${a}`);
            const b = getAsofRefDate(yesterday, market, basis);
            if (b !== yesterdayFinal) mismatches.push(`(b) ${market} ${basis} ${today} ${min}분 d=${yesterday}: 기록 ${yesterdayFinal} 조회 ${b}`);
            checks += 2;
          }
        }
      }
    }
    expect(mismatches.slice(0, 10)).toEqual([]);
    expect(mismatches).toHaveLength(0);
    expect(checks).toBe(2 * DAYS * (1440 / STEP_MIN) * 2 * 2); // 19,200건
    expect(weekendDawn).toBeGreaterThan(100); // 일·월요일 새벽(컷오프 전) 구간이 실제로 들어 있다
  });
});

describe("asof 캐시 — 토큰·정리·서버 TTL(#558·#560 수준)", () => {
  it("토큰 = 오늘 + 시장별 실제 조회일: 날이 바뀌거나 컷오프를 지나면 다시 받는다", () => {
    at("2026-12-08T05:00:00");
    expect(getProfitCacheToken("asof", "kstAccessDay", "2026-12-08")).toBe("2026-12-08_2026-12-07_2026-12-04");
    const k1 = getProfitCacheKey("AAPL", "asof", "kstAccessDay", "2026-12-08");
    localStorage.setItem(k1, JSON.stringify({ AAPL: { refPrice: 1, refDate: "2026-12-04" } }));
    expect(readCompleteProfitCache("AAPL", "asof", "kstAccessDay", "2026-12-08")).not.toBeNull();
    at("2026-12-08T07:00:00");
    expect(getProfitCacheToken("asof", "kstAccessDay", "2026-12-08")).toBe("2026-12-08_2026-12-07_2026-12-07");
    expect(readCompleteProfitCache("AAPL", "asof", "kstAccessDay", "2026-12-08")).toBeNull();
    at("2026-12-09T09:00:00");
    expect(getProfitCacheToken("asof", "kstAccessDay", "2026-12-01")).toBe("2026-12-09_2026-12-01_2026-11-30");
  });

  it("날짜가 다른 창은 키가 다르다(연 시작 2025-12-31 ≠ 월 시작 2026-10-31)", () => {
    at("2026-12-08T12:00:00");
    expect(getProfitCacheKey("005930", "asof", "sameBusinessDay", "2025-12-31")).not.toBe(getProfitCacheKey("005930", "asof", "sameBusinessDay", "2026-10-31"));
  });

  it("옛 키 정리: 어제 만든 asof 키는 지워지고 오늘 만든 키(여러 날짜)는 남는다. 다른 기간 정리는 종전과 같다", () => {
    at("2026-12-08T12:00:00");
    const p = STORAGE_KEY_PREFIXES.profit;
    const old = [
      `${p}sameBusinessDay:asof:2026-12-07_2026-12-01_2026-12-01:005930`,
      `${p}kstAccessDay:asof:2026-11-30_2025-12-31_2025-12-31:005930,AAPL`,
      `${p}sameBusinessDay:mtd:2026-12-07_2026-11-30:005930`,
    ];
    const keep = [
      `${p}sameBusinessDay:asof:2026-12-08_2026-12-01_2026-12-01:005930`,
      `${p}sameBusinessDay:asof:2026-12-08_2025-12-31_2025-12-31:005930`,
      `${p}kstAccessDay:asof:2026-12-08_2026-10-31_2026-10-31:005930`,
      `${p}sameBusinessDay:mtd:2026-12-08_2026-11-30:005930`,
      `${p}unknownBasis:asof:2026-12-01:005930`, // 알 수 없는 형식은 보존(종전 규칙)
    ];
    for (const k of [...old, ...keep]) localStorage.setItem(k, "{}");
    expect(prunePeriodProfitCache()).toBe(old.length);
    for (const k of old) expect(k in ls).toBe(false);
    for (const k of keep) expect(k in ls).toBe(true);
  });

  it("서버 기준가 TTL: asof = 다음 자정(daily·ytd와 같다 — 분할 뒤 stale 방지)", () => {
    at("2026-12-08T12:00:00");
    expect(secondsUntilNextRefBoundary("asof")).toBe(secondsUntilNextRefBoundary("daily"));
    expect(secondsUntilNextRefBoundary("asof")).toBe(12 * 3600);
  });
});

describe("fetchProfitRef asof — 서버로 나가는 값은 종목코드·날짜·basis뿐", () => {
  it("요청 URL에 tickers·period·basis·date만 있다", async () => {
    at("2026-12-08T12:00:00");
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => { urls.push(url); return new Response(JSON.stringify({ "005930": { refPrice: 1, refDate: "2026-12-01" } }), { status: 200 }); });
    const done = vi.fn();
    const out = await fetchProfitRef("005930", "asof", { asOf: "2026-12-01", basis: "sameBusinessDay", signal: new AbortController().signal, onComplete: done });
    expect(out).toEqual({ "005930": { refPrice: 1, refDate: "2026-12-01" } });
    expect(urls).toEqual(["/api/finance/profit?tickers=005930&period=asof&basis=sameBusinessDay&date=2026-12-01"]);
    expect(done).toHaveBeenCalledWith(false);
    // 같은 날짜는 로컬 캐시 적중(요청 0), 다른 날짜는 새 요청
    await fetchProfitRef("005930", "asof", { asOf: "2026-12-01", basis: "sameBusinessDay", signal: new AbortController().signal });
    expect(urls).toHaveLength(1);
    await fetchProfitRef("005930", "asof", { asOf: "2026-10-31", basis: "sameBusinessDay", signal: new AbortController().signal });
    expect(urls[1]).toBe("/api/finance/profit?tickers=005930&period=asof&basis=sameBusinessDay&date=2026-10-31");
  });

  it("기존 기간 요청 URL은 그대로(date 없음)", async () => {
    at("2026-12-08T12:00:00");
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => { urls.push(url); return new Response("{}", { status: 200 }); });
    await fetchProfitRef("005930", "yearly", { basis: "kstAccessDay", signal: new AbortController().signal, asOf: "2026-12-01" });
    expect(urls).toEqual(["/api/finance/profit?tickers=005930&period=yearly&basis=kstAccessDay"]);
  });
});

// ── 닫힌 창(지난달 결산·지난해 결산) 계산 ──────────────────────────
const RATES = { USD: 1400, JPY: 900 };
const stock = (o: Partial<Stock> = {}): Stock => ({ id: "s", ticker: "005930", category: "domestic", name: "종목", quantity: 10, averagePrice: 100, currentPrice: 300, currency: "KRW", purchaseDate: "2024-03-04", ...o } as Stock);
const tx = (o: Partial<Transaction>): Transaction => ({ id: `t${o.date}${o.type}`, stockId: "s", ticker: "005930", stockName: "종목", type: "buy", quantity: 1, price: 100, currency: "KRW", date: "2026-11-10", reflected: true, ...o } as Transaction);
const START = { refPrice: 100, refDate: "2026-10-30" };
const END = { refPrice: 120, refDate: "2026-11-30" };

describe("computePeriodStockValues closedEnd — 끝 종가일 뒤 거래는 창 밖", () => {
  it("기본값(false)은 종전과 같은 값 — 인자를 주지 않은 호출과 toEqual", () => {
    const txs = indexTxsByStock([tx({ type: "sell", quantity: 2, price: 110, date: "2026-11-10" }), tx({ type: "buy", quantity: 3, price: 115, date: "2026-12-03" })]);
    expect(computePeriodStockValues([stock()], START, END, RATES, txs, false)).toEqual(computePeriodStockValues([stock()], START, END, RATES, txs));
  });

  it("거래 없음: 지금 수량 × (끝 종가 − 시작 종가) — 진행 중 창과 같은 식", () => {
    expect(computePeriodStockValues([stock()], START, END, RATES, undefined, true)).toMatchObject({ refValue: 1000, currentValue: 1200, fromPurchase: false, withSellProceeds: false, refDate: "2026-10-30", compareDate: "2026-11-30" });
  });

  it("창이 끝난 뒤(12/3) 산 3주는 끝 수량에서 빼고 매수액에도 넣지 않는다", () => {
    // 지금 10주 = 11/30 시점 7주 + 12/3 매수 3주
    const txs = indexTxsByStock([tx({ type: "buy", quantity: 3, price: 115, date: "2026-12-03" })]);
    expect(computePeriodStockValues([stock()], START, END, RATES, txs, true)).toMatchObject({ refValue: 700, currentValue: 840, fromPurchase: false, withSellProceeds: false });
    // 진행 중 식이면 매수액을 시작 값에 더하고 끝 수량이 10주가 된다(창 밖 거래가 섞임)
    expect(computePeriodStockValues([stock()], START, END, RATES, txs)).toMatchObject({ refValue: 700 + 345, currentValue: 1200, fromPurchase: true });
  });

  it("창 안(11/10) 매도는 판 돈 포함, 창 뒤(12/2) 매도는 끝 수량으로 되돌린다", () => {
    // 지금 10주. 12/2에 1주 매도 → 11/30 시점 11주. 11/10에 2주 매도 → 10/30 시점 13주
    const txs = indexTxsByStock([tx({ type: "sell", quantity: 2, price: 110, date: "2026-11-10" }), tx({ type: "sell", quantity: 1, price: 125, date: "2026-12-02" })]);
    expect(computePeriodStockValues([stock()], START, END, RATES, txs, true)).toMatchObject({ refValue: 1300, currentValue: 11 * 120 + 220, withSellProceeds: true, fromPurchase: false });
  });

  it("창 안 매수는 산 값부터, 끝 종가일 당일 거래는 창 안", () => {
    const txs = indexTxsByStock([tx({ type: "buy", quantity: 4, price: 105, date: "2026-11-30" })]);
    expect(computePeriodStockValues([stock()], START, END, RATES, txs, true)).toMatchObject({ refValue: 6 * 100 + 420, currentValue: 1200, fromPurchase: true });
  });

  it("창이 끝난 뒤 새로 산 항목(매수일 > 끝 종가일)은 창에서 뺀다. 병합 행은 남은 항목만", () => {
    const late = stock({ id: "late", purchaseDate: "2026-12-05", quantity: 5, averagePrice: 118 });
    expect(computePeriodStockValues([late], START, END, RATES, undefined, true)).toMatchObject({ refValue: 0, currentValue: 0 });
    expect(computePeriodStockValues([stock(), late], START, END, RATES, undefined, true)).toMatchObject({ refValue: 1000, currentValue: 1200, fromPurchase: false });
  });

  it("창 안에 산 항목(시작 뒤·끝 이전 매수일)은 평단부터(종전 규칙)", () => {
    const mid = stock({ id: "mid", purchaseDate: "2026-11-12", quantity: 5, averagePrice: 110 });
    expect(computePeriodStockValues([mid], START, END, RATES, undefined, true)).toMatchObject({ refValue: 550, currentValue: 600, fromPurchase: true });
  });

  it("USD 종목은 현재 환율 1개(종전 규칙)", () => {
    const us = stock({ id: "u", ticker: "AAPL", category: "foreign", currency: "USD", quantity: 2 });
    expect(computePeriodStockValues([us], { refPrice: 200, refDate: "2026-10-30" }, { refPrice: 210, refDate: "2026-11-30" }, RATES, undefined, true)).toMatchObject({ refValue: 2 * 200 * 1400, currentValue: 2 * 210 * 1400 });
  });
});

// ── 운영 스모크: 연 탭 끝 금액만 +680,000원 ──────────────────────────
describe("연 탭 끝 금액 +680,000원 재현 — 구간 안 매도대금(`판 돈 포함`)", () => {
  const TODAY = "2026-12-08";
  const raw = JSON.parse(readFileSync(path.resolve(__dirname, "../../preview/demo-data.json"), "utf8"));
  const data = (materializeDemo(raw, TODAY) as unknown as { assetData: AssetData }).assetData;
  const samsung = data.stocks.find((s) => s.ticker === "005930")!;
  const txs = indexTxsByStock(data.transactions);
  const now = { refPrice: samsung.currentPrice, refDate: "2026-12-07" };
  const endOf = (startDate: string, end = now, closed = false) => computePeriodStockValues([samsung], { refPrice: 60000, refDate: startDate }, end, RATES, txs, closed)!;

  it("데모 거래: 지난달 10일(11/10)에 삼성전자 10주 × 68,000원 = 680,000원 매도", () => {
    const sell = data.transactions.filter((t) => t.type === "sell");
    expect(sell).toHaveLength(1);
    expect(sell[0]).toMatchObject({ ticker: "005930", date: "2026-11-10", quantity: 10, price: 68000 });
  });

  it("v5.253(끝 종가일이 같은 12/7): 주·월(이번 달) 끝 값은 같고 연(올해)만 680,000원 크다", () => {
    const week = endOf("2026-12-01");
    const month = endOf("2026-11-30");
    const year = endOf("2025-12-30");
    expect(week.currentValue).toBe(samsung.quantity * samsung.currentPrice);
    expect(month.currentValue).toBe(week.currentValue);
    expect(year.currentValue - week.currentValue).toBe(680_000);
    expect([week.withSellProceeds, month.withSellProceeds, year.withSellProceeds]).toEqual([false, false, true]);
  });

  it("5.256: 식은 그대로(대표 결정)라 매도가 든 창은 여전히 판 돈을 더한다 — 12/8 월 탭은 `11월 결산`(10/31 → 11/30)이라 월·연 둘 다 +680,000원, 일·주는 0", () => {
    const live = { refPrice: samsung.currentPrice, refDate: TODAY };
    const week = endOf("2026-12-01", live);
    const year = endOf("2025-12-30", live);
    const nov = endOf("2026-10-30", { refPrice: 69000, refDate: "2026-11-30" }, true);
    expect(year.currentValue - week.currentValue).toBe(680_000);
    expect(year.withSellProceeds).toBe(true);
    expect(week.withSellProceeds).toBe(false);
    // 11월 결산: 11/30 시점 수량(지금 520주 − 12/2 연금 매수와 무관, 삼성전자는 12월 거래 없음) × 11/30 종가 + 판 돈
    expect(nov.currentValue).toBe(samsung.quantity * 69000 + 680_000);
    expect(nov.withSellProceeds).toBe(true);
  });
});
