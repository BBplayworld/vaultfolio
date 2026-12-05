// 5.220 ⓐ 저장 보호 거부 기기는 백업 안내를 앞당긴다 — 새 저장 키 0(기존 backup 메타에 1비트), 허용 기기 현행 동일
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../analytics/ga", () => ({ track: () => {} }));
import { ensureStoragePersist, resetStoragePersistForTest } from "../pwa/persist-storage";
import { STORAGE_KEYS } from "@/lib/local-storage";
import {
  daysSinceBackup, isBackupStale, isPersistDenied, markBackedUp, setPersistDenied, shouldShowBackupNudge, clearBackupStatus,
} from "../asset/backup-status";

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-05T03:00:00Z").getTime();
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

const nudge = (agoDays: number) =>
  shouldShowBackupNudge({ hasAssets: true, syncArmed: false, assetLastUpdated: new Date(NOW - agoDays * DAY).toISOString() });

describe("persistDenied 플래그", () => {
  it("기본 false, 거부 기록 후 true, 허용 기록 후 키 값에서 제거", () => {
    expect(isPersistDenied()).toBe(false);
    setPersistDenied(true);
    expect(isPersistDenied()).toBe(true);
    setPersistDenied(false);
    expect(isPersistDenied()).toBe(false);
    expect(JSON.parse(store[STORAGE_KEYS.backup])).toEqual({});
  });
  it("새 저장 키 0 — 기존 backup 키 하나만 쓴다", () => {
    setPersistDenied(true);
    expect(Object.keys(store)).toEqual([STORAGE_KEYS.backup]);
  });
  it("백업 시각을 지우지 않는다(병합 쓰기)", () => {
    markBackedUp();
    setPersistDenied(true);
    expect(daysSinceBackup()).toBe(0);
    markBackedUp();
    expect(isPersistDenied()).toBe(true);
  });
  it("모든 데이터 삭제(clearBackupStatus)는 플래그도 지운다 — 다음 로드에서 다시 요청", () => {
    setPersistDenied(true);
    clearBackupStatus();
    expect(isPersistDenied()).toBe(false);
  });
});

describe("shouldShowBackupNudge 시점", () => {
  it("허용(기본) 기기: 현행 — 이력 없음 7일 유예, 백업 후 30일", () => {
    expect(nudge(2)).toBe(false);
    expect(nudge(7)).toBe(true);
  });
  it("거부 기기: 이력 없음 1일 지나면 노출, 같은 날 신규는 제외", () => {
    setPersistDenied(true);
    expect(nudge(0)).toBe(false);
    expect(nudge(1)).toBe(true);
  });
  it("거부 기기: 백업 후 7일, 허용 기기는 7일엔 아직 안 뜬다", () => {
    store[STORAGE_KEYS.backup] = JSON.stringify({ lastBackupAt: new Date(NOW - 8 * DAY).toISOString() });
    expect(nudge(100)).toBe(false);
    expect(isBackupStale()).toBe(false);
    setPersistDenied(true);
    expect(nudge(100)).toBe(true);
    expect(isBackupStale()).toBe(true);
  });
  it("동기화 연결·자산 없음·오늘 이미 노출은 거부 기기도 제외", () => {
    setPersistDenied(true);
    expect(shouldShowBackupNudge({ hasAssets: true, syncArmed: true, assetLastUpdated: new Date(NOW - 5 * DAY).toISOString() })).toBe(false);
    expect(shouldShowBackupNudge({ hasAssets: false, syncArmed: false, assetLastUpdated: new Date(NOW - 5 * DAY).toISOString() })).toBe(false);
    store[STORAGE_KEYS.backup] = JSON.stringify({ persistDenied: true, nudgeShownOn: "2026-12-05" });
    expect(nudge(5)).toBe(false);
  });
});

describe("ensureStoragePersist → 플래그 연결", () => {
  const nav = (persist: () => Promise<boolean>, persisted = false) =>
    vi.stubGlobal("navigator", { storage: { persist, persisted: async () => persisted }, userAgent: "Mozilla/5.0 Chrome/120" });
  beforeEach(() => resetStoragePersistForTest());
  it("거부 → true, 이후 허용 → false로 되돌린다", async () => {
    nav(async () => false);
    await ensureStoragePersist();
    expect(isPersistDenied()).toBe(true);
    resetStoragePersistForTest();
    nav(async () => true);
    await ensureStoragePersist();
    expect(isPersistDenied()).toBe(false);
  });
  it("이미 persisted면 거부 표시를 지운다", async () => {
    setPersistDenied(true);
    nav(async () => false, true);
    await ensureStoragePersist();
    expect(isPersistDenied()).toBe(false);
  });
  it("예외면 플래그 변경 0", async () => {
    nav(async () => { throw new Error("x"); });
    await ensureStoragePersist();
    expect(isPersistDenied()).toBe(false);
  });
});
