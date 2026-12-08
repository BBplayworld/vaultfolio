// #551(5.253) 용량 부족(QuotaExceeded) 때 스냅숏 무음 소실 차단 — ① pull·가져오기 ② 보관본 복원(아카이브 쓰기) ③ 30일 롤링 이관
// 불변식: 교체·이관 대상 기존 행은 대체 위치 쓰기가 성공한 뒤에만 지운다. 실패 주입 → 재읽기 시 기존 행 수 감소 0, 무음 ok 0.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  __resetStorageGuardsForTest, applyImportedPayload, getAssetData, preserveLocalRawBeforeReplace, readArchivedRaw,
  restoreArchivedEntry, saveAssetData, setItemRelievingArchive,
} from "../asset/asset-storage";
import { archiveExpiredDaily, listArchivedRecords } from "../asset/snapshot-archive";
import { deriveKeys, type AssetKeys } from "../cloud-sync/crypto";
import { pullAsset, pushAsset } from "../cloud-sync/sync-client";
import { resetOverwriteGuard } from "../cloud-sync/overwrite-guard";
import { STORAGE_KEYS } from "../local-storage";
import type { DailyArchive, DailyAssetSnapshot } from "@/types/asset";
import { cashItem, emptyData, g, memoryStorage } from "./physical-fixtures";

const AID = "test-asset-id-1234567890";
const MAIN = STORAGE_KEYS.assetData;
const DAILY = STORAGE_KEYS.dailySnapshots;
const MONTHLY = STORAGE_KEYS.monthlySnapshots;
const DARCH = STORAGE_KEYS.dailyArchive;
const ARCH = STORAGE_KEYS.assetDataArchive;
const RECORD_KEYS = [MAIN, DAILY, MONTHLY, DARCH];

/** 실패 주입 저장소 — fail(key, value, store)가 true면 setItem이 QuotaExceededError. drop에 든 키는 예외 없이 쓰지 않는다(검증 단계 확인용) */
const quota: { fail: ((k: string, v: string, s: Storage) => boolean) | null; drop: Set<string> } = { fail: null, drop: new Set() };
function quotaStorage(): Storage {
  const real = memoryStorage();
  return new Proxy(real, {
    get: (t, p) => {
      if (p !== "setItem") return Reflect.get(t, p);
      return (k: string, v: string) => {
        if (quota.fail?.(k, v, t)) throw new DOMException("full", "QuotaExceededError");
        if (quota.drop.has(k)) return;
        t.setItem(k, v);
      };
    },
  });
}
/** 지정 키의 '새 값' 쓰기만 실패 — 지금 저장된 값과 같은 원문을 다시 쓰는 것(되돌리기)은 들어간다(원래 들어 있던 크기이므로) */
const failKeys = (...keys: string[]) => {
  const original = Object.fromEntries(keys.map((k) => [k, localStorage.getItem(k)]));
  quota.fail = (k, v) => keys.includes(k) && v !== original[k];
};
/** 총량 한도 — 값 길이 합이 cap을 넘는 쓰기는 실패(자연 발생 조건) */
const capTotal = (cap: number) => {
  quota.fail = (k, v, s) => Object.keys(s).reduce((n, key) => n + (key === k ? 0 : (s.getItem(key) ?? "").length), 0) + v.length > cap;
};
const totalChars = () => Object.keys(localStorage).reduce((n, k) => n + (localStorage.getItem(k) ?? "").length, 0);
const archiveCount = (s: Storage) => { try { return (JSON.parse(s.getItem(ARCH) ?? "{}").entries ?? []).length as number; } catch { return 0; } };

const snap = (date: string, n: number) => ({ date, netAsset: n, financialAsset: n });
const isSunday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() === 0;
const days = (from: string, to: string): string[] => {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) {
    const d = new Date(t).toISOString().slice(0, 10);
    if (!isSunday(d)) out.push(d);
  }
  return out;
};
const months = (n: number) => Array.from({ length: n }, (_, i) => {
  const d = new Date(Date.UTC(2026, 11 - i, 1));
  return { month: d.toISOString().slice(0, 7), netAsset: 1000 + i, financialAsset: 1000 + i };
}).reverse();
const at = (kstDate: string) => vi.setSystemTime(new Date(`${kstDate}T03:00:00Z`)); // KST 정오
const readDaily = (): { date: string; netAsset: number }[] => JSON.parse(localStorage.getItem(DAILY) ?? "[]");
const readMonthly = (): { month: string }[] => JSON.parse(localStorage.getItem(MONTHLY) ?? "[]");
const snapshotOf = (keys = RECORD_KEYS) => Object.fromEntries(keys.map((k) => [k, localStorage.getItem(k)]));
/** 일별 + 장기 아카이브에 남아 있는 모든 날짜 */
const allDates = () => new Set([...listArchivedRecords().map((r) => r.date), ...readDaily().map((r) => r.date)]);

