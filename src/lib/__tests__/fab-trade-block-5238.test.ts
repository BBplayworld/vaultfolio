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
  it("매수·매도 2depth: 행 4개(주식·코인·현금·대출), 보유 무관 항상(5.240 #521)", () => {
    expect(fab).toContain('data-testid="asset-update-trade-list"');
    expect(fab).toMatch(/trade-row-\$\{type\}/);
    for (const l of ["주식 매수·매도", "코인 매수·매도", "현금 입출금", "대출 상환·추가"]) expect(fab).toContain(`"${l}"`);
  });
  it("행 4개는 기존 거래 dispatch 함수를 재사용한다(한 곳에서 정의)", () => {
    expect(fab.match(/dispatchAddTrade/g)?.length).toBeLessThanOrEqual(2); // import + 매핑 1곳
    expect(fab).toMatch(/const startTrade = /);
    expect(fab.match(/startTrade\(/g)!.length).toBeGreaterThanOrEqual(1);
  });
  it("행 히트 40px 이상", () => {
    expect(fab).toMatch(/trade-row-[\s\S]{0,300}ROW_BASE/);
    expect(fab).toContain("min-h-[52px]");
  });
  it("머리 고정·본문만 스크롤·dvh 상한·닫기 X 40px(모바일)·하단 인셋 훅", () => {
    expect(fab).toContain("max-h-[calc(100dvh-48px)]");
    expect(fab).toContain('data-testid="fab-sheet-body"');
    expect(fab).toMatch(/min-h-0 flex-1 overflow-y-auto/);
    expect(fab).toContain("pb-[max(16px,var(--sa-bottom,env(safe-area-inset-bottom)))]");
    expect(fab).toMatch(/SheetClose[\s\S]{0,200}size-10/);
    expect(fab).not.toMatch(/max-h-\[80vh\]/);
  });
  it("저장 키 미사용", () => {
    expect(fab).not.toMatch(/localStorage|STORAGE_KEYS/);
  });
});
