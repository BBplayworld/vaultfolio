// 다 판 종목(#576, 5.258) — 0주 판정과 표시용 분리. 순수 함수, 저장값은 건드리지 않는다.
// 판정 기준은 목록·칩·인증카드·맞추기가 모두 isSoldOutQty 하나를 쓴다(같은 기준 — 화면마다 다르면 안 된다).
import type { Stock } from "@/types/asset";
import { sameQty } from "./resync/merge";

/** 수량이 0주인가 — 기존 sameQty 허용 오차(1e-6)를 그대로 쓴다. 소수점 매도 잔량(1e-10)도 0주 */
export const isSoldOutQty = (q: number): boolean => sameQty(q, 0);

/** 표시 묶음이 다 판 묶음인가 — 묶음 수량 합이 0주이고 상장폐지·거래정지 항목이 하나도 없을 때 */
export function isSoldOutGroup(items: Stock[]): boolean {
  if (items.length === 0) return false;
  if (items.some((s) => s.inactiveStatus)) return false;
  return isSoldOutQty(items.reduce((sum, s) => sum + s.quantity, 0));
}

/**
 * 묶음 대표(mergedStocks)를 보유 중 / 다 판으로 나눈다. 대표 순서는 그대로 유지한다.
 * groupedStocks·groupKeyOf는 useFilteredStockData가 만든 것을 그대로 받는다(묶음 전체 항목은 건드리지 않는다).
 */
export function partitionSoldOut(
  reps: Stock[],
  groupedStocks: Map<string, Stock[]>,
  groupKeyOf: (s: Stock) => string,
): { held: Stock[]; soldOut: Stock[] } {
  const held: Stock[] = [];
  const soldOut: Stock[] = [];
  for (const rep of reps) {
    const items = groupedStocks.get(groupKeyOf(rep)) ?? [rep];
    (isSoldOutGroup(items) ? soldOut : held).push(rep);
  }
  return { held, soldOut };
}

/** 보유 중인 묶음(티커+분류 단위)이 하나 이상 있는 분류 값 집합 — 카테고리 칩 노출 기준 */
export function heldCategories(stocks: Stock[]): Set<string> {
  const groups = new Map<string, Stock[]>();
  for (const s of stocks) {
    const key = s.ticker ? `${s.ticker}:${s.category}` : s.id;
    const arr = groups.get(key);
    if (arr) arr.push(s);
    else groups.set(key, [s]);
  }
  const cats = new Set<string>();
  for (const items of groups.values()) {
    if (!isSoldOutGroup(items)) cats.add(items[0].category);
  }
  return cats;
}

/**
 * 펼침 표시용 하위 항목 — 보유 묶음 안의 0주 항목만 뺀다. 전부 0주면(상장폐지 묶음 등) 그대로 둔다.
 * 수정·삭제·분할·거래내역에 넘기는 groupItems에는 쓰지 않는다(숨은 항목이 저장 때 사라진다).
 */
export function visibleSubItems(items: Stock[]): Stock[] {
  const shown = items.filter((s) => !isSoldOutQty(s.quantity));
  return shown.length > 0 ? shown : items;
}