const LOCAL_DAILY = days("2026-11-10", "2026-12-07").map((d, i) => snap(d, 500 + i));
const LOCAL_MONTHLY = months(13);
const LOCAL_ARCHIVE: DailyArchive = { "2026-09": { d: [1, 2], n: [11, 12], f: [11, 12] }, "2026-10": { d: [5], n: [21], f: [21] } };
const REMOTE_DAILY = days("2026-12-03", "2026-12-07").map((d, i) => snap(d, 900 + i));
const REMOTE_MONTHLY = months(2).map((m) => ({ ...m, netAsset: m.netAsset + 5 }));

let server: { version: number; iv?: string; ciphertext?: string };
let keys: AssetKeys;
const dev = { A: memoryStorage(), B: memoryStorage() };
type Name = keyof typeof dev;
const on = (n: Name) => { g.localStorage = dev[n]; };
const push = async (n: Name) => { on(n); return pushAsset(AID, keys); };
const pull = async (n: Name) => { on(n); return pullAsset(AID, keys); };
const setCash = (list: [string, number][]) => saveAssetData({ ...emptyData(), cash: list.map(([id, b]) => cashItem(id, b)) });
const seedLocalRecords = () => {
  localStorage.setItem(DAILY, JSON.stringify(LOCAL_DAILY));
  localStorage.setItem(MONTHLY, JSON.stringify(LOCAL_MONTHLY));
  localStorage.setItem(DARCH, JSON.stringify(LOCAL_ARCHIVE));
};

/** A·B가 c1·c2로 맞춰진 뒤 B에 로컬 기록 28일·13개월·아카이브 2개월, A는 4~5일·2개월 기록을 들고 변경분을 push한 상태 */
async function arrange(remoteChange: "edit" | "remove") {
  on("A"); setCash([["c1", 1], ["c2", 2]]); await push("A");
  expect((await pull("B")).status).toBe("ok");
  on("B"); seedLocalRecords();
  on("A");
  localStorage.setItem(DAILY, JSON.stringify(REMOTE_DAILY));
  localStorage.setItem(MONTHLY, JSON.stringify(REMOTE_MONTHLY));
  localStorage.setItem(DARCH, JSON.stringify({ "2026-08": { d: [3], n: [31], f: [31] } }));
  setCash(remoteChange === "edit" ? [["c1", 7], ["c2", 2]] : [["c1", 1]]);
  expect((await push("A")).status).toBe("ok");
  on("B");
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at("2026-12-08");
  quota.fail = null; quota.drop = new Set();
  g.window = Object.assign(globalThis, { dispatchEvent: () => true }) as never;
  dev.A = memoryStorage(); dev.B = quotaStorage(); g.localStorage = dev.A;
  server = { version: 0 };
  g.fetch = vi.fn(async (_u: string, init?: { method?: string; body?: string }) => {
    const json = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
    if (init?.method === "PUT") {
      const b = JSON.parse(init.body as string) as { baseVersion: number; iv: string; ciphertext: string };
      if (b.baseVersion !== server.version) return json(409, { asset: { version: server.version } });
      server = { version: server.version + 1, iv: b.iv, ciphertext: b.ciphertext };
      return json(200, { version: server.version });
    }
    if (!server.iv) return json(404, {});
    return json(200, { asset: { iv: server.iv, ciphertext: server.ciphertext, version: server.version } });
  });
  keys = await deriveKeys("test-pass-123!", AID);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  __resetStorageGuardsForTest();
  resetOverwriteGuard();
  vi.restoreAllMocks();
  vi.useRealTimers();
  delete g.window; delete g.localStorage; delete g.fetch;
});

