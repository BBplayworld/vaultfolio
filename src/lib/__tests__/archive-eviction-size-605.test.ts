// #605(5.271) 복원 확인창 '밀려나는 보관본' 판정이 합계 150만 자 초과도 반영 — 저장 동작 변경 0(판정만)
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { __resetStorageGuardsForTest, getArchiveEvictionAt, saveAssetData } from "../asset/asset-storage";
import { STORAGE_KEYS } from "../local-storage";
import { cashItem, emptyData, g, memoryStorage } from "./physical-fixtures";

const ARCH = STORAGE_KEYS.assetDataArchive;
const entry = (at: string, size: number) => ({ at, kind: "risk", main: JSON.stringify({ pad: "x".repeat(size) }), physical: null });
const put = (entries: unknown[]) => localStorage.setItem(ARCH, JSON.stringify({ v: 1, entries }));

beforeEach(() => {
  g.window = Object.assign(globalThis, { dispatchEvent: () => true }) as never;
  g.localStorage = memoryStorage();
});
afterEach(() => { __resetStorageGuardsForTest(); delete g.window; delete g.localStorage; });

describe("getArchiveEvictionAt — 슬롯 수와 합계 용량 모두", () => {
  it("슬롯 여유(2칸)여도 합계가 150만 자를 넘으면 가장 오래된 risk를 밀림으로 알린다", () => {
    saveAssetData({ ...emptyData(), cash: [{ ...cashItem("c", 1), name: "n".repeat(250_000) }] });
    put([entry("2026-12-01T00:00:00.000Z", 650_000), entry("2026-12-02T00:00:00.000Z", 650_000)]);
    expect(getArchiveEvictionAt()).toBe("2026-12-01T00:00:00.000Z");
  });
  it("용량도 슬롯도 여유가 있으면 null", () => {
    saveAssetData({ ...emptyData(), cash: [cashItem("c", 1)] });
    put([entry("2026-12-01T00:00:00.000Z", 1000), entry("2026-12-02T00:00:00.000Z", 1000)]);
    expect(getArchiveEvictionAt()).toBeNull();
  });
  it("risk가 3칸이면 기존처럼 가장 오래된 것(슬롯 판정 불변)", () => {
    saveAssetData({ ...emptyData(), cash: [cashItem("c", 1)] });
    put([entry("2026-12-01T00:00:00.000Z", 10), entry("2026-12-02T00:00:00.000Z", 10), entry("2026-12-03T00:00:00.000Z", 10)]);
    expect(getArchiveEvictionAt()).toBe("2026-12-01T00:00:00.000Z");
  });
  it("복원으로 빠질 보관본(removeAt)을 빼고 계산 — 그것 덕에 용량이 맞으면 null", () => {
    saveAssetData({ ...emptyData(), cash: [{ ...cashItem("c", 1), name: "n".repeat(250_000) }] });
    put([entry("2026-12-01T00:00:00.000Z", 650_000), entry("2026-12-02T00:00:00.000Z", 650_000)]);
    expect(getArchiveEvictionAt("2026-12-02T00:00:00.000Z")).toBeNull();
  });
  it("현재 저장 상태가 비어 있으면 null", () => {
    put([entry("2026-12-01T00:00:00.000Z", 900_000), entry("2026-12-02T00:00:00.000Z", 900_000)]);
    expect(getArchiveEvictionAt()).toBeNull();
  });
});
