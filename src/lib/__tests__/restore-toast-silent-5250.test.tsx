// 5.250(#544) — 복원·파일 바꾸기 직후의 시세 갱신은 silent: '시세가 이미 최신이에요' 같은 결과 토스트가 완료 토스트 위에 쌓여 [되돌리기]를 가리지 않는다.
// 실제 useRestoreApply를 실행해 initAndSync 인자와 완료 토스트(6초·되돌리기, D-1·C224)를 확인하고, Provider가 silent를 세 단계에 그대로 넘기는지 본다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({
  initAndSync: vi.fn(async (_data: unknown, _opts?: { silent?: boolean }) => {}),
  success: vi.fn(),
  error: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: h.success, error: h.error, info: vi.fn(), dismiss: vi.fn(), getToasts: () => [] } }));
vi.mock("@/contexts/asset-data-context", () => ({
  useAssetData: () => ({ bumpSnapshotVersion: () => {}, initAndSync: h.initAndSync }),
  notifyAssetUserEdit: () => {},
}));
vi.mock("@/app/(main)/_components/layout/navigation/navigation-context", () => ({ useAssetNavigation: () => ({ navigate: () => {} }) }));
vi.mock("@/lib/cloud-sync/cloud-sync-provider", () => ({ useCloudSync: () => ({ status: "idle" }) }));
vi.mock("@/app/(main)/_components/header-menu/restore-entry-host", () => ({ rewindRestoreHistory: (done: () => void) => done() }));
vi.mock("@/stores/import-confirm-store", () => ({ requestImport: (_armed: boolean, run: () => void) => run() }));
vi.mock("@/lib/analytics/ga", () => ({ track: () => {} }));
vi.mock("@/stores/tutorial/tutorial-store", () => ({ tutorialStore: { getState: () => ({ initTutorial: () => {} }) } }));
vi.mock("@/stores/profit-basis-store", () => ({ useProfitBasisStore: { getState: () => ({ hydrate: () => {} }) } }));

import { useRestoreApply } from "@/hooks/use-restore-apply";
import { RESTORE_TOAST_ID, STALE_EXEMPT_TOAST_IDS } from "@/lib/toast-ids";
import type { RestoreSource } from "@/stores/restore-flow-store";
import { __resetStorageGuardsForTest, buildExportPayload, preserveLocalRawBeforeReplace, readArchivedRaw, saveAssetData } from "../asset/asset-storage";
import { cashItem, emptyData, g, memoryStorage } from "./physical-fixtures";

const setCash = (list: [string, number][]) => saveAssetData({ ...emptyData(), cash: list.map(([id, b]) => cashItem(id, b)) });

/** 훅을 실제로 실행 — 렌더 중 1회만 바꾸기를 누른다 */
function runApply(source: RestoreSource) {
  let fired = false;
  function Probe() {
    const { apply } = useRestoreApply();
    if (!fired) { fired = true; apply(source); }
    return null;
  }
  renderToStaticMarkup(<Probe />);
}

beforeEach(() => {
  g.window = Object.assign(globalThis, { dispatchEvent: () => true }) as never;
  g.localStorage = memoryStorage();
  h.initAndSync.mockClear(); h.success.mockClear(); h.error.mockClear();
});
afterEach(() => { __resetStorageGuardsForTest(); delete g.window; delete g.localStorage; });

describe("바꾸기 완료 — 시세 갱신은 silent, 완료 토스트는 6초 [되돌리기]", () => {
  it("보관본 복원", () => {
    setCash([["a", 100], ["b", 200]]);
    expect(preserveLocalRawBeforeReplace("risk", "sync-remove")).toBe(true);
    const at = readArchivedRaw()[0].at;
    setCash([["a", 100]]);
    runApply({ kind: "archive", at } as RestoreSource);

    expect(h.error).not.toHaveBeenCalled();
    expect(h.initAndSync).toHaveBeenCalledTimes(1);
    expect(h.initAndSync.mock.calls[0][1]).toEqual({ silent: true });
    expect(h.success).toHaveBeenCalledTimes(1);
    const [msg, opts] = h.success.mock.calls[0];
    expect(msg).toBe("이 상태로 바꿨어요");
    expect(opts.id).toBe(RESTORE_TOAST_ID);
    expect(opts.duration).toBe(6000);
    expect(opts.action.label).toBe("되돌리기");
  });
  it("백업 파일 불러오기", () => {
    setCash([["a", 100]]);
    const payload = JSON.parse(JSON.stringify(buildExportPayload()));
    setCash([["a", 100], ["b", 200]]);
    runApply({ kind: "file", payload } as RestoreSource);

    expect(h.error).not.toHaveBeenCalled();
    expect(h.initAndSync.mock.calls[0][1]).toEqual({ silent: true });
    const [msg, opts] = h.success.mock.calls[0];
    expect(msg).toBe("이 파일로 바꿨어요");
    expect(opts.duration).toBe(6000);
    expect(opts.action.label).toBe("되돌리기");
  });
  it("완료 토스트 id는 stale 정리 제외 그대로(D-1)", () => {
    expect(STALE_EXEMPT_TOAST_IDS.has(RESTORE_TOAST_ID)).toBe(true);
  });
});

describe("Provider — initAndSync의 silent가 환율·시세·스냅샷 세 단계에 전달되고, 기본값은 종전(토스트 표시)", () => {
  const ctx = readFileSync(join(process.cwd(), "src/contexts/asset-data-context.tsx"), "utf8");
  const body = ctx.slice(ctx.indexOf("const initAndSync = useCallback"), ctx.indexOf("// 0→양수 전환 감지"));
  it("기본 silent = false, 세 단계 모두 같은 값을 받는다", () => {
    expect(body).toContain("{ skipSnapshots = false, silent = false }");
    expect(body).toContain("await syncTodayExchangeRate({ silent })");
    expect(body).toContain("await syncTodayStockPrices(data, { silent })");
    expect(body).toContain("await saveSnapshots(finalData, exchangeRatesRef.current, { silent })");
  });
  it("시세 결과 토스트는 silent일 때 띄우지 않는다", () => {
    // 5.253(#552): 조건이 `!silent` → shouldNotifyStockUpToDate(data, silent)(= !silent && 티커 있는 주식 보유)로 바뀌었다. silent면 0건인 것은 그대로
    expect(ctx.match(/if \(shouldNotifyStockUpToDate\(data, silent\)\) notify\.info\(MSG\.STOCK_UP_TO_DATE, STOCK_TOAST_ID\)/g)?.length).toBe(2);
    expect(ctx).toMatch(/export function shouldNotifyStockUpToDate\(data: AssetData, silent: boolean\): boolean \{\s*\n\s*return !silent && /);
    expect(ctx).not.toMatch(/^\s*notify\.info\(MSG\.STOCK_UP_TO_DATE/m);
  });
  it("구 가져오기·동기화는 무조건 silent로 부르지 않는다(공유 받기는 #546에서 silent, 동기화는 액션 토스트가 떠 있을 때만)", () => {
    const other = readFileSync(join(process.cwd(), "src/hooks/use-asset-import.ts"), "utf8") + readFileSync(join(process.cwd(), "src/lib/cloud-sync/cloud-sync-provider.tsx"), "utf8");
    expect(other).not.toContain("silent: true");
  });
});
