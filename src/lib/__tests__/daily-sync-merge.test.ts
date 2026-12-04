// 동기화 pull 일별 스냅샷 날짜 합집합 병합(5.205 #429) — 로컬 30건 + 수신 2건이 2건으로 줄던 손실 재현·방지
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyImportedPayload, buildExportPayload, clearAssetData, mergeDailySnapshots } from "../asset/asset-storage";
import { readDailyArchive } from "../asset/snapshot-archive";
import { STORAGE_KEYS } from "../local-storage";
import type { AssetData, DailyAssetSnapshot } from "@/types/asset";

function memoryStorage(): Storage {
  const s = {} as Record<string, string>;
  const def = (k: string, value: unknown) => Object.defineProperty(s, k, { value, enumerable: false });
  def("getItem", (k: string) => (Object.prototype.hasOwnProperty.call(s, k) ? s[k] : null));
  def("setItem", (k: string, v: string) => { s[k] = String(v); });
  def("removeItem", (k: string) => { delete s[k]; });
  def("clear", () => { for (const k of Object.keys(s)) delete s[k]; });
  def("key", (i: number) => Object.keys(s)[i] ?? null);
  Object.defineProperty(s, "length", { get: () => Object.keys(s).length, enumerable: false });
  return s as unknown as Storage;
}
const g = globalThis as unknown as { window?: unknown; localStorage?: Storage };
const emptyData = (): AssetData => ({
  realEstate: [], stocks: [], crypto: [], cash: [], loans: [],
  yearlyNetAssets: [], transactions: [], cashTransactions: [], loanTransactions: [], cryptoTransactions: [],
  lastUpdated: "2026-01-01T00:00:00.000Z", nickname: "",
});
const NOW = "2026-12-04"; // KST 12:00 — 보관 시작 2026-11-04
const day = (offset: number) => new Date(Date.parse(`${NOW}T00:00:00Z`) - offset * 86_400_000).toISOString().slice(0, 10);
const row = (date: string, netAsset: number): DailyAssetSnapshot => ({ date, netAsset, financialAsset: netAsset });
const rows = (n: number, net: number) => Array.from({ length: n }, (_, i) => row(day(n - 1 - i), net + i));
const readDaily = (): DailyAssetSnapshot[] => JSON.parse(localStorage.getItem(STORAGE_KEYS.dailySnapshots) ?? "[]");
const writeDaily = (d: DailyAssetSnapshot[]) => localStorage.setItem(STORAGE_KEYS.dailySnapshots, JSON.stringify(d));
const pull = (daily: DailyAssetSnapshot[], opts: { keepLocalSnapshots: boolean } = { keepLocalSnapshots: true }) =>
  applyImportedPayload({ assetData: emptyData(), snapshots: { daily, monthly: [] } }, { ...opts, syncedIds: null });