describe("① pull — 스냅숏 쓰기 실패", () => {
  it("대조군: 실패 주입이 없으면 pull ok, 로컬 전용 행과 수신 행이 모두 남는다", async () => {
    await arrange("edit");
    expect((await pull("B")).status).toBe("ok");
    expect(getAssetData().cash.find((c) => c.id === "c1")?.balance).toBe(7);
    const dates = allDates();
    for (const s of [...LOCAL_DAILY, ...REMOTE_DAILY]) expect(dates.has(s.date), s.date).toBe(true);
    expect(readMonthly()).toHaveLength(13);
    expect(JSON.parse(localStorage.getItem(DARCH)!)["2026-09"].d).toEqual([1, 2]);
  });

  it.each([
    ["일별 쓰기 실패", [DAILY]],
    ["월별 쓰기만 실패", [MONTHLY]],
    ["장기 아카이브 쓰기 실패", [DARCH]],
  ])("%s: 무음 ok가 아니고, 본 키·일별·월별·아카이브가 교체 전과 바이트 동일", async (_n, keysToFail) => {
    await arrange("edit");
    const before = snapshotOf();
    failKeys(...keysToFail);
    const r = await pull("B");
    expect(r.status).toBe("error");
    expect(snapshotOf()).toEqual(before);
    expect(readDaily()).toHaveLength(LOCAL_DAILY.length);
    expect(readMonthly()).toHaveLength(13);
    expect(getAssetData().cash.find((c) => c.id === "c1")?.balance).toBe(1); // 자산도 교체 전 그대로
  });

  it("용량이 회복된 뒤 다시 pull하면 반영되고 로컬 전용 행이 남는다", async () => {
    await arrange("edit");
    failKeys(DAILY);
    expect((await pull("B")).status).toBe("error");
    quota.fail = null;
    expect((await pull("B")).status).toBe("ok");
    expect(getAssetData().cash.find((c) => c.id === "c1")?.balance).toBe(7);
    const dates = allDates();
    for (const s of LOCAL_DAILY) expect(dates.has(s.date), s.date).toBe(true);
    expect(readMonthly()).toHaveLength(13);
  });

  it("제거 pull: 줄일 수 있는 이전 보관본을 줄여 쓰고 성공한다 — 이번 작업의 교체 직전 보관본(sync-remove)은 남는다", async () => {
    await arrange("remove");
    // 이전 보관본 2건(risk)을 미리 쌓는다
    setCash([["c1", 1], ["c2", 3]]); expect(preserveLocalRawBeforeReplace("risk", "import")).toBe(true);
    setCash([["c1", 1], ["c2", 4]]); expect(preserveLocalRawBeforeReplace("risk", "import")).toBe(true);
    setCash([["c1", 1], ["c2", 2]]);
    const mainBefore = localStorage.getItem(MAIN);
    quota.fail = (k, _v, s) => k === DAILY && archiveCount(s) > 1; // 보관이 1건으로 줄어야 자리가 난다
    expect((await pull("B")).status).toBe("ok");
    const entries = readArchivedRaw();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ kind: "risk", reason: "sync-remove", main: mainBefore });
    expect(getAssetData().cash.map((c) => c.id)).toEqual(["c1"]);
    for (const s of LOCAL_DAILY) expect(allDates().has(s.date), s.date).toBe(true);
  });

  it("제거 pull: 그래도 자리가 없으면 이번 작업의 보관본을 비우지 않고 원래 상태로 되돌린 뒤 실패로 끝난다(C219)", async () => {
    await arrange("remove");
    const before = snapshotOf();
    failKeys(DAILY);
    expect((await pull("B")).status).toBe("error");
    expect(snapshotOf()).toEqual(before);
    expect(getAssetData().cash.map((c) => c.id).sort()).toEqual(["c1", "c2"]);
    expect(readArchivedRaw().some((e) => e.reason === "sync-remove" && e.main === before[MAIN])).toBe(true);
  });

  it("제거 pull: 본 키 쓰기가 막혀도 이번 작업의 보관본을 비워서 쓰지 않는다 — 되돌리고 실패", async () => {
    await arrange("remove");
    const before = snapshotOf();
    // 새 본 키 쓰기만, 보관 키가 남아 있는 동안 실패(보관 키를 비워야 자리가 나는 상황)
    quota.fail = (k, v, s) => k === MAIN && v !== before[MAIN] && s.getItem(ARCH) !== null;
    expect((await pull("B")).status).toBe("error");
    expect(snapshotOf()).toEqual(before);
    expect(readArchivedRaw().some((e) => e.reason === "sync-remove" && e.main === before[MAIN])).toBe(true);
  });
});

