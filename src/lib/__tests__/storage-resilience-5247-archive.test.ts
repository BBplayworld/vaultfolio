// #534(5.247) qa 재제출 — F1(실물 보관)·R1(pull 제거 전 롤링 보관)·R5(고아 정리 마이그레이션이 보류 원문 보존)·보관 용량·전체 삭제.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  __resetStorageGuardsForTest, allowEmptyPush, applyImportedPayload, clearAssetDataUnreadableCopy, downloadLocalRaw, getAssetData,
  PreserveRequiredError, preserveLocalRawBeforeReplace, readArchivedRaw, saveAssetData, mergeOtherTabChanges,
} from "../asset/asset-storage";
import { deriveKeys, type AssetKeys } from "../cloud-sync/crypto";
import { pullAsset, pushAsset } from "../cloud-sync/sync-client";
import { runOneTimeMigrations } from "../one-time-migrations";
import { STORAGE_KEYS } from "../local-storage";
import { cashItem, emptyData, g, gold, memoryStorage } from "./physical-fixtures";

const AID = "test-asset-id-1234567890";
const MAIN = STORAGE_KEYS.assetData;
const PKEY = STORAGE_KEYS.physicalAssets;
let server: { version: number; iv?: string; ciphertext?: string };
let keys: AssetKeys;
const dev = { A: memoryStorage(), B: memoryStorage() };
type Name = keyof typeof dev;
const on = (n: Name) => { g.localStorage = dev[n]; };
const push = async (n: Name) => { on(n); return pushAsset(AID, keys); };
const pull = async (n: Name, o?: { confirmWipe?: boolean }) => { on(n); return pullAsset(AID, keys, o); };

beforeEach(async () => {
  g.window = Object.assign(globalThis, { dispatchEvent: () => true }) as never;
  dev.A = memoryStorage(); dev.B = memoryStorage(); g.localStorage = dev.A;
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
});
afterEach(() => {
  __resetStorageGuardsForTest();
  delete g.window; delete g.localStorage; delete g.fetch;
  delete (globalThis as unknown as { document?: unknown }).document;
});

describe("F1 실물 원문도 교체 전에 보관된다", () => {
  it("S5 [비운 상태로 맞추기]: 본 키(c1)와 실물(P1) 원문이 보관본에 남는다(qa 재현)", async () => {
    on("A"); saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1000)], physicalAssets: [gold("P1")] });
    expect((await push("A")).status).toBe("ok");
    expect((await pull("B")).status).toBe("ok");
    on("A"); saveAssetData({ ...emptyData(), physicalAssets: [] }); allowEmptyPush();
    expect((await push("A")).status).toBe("ok");
    expect((await pull("B")).status).toBe("confirm-wipe");
    on("B");
    const beforeMain = localStorage.getItem(MAIN), beforePhys = localStorage.getItem(PKEY);
    expect((await pull("B", { confirmWipe: true })).status).toBe("ok");
    expect(JSON.parse(localStorage.getItem(PKEY)!)).toEqual([]);
    const [latest] = readArchivedRaw();
    expect(latest.main).toBe(beforeMain);
    expect(latest.physical).toBe(beforePhys);
    expect(JSON.parse(latest.physical!)[0].id).toBe("P1");
  });

  it("가져오기(physicalAssets:[]): 실물 원문이 보관된다", () => {
    saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1)], physicalAssets: [gold("P1")] });
    applyImportedPayload({ assetData: { ...emptyData(), cash: [cashItem("n1", 1)], physicalAssets: [] } });
    expect(JSON.parse(readArchivedRaw()[0].physical!)[0].id).toBe("P1");
  });

  it("복사(보관) 실패: 실물까지 내려받기 전에는 교체 불가, 내려받으면 가능, 파일은 본 키·실물 2개", () => {
    saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1)], physicalAssets: [gold("P1")] });
    const real = g.localStorage!;
    g.localStorage = new Proxy(real, {
      get: (t, p) => (p === "setItem" ? (k: string, v: string) => { if (k === STORAGE_KEYS.assetDataArchive) throw new DOMException("full", "QuotaExceededError"); t.setItem(k, v); } : Reflect.get(t, p)),
    });
    const files: string[] = [];
    (globalThis as unknown as { document: unknown }).document = { createElement: () => { const a = { download: "", click: () => files.push(a.download) }; return a; } };
    expect(() => applyImportedPayload({ assetData: { ...emptyData(), physicalAssets: [] } })).toThrow(PreserveRequiredError);
    expect(JSON.parse(real.getItem(PKEY)!)).toHaveLength(1); // 교체되지 않았다
    expect(downloadLocalRaw()).toBe(true);
    expect(files).toHaveLength(2);
    expect(() => applyImportedPayload({ assetData: { ...emptyData(), physicalAssets: [] } })).not.toThrow();
  });

  it("'모든 데이터 삭제'(clearAssetDataUnreadableCopy)에서 롤링 보관도 함께 지운다", () => {
    saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1)] });
    expect(preserveLocalRawBeforeReplace()).toBe(true);
    expect(localStorage.getItem(STORAGE_KEYS.assetDataArchive)).not.toBeNull();
    clearAssetDataUnreadableCopy();
    expect(localStorage.getItem(STORAGE_KEYS.assetDataArchive)).toBeNull();
  });
});

