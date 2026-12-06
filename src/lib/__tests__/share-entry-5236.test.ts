// 5.236 B — 공유 링크 진입 분기: 브라우저+자산 있음만 확인, 설치 앱 무시 유지, 취소 시 토큰 GET 0
import { beforeEach, describe, expect, it, vi } from "vitest";
import { decideShareEntry } from "../share-entry";
import { requestImport, useImportConfirmStore } from "@/stores/import-confirm-store";

beforeEach(() => useImportConfirmStore.setState({ pending: null, onCancel: null }));

const base = { hasToken: true, standalone: false, hasLocalAssets: true };
describe("decideShareEntry", () => {
  it.each(["entry", "hashchange"] as const)("%s: 브라우저 + 자산 있음 → confirm", (source) => {
    expect(decideShareEntry({ source, ...base })).toBe("confirm");
  });
  it.each(["entry", "hashchange"] as const)("%s: 자산 0 → process, 토큰 없음 → none", (source) => {
    expect(decideShareEntry({ source, ...base, hasLocalAssets: false })).toBe("process");
    expect(decideShareEntry({ source, ...base, hasToken: false })).toBe("none");
  });
  it("설치 앱 초기 진입 + 자산 있음 → ignore(현행), 자산 0 → process", () => {
    expect(decideShareEntry({ source: "entry", ...base, standalone: true })).toBe("ignore");
    expect(decideShareEntry({ source: "entry", ...base, standalone: true, hasLocalAssets: false })).toBe("process");
  });
  it("설치 앱 hashchange는 현행대로 process", () => {
    expect(decideShareEntry({ source: "hashchange", ...base, standalone: true })).toBe("process");
  });
});

describe("확인 후에만 토큰 소비(run) — 취소 시 GET 0", () => {
  it("취소 → run 0, onCancel 1회, 대기 해제", () => {
    const run = vi.fn(); const onCancel = vi.fn();
    requestImport(false, run, { confirmUnlinked: true, kind: "share", onCancel });
    expect(run).not.toHaveBeenCalled();
    useImportConfirmStore.getState().cancel();
    expect(run).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(useImportConfirmStore.getState().pending).toBeNull();
  });
  it("확인 → run 1회, onCancel 0 (이후 닫힘 이벤트의 cancel도 onCancel 호출 안 함)", () => {
    const run = vi.fn(); const onCancel = vi.fn();
    requestImport(false, run, { confirmUnlinked: true, kind: "share", onCancel });
    useImportConfirmStore.getState().confirm();
    useImportConfirmStore.getState().cancel();
    expect(run).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });
  it("컨텍스트 배선(소스 가드): 확인 전 resolveShareToken 0, 두 경로 모두 decideShareEntry", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/contexts/asset-data-context.tsx", "utf8");
    expect(src.match(/decideShareEntry\(/g)?.length).toBe(2);
    expect(src.match(/source: "entry"/g)?.length).toBe(1);
    expect(src.match(/source: "hashchange"/g)?.length).toBe(1);
    expect(src.match(/resolveShareToken\(/g)?.length).toBe(1); // processShareToken 안 1곳뿐 — 확인 run 뒤에서만 호출
  });
});
