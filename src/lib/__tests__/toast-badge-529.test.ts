import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// 5.244 #529 — 토스트 오프셋 규칙 3개(R4→R2→R1, 푸터 규칙 뒤)·다크 badgeText
const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
const theme = readFileSync(path.join(process.cwd(), "src/config/theme.ts"), "utf8");

describe("5.244 토스트 오프셋·배지", () => {
  const footer = css.indexOf('body:has([data-slot="modal-footer"]) [data-sonner-toaster]');
  const r4 = css.indexOf('body:has(.pwa-fab-container.fixed:not(.pointer-events-none)) [data-sonner-toaster]');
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
    expect(css).toContain("--mobile-offset-bottom: calc(145px) !important;");
    expect(css).toContain("--mobile-offset-bottom: calc(130px) !important;");
  });
  it("sonner.tsx 변경 없음(오프셋 로직 미추가)", () => {
    expect(readFileSync(path.join(process.cwd(), "src/components/ui/sonner.tsx"), "utf8")).not.toContain("fab-resync-done");
  });
  it("badgeText 다크는 indigo-300", () => {
    expect(theme).toContain('badgeText: "text-indigo-700 dark:text-indigo-300"');
  });
});