describe("R1 pull이 로컬 항목을 조용히 제거해도 원문이 남는다", () => {
  it("구버전 A가 c9만 push → 확인창, 맞추면 B의 c1~c3은 반영되지만 보관본에 남는다", async () => {
    on("A"); saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1), cashItem("c2", 2), cashItem("c3", 3)] });
    await push("A"); await pull("B");
    on("A"); saveAssetData({ ...emptyData(), cash: [cashItem("c9", 9)] }); // 읽기 실패 후 c9만 가진 구버전 기기 시뮬
    expect((await push("A")).status).toBe("ok");
    on("B");
    const before = localStorage.getItem(MAIN);
    // M1: 기준점 항목(c1~c3)이 하나도 안 남으면 원격 새 항목(c9)이 있어도 확인창(replaced)
    const r = await pull("B");
    expect(r.status).toBe("confirm-wipe");
    expect(localStorage.getItem(MAIN)).toBe(before); // [이 기기 자산 유지]면 본 키 불변
    expect(readArchivedRaw()).toHaveLength(0);
    expect((await pull("B", { confirmWipe: true })).status).toBe("ok");
    expect(getAssetData().cash.map((c) => c.id)).toEqual(["c9"]);
    const [latest] = readArchivedRaw();
    expect(latest.main).toBe(before);
    expect(JSON.parse(latest.main!).cash.map((c: { id: string }) => c.id)).toEqual(["c1", "c2", "c3"]);
  });

  it("일부만 제거하는 pull(c1 삭제, c2 유지)은 확인창 없이 반영되고 보관만 남는다", async () => {
    on("A"); saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1), cashItem("c2", 2)] });
    await push("A"); await pull("B");
    on("A"); saveAssetData({ ...emptyData(), cash: [cashItem("c2", 2), cashItem("c5", 5)] });
    await push("A");
    on("B"); const before = localStorage.getItem(MAIN);
    expect((await pull("B")).status).toBe("ok");
    expect(getAssetData().cash.map((c) => c.id)).toEqual(["c2", "c5"]);
    expect(readArchivedRaw()[0].main).toBe(before);
  });

  it("제거가 없는 평범한 pull(값만 바뀜·항목 추가)도 직전 원문을 일상 보관 1칸에 남긴다", async () => {
    on("A"); saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1)] });
    await push("A"); await pull("B");
    on("A"); saveAssetData({ ...emptyData(), cash: [cashItem("c1", 5), cashItem("c2", 2)] });
    await push("A");
    expect((await pull("B")).status).toBe("ok");
    const arch = readArchivedRaw();
    expect(arch).toHaveLength(1);
    expect(arch[0].kind).toBe("routine");
    expect(JSON.parse(arch[0].main!).cash).toHaveLength(1);
  });

  it("일상 pull을 여러 번 해도 일상 보관은 1칸이고, 위험 이벤트(제거) 보관본을 밀어내지 않는다", async () => {
    on("A"); saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1), cashItem("c2", 2)] });
    await push("A"); await pull("B");
    // A가 c2를 지움 → B pull = 제거(위험 보관)
    on("A"); saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1)] }); await push("A");
    expect((await pull("B")).status).toBe("ok");
    expect(readArchivedRaw().filter((e) => e.kind !== "routine")).toHaveLength(1);
    for (const n of [3, 4, 5, 6]) {
      on("A"); saveAssetData({ ...emptyData(), cash: [cashItem("c1", n)] }); await push("A");
      expect((await pull("B")).status).toBe("ok");
    }
    const arch = readArchivedRaw();
    expect(arch.filter((e) => e.kind === "routine")).toHaveLength(1);
    const risk = arch.filter((e) => e.kind !== "routine");
    expect(risk).toHaveLength(1);
    expect(JSON.parse(risk[0].main!).cash.map((c: { id: string }) => c.id)).toEqual(["c1", "c2"]); // 제거 직전 원문 유지
  });

  it("clear 뒤 저장이 실패하면 로컬 원문을 되돌리고 중단한다(동기화 중단·부분 쓰기 진단 ②)", async () => {
    on("A"); saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1)] });
    await push("A"); await pull("B");
    on("A"); saveAssetData({ ...emptyData(), cash: [cashItem("c1", 9)] }); await push("A");
    on("B");
    const before = localStorage.getItem(MAIN);
    const real = dev.B;
    // 새 값의 본 키 쓰기만 계속 실패시키는 저장소(되돌리기=원래 원문 쓰기는 통과)
    const armed = true;
    dev.B = new Proxy(real, {
      get: (t, p) => {
        if (p !== "setItem") return Reflect.get(t, p);
        return (k: string, v: string) => {
          if (armed && k === MAIN && v !== before) { throw new DOMException("full", "QuotaExceededError"); }
          t.setItem(k, v);
        };
      },
    });
    const r = await pull("B");
    expect(r.status).toBe("error");
    expect(localStorage.getItem(MAIN)).toBe(before);
  });

  it("롤링: 최근 3건만 남고, 같은 내용은 중복으로 쌓지 않는다", () => {
    for (const n of [1, 2, 3, 4]) {
      saveAssetData({ ...emptyData(), cash: [cashItem(`c${n}`, n)] });
      expect(preserveLocalRawBeforeReplace()).toBe(true);
    }
    expect(preserveLocalRawBeforeReplace()).toBe(true); // 같은 내용 반복
    const ids = readArchivedRaw().map((e) => JSON.parse(e.main!).cash[0].id);
    expect(ids).toEqual(["c4", "c3", "c2"]);
  });
});

