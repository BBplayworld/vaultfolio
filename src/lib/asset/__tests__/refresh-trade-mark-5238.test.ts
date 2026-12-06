// 5.238 2단계 — 거래 저장이 '맞춘 날'을 남기는 경로(notify:false)와 데이터 안전(기존 메타 키 재사용, 스키마 0)
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { STORAGE_KEYS } from "@/lib/local-storage";
import { markCategoryRefreshed, restoreCategoryRefreshed, lastRefreshedAt, CATEGORY_REFRESHED_EVENT } from "../asset-refresh-status";

const store = new Map<string, string>();
const events: string[] = [];
beforeEach(() => {
  store.clear();
  events.length = 0;
  const win = { dispatchEvent: (e: Event) => { events.push(e.type); return true; } } as unknown as Window & typeof globalThis;
  (globalThis as unknown as { window: unknown }).window = win;
  (globalThis as unknown as { localStorage: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
});
const meta = () => JSON.parse(store.get(STORAGE_KEYS.assetRefresh) ?? "{}");

describe("거래 저장 기록(notify:false) 데이터 안전", () => {
  it("대상 자산군 1개 키만 바뀌고 다른 자산군·nudgeShownOn·brokers·알 수 없는 필드는 보존, 신호 0", () => {
    const before = { categories: { stock: "2026-11-01T00:00:00.000Z", cash: "2026-11-02T00:00:00.000Z" }, nudgeShownOn: "2026-12-05", brokers: { stock: [{ broker: "A", category: "domestic", date: "2026-11-01", count: 1 }] }, future: { x: 1 } };
    store.set(STORAGE_KEYS.assetRefresh, JSON.stringify(before));
    markCategoryRefreshed("loan", { notify: false });
    const after = meta();
    expect(Object.keys(after.categories).sort()).toEqual(["cash", "loan", "stock"]);
    expect(after.categories.stock).toBe(before.categories.stock);
    expect(after.categories.cash).toBe(before.categories.cash);
    expect(after.nudgeShownOn).toBe("2026-12-05");
    expect(after.brokers).toEqual(before.brokers);
    expect(after.future).toEqual({ x: 1 });
    expect(events).not.toContain(CATEGORY_REFRESHED_EVENT);
  });
  it("구버전 메타(categories 없음·손상)에서도 안전, 새 키·스키마 추가 없음", () => {
    markCategoryRefreshed("stock", { notify: false });
    expect(Object.keys(meta())).toEqual(["categories"]);
    store.set(STORAGE_KEYS.assetRefresh, "null");
    markCategoryRefreshed("cash", { notify: false });
    expect(Object.keys(meta().categories)).toEqual(["cash"]);
    store.set(STORAGE_KEYS.assetRefresh, "{깨짐");
    expect(() => markCategoryRefreshed("crypto", { notify: false })).not.toThrow();
  });
  it("롤백: 되돌리기는 적용값과 같을 때만 원복(사이에 거래 저장이 있으면 지우지 않음)", () => {
    const prev = "2026-11-01T00:00:00.000Z";
    store.set(STORAGE_KEYS.assetRefresh, JSON.stringify({ categories: { stock: prev } }));
    const applied = markCategoryRefreshed("stock");
    expect(restoreCategoryRefreshed("stock", prev, applied)).toBe(true);
    expect(lastRefreshedAt("stock")).toBe(prev);
    const applied2 = markCategoryRefreshed("stock");
    store.set(STORAGE_KEYS.assetRefresh, JSON.stringify({ categories: { stock: "2099-01-01T00:00:00.000Z" } })); // 사이의 거래 저장
    expect(restoreCategoryRefreshed("stock", prev, applied2)).toBe(false);
  });
});

const F = path.join(__dirname, "../../../app/(main)/_components/forms/");
const src = (p: string) => readFileSync(F + p, "utf8");

describe("거래 저장 6경로가 대상 자산군 1개만 notify:false로 기록", () => {
  const cases: [string, string, number][] = [
    ["trade/trade-input.tsx", "stock", 2],
    ["trade/trade-screenshot-import.tsx", "stock", 1],
    ["asset-update/input/crypto-tx-input.tsx", "crypto", 1],
    ["trade/crypto-trade-screenshot-import.tsx", "crypto", 2], // 기존 2곳 유지
    ["asset-update/input/cash-tx-input.tsx", "cash", 1],
    ["asset-update/input/loan-tx-input.tsx", "loan", 1],
  ];
  for (const [file, cat, n] of cases) {
    it(`${file} → ${cat} ×${n}`, () => {
      const s = src(file);
      expect(s.match(new RegExp(`markCategoryRefreshed\\("${cat}", \\{ notify: false \\}\\)`, "g"))).toHaveLength(n);
    });
  }
  it("연결 계좌 자동 차감·가산·거래 삭제 경로는 기록하지 않는다", () => {
    for (const f of ["asset-update/input/cash-tx-input.tsx", "asset-update/input/loan-tx-input.tsx"]) {
      expect(src(f).match(/markCategoryRefreshed\(/g)).toHaveLength(1);
    }
    expect(src("trade/trade-input.tsx")).not.toMatch(/markCategoryRefreshed\("(cash|loan)"/);
  });
});
