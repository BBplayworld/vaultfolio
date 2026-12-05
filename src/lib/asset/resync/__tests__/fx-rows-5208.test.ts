// 5.208: 행별 매입 환율(기존 행 수정·일괄은 새 USD만)과 JPY 새 종목 통화·환율 회귀
import { describe, expect, it } from "vitest";
import { applyResync, computeDiff, defaultRemoveIds, mergeScreens, resolveScreens } from "..";
import { buildResyncUndoEntries, planUndo } from "../undo";
import { emptySel, row, screen, st, TODAY, USD } from "./fixtures";
import type { AssetData } from "@/types/asset";

const NOW = 1_700_000_000_000;
function go(existing: ReturnType<typeof st>[], items: ReturnType<typeof row>[], sel: (d: ReturnType<typeof computeDiff>) => object = () => ({}), jpyRate = 900) {
  const resolved = resolveScreens([screen(0, items)], existing, { usdRate: USD, brokerOverrides: { 0: "토스증권" } });
  const diff = computeDiff(existing, mergeScreens(resolved), resolved);
  const s = { ...emptySel(), remove: defaultRemoveIds(diff), include: new Set(diff.rows.map((r) => r.rowId)), ...sel(diff) };
  return { resolved, diff, result: applyResync(existing, diff, s, { today: TODAY, usdRate: USD, jpyRate, now: NOW }) };
}

describe("JPY 새 종목 (5.208)", () => {
  const jpy = row("7203", 10, 2500, { originalCurrency: "JPY", currency: "JPY" });
  it("currency JPY 유지, 환율은 100엔당 원화", () => {
    const { resolved, result } = go([], [jpy], () => ({ fx: 1350 }));
    expect(resolved[0].items[0].currency).toBe("JPY");
    const s = result.stocks[0];
    expect(s.currency).toBe("JPY");
    expect(s.averagePrice).toBe(2500);
    expect(s.purchaseExchangeRate).toBe(900); // 일괄 USD 값(1350)은 JPY에 쓰지 않는다
  });
  it("행별 값이 있으면 JPY 새 행에 그 값", () => {
    const { result } = go([], [jpy], (d) => ({ fxRow: { [d.rows[0].rowId]: 920 } }));
    expect(result.stocks[0].purchaseExchangeRate).toBe(920);
  });
  it("USD 새 행은 main과 같다(통화 USD, 일괄 칸 > 오늘 환율)", () => {
    expect(go([], [row("AAPL", 1, 100)]).result.stocks[0]).toMatchObject({ currency: "USD", purchaseExchangeRate: USD });
    expect(go([], [row("AAPL", 1, 100)], () => ({ fx: 1350 })).result.stocks[0].purchaseExchangeRate).toBe(1350);
  });
});

describe("행별 매입 환율 (5.208)", () => {
  const ex = [st("a", "AAPL", "foreign", "토스증권", 10, 100), st("b", "MSFT", "foreign", "토스증권", 5, 200), st("k", "005930", "domestic", "토스증권", 3, 70000)];
  const items = [row("AAPL", 10, 100), row("MSFT", 7, 200), row("005930", 3, 70000)];

  it("일괄 칸은 기존 행을 바꾸지 않고, 손대지 않은 행 저장값은 그대로", () => {
    const { result } = go(ex, items, () => ({ fx: 1350 }));
    expect(result.stocks.find((s) => s.id === "a")).toBe(ex[0]);
    expect(result.stocks.find((s) => s.id === "b")!.purchaseExchangeRate).toBe(1300);
    expect(result.stocks.find((s) => s.id === "k")!.purchaseExchangeRate).toBeUndefined();
  });
  it("수량 변경 행에 행별 값 입력 시 그 행만 바뀜", () => {
    const { result, diff } = go(ex, items, (d) => ({ fxRow: { [d.rows.find((r) => r.item!.ticker === "MSFT")!.rowId]: 1320 } }));
    expect(result.stocks.find((s) => s.id === "b")).toMatchObject({ quantity: 7, purchaseExchangeRate: 1320 });
    expect(result.stocks.find((s) => s.id === "a")!.purchaseExchangeRate).toBe(1300);
    expect(diff.rows).toHaveLength(3);
  });
  it("수량 불변 행은 환율만 바뀌고 변경 1건, 되돌리면 원복", () => {
    const { result } = go(ex, items, (d) => ({ fxRow: { [d.rows.find((r) => r.item!.ticker === "AAPL")!.rowId]: 1310 } }));
    const a = result.stocks.find((s) => s.id === "a")!;
    expect(a).toEqual({ ...ex[0], purchaseExchangeRate: 1310 });
    expect(result.counts.change).toBe(2);
    const before = { stocks: ex, crypto: [], transactions: [], loans: [] } as unknown as AssetData;
    const after = { ...before, stocks: result.stocks } as AssetData;
    const undone = planUndo(buildResyncUndoEntries(before, after), after);
    expect(undone.data.stocks.find((s) => s.id === "a")!.purchaseExchangeRate).toBe(1300);
  });
  it("저장값과 같거나 0·국내 행 값은 무시", () => {
    const { result } = go(ex, items, (d) => ({ fxRow: { [d.rows.find((r) => r.item!.ticker === "AAPL")!.rowId]: 1300, [d.rows.find((r) => r.item!.ticker === "005930")!.rowId]: 1400 } }));
    expect(result.stocks.find((s) => s.id === "a")).toBe(ex[0]);
    expect(result.stocks.find((s) => s.id === "k")).toBe(ex[2]);
  });
  it("JPY 기존 행: 920 저장", () => {
    const j = [st("j", "7203", "foreign", "토스증권", 10, 2500, { currency: "JPY", purchaseExchangeRate: 900 })];
    const { result } = go(j, [row("7203", 10, 2500, { originalCurrency: "JPY" })], (d) => ({ fxRow: { [d.rows[0].rowId]: 920 } }));
    expect(result.stocks[0]).toMatchObject({ currency: "JPY", purchaseExchangeRate: 920 });
  });
});
