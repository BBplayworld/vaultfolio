// #553(5.252) 이전 상태 복원 — 30일 밖 일별 기록 보존 회귀 테스트
// 결함: restoreSnapshots가 30일 밖 행을 장기 아카이브로 옮긴 직후, 아카이브 병합을 '복원 전 원문' 기준으로 덮어써 방금 옮긴 행이 사라졌다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  __resetStorageGuardsForTest, preserveLocalRawBeforeReplace, readArchivedRaw, restoreArchivedEntry, saveAssetData,
} from "../asset/asset-storage";
import { listArchivedRecords } from "../asset/snapshot-archive";
import { STORAGE_KEYS } from "../local-storage";
import type { DailyArchive } from "@/types/asset";
import { cashItem, emptyData, g, memoryStorage } from "./physical-fixtures";

const DAILY = STORAGE_KEYS.dailySnapshots;
const DARCH = STORAGE_KEYS.dailyArchive;
const snap = (date: string, n: number) => ({ date, netAsset: n, financialAsset: n });
const isSunday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() === 0;
/** from~to(포함) 사이 일요일 제외 날짜 목록 */
const days = (from: string, to: string): string[] => {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) {
    const d = new Date(t).toISOString().slice(0, 10);
    if (!isSunday(d)) out.push(d);
  }
  return out;
};
const at = (kstDate: string) => vi.setSystemTime(new Date(`${kstDate}T03:00:00Z`)); // KST 정오
const seed = (cashId: string, daily: { date: string; netAsset: number; financialAsset: number }[], archive: DailyArchive | null) => {
  saveAssetData({ ...emptyData(), cash: [cashItem(cashId, 1)] });
  localStorage.setItem(DAILY, JSON.stringify(daily));
  if (archive) localStorage.setItem(DARCH, JSON.stringify(archive)); else localStorage.removeItem(DARCH);
};
const keep = () => {
  expect(preserveLocalRawBeforeReplace("risk", "import")).toBe(true);
  return readArchivedRaw()[0].at;
};
const readDaily = (): { date: string; netAsset: number }[] => JSON.parse(localStorage.getItem(DAILY) ?? "[]");
/** 일별 + 장기 아카이브에 남아 있는 모든 날짜 → 순자산 */
const allRows = (): Map<string, number> => {
  const m = new Map<string, number>();
  for (const r of listArchivedRecords()) m.set(r.date, r.netAsset);
  for (const r of readDaily()) m.set(r.date, r.netAsset);
  return m;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  g.window = Object.assign(globalThis, { dispatchEvent: () => true }) as never;
  g.localStorage = memoryStorage();
});
afterEach(() => {
  __resetStorageGuardsForTest();
  vi.useRealTimers();
  delete g.window; delete g.localStorage;
});

