// 5.250(#546) — 공유 링크로 바꾼 직후의 시세 갱신은 silent: '시세가 이미 최신이에요' 같은 결과 토스트가 공유 완료 토스트 위에 쌓여 [되돌리기]를 가리지 않는다.
// 실제 AssetDataProvider를 렌더해 그 안의 applySharedData(공개되지 않은 콜백)를 붙잡아 실행한다. initAndSync만 관측용으로 바꾸고 저장·보관·토스트 호출은 실제 코드 그대로.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({
  initAndSync: vi.fn(async (_data: unknown, _opts?: { silent?: boolean }) => {}),
  apply: null as null | ((data: unknown) => void),
  success: vi.fn(),
  info: vi.fn(),
}));
vi.mock("react", async (importOriginal) => {
  const R = await importOriginal<typeof import("react")>();
  // 콜백 본문으로 식별: initAndSync는 관측용으로 바꾸고, applySharedData는 그대로 두되 참조만 잡는다
  const useCallback = ((fn: (...a: never[]) => unknown, deps: unknown[]) => {
    const src = String(fn);
    if (src.includes("skipSnapshots = false")) return R.useCallback(h.initAndSync as never, deps);
    const out = R.useCallback(fn, deps);
    if (src.includes("SHARED_DATA_LOADED")) h.apply = out as never;
    return out;
  }) as typeof R.useCallback;
  return { ...R, useCallback, default: { ...(R as unknown as { default: object }).default, useCallback } };
});
vi.mock("sonner", () => ({ toast: { success: h.success, error: vi.fn(), info: h.info, dismiss: vi.fn(), getToasts: () => [] } }));
vi.mock("@/stores/preferences/preferences-provider", () => ({ usePreferencesStore: () => () => {} }));
vi.mock("@/lib/analytics/ga", () => ({ track: () => {} }));

import { AssetDataProvider } from "@/contexts/asset-data-context";
import { SHARE_UNDO_TOAST_ID, STALE_EXEMPT_TOAST_IDS } from "@/lib/toast-ids";
import { __resetStorageGuardsForTest, getAssetData, readArchivedRaw, saveAssetData } from "../asset/asset-storage";
import { cashItem, emptyData, g, memoryStorage } from "./physical-fixtures";

const withCash = (list: [string, number][]) => ({ ...emptyData(), cash: list.map(([id, b]) => cashItem(id, b)) });

/** Provider를 실제로 렌더해 applySharedData를 얻는다 */
function mountAndGetApply() {
  h.apply = null;
  renderToStaticMarkup(<AssetDataProvider><i /></AssetDataProvider>);
  const apply = h.apply as null | ((data: unknown) => void);
  if (!apply) throw new Error("applySharedData를 찾지 못했다 — 콜백 식별 문자열을 확인");
  return apply;
}

beforeEach(() => {
  g.window = Object.assign(globalThis, { dispatchEvent: () => true, location: { hash: "", pathname: "/", search: "" } }) as never;
  g.localStorage = memoryStorage();
  h.initAndSync.mockClear(); h.success.mockClear(); h.info.mockClear();
});
afterEach(() => { __resetStorageGuardsForTest(); delete (globalThis as { location?: unknown }).location; delete g.window; delete g.localStorage; });

describe("공유 받기 완료 — 시세 갱신은 silent, 완료 토스트는 6초 [되돌리기]", () => {
  it("이 기기에 자산이 있으면: 보관본 → 완료 토스트 [되돌리기] → initAndSync(data, { silent: true })", () => {
    saveAssetData(withCash([["a", 100], ["b", 200]]));
    const shared = withCash([["s", 999]]);
    mountAndGetApply()(shared);

    // 실제 교체가 일어났고 '공유 링크 반영 전' 보관본이 쌓였다
    expect(getAssetData().cash.map((c) => c.id)).toEqual(["s"]);
    expect(readArchivedRaw()[0].reason).toBe("share");
    // 완료 토스트 1개 — 6초 [되돌리기]
    expect(h.success).toHaveBeenCalledTimes(1);
    const [msg, opts] = h.success.mock.calls[0];
    expect(msg).toBe("공유된 자산 데이터를 불러왔습니다.");
    expect(opts.id).toBe(SHARE_UNDO_TOAST_ID);
    expect(opts.duration).toBe(6000);
    expect(opts.action.label).toBe("되돌리기");
    // 그 뒤 시세 갱신은 조용히 — 결과 토스트가 [되돌리기]를 덮지 않는다
    expect(h.initAndSync).toHaveBeenCalledTimes(1);
    expect(h.initAndSync.mock.calls[0][0]).toBe(shared);
    expect(h.initAndSync.mock.calls[0][1]).toEqual({ silent: true });
    expect(h.info).not.toHaveBeenCalled();
  });
  it("빈 기기(보관할 것 없음)도 같은 경로 — 완료 토스트는 액션 없이, 갱신은 silent", () => {
    mountAndGetApply()(withCash([["s", 999]]));
    expect(h.success).toHaveBeenCalledTimes(1);
    expect(h.success.mock.calls[0][1]).toBeUndefined();
    expect(h.initAndSync.mock.calls[0][1]).toEqual({ silent: true });
  });
  it("공유 완료 토스트 id는 stale 정리 제외 그대로(D-1)", () => {
    expect(STALE_EXEMPT_TOAST_IDS.has(SHARE_UNDO_TOAST_ID)).toBe(true);
  });
});
