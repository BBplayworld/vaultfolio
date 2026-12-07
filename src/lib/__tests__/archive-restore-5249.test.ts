// #538(5.249) 보관본 확인·복원 — reason(C218 하위호환) · 교환 규칙 · 바꾸기 왕복 · 409 · 보관 누출 없음 · 롤백(5.246 코드가 새 보관 항목을 읽어도 안전)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  __resetStorageGuardsForTest, applyImportedPayload, buildExportPayload, getArchiveEvictionAt, getAssetData, onArchiveSaved,
  preserveLocalRawBeforeReplace, readArchivedRaw, restoreArchivedEntry, saveAssetData, downloadArchivedRaw, isArchiveEntryReadable,
  collectLocalRaw, type ArchiveEntry,
} from "../asset/asset-storage";
import { archiveReasonLabel, ARCHIVE_REASON_LABEL } from "../asset/archive-preview";
import { deriveKeys, type AssetKeys } from "../cloud-sync/crypto";
import { pullAsset, pushAsset } from "../cloud-sync/sync-client";
import { beginPull, captureSnapshot, commitPull, getEntries, resetOverwriteGuard, setBaseline } from "../cloud-sync/overwrite-guard";
import { runOneTimeMigrations } from "../one-time-migrations";
import { STORAGE_KEYS } from "../local-storage";
import { cashItem, emptyData, g, gold, memoryStorage } from "./physical-fixtures";

const AID = "test-asset-id-1234567890";
const MAIN = STORAGE_KEYS.assetData;
const PKEY = STORAGE_KEYS.physicalAssets;
const ARCH = STORAGE_KEYS.assetDataArchive;
let server: { version: number; iv?: string; ciphertext?: string };
let keys: AssetKeys;
let fetchCalls = 0;
const dev = { A: memoryStorage(), B: memoryStorage() };
type Name = keyof typeof dev;
const on = (n: Name) => { g.localStorage = dev[n]; };
const push = async (n: Name) => { on(n); return pushAsset(AID, keys); };
const pull = async (n: Name, o?: { confirmWipe?: boolean; riskArchive?: boolean }) => { on(n); return pullAsset(AID, keys, o); };
const cashIds = () => getAssetData().cash.map((c) => c.id);
/** 상태 지정: 본 키에 현금 목록을 저장(보관은 만들지 않는다) */
const setCash = (list: [string, number][]) => saveAssetData({ ...emptyData(), cash: list.map(([id, b]) => cashItem(id, b)) });
/** 지금 상태를 risk 보관하고 그 보관본의 at을 돌려준다 */
const keep = (reason?: Parameters<typeof preserveLocalRawBeforeReplace>[1]) => {
  expect(preserveLocalRawBeforeReplace("risk", reason)).toBe(true);
  return readArchivedRaw()[0].at;
};

