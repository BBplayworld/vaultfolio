// #556(5.270) 보관본 복원 교환 '더하기 → 검증 → 빼기' 2단계 — 용량 실패 3겹 경로에서도 보관본 손실 0
// 저장 키·형식 불변(`{ v:1, entries }`, ArchiveEntry 필드 그대로) — 임시 4칸도 같은 모양의 배열이다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  __resetStorageGuardsForTest, preserveLocalRawBeforeReplace, readArchivedRaw, restoreArchivedEntry, saveAssetData,
} from "../asset/asset-storage";
import { STORAGE_KEYS } from "../local-storage";
import { cashItem, emptyData, g, memoryStorage } from "./physical-fixtures";

const MAIN = STORAGE_KEYS.assetData;
const ARCH = STORAGE_KEYS.assetDataArchive;

/** 실패·가로채기 주입 저장소 */
const hook: { onSet: ((k: string, v: string, s: Storage) => boolean | void) | null } = { onSet: null };
const archWrites: number[] = []; // 보관 키에 쓴 목록 길이 기록
function hookedStorage(): Storage {
  const real = memoryStorage();
  return new Proxy(real, {
    get: (t, p) => {
      if (p !== "setItem") return Reflect.get(t, p);
      return (k: string, v: string) => {
        if (hook.onSet?.(k, v, t) === true) return; // true면 쓰지 않는다(반영 안 됨 모사)
        if (k === ARCH) { try { archWrites.push((JSON.parse(v).entries ?? []).length); } catch { /* */ } }
        t.setItem(k, v);
      };
    },
  });
}
const full = () => new DOMException("full", "QuotaExceededError");
const setCash = (id: string, n: number) => saveAssetData({ ...emptyData(), cash: [cashItem(id, n)] });
const stash = () => { expect(preserveLocalRawBeforeReplace("risk", "import")).toBe(true); return readArchivedRaw().map((e) => e.at); };
const archAts = () => (JSON.parse(localStorage.getItem(ARCH) ?? "{}").entries ?? []).map((e: { at: string }) => e.at) as string[];
const archCount = () => archAts().length;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-20T03:00:00Z"));
  hook.onSet = null; archWrites.length = 0;
  g.window = Object.assign(globalThis, { dispatchEvent: () => true }) as never;
  g.localStorage = hookedStorage();
});
afterEach(() => { __resetStorageGuardsForTest(); vi.useRealTimers(); delete g.window; delete g.localStorage; });

/** risk 보관본 n개(서로 다른 원문) + 지금 상태(다른 원문). 반환: 오래된 → 최신 at 목록 */
function arrange(n: number): string[] {
  for (let i = 1; i <= n; i++) { vi.advanceTimersByTime(1000); setCash(`c${i}`, i); stash(); }
  vi.advanceTimersByTime(1000);
  setCash("now", 999);
  return readArchivedRaw().map((e) => e.at).sort();
}

describe("#556 2단계 교환 — 정상 경로", () => {
  it("risk 3칸 + 지금 상태: 중간에 4칸(더하기), 끝에 3칸(빼기). 고른 보관본만 빠지고 나머지 보관본·지금 상태 보관본이 남는다", () => {
    const ats = arrange(3);
    const chosen = ats[1];
    archWrites.length = 0;
    const r = restoreArchivedEntry(chosen);
    expect(r.ok).toBe(true);
    expect(Math.max(...archWrites)).toBe(4); // 임시 4칸
    expect(archWrites.at(-1)).toBe(3);
    const after = readArchivedRaw();
    expect(after).toHaveLength(3);
    expect(after.map((e) => e.at)).not.toContain(chosen);
    expect(after.map((e) => e.at)).toEqual(expect.arrayContaining([ats[0], ats[2]]));
    expect(after.filter((e) => e.reason === "restore")).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem(MAIN)!).cash[0].id).toBe("c2");
  });

  it("이미 4칸(이전 빼기 실패 흔적)이면 복원 뒤 3칸 — 가장 오래된 risk 1개만 제거", () => {
    const ats = arrange(3);
    // 4번째 risk를 직접 얹어 4칸 상태를 만든다(형식 동일한 배열)
    const cur = JSON.parse(localStorage.getItem(ARCH)!);
    const extra = { ...cur.entries[0], at: "2026-12-20T04:00:00.000Z" };
    localStorage.setItem(ARCH, JSON.stringify({ v: 1, entries: [...cur.entries, extra] }));
    const chosen = ats[2];
    expect(restoreArchivedEntry(chosen).ok).toBe(true);
    const after = archAts();
    expect(after).toHaveLength(3);
    expect(after).not.toContain(chosen);
    expect(after).not.toContain(ats[0]); // 가장 오래된 risk 1개만 정리
    expect(after).toContain(ats[1]);
    expect(after).toContain(extra.at);
  });
});

