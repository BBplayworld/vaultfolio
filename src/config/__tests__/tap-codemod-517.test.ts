// 5.238 #517 — 직접 쓴 active:scale-[0.96·0.98·0.99]를 .tap 등급으로 치환(잔존 0), 탭 가능 카드 G3·목록 행 G4
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(SRC, rel), "utf8");
const C = "app/(main)/_components/";

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) { if (n !== "__tests__" && n !== "node_modules") walk(p, out); }
    else if (/\.tsx?$/.test(n)) out.push(p);
  }
  return out;
}

describe("옛 누름 scale 잔존 0", () => {
  const files = walk(SRC).filter((f) => !f.endsWith("bottom-nav.tsx")); // 모바일 칸은 .nav-press(#516), PC 칸 active:scale-95는 diff 0
  it("active:scale-[0.96|0.98|0.99] 0줄", () => {
    const hits = files.filter((f) => /active:scale-\[0\.9[6-9]\]/.test(readFileSync(f, "utf8"))).map((f) => path.relative(SRC, f));
    expect(hits).toEqual([]);
  });
  it("group-active scale도 .94로 통일", () => {
    expect(read(C + "views/invest/invest-view.tsx")).not.toContain("group-active:scale-[0.96]");
  });
});

describe("카드 G3 · 행 G4", () => {
  it("KpiCard·ToolTile·홈 팁 박스 = tap tap-card", () => {
    for (const f of ["layout/ui/kpi-card.tsx", "layout/ui/tool-tile.tsx", "views/home/home-tip-box.tsx"]) expect(read(C + f), f).toContain("tap tap-card");
  });
  it("MENU_ROW(설정·더보기 행) = tap-row", () => {
    expect(read(C + "header-menu/menu-styles.ts")).toMatch(/MENU_ROW =\s*"[^"]*tap-row/);
  });
  it("floating-add-button: 모션 클래스만 교체(렌더 구조 불변)", () => {
    const s = read(C + "layout/floating/floating-add-button.tsx");
    expect(s).toContain("tap tap-btn");
  });
});
