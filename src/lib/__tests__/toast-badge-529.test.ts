import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// 5.244 #529 — 토스트 오프셋 규칙 3개(R4→R2→R1, 푸터 규칙 뒤)·다크 badgeText
const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
const theme = readFileSync(path.join(process.cwd(), "src/config/theme.ts"), "utf8");

describe("5.244 토스트 오프셋·배지", () => {
  const footer = css.indexOf('body:has([data-slot="modal-footer"]) [data-sonner-toaster]');
  const R4_SEL = 'body:has(:where(.pwa-fab-container.fixed:not(.pointer-events-none))) [data-sonner-toaster]';
  const r4 = css.indexOf(R4_SEL);
  const r2 = css.indexOf('body:has([data-testid="resync-start"]) [data-sonner-toaster]');
  const r1 = css.indexOf('body:has([data-testid="fab-resync-done"]) [data-sonner-toaster]');
  it("규칙 3개 존재", () => {
    expect(r4).toBeGreaterThan(-1);
    expect(r2).toBeGreaterThan(-1);
    expect(r1).toBeGreaterThan(-1);
  });
  it("순서: 푸터 < R4 < R2 < R1", () => {
    expect(footer).toBeGreaterThan(-1);
    expect(footer).toBeLessThan(r4);
    expect(r4).toBeLessThan(r2);
    expect(r2).toBeLessThan(r1);
  });
  it("값·조건", () => {
    expect(css).toMatch(/@media \(max-width: 600px\) and \(not \(display-mode: standalone\)\)/);
    expect(css).toContain("--mobile-offset-bottom: calc(61px + max(12.8px, env(safe-area-inset-bottom))) !important;");
    expect(css).toContain("--mobile-offset-bottom: max(145px, calc(50dvh - 188px)) !important;");
    expect(css).toContain("--mobile-offset-bottom: calc(130px) !important;");
  });
  // 선택자 특이도(a,b,c) — :where()는 0, :has/:not은 인자 중 최대
  const spec = (sel: string): [number, number, number] => {
    let a = 0, b = 0, c = 0;
    const walk = (t: string) => {
      let i = 0;
      while (i < t.length) {
        const m = /^:(has|not|where)\(/.exec(t.slice(i));
        if (m) {
          let d = 1, j = i + m[0].length;
          while (d && j < t.length) { if (t[j] === "(") d++; else if (t[j] === ")") d--; j++; }
          const inner = t.slice(i + m[0].length, j - 1);
          if (m[1] !== "where") { const r = spec(inner); a += r[0]; b += r[1]; c += r[2]; }
          i = j; continue;
        }
        const k = /^(\.[\w-]+|\[[^\]]*\]|:[\w-]+|#[\w-]+|[a-z][\w-]*)/.exec(t.slice(i));
        if (!k) { i++; continue; }
        const x = k[0];
        if (x[0] === "#") a++; else if (x[0] === "." || x[0] === "[" || x[0] === ":") b++; else c++;
        i += x.length;
      }
    };
    walk(sel.trim());
    return [a, b, c];
  };
  const gt = (x: number[], y: number[]) => x[0] !== y[0] ? x[0] > y[0] : x[1] !== y[1] ? x[1] > y[1] : x[2] > y[2];
  it("특이도: R4 <= 푸터·R2·R1 (F1)", () => {
    const sels = {
      r4: R4_SEL,
      footer: 'body:has([data-slot="modal-footer"]) [data-sonner-toaster]',
      r2: 'body:has([data-testid="resync-start"]) [data-sonner-toaster]',
      r1: 'body:has([data-testid="fab-resync-done"]) [data-sonner-toaster]',
    };
    const sp = Object.fromEntries(Object.entries(sels).map(([k, v]) => [k, spec(v)]));
    // 계산기 자체 검증: where 없는 구형 R4는 (0,4,1)로 푸터(0,2,1)를 이긴다
    expect(spec("body:has(.pwa-fab-container.fixed:not(.pointer-events-none)) [data-sonner-toaster]")).toEqual([0, 4, 1]);
    expect(sp.footer).toEqual([0, 2, 1]);
    for (const k of ["footer", "r2", "r1"]) expect(gt(sp.r4, sp[k]), `r4 ${sp.r4} vs ${k} ${sp[k]}`).toBe(false);
  });
  it("F3: 라이트 text-primary 4곳 → indigo-700(다크 유지)", () => {
    const rd = (p: string) => readFileSync(path.join(process.cwd(), "src/app/(main)/_components", p), "utf8");
    expect(rd("pwa/in-app-external-guide.tsx")).not.toMatch(/bg-primary\/10 text-primary /);
    expect(rd("pwa/pwa-install-guide-content.tsx")).not.toMatch(/bg-primary\/10 text-primary /);
    expect(rd("views/detail/trades/stock-trades-view.tsx")).toContain("bg-primary/10 text-indigo-700 dark:text-primary font-semibold");
    expect(rd("header-menu/menu-styles.ts")).toContain("bg-primary/15 text-indigo-700 dark:bg-brand/15 dark:text-indigo-300");
  });
  it("sonner.tsx 변경 없음(오프셋 로직 미추가)", () => {
    expect(readFileSync(path.join(process.cwd(), "src/components/ui/sonner.tsx"), "utf8")).not.toContain("fab-resync-done");
  });
  it("badgeText 다크는 indigo-300", () => {
    expect(theme).toContain('badgeText: "text-indigo-700 dark:text-indigo-300"');
  });
});
