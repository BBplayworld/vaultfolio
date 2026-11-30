// 5.190(#392) S1 — 배당 입금을 결산 변화 원인 '순유입'에서 떼어 '배당 입금'(연: 불어난 돈)으로 보인다.
// 쓰기 경로는 asset-data-context.saveTaggedCashTx 순서(표시 먼저 → 거래·잔액 저장 → 재읽기)를 따르고, 화면 호출처처럼
// 배당 표시 id 집합(readDividendTags 키 = useDividendTxIds)을 넘긴다. 엔진·매핑 모듈은 저장소를 읽지 않는다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyImportedPayload, buildExportPayload, getAssetData, saveAssetData } from "../../asset/asset-storage";
import { putDividendTag, readDividendTags } from "../../asset/cash-tx-tags";
import { CAUSE_HINT, causeHintsFor, computeChainCauses, computeSettlementCauses, DIVIDEND_HINT, INCOME_HINT_WITH_DIVIDEND, WEEK_INCOME_HINT_WITH_DIVIDEND } from "@/app/(main)/_components/views/activity/change-hero";
import { computeAttributionView, mapWeekCauses } from "@/app/(main)/_components/views/activity/week-attribution";
import { buildScenario, deposit, NOW_ISO, stockBuy, withdraw } from "@/app/(main)/_components/views/activity/__tests__/week-fixtures";
import { buildYearConclusion, groupYearSettlement, yearGrowthSingleHint, yearIncomeHint, YEAR_SETTLE_COPY } from "../year-settlement";
import { CAUSE_DISPLAY_MIN, computeAttributionBetween, dividendInflowOf, getAttributionRecords, splitDividendItem, type AttributionDisplayItem } from "../asset-report";
import { DIVIDEND_CAUSE_LABEL, mapSettlementCauses, SETTLEMENT_CAUSE_LABEL } from "../settlement";
import { heroCauseTexts, heroManwon } from "../hero-cause-display";
import { buildSettlementPrompt } from "../../ai-prompts";
import { g, memoryStorage } from "../../__tests__/physical-fixtures";
import type { AssetData, MonthlyAssetSnapshot } from "@/types/asset";

type Tx = AssetData["cashTransactions"][number];
type Rates = { USD: number; JPY: number };
const RATES: Rates = { USD: 1400, JPY: 900 };
const empty = (): AssetData => ({
  realEstate: [], stocks: [], crypto: [], cash: [], loans: [],
  yearlyNetAssets: [], transactions: [], cashTransactions: [], loanTransactions: [], cryptoTransactions: [],
  lastUpdated: "2026-01-01T00:00:00.000Z", nickname: "",
});
const acct = (id: string, balance: number, currency: "KRW" | "USD" = "KRW") => ({ id, type: "bank" as const, name: id === "u1" ? "달러예금" : "예금", balance, currency });
// 폼(cash-tx-input buildTx)과 같은 모양
const tx = (id: string, cashId: string, type: "deposit" | "withdrawal", amount: number, date: string, currency = "KRW", reflected = true): Tx => ({
  id, cashId, type, amount, currency, recurring: false, date, memo: undefined, reflected,
  reflectedAt: reflected ? `${date}T01:00:00.000Z` : undefined, reflectionId: reflected ? `ref_${id}` : undefined, createdAt: `${date}T01:00:00.000Z`,
} as Tx);
// 시작·끝 스냅샷 — 현금 + 국내 주식(원가 고정, 평가만 변동 = 시세)
const snap = (month: string, date: string, cash: number, stocks = 0, fx: Rates = RATES, fxBaseUsd = 0): MonthlyAssetSnapshot => ({
  month, date, netAsset: cash + stocks, financialAsset: cash + stocks,
  breakdown: { realEstate: 0, stocks, crypto: 0, cash, loans: 0, tenantDeposit: 0 },
  fx: { ...fx }, fxBase: { USD: fxBaseUsd, JPY: 0 },
  cost: { total: cash + (stocks ? 1_000_000 : 0), stock: stocks ? 1_000_000 : 0, crypto: 0, realEstate: 0 },
});
const LIVE = { date: "2026-10-28", _date: "2026-10-28", _display: "2026-10-28", netAsset: 0, financialAsset: 0 } as unknown as Parameters<typeof computeSettlementCauses>[0]["live"];

