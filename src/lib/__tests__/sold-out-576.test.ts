// #576(5.258) 다 판 종목 — 판정 함수·분리·칩 기준·하위 항목 필터, 호출처가 같은 판정 함수를 쓰는지(수용 1·4·5·10)
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import type { Stock } from "@/types/asset";
import { heldCategories, isSoldOutGroup, isSoldOutQty, partitionSoldOut, visibleSubItems } from "../asset/sold-out";

const mk = (id: string, ticker: string, quantity: number, o: Partial<Stock> = {}): Stock => ({
  id, category: "domestic", name: `이름${id}`, ticker, quantity, averagePrice: quantity ? 100 : 0, currentPrice: 100, currency: "KRW", purchaseDate: "2026-01-01", ...o,
} as Stock);
const groupBy = (stocks: Stock[], keyOf: (s: Stock) => string) => {
  const m = new Map<string, Stock[]>();
  for (const s of stocks) m.set(keyOf(s), [...(m.get(keyOf(s)) ?? []), s]);
  return m;
};
const tickerKey = (s: Stock) => (s.ticker ? `t:${s.ticker}` : s.id);
const catKey = (s: Stock) => (s.ticker ? `${s.ticker}:${s.category}` : s.id);
const reps = (stocks: Stock[], keyOf: (s: Stock) => string) => {
  const g = groupBy(stocks, keyOf);
  return { g, reps: [...g.values()].map((items) => ({ ...items[0], quantity: items.reduce((a, s) => a + s.quantity, 0) })) };
};

describe("isSoldOutQty (수용 10)", () => {
  it.each([[0, true], [1e-10, true], [-1e-10, true], [5e-7, true], [1e-6, false], [0.5, false], [1, false]])("%s -> %s", (q, want) => {
    expect(isSoldOutQty(q)).toBe(want);
  });
});

describe("partitionSoldOut (수용 1·4)", () => {
  it("전량 매도 종목은 다 판으로 빠지고 순서는 유지된다", () => {
    const stocks = [mk("a", "000001", 10), mk("b", "000002", 0), mk("c", "000003", 3)];
    const { g, reps: r } = reps(stocks, tickerKey);
    const { held, soldOut } = partitionSoldOut(r, g, tickerKey);
    expect(held.map((s) => s.id)).toEqual(["a", "c"]);
    expect(soldOut.map((s) => s.id)).toEqual(["b"]);
  });
  it("A증권 5주 + B증권 0주 묶음은 보유로 남는다", () => {
    const stocks = [mk("a", "000001", 5, { broker: "A" }), mk("b", "000001", 0, { broker: "B" })];
    const { g, reps: r } = reps(stocks, tickerKey);
    const { held, soldOut } = partitionSoldOut(r, g, tickerKey);
    expect(held).toHaveLength(1);
    expect(soldOut).toHaveLength(0);
  });
  it("상장폐지·거래정지 항목이 있는 0주 묶음은 목록에 남는다", () => {
    const stocks = [mk("a", "000001", 0, { inactiveStatus: "delisted" })];
    const { g, reps: r } = reps(stocks, tickerKey);
    expect(isSoldOutGroup(stocks)).toBe(false);
    expect(partitionSoldOut(r, g, tickerKey).held).toHaveLength(1);
  });
  it("분류 탭 키(티커+분류)로 묶으면 같은 티커라도 분류별로 판정한다", () => {
    const stocks = [mk("a", "000001", 5, { category: "domestic" }), mk("b", "000001", 0, { category: "isa" })];
    const { g, reps: r } = reps(stocks, catKey);
    const { held, soldOut } = partitionSoldOut(r, g, catKey);
    expect(held.map((s) => s.category)).toEqual(["domestic"]);
    expect(soldOut.map((s) => s.category)).toEqual(["isa"]);
  });
  it("미세 잔량 1e-10은 다 판", () => {
    const stocks = [mk("a", "000001", 1e-10)];
    const { g, reps: r } = reps(stocks, tickerKey);
    expect(partitionSoldOut(r, g, tickerKey).soldOut).toHaveLength(1);
  });
});

describe("heldCategories — 칩 기준 (수용 5)", () => {
  it("0주만 남은 분류는 빠진다", () => {
    const stocks = [mk("a", "000001", 5), mk("b", "000002", 0, { category: "isa" }), mk("c", "AAPL", 2, { category: "foreign" })];
    expect([...heldCategories(stocks)].sort()).toEqual(["domestic", "foreign"]);
  });
  it("모두 0주면 빈 집합", () => {
    expect(heldCategories([mk("a", "000001", 0)]).size).toBe(0);
  });
  it("티커 없는 수동 종목·상장폐지 0주 묶음은 분류가 유지된다", () => {
    const stocks = [mk("u", "", 3, { category: "unlisted" }), mk("d", "000009", 0, { inactiveStatus: "delisted" })];
    expect([...heldCategories(stocks)].sort()).toEqual(["domestic", "unlisted"]);
  });
});

describe("visibleSubItems — 펼침 표시만 거른다 (수용 4)", () => {
  it("0주 하위 항목을 빼고, 입력 배열은 바꾸지 않는다", () => {
    const items = [mk("a", "000001", 5, { broker: "A" }), mk("b", "000001", 0, { broker: "B" })];
    expect(visibleSubItems(items).map((s) => s.id)).toEqual(["a"]);
    expect(items).toHaveLength(2);
  });
  it("전부 0주면 그대로 둔다", () => {
    const items = [mk("a", "000001", 0, { inactiveStatus: "halted" })];
    expect(visibleSubItems(items)).toBe(items);
  });
});

describe("판정 함수 단일 사용 (수용 10)", () => {
  const read = (p: string) => readFileSync(p, "utf8");
  it("목록·칩(sold-out.ts)과 맞추기 diff가 같은 isSoldOutQty를 쓰고 직비교가 없다", () => {
    const lib = read("src/lib/asset/sold-out.ts");
    const diff = read("src/lib/asset/resync/diff.ts");
    const tab = read("src/app/(main)/_components/views/detail/tabs/stock-tab.tsx");
    expect(diff).toMatch(/import \{ isSoldOutQty \} from "\.\.\/sold-out"/);
    expect(diff).toContain("isSoldOutQty(e.quantity)");
    expect(diff).not.toMatch(/quantity === 0|quantity > 0/);
    expect(lib).toContain("sameQty(q, 0)");
    expect(tab).toMatch(/from "@\/lib\/asset\/sold-out"/);
    expect(tab).toContain("heldCategories(assetData.stocks)");
    expect(tab).toContain("partitionSoldOut(");
    expect(tab).toContain("visibleSubItems(groupItems)");
  });
});