describe("① 파일 가져오기 — 스냅숏 쓰기 실패", () => {
  const payload = () => ({
    assetData: { ...emptyData(), cash: [cashItem("n1", 9)] },
    snapshots: { daily: REMOTE_DAILY, monthly: REMOTE_MONTHLY, dailyArchive: { "2026-08": { d: [3], n: [31], f: [31] } } },
  });
  beforeEach(() => { on("B"); setCash([["c1", 1]]); seedLocalRecords(); });

  it("대조군: 실패 주입이 없으면 교체된다(현행)", () => {
    const r = applyImportedPayload(payload(), { reason: "import" });
    expect(r.snapshotRestored).toBe(true);
    expect(readDaily()).toHaveLength(REMOTE_DAILY.length);
  });

  it.each([["일별", DAILY], ["월별", MONTHLY], ["아카이브", DARCH]])("%s 쓰기 실패: throw, 모든 기록 키가 교체 전과 같고 교체 직전 보관본(import)이 남는다", (_n, key) => {
    const before = snapshotOf();
    failKeys(key);
    expect(() => applyImportedPayload(payload(), { reason: "import" })).toThrow();
    expect(snapshotOf()).toEqual(before);
    expect(readArchivedRaw().some((e) => e.reason === "import" && e.main === before[MAIN])).toBe(true);
  });
});

describe("① 총량 한도(자연 발생 조건)", () => {
  it("가져오기: 수신 기록이 남은 자리보다 크면 throw하고, 되돌린 상태가 교체 전과 바이트 동일하다", () => {
    on("B"); setCash([["c1", 1]]); seedLocalRecords();
    const before = snapshotOf();
    capTotal(totalChars() + (before[MAIN]!.length + before[DAILY]!.length + before[MONTHLY]!.length + before[DARCH]!.length) + 2_000); // 교체 직전 보관본 1건이 들어갈 만큼만 여유
    const big = REMOTE_DAILY.map((r) => ({ ...r, pad: "y".repeat(5_000) }));
    expect(() => applyImportedPayload({ assetData: { ...emptyData(), cash: [cashItem("n1", 9)] }, snapshots: { daily: big, monthly: REMOTE_MONTHLY } }, { reason: "import" })).toThrow();
    expect(snapshotOf()).toEqual(before);
    expect(readArchivedRaw().some((e) => e.reason === "import" && e.main === before[MAIN])).toBe(true);
    expect(getAssetData().cash.map((c) => c.id)).toEqual(["c1"]);
  });

  it("가져오기: 이전 보관본을 줄이면 들어가는 크기면 성공하고, 이번 교체 직전 보관본은 남는다", () => {
    on("B");
    saveAssetData({ ...emptyData(), cash: [{ ...cashItem("old", 1), description: "x".repeat(30_000) }] });
    expect(preserveLocalRawBeforeReplace("risk", "import")).toBe(true); // 이전 보관본(약 3만 자)
    setCash([["c1", 1]]); seedLocalRecords();
    const before = snapshotOf();
    capTotal(totalChars() + (before[MAIN]!.length + before[DAILY]!.length + before[MONTHLY]!.length + before[DARCH]!.length) + 2_000);
    const big = REMOTE_DAILY.map((r) => ({ ...r, pad: "y".repeat(5_000) }));
    const r = applyImportedPayload({ assetData: { ...emptyData(), cash: [cashItem("n1", 9)] }, snapshots: { daily: big, monthly: REMOTE_MONTHLY } }, { reason: "import" });
    expect(r.snapshotRestored).toBe(true);
    expect(readDaily()).toHaveLength(big.length);
    const entries = readArchivedRaw();
    expect(entries).toHaveLength(1);
    expect(entries[0].main).toBe(before[MAIN]);
  });
});