// saveTaggedCashTx + addCashTransactionWithBalance 순서: 표시 먼저 → 거래+잔액 단일 저장
function save(t: Tx, dividend: boolean) {
  const d = getAssetData();
  if (dividend) putDividendTag(t.id, { ticker: "005930", name: "삼성전자" });
  const sign = t.type === "deposit" ? 1 : -1;
  expect(saveAssetData({ ...d, cashTransactions: [...d.cashTransactions, t], cash: d.cash.map((c) => (c.id === t.cashId && t.reflected ? { ...c, balance: c.balance + sign * t.amount } : c)) })).toBe(true);
}
const ids = () => new Set(Object.keys(readDividendTags(getAssetData().cashTransactions))); // useDividendTxIds와 같은 값
const month = (start: MonthlyAssetSnapshot, end: MonthlyAssetSnapshot, dividendIds?: ReadonlySet<string>, rates = RATES) =>
  computeSettlementCauses({ start, end, live: LIVE, deltaNet: end.netAsset - start.netAsset, startDate: start.date!, endDate: end.date!, liveCash: 0, exchangeHistory: {}, assetData: getAssetData(), rates, dividendIds });
const chain = (start: MonthlyAssetSnapshot, end: MonthlyAssetSnapshot, dividendIds?: ReadonlySet<string>) =>
  computeChainCauses({ points: [start], live: end as never, deltaNet: end.netAsset - start.netAsset, endDate: end.date!, liveCash: 0, exchangeHistory: {}, assetData: getAssetData(), rates: RATES, dividendIds });
const amt = (m: { causes: { key: string; amount: number }[] }, k: string) => m.causes.find((c) => c.key === k)?.amount ?? 0;
const sum = (m: { causes: { amount: number }[] }) => m.causes.reduce((s, c) => s + c.amount, 0);

const S = snap("2026-09", "2026-09-30", 10_000_000, 1_000_000);
const E = snap("2026-10", "2026-10-28", 11_000_000, 1_300_000); // 시세 +300,000, 입금 1,000,000
const TD = "ctx_1764200000001_divaa";
const TP = "ctx_1764200000002_plain";

beforeEach(() => { g.window = Object.assign(globalThis, { dispatchEvent: () => true }) as never; g.localStorage = memoryStorage(); });
afterEach(() => { delete g.window; delete g.localStorage; });

describe("§5 픽스처 — 월·연·AI 숫자 대조(spec 표)", () => {
  const seed = () => {
    saveAssetData({ ...empty(), cash: [acct("k1", 10_000_000)] });
    save(tx(TP, "k1", "deposit", 850_000, "2026-10-10"), false);
    save(tx(TD, "k1", "deposit", 150_000, "2026-10-15"), true);
  };
  it("월: 순유입 +850,000 · 배당 입금 +150,000 · 시세 +300,000, 합 = Hero +1,300,000. 고정 순서 시세·배당 입금·순유입", () => {
    seed();
    const plain = month(S, E).mapped;
    const m = month(S, E, ids()).mapped;
    expect(amt(plain, "income")).toBe(1_000_000);
    expect(m.causes.map((c) => [c.key, c.amount, c.estimated])).toEqual([["price", 300_000, false], ["dividend", 150_000, false], ["income", 850_000, false]]);
    expect(sum(m)).toBe(1_300_000);
    expect(m.deltaNet).toBe(1_300_000);
    // main 대비: 새 순유입 + 배당 입금 = 옛 순유입, 그 밖 행 동일
    expect(amt(m, "income") + amt(m, "dividend")).toBe(amt(plain, "income"));
    expect(amt(m, "price")).toBe(amt(plain, "price"));
  });
  it("연: 결론 77%/23% → 65%/35%, 불어난 돈 하위 행 마지막에 배당 입금", () => {
    seed();
    const before = groupYearSettlement(chain(S, E).mapped);
    const after = groupYearSettlement(chain(S, E, ids()).mapped);
    expect(buildYearConclusion(before)).toEqual({ n: 77, m: 23 });
    expect(after.income).toBe(850_000);
    expect(after.growth).toEqual({ amount: 450_000, rows: [{ key: "price", amount: 300_000, estimated: false }, { key: "dividend", amount: 150_000, estimated: false }] });
    expect(buildYearConclusion(after)).toEqual({ n: 65, m: 35 });
    // 연 = 월(단일 구간) 같은 값
    expect(chain(S, E, ids()).mapped.causes).toEqual(month(S, E, ids()).mapped.causes);
  });
  it("AI 질문: `배당 입금: +150,000원` 줄 + 순유입은 나머지", () => {
    seed();
    const m = month(S, E, ids()).mapped;
    const p = buildSettlementPrompt({ name: "10월", rangeLabel: "9/30 → 10/28", kind: "closed" as never, longGap: false, gapDays: null, prevValue: S.netAsset, currValue: E.netAsset, delta: 1_300_000, pct: 11.8, causes: m.causes, estimatedLabel: "추정" });
    expect(p).toContain("  - 배당 입금: +150,000원");
    expect(p).toContain("  - 순유입: +850,000원");
    expect(p.indexOf("배당 입금:")).toBeLessThan(p.indexOf("순유입:"));
  });
  it("출금 우세: 입금 50,000(배당)·출금 200,000 → 꺼낸 돈 −200,000 · 불어난 돈에 배당 입금 +50,000, 결론 문장 없음", () => {
    saveAssetData({ ...empty(), cash: [acct("k1", 10_000_000)] });
    save(tx(TD, "k1", "deposit", 50_000, "2026-10-15"), true);
    save(tx(TP, "k1", "withdrawal", 200_000, "2026-10-20"), false);
    const s = snap("2026-09", "2026-09-30", 10_000_000);
    const e = snap("2026-10", "2026-10-28", 9_850_000);
    const y = groupYearSettlement(chain(s, e, ids()).mapped);
    expect(y.income).toBe(-200_000);
    expect(y.growth?.rows.map((r) => [r.key, r.amount])).toEqual([["dividend", 50_000]]);
    expect(y.growth?.amount).toBe(50_000);
    expect(buildYearConclusion(y)).toBeNull();
    expect(sum(chain(s, e, ids()).mapped)).toBe(-150_000);
  });
});