describe("R5 고아 거래 정리 마이그레이션은 보류 원문을 지우지 않는다", () => {
  it("읽지 못하는 거래(보류)는 참조 id가 없어도 남고, 읽을 수 있는 고아 거래만 정리된다", () => {
    const pendingTx = { id: "ptx", cashId: "gone", type: "future-kind", amount: "?" };
    const orphan = { id: "otx", cashId: "gone", type: "deposit", amount: 5, date: "2026-12-01", reflected: false, createdAt: "2026-12-01T00:00:00Z" };
    const keep = { ...orphan, id: "ktx", cashId: "c1" };
    localStorage.setItem(MAIN, JSON.stringify({ ...emptyData(), cash: [cashItem("c1", 1)], cashTransactions: [pendingTx, orphan, keep] }));
    runOneTimeMigrations();
    const ids = JSON.parse(localStorage.getItem(MAIN)!).cashTransactions.map((t: { id: string }) => t.id);
    expect(ids).toEqual(["ptx", "ktx"]);
  });
});

describe("F6 파생·사용자 기록 키(스냅샷·아카이브·이름표·분류 표시)도 교체 전에 보관된다", () => {
  const seedRecords = () => {
    saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1)] });
    localStorage.setItem(STORAGE_KEYS.dailySnapshots, JSON.stringify([{ date: "2026-12-06", netAsset: 1, financialAsset: 1 }]));
    localStorage.setItem(STORAGE_KEYS.monthlySnapshots, JSON.stringify([{ month: "2026-11", netAsset: 1, financialAsset: 1 }]));
    localStorage.setItem(STORAGE_KEYS.dailyArchive, JSON.stringify({ "2026-10": [] }));
    localStorage.setItem(STORAGE_KEYS.stockLabels, JSON.stringify({ v: 1 }));
    localStorage.setItem(STORAGE_KEYS.cashTxTags, JSON.stringify({ v: 1 }));
    localStorage.setItem(STORAGE_KEYS.profitBasis, "sameBusinessDay");
  };
  const RECORD_KEYS = [STORAGE_KEYS.dailySnapshots, STORAGE_KEYS.monthlySnapshots, STORAGE_KEYS.dailyArchive, STORAGE_KEYS.stockLabels, STORAGE_KEYS.cashTxTags, STORAGE_KEYS.profitBasis];

  it("스냅샷을 가진 기기의 가져오기: 교체 뒤에도 보관본에 원문이 있다", () => {
    seedRecords();
    const before = Object.fromEntries(RECORD_KEYS.map((k) => [k, localStorage.getItem(k)]));
    applyImportedPayload({ assetData: { ...emptyData(), cash: [cashItem("n1", 1)] }, snapshots: { daily: [{ date: "2026-12-07", netAsset: 9, financialAsset: 9 }], monthly: [] } });
    const [latest] = readArchivedRaw();
    for (const k of RECORD_KEYS) expect(latest.extras?.[k]).toBe(before[k]);
  });

  it("공유 반영 경로(applySharedData)는 교체 전에 같은 보관을 호출한다", async () => {
    seedRecords();
    expect(preserveLocalRawBeforeReplace()).toBe(true);
    expect(readArchivedRaw()[0].extras?.[STORAGE_KEYS.cashTxTags]).toBe('{"v":1}');
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("../../contexts/asset-data-context.tsx", import.meta.url), "utf8");
    const body = src.slice(src.indexOf("const applySharedData = useCallback("));
    expect(body.indexOf('preserveLocalRawBeforeReplace("risk", "share")')).toBeGreaterThan(0);
    expect(body.indexOf('preserveLocalRawBeforeReplace("risk", "share")')).toBeLessThan(body.indexOf("clearCashTxTags()"));
  });

  it("clearAssetData가 지우는 secretasset_ 키 중 재생성 불가 사용자 기록은 모두 보관 대상이다(누락 단정)", async () => {
    const { clearAssetData } = await import("../asset/asset-storage");
    // 재생성 가능한 캐시·UI 상태(보관 대상 아님) — dev-notes '보관 대상 키 표'
    const REGENERABLE = new Set<string>([
      STORAGE_KEYS.exchangeRate, STORAGE_KEYS.exchangeSyncDate, STORAGE_KEYS.stockMarkets, STORAGE_KEYS.exchangeHistory,
      STORAGE_KEYS.lastVisitDate, STORAGE_KEYS.stockDisplayCurrency, STORAGE_KEYS.onboardingWizardStatus,
    ]);
    const all = Object.values(STORAGE_KEYS).filter((k) => k.startsWith("secretasset_"));
    for (const k of all) localStorage.setItem(k, "x");
    clearAssetData();
    const removed = all.filter((k) => localStorage.getItem(k) === null && k !== MAIN);
    const archived = new Set<string>([STORAGE_KEYS.dailySnapshots, STORAGE_KEYS.monthlySnapshots, STORAGE_KEYS.dailyArchive, STORAGE_KEYS.profitBasis, STORAGE_KEYS.nickname, STORAGE_KEYS.shareOwnerId]);
    expect(removed.filter((k) => !REGENERABLE.has(k) && !archived.has(k))).toEqual([]);
  });

  it("보관 최신 1건조차 쓰지 못하면(Quota) 내려받기 전 교체 0 — 기록 파일 포함, 내려받으면 가능", () => {
    seedRecords();
    const real = g.localStorage!;
    g.localStorage = new Proxy(real, {
      get: (t, p) => (p === "setItem" ? (k: string, v: string) => { if (k === STORAGE_KEYS.assetDataArchive) throw new DOMException("full", "QuotaExceededError"); t.setItem(k, v); } : Reflect.get(t, p)),
    });
    const files: string[] = [];
    (globalThis as unknown as { document: unknown }).document = { createElement: () => { const a = { download: "", click: () => files.push(a.download) }; return a; } };
    expect(() => applyImportedPayload({ assetData: { ...emptyData(), cash: [cashItem("n1", 1)] } })).toThrow(PreserveRequiredError);
    expect(real.getItem(STORAGE_KEYS.dailySnapshots)).not.toBeNull();
    expect(downloadLocalRaw()).toBe(true);
    expect(files.some((f) => f.includes("records"))).toBe(true);
    expect(() => applyImportedPayload({ assetData: { ...emptyData(), cash: [cashItem("n1", 1)] } })).not.toThrow();
  });
});

