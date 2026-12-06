// 5.242 #525 — 자산 업데이트 시트 아이콘 영역 정돈: 색 타일·박스 제거, 박스 없는 헤어라인 목록(설정형), 단색 라인 아이콘, 라벨 16px
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as theme from "../../config/theme";

const SRC = path.resolve(__dirname, "../..");
const fab = readFileSync(path.join(SRC, "app/(main)/_components/layout/floating/floating-add-button.tsx"), "utf8");
const body = fab.slice(fab.indexOf('{step === "home" && ('), fab.indexOf('{step === "select-method" && ('));

describe("색 타일·박스 제거", () => {
  it("타일 토큰·--tile·ASSET_TILE_COLOR 사용 0, 박스(bg-card shadow rounded-xl) 목록 0", () => {
    for (const k of ["LAYER_TILE", "ASSET_TILE_COLOR", "--tile"]) expect(fab).not.toContain(k);
    expect(body).not.toMatch(/bg-card|shadow-xs|rounded-xl|rounded-lg px-3|(^|[\s"`])p-1[\s"`]/);
  });
  it("타일 토큰은 사용처 0이라 theme에서 삭제", () => {
    const T = theme as unknown as Record<string, unknown>;
    for (const k of ["LAYER_TILE_LIGHT", "LAYER_TILE_DARK", "ASSET_TILE_COLOR"]) expect(T[k], k).toBeUndefined();
    const used: string[] = [];
    const walk = (d: string) => { for (const n of readdirSync(d)) { if (n === "node_modules") continue; const f = path.join(d, n); if (statSync(f).isDirectory()) walk(f); else if (/\.(tsx?|css)$/.test(f) && readFileSync(f, "utf8").match(/LAYER_TILE|ASSET_TILE_COLOR/) && !f.includes("__tests__")) used.push(f); } };
    walk(SRC);
    expect(used).toEqual([]);
  });
});

describe("설정형 목록", () => {
  it("행: 전폭 px-4·gap-4·라벨 16px·메타 13px·tap-row(면만), tap(scale) 토큰 없음, radius 없음", () => {
    expect(fab).toContain("min-h-[52px] w-full items-center gap-4 px-4");
    expect(body).toContain("text-base font-medium");
    expect(body).toContain("text-xs"); // 타입 스케일 토큰(모바일 앱 13px, type-scale-guard: 임의 px 금지)
    expect(body).not.toMatch(/(^|[\s"'`])tap(?=[\s"'`])/m);
    expect(body).toContain("ROW_BIG");
    expect(fab).toContain("tap-row");
  });
  it("행 사이 헤어라인은 라벨 시작선(52px) 안쪽에서 시작", () => {
    expect(fab).toContain("before:left-[52px]");
    expect(fab).toContain("before:right-4");
  });
  it("아이콘은 단색 muted 20px", () => {
    expect(fab).toContain('ROW_ICON = "size-5 shrink-0 text-muted-foreground"');
  });
  it("1depth: 큰 행 ≥64px, 제목 text-base semibold, 부제 유지(text-xs muted, 제목 아래 2px), 아이콘 foreground 24px", () => {
    expect(fab).toContain("min-h-16");
    expect(body).toContain("text-base font-semibold");
    expect(body).toContain("내 실제 자산으로 맞춰요");
    expect(body).toContain("사고판 내역을 남겨요");
    expect(body).toMatch(/mt-0\.5 block text-xs text-muted-foreground/);
    expect(body).toContain("size-6 shrink-0 text-foreground");
  });
  it("상태색 2개만: 30일 주황, 오늘 ✓ brand — 그 외 색 클래스 없음", () => {
    expect(body).toContain("text-orange-700 dark:text-orange-400");
    expect(body).toContain("text-brand");
    expect(body).not.toMatch(/text-(red|blue|yellow|sky|amber|\[#)/);
  });
  it("testId 보존", () => {
    for (const id of ["asset-update-list", "asset-update-trade-list", "asset-update-add-toggle", "asset-update-back", "fab-resync-notice", "fab-resync-done"]) expect(fab).toContain(id);
    expect(fab).toMatch(/asset-row-\$\{/);
    expect(fab).toMatch(/trade-row-\$\{/);
    expect(fab).toMatch(/asset-update-menu-\$\{/);
  });
});
