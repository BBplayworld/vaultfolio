// #534(5.247) 커밋 ② — 항목 단위 보류(C1~C4)·G2 존재 인정·실물 type 보존(C10)·동기화 확산 차단(T4)·구↔신 호환(T1·T3).
import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyImportedPayload, buildExportPayload, collectAssetIds, getAssetData, getAssetReadStatus, getHeldIds, hasAnyAssets,
  readPendingItems, saveAssetData, saveAssetDataRaw,
} from "../asset/asset-storage";
import { putDividendTag, readCashTxTagsForExport } from "../asset/cash-tx-tags";
import { detectRelink } from "../asset/resync";
import { deriveKeys, type AssetKeys } from "../cloud-sync/crypto";
import { pullAsset, pushAsset } from "../cloud-sync/sync-client";
import { getSyncedIds } from "../cloud-sync/sync-state";
import { materializeDemo } from "../preview/demo-payload";
import { STORAGE_KEYS } from "../local-storage";
import { assetDataSchema, realEstateSchema } from "@/types/asset";
import { cashItem, emptyData, g, gold, memoryStorage } from "./physical-fixtures";
import { frozenAssetDataSchemaLoose, frozenDevice } from "./fixtures/frozen-schema-5160/loose";

const AID = "test-asset-id-1234567890";
const MAIN = STORAGE_KEYS.assetData;
let server: { version: number; iv?: string; ciphertext?: string };
let keys: AssetKeys;
const dev = { A: memoryStorage(), B: memoryStorage() };
type Name = keyof typeof dev;
const on = (n: Name) => { g.localStorage = dev[n]; };