describe("표시/숨김(C170)·데이터 안전", () => {
  it("배당 기록 0 / 태그 없는 같은 입금: id를 넘겨도 원인 JSON이 넘기지 않은 결과와 바이트 동일", () => {
    saveAssetData({ ...empty(), cash: [acct("k1", 10_000_000)] });
    save(tx(TD, "k1", "deposit", 1_000_000, "2026-10-15"), false);
    const plain = JSON.stringify(month(S, E));
    expect(ids().size).toBe(0);
    expect(JSON.stringify(month(S, E, ids()))).toBe(plain);
    expect(JSON.stringify(month(S, E, new Set()))).toBe(plain);
    expect(JSON.stringify(chain(S, E, ids()))).toBe(JSON.stringify(chain(S, E)));
  });
  it("고아 태그(거래 없음)·모르는 kind·손상 키는 무시 — 순유입 유지", () => {
    saveAssetData({ ...empty(), cash: [acct("k1", 10_000_000)] });
    save(tx(TD, "k1", "deposit", 1_000_000, "2026-10-15"), false);
    const plain = JSON.stringify(month(S, E));
    putDividendTag("ctx_orphan_1"); // 거래가 없는 id
    localStorage.setItem("secretasset.cash_tx_tags", JSON.stringify({ ...JSON.parse(localStorage.getItem("secretasset.cash_tx_tags")!), [TD]: { kind: "interest" } }));
    expect(ids().size).toBe(0);
    expect(JSON.stringify(month(S, E, ids()))).toBe(plain);
    localStorage.setItem("secretasset.cash_tx_tags", "{broken");
    expect(ids().size).toBe(0);
    expect(JSON.stringify(month(S, E, ids()))).toBe(plain);
  });
  it("합 10원 미만 배당 입금은 줄 없음, 순유입 현행", () => {
    const m0 = mapSettlementCauses([{ key: "income", amount: 1_000_000 }], { deltaNet: 1_000_000, cashTracked: true });
    const m1 = mapSettlementCauses([{ key: "income", amount: 1_000_000 }], { deltaNet: 1_000_000, cashTracked: true, dividend: 9.4 });
    expect(m1).toEqual(m0);
    const m2 = mapSettlementCauses([{ key: "income", amount: 1_000_000 }], { deltaNet: 1_000_000, cashTracked: true, dividend: 999_995 });
    expect(m2.causes.map((c) => [c.key, c.amount])).toEqual([["dividend", 999_995]]); // 남은 순유입 5원은 숨김
  });
  it("반올림: 순유입 = round(기존) − round(D), 다른 항목·기록 안 된 변화는 원 단위 동일", () => {
    const eff = [{ key: "price:stock" as const, amount: 100_000.4 }, { key: "income" as const, amount: 500_000.6 }, { key: "cash" as const, amount: 7_000 }];
    const a = mapSettlementCauses(eff, { deltaNet: 607_001, cashTracked: true });
    const b = mapSettlementCauses(eff, { deltaNet: 607_001, cashTracked: true, dividend: 200_000.5 });
    expect(amt(b, "dividend")).toBe(Math.round(200_000.5));
    expect(amt(b, "income")).toBe(Math.round(500_000.6) - Math.round(200_000.5));
    expect(b.causes.filter((c) => c.key !== "income" && c.key !== "dividend")).toEqual(a.causes.filter((c) => c.key !== "income"));
    expect(sum(b)).toBe(sum(a));
  });
  it("기록만(미반영) 배당 입금 — 잔액이 이미 늘었으면 엔진이 옮긴 몫만큼 배당 입금, 순유입 0(숨김)", () => {
    saveAssetData({ ...empty(), cash: [acct("k1", 10_200_000)] });
    save(tx(TD, "k1", "deposit", 200_000, "2026-10-15", "KRW", false), true);
    const s = snap("2026-09", "2026-09-30", 10_000_000);
    const e = snap("2026-10", "2026-10-28", 10_200_000);
    expect(amt(month(s, e).mapped, "income")).toBe(200_000);
    const m = month(s, e, ids()).mapped;
    expect(m.causes.map((c) => [c.key, c.amount])).toEqual([["dividend", 200_000]]);
  });
  it("기록만 배당 입금인데 잔액이 그대로(엔진이 옮기지 않음) — 배당 입금 0, 현행대로", () => {
    saveAssetData({ ...empty(), cash: [acct("k1", 10_000_000)] });
    save(tx(TD, "k1", "deposit", 200_000, "2026-10-15", "KRW", false), true);
    const s = snap("2026-09", "2026-09-30", 10_000_000);
    expect(JSON.stringify(month(s, s, ids()))).toBe(JSON.stringify(month(s, s)));
  });
  it("외화 배당 입금 100 USD(체결=끝 환율) → 배당 입금 140,000", () => {
    saveAssetData({ ...empty(), cash: [acct("u1", 1000, "USD")] });
    save(tx(TD, "u1", "deposit", 100, "2026-10-15", "USD"), true);
    const s = snap("2026-09", "2026-09-30", 1_400_000, 0, RATES, 1_400_000);
    const e = snap("2026-10", "2026-10-28", 1_540_000, 0, RATES, 1_540_000);
    const m = month(s, e, ids()).mapped;
    expect(amt(m, "dividend")).toBe(140_000);
    expect(amt(m, "income")).toBe(0);
    expect(sum(m)).toBe(140_000);
  });
  it("외화 배당 입금 + 환율 변동 구간(qa 미측정): 배당 입금 = 금액 × 엔진 환산(현재 환율), 체결↔끝 환율 차는 환율 효과에 그대로", () => {
    // 시작 1,400 → 끝 스냅샷 1,500, 현재(엔진 환산) 1,450. 달러예금 1,000 → 1,100(배당 100 USD)
    const cur: Rates = { USD: 1450, JPY: 900 };
    saveAssetData({ ...empty(), cash: [acct("u1", 1000, "USD")] });
    save(tx(TD, "u1", "deposit", 100, "2026-10-15", "USD"), true);
    const s = snap("2026-09", "2026-09-30", 1_400_000, 0, { USD: 1400, JPY: 900 }, 1_400_000);
    const e = snap("2026-10", "2026-10-28", 1_650_000, 0, { USD: 1500, JPY: 900 }, 1_650_000);
    const plain = month(s, e, undefined, cur).mapped;
    const m = month(s, e, ids(), cur).mapped;
    expect(amt(m, "dividend")).toBe(145_000); // 100 × 1,450
    expect(amt(plain, "income")).toBe(145_000);
    expect(amt(m, "income")).toBe(0);
    // 환율 효과 = 시작 보유 1,000 USD × 100 + 배당 100 USD × (1,500 − 1,450) = 105,000 — id 유무와 무관
    expect(amt(m, "fx")).toBe(105_000);
    expect(amt(m, "fx")).toBe(amt(plain, "fx"));
    expect(sum(m)).toBe(250_000);
    expect(sum(m)).toBe(sum(plain));
  });
  it("해외 배당을 원화 계좌로 입금 — 원화 그대로", () => {
    saveAssetData({ ...empty(), cash: [acct("k1", 10_000_000)] });
    save(tx(TD, "k1", "deposit", 123_456, "2026-10-15"), true);
    const s = snap("2026-09", "2026-09-30", 10_000_000);
    const e = snap("2026-10", "2026-10-28", 10_123_456);
    expect(amt(month(s, e, ids()).mapped, "dividend")).toBe(123_456);
  });
  it("시작일 당일 배당 입금은 앞 구간 몫(월 결산 시작일 제외) — 엔진 순유입과 같은 창", () => {
    saveAssetData({ ...empty(), cash: [acct("k1", 10_000_000)] });
    save(tx(TD, "k1", "deposit", 300_000, "2026-09-30"), true);
    const s = snap("2026-09", "2026-09-30", 10_300_000);
    const e = snap("2026-10", "2026-10-28", 10_300_000);
    expect(amt(month(s, e, ids()).mapped, "dividend")).toBe(0);
    expect(JSON.stringify(month(s, e, ids()))).toBe(JSON.stringify(month(s, e)));
  });
  it("5.166 이전 백업(cashTxTags 없음) 복원 → 표시 없음, 순유입 유지 / 새 백업 복원 → 배당 입금", () => {
    saveAssetData({ ...empty(), cash: [acct("k1", 10_000_000)] });
    save(tx(TP, "k1", "deposit", 850_000, "2026-10-10"), false);
    save(tx(TD, "k1", "deposit", 150_000, "2026-10-15"), true);
    const payload = JSON.parse(JSON.stringify(buildExportPayload()));
    const { cashTxTags: _drop, ...old } = payload;
    g.localStorage = memoryStorage();
    applyImportedPayload(old, { keepLocalSnapshots: true, syncedIds: null, mergeStockLabels: true });
    expect(ids().size).toBe(0);
    expect(amt(month(S, E, ids()).mapped, "income")).toBe(1_000_000);
    g.localStorage = memoryStorage();
    applyImportedPayload(payload, { keepLocalSnapshots: true, syncedIds: null, mergeStockLabels: true });
    expect(amt(month(S, E, ids()).mapped, "dividend")).toBe(150_000);
  });
  it("dividendInflowOf: 출금·모르는 id는 0, id 집합 없으면 0", () => {
    saveAssetData({ ...empty(), cash: [acct("k1", 10_000_000)] });
    save(tx(TD, "k1", "withdrawal", 100_000, "2026-10-15"), false);
    const attr = computeAttributionBetween(S, E, {}, getAssetData(), RATES, false)!;
    expect(dividendInflowOf(attr, getAssetData(), new Set([TD]), RATES, false)).toBe(0);
    expect(dividendInflowOf(attr, getAssetData(), undefined, RATES, false)).toBe(0);
    expect(dividendInflowOf(attr, getAssetData(), new Set(["ctx_none"]), RATES, false)).toBe(0);
  });
});