describe("② 보관본 복원 — 장기 아카이브 쓰기 실패", () => {
  const arrangeRestore = () => {
    on("B");
    at("2026-10-10");
    setCash([["c1", 1]]);
    localStorage.setItem(DAILY, JSON.stringify(days("2026-10-01", "2026-10-09").map((d, i) => snap(d, 100 + i))));
    expect(preserveLocalRawBeforeReplace("risk", "import")).toBe(true);
    const entryAt = readArchivedRaw()[0].at;
    at("2026-12-08");
    setCash([["c2", 2]]);
    localStorage.setItem(DAILY, JSON.stringify(LOCAL_DAILY));
    localStorage.setItem(DARCH, JSON.stringify(LOCAL_ARCHIVE));
    return entryAt;
  };

  it("대조군: 실패 주입이 없으면 복원되고 보관본의 30일 밖 행이 아카이브에 남는다", () => {
    const entryAt = arrangeRestore();
    expect(restoreArchivedEntry(entryAt).ok).toBe(true);
    for (const d of days("2026-10-01", "2026-10-09")) expect(allDates().has(d), d).toBe(true);
  });

  it("아카이브 쓰기 실패: ok가 아니고(write-failed) 모든 키가 원래대로, 고른 보관본이 목록에 남는다", () => {
    const entryAt = arrangeRestore();
    const before = snapshotOf();
    failKeys(DARCH);
    expect(restoreArchivedEntry(entryAt)).toEqual({ ok: false, reason: "write-failed" });
    expect(snapshotOf()).toEqual(before);
    expect(readArchivedRaw().some((e) => e.at === entryAt)).toBe(true);
    quota.fail = null;
    expect(restoreArchivedEntry(entryAt).ok).toBe(true); // 회복 뒤 같은 보관본으로 다시 복원 가능
  });

  it("되돌리기까지 실패하면 '지금 상태' 보관본과 고른 보관본을 둘 다 남긴다", () => {
    const entryAt = arrangeRestore();
    const before = snapshotOf();
    quota.fail = (k, v) => (k === DARCH && v !== before[DARCH]) || (k === MAIN && v === before[MAIN]); // 아카이브 쓰기 실패 + 본 키 되돌리기 실패
    expect(restoreArchivedEntry(entryAt)).toEqual({ ok: false, reason: "write-failed" });
    quota.fail = null;
    const entries = readArchivedRaw();
    expect(entries.some((e) => e.at === entryAt)).toBe(true);
    expect(entries.some((e) => e.reason === "restore" && e.main === before[MAIN] && e.extras?.[DAILY] === before[DAILY])).toBe(true);
  });

  it("복원 결과 검증: 쓰기가 예외 없이 반영되지 않아도(행이 일별·아카이브 어디에도 없음) 성공으로 끝내지 않고 보관본을 남긴다", () => {
    const entryAt = arrangeRestore();
    const before = snapshotOf();
    quota.drop = new Set([DARCH]);
    expect(restoreArchivedEntry(entryAt)).toEqual({ ok: false, reason: "write-failed" });
    quota.drop = new Set();
    expect(readArchivedRaw().some((e) => e.at === entryAt)).toBe(true);
    expect(localStorage.getItem(MAIN)).toBe(before[MAIN]);
    expect(localStorage.getItem(DAILY)).toBe(before[DAILY]);
  });
});

describe("③ 30일 롤링 이관 — 장기 아카이브 쓰기 실패", () => {
  const STALE = days("2026-10-20", "2026-11-30").map((d, i) => snap(d, 300 + i)) as DailyAssetSnapshot[];
  const CUTOFF = "2026-11-08";
  beforeEach(() => { on("B"); });

  it("대조군: 이관에 성공하면 30일 안 행만 남기고 밀려난 행은 아카이브에 있다", () => {
    const kept = archiveExpiredDaily(STALE, CUTOFF, setItemRelievingArchive);
    expect(kept.every((s) => s.date >= CUTOFF)).toBe(true);
    for (const s of STALE.filter((x) => x.date < CUTOFF)) expect(allDates().has(s.date), s.date).toBe(true);
  });

  it("이관 실패: 밀려난 행을 일별에 남긴다(기존 행 수 감소 0). 회복 뒤 다시 저장하면 이관된다", () => {
    failKeys(DARCH);
    const kept = archiveExpiredDaily(STALE, CUTOFF, setItemRelievingArchive);
    expect(kept).toHaveLength(STALE.length);
    expect(localStorage.getItem(DARCH)).toBeNull();
    quota.fail = null;
    const again = archiveExpiredDaily(kept, CUTOFF, setItemRelievingArchive);
    expect(again.every((s) => s.date >= CUTOFF)).toBe(true);
    expect(listArchivedRecords().map((r) => r.date)).toEqual(STALE.filter((x) => x.date < CUTOFF).map((x) => x.date));
  });

  it("롤링 보관을 줄이면 자리가 나는 경우: 보관을 줄여 이관에 성공한다", () => {
    setCash([["c1", 1]]);
    expect(preserveLocalRawBeforeReplace("routine", "sync-routine")).toBe(true);
    quota.fail = (k, _v, s) => k === DARCH && s.getItem(ARCH) !== null;
    const kept = archiveExpiredDaily(STALE, CUTOFF, setItemRelievingArchive);
    expect(kept.every((s) => s.date >= CUTOFF)).toBe(true);
    expect(listArchivedRecords().length).toBeGreaterThan(0);
  });

  it("saveSnapshots는 이관 결과로 남길 행을 정한다(이관 전 삭제 0)", () => {
    const src = readFileSync(path.resolve(__dirname, "../../contexts/asset-data-context.tsx"), "utf8");
    expect(src).toMatch(/archiveExpiredDaily\(allDaily, cutoffStr, setItemRelievingArchive\)/);
    expect(src).not.toMatch(/allDaily\.filter\(s => s\.date >= cutoffStr/);
  });
});