// 동기화 비정상 타이밍 진단(대표 지시 2026-12-07) — 근거 표는 dev-notes '동기화 비정상 타이밍 진단'
describe("동기화 비정상 타이밍: 확인 없이 잃는 경로는 보관본이 막는다", () => {
  const ids = (k: string) => (JSON.parse(localStorage.getItem(MAIN)!).cash as { id: string }[]).map((c) => c.id).sort().join(",") + `@${k}`;

  it("① 두 기기 동시 편집: 나중 push는 409로 거절되고(서버 덮어쓰기 0), pull 뒤 B의 편집 전 원문은 보관본에 남으며 B의 새 항목은 살아남는다", async () => {
    on("A"); saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1)] });
    await push("A"); await pull("B");
    on("A"); saveAssetData({ ...emptyData(), cash: [cashItem("c1", 100)] });
    expect((await push("A")).status).toBe("ok");
    const afterA = server.version;
    on("B"); saveAssetData({ ...emptyData(), cash: [cashItem("c1", 7), cashItem("c3", 3)] }); // pull 전 편집(값 변경 + 새 항목)
    const stale = await push("B");
    expect(stale.status).toBe("conflict");
    expect(server.version).toBe(afterA); // 앞선 편집은 서버에서 덮이지 않았다
    const bRaw = localStorage.getItem(MAIN);
    expect((await pull("B")).status).toBe("ok");
    expect(ids("B")).toContain("c1,c3"); // B의 새 항목 유지(추가 전용 병합)
    expect(readArchivedRaw().some((e) => e.main === bRaw)).toBe(true); // B가 고친 값(c1=7)의 원문 보관
  });

  it("② push 응답이 유실돼(서버는 반영·기기는 버전 미갱신) 다시 push해도 기록 손실 0 — 409 → pull로 수렴", async () => {
    on("A"); saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1)] });
    await push("A");
    saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1), cashItem("c2", 2)] });
    const realFetch = g.fetch as (...a: unknown[]) => Promise<unknown>;
    let first = true;
    g.fetch = vi.fn(async (...a: unknown[]) => { const r = await realFetch(...a); if (first) { first = false; throw new Error("network"); } return r; });
    expect((await push("A")).status).toBe("error"); // 서버엔 들어갔지만 응답을 못 받음
    g.fetch = realFetch;
    expect((await push("A")).status).toBe("conflict"); // 같은 기준 버전 재시도 → 거절(이중 반영 0)
    expect((await pull("A")).status).toBe("ok");
    expect(ids("A")).toContain("c1,c2");
  });

  it("마이그레이션 쓰기(고아 거래 정리)도 직전 원문을 보관한다", () => {
    localStorage.setItem(MAIN, JSON.stringify({ ...emptyData(), cash: [cashItem("c1", 1)], cashTransactions: [{ id: "t1", cashId: "gone", type: "deposit", amount: 5, date: "2026-12-01", reflected: false, createdAt: "2026-12-01T00:00:00Z" }] }));
    const before = localStorage.getItem(MAIN);
    runOneTimeMigrations();
    expect(readArchivedRaw().some((e) => e.main === before)).toBe(true);
  });
});

