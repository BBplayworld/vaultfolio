// 5.205 #430 — 10원 미만이라 숨긴 원인 금액은 '기록 안 된 변화'에 더해 화면 항목 합 = Δ순자산
import { describe, expect, it } from "vitest";
import { mapSettlementCauses, splitLoanCause } from "../settlement";
import { groupYearSettlement } from "../year-settlement";

const effects = (price: number, fx: number, valuation: number, income: number) => [
  { key: "price" as const, amount: price },
  { key: "fx" as const, amount: fx },
  { key: "price:realEstate" as const, amount: valuation },
  { key: "income" as const, amount: income },
];
const sum = (cs: { amount: number }[]) => cs.reduce((s, c) => s + c.amount, 0);

describe("월 결산 — 소액 숨김분 합산", () => {
  it("재현: price 100000 + fx 9 + valuation 9 + income 9, Δ=100027 → 합 = Δ, 기록 안 된 변화 27", () => {
    const r = mapSettlementCauses(effects(100000, 9, 9, 9), { deltaNet: 100027, cashTracked: true });
    expect(sum(r.causes)).toBe(100027);
    expect(r.causes.find((c) => c.key === "unrecorded")?.amount).toBe(27);
    expect(r.causes.map((c) => c.key)).toEqual(["price", "unrecorded"]);
  });
  it("합이 10원 미만이면 그 줄을 새로 만들지 않고 차이는 10원 미만", () => {
    const r = mapSettlementCauses(effects(100000, 3, 2, 1), { deltaNet: 100006, cashTracked: true });
    expect(r.causes.map((c) => c.key)).toEqual(["price"]);
    expect(Math.abs(r.deltaNet - sum(r.causes))).toBeLessThan(10);
  });
  it("숨긴 값이 반대 부호면 서로 상쇄 — 남는 9원은 줄을 만들지 않고 차이 10원 미만", () => {
    const r = mapSettlementCauses(effects(100000, 9, -9, 9), { deltaNet: 100009, cashTracked: true });
    expect(r.causes.map((c) => c.key)).toEqual(["price"]);
    expect(Math.abs(r.deltaNet - sum(r.causes))).toBeLessThan(10);
  });
  it("임의 조합에서도 표시 합과 Δ의 차이는 10원 미만", () => {
    for (const [p, f, v, i, d] of [[50000, 7, -8, 9, 49990], [0, 5, 5, 5, 20], [-20000, 9, 9, -9, -20000], [300, 9, 9, 9, 330]] as const) {
      const r = mapSettlementCauses(effects(p, f, v, i), { deltaNet: d, cashTracked: true });
      expect(Math.abs(r.deltaNet - sum(r.causes))).toBeLessThan(10);
    }
  });
});

describe("연 결산 — 숨긴 불어난 돈 합산", () => {
  it("불어난 돈 합 |<10|이면 묶음을 숨기고 기록 안 된 변화에 더한다(합 ≥ 10일 때만 행 표시)", () => {
    const g = groupYearSettlement({ deltaNet: 1000, showUnrecordedHint: false, causes: [{ key: "price", amount: 6, estimated: false }, { key: "fx", amount: 6, estimated: false }, { key: "unrecorded", amount: 988, estimated: false }] });
    expect(g.growth?.amount).toBe(12);
    const g2 = groupYearSettlement({ deltaNet: 1000, showUnrecordedHint: false, causes: [{ key: "price", amount: 15, estimated: false }, { key: "fx", amount: -10, estimated: false }, { key: "income", amount: 995, estimated: false }] });
    expect(g2.growth).toBeNull(); // 합 5
    expect(g2.unrecorded).toBeNull(); // 5 < 10 — 새 행을 만들지 않음
    const g3 = groupYearSettlement({ deltaNet: 1000, showUnrecordedHint: false, causes: [{ key: "price", amount: 15, estimated: false }, { key: "fx", amount: -10, estimated: false }, { key: "unrecorded", amount: 6, estimated: false }, { key: "income", amount: 989, estimated: false }] });
    expect(g3.unrecorded?.amount).toBe(11);
  });
  it("월 매핑 → 연 묶음 end-to-end: 소액이 모두 기록 안 된 변화로 모여 Δ와 10원 미만 차이", () => {
    const m = mapSettlementCauses(effects(100000, 9, 9, 9), { deltaNet: 100027, cashTracked: true });
    const g = groupYearSettlement(m);
    const shown = (g.income ?? 0) + (g.growth?.amount ?? 0) + (g.loan ?? 0) + (g.unrecorded?.amount ?? 0);
    expect(Math.abs(m.deltaNet - shown)).toBeLessThan(10);
  });
});

describe("연 결산 파이프라인 — 항등식 잔차(qa D-2)", () => {
  const yearShown = (p: number, f: number, v: number, i: number, d: number) => {
    const m = splitLoanCause(mapSettlementCauses(effects(p, f, v, i), { deltaNet: d, cashTracked: true }), { interest: 0, debtIncrease: 0 });
    const g = groupYearSettlement(m);
    return { m, shown: (g.income ?? 0) + (g.growth?.amount ?? 0) + (g.loan ?? 0) + (g.unrecorded?.amount ?? 0) };
  };
  it("재현 1: price 14, fx -1, valuation -20, income 13, Δ=-2 → 차이 < 10", () => {
    const { m, shown } = yearShown(14, -1, -20, 13, -2);
    expect(Math.abs(m.deltaNet - shown)).toBeLessThan(10);
  });
  it("재현 2: price 6, fx -11, valuation 14, income -2, Δ=10 → 차이 < 10", () => {
    const { m, shown } = yearShown(6, -11, 14, -2, 10);
    expect(Math.abs(m.deltaNet - shown)).toBeLessThan(10);
  });
  it("난수 속성(시드 고정 20000건): 월·연 모두 |표시 합 − Δ| < 10", () => {
    let seed = 20261204;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    const pick = () => Math.round((rnd() - 0.5) * (rnd() < 0.5 ? 60 : 200000));
    for (let n = 0; n < 20000; n++) {
      const [p, f, v, i] = [pick(), pick(), pick(), pick()];
      const d = p + f + v + i + Math.round((rnd() - 0.5) * (rnd() < 0.5 ? 40 : 2000));
      const mapped = mapSettlementCauses(effects(p, f, v, i), { deltaNet: d, cashTracked: true });
      const split = splitLoanCause(mapped, { interest: rnd() * 30, debtIncrease: Math.round(rnd() * 30) });
      const monthSum = split.causes.reduce((s, c) => s + c.amount, 0);
      expect(Math.abs(split.deltaNet - monthSum), `m ${p} ${f} ${v} ${i} ${d}`).toBeLessThan(10);
      const g = groupYearSettlement(split);
      const yearSum = (g.income ?? 0) + (g.growth?.amount ?? 0) + (g.loan ?? 0) + (g.unrecorded?.amount ?? 0);
      expect(Math.abs(split.deltaNet - yearSum), `y ${p} ${f} ${v} ${i} ${d}`).toBeLessThan(10);
    }
  });
});
