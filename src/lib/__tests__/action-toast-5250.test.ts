// 5.250(#546) — 액션 토스트([되돌리기]·[보기]·[확인하기])가 떠 있는 동안에는 뒤따르는 시세 갱신을 silent로 부른다.
// 실제 sonner 상태로 hasActionToast를 실행하고, 동기화 pull·연결이 토스트를 띄운 뒤에 그 값을 넘기는지 본다.
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { toast } from "sonner";
import { ARCHIVE_SAVED_TOAST_ID, RESTORE_TOAST_ID, SHARE_UNDO_TOAST_ID, SYNC_OVERWRITE_TOAST_ID, hasActionToast } from "@/lib/toast-ids";

const clear = () => { for (const t of toast.getToasts()) toast.dismiss(t.id); };
// sonner의 dismiss는 구독자 알림을 rAF로 미룬다 — node에는 없어 즉시 실행으로 채운다
const G = globalThis as { requestAnimationFrame?: unknown };
beforeAll(() => { G.requestAnimationFrame = (cb: () => void) => { cb(); return 0; }; });
afterAll(() => { delete G.requestAnimationFrame; });
afterEach(clear);

describe("hasActionToast — 실제 sonner 상태", () => {
  it("토스트가 없거나 일반 토스트만 있으면 false(시세 토스트 종전대로)", () => {
    clear();
    expect(hasActionToast()).toBe(false);
    toast.info("다른 기기의 변경을 반영했습니다.");
    toast.info("시세가 이미 최신이에요", { id: "price-sync-stock" });
    expect(hasActionToast()).toBe(false);
  });
  it.each([SYNC_OVERWRITE_TOAST_ID, ARCHIVE_SAVED_TOAST_ID, SHARE_UNDO_TOAST_ID, RESTORE_TOAST_ID])("%s 토스트가 떠 있으면 true, 닫히면 false", (id) => {
    clear();
    toast.info("x", { id, action: { label: "보기", onClick: () => {} } });
    expect(hasActionToast()).toBe(true);
    toast.dismiss(id);
    expect(hasActionToast()).toBe(false);
  });
});

describe("동기화 pull·연결 — 액션 토스트를 띄운 뒤에 시세 갱신을 부른다", () => {
  const src = readFileSync(join(process.cwd(), "src/lib/cloud-sync/cloud-sync-provider.tsx"), "utf8");
  it("덮임 토스트 id는 공용 상수와 같은 값", () => {
    expect(src).toContain(`id: "${SYNC_OVERWRITE_TOAST_ID}"`);
  });
  it("runPull: showOverwriteToast 다음에 initAndSync(…, { silent: hasActionToast() })", () => {
    const body = src.slice(src.indexOf("const runPull = useCallback"), src.indexOf("// 사용자 편집(자산·닉네임)"));
    const shown = body.indexOf("showOverwriteToast(overwrite.total)");
    const sync = body.indexOf("void initAndSync(getAssetData(), { silent: hasActionToast() })");
    expect(shown).toBeGreaterThan(-1);
    expect(sync).toBeGreaterThan(shown);
    expect(body.match(/initAndSync\(/g)?.length).toBe(1);
  });
  it("무조건 silent로 부르는 동기화 경로는 없다(액션 토스트가 없으면 시세 토스트 종전대로)", () => {
    expect(src).not.toContain("silent: true");
    expect(src.match(/silent: hasActionToast\(\)/g)?.length).toBe(2);
  });
});

// 5.251(#548 B2) — 업그레이드 첫 실행: 마이그레이션 보관 토스트 [보기]가 떠 있으면 부트스트랩의 시세 갱신도 silent
describe("부트스트랩 — 진입 시세 갱신 3곳", () => {
  const ctx = readFileSync(join(process.cwd(), "src/contexts/asset-data-context.tsx"), "utf8");
  it("runBootstrap의 initAndSync는 모두 { silent: hasActionToast() }", () => {
    const body = ctx.slice(ctx.indexOf("const runBootstrap = useCallback"), ctx.indexOf("}, [processShareToken, initAndSync, checkAndApplyThemeMode]);"));
    expect(body.indexOf("migrateStorageKeys();")).toBeGreaterThan(-1);
    expect(body.match(/initAndSync\(/g)?.length).toBe(3);
    expect(body.match(/initAndSync\(localData, \{ silent: hasActionToast\(\) \}\)/g)?.length).toBe(3);
    // 마이그레이션(보관 토스트 발행) 뒤에 평가한다
    expect(body.indexOf("silent: hasActionToast()")).toBeGreaterThan(body.indexOf("migrateStorageKeys();"));
  });
  it("루트 layout: Toaster가 children보다 먼저 마운트된다(첫 로드 선발행 토스트를 놓치지 않게 — 놓치면 hasActionToast가 세션 내내 true)", () => {
    const layout = readFileSync(join(process.cwd(), "src/app/layout.tsx"), "utf8");
    const toaster = layout.indexOf("<Toaster />");
    expect(toaster).toBeGreaterThan(-1);
    expect(layout.indexOf("{children}", toaster)).toBeGreaterThan(toaster);
    expect(layout.slice(layout.indexOf("<PreferencesStoreProvider"), toaster)).not.toContain("{children}\n");
  });
});