describe("홈·주·일·원인 기록 목록 — 같은 이름 '배당 입금'", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(NOW_ISO)); });
  afterEach(() => vi.useRealTimers());
  const sc = () => buildScenario([deposit("2026-11-07", 3_000_000), deposit("2026-11-09", 420_000), withdraw("2026-11-10", 100_000)]);
  const divId = (s: ReturnType<typeof sc>) => s.assetData.cashTransactions.find((t) => t.amount === 420_000)!.id;

  it("태그 없음: id 집합 유무와 관계없이 출력이 바이트 동일", () => {
    const s = sc();
    const a = computeAttributionView({ ...s, sinceDate: "2026-11-05" });
    expect(JSON.stringify(computeAttributionView({ ...s, sinceDate: "2026-11-05", dividendIds: new Set() }))).toBe(JSON.stringify(a));
    expect(JSON.stringify(computeAttributionView({ ...s, sinceDate: "2026-11-05", dividendIds: new Set(["ctx_none"]) }))).toBe(JSON.stringify(a));
  });
  it("홈: 배당 입금 행 분리, 현금 입금 = 나머지, 만원 배분 합 = Hero, 외 N개 1 증가", () => {
    const s = sc();
    const plain = computeAttributionView({ ...s, sinceDate: "2026-11-05" })!;
    const v = computeAttributionView({ ...s, sinceDate: "2026-11-05", dividendIds: new Set([divId(s)]) })!;
    const inc0 = plain.causes.find((c) => c.key === "income")!;
    const div = v.causes.find((c) => c.key === "dividend")!;
    const inc = v.causes.find((c) => c.key === "income")!;
    expect(div).toMatchObject({ label: "배당 입금", amount: 420_000, dateLabel: "11/9" });
    expect(div.estimated).toBeUndefined();
    expect(inc.amount + div.amount).toBeCloseTo(inc0.amount, 6);
    expect(inc.label).toBe(inc0.label);
    expect(v.causes.length).toBe(plain.causes.length + 1);
    const texts = heroCauseTexts(v.causes.map((c) => c.amount), v.attr.deltaNet);
    const toMan = (t: string) => Number(t.replace(/[^0-9]/g, "")) * (t.startsWith("−") ? -1 : 1);
    expect(texts.reduce((acc, t) => acc + toMan(t), 0)).toBe(heroManwon(v.attr.deltaNet));
    expect(v.sentence).toContain("배당 입금 +42만원");
    // 다른 항목은 그대로
    const others = (cs: AttributionDisplayItem[]) => cs.filter((c) => c.key !== "income" && c.key !== "dividend").map((c) => [c.key, c.amount]);
    expect(others(v.causes)).toEqual(others(plain.causes));
  });
  it("원인 기록 목록: 그 입금 행만 분류 '배당 입금'(제목 계좌 이름 유지), 다른 입출금은 현행", () => {
    const s = sc();
    const v = computeAttributionView({ ...s, sinceDate: "2026-11-05", dividendIds: new Set([divId(s)]) })!;
    const plain = computeAttributionView({ ...s, sinceDate: "2026-11-05" })!;
    const r = v.records.find((x) => x.id === divId(s))!;
    expect(r).toMatchObject({ causeKey: "dividend", label: "배당 입금", title: "주거래 통장", amount: 420_000 });
    expect(v.records.filter((x) => x.id !== divId(s))).toEqual(plain.records.filter((x) => x.id !== divId(s)));
    expect(getAttributionRecords(v.attr, s.assetData, s.rates)).toEqual(plain.records);
  });
  it("주·일: 7줄(배당 입금이 순유입 앞), 합 = Hero", () => {
    const s = sc();
    const v = computeAttributionView({ ...s, sinceDate: "2026-11-05", dividendIds: new Set([divId(s)]) })!;
    const plainW = mapWeekCauses(computeAttributionView({ ...s, sinceDate: "2026-11-05" })!);
    const w = mapWeekCauses(v);
    const keys = w.causes.map((c) => c.key);
    expect(keys).toContain("dividend");
    expect(keys.indexOf("dividend")).toBe(keys.indexOf("income") - 1);
    expect(amt(w, "dividend")).toBe(420_000);
    expect(amt(w, "dividend") + amt(w, "income")).toBe(amt(plainW, "income"));
    expect(sum(w)).toBe(w.deltaNet);
    expect(sum(w)).toBe(sum(plainW));
  });
  it("qa D-1 재현: 11/07 배당 입금 300,000 + 11/09 현금 미연결 매수 700,000 → 주 배당 입금 300,000·순유입 700,000, 순유입 도움말은 주 정의(사고판 금액 포함)", () => {
    const s = buildScenario([deposit("2026-11-07", 300_000), stockBuy("2026-11-09", "s_sam", 10, 70_000)]);
    const id = s.assetData.cashTransactions.find((t) => t.amount === 300_000)!.id;
    const w = mapWeekCauses(computeAttributionView({ ...s, sinceDate: "2026-11-05", dividendIds: new Set([id]) })!);
    expect(amt(w, "dividend")).toBe(300_000);
    expect(amt(w, "income")).toBe(700_000);
    expect(causeHintsFor("week", w).income).toBe(WEEK_INCOME_HINT_WITH_DIVIDEND);
    expect(WEEK_INCOME_HINT_WITH_DIVIDEND).toBe("넣고 뺀 돈에서 배당 입금을 뺀 금액이에요. 입출금 기록 없이 사고판 금액도 여기에 들어가요");
    // 배당 입금 줄이 없으면 종전 주 문구
    const plain = mapWeekCauses(computeAttributionView({ ...s, sinceDate: "2026-11-05" })!);
    expect(causeHintsFor("week", plain)).toBe(CAUSE_HINT.week);
  });
  it("월 도움말: 배당 입금 줄이 있으면 새 문구, 현금 미등록(cashTracked=false)이면 미등록 문구 유지", () => {
    const m = { causes: [{ key: "dividend" as const, amount: 100, estimated: false }, { key: "income" as const, amount: 100, estimated: false }], deltaNet: 200, showUnrecordedHint: false };
    expect(causeHintsFor("month", m, true).income).toBe(INCOME_HINT_WITH_DIVIDEND);
    expect(causeHintsFor("month", m, false).income).toBe("입출금 기록이 없어 사고판 금액의 차이로 계산했어요");
    expect(causeHintsFor("month", { ...m, causes: [m.causes[1]] }, true)).toBe(CAUSE_HINT.month);
  });
  it("splitDividendItem: 1만 미만 D는 그대로, 남은 현금 입금이 1만 미만이면 배당 입금 줄에 합침", () => {
    const income: AttributionDisplayItem = { key: "income", label: "현금 입금", sentence: "", amount: 205_000, text: "+21만원" };
    expect(splitDividendItem([income], CAUSE_DISPLAY_MIN - 1)).toEqual([income]);
    const merged = splitDividendItem([income], 200_000);
    expect(merged.map((i) => [i.key, i.amount])).toEqual([["dividend", 205_000]]);
    const split = splitDividendItem([income], 100_000);
    expect(split.map((i) => [i.key, i.label, i.amount])).toEqual([["dividend", "배당 입금", 100_000], ["income", "현금 입금", 105_000]]);
  });
});

