// #462 5.219 — '오래된 백업 가져오기(A) → push → 다른 기기(B) pull' 현행 동작 고정(알려진 한계).
// 헬퍼 패턴은 sync-overwrite.test.ts를 따른다(그 파일은 수정하지 않음). 동기화 로직은 건드리지 않는다.
// 고정하는 한계: B가 직접 고치지 않은 최근 항목은 알림·되돌리기 없이 사라진다. (가) 확인창은 이 한계를 없애지 않고 사전 경고만 한다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { applyImportedPayload, getAssetData, saveAssetData } from "../asset/asset-storage";
import { deriveKeys, type AssetKeys } from "../cloud-sync/crypto";
import { pullAsset, pushAsset } from "../cloud-sync/sync-client";
import {
  beginPull, beginPush, commitPull, commitPush, captureSnapshot, getBaseline, getEntries,
  resetOverwriteGuard, setBaseline, setEntries, type OverwriteEntry, type SyncSnapshot,
} from "../cloud-sync/overwrite-guard";
import type { AssetData } from "@/types/asset";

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

const g = globalThis as unknown as { window?: unknown; localStorage?: Storage; fetch?: unknown };
const AID = "test-asset-id-1234567890";

interface Server { version: number; iv?: string; ciphertext?: string }
interface Device { storage: Storage; baseline: SyncSnapshot | null; entries: OverwriteEntry[] }

let server: Server;
let keys: AssetKeys;
let A: Device, B: Device;
let current: Device | null = null;

function switchTo(d: Device) {
  if (current) { current.baseline = getBaseline(); current.entries = getEntries(); }
  current = d;
  g.localStorage = d.storage;
  setBaseline(d.baseline);
  setEntries(d.entries);
}

const cash = (id: string, balance: number) => ({ id, type: "bank", name: `계좌${id}`, balance, currency: "KRW" });
const cashOf = (d: Device) => { switchTo(d); return Object.fromEntries(getAssetData().cash.map((c) => [c.id, c.balance])); };
function edit(d: Device, fn: (data: AssetData) => void) {
  switchTo(d);
  const data = getAssetData();
  fn(data);
  saveAssetData(data);
}

async function push(d: Device) {
  switchTo(d);
  const snap = beginPush(getAssetData());
  const r = await pushAsset(AID, keys);
  if (r.status === "ok") commitPush(snap);
  return r;
}
async function pull(d: Device) {
  switchTo(d);
  const before = beginPull(getAssetData(), true);
  const r = await pullAsset(AID, keys);
  const res = r.status === "ok" ? commitPull(before, getAssetData()) : { added: 0, total: getEntries().length };
  return { r, ...res };
}

// 오래된 백업 파일 — c1만 있고 c2·c9 없음(둘은 파일 이후에 생긴 항목). 스키마 필수 필드는 현재 데이터에서 채운다.
const fileOf = (cashList: unknown[]) => ({ assetData: { ...getAssetData(), cash: cashList, stocks: [] } });

// 공통: A·B 동기화(c1·c2) → B가 최근 항목 c9 추가 → push → A pull → A가 오래된 파일 가져오기 → A push
async function setup() {
  g.window = globalThis;
  server = { version: 0 };
  A = { storage: memoryStorage(), baseline: null, entries: [] };
  B = { storage: memoryStorage(), baseline: null, entries: [] };
  current = null;
  resetOverwriteGuard();
  for (const d of [A, B]) {
    switchTo(d);
    saveAssetData({ ...getAssetData(), cash: [cash("c1", 1000), cash("c2", 500)] as never });
  }
  expect((await push(A)).status).toBe("ok"); // v1
  switchTo(B);
  resetOverwriteGuard();
  expect((await pullAsset(AID, keys, { merge: false })).status).toBe("ok");
  setBaseline(captureSnapshot(getAssetData()));
  edit(B, (d) => { d.cash = [...d.cash, cash("c9", 9999) as never]; });
  expect((await push(B)).status).toBe("ok"); // v2 (c9 추가)
  expect((await pull(A)).r.status).toBe("ok");
  expect(cashOf(A).c9).toBe(9999);
  // A: 오래된 파일로 교체(importAssetData와 같은 호출: applyImportedPayload(parsed), syncedIds 없음) 후 push
  switchTo(A);
  applyImportedPayload(fileOf([cash("c1", 800)]));
  expect(cashOf(A)).toEqual({ c1: 800 });
  expect((await push(A)).status).toBe("ok"); // v3 = 파일 내용으로 클라우드 영구 대체
}

