// 5.238 1단계 — FAB 시트: 하단 거래 푸터 삭제 + 목록 위 '매수·매도 기록' 칩 4개, 머리 고정·본문만 스크롤 (정적 소스 단언, node 환경)
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const fab = readFileSync(path.join(__dirname, "../../app/(main)/_components/layout/floating/floating-add-button.tsx"), "utf8");

describe("5.238 FAB 거래 블록", () => {
  it("하단 sticky 거래 푸터·거래 행(옛 testid)이 없다", () => {
    expect(fab).not.toContain("fab-holdings-trade-footer");
    expect(fab).not.toContain("fab-holdings-trade-row");
    expect(fab).not.toMatch(/sticky bottom-0/);
  });
  it("목록 위 블록: 제목·보조 문구·칩 4개(주식·코인·현금·대출), 보유 직행 목록(복귀 모드 제외)에서만", () => {
    expect(fab).toContain('data-testid="asset-update-trade-block"');
    expect(fab).toContain("매수·매도 기록");
    expect(fab).toContain("손익·세금에 반영돼요");
    expect(fab).toMatch(/trade-chip-\$\{type\}|trade-chip-/);
    for (const l of ["주식", "코인", "현금", "대출"]) expect(fab).toContain(`"${l}"`);
    expect(fab).toMatch(/directList && !resumeNotice && \(\s*<div[^>]*data-testid="asset-update-trade-block"/);
  });
  it("칩 4개는 기존 거래 단계 행과 같은 dispatch 함수를 재사용한다(한 곳에서 정의)", () => {
    expect(fab.match(/dispatchAddTrade/g)?.length).toBeLessThanOrEqual(2); // import + 매핑 1곳
    expect(fab).toMatch(/const startTrade = /);
    expect(fab.match(/startTrade\(/g)!.length).toBeGreaterThanOrEqual(2);
  });
  it("칩 히트 40px 이상", () => {
    expect(fab).toMatch(/trade-chip-[\s\S]{0,400}h-10/);
  });
  it("머리 고정·본문만 스크롤·dvh 상한·닫기 X 40px(모바일)·하단 인셋 훅", () => {
    expect(fab).toContain("max-h-[calc(100dvh-48px)]");
    expect(fab).toContain('data-testid="fab-sheet-body"');
    expect(fab).toMatch(/min-h-0 flex-1 overflow-y-auto/);
    expect(fab).toContain("pb-[max(16px,var(--sa-bottom,env(safe-area-inset-bottom)))]");
    expect(fab).toMatch(/SheetClose[\s\S]{0,200}size-10/);
    expect(fab).not.toMatch(/max-h-\[80vh\]/);
  });
  it("허브·행 문구·연필·dispatch·저장은 1단계 diff 0", () => {
    expect(fab).toContain("보유 현황 맞추기");
    expect(fab).toContain("잔고 그대로 · 거래 기록 안 남음");
    expect(fab).toContain("탭으로 이동"); // 연필 유지(2단계에서 삭제)
    expect(fab).not.toMatch(/localStorage|STORAGE_KEYS/);
  });
});
