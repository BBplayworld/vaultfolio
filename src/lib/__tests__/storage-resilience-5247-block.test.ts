// #534(5.247) 커밋 ① — 전체 읽기 실패 = 읽기 전용, push/pull 차단(C5·C6·C7), 보관본(G5), 본 키 쓰기 호출처(G1).
// 실제 pushAsset/pullAsset + 실제 암호화(서버만 메모리 fetch).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  __resetStorageGuardsForTest, allowEmptyPush, applyImportedPayload, clearAssetData, clearAssetDataUnreadableCopy, downloadLocalRaw,
  exportAssetData, getAssetData, readArchivedRaw, getAssetReadStatus, hasAnyAssets, PreserveRequiredError, saveAssetData, saveAssetDataRaw,
} from "../asset/asset-storage";
import { deriveKeys, type AssetKeys } from "../cloud-sync/crypto";
import { pullAsset, pushAsset } from "../cloud-sync/sync-client";
import { setSyncedIds, getSyncedIds } from "../cloud-sync/sync-state";
import { STORAGE_KEYS } from "../local-storage";
import { cashItem, emptyData, g, memoryStorage } from "./physical-fixtures";

const AID = "test-asset-id-1234567890";
const MAIN = STORAGE_KEYS.assetData;
const COPY = STORAGE_KEYS.assetDataUnreadable;
let server: { version: number; iv?: string; ciphertext?: string };
let keys: AssetKeys;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  g.window = Object.assign(globalThis, { dispatchEvent: () => true }) as never;
  g.localStorage = memoryStorage();
  server = { version: 0 };
  fetchMock = vi.fn(async (_url: string, init?: { method?: string; body?: string }) => {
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
  g.fetch = fetchMock;
  keys = await deriveKeys("test-pass-123!", AID);
});
afterEach(() => {
  __resetStorageGuardsForTest();
  delete g.window; delete g.localStorage; delete g.fetch;
  vi.restoreAllMocks();
});

const seed = (obj: unknown) => localStorage.setItem(MAIN, typeof obj === "string" ? obj : JSON.stringify(obj));
const withCash = (...ids: string[]) => ({ ...emptyData(), cash: ids.map((id) => cashItem(id, 1000)) });

describe("T5 전체 읽기 실패 = 읽기 전용", () => {
  const BROKEN: Array<[string, string]> = [
    ["JSON 파싱 실패", "{not json"],
    ["최상위가 배열", "[1,2]"],
    ["최상위가 문자열", '"hello"'],
    ["배열 필드가 배열이 아님", JSON.stringify({ ...emptyData(), cash: "oops" })],
    ["아는 키가 하나도 없는 객체(미래 포맷)", JSON.stringify({ version: 2, data: { cash: [] } })],
  ];
  for (const [name, raw] of BROKEN) {
    it(`${name}: 빈 데이터로 읽되 저장 거부·본 키 불변·보관본 1회 복사·push/pull 서버 요청 0`, async () => {
      seed(raw);
      expect(getAssetReadStatus().status).toBe("unreadable");
      expect(getAssetData().cash).toEqual([]);
      // 편집 1회 시도 → 저장 거부(본 키 원문 불변)
      expect(saveAssetData({ ...emptyData(), cash: [cashItem("c9", 5)] })).toBe(false);
      expect(saveAssetDataRaw({ ...emptyData(), cash: [cashItem("c9", 5)] })).toBe(false);
      expect(localStorage.getItem(MAIN)).toBe(raw);
      expect(localStorage.getItem(COPY)).toBe(raw);
      // push·pull 차단 — 서버 요청 0
      expect(await pushAsset(AID, keys)).toEqual({ status: "blocked", reason: "unreadable" });
      expect((await pullAsset(AID, keys)).status).toBe("blocked");
      expect(fetchMock).not.toHaveBeenCalled();
      // 읽기 전용 상태에서는 '자산 있음'으로 보아 웰컴(0건 입력) 흐름으로 빠지지 않는다
      expect(hasAnyAssets(getAssetData())).toBe(true);
      // 빈 데이터로 백업 파일이 만들어지지 않는다
      expect(exportAssetData()).toBe(false);
    });
  }

  it("키 없음·빈 객체는 정상(읽기 전용 아님, 경고 없음)", () => {
    expect(getAssetReadStatus()).toEqual({ status: "ok", pendingCount: 0 });
    seed("{}");
    expect(getAssetReadStatus()).toEqual({ status: "ok", pendingCount: 0 });
    expect(localStorage.getItem(COPY)).toBeNull();
    expect(saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1)] })).toBe(true);
  });

  it("push 차단 (b): 유효+보류 id가 0인데 기준점(syncedIds)이 있으면 서버 요청 0, '모든 데이터 삭제'·직접 비움 허용 뒤에는 통과", async () => {
    saveAssetData(withCash("c1", "c2"));
    expect((await pushAsset(AID, keys)).status).toBe("ok");
    expect(getSyncedIds()?.has("c1")).toBe(true);
    localStorage.removeItem(MAIN); // 원인 불명의 빈 상태
    const calls = fetchMock.mock.calls.length;
    expect(await pushAsset(AID, keys)).toEqual({ status: "blocked", reason: "empty" });
    expect(fetchMock.mock.calls.length).toBe(calls);
    allowEmptyPush(); // '모든 데이터 삭제' 직후
    expect((await pushAsset(AID, keys)).status).toBe("ok");
  });

  it("기준점이 없는 첫 동기화·빈 데이터는 (b)에 걸리지 않는다", async () => {
    expect((await pushAsset(AID, keys)).status).toBe("ok");
  });

  it("조건 P: 원격이 이 기기 자산을 전부 지운 상태로 오면 자동 반영 0 → 확인(confirm-wipe) → 반영 뒤 보관본 존재", async () => {
    // 기기 A(원격 데이터 공급)와 B(이 기기): A가 전부 지운 payload를 서버에 올려 둔다
    saveAssetData(withCash("c1", "c2"));
    expect((await pushAsset(AID, keys)).status).toBe("ok");
    const before = localStorage.getItem(MAIN);
    // 서버를 '전부 지운 payload'(버전 +1)로 바꾼다 — 별도 기기 A 시뮬레이션
    const devA = g.localStorage; g.localStorage = memoryStorage();
    saveAssetData(withCash("x")); localStorage.removeItem(MAIN);
    allowEmptyPush();
    setSyncedIds([]); // A의 기준점(비어 있음)
    const { version } = server; localStorage.setItem("secretasset_sync", JSON.stringify({ version }));
    expect((await pushAsset(AID, keys)).status).toBe("ok");
    g.localStorage = devA;
    // 이 기기: 자동 pull → 반영 보류
    const r = await pullAsset(AID, keys);
    expect(r.status).toBe("confirm-wipe");
    expect(localStorage.getItem(MAIN)).toBe(before); // 로컬 불변
    expect(localStorage.getItem(COPY)).toBeNull();
    // [비운 상태로 맞추기] → 보관본 복사 후 교체
    const r2 = await pullAsset(AID, keys, { confirmWipe: true });
    expect(r2.status).toBe("ok");
    expect(readArchivedRaw()[0].main).toBe(before); // 롤링 보관본(본 키+실물, 5.247 qa F1·R1)
    expect(getAssetData().cash).toEqual([]);
  });

  it("원격에 일부만 남은 정상 삭제는 확인 없이 반영된다(오탐 0)", async () => {
    saveAssetData(withCash("c1", "c2"));
    expect((await pushAsset(AID, keys)).status).toBe("ok");
    const devA = g.localStorage; g.localStorage = memoryStorage();
    saveAssetData(withCash("c2")); localStorage.setItem("secretasset_sync", JSON.stringify({ version: server.version }));
    expect((await pushAsset(AID, keys)).status).toBe("ok");
    g.localStorage = devA;
    expect((await pullAsset(AID, keys)).status).toBe("ok");
    expect(getAssetData().cash.map((c) => c.id)).toEqual(["c2"]);
  });
});

