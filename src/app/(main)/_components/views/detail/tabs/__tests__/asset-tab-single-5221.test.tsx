// 5.221 UI3 — 탭 전체 항목이 1개일 때만 비중 바·범례·카테고리 칩을 숨긴다(ceo-d-2030 §4 수용 기준 1~5).
// 저장 관문(saveAssetData → getAssetData)을 거쳐 읽고, 분류 탭 선택은 useState("all") 초기값으로 흉내 낸다(asset-tab-share-360과 같은 방식).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { AssetData } from "@/types/asset";

const h = vi.hoisted(() => ({ category: "all", data: null as unknown }));

vi.mock("react", async (importOriginal) => {
  const r = await importOriginal<typeof import("react")>();
  const useState = ((init: unknown) => (init === "all" ? [h.category, () => {}] : r.useState(init))) as typeof r.useState;
  return { ...r, default: { ...r, useState }, useState };
});
vi.mock("@/contexts/asset-data-context", async (importOriginal) => {
  const orig = await importOriginal<typeof import("@/contexts/asset-data-context")>();
  const rates = { USD: 1380, JPY: 900 };
  return {
    ...orig,
    useAssetData: () => {
      const data = h.data as AssetData;
      const b = orig.computeNetAsset(data, rates);
      const c = orig.computeAssetCost(data, rates);
      return {
        assetData: data, exchangeRates: rates,
        deleteCash: () => {}, deleteLoan: () => {}, deleteRealEstate: () => {}, deleteCrypto: () => {}, deleteCryptos: () => {},
        getAssetSummary: () => ({
          ...b,
          realEstateCost: c.realEstateCost, realEstateProfit: b.realEstateValue - c.realEstateCost,
          cryptoCost: c.cryptoCost, cryptoProfit: b.cryptoValue - c.cryptoCost,
        }),
      };
    },
  };
});
vi.mock("../../../../layout/navigation/navigation-context", () => ({ useAssetNavigation: () => ({ navigate: () => {} }) }));

import { saveAssetData, getAssetData } from "@/lib/asset/asset-storage";
import { CashTab } from "../cash-tab";
import { RealEstateTab } from "../real-estate-tab";
import { LoanTab } from "../loan-tab";
import { CryptoTab } from "../crypto-tab";

const D = "2026-11-28";
const cash = (id: string, name: string, type: string, balance: number) => ({ id, name, type, balance, currency: "KRW" });
const re = (id: string, name: string, type: string, purchasePrice: number, currentValue: number) =>
  ({ id, name, type, address: "", purchasePrice, currentValue, purchaseDate: D });
const loan = (id: string, name: string, type: string, balance: number) =>
  ({ id, name, type, balance, interestRate: 4, startDate: D });
const coin = (id: string, symbol: string, name: string, quantity: number, price: number) =>
  ({ id, symbol, name, quantity, averagePrice: price, currentPrice: price, purchaseDate: D });

const EMPTY = { lastUpdated: `${D}T00:00:00.000Z`, stocks: [], cash: [], realEstate: [], loans: [], crypto: [] };
const setData = (part: object) => {
  expect(saveAssetData({ ...EMPTY, ...part } as unknown as AssetData)).toBe(true);
  h.data = getAssetData();
};

beforeEach(() => {
  const store = new Map<string, string>();
  const ls = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  (globalThis as unknown as { window: unknown }).window = { localStorage: ls, dispatchEvent: () => true };
  (globalThis as unknown as { localStorage: unknown }).localStorage = ls;
  h.category = "all";
});
afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

const html = (el: React.ReactElement, category = "all") => { h.category = category; return renderToStaticMarkup(el); };
const hasBar = (s: string) => s.includes('data-testid="share-bar"') || s.includes('data-testid="share-legend"');
const rowShares = (s: string) => [...s.matchAll(/data-testid="row-share"[^>]*>([\d.]+)%</g)].map((m) => m[1]);