beforeEach(async () => {
  g.window = Object.assign(globalThis, { dispatchEvent: () => true }) as never;
  dev.A = memoryStorage(); dev.B = memoryStorage(); g.localStorage = dev.A;
  server = { version: 0 };
  fetchCalls = 0;
  g.fetch = vi.fn(async (_u: string, init?: { method?: string; body?: string }) => {
    fetchCalls++;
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
});
afterEach(() => {
  __resetStorageGuardsForTest();
  resetOverwriteGuard();
  delete g.window; delete g.localStorage; delete g.fetch;
  delete (globalThis as unknown as { document?: unknown }).document;
});

describe("reason — 호출처별 단정", () => {
  it("가져오기(import)와 동기화 연결(connect)을 구분한다", () => {
    setCash([["c1", 1]]);
    applyImportedPayload({ assetData: { ...emptyData(), cash: [cashItem("n1", 1)] } }, { reason: "import" });
    expect(readArchivedRaw()[0]).toMatchObject({ kind: "risk", reason: "import" });
    applyImportedPayload({ assetData: { ...emptyData(), cash: [cashItem("n2", 2)] } }); // syncedIds 없음 + reason 없음 = connect
    expect(readArchivedRaw()[0]).toMatchObject({ kind: "risk", reason: "connect" });
  });

  it("pull: 확정(sync-confirm) · 제거(sync-remove) · 편집 대기(sync-edit) · 일상(sync-routine)", async () => {
    on("A"); setCash([["c1", 1], ["c2", 2]]); await push("A"); await pull("B");
    // 일상: 값만 바뀜
    on("A"); setCash([["c1", 5], ["c2", 2]]); await push("A");
    expect((await pull("B")).status).toBe("ok");
    expect(readArchivedRaw()[0]).toMatchObject({ kind: "routine", reason: "sync-routine" });
    // 편집 대기(409 강제 pull): riskArchive
    on("A"); setCash([["c1", 6], ["c2", 2]]); await push("A");
    expect((await pull("B", { riskArchive: true })).status).toBe("ok");
    expect(readArchivedRaw()[0]).toMatchObject({ kind: "risk", reason: "sync-edit" });
    // 제거: c2 삭제
    on("A"); setCash([["c1", 6]]); await push("A");
    expect((await pull("B")).status).toBe("ok");
    expect(readArchivedRaw()[0]).toMatchObject({ kind: "risk", reason: "sync-remove" });
    // 확정: 전부 비운 원격
    on("A"); saveAssetData({ ...emptyData() }); const { allowEmptyPush } = await import("../asset/asset-storage"); allowEmptyPush();
    await push("A");
    expect((await pull("B")).status).toBe("confirm-wipe");
    expect((await pull("B", { confirmWipe: true })).status).toBe("ok");
    expect(readArchivedRaw()[0]).toMatchObject({ kind: "risk", reason: "sync-confirm" });
  });

  it("다른 창 병합(tab-merge)", () => {
    setCash([["c1", 1]]);
    localStorage.setItem(MAIN, JSON.stringify({ ...emptyData(), cash: [cashItem("c1", 1), cashItem("cX", 9)] })); // 다른 창이 바꿈
    setCash([["c1", 2]]);
    expect(readArchivedRaw()[0]).toMatchObject({ kind: "risk", reason: "tab-merge" });
  });

  it("마이그레이션(migration)", () => {
    const orphan = { id: "otx", cashId: "gone", type: "deposit", amount: 5, date: "2026-12-01", reflected: false, createdAt: "2026-12-01T00:00:00Z" };
    localStorage.setItem(MAIN, JSON.stringify({ ...emptyData(), cash: [cashItem("c1", 1)], cashTransactions: [orphan] }));
    runOneTimeMigrations();
    expect(readArchivedRaw()[0]).toMatchObject({ kind: "risk", reason: "migration" });
  });

  it("공유 반영(share)·보관본 바꾸기(restore) 호출처가 코드에 있다", () => {
    expect(readFileSync("src/contexts/asset-data-context.tsx", "utf8")).toContain('preserveLocalRawBeforeReplace("risk", "share")');
    setCash([["c1", 1]]); const at = keep("import"); setCash([["c2", 2]]);
    expect(restoreArchivedEntry(at).ok).toBe(true);
    expect(readArchivedRaw()[0]).toMatchObject({ kind: "risk", reason: "restore" });
  });

  it("같은 내용이 최신이면 쌓지 않고 reason도 유지, 일상→위험 승격 때만 reason 갱신", () => {
    setCash([["c1", 1]]);
    preserveLocalRawBeforeReplace("routine", "sync-routine");
    expect(readArchivedRaw()).toHaveLength(1);
    preserveLocalRawBeforeReplace("routine", "sync-routine");
    expect(readArchivedRaw()).toHaveLength(1);
    preserveLocalRawBeforeReplace("risk", "import"); // 같은 내용 → 승격
    expect(readArchivedRaw()).toHaveLength(1);
    expect(readArchivedRaw()[0]).toMatchObject({ kind: "risk", reason: "import" });
    preserveLocalRawBeforeReplace("risk", "share"); // 같은 내용 반복 — 이유 유지
    expect(readArchivedRaw()[0].reason).toBe("import");
  });
});

describe("이유 라벨 — 비지 않는다", () => {
  it("이유 10종은 7개 라벨 중 하나, 알 수 없는 이유·이유 없음은 kind 기준 대체", () => {
    const labels = new Set(Object.values(ARCHIVE_REASON_LABEL));
    expect([...labels].sort()).toEqual(["공유 링크 반영 전", "다른 창과 합치기 전", "동기화로 바뀌기 전", "백업 파일 불러오기 전", "복원하기 전", "앱 업데이트 전"].sort());
    expect(archiveReasonLabel({ kind: "risk", reason: "from-the-future" })).toBe("이전 버전에서 보관");
    expect(archiveReasonLabel({ kind: "risk" })).toBe("이전 버전에서 보관");
    expect(archiveReasonLabel({ kind: "routine" })).toBe("동기화로 바뀌기 전");
    expect(archiveReasonLabel({ kind: "routine", reason: "constructor" })).toBe("동기화로 바뀌기 전"); // 프로토타입 키 방어
  });
});

describe("알림 — 조용히 보관된 순간만", () => {
  it("sync-remove·tab-merge·migration·connect만 1회, routine·confirm·edit·import는 없음, 같은 reason은 1회", async () => {
    const seen: string[] = [];
    const off = onArchiveSaved((e) => seen.push(e.reason));
    on("A"); setCash([["c1", 1], ["c2", 2]]); await push("A"); await pull("B");
    on("A"); setCash([["c1", 5], ["c2", 2]]); await push("A"); await pull("B"); // routine
    on("A"); setCash([["c1", 6]]); await push("A"); await pull("B"); // remove
    expect(seen).toEqual(["sync-remove"]);
    on("A"); setCash([["c1", 7]]); await push("A"); await pull("B"); // 제거 아님(routine)
    applyImportedPayload({ assetData: { ...emptyData(), cash: [cashItem("n1", 1)] } }, { reason: "import" });
    expect(seen).toEqual(["sync-remove"]);
    applyImportedPayload({ assetData: { ...emptyData(), cash: [cashItem("n2", 1)] } }); // connect
    applyImportedPayload({ assetData: { ...emptyData(), cash: [cashItem("n3", 1)] } }); // connect 두 번째 — 같은 실행 1회
    expect(seen).toEqual(["sync-remove", "connect"]);
    off();
  });

  it("리스너 등록 전(앱 시작 직후 마이그레이션)에 생긴 알림은 큐에 담았다가 등록 시 1회 방출", () => {
    const orphan = { id: "otx", cashId: "gone", type: "deposit", amount: 5, date: "2026-12-01", reflected: false, createdAt: "2026-12-01T00:00:00Z" };
    localStorage.setItem(MAIN, JSON.stringify({ ...emptyData(), cash: [cashItem("c1", 1)], cashTransactions: [orphan] }));
    runOneTimeMigrations();
    const seen: string[] = [];
    onArchiveSaved((e) => seen.push(e.reason));
    expect(seen).toEqual(["migration"]);
  });
});

describe("롤백 — v5.246(동결 사본) 코드가 새 보관 항목을 읽어도 안전(C217·C218)", () => {
  // origin/main(5.246) readArchive·승격 로직 사본 — 알 수 없는 필드를 보존하는지만 본다
  const frozenRead = (raw: string): ArchiveEntry[] => {
    const v = JSON.parse(raw) as { entries?: unknown };
    return Array.isArray(v.entries) ? (v.entries as ArchiveEntry[]).filter((e) => e && typeof e === "object") : [];
  };
  const frozenPromote = (entries: ArchiveEntry[]): ArchiveEntry[] => {
    const last = entries[entries.length - 1];
    return [...entries.slice(0, -1), { ...last, kind: "risk" }];
  };

  it("키·v:1·kind enum 불변, reason은 선택 필드 — 5.246 코드가 읽고 승격·재기록해도 필드와 슬롯 수가 그대로", () => {
    setCash([["c1", 1]]); keep("import");
    setCash([["c2", 2]]); preserveLocalRawBeforeReplace("routine", "sync-routine");
    const raw = localStorage.getItem(ARCH)!;
    const parsed = JSON.parse(raw);
    expect(Object.keys(parsed).sort()).toEqual(["entries", "v"]);
    expect(parsed.v).toBe(1);
    for (const e of parsed.entries) expect(["risk", "routine"]).toContain(e.kind);
    const read = frozenRead(raw);
    expect(read).toHaveLength(2);
    expect(read[0].reason).toBe("import");
    const promoted = frozenPromote(read);
    expect(promoted).toHaveLength(2);
    expect(promoted[1].reason).toBe("sync-routine"); // 5.246의 승격 {...last}도 reason 보존
    // 5.246이 다시 쓴 archive를 이 버전이 읽어도 복원 가능
    localStorage.setItem(ARCH, JSON.stringify({ v: 1, entries: promoted }));
    expect(readArchivedRaw()).toHaveLength(2);
  });

  it("복원이 쓴 본 키·실물은 일반 저장 형식 — 5.246 코드의 getAssetData 경로(zod)로 읽힌다", () => {
    setCash([["c1", 1]]); const at = keep("import"); setCash([["c9", 9]]);
    expect(restoreArchivedEntry(at).ok).toBe(true);
    expect(cashIds()).toEqual(["c1"]);
    expect(JSON.parse(localStorage.getItem(MAIN)!).cash[0].id).toBe("c1");
  });
});

describe("구버전 보관 항목(reason 없음) 복원", () => {
  it("5.245~5.246이 쓴 {at, kind, main, physical, extras} 항목도 복원되고 라벨이 비지 않는다", () => {
    const oldMain = JSON.stringify({ ...emptyData(), cash: [cashItem("old1", 10)] });
    localStorage.setItem(ARCH, JSON.stringify({ v: 1, entries: [{ at: "2026-12-01T00:00:00.000Z", kind: "risk", main: oldMain, physical: null }, { at: "2026-12-02T00:00:00.000Z", main: oldMain, physical: null }] }));
    setCash([["now1", 1]]);
    const list = readArchivedRaw();
    expect(list.map((e) => archiveReasonLabel(e))).toEqual(["이전 버전에서 보관", "이전 버전에서 보관"]);
    expect(restoreArchivedEntry("2026-12-01T00:00:00.000Z").ok).toBe(true);
    expect(localStorage.getItem(MAIN)).toBe(oldMain);
  });
});

describe("교환 규칙·바꾸기 왕복", () => {
  it("[X,Y,Z]에서 Z로 복원한 뒤 되돌리기를 3번 왕복해도 X·Y가 남고 마지막 상태는 처음과 같다", () => {
    setCash([["x", 1]]); keep("import");
    setCash([["y", 2]]); keep("import");
    setCash([["z", 3]]); keep("import");
    setCash([["now", 9]]); // 현재 상태 N
    const startRaw = localStorage.getItem(MAIN)!;
    const rawsOf = () => readArchivedRaw().map((e) => JSON.parse(e.main!).cash[0].id).sort();
    expect(rawsOf()).toEqual(["x", "y", "z"]);
    const zAt = readArchivedRaw().find((e) => JSON.parse(e.main!).cash[0].id === "z")!.at;
    let undoAt: string | null = zAt;
    for (let i = 0; i < 3; i++) {
      const r = restoreArchivedEntry(undoAt!);
      expect(r.ok).toBe(true);
      undoAt = (r as { backupAt: string }).backupAt;
      expect(readArchivedRaw()).toHaveLength(3); // 같은 risk 슬롯 — 늘지 않는다
      const ids = rawsOf();
      expect(ids).toContain("x"); expect(ids).toContain("y"); // X·Y는 계속 남는다
      // 어떤 시점이든 모든 내용(x,y,z,now)이 현재 상태 또는 보관본 중 하나로 남는다
      expect([...ids, cashIds()[0]].sort()).toEqual(["now", "x", "y", "z"]);
      // 되돌리기 = 방금 만든 '복원하기 전' 보관본으로 바꾸기
      const back = restoreArchivedEntry(undoAt!);
      expect(back.ok).toBe(true);
      undoAt = (back as { backupAt: string }).backupAt;
      // 되돌린 직후 현재 상태 = N, Z 보관본(되돌리기 전 상태)이 undoAt
      expect(localStorage.getItem(MAIN)).toBe(startRaw.replace(/"lastUpdated":"[^"]*"/, (m) => m)); // 원문 그대로
      expect(cashIds()).toEqual(["now"]);
    }
    expect(localStorage.getItem(MAIN)).toBe(startRaw);
  });

  it("고른 보관본이 일상(routine)이면 새 항목은 risk — risk가 3칸을 넘으면 가장 오래된 risk가 밀리고 확인창 조건(getArchiveEvictionAt)에 잡힌다", () => {
    setCash([["a", 1]]); const aAt = keep("import");
    setCash([["b", 2]]); keep("import");
    setCash([["c", 3]]); keep("import");
    setCash([["r", 4]]); preserveLocalRawBeforeReplace("routine", "sync-routine");
    const routineAt = readArchivedRaw()[0].at;
    setCash([["n", 5]]);
    expect(getArchiveEvictionAt(routineAt)).toBe(aAt); // routine 선택 → risk 3 + 새 risk 1 = 4 → a가 밀림
    expect(getArchiveEvictionAt()).toBe(aAt); // 파일 가져오기도 같음
    const riskAt = readArchivedRaw().find((e) => e.kind === "risk")!.at;
    expect(getArchiveEvictionAt(riskAt)).toBeNull(); // risk 선택은 같은 슬롯 교환 — 밀림 없음
    expect(restoreArchivedEntry(routineAt).ok).toBe(true);
    expect(readArchivedRaw().filter((e) => e.kind !== "routine")).toHaveLength(3);
    expect(readArchivedRaw().some((e) => e.at === aAt)).toBe(false);
  });

  it("A → 파일 B → A로 복원 → 되돌리기 → B: share_owner_id 불변·스냅샷 손실 행 0", () => {
    localStorage.setItem(STORAGE_KEYS.shareOwnerId, "owner-1");
    localStorage.setItem(STORAGE_KEYS.dailySnapshots, JSON.stringify([{ date: "2099-01-01", netAsset: 1, financialAsset: 1 }, { date: "2099-01-02", netAsset: 2, financialAsset: 2 }]));
    setCash([["A", 1]]);
    applyImportedPayload({ assetData: { ...emptyData(), cash: [cashItem("B", 2)] } }, { reason: "import" }); // A 보관
    expect(cashIds()).toEqual(["B"]);
    const aAt = readArchivedRaw().find((e) => e.reason === "import")!.at;
    // 가져오기 뒤 새 날짜 행이 생겼다고 가정(보관본 이후 날짜)
    localStorage.setItem(STORAGE_KEYS.dailySnapshots, JSON.stringify([{ date: "2099-01-02", netAsset: 22, financialAsset: 22 }, { date: "2099-01-03", netAsset: 3, financialAsset: 3 }]));
    localStorage.setItem(STORAGE_KEYS.shareOwnerId, "owner-2"); // 그 사이 새로 공유한 링크
    const r = restoreArchivedEntry(aAt);
    expect(r.ok).toBe(true);
    expect(cashIds()).toEqual(["A"]);
    expect(localStorage.getItem(STORAGE_KEYS.shareOwnerId)).toBe("owner-2"); // 복원 대상 제외
    const daily = JSON.parse(localStorage.getItem(STORAGE_KEYS.dailySnapshots)!) as { date: string; netAsset: number }[];
    expect(daily.map((d) => d.date)).toEqual(["2099-01-01", "2099-01-02", "2099-01-03"]); // 합집합 — 손실 0
    expect(daily.find((d) => d.date === "2099-01-02")!.netAsset).toBe(2); // 같은 날짜는 보관본 값
    const back = restoreArchivedEntry((r as { backupAt: string }).backupAt);
    expect(back.ok).toBe(true);
    expect(cashIds()).toEqual(["B"]);
    expect(localStorage.getItem(STORAGE_KEYS.shareOwnerId)).toBe("owner-2");
  });

  it("본 키·실물·이름표·분류 표시는 보관본 원문과 바이트 동일, 보관본에 없는 extras 키는 삭제", () => {
    saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1)], physicalAssets: [gold("P1")] });
    localStorage.setItem(STORAGE_KEYS.stockLabels, '{"AAA":"라벨"}');
    const archivedMain = localStorage.getItem(MAIN)!;
    const archivedPhys = localStorage.getItem(PKEY)!;
    const at = keep("import");
    saveAssetData({ ...emptyData(), cash: [cashItem("c2", 2)], physicalAssets: [] });
    localStorage.setItem(STORAGE_KEYS.cashTxTags, '{"t1":"dividend"}'); // 보관본에는 없던 키
    expect(restoreArchivedEntry(at).ok).toBe(true);
    expect(localStorage.getItem(MAIN)).toBe(archivedMain);
    expect(localStorage.getItem(PKEY)).toBe(archivedPhys);
    expect(localStorage.getItem(STORAGE_KEYS.stockLabels)).toBe('{"AAA":"라벨"}');
    expect(localStorage.getItem(STORAGE_KEYS.cashTxTags)).toBeNull();
  });

  it("보류 항목이 든 보관본: 읽지 못한 원문이 그대로 남는다", () => {
    const pendingTx = { id: "ptx", cashId: "c1", type: "future-kind", amount: "?" };
    localStorage.setItem(MAIN, JSON.stringify({ ...emptyData(), cash: [cashItem("c1", 1)], cashTransactions: [pendingTx] }));
    const heldMain = localStorage.getItem(MAIN)!;
    const at = keep("import");
    localStorage.setItem(MAIN, JSON.stringify({ ...emptyData(), cash: [cashItem("c2", 2)] }));
    expect(restoreArchivedEntry(at).ok).toBe(true);
    expect(localStorage.getItem(MAIN)).toBe(heldMain);
    expect(JSON.parse(localStorage.getItem(MAIN)!).cashTransactions[0].id).toBe("ptx");
  });

  it("전체를 읽을 수 없는 보관본: 바꾸기 경로 없음(본 키 불변), 내려받기는 가능", () => {
    localStorage.setItem(ARCH, JSON.stringify({ v: 1, entries: [{ at: "2026-12-01T00:00:00.000Z", kind: "risk", main: "{broken", physical: null }] }));
    setCash([["c1", 1]]);
    const before = localStorage.getItem(MAIN);
    expect(isArchiveEntryReadable(readArchivedRaw()[0])).toBe(false);
    expect(restoreArchivedEntry("2026-12-01T00:00:00.000Z")).toEqual({ ok: false, reason: "unreadable" });
    expect(localStorage.getItem(MAIN)).toBe(before);
    const files: { name: string; text: string }[] = [];
    (globalThis as unknown as { document: unknown }).document = { createElement: () => { const a = { download: "", href: "", click: () => files.push({ name: a.download, text: "" }) }; return a; } };
    (globalThis as unknown as { URL: unknown }).URL = Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => {} });
    expect(downloadArchivedRaw("2026-12-01T00:00:00.000Z")).toBe(true);
    expect(files[0].name).toBe("secretasset-archive-2026-12-01-0900.json"); // KST 파일명
  });

  it("바꾸기 전 보관이 실패하면 어떤 키도 바뀌지 않는다(Quota 모의, S6)", () => {
    setCash([["c1", 1]]); const at = keep("import"); setCash([["c2", 2]]);
    const real = g.localStorage!;
    const mainBefore = real.getItem(MAIN); const physBefore = real.getItem(PKEY);
    g.localStorage = new Proxy(real, {
      get: (t, p) => (p === "setItem" ? (k: string, v: string) => { if (k === ARCH) throw new DOMException("full", "QuotaExceededError"); t.setItem(k, v); } : Reflect.get(t, p)),
    });
    expect(restoreArchivedEntry(at)).toEqual({ ok: false, reason: "preserve-failed" });
    expect(real.getItem(MAIN)).toBe(mainBefore);
    expect(real.getItem(PKEY)).toBe(physBefore);
  });
});

