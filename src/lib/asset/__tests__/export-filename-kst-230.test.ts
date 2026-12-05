import { afterEach, describe, expect, it, vi } from "vitest";
import { exportAssetData } from "../asset-storage";

// 5.230 #485 — 백업 다운로드 파일명 날짜는 KST. KST 0~9시(UTC 전날)에도 오늘 날짜여야 한다.
describe("exportAssetData 파일명 KST(5.230)", () => {
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  const nameAt = (iso: string): string => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(iso));
    let name = "";
    const store = new Map<string, string>();
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), key: (i: number) => [...store.keys()][i] ?? null, get length() { return store.size; } });
    vi.stubGlobal("document", { createElement: () => ({ download: "", href: "", click() { name = this.download; } }) });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:x");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    exportAssetData();
    return name;
  };

  it("UTC 2026-12-31 23:30(KST 1/1 08:30) → secretasset-2027-01-01.json", () => {
    expect(nameAt("2026-12-31T23:30:00Z")).toBe("secretasset-2027-01-01.json");
  });
  it("KST 오후(UTC 같은 날)도 같은 날짜", () => {
    expect(nameAt("2026-12-05T05:00:00Z")).toBe("secretasset-2026-12-05.json");
  });
});