describe("이름·도움말 문구(C133)", () => {
  it("월·연·주·AI·홈이 같은 이름, 도움말 spec 문안", () => {
    expect(DIVIDEND_CAUSE_LABEL).toBe("배당 입금");
    expect(SETTLEMENT_CAUSE_LABEL.dividend).toBe("배당 입금");
    expect(DIVIDEND_HINT).toBe("현금 입금에 배당으로 적은 금액이에요");
    for (const scope of ["month", "year", "week"] as const) expect(CAUSE_HINT[scope].dividend).toBe(DIVIDEND_HINT);
    expect(yearGrowthSingleHint({ key: "dividend", amount: 1, estimated: false })).toBe(DIVIDEND_HINT);
    expect(YEAR_SETTLE_COPY.help).toBe("배당 입금으로 적은 배당은 불어난 돈에, 적지 않은 배당은 넣은 돈 또는 기록 안 된 변화에 들어가요");
    expect(YEAR_SETTLE_COPY.helpOut).toBe("배당 입금으로 적은 배당은 불어난 돈에, 적지 않은 배당은 꺼낸 돈 또는 기록 안 된 변화에 들어가요");
    expect(yearIncomeHint("올해", true, 1, true)).toBe("올해 배당 입금을 뺀 입금에서 출금을 뺀 금액이에요");
    expect(yearIncomeHint("올해", true, 1)).toBe("올해 입금에서 출금을 뺀 금액이에요");
    expect(yearIncomeHint("올해", true, -1, true)).toBe("올해 출금에서 입금을 뺀 금액이에요. 배당 입금은 불어난\u00a0돈으로 셌어요");
    expect(yearIncomeHint("올해", true, -1)).toBe("올해 출금에서 입금을 뺀 금액이에요");
  });
});