beforeEach(async () => {
  g.window = Object.assign(globalThis, { dispatchEvent: () => true }) as never;
  g.localStorage = memoryStorage();
  dev.A = memoryStorage(); dev.B = memoryStorage();
  server = { version: 0 };
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-07T03:00:00Z"));
  g.fetch = vi.fn(async (_url: string, init?: { method?: string; body?: string }) => {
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
  vi.useRealTimers();
  delete g.window; delete g.localStorage; delete g.fetch;
});

const cash = (id: string, balance = 1000) => cashItem(id, balance);
const HOTEL = { id: "r1", type: "hotel", name: "호텔", purchasePrice: 1, currentValue: 1, purchaseDate: "2020-01-01", futureField: { keep: true } };
const BAD_CASH = { id: "cX", name: "", type: "bank", balance: 0, currency: "KRW" }; // 엄격 위반(name 빈 값·balance 0)
const rawMain = () => JSON.parse(localStorage.getItem(MAIN) ?? "null");
const seed = (o: unknown) => localStorage.setItem(MAIN, JSON.stringify(o));

describe("T1 구 → 신: v5.243 저장 데이터", () => {
  it("전 자산군 데모 데이터: 보류 0·값 동일·저장 후 원문 diff 0", () => {
    const demo = JSON.parse(readFileSync(path.resolve(__dirname, "../preview/demo-data.json"), "utf8"));
    const payload = materializeDemo(demo, "2026-12-07") as { assetData: Record<string, unknown> };
    const { physicalAssets: _p, ...rest } = payload.assetData;
    // 구버전(5.243과 같은 읽기 규칙: 전체 loose parse)이 쓴 원문
    const oldRaw = JSON.stringify(frozenAssetDataSchemaLoose.parse(rest));
    localStorage.setItem(MAIN, oldRaw);
    expect(getAssetReadStatus()).toEqual({ status: "ok", pendingCount: 0 });
    const read = getAssetData();
    const { physicalAssets: _q, ...readRest } = read;
    expect(JSON.parse(JSON.stringify(readRest))).toEqual(JSON.parse(JSON.stringify(frozenAssetDataSchemaLoose.parse(JSON.parse(oldRaw)))));
    // 읽고 그대로 저장 → 구버전이 같은 입력을 저장했을 때와 바이트 동일(lastUpdated는 고정 시각)
    expect(saveAssetData(read)).toBe(true);
    const expected = JSON.stringify({ ...frozenAssetDataSchemaLoose.parse(JSON.parse(oldRaw)), lastUpdated: new Date().toISOString() });
    expect(localStorage.getItem(MAIN)).toBe(expected);
    expect(collectAssetIds(read).length).toBeGreaterThan(10);
  });
});

describe("T2 신 데이터 → 이 코드: 보류 분리·재부착(code-audit 재현 소실 0)", () => {
  const seedMixed = () => seed({
    ...emptyData(),
    cash: [cash("c1"), cash("c2"), cash("c3"), BAD_CASH],
    realEstate: [HOTEL],
    cashTransactions: [{ id: "tx1", cashId: "cX", type: "deposit", amount: 5, date: "2026-12-01", reflected: false, createdAt: "2026-12-01T00:00:00Z" }],
  });

  it("정상 항목만 유효로 읽고, 편집·저장 뒤에도 보류 원문(미래 필드 포함)이 그대로 남는다", () => {
    seedMixed();
    expect(getAssetReadStatus()).toEqual({ status: "ok", pendingCount: 2 });
    const d = getAssetData();
    expect(d.cash.map((c) => c.id)).toEqual(["c1", "c2", "c3"]);
    expect(d.realEstate).toEqual([]);
    expect(d.cashTransactions.map((t) => t.id)).toEqual(["tx1"]);
    expect(hasAnyAssets(d)).toBe(true);
    expect(saveAssetData({ ...d, cash: [...d.cash, cash("c9")] })).toBe(true);
    const r = rawMain();
    expect(r.cash.map((c: { id: string }) => c.id)).toEqual(["c1", "c2", "c3", "c9", "cX"]);
    expect(r.cash[4]).toEqual(BAD_CASH);
    expect(r.realEstate).toEqual([HOTEL]);
    // 삭제한 정상 항목은 정상적으로 사라지고 보류는 그대로
    const d2 = getAssetData();
    saveAssetData({ ...d2, cash: d2.cash.filter((c) => c.id !== "c1") });
    expect(rawMain().cash.map((c: { id: string }) => c.id)).toEqual(["c2", "c3", "c9", "cX"]);
    // 스크린샷 저장 경로(saveAssetDataRaw)도 같은 헬퍼 — 보류 유지
    saveAssetDataRaw({ ...getAssetData() });
    expect(rawMain().realEstate).toEqual([HOTEL]);
    expect(rawMain().cash.at(-1)).toEqual(BAD_CASH);
  });

  it("유효 항목과 id가 겹치는 보류는 유효가 우선한다", () => {
    seed({ ...emptyData(), cash: [cash("c1"), { ...BAD_CASH, id: "c1" }] });
    const d = getAssetData();
    expect(d.cash).toHaveLength(1);
    saveAssetData(d);
    expect(rawMain().cash.map((c: { id: string; balance: number }) => c.id)).toEqual(["c1"]);
  });

  it("G2: 보류 자산을 가리키는 거래는 다시 잇기(고아) 후보로 오르지 않는다", () => {
    const MS = Date.UTC(2026, 9, 20, 3);
    const sid = `stock_import_${MS}_0`;
    const S = { id: sid, category: "domestic", name: "이름", ticker: "005930", quantity: 10, averagePrice: 100, currentPrice: 100, currency: "KRW", purchaseDate: "2026-10-20", description: "", broker: "토스증권", positionSource: "manual", positionEffectiveDate: "2026-10-20" };
    const tx = { id: "a1", stockId: "old", ticker: "005930", stockName: "005930", type: "buy", quantity: 5, price: 100, currency: "KRW", date: "2024-03-04", reflected: true, createdAt: "2024-03-04T00:00:00Z" };
    seed({ ...emptyData(), stocks: [S], transactions: [tx] });
    expect(detectRelink(getAssetData())).toHaveLength(1); // 기준: 보류가 없으면 고아 후보
    // 같은 거래가 가리키는 'old' 종목이 이 버전이 읽지 못하는 형태로 저장돼 있으면 후보 0
    seed({ ...emptyData(), stocks: [S, { ...S, id: "old", category: "future-category" }], transactions: [tx] });
    expect(getHeldIds("stocks").has("old")).toBe(true);
    expect(detectRelink(getAssetData())).toEqual([]);
  });

  it("G2: 보류 현금 거래의 분류 표시는 내보내기에서 버려지지 않는다", () => {
    putDividendTag("ctx_1");
    seed({ ...emptyData(), cashTransactions: [] });
    expect(readCashTxTagsForExport([])).toBeUndefined(); // 거래가 없으면 고아라 뺀다(현행)
    seed({ ...emptyData(), cashTransactions: [{ id: "ctx_1", cashId: "c1", type: "future-kind", amount: 1 }] });
    expect(getHeldIds("cashTransactions").has("ctx_1")).toBe(true);
    expect(readCashTxTagsForExport([])).toBeDefined();
  });

  it("buildExportPayload(백업·push)는 보류 원문을 싣고, 이 코드로 다시 가져오면 보류로 되돌아온다", () => {
    seedMixed();
    const payload = buildExportPayload();
    const ad = payload.assetData as { cash: { id: string }[]; realEstate: unknown[] };
    expect(ad.cash.map((c) => c.id)).toEqual(["c1", "c2", "c3", "cX"]);
    expect(ad.realEstate).toEqual([HOTEL]);
    localStorage.removeItem(MAIN);
    applyImportedPayload(JSON.parse(JSON.stringify(payload)));
    expect(getAssetReadStatus().pendingCount).toBe(2);
    expect(rawMain().realEstate).toEqual([HOTEL]);
  });
});

describe("T3 revert 왕복·구버전 코드 호환", () => {
  it("이 코드로 저장한 데이터를 확장 스키마(enum에 hotel 추가) 코드가 읽으면 전부 유효로 복귀한다", () => {
    seed({ ...emptyData(), cash: [cash("c1")], realEstate: [{ ...HOTEL, futureField: undefined }] });
    const d = getAssetData();
    saveAssetData({ ...d, cash: [...d.cash, cash("c2")] });
    const extended = assetDataSchema.extend({
      realEstate: z.array(realEstateSchema.extend({ type: z.enum(["apartment", "officetel", "villa", "house", "land", "commercial", "other", "hotel"]) })),
    });
    const r = extended.parse(rawMain());
    expect(r.realEstate.map((x) => x.id)).toEqual(["r1"]);
    expect(r.cash.map((c) => c.id)).toEqual(["c1", "c2"]);
  });

  it("구버전(5.160 동결) 코드 + 이 코드가 저장한 정상 데이터: 구버전이 그대로 읽고, 구버전이 저장한 데이터를 이 코드가 읽는다", () => {
    saveAssetData({ ...emptyData(), cash: [cash("c1")], nickname: "닉" });
    expect(frozenDevice.read().cash.map((c) => c.id)).toEqual(["c1"]); // 구버전이 새 데이터를 읽는다(스키마·키 불변)
    const oldData = frozenDevice.read();
    frozenDevice.save({ ...oldData, cash: [...oldData.cash, cash("c2")] });
    expect(getAssetReadStatus().pendingCount).toBe(0);
    expect(getAssetData().cash.map((c) => c.id)).toEqual(["c1", "c2"]);
    expect(Object.keys(rawMain()).sort()).toEqual(Object.keys(frozenAssetDataSchemaLoose.parse(rawMain())).sort()); // 본 키에 새 필드 없음
  });
});

describe("T4 동기화 확산 차단 (repro-spread 반전)", () => {
  const push = async (n: Name) => { on(n); return pushAsset(AID, keys); };
  const pull = async (n: Name) => { on(n); return pullAsset(AID, keys); };
  const cashIds = (n: Name) => { on(n); return getAssetData().cash.map((c) => c.id); };

  it("A에 읽지 못하는 항목(id 있음·없음)이 섞여도 편집·push 뒤 B의 현금이 유지되고 보류 원문이 B에 전달된다", async () => {
    on("A"); saveAssetData({ ...emptyData(), cash: [cash("c1"), cash("c2"), cash("c3")] });
    expect((await push("A")).status).toBe("ok");
    expect((await pull("B")).status).toBe("ok");
    expect(cashIds("B")).toEqual(["c1", "c2", "c3"]);
    // A: revert 시뮬 — 미지 enum 부동산(id 있음) + id 없는 원문 1건 삽입
    on("A");
    const NOID = { name: "아이디없음", type: "future", balance: 7 };
    const r = rawMain(); r.realEstate = [HOTEL]; r.cash.push(NOID); localStorage.setItem(MAIN, JSON.stringify(r));
    const d = getAssetData();
    expect(d.cash.map((c) => c.id)).toEqual(["c1", "c2", "c3"]); // 이전에는 0건(전체 소실)
    saveAssetData({ ...d, cash: [...d.cash, cash("c9")] });
    expect((await push("A")).status).toBe("ok");
    const synced = getSyncedIds()!;
    expect(synced.has("r1")).toBe(true); // 보류 id도 기준점에 포함
    // B 자동 pull — 미지 enum이 들어 있어도 실패하지 않고, 현금은 소실 없이 c1~c3·c9
    expect((await pull("B")).status).toBe("ok");
    expect(cashIds("B")).toEqual(["c1", "c2", "c3", "c9"]);
    on("B");
    expect(rawMain().realEstate).toEqual([HOTEL]);
    expect(rawMain().cash.at(-1)).toEqual(NOID);
    // B가 편집·push해도 보류가 유지되고 A가 다시 pull해도 변하지 않는다
    on("B"); const bd = getAssetData(); saveAssetData({ ...bd, cash: [...bd.cash, cash("b1")] });
    expect((await push("B")).status).toBe("ok");
    expect((await pull("A")).status).toBe("ok");
    expect(cashIds("A")).toEqual(["c1", "c2", "c3", "c9", "b1"]);
    on("A");
    expect(rawMain().realEstate).toEqual([HOTEL]);
    expect(rawMain().cash.filter((c: { id?: string }) => c.id === undefined)).toEqual([NOID]); // id 없는 원문 중복 증식 없음
  });

  it("pull 병합: 이 기기에서 새로 생긴 보류(기준점 밖)는 유지되고 재-push 대상이며, 원격에서 지운 보류(기준점 안)는 삭제로 존중된다", () => {
    const base = { ...emptyData(), cash: [cash("c1")] };
    seed({ ...base, realEstate: [HOTEL, { ...HOTEL, id: "r2" }] });
    // 원격은 r2만 지운 상태(기준점에는 r1·r2 모두)
    const remote = { assetData: { ...base, realEstate: [HOTEL] } };
    const res = applyImportedPayload(remote, { keepLocalSnapshots: true, syncedIds: new Set(["c1", "r1", "r2"]), mergeStockLabels: true });
    expect(rawMain().realEstate.map((r: { id: string }) => r.id)).toEqual(["r1"]);
    expect(res.mergedAdditions).toBe(false);
    // 기준점에 없는 로컬 보류 r3는 되살아난다
    seed({ ...base, realEstate: [HOTEL, { ...HOTEL, id: "r3" }] });
    const res2 = applyImportedPayload(remote, { keepLocalSnapshots: true, syncedIds: new Set(["c1", "r1"]), mergeStockLabels: true });
    expect(rawMain().realEstate.map((r: { id: string }) => r.id)).toEqual(["r1", "r3"]);
    expect(res2.mergedAdditions).toBe(true);
    expect(readPendingItems().realEstate).toHaveLength(2);
  });
});

describe("T7 실물 미지 type (C10·G6)", () => {
  const PKEY = STORAGE_KEYS.physicalAssets;
  it("표시는 기타(other) 그대로, 저장·재저장 뒤에도 원래 type 문자열이 남는다", () => {
    saveAssetData({ ...emptyData(), cash: [cash("c1")] });
    localStorage.setItem(PKEY, JSON.stringify([gold("P1"), { ...gold("P2"), type: "vehicle", name: "차" }]));
    const d = getAssetData();
    expect(d.physicalAssets?.map((p) => p.type)).toEqual(["gold", "other"]); // 표시 회귀 0
    saveAssetData({ ...d, nickname: "n" });
    saveAssetData(getAssetData());
    const stored = JSON.parse(localStorage.getItem(PKEY)!);
    expect(stored.map((p: { type: string }) => p.type)).toEqual(["gold", "vehicle"]);
  });
  it("사용자가 type을 바꾸면 바꾼 값이 저장된다", () => {
    localStorage.setItem(PKEY, JSON.stringify([{ ...gold("P2"), type: "vehicle" }]));
    const d = getAssetData();
    saveAssetData({ ...d, physicalAssets: d.physicalAssets!.map((p) => ({ ...p, type: "silver" as const })) });
    expect(JSON.parse(localStorage.getItem(PKEY)!)[0].type).toBe("silver");
  });
});