beforeEach(() => {
  g.window = g;
  g.localStorage = memoryStorage();
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${NOW}T03:00:00Z`));
});
afterEach(() => { vi.useRealTimers(); delete g.window; delete g.localStorage; });

describe("mergeDailySnapshots", () => {
  const now = Date.parse(`${NOW}T03:00:00Z`);
  it("로컬 30 + 수신 2(겹침 없음 아님: 최근 2일) → 30 보존, 같은 날짜는 수신값", () => {
    const local = rows(30, 1000);
    const incoming = [row(day(1), 7), row(day(0), 8)];
    const { merged } = mergeDailySnapshots(local, incoming, now);
    expect(merged).toHaveLength(30);
    expect(merged.at(-1)).toMatchObject({ date: day(0), netAsset: 8 });
    expect(merged.at(-2)).toMatchObject({ date: day(1), netAsset: 7 });
    expect(merged[0].date).toBe(day(29));
  });
  it("수신에만 있는 날짜 추가, 날짜순 정렬", () => {
    const { merged } = mergeDailySnapshots([row(day(0), 1)], [row(day(5), 5)], now);
    expect(merged.map((s) => s.date)).toEqual([day(5), day(0)]);
  });
  it("보관 한도(KST 오늘-30일 미만) 밖은 제외해 expired로 돌려준다", () => {
    const { merged, expired } = mergeDailySnapshots([row(day(40), 1), row(day(30), 2), row(day(29), 3)], [row(day(50), 4)], now);
    expect(merged.map((s) => s.date)).toEqual([day(30), day(29)]);
    expect(expired.map((s) => s.date)).toEqual([day(50), day(40)]);
  });
  it("같은 날짜 수신행에 grade·breakdown·fx·fxBase·cost가 없으면 로컬 값을 이어 붙이고, 수신에 값이 있으면 수신 우선(qa D-1)", () => {
    const bd = { realEstate: 0, stocks: 0, crypto: 0, cash: 5, loans: 0, tenantDeposit: 0 };
    const rich = (date: string, net: number) => ({ ...row(date, net), grade: { score: 80 }, breakdown: bd, fx: { USD: 1400, JPY: 900 }, fxBase: { USD: 1, JPY: 1 }, cost: { total: 1, stock: 0, crypto: 0, realEstate: 0 } }) as unknown as DailyAssetSnapshot;
    const local = [rich(day(1), 1), rich(day(0), 2)];
    const { merged } = mergeDailySnapshots(local, [row(day(1), 11), row(day(0), 22)], now);
    for (const m of merged) expect(m).toMatchObject({ grade: { score: 80 }, breakdown: bd, fx: { USD: 1400, JPY: 900 } });
    expect(merged.map((s) => s.netAsset)).toEqual([11, 22]);
    const newer = { ...row(day(0), 33), grade: { score: 10 } } as unknown as DailyAssetSnapshot;
    expect((mergeDailySnapshots(local, [newer], now).merged.at(-1) as unknown as { grade: { score: number } }).grade.score).toBe(10);
  });
  it("날짜 없는 손상 항목은 무시", () => {
    expect(mergeDailySnapshots([{ x: 1 }, null], [row(day(0), 1)], now).merged).toHaveLength(1);
  });
});

describe("applyImportedPayload — 동기화 pull(keepLocalSnapshots) 일별 병합", () => {
  it("재현: 로컬 30 + 수신 2 → 30건 보존", () => {
    writeDaily(rows(30, 1000));
    pull([row(day(1), 7), row(day(0), 8)]);
    const d = readDaily();
    expect(d).toHaveLength(30);
    expect(d.find((s) => s.date === day(0))?.netAsset).toBe(8);
  });
  it("수신 일별이 비면 로컬 유지(기존 동작)", () => {
    writeDaily(rows(5, 1));
    pull([]);
    expect(readDaily()).toHaveLength(5);
  });
  it("로컬 일별이 없으면 수신분 그대로(새 기기 첫 pull) — 수신분은 보관 한도 없이 교체와 동일", () => {
    pull(rows(3, 10));
    expect(readDaily()).toHaveLength(3);
  });
  it("보관 한도 밖으로 밀린 로컬 행은 장기 아카이브로 이관", () => {
    writeDaily([row("2026-10-01", 111), ...rows(3, 10)]);
    pull([row(day(0), 9)]);
    expect(readDaily().some((s) => s.date === "2026-10-01")).toBe(false);
    expect(readDailyArchive()["2026-10"]?.d).toContain(1);
  });
  it("파일 가져오기(keepLocalSnapshots=false)는 현행대로 교체", () => {
    writeDaily(rows(30, 1000));
    pull([row(day(0), 8)], { keepLocalSnapshots: false });
    expect(readDaily().map((s) => s.date)).toEqual([day(0)]);
  });
  it("구버전 기기 혼재: 구버전이 push한 짧은 배열을 pull해도 신버전 이력이 보존되고, 다시 push하면 합집합이 올라간다", () => {
    writeDaily(rows(30, 1000));
    pull([row(day(0), 8)]); // 구버전(교체) push 후 신버전 pull
    const pushed = buildExportPayload() as { snapshots: { daily: DailyAssetSnapshot[] } };
    expect(pushed.snapshots.daily).toHaveLength(30);
  });
  it("삭제 시나리오: 모든 데이터 삭제 뒤에는 로컬 일별이 비어 있어 병합이 삭제분을 되살리지 않는다(수신분만 반영)", () => {
    writeDaily(rows(30, 1000));
    clearAssetData(); // 설정의 모든 삭제는 forget() 후 clearAssetData — 빈 상태로는 push되지 않는다
    expect(readDaily()).toHaveLength(0);
    pull([row(day(0), 8)]);
    expect(readDaily().map((s) => s.date)).toEqual([day(0)]);
  });
  it("저장 키·payload 모양 불변: 병합 결과는 같은 daily 키의 DailyAssetSnapshot[]", () => {
    writeDaily(rows(2, 1));
    pull([row(day(0), 9)]);
    expect(Object.keys(readDaily()[0]).sort()).toEqual(["date", "financialAsset", "netAsset"]);
  });
});
