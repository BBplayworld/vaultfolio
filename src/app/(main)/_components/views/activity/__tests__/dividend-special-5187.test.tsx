// #386(5.187) 배당 탭 종목 행 특별배당 안내 1줄 — 합계 포함 문구·muted·tabular-nums·break-keep, 배지 모양 불변·sr 접미 '특별배당 포함'
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { Stock } from "@/types/asset";
import { computeDividends } from "@/lib/finance/dividend-calc";
import type { DividendPayoutResult } from "@/lib/finance/finance-service";

vi.mock("@/contexts/asset-data-context", () => ({ useAssetData: () => ({ assetData: { stocks: [], transactions: [] }, exchangeRates: { USD: 1400, JPY: 900 } }) }));

import { MonthlyDividendStocks, specialDividendNote } from "../monthly-dividend-stocks";
import { buildDividendGroups } from "../use-dividend-data";

const TODAY = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
const YEAR = TODAY.slice(0, 4);
const stock = (o: Partial<Stock>): Stock =>
  ({ id: "A", category: "domestic", name: "SK하이닉스", ticker: "000660", quantity: 2, averagePrice: 1, currentPrice: 1, currency: "KRW", purchaseDate: `${Number(YEAR) - 1}-01-01`, ...o }) as Stock;
const pay = (m: number, a: number, special = false) =>
  ({ payoutDate: `${YEAR}-${String(m).padStart(2, "0")}-01`, amountPerShare: a, frequency: "quarterly", ...(special ? { special: true } : {}) }) as DividendPayoutResult;

const render = (stocks: Stock[], payouts: DividendPayoutResult[], m?: number) => {
  const { grouped } = buildDividendGroups(stocks);
  const groups = grouped.map((g) => ({ ...g, payouts, isLoading: false }));
  const calc = computeDividends(groups.flatMap((g) => g.items.map((s) => ({ stock: s, payouts }))), [], 1400, TODAY);
  return renderToStaticMarkup(<MonthlyDividendStocks selectedMonth={m} groups={groups} calc={calc} />);
};
const note = (html: string) => html.match(/<p data-testid="dividend-special-note" class="([^"]*)">([^<]*)<\/p>/);

describe("특별배당 안내 1줄", () => {
  it("문구: 월·1주당 금액 + 포함, 여러 건은 쉼표", () => {
    expect(specialDividendNote([{ month: 12, perShare: 20000 }])).toBe("12월 특별배당 1주당 20,000원 포함");
    expect(specialDividendNote([{ month: 4, perShare: 3000 }, { month: 12, perShare: 20000 }])).toBe("4월 특별배당 1주당 3,000원, 12월 특별배당 1주당 20,000원 포함");
  });
  it("특별 회차가 있으면 muted·tabular-nums·break-keep 한 줄, 배지 sr 접미에 특별배당 포함", () => {
    const html = render([stock({})], [pay(3, 375), pay(6, 20000, true)]);
    const n = note(html)!;
    expect(n[2]).toBe("6월 특별배당 1주당 20,000원 포함");
    for (const c of ["text-xs", "text-muted-foreground", "tabular-nums", "break-keep", "col-span-full"]) expect(n[1]).toContain(c);
    expect(html).toMatch(/>6월<span class="sr-only">[^<]*, 특별배당 포함<\/span>/);
    expect(html).not.toMatch(/>3월<span class="sr-only">[^<]*특별/);
  });
  it("특별 회차 없음 → 줄 없음. 그때 보유 전인 특별 회차 → 줄 없음", () => {
    expect(note(render([stock({})], [pay(3, 375), pay(6, 375)]))).toBeNull();
    expect(note(render([stock({ purchaseDate: `${YEAR}-07-01` })], [pay(6, 20000, true), pay(9, 375)]))).toBeNull();
  });
  it("달을 고르면 그 달 특별 회차만", () => {
    const payouts = [pay(3, 375), pay(6, 20000, true)];
    expect(note(render([stock({})], payouts, 6))?.[2]).toBe("6월 특별배당 1주당 20,000원 포함");
    expect(note(render([stock({})], payouts, 3))).toBeNull();
  });
});
