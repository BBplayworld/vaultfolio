// 5.250(#541) 바꾸기 완료 뒤 뒤로가기 — 흐름이 쌓은 #more 기록을 되감은 뒤 홈을 쌓는다(뒤로 1회 = 더보기, 2회 = 진입 전 화면).
// 실제 모듈(restore-entry-host의 깊이 맞추기·popstate·되감기 + restore-flow-store)을 가짜 history 위에서 실행한다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { info: () => {}, success: () => {} } }));
vi.mock("@/app/(main)/_components/layout/navigation/navigation-context", () => ({ useAssetNavigation: () => ({ view: { type: "more" }, navigate: () => {} }) }));

type Host = typeof import("@/app/(main)/_components/header-menu/restore-entry-host");
type Store = typeof import("@/stores/restore-flow-store");

const POP_DELAY = 5; // history.go → popstate는 비동기
let entries: string[];
let idx: number;
let goCalls: number[];
let popSilently: boolean; // true면 go가 popstate를 내지 않는다(되감을 기록 없음)
let listeners: Set<() => void>;
let host: Host;
let store: Store["useRestoreFlowStore"];
const url = () => entries[idx];

async function setup(initial: string[]) {
  entries = [...initial]; idx = entries.length - 1; goCalls = []; popSilently = false; listeners = new Set();
  const win = {
    location: { get href() { return url(); }, get hash() { return url().includes("#") ? url().slice(url().indexOf("#")) : ""; } },
    history: {
      pushState: (_s: unknown, _t: string, u: string) => { entries.splice(idx + 1); entries.push(u); idx += 1; },
      go: (d: number) => { goCalls.push(d); setTimeout(() => { if (popSilently) return; idx = Math.max(0, idx + d); [...listeners].forEach((l) => l()); }, POP_DELAY); },
      back() { win.history.go(-1); },
    },
    addEventListener: (t: string, fn: () => void) => { if (t === "popstate") listeners.add(fn); },
    removeEventListener: (t: string, fn: () => void) => { listeners.delete(fn); },
  };
  vi.stubGlobal("window", win);
  vi.resetModules();
  host = await import("@/app/(main)/_components/header-menu/restore-entry-host");
  store = (await import("@/stores/restore-flow-store")).useRestoreFlowStore;
  // RestoreEntryHost의 두 effect와 같은 연결(흐름 상태 → 깊이 맞추기, popstate → 한 단계 뒤로)
  store.subscribe((s) => host.syncRestoreHistory(s.step, s.from));
  win.addEventListener("popstate", host.onRestorePop);
}
/** use-restore-apply finish와 같은 순서: 되감기(뒤에 홈 push) → close */
const finish = (onHome: () => void = () => {}) => {
  host.rewindRestoreHistory(() => { window.history.pushState(null, "", "/"); onHome(); });
  store.getState().close();
};
const browserBack = async () => { window.history.back(); await vi.advanceTimersByTimeAsync(POP_DELAY + 1); };

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("5.250 #541 — 바꾸기 완료 뒤 history", () => {
  it("1단계→2단계(2칸) 완료: 기록이 [진입 전, 더보기, 홈]이 되고 뒤로 1회 = 더보기, 2회 = 진입 전 화면", async () => {
    await setup(["/#detail", "/#more"]);
    store.getState().openSource();
    store.getState().openPreview({ kind: "archive", at: "a" });
    expect(entries).toEqual(["/#detail", "/#more", "/#more", "/#more"]);

    let home = 0;
    finish(() => { home += 1; });
    expect(home).toBe(0); // 되감기가 끝나기 전에는 홈을 쌓지 않는다
    await vi.advanceTimersByTimeAsync(POP_DELAY + 1);
    expect(home).toBe(1);
    expect(goCalls).toEqual([-2]); // 되감기 1회뿐 — close가 go를 또 부르지 않는다
    expect(entries).toEqual(["/#detail", "/#more", "/"]);
    expect(url()).toBe("/");

    // 홈 도착 뒤 뒤늦은 go 없음(5.249 U-1: 홈 → 더보기로 되돌아가지 않는다)
    await vi.advanceTimersByTimeAsync(2000);
    expect(url()).toBe("/");
    expect(goCalls).toEqual([-2]);
    expect(home).toBe(1);

    await browserBack();
    expect(url()).toBe("/#more");
    expect(store.getState().step).toBeNull(); // 더보기 메뉴(복원 화면 아님)
    await browserBack();
    expect(url()).toBe("/#detail");
  });

  it("알림 [보기]·[되돌리기] 직접 진입(1칸) 완료: [진입 전, 더보기, 홈]", async () => {
    await setup(["/", "/#more"]);
    store.getState().openPreview({ kind: "archive", at: "a" }, "direct");
    expect(entries).toEqual(["/", "/#more", "/#more"]);
    finish();
    await vi.advanceTimersByTimeAsync(POP_DELAY + 1);
    expect(goCalls).toEqual([-1]);
    expect(entries).toEqual(["/", "/#more", "/"]);
    await browserBack();
    expect(url()).toBe("/#more");
    await browserBack();
    expect(url()).toBe("/");
  });

  it("쌓인 기록이 없으면 되감지 않고 바로 진행한다", async () => {
    await setup(["/", "/#more"]);
    let home = 0;
    finish(() => { home += 1; });
    expect(home).toBe(1);
    expect(goCalls).toEqual([]);
  });

  it("popstate가 오지 않아도 멈추지 않고(대기 500ms) 이후 흐름의 뒤로가기는 정상", async () => {
    await setup(["/", "/#more"]);
    store.getState().openSource();
    popSilently = true;
    let home = 0;
    finish(() => { home += 1; });
    await vi.advanceTimersByTimeAsync(499);
    expect(home).toBe(0);
    await vi.advanceTimersByTimeAsync(2);
    expect(home).toBe(1);
    // 무시 카운터가 남지 않는다 — 다시 들어가 브라우저 뒤로 = 한 단계 뒤로
    popSilently = false;
    store.getState().openSource();
    await browserBack();
    expect(store.getState().step).toBeNull();
  });

  it("완료 뒤 [되돌리기]로 다시 들어간 2단계에서 브라우저 뒤로 1회 = 더보기 메뉴(D-1)", async () => {
    await setup(["/", "/#more"]);
    store.getState().openSource();
    store.getState().openPreview({ kind: "file", name: "f", payload: {} });
    finish();
    await vi.advanceTimersByTimeAsync(POP_DELAY + 1);
    // 토스트 [되돌리기] = 더보기로 이동(navigate의 pushState는 동기) + 직접 진입 미리보기(host의 깊이 맞추기는 렌더 뒤 effect)
    window.history.pushState(null, "", "/#more");
    store.getState().openPreview({ kind: "archive", at: "b" }, "direct");
    expect(entries).toEqual(["/", "/#more", "/", "/#more", "/#more"]);
    await vi.advanceTimersByTimeAsync(1);
    await browserBack();
    expect(store.getState().step).toBeNull();
    expect(url()).toBe("/#more");
  });
});

