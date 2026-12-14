// #580 첫 달 결산 안내 — 문구 진리표(S0~S9)·기본 달 함수·기존 보유자 diff 0·S4. 문구의 날짜는 실제 열리는 날(resolveSettlementWindow)과 같아야 한다
import { describe, expect, it } from "vitest";
import {
  pickDefaultSettlementMonth, pickFirstRecordStart, pickSettlementCard, pickSettlementMonth, resolveSettlementWindow,
  settlementWaitMessage, SETTLEMENT_NO_ASSET_MESSAGE,
} from "../settlement";
import { stockWindowFromMonth } from "@/app/(main)/_components/views/activity/use-stock-window";
import type { AssetData, DailyAssetSnapshot, MonthlyAssetSnapshot } from "@/types/asset";
import { addDays, msOf } from "./first-record-fixture";

const dailyAt = (date: string): DailyAssetSnapshot => ({ date, netAsset: 1000, financialAsset: 1000, breakdown: { a: 1 }, fx: { USD: 1400 }, fxBase: { USD: 1400 }, cost: { a: 1 } }) as unknown as DailyAssetSnapshot;
const monthlyAt = (date: string): MonthlyAssetSnapshot => ({ ...dailyAt(date), month: date.slice(0, 7) }) as unknown as MonthlyAssetSnapshot;
const dataReg = (...regDates: string[]): AssetData => ({
  stocks: [], crypto: [], realEstate: [], loans: [], physicalAssets: [],
  cash: regDates.map((d, i) => ({ id: `cash_${msOf(d)}_${i}`, type: "bank", name: "c", balance: 1000, currency: "KRW" })),
}) as unknown as AssetData;
const range = (from: string, to: string) => { const o: DailyAssetSnapshot[] = []; for (let d = from; d <= to; d = addDays(d, 1)) o.push(dailyAt(d)); return o; };
const msg = (data: AssetData, daily: DailyAssetSnapshot[], today: string) => settlementWaitMessage(data, daily, today);

describe("settlementWaitMessage — 진리표", () => {
  it("S0 자산 0건", () => expect(msg(dataReg(), [], "2026-12-14")).toBe(SETTLEMENT_NO_ASSET_MESSAGE));
  it("S1b 등록 당일(F 없음) — 다음 날 이후, 7일 안", () => expect(msg(dataReg("2026-12-14"), [], "2026-12-14")).toBe("12/15 이후 다시 연 날부터 7일 안에 결산이 열려요"));
  it("S1a E+7이 다음 달 1일 이상이면 1일 (12/28 등록)", () => expect(msg(dataReg("2026-12-28"), [], "2026-12-28")).toBe("1/1부터 결산이 열려요"));
  it("S1 N 경계: E+7 = N−1 → S1b, = N → S1a", () => {
    // 12/23 등록 → E=12/24, E+7=12/31 < 1/1 → S1b / 12/24 등록 → E=12/25, E+7=1/1 → S1a
    expect(msg(dataReg("2026-12-23"), [], "2026-12-23")).toBe("12/24 이후 다시 연 날부터 7일 안에 결산이 열려요");
    expect(msg(dataReg("2026-12-24"), [], "2026-12-24")).toBe("1/1부터 결산이 열려요");
  });
  it("S8 토요일 등록 → E는 일요일을 건너뛴 월요일", () => expect(msg(dataReg("2027-01-02"), [], "2027-01-02")).toBe("1/4 이후 다시 연 날부터 7일 안에 결산이 열려요"));
  it("S8 일요일 등록(R=일, 당일 기록은 토요일 날짜) → E=월요일", () => expect(msg(dataReg("2027-01-03"), range("2027-01-02", "2027-01-02"), "2027-01-03")).toBe("1/4 이후 다시 연 날부터 7일 안에 결산이 열려요"));
  it("E는 오늘이 더 늦으면 오늘부터(며칠 뒤 다시 열었는데 아직 기록 없음)", () => expect(msg(dataReg("2027-01-04"), [], "2027-01-06")).toBe("1/6 이후 다시 연 날부터 7일 안에 결산이 열려요"));
  it("S2 F 있음 → F+7", () => expect(msg(dataReg("2027-01-04"), range("2027-01-05", "2027-01-06"), "2027-01-06")).toBe("1/12부터 결산이 열려요"));
  it("S2 F+7이 다음 달 1일 이후면 1일", () => expect(msg(dataReg("2027-01-28"), range("2027-01-29", "2027-01-30"), "2027-01-30")).toBe("2/1부터 결산이 열려요"));
  it("S7 등록일을 못 읽는 항목(데모 id) → 다음 달 1일", () => {
    const d = dataReg("2026-12-14"); (d.cash[0] as { id: string }).id = "demo_cash";
    expect(msg(d, [], "2026-12-14")).toBe("1/1부터 결산이 열려요");
  });
  it("S6 자산을 추가 등록하면 R이 밀려 날짜가 다시 계산된다", () => {
    const daily = range("2026-12-15", "2026-12-16");
    expect(msg(dataReg("2026-12-14"), daily, "2026-12-16")).toBe("12/22부터 결산이 열려요");
    expect(msg(dataReg("2026-12-14", "2026-12-16"), daily, "2026-12-16")).toBe("12/17 이후 다시 연 날부터 7일 안에 결산이 열려요");
  });
  it("안내한 날(F+7)에 실제로 열린다 — 전날은 first_month, 그날은 열림", () => {
    const data = dataReg("2027-01-04");
    const daily = range("2027-01-05", "2027-01-12");
    const open = (today: string) => resolveSettlementWindow([monthlyAt(today)], today.slice(0, 7), today, pickFirstRecordStart(daily.filter((s) => s.date <= today), data, today)).kind;
    expect(msg(data, daily.slice(0, 2), "2027-01-06")).toBe("1/12부터 결산이 열려요");
    expect(open("2027-01-11")).toBe("first_month");
    expect(open("2027-01-12")).not.toBe("first_month");
  });
  it("S1a: 다음 달 1일에 실제로 열린다(전달 월 기록이 시작점)", () => {
    const m = [monthlyAt("2026-12-30")];
    expect(resolveSettlementWindow(m, "2027-01", "2027-01-01", null).kind).not.toBe("first_month");
  });
});