describe("대표 조건 CEO 보정: 위험 보관 승격·2탭·보관 축소 순서", () => {
  it("1-a 대기 중인 내 편집이 있을 때(riskArchive) 값만 바뀌는 pull도 위험 슬롯에 남는다", async () => {
    on("A"); saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1)] });
    await push("A"); await pull("B");
    on("A"); saveAssetData({ ...emptyData(), cash: [cashItem("c1", 5)] }); await push("A");
    on("B"); saveAssetData({ ...emptyData(), cash: [cashItem("c1", 2)] }); // B의 미전송 편집
    const edited = localStorage.getItem(MAIN);
    expect((await pullAsset(AID, keys, { riskArchive: true })).status).toBe("ok");
    const arch = readArchivedRaw();
    expect(arch[0].kind).toBe("risk");
    expect(arch[0].main).toBe(edited);
    // 이후 일상 pull이 여러 번 와도 편집 원문(위험 보관)은 남는다
    for (const n of [6, 7, 8]) { on("A"); saveAssetData({ ...emptyData(), cash: [cashItem("c1", n)] }); await push("A"); await pull("B"); }
    expect(readArchivedRaw().some((e) => e.main === edited && e.kind === "risk")).toBe(true);
  });

  it("④ 2탭: 낡은 탭의 저장이 다른 탭의 pull 결과를 되돌리지 않는다(3자 병합 + 위험 보관), 확인창 없음", () => {
    saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1), cashItem("c2", 2), cashItem("c3", 3)] });
    const stale = getAssetData(); // 탭2가 들고 있는 화면 상태(저장소가 바뀌기 전)
    // 탭1이 pull·편집으로 바꾼 결과를 저장소에 쓴다(다른 탭의 쓰기 = 이 탭의 lastSeen을 거치지 않는 직접 쓰기)
    const other = JSON.parse(localStorage.getItem(MAIN)!);
    other.cash = [cashItem("c1", 100), cashItem("c3", 3), cashItem("c4", 4)]; // c1 값 변경, c2 삭제, c4 추가
    localStorage.setItem(MAIN, JSON.stringify(other));
    const otherRaw = localStorage.getItem(MAIN);
    // 탭2가 낡은 상태에서 c3만 고쳐 저장
    expect(saveAssetData({ ...stale, cash: stale.cash.map((c) => (c.id === "c3" ? { ...c, balance: 33 } : c)) })).toBe(true);
    const cash = getAssetData().cash;
    expect(cash.map((c) => c.id).sort()).toEqual(["c1", "c3", "c4"]); // 다른 탭의 삭제(c2)·추가(c4) 유지
    expect(cash.find((c) => c.id === "c1")!.balance).toBe(100); // 다른 탭의 값 변경 유지
    expect(cash.find((c) => c.id === "c3")!.balance).toBe(33); // 이 탭의 편집 유지
    expect(readArchivedRaw().some((e) => e.main === otherRaw && e.kind === "risk")).toBe(true);
  });

  it("2탭이어도 같은 탭 안의 연속 저장은 병합·보관을 일으키지 않는다", () => {
    saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1)] });
    saveAssetData({ ...emptyData(), cash: [cashItem("c1", 2)] });
    saveAssetData({ ...emptyData(), cash: [cashItem("c1", 3)] });
    expect(readArchivedRaw()).toHaveLength(0);
  });
});