describe("#553 보관본 복원 — 30일 밖 일별 행 보존", () => {
  it("30일 넘게 지난 보관본(장기 아카이브 포함): 보관본·복원 전의 모든 일별 행이 일별 또는 아카이브에 남는다", () => {
    at("2026-10-10");
    const oldDaily = days("2026-10-01", "2026-10-09").map((d, i) => snap(d, 100 + i));
    seed("c1", oldDaily, { "2026-07": { d: [1, 2], n: [11, 12], f: [11, 12] } });
    const entryAt = keep();

    at("2026-12-08");
    const curDaily = days("2026-11-20", "2026-12-07").map((d, i) => snap(d, 500 + i));
    seed("c2", curDaily, { "2026-08": { d: [3], n: [21], f: [21] } });

    expect(restoreArchivedEntry(entryAt).ok).toBe(true);
    const rows = allRows();
    for (const s of oldDaily) expect(rows.get(s.date), `보관본 일별 ${s.date}`).toBe(s.netAsset);
    for (const s of curDaily) expect(rows.get(s.date), `복원 전 일별 ${s.date}`).toBe(s.netAsset);
    expect(rows.get("2026-07-01")).toBe(11); // 보관본 아카이브
    expect(rows.get("2026-07-02")).toBe(12);
    expect(rows.get("2026-08-03")).toBe(21); // 복원 전 아카이브
    expect(readDaily().map((d) => d.date)).toEqual(curDaily.map((d) => d.date)); // 일별에는 30일 안 행만
  });

  it("2일 지난 보관본: 30일 경계를 막 넘은 보관본 고유 행이 아카이브에 남는다(복원 전 상태가 다른 이력일 때)", () => {
    at("2026-12-06"); // 30일 기준일 11/06
    const oldDaily = days("2026-11-06", "2026-12-05").map((d, i) => snap(d, 100 + i));
    seed("c1", oldDaily, { "2026-10": { d: [30], n: [90], f: [90] } });
    const entryAt = keep();

    at("2026-12-08"); // 30일 기준일 11/08 → 11/06·11/07이 30일 밖
    seed("c2", [snap("2026-12-07", 900)], null); // 다른 이력으로 바뀐 뒤(11/06·11/07 행도, 아카이브도 없음)

    expect(restoreArchivedEntry(entryAt).ok).toBe(true);
    const rows = allRows();
    for (const s of oldDaily) expect(rows.get(s.date), `보관본 일별 ${s.date}`).toBe(s.netAsset);
    expect(rows.get("2026-12-07")).toBe(900);
    expect(rows.get("2026-10-30")).toBe(90);
    expect(readDaily().some((d) => d.date < "2026-11-08")).toBe(false);
    expect(listArchivedRecords().map((r) => r.date)).toEqual(["2026-10-30", "2026-11-06", "2026-11-07"]);
  });

  it("1일 지난 보관본·같은 이력(경계 행이 이미 현재 아카이브에 있음): 소실 없음, 같은 날짜는 보관본 값", () => {
    at("2026-12-07"); // 기준일 11/07
    const oldDaily = days("2026-11-07", "2026-12-05").map((d, i) => snap(d, 100 + i));
    seed("c1", oldDaily, { "2026-10": { d: [30], n: [90], f: [90] } });
    const entryAt = keep();

    at("2026-12-09"); // 기준일 11/09 → 11/07이 30일 밖(11/08은 일요일)
    const curDaily = [...oldDaily.filter((s) => s.date >= "2026-11-09"), snap("2026-12-07", 700), snap("2026-12-08", 701)];
    seed("c1", curDaily, { "2026-10": { d: [30], n: [90], f: [90] }, "2026-11": { d: [7], n: [100], f: [100] } });

    expect(restoreArchivedEntry(entryAt).ok).toBe(true);
    const rows = allRows();
    for (const s of oldDaily) expect(rows.get(s.date), `보관본 일별 ${s.date}`).toBe(s.netAsset);
    expect(rows.get("2026-12-07")).toBe(700);
    expect(rows.get("2026-12-08")).toBe(701);
    expect(rows.get("2026-10-30")).toBe(90);
  });

  it("같은 날짜가 양쪽 아카이브에 있으면 보관본 값이 이긴다(기존 규칙 유지)", () => {
    at("2026-10-10");
    seed("c1", [snap("2026-10-09", 1)], { "2026-07": { d: [1], n: [11], f: [11] } });
    const entryAt = keep();
    at("2026-12-08");
    seed("c2", [snap("2026-12-07", 2)], { "2026-07": { d: [1, 2], n: [99, 98], f: [99, 98] } });
    expect(restoreArchivedEntry(entryAt).ok).toBe(true);
    const rows = allRows();
    expect(rows.get("2026-07-01")).toBe(11);
    expect(rows.get("2026-07-02")).toBe(98);
    expect(rows.get("2026-10-09")).toBe(1);
  });

  it("복원 뒤 되돌리기(복원 직전 보관본으로 다시 바꾸기)에도 행 수가 줄지 않는다", () => {
    at("2026-10-10");
    const oldDaily = days("2026-10-01", "2026-10-09").map((d, i) => snap(d, 100 + i));
    seed("c1", oldDaily, { "2026-07": { d: [1], n: [11], f: [11] } });
    const entryAt = keep();
    at("2026-12-08");
    seed("c2", [snap("2026-12-07", 2)], { "2026-08": { d: [3], n: [21], f: [21] } });
    const r = restoreArchivedEntry(entryAt);
    expect(r.ok).toBe(true);
    const before = allRows();
    expect(restoreArchivedEntry((r as { backupAt: string }).backupAt).ok).toBe(true);
    const after = allRows();
    for (const [date, n] of before) expect(after.get(date), date).toBe(n);
  });
});