describe("T6 보관본(C5·G5)", () => {
  it("교체(가져오기)는 보관본 복사 뒤에만 — 손상 원문이 보관본에 남는다", () => {
    seed("{broken");
    const payload = { assetData: withCash("n1") };
    expect(() => applyImportedPayload(payload)).not.toThrow();
    expect(localStorage.getItem(COPY)).toBe("{broken");
    expect(getAssetData().cash.map((c) => c.id)).toEqual(["n1"]);
    expect(getAssetReadStatus().status).toBe("ok");
  });

  it("QuotaExceeded: 복사 실패 시 원문을 내려받기 전에는 교체 불가, 내려받으면 교체 가능", () => {
    seed("{broken");
    const real = g.localStorage!;
    // 보관본 키 쓰기만 용량 초과로 실패하는 저장소
    const quota = new Proxy(real, {
      get: (t, prop) => (prop === "setItem"
        ? (k: string, v: string) => { if (k === COPY || k === STORAGE_KEYS.assetDataArchive) throw new DOMException("full", "QuotaExceededError"); t.setItem(k, v); }
        : Reflect.get(t, prop)),
    });
    g.localStorage = quota;
    (globalThis as unknown as { document: unknown }).document = { createElement: () => ({ click: () => undefined }) };
    expect(() => applyImportedPayload({ assetData: withCash("n1") })).toThrow(PreserveRequiredError);
    expect(real.getItem(MAIN)).toBe("{broken"); // 교체되지 않았다
    expect(downloadLocalRaw()).toBe(true);
    expect(() => applyImportedPayload({ assetData: withCash("n1") })).not.toThrow();
    expect(getAssetData().cash.map((c) => c.id)).toEqual(["n1"]);
    delete (globalThis as unknown as { document?: unknown }).document;
  });

  it("보관본 키는 clearAssetData(접두 삭제)에 지워지지 않고 '모든 데이터 삭제'에서만 지운다", () => {
    seed("{broken");
    getAssetData();
    expect(localStorage.getItem(COPY)).toBe("{broken");
    clearAssetData();
    expect(localStorage.getItem(COPY)).toBe("{broken");
    clearAssetDataUnreadableCopy();
    expect(localStorage.getItem(COPY)).toBeNull();
  });
});

describe("G1 본 키 쓰기 호출처 전수", () => {
  const walk = (dir: string, out: string[] = []): string[] => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) { if (name !== "__tests__" && name !== "node_modules") walk(p, out); }
      else if (/\.(ts|tsx)$/.test(name) && !/\.test\./.test(name)) out.push(p);
    }
    return out;
  };
  it("본 키 setItem은 asset-storage(공통 헬퍼 1곳)와 one-time-migrations(원문 전체 재기록 1곳) 밖에 없다", () => {
    const re = /(?:setItem|setItemRelievingArchive)\(\s*(STORAGE_KEYS\.assetData|LEGACY_KEYS\.assetData|["']secretasset_asset_data["'])(?![A-Za-z])/g;
    const found: Record<string, number> = {};
    for (const f of walk(join(process.cwd(), "src"))) {
      const n = (readFileSync(f, "utf8").match(re) ?? []).length;
      if (n > 0) found[f.replace(process.cwd() + "/", "")] = n;
    }
    expect(found).toEqual({ "src/lib/asset/asset-storage.ts": 1, "src/lib/one-time-migrations.ts": 1 });
  });
});