describe("pickDefaultSettlementMonth — S4와 기존 보유자 diff 0", () => {
  const todays = ["2027-01-01", "2027-01-05", "2027-01-10"];
  const hubMonth = (monthly: MonthlyAssetSnapshot[], today: string, fr: MonthlyAssetSnapshot | null) =>
    (pickSettlementCard(monthly, today, fr) ?? resolveSettlementWindow(monthly, today.slice(0, 7), today, fr)).month;

  it("S4: 12/28 등록 → 1/1·1/5·1/10 월 탭 기본 달 = 허브 = 1월 (pickSettlementMonth는 12월 그대로)", () => {
    const data = dataReg("2026-12-28");
    for (const today of todays) {
      const daily = range("2026-12-29", today);
      const monthly = [monthlyAt("2026-12-31"), monthlyAt(today)].filter((m, i, a) => a.findIndex((x) => x.month === m.month) === i);
      const fr = pickFirstRecordStart(daily, data, today);
      expect(pickSettlementMonth(monthly, today)).toBe("2026-12");
      expect(pickDefaultSettlementMonth(monthly, today, fr)).toBe("2027-01");
      expect(hubMonth(monthly, today, fr)).toBe("2027-01");
      const w = stockWindowFromMonth({ monthly, hasAssets: true, today, firstRecord: fr });
      expect(w.name).toBe("1월");
    }
  });

  const holders: { name: string; monthly: MonthlyAssetSnapshot[]; data: AssetData; daily: DailyAssetSnapshot[] }[] = [
    { name: "① 전달 settled·마지막 기록 ≥21일", monthly: [monthlyAt("2026-11-30"), monthlyAt("2026-12-28")], data: dataReg("2026-10-01"), daily: [] },
    { name: "② 전달이 처음 맞는 결산(range)", monthly: [monthlyAt("2026-12-31")], data: dataReg("2026-12-10"), daily: range("2026-12-11", "2026-12-31") },
    { name: "③ 전달 마지막 기록 <21일", monthly: [monthlyAt("2026-11-30"), monthlyAt("2026-12-15")], data: dataReg("2026-10-01"), daily: [] },
  ];
  for (const h of holders) {
    it(`기존 보유자 ${h.name}: 1/1·1/5·1/10 기본 달·허브가 main(pickSettlementMonth)과 같다`, () => {
      for (const today of todays) {
        const monthly = [...h.monthly, monthlyAt(today)].filter((m, i, a) => a.findIndex((x) => x.month === m.month) === i);
        const fr = pickFirstRecordStart([...h.daily, ...range("2027-01-01", today)], h.data, today);
        expect(pickDefaultSettlementMonth(monthly, today, fr)).toBe(pickSettlementMonth(monthly, today));
      }
    });
  }

  it("firstRecord 누락 음성: ②에서 인자를 빼면 전달이 first_month로 오판되어 달이 바뀐다(두 호출처가 반드시 넘겨야 하는 이유)", () => {
    const h = holders[1];
    const today = "2027-01-05";
    const monthly = [...h.monthly, monthlyAt(today)];
    const fr = pickFirstRecordStart(h.daily, h.data, today);
    expect(fr).not.toBeNull();
    expect(pickDefaultSettlementMonth(monthly, today, fr)).toBe("2026-12");
    expect(pickDefaultSettlementMonth(monthly, today)).toBe("2027-01");
  });

  it("11일 이후·이번 달 기본값은 그대로", () => {
    expect(pickDefaultSettlementMonth([monthlyAt("2026-12-31")], "2027-01-11", null)).toBe("2027-01");
  });
});

describe("S9 월 기록 0건·일별 있음 — 안내 문구는 허브와 같은 함수 결과", () => {
  it("자산 있음이면 S0 문구가 아니다", () => {
    const m = msg(dataReg("2026-12-14"), range("2026-12-15", "2026-12-16"), "2026-12-16");
    expect(m).not.toBe(SETTLEMENT_NO_ASSET_MESSAGE);
    expect(m).toBe("12/22부터 결산이 열려요");
  });
});