describe("회귀 — 흐름 안 뒤로가기(5.249)", () => {
  it("브라우저 뒤로: 2단계 → 1단계 → 더보기", async () => {
    await setup(["/", "/#more"]);
    store.getState().openSource();
    store.getState().openPreview({ kind: "archive", at: "a" });
    await browserBack();
    expect(store.getState().step).toBe("source");
    await browserBack();
    expect(store.getState().step).toBeNull();
    expect(entries.slice(0, idx + 1)).toEqual(["/", "/#more"]);
    expect(goCalls).toEqual([-1, -1]); // 브라우저 뒤로 2회뿐(앱이 추가로 되감지 않음)
  });

  it("상단바 뒤로(restoreGoBack): 2단계 → 1단계 → 더보기, history도 같이 줄어든다", async () => {
    await setup(["/", "/#more"]);
    store.getState().openSource();
    store.getState().openPreview({ kind: "archive", at: "a" });
    host.restoreGoBack();
    await vi.advanceTimersByTimeAsync(POP_DELAY + 1);
    expect(store.getState().step).toBe("source");
    host.restoreGoBack();
    await vi.advanceTimersByTimeAsync(POP_DELAY + 1);
    expect(store.getState().step).toBeNull();
    expect(idx).toBe(1);
  });
});