// 5.193 #399 — 1만 원 미만 배당 입금이 주·일 줄에서 `기록 안 된 변화`·`순유입`으로 섞이던 결함(qa 재현 A·B·C, 2026-12-01 D 실행).
// 홈 Hero(만원 단위)는 splitDividendItem 1만 기준 그대로 — 원 단위인 주·일 줄만 배당 입금 줄을 D로 만든다.
describe("5.193 #399 1만 원 미만 배당 입금 — 주·일 줄", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(NOW_ISO)); });
  afterEach(() => vi.useRealTimers());
  type Steps = Parameters<typeof buildScenario>[0];
  const run = (steps: Steps, amount: number, since: string, tagged = true) => {
    const s = buildScenario(steps);
    const id = s.assetData.cashTransactions.find((t) => t.amount === amount)!.id;
    const v = computeAttributionView({ ...s, sinceDate: since, ...(tagged ? { dividendIds: new Set([id]) } : {}) })!;
    const plain = computeAttributionView({ ...s, sinceDate: since })!;
    return { v, plain, w: mapWeekCauses(v), pw: mapWeekCauses(plain) };
  };
  it("A 배당 9,000 단독(주): 배당 입금 9,000, 기록 안 된 변화 없음, 합 = 증감", () => {
    const { w, pw } = run([deposit("2026-11-09", 9_000)], 9_000, "2026-11-05");
    expect(amt(pw, "unrecorded")).toBe(9_000); // 고치기 전 동작(태그 없음과 같다)
    expect(amt(w, "dividend")).toBe(9_000);
    expect(amt(w, "unrecorded")).toBe(0);
    expect(sum(w)).toBe(w.deltaNet);
    expect(w.causes.filter((c) => c.key !== "dividend" && c.key !== "unrecorded")).toEqual(pw.causes.filter((c) => c.key !== "unrecorded"));
  });
  it("B 일반 입금 3,000,000 + 배당 9,000(주): 배당 입금 9,000 · 순유입 3,000,000", () => {
    const { w, pw } = run([deposit("2026-11-07", 3_000_000), deposit("2026-11-09", 9_000)], 9_000, "2026-11-05");
    expect(amt(pw, "income")).toBe(3_009_000);
    expect(amt(w, "dividend")).toBe(9_000);
    expect(amt(w, "income")).toBe(3_000_000);
    expect(amt(w, "unrecorded")).toBe(amt(pw, "unrecorded"));
    expect(sum(w)).toBe(w.deltaNet);
    const keys = w.causes.map((c) => c.key);
    expect(keys.indexOf("dividend")).toBe(keys.indexOf("income") - 1);
    expect(causeHintsFor("week", w).income).toBe(WEEK_INCOME_HINT_WITH_DIVIDEND);
  });
  it.each([
    ["출금 3,000,000", 3_000_000],
    ["출금 20,000", 20_000],
  ])("qa D-1 %s + 배당 9,000(주): 배당 입금 9,000 · 순유입 = −출금, 기록 안 된 변화 없음(짝 0)", (_n, out) => {
    const { w, pw } = run([withdraw("2026-11-07", out), deposit("2026-11-09", 9_000)], 9_000, "2026-11-05");
    expect(amt(pw, "income")).toBe(9_000 - out);
    expect(amt(w, "dividend")).toBe(9_000);
    expect(amt(w, "income")).toBe(-out);
    expect(amt(w, "unrecorded")).toBe(amt(pw, "unrecorded"));
    expect(amt(w, "unrecorded")).toBe(0);
    expect(sum(w)).toBe(w.deltaNet);
  });
  it("C 배당 9,000 오늘(일·주): 둘 다 배당 입금 9,000, 기록 안 된 변화 없음", () => {
    for (const since of ["2026-11-11", "2026-11-05"]) {
      const { w } = run([deposit("2026-11-12", 9_000)], 9_000, since);
      expect(amt(w, "dividend"), since).toBe(9_000);
      expect(amt(w, "unrecorded"), since).toBe(0);
      expect(sum(w), since).toBe(w.deltaNet);
    }
  });
  it("홈 Hero는 그대로 — 1만 미만 배당은 따로 두지 않는다(causes·sentence가 태그 없음과 같다)", () => {
    const { v, plain } = run([deposit("2026-11-07", 3_000_000), deposit("2026-11-09", 9_000)], 9_000, "2026-11-05");
    const rows = (cs: AttributionDisplayItem[]) => cs.map((c) => [c.key, c.label, c.amount, c.text]);
    expect(rows(v.causes)).toEqual(rows(plain.causes)); // 날짜 표기는 원인 기록 목록 분류(5.190)를 따라 다를 수 있다
    expect(v.sentence).toBe(plain.sentence);
    expect(v.smallDividend).toBe(9_000);
  });
  it("D 대조 배당 15,000·태그 없음: 화면에 넘기는 객체에 새 키가 없다(주·일·홈 출력이 종전과 같은 함수·같은 입력)", () => {
    const d = run([deposit("2026-11-09", 15_000)], 15_000, "2026-11-05");
    expect("smallDividend" in d.v).toBe(false);
    expect(amt(d.w, "dividend")).toBe(15_000);
    expect(d.w).toEqual(mapWeekCauses({ attr: d.v.attr, causes: d.v.causes }));
    const none = run([deposit("2026-11-09", 9_000)], 9_000, "2026-11-05", false);
    expect("smallDividend" in none.v).toBe(false);
    expect(JSON.stringify(none.v)).toBe(JSON.stringify(none.plain));
    expect(JSON.stringify(none.w)).toBe(JSON.stringify(none.pw));
  });
  it("10원 미만 배당은 줄을 만들지 않는다(줄 기준 WEEK_LINE_MIN과 같다)", () => {
    const { v, w, pw } = run([deposit("2026-11-07", 3_000_000), deposit("2026-11-09", 9)], 9, "2026-11-05");
    expect("smallDividend" in v).toBe(false);
    expect(w).toEqual(pw);
  });
});