// 탭 4종 × 1개/2개 데이터와 칩 testId(코인 칩은 testId 없는 '암호화폐 카테고리' 라벨로 확인)
const CASES = [
  { name: "현금", el: () => <CashTab />, chip: 'data-testid="cash-category-row"', one: { cash: [cash("a", "예금A", "deposit", 1_000_000)] }, two: { cash: [cash("a", "예금A", "deposit", 1_000_000), cash("b", "입출금B", "bank", 1_000_000)] } },
  { name: "대출", el: () => <LoanTab />, chip: 'data-testid="loan-category-row"', one: { loans: [loan("a", "신용A", "credit", 1_000_000)] }, two: { loans: [loan("a", "신용A", "credit", 1_000_000), loan("b", "신용B", "credit", 1_000_000)] } },
  { name: "부동산", el: () => <RealEstateTab />, chip: 'data-testid="realestate-category-row"', one: { realEstate: [re("a", "아파트A", "apartment", 100, 200)] }, two: { realEstate: [re("a", "아파트A", "apartment", 100, 200), re("b", "토지B", "land", 100, 200)] } },
  { name: "코인", el: () => <CryptoTab />, chip: 'aria-label="암호화폐 카테고리"', one: { crypto: [coin("a", "BTC", "비트코인", 1, 1000)] }, two: { crypto: [coin("a", "BTC", "비트코인", 1, 1000), coin("b", "ETH", "이더리움", 1, 1000)] } },
] as const;

describe.each(CASES)("$name — 항목 수에 따른 비중 바·칩", ({ el, chip, one, two }) => {
  it("1개: 막대·범례·칩 DOM 0, 카드 % 100.0 유지", () => {
    setData(one);
    const s = html(el());
    expect(hasBar(s)).toBe(false);
    expect(s).not.toContain(chip);
    expect(rowShares(s)).toEqual(["100.0"]);
  });
  it("2개: 막대·범례·칩 표시, 카드 % 50.0 두 개", () => {
    setData(two);
    const s = html(el());
    expect(hasBar(s)).toBe(true);
    expect(s).toContain(chip);
    expect(rowShares(s)).toEqual(["50.0", "50.0"]);
  });
  it("2→1 삭제: 1개로 줄면 막대·칩이 사라지고 목록 1개(빈 목록 0)", () => {
    setData(two);
    expect(hasBar(html(el()))).toBe(true);
    setData(one);
    const s = html(el());
    expect(hasBar(s)).toBe(false);
    expect(rowShares(s)).toHaveLength(1);
    expect(s).not.toContain("등록된");
  });
  it("1→2 추가: 즉시 막대·칩이 나타난다", () => {
    setData(one);
    expect(hasBar(html(el()))).toBe(false);
    setData(two);
    const s = html(el());
    expect(hasBar(s)).toBe(true);
    expect(s).toContain(chip);
  });
  it("0개: 현행 빈 상태", () => {
    setData({});
    const s = html(el());
    expect(s).toContain("등록된");
    expect(hasBar(s)).toBe(false);
  });
});

describe("필터로 1개만 걸러도(탭 전체 3개) 칩 줄·막대가 유지된다 — '전체'로 돌아갈 길", () => {
  it("현금 '입출금' 칩 선택(해당 1개)", () => {
    setData({ cash: [cash("a", "예금A", "deposit", 1_000_000), cash("b", "입출금B", "bank", 1_000_000), cash("c", "예금C", "deposit", 1_000_000)] });
    const s = html(<CashTab />, "bank");
    expect(s).toContain('data-testid="cash-category-row"');
    expect(hasBar(s)).toBe(true);
    expect(rowShares(s)).toEqual(["100.0"]);
  });
  it("대출 '부동산담보' 칩 선택(해당 1개)", () => {
    setData({ loans: [loan("a", "신용A", "credit", 1_000_000), loan("b", "신용B", "credit", 1_000_000), loan("c", "담보C", "mortgage-home", 1_000_000)] });
    const s = html(<LoanTab />, "mortgage-home");
    expect(s).toContain('data-testid="loan-category-row"');
    expect(hasBar(s)).toBe(true);
  });
});
