// #462(5.219) 가져오기 확인창 — 연결 시 확인 대기, 취소 시 적용 0, 미연결은 현행(즉시 실행), 닫힘 DOM 0
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ImportConfirmHost, IMPORT_CONFIRM_ARMED_LINE } from "@/app/(main)/_components/header-menu/import-confirm-host";
import { requestImport, useImportConfirmStore } from "@/stores/import-confirm-store";

beforeEach(() => useImportConfirmStore.setState({ pending: null }));

describe("requestImport", () => {
  it("미연결: 즉시 실행, 확인 대기 0 (현행과 동일)", () => {
    const run = vi.fn();
    requestImport(false, run);
    expect(run).toHaveBeenCalledTimes(1);
    expect(useImportConfirmStore.getState().pending).toBeNull();
  });
  it("연결: 실행 보류 → 확인 시 1회 실행", () => {
    const run = vi.fn();
    requestImport(true, run);
    expect(run).not.toHaveBeenCalled();
    expect(useImportConfirmStore.getState().pending).not.toBeNull();
    useImportConfirmStore.getState().confirm();
    expect(run).toHaveBeenCalledTimes(1);
    expect(useImportConfirmStore.getState().pending).toBeNull();
  });
  it("연결 + 취소: 적용(=run) 0, 대기 해제", () => {
    const run = vi.fn();
    requestImport(true, run);
    useImportConfirmStore.getState().cancel();
    expect(run).not.toHaveBeenCalled();
    expect(useImportConfirmStore.getState().pending).toBeNull();
  });
});

describe("ImportConfirmHost", () => {
  it("닫힘 상태는 DOM 0(웰컴·미연결 DOM diff 0)", () => {
    expect(renderToStaticMarkup(<ImportConfirmHost />)).toBe("");
  });
  it("문구 고정", () => {
    expect(IMPORT_CONFIRM_ARMED_LINE).toContain("연결된 다른 기기");
  });
});

describe("use-asset-import 배선(소스 가드)", () => {
  it("applyImportedPayload·notifyAssetUserEdit는 runImport 안에서만 — requestImport 뒤", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/hooks/use-asset-import.ts", "utf8");
    expect(src.indexOf("requestImport(")).toBeLessThan(src.indexOf("const runImport"));
    expect(src.indexOf("importAssetData(file)")).toBeGreaterThan(src.indexOf("const runImport"));
    expect(src.indexOf("notifyAssetUserEdit();")).toBeGreaterThan(src.indexOf("const runImport"));
  });
});
