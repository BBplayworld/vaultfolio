// 5.240 #521 — 자산 업데이트 D안: 1depth 큰 선택 2개 → 2depth(보유 자산군만 + '+ 자산 추가' 접힘 / 매수·매도 4행), 재진입 메모리
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getLastDepth, rememberDepth, rowMetaText, buildUpdateRows } from "../asset/update-sheet";
import * as theme from "../../config/theme";

const fab = readFileSync(path.join(__dirname, "../../app/(main)/_components/layout/floating/floating-add-button.tsx"), "utf8");
const T = theme as unknown as Record<string, string>;

describe("재진입 메모리(모듈 변수, 저장 0)", () => {
  it("2depth만 기억하고 1depth로 돌아가면 지운다", () => {
    expect(getLastDepth()).toBeNull();
    rememberDepth("trade");
    expect(getLastDepth()).toBe("trade");
    rememberDepth("update");
    expect(getLastDepth()).toBe("update");
    rememberDepth("home");
    expect(getLastDepth()).toBeNull();
  });
  it("행 메타는 '맞춤' 접미를 뗀다", () => {
    const now = Date.parse("2026-12-06T03:00:00Z");
    const rows = buildUpdateRows({ stock: 1, crypto: 0, cash: 0, loan: 0, realEstate: 1, physical: 0 }, () => new Date(now - 3 * 86400000).toISOString(), now);
    expect(rowMetaText(rows[0])).toBe("3일 전");
    expect(rowMetaText(rows[1])).toBeNull();
  });
});

describe("D안 구조", () => {
  it("1depth 큰 선택 2개 + 2depth 목록 testid", () => {
    for (const id of ["asset-update-list", "asset-update-trade-list", "asset-update-add-toggle", "asset-update-back"]) expect(fab).toContain(id);
    expect(fab).toContain("asset-update-menu-${id}");
    expect(fab).toMatch(/trade-row-\$\{/);
    expect(fab).toMatch(/asset-row-\$\{/);
    expect(fab).toContain('id: "yearly"');
    expect(fab).toContain('data-held="false"');
  });
  it("옛 testid·문구·환율 줄 제거", () => {
    for (const s of ["trade-chip-", "asset-update-trade-block", "add-chip-", "asset-update-fx", "fxLine(", "지금 잔고로 맞추기", "이 기기에서 맞춘 날 기준", "손익·세금에 반영돼요", "평가액 고치기", 'data-testid="stale-tag"', "asset-update-add\""]) expect(fab).not.toContain(s);
  });
  it("뒤로 버튼 히트 40 이상·접근 이름, 하단 인셋·머리 고정 유지(#509), 파란 줄 없음", () => {
    expect(fab).toMatch(/asset-update-back[\s\S]{0,300}size-10/);
    expect(fab).toMatch(/aria-label="뒤로"/);
    expect(fab).toContain("max-h-[calc(100dvh-48px)]");
    expect(fab).toContain("pb-[max(16px,calc(var(--sa-bottom,env(safe-area-inset-bottom))+24px))]");
    expect(fab).not.toMatch(/SegmentUnderline|seg-ul/);
  });
  it("재진입: 열 때 마지막 2depth, 저장 후 복귀·이어서는 update, 저장 키 0", () => {
    expect(fab).toContain("getLastDepth()");
    expect(fab).toContain("rememberDepth(");
    expect(fab).toMatch(/setStep\("update"\)[\s\S]{0,80}setResumeNotice\(category\)/);
    expect(fab).not.toMatch(/localStorage|sessionStorage|STORAGE_KEYS/);
  });
  it("보유 0개면 자산 추가가 펼친 상태, 거래 dispatch 재사용", () => {
    expect(fab).toMatch(/rows\.length === 0/);
    expect(fab).toMatch(/const startTrade = /);
  });
  it("라이트 타일 토큰(신규 hex 0)", () => {
    expect(T.LAYER_TILE_LIGHT).toContain("var(--tile)");
    expect(T.LAYER_TILE_LIGHT).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    expect(fab).toContain("LAYER_TILE_LIGHT");
  });
});