function mockServer() {
  g.fetch = vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
    const json = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
    if (init?.method === "PUT") {
      const b = JSON.parse(init.body as string) as { baseVersion: number; iv: string; ciphertext: string };
      if (b.baseVersion !== server.version) return json(409, { asset: { version: server.version } });
      server = { version: server.version + 1, iv: b.iv, ciphertext: b.ciphertext };
      return json(200, { version: server.version });
    }
    if (String(url).includes("meta=1")) return json(200, { version: server.version });
    if (!server.iv) return json(404, {});
    return json(200, { asset: { iv: server.iv, ciphertext: server.ciphertext, version: server.version } });
  });
}

const FIXED_NOW = new Date("2026-12-05T03:00:00Z");
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(FIXED_NOW);
  mockServer();
  keys = await deriveKeys("test-pass-123!", AID);
});
afterEach(() => {
  vi.useRealTimers();
  delete g.window; delete g.localStorage; delete g.fetch;
  resetOverwriteGuard();
});

describe("가져오기 → push → B pull — 현행 고정(알려진 한계)", () => {
  it("(a) B 편집 없음: B의 미편집 최근 항목 c9·c2가 알림 0으로 사라진다", async () => {
    await setup();
    const res = await pull(B);
    expect(cashOf(B)).toEqual({ c1: 800 });
    expect(res.added).toBe(0);
    expect(getEntries()).toEqual([]);
  });
  it("(b) B가 같은 실행에서 c1을 고침: c1은 알림 대상이지만 미편집 c9·c2 소실은 알림에 없다", async () => {
    await setup();
    edit(B, (d) => { d.cash = d.cash.map((c) => (c.id === "c1" ? { ...c, balance: 2000 } : c)); });
    const r = await push(B);
    expect(r.status).toBe("conflict"); // baseVersion 구버전
    const res = await pull(B);
    expect(cashOf(B)).toEqual({ c1: 800 });
    expect(res.added).toBe(1);
    expect(getEntries().map((e) => `${e.coll}:${e.kind}:${e.label}`)).toEqual(["cash:modified:계좌c1"]);
  });
  it("(c1) B가 오프라인 편집 후 같은 실행에서 복귀: (b)와 같은 결과", async () => {
    await setup();
    edit(B, (d) => { d.cash = d.cash.map((c) => (c.id === "c1" ? { ...c, balance: 2000 } : c)); });
    const res = await pull(B);
    expect(cashOf(B)).toEqual({ c1: 800 });
    expect(res.added).toBe(1);
    expect(getEntries().every((e) => e.label !== "계좌c9" && e.label !== "계좌c2")).toBe(true);
  });
  it("(c2) 오프라인 편집 뒤 앱 재시작(기준 없음): 고친 값도 알림 0으로 파일 값에 덮인다", async () => {
    await setup();
    edit(B, (d) => { d.cash = d.cash.map((c) => (c.id === "c1" ? { ...c, balance: 2000 } : c)); });
    resetOverwriteGuard(); B.baseline = null; B.entries = [];
    const res = await pull(B);
    expect(cashOf(B)).toEqual({ c1: 800 });
    expect(res.added).toBe(0);
    expect(getEntries()).toEqual([]);
  });
});

describe("웰컴 가져오기 → 기존 동기화 자산 연결(connect, merge:false) — 현행 고정", () => {
  it("가져온 파일 자산은 클라우드 값으로 완전 대체되고 클라우드(서버)는 변경 0", async () => {
    await setup(); // 클라우드 = v3(c1=800)
    const before = { ...server };
    const C: Device = { storage: memoryStorage(), baseline: null, entries: [] };
    switchTo(C);
    applyImportedPayload(fileOf([cash("c1", 5), cash("c5", 77)])); // 웰컴 가져오기(동기화 미연결)
    expect(cashOf(C)).toEqual({ c1: 5, c5: 77 });
    resetOverwriteGuard();
    expect((await pullAsset(AID, keys, { merge: false })).status).toBe("ok"); // connect의 armWithPull
    expect(cashOf(C)).toEqual({ c1: 800 }); // 파일에만 있던 c5 삭제, c1은 클라우드 값
    expect(server).toEqual(before); // pull 전용 — 클라우드 version·본문 변경 0
  });
});
