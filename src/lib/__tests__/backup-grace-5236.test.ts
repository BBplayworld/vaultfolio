// 5.236 A — 백업 안내 유예는 '마지막 저장'이 아니라 자산 등록일 기준. 저장 쓰기 0·저장 키 diff 0
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../analytics/ga", () => ({ track: () => {} }));
import { STORAGE_KEYS } from "@/lib/local-storage";
import { getAssetData, saveAssetData } from "../asset/asset-storage";
import { markBackedUp, setPersistDenied } from "../asset/backup-status";
import { pickHomeTip } from "../home-tip";
import * as ht from "../home-tip";
import { msOf } from "../report/__tests__/first-record-fixture";

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-05T03:00:00Z").getTime();
const TODAY = "2026-12-05";
let store: Record<string, string>;

beforeEach(() => {
  store = {};
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.stubGlobal("window", {});
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => { store[k] = v; },
    removeItem: (k: string) => { delete store[k]; },
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const dateAgo = (n: number) => new Date(NOW - n * DAY + 9 * 3_600_000).toISOString().slice(0, 10);
const withCash = (id: string) => ({
  lastUpdated: "", stocks: [], crypto: [], realEstate: [], loans: [], physicalAssets: [],
  cash: [{ id, type: "bank", name: "생활비", balance: 1_000_000, currency: "KRW" }],
}) as never;

/** 저장 → 1시간 뒤 읽기 — 시세 반영 등으로 lastUpdated가 방금 갱신된 상태를 재현 */
const savedRecently = (ids: string[]) => {
  const data = withCash(ids[0]);
  (data as { cash: unknown[] }).cash = ids.map((id) => ({ id, type: "bank", name: id, balance: 1, currency: "KRW" }));
  saveAssetData(data);
  vi.setSystemTime(NOW + 3_600_000);
  return getAssetData();
};
const pick = (assetData: ReturnType<typeof getAssetData>, syncArmed = false) =>
  pickHomeTip({ assetData, hasAssets: true, syncArmed, today: TODAY });

describe("백업 안내 유예 기준 = 자산 등록일", () => {
  it("등록 30일 전·백업 이력 없음·방금 저장 → 백업 팁", () => {
    const a = savedRecently([`cash_${msOf(dateAgo(30))}`]);
    expect(pick(a)?.kind).toBe("backup");
  });
  it("등록 3일 전이면 유예 중 → 백업 팁 아님", () => {
    const a = savedRecently([`cash_${msOf(dateAgo(3))}`]);
    expect(pick(a)?.kind).not.toBe("backup");
  });
  it("가장 이른 등록일 기준(여러 자산)", () => {
    const a = savedRecently([`cash_${msOf(dateAgo(2))}`, `cash_${msOf(dateAgo(20))}`]);
    expect(pick(a)?.kind).toBe("backup");
  });
  it("저장 보호 거부 기기 1일 경계", () => {
    setPersistDenied(true);
    expect(pick(savedRecently([`cash_${msOf(dateAgo(2))}`]))?.kind).toBe("backup");
  });
  it("읽을 수 있는 id 0(데모·미리보기)이면 lastUpdated 폴백 — 방금 저장이면 팁 아님", () => {
    const a = savedRecently(["demo-cash-1"]);
    expect(pick(a)?.kind).not.toBe("backup");
    expect(ht.backupGraceStartIso(a, TODAY)).toBe(a.lastUpdated);
  });
  it("백업 이력 있음·동기화 연결은 diff 0", () => {
    const a = savedRecently([`cash_${msOf(dateAgo(30))}`]);
    markBackedUp();
    expect(pick(a)?.kind).not.toBe("backup");
    store = {};
    expect(pick(a, true)?.kind).not.toBe("backup");
  });
  it("저장 쓰기 0 — 판정이 localStorage를 바꾸지 않는다", () => {
    const a = savedRecently([`cash_${msOf(dateAgo(30))}`]);
    const before = JSON.stringify(store);
    pick(a);
    expect(JSON.stringify(store)).toBe(before);
    expect(Object.keys(store)).not.toContain(STORAGE_KEYS.backup);
  });
});