// qa 전체 재검증: 2탭 병합이 실물·닉네임·부모-자식(고아 0)까지 무손실이어야 한다
describe("④ 2탭 병합 — 실물·닉네임·고아 0", () => {
  const stockOf = (id: string) => ({ id, category: "domestic" as const, currency: "KRW" as const, name: `종목${id}`, ticker: "005930", quantity: 10, averagePrice: 60000, currentPrice: 70000, purchaseDate: "2023-01-02" });
  const stockTx = (id: string, stockId: string) => ({ id, stockId, ticker: "005930", stockName: "삼성전자", type: "buy" as const, quantity: 1, price: 100, currency: "KRW" as const, date: "2024-03-04", reflected: true, createdAt: "2024-03-04T00:00:00Z" });
  const cashTx = (id: string, cashId: string) => ({ id, cashId, type: "deposit" as const, amount: 5, currency: "KRW" as const, date: "2026-12-01", reflected: false, createdAt: "2026-12-01T00:00:00Z" });
  /** 다른 탭의 쓰기 = lastSeen을 거치지 않는 직접 쓰기 */
  const otherTab = (mutate: (d: Record<string, unknown>) => void, physical?: unknown[]) => {
    const d = JSON.parse(localStorage.getItem(MAIN)!);
    mutate(d);
    localStorage.setItem(MAIN, JSON.stringify(d));
    if (physical) localStorage.setItem(PKEY, JSON.stringify(physical));
  };
  const orphans = () => {
    const d = getAssetData();
    const ids = (a: { id: string }[]) => new Set(a.map((x) => x.id));
    const out: string[] = [];
    for (const t of d.transactions) if (!ids(d.stocks).has(t.stockId)) out.push(`tx:${t.id}`);
    for (const t of d.cashTransactions) if (!ids(d.cash).has(t.cashId)) out.push(`ctx:${t.id}`);
    for (const t of d.loanTransactions) if (!ids(d.loans).has(t.loanId)) out.push(`ltx:${t.id}`);
    for (const t of d.cryptoTransactions) if (!ids(d.crypto).has(t.cryptoId)) out.push(`xtx:${t.id}`);
    return out;
  };

  it("실물: 다른 탭이 추가한 실물(P2)·바꾼 닉네임이 낡은 탭 저장으로 되돌아가지 않는다", () => {
    saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1)], physicalAssets: [gold("P1")], nickname: "원래" });
    const stale = getAssetData();
    otherTab((d) => { d.nickname = "새닉"; }, [gold("P1"), gold("P2")]);
    expect(saveAssetData({ ...stale, cash: [cashItem("c1", 9)] })).toBe(true);
    const d = getAssetData();
    expect(d.physicalAssets?.map((p) => p.id)).toEqual(["P1", "P2"]);
    expect(d.nickname).toBe("새닉");
    expect(d.cash[0].balance).toBe(9);
    expect(JSON.parse(localStorage.getItem(PKEY)!).map((p: { id: string }) => p.id)).toEqual(["P1", "P2"]);
  });

  it("실물: 이 탭이 고친 실물·닉네임은 유지되고, 다른 탭의 실물 삭제는 따른다", () => {
    saveAssetData({ ...emptyData(), physicalAssets: [gold("P1"), gold("P2")], nickname: "원래" });
    const stale = getAssetData();
    otherTab(() => {}, [gold("P1")]); // 다른 탭이 P2 삭제
    saveAssetData({ ...stale, nickname: "내닉", physicalAssets: stale.physicalAssets!.map((p) => (p.id === "P1" ? { ...p, name: "내 금" } : p)) });
    const d = getAssetData();
    expect(d.nickname).toBe("내닉");
    expect(d.physicalAssets?.map((p) => [p.id, p.name])).toEqual([["P1", "내 금"]]);
  });

  it("D 다른 탭이 종목+거래 삭제 · 낡은 탭이 그 종목에 거래 추가 → 고아 0(종목을 되살리고 내 거래 유지)", () => {
    saveAssetData({ ...emptyData(), stocks: [stockOf("s1")], transactions: [stockTx("t1", "s1")] });
    const stale = getAssetData();
    otherTab((d) => { d.stocks = []; d.transactions = []; });
    saveAssetData({ ...stale, transactions: [...stale.transactions, stockTx("t2", "s1")] });
    expect(orphans()).toEqual([]);
    const d = getAssetData();
    expect(d.stocks.map((x) => x.id)).toEqual(["s1"]);
    expect(d.transactions.map((x) => x.id)).toEqual(["t2"]); // 다른 탭이 지운 t1은 그대로 삭제
  });

  it("E 낡은 탭이 종목+거래 삭제 · 다른 탭이 그 종목에 거래 추가 → 고아 0(종목 되살리고 다른 탭 거래 유지)", () => {
    saveAssetData({ ...emptyData(), stocks: [stockOf("s1")], transactions: [stockTx("t1", "s1")] });
    const stale = getAssetData();
    otherTab((d) => { d.transactions = [...(d.transactions as unknown[]), stockTx("t3", "s1")]; });
    saveAssetData({ ...stale, stocks: [], transactions: [] });
    expect(orphans()).toEqual([]);
    const d = getAssetData();
    expect(d.stocks.map((x) => x.id)).toEqual(["s1"]);
    expect(d.transactions.map((x) => x.id)).toEqual(["t3"]);
  });

  it("G 다른 탭이 현금 계좌 삭제 · 낡은 탭이 입금 추가 → 고아 0", () => {
    saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1), cashItem("c2", 2)], cashTransactions: [cashTx("k1", "c1")] });
    const stale = getAssetData();
    otherTab((d) => { d.cash = [cashItem("c2", 2)]; d.cashTransactions = []; });
    saveAssetData({ ...stale, cashTransactions: [...stale.cashTransactions, cashTx("k2", "c1")] });
    expect(orphans()).toEqual([]);
    expect(getAssetData().cash.map((c) => c.id).sort()).toEqual(["c1", "c2"]);
    expect(getAssetData().cashTransactions.map((c) => c.id)).toEqual(["k2"]);
  });

  it("대출 거래(loanId)·코인 거래(cryptoId)·대출 연결(linkedCashId)도 고아 0", () => {
    const loan = { id: "l1", name: "대출", balance: 10, currency: "KRW" as const, interestRate: 3, type: "credit" as const };
    const merged = mergeOtherTabChanges(
      { ...emptyData(), loans: [{ ...loan, linkedCashId: "c9" }], loanTransactions: [{ id: "lt1", loanId: "l9", type: "repay", amount: 1, date: "2026-12-01", reflected: false, createdAt: "x" }], cryptoTransactions: [{ id: "x1", cryptoId: "k9" }] } as never,
      JSON.stringify({ ...emptyData(), cash: [cashItem("c9", 1)] }),
      JSON.stringify({ ...emptyData() }),
    );
    // base에만 있던 부모(c9)는 되살아나고, 어디에도 없던 부모(l9·k9)는 이미 고아였으므로 건드리지 않는다
    expect((merged.data.cash as { id: string }[]).map((c) => c.id)).toEqual(["c9"]);
  });

  it("3 승격 분기도 위험 슬롯 3건 상한을 지킨다", () => {
    for (const n of [1, 2, 3]) { saveAssetData({ ...emptyData(), cash: [cashItem(`c${n}`, n)] }); expect(preserveLocalRawBeforeReplace("risk")).toBe(true); }
    saveAssetData({ ...emptyData(), cash: [cashItem("c4", 4)] });
    expect(preserveLocalRawBeforeReplace("routine")).toBe(true);
    expect(preserveLocalRawBeforeReplace("risk")).toBe(true); // 같은 내용 → routine이 risk로 승격
    expect(readArchivedRaw().filter((e) => e.kind !== "routine").length).toBeLessThanOrEqual(3);
  });
});