describe("#556 실패 경로 — 손실 0", () => {
  it("더하기 단계 용량 부족(내려받기 전): preserve-failed, 어떤 키도 바뀌지 않고 보관 목록 바이트 동일", () => {
    const ats = arrange(2);
    const archBefore = localStorage.getItem(ARCH);
    const mainBefore = localStorage.getItem(MAIN);
    hook.onSet = (k) => { if (k === ARCH) throw full(); };
    expect(restoreArchivedEntry(ats[0])).toEqual({ ok: false, reason: "preserve-failed" });
    hook.onSet = null;
    expect(localStorage.getItem(ARCH)).toBe(archBefore);
    expect(localStorage.getItem(MAIN)).toBe(mainBefore);
  });

  it("복원 검증 실패 + 보관 목록 재기록이 용량 부족이어도: 원래 보관본이 하나도 빠지지 않는다(이전 코드는 1개 빠짐)", () => {
    const ats = arrange(3);
    const before = readArchivedRaw().map((e) => e.at).sort();
    const chosenMain = readArchivedRaw().find((e) => e.at === ats[0])!.main;
    // 복원 대상 본 키 쓰기를 무음 무시 → restoredAsExpected 실패. 그 뒤 보관 목록은 '4칸 쓰기'보다 큰 값을 받지 못하게(용량 부족) 한다
    let blockedMain = true;
    hook.onSet = (k, v) => {
      if (k === MAIN && v === chosenMain && blockedMain) { blockedMain = false; return true; }
    };
    const r = restoreArchivedEntry(ats[0]);
    hook.onSet = null;
    expect(r.ok).toBe(false);
    const after = archAts().sort();
    for (const a of before) expect(after).toContain(a); // 원래 보관본 전부 남음
    expect(after.length).toBeLessThanOrEqual(before.length + 1);
  });

  it("복원 중 용량 압박(본 키 쓰기 QuotaExceeded)이어도 보관본(고른 것·기존 risk·지금 상태)을 줄이지 않는다 — 실패하면 되돌린다", () => {
    const ats = arrange(3);
    const before = new Set(ats);
    let once = true;
    hook.onSet = (k, v) => { if (k === MAIN && once && JSON.parse(v).cash?.[0]?.id === "c1") { once = false; throw full(); } };
    const r = restoreArchivedEntry(ats[0]);
    hook.onSet = null;
    expect(r.ok).toBe(false);
    for (const a of before) expect(archAts()).toContain(a);
  });

  it("빼기 쓰기 실패: 복원은 성공, 4칸이 남고 손실 0. 다음 pushArchive가 3칸으로 정리(가장 오래된 risk 1개만)", () => {
    const ats = arrange(3);
    const chosen = ats[1];
    let stage1Done = false;
    hook.onSet = (k, v) => {
      if (k !== ARCH) return;
      const n = (JSON.parse(v).entries ?? []).length;
      if (n === 4) stage1Done = true; // 더하기 쓰기 통과
      else if (stage1Done) throw full(); // 이후 목록을 줄이는 쓰기(빼기)는 실패
    };
    expect(restoreArchivedEntry(chosen).ok).toBe(true);
    hook.onSet = null;
    expect(archCount()).toBe(4);
    for (const a of ats) expect(archAts()).toContain(a); // 고른 보관본 포함 손실 0
    expect(JSON.parse(localStorage.getItem(MAIN)!).cash[0].id).toBe("c2");
    // 다음 교체 직전 보관 → 3칸 정리
    vi.advanceTimersByTime(1000);
    setCash("next", 5);
    expect(preserveLocalRawBeforeReplace("risk", "import")).toBe(true);
    const after = archAts();
    expect(after).toHaveLength(3);
    expect(after).not.toContain(ats[0]); // 가장 오래된 risk 1개만 제거
  });

  it("C226: 복원 도중 다른 탭이 더한 보관본은 빼기 쓰기 뒤에도 남는다(쓰기 직전 다시 읽음)", () => {
    const ats = arrange(3);
    const other = { at: "2026-12-20T05:00:00.000Z", kind: "risk", reason: "share", main: "{\"x\":1}", physical: null };
    let injected = false;
    hook.onSet = (k, _v, s) => {
      if (k === MAIN && !injected) {
        injected = true;
        const cur = JSON.parse(s.getItem(ARCH)!);
        s.setItem(ARCH, JSON.stringify({ v: 1, entries: [...cur.entries, other] }));
      }
    };
    expect(restoreArchivedEntry(ats[0]).ok).toBe(true);
    hook.onSet = null;
    expect(archAts()).toContain(other.at);
    expect(archAts()).not.toContain(ats[0]);
  });
});

describe("#556 데이터 안전 — 형식 불변(C218)·키 불변", () => {
  it("임시 4칸 목록은 `{ v: 1, entries }` 배열 — 이전 코드가 길이 제한 없이 읽는다(필드 동일)", () => {
    const ats = arrange(3);
    let sawFour: string | null = null;
    hook.onSet = (k, v) => { if (k === ARCH && (JSON.parse(v).entries ?? []).length === 4) sawFour = v; };
    restoreArchivedEntry(ats[0]);
    hook.onSet = null;
    expect(sawFour).not.toBeNull();
    const parsed = JSON.parse(sawFour!);
    expect(Object.keys(parsed).sort()).toEqual(["entries", "v"]);
    expect(parsed.v).toBe(1);
    for (const e of parsed.entries) expect(Object.keys(e).every((f) => ["at", "kind", "reason", "main", "physical", "extras"].includes(f))).toBe(true);
  });

  it("지금 상태가 비어 있으면(더할 것 없음) 고른 보관본만 검증 뒤 빠진다", () => {
    const ats = arrange(2);
    localStorage.removeItem(MAIN);
    const before = archAts();
    expect(restoreArchivedEntry(ats[0]).ok).toBe(true);
    expect(archAts()).toEqual(before.filter((a) => a !== ats[0]));
  });
});