describe("409 — 복원 직후 push 충돌", () => {
  it("복원 → push conflict → force pull: 복원 상태가 sync-edit 보관본으로 남고 overwrite-guard가 덮인 항목 3종을 알린다(확인창 없음)", async () => {
    // 기준: c1=1000, c2=2000, c3=3000 — A가 push, B가 pull(기준점)
    on("A"); setCash([["c1", 1000], ["c2", 2000], ["c3", 3000]]); expect((await push("A")).status).toBe("ok");
    expect((await pull("B")).status).toBe("ok");
    on("B");
    setBaseline(captureSnapshot(getAssetData())); // 마지막 동기화 성공 시점
    // B의 보관본 T: c1=1500, c2=2200, (c3 없음) → 복원하면 c1 수정·c2 수정·c3 삭제
    saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1500), cashItem("c2", 2200)] });
    const tAt = keep("import");
    saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1000), cashItem("c2", 2000), cashItem("c3", 3000)] });
    expect(restoreArchivedEntry(tAt).ok).toBe(true);
    const restoredRaw = localStorage.getItem(MAIN)!;
    expect(cashIds()).toEqual(["c1", "c2"]);
    // 그 사이 다른 기기(A)가 선행: c1=7000, c2 삭제, c3 유지 → v2
    on("A"); setCash([["c1", 7000], ["c3", 3000]]); expect((await push("A")).status).toBe("ok");
    // B: push는 baseVersion 불일치로 conflict
    expect((await push("B")).status).toBe("conflict");
    // 강제 pull(편집 대기 = riskArchive) — 확인창(confirm-wipe) 없이 ok
    on("B");
    const before = beginPull(getAssetData(), true);
    const r = await pull("B", { riskArchive: true });
    expect(r.status).toBe("ok");
    commitPull(before, getAssetData());
    // ① pull 직전 복원 상태가 risk 보관본(sync-edit)으로 남아 같은 화면에서 다시 복원할 수 있다
    // (원격이 c2를 지웠으므로 pull 보관 이유는 우선순위상 sync-remove — 편집 대기만 있는 경우의 sync-edit는 reason 테스트가 단정)
    const edit = readArchivedRaw().find((e) => e.reason === "sync-remove" || e.reason === "sync-edit")!;
    expect(edit.kind).toBe("risk");
    expect(edit.main).toBe(restoredRaw);
    // ② overwrite-guard가 덮인 입력 항목을 알린다
    const kinds = getEntries().map((e) => `${e.kind}:${e.key}`).sort();
    expect(kinds).toEqual(["modified:cash:c1", "remoteDeleted:cash:c2", "resurrected:cash:c3"]);
    // 보관본으로 다시 복원 가능
    expect(restoreArchivedEntry(edit.at).ok).toBe(true);
    expect(localStorage.getItem(MAIN)).toBe(restoredRaw);
  });
});

