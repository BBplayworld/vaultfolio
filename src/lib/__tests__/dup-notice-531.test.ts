import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { consumeSheetResumed, markCategoryRefreshed, markSheetResumed } from "@/lib/asset/asset-refresh-status";
import { consumeResyncSignal } from "@/lib/asset/resync-return";

// 5.245 #531 — FAB resume 저장의 성공 토스트 생략(1회 소비 플래그, 애매하면 토스트)
const rd = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");
const F = "src/app/(main)/_components/forms/asset-update/";

describe("consumeSheetResumed — 순수 동작", () => {
  afterEach(() => vi.unstubAllGlobals());
  // FAB 핸들러와 같은 판정을 흉내내는 window 스텁(동기 dispatch)
  const stub = (armed: { v: string | null }) => {
    const listeners: ((e: Event) => void)[] = [];
    vi.stubGlobal("CustomEvent", class { type: string; detail: unknown; constructor(t: string, i?: { detail?: unknown }) { this.type = t; this.detail = i?.detail; } });
    vi.stubGlobal("window", {
      addEventListener: (_: string, h: (e: Event) => void) => listeners.push(h),
      dispatchEvent: (e: Event) => { listeners.forEach((h) => h(e)); return true; },
      localStorage: undefined,
    });
    listeners.push((e) => {
      const category = (e as CustomEvent<{ category: "cash" | "stock" }>).detail.category;
      const r = consumeResyncSignal(armed.v as never, category);
      armed.v = r.armed;
      if (r.resume) markSheetResumed();
    });
  };
  it("기본 false, 두 번 읽으면 둘째는 false(읽자마자 리셋)", () => {
    markSheetResumed();
    expect(consumeSheetResumed()).toBe(true);
    expect(consumeSheetResumed()).toBe(false);
  });
  it("무장+같은 자산군 → true, 이후 두 번 읽기 false", () => {
    const armed = { v: "cash" as string | null }; stub(armed);
    markCategoryRefreshed("cash");
    expect(consumeSheetResumed()).toBe(true);
    expect(consumeSheetResumed()).toBe(false);
  });
  it("미무장·다른 자산군·notify:false는 false", () => {
    const a = { v: null as string | null }; stub(a);
    markCategoryRefreshed("cash"); expect(consumeSheetResumed()).toBe(false);
    const b = { v: "stock" as string | null }; stub(b);
    markCategoryRefreshed("cash"); expect(consumeSheetResumed()).toBe(false);
    const c = { v: "cash" as string | null }; stub(c);
    markCategoryRefreshed("cash", { notify: false }); expect(consumeSheetResumed()).toBe(false);
  });
  it("읽지 않고 남은 true는 다음 mark에서 지워진다(오판 방지)", () => {
    markSheetResumed();
    markCategoryRefreshed("cash", { notify: false });
    expect(consumeSheetResumed()).toBe(false);
  });
});

describe("호출처 정적 단정", () => {
  const SITES: [string, number][] = [
    ["balance-resync-dialog.tsx", 1], ["input/cash-input.tsx", 2], ["input/crypto-input.tsx", 2], ["input/loan-input.tsx", 2], ["input/stock-input.tsx", 2],
    ["screenshot/cash-screenshot-import.tsx", 1], ["screenshot/crypto-screenshot-import.tsx", 1], ["screenshot/loan-screenshot-import.tsx", 1], ["screenshot/stock-screenshot-import.tsx", 1],
  ];
  it("notify 기본 mark 바로 다음 줄에서만 consumeSheetResumed(await·콜백 금지) — 13곳", () => {
    let total = 0;
    for (const [f, n] of SITES) {
      const lines = rd(F + f).split("\n");
      const idx = lines.map((l, i) => (/markCategoryRefreshed\((?:"\w+"|category)\);/.test(l) ? i : -1)).filter((i) => i >= 0);
      expect(idx.length, f).toBe(n);
      for (const i of idx) {
        expect(lines[i + 1], `${f}:${i + 2}`).toContain("consumeSheetResumed()");
        expect(lines[i + 1]).not.toMatch(/await|=>|setTimeout/);
      }
      total += idx.length;
    }
    expect(total).toBe(13);
  });
  it("consumeSheetResumed는 이 9파일 밖에서 쓰지 않는다", () => {
    const files = ["input/cash-tx-input.tsx", "input/crypto-tx-input.tsx", "input/loan-tx-input.tsx", "screenshot/holdings-resync-dialog.tsx"];
    for (const f of files) expect(rd(F + f), f).not.toContain("consumeSheetResumed");
  });
  it("스크린샷 4곳: 성공 토스트가 mark 바로 뒤에서 조건부", () => {
    for (const f of ["cash", "crypto", "loan", "stock"]) {
      const s = rd(`${F}screenshot/${f}-screenshot-import.tsx`);
      expect(s, f).toMatch(/markCategoryRefreshed\("\w+"\);\n\s+const resumed = consumeSheetResumed\(\);[^\n]*\n[\s\S]{0,200}if \(!resumed\) toast\.success\(/);
    }
  });
  it("toast.error·되돌리기는 조건 없음", () => {
    for (const [f] of SITES) expect(rd(F + f)).not.toMatch(/resumed\)?\s*toast\.error|!resumed\) toast\.error/);
  });
  it("FAB 핸들러: markSheetResumed는 resume 분기 안(setIsOpen(true) 앞)에서만", () => {
    const s = rd("src/app/(main)/_components/layout/floating/floating-add-button.tsx");
    expect(s.match(/markSheetResumed\(\)/g)?.length).toBe(1);
    const i = s.indexOf("markSheetResumed()");
    expect(s.lastIndexOf("if (!r.resume) return;", i)).toBeGreaterThan(-1);
    expect(s.indexOf("setIsOpen(true)", i) - i).toBeLessThan(200);
  });
  it("접근성: 인라인 알림 live 컨테이너 상시 마운트 + 문구는 다음 프레임에 채움", () => {
    const s = rd("src/app/(main)/_components/layout/floating/floating-add-button.tsx");
    expect(s).toContain("shownNotice");
    expect(s).toMatch(/requestAnimationFrame\(\(\) => setShownNotice\(/);
    expect(s).not.toMatch(/\{homeView\.notice && \(\s*<div\s+role="status"/);
  });
});
