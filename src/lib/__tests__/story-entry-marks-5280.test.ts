// 5.280 C95 — 이야기 진입 표식(story_promo_seen·story_visited)의 삭제·가져오기·동기화 경로 고정
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyImportedPayload, buildExportPayload, clearAssetData, saveAssetData } from "../asset/asset-storage";
import { STORAGE_KEYS } from "../local-storage";
import { cashItem, emptyData, g, memoryStorage } from "./physical-fixtures";

const KEYS = [STORAGE_KEYS.storyPromoSeen, STORAGE_KEYS.storyVisited];
beforeEach(() => { g.window = Object.assign(globalThis, { dispatchEvent: () => true }) as never; g.localStorage = memoryStorage(); });
afterEach(() => { delete g.window; delete g.localStorage; });

describe("이야기 진입 표식 경로", () => {
  it("clearAssetData·가져오기(=동기화 pull 적용)는 표식을 건드리지 않는다(접두 밖)", () => {
    for (const k of KEYS) g.localStorage!.setItem(k, "1");
    saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1)] });
    clearAssetData();
    for (const k of KEYS) expect(g.localStorage!.getItem(k)).toBe("1");
    applyImportedPayload({ assetData: { ...emptyData(), cash: [cashItem("n1", 2)], physicalAssets: [] } });
    for (const k of KEYS) expect(g.localStorage!.getItem(k)).toBe("1");
  });
  it("내보내기(백업·동기화·공유)에는 실리지 않는다", () => {
    for (const k of KEYS) g.localStorage!.setItem(k, "1");
    saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1)] });
    const json = JSON.stringify(buildExportPayload());
    for (const k of KEYS) expect(json).not.toContain(k);
  });
  it("모든 데이터 삭제는 두 표식을 함께 지운다(소스 단언)", () => {
    const src = readFileSync(path.resolve(__dirname, "../../app/(main)/_components/header-menu/settings-page.tsx"), "utf8");
    expect(src).toContain("STORAGE_KEYS.storyPromoSeen");
    expect(src).toContain("STORAGE_KEYS.storyVisited");
  });
});