describe("보관 데이터 누출 없음 — 서버 미전송(C219)", () => {
  it("보관본 원문은 내보내기·동기화 payload·백업 파일에 실리지 않고, 복원 흐름은 네트워크 요청 0", async () => {
    saveAssetData({ ...emptyData(), cash: [{ ...cashItem("c1", 1), name: "ARCHIVE-MARKER-계좌" }] });
    const at = keep("import");
    saveAssetData({ ...emptyData(), cash: [cashItem("c2", 2)] });
    const payload = JSON.stringify(buildExportPayload());
    expect(payload).not.toContain("ARCHIVE-MARKER");
    expect(payload).not.toContain("asset_data_archive");
    // 복원 흐름(보관·교환·쓰기)은 네트워크를 쓰지 않는다
    fetchCalls = 0;
    expect(restoreArchivedEntry(at).ok).toBe(true);
    expect(fetchCalls).toBe(0);
    // 복원 뒤 payload에는 '지금 상태'만(이전 현재 상태는 보관본에만)
    const after = JSON.stringify(buildExportPayload());
    expect(after).toContain("ARCHIVE-MARKER");
    expect(after).not.toContain("asset_data_archive");
    const snapshotKeys = Object.keys(JSON.parse(after));
    expect(snapshotKeys).not.toContain("archive");
  });

  it("공유 토큰·동기화 payload를 만드는 함수 본문은 보관 키를 참조하지 않는다", () => {
    const src = readFileSync("src/lib/asset/asset-storage.ts", "utf8");
    const body = (name: string) => { const i = src.indexOf(name); return src.slice(i, i + 1500); };
    expect(body("export function buildExportPayload")).not.toMatch(/assetDataArchive|readArchive/);
    expect(body("export async function generateShareToken")).not.toMatch(/assetDataArchive|readArchive/);
    expect(readFileSync("src/lib/cloud-sync/sync-client.ts", "utf8")).not.toMatch(/assetDataArchive|readArchive/);
    expect(collectLocalRaw().extras[ARCH]).toBeUndefined(); // 보관 키 자체는 보관 대상 키가 아니다
  });

  it("보관 키는 '모든 데이터 삭제' 때 함께 지워진다(현행 유지)", async () => {
    setCash([["c1", 1]]); keep("import");
    const { clearAssetDataUnreadableCopy } = await import("../asset/asset-storage");
    clearAssetDataUnreadableCopy();
    expect(localStorage.getItem(ARCH)).toBeNull();
  });
});

describe("readArchivedRaw 표시 정렬(ui-review)", () => {
  it("저장 순서와 무관하게 at 최신순, 저장 값은 불변", () => {
    on("A");
    const mk = (at: string) => ({ at, main: "{}", physical: null });
    const stored = [mk("2026-12-02T00:00:00.000Z"), mk("2026-12-05T00:00:00.000Z"), mk("2026-12-01T00:00:00.000Z")];
    dev.A.setItem(ARCH, JSON.stringify({ entries: stored }));
    expect(readArchivedRaw().map((e) => e.at.slice(0, 10))).toEqual(["2026-12-05", "2026-12-02", "2026-12-01"]);
    expect(JSON.parse(dev.A.getItem(ARCH)!).entries.map((e: { at: string }) => e.at.slice(0, 10))).toEqual(["2026-12-02", "2026-12-05", "2026-12-01"]);
  });
});
