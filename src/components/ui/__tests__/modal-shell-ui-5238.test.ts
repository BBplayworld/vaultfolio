// 5.238 ui-review FAIL 수정 — 푸터 바닥 밀착·스크롤 페이드·모바일 바닥 시트·PC 시트 닫기 이름·캡션 토큰 (정적 소스 단언)
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MODAL_SHELL } from "../modal-shell";

const root = path.join(__dirname, "../../../");
const read = (p: string) => readFileSync(path.join(root, p), "utf8");

describe("푸터가 창 바닥에 붙는다", () => {
  it("본문 하단 padding을 푸터가 있으면 0으로, 푸터 음수 하단 마진 없음(12px 틈 제거)", () => {
    expect(MODAL_SHELL.body).toContain("has-[[data-slot=modal-footer]]:pb-0");
    expect(MODAL_SHELL.footer).not.toMatch(/-mb-3/);
    expect(MODAL_SHELL.footer).toContain("sticky bottom-0");
  });
});

describe("본문 하단 h-7 스크롤 페이드", () => {
  it("푸터 위 h-7 그라데이션, pointer-events-none, 스크롤 여지 있을 때만", () => {
    expect(MODAL_SHELL.footer).toContain("before:h-7");
    expect(MODAL_SHELL.footer).toContain("before:pointer-events-none");
    expect(MODAL_SHELL.footer).toContain("before:from-background");
    expect(MODAL_SHELL.footer).toContain("before:opacity-0");
    expect(MODAL_SHELL.footer).toContain("group-data-[more=true]/body:before:opacity-100");
    expect(MODAL_SHELL.body).toContain("group/body");
    expect(read("components/ui/modal-shell.tsx")).toContain("data-more");
  });
});

describe("모바일은 바닥 시트(rounded-t-2xl), 데스크톱은 중앙 다이얼로그", () => {
  it("max-sm에서만 바닥 고정, dialog.tsx 기본값 불변", () => {
    expect(MODAL_SHELL.content).toContain("max-sm:bottom-0!");
    expect(MODAL_SHELL.content).toContain("max-sm:top-auto!");
    expect(MODAL_SHELL.content).toContain("max-sm:rounded-t-2xl");
    expect(MODAL_SHELL.content).toContain("max-sm:rounded-b-none");
    expect(MODAL_SHELL.content).toContain("max-sm:max-w-none!");
    expect(read("components/ui/dialog.tsx")).not.toContain("max-sm");
  });
});

describe("PC 시트 닫기 X·거래 블록 캡션", () => {
  it("sheet.tsx closeLabel 기본 Close 유지, FAB은 닫기", () => {
    expect(read("components/ui/sheet.tsx")).toMatch(/closeLabel = "Close"/);
    expect(read("app/(main)/_components/layout/floating/floating-add-button.tsx")).toContain('closeLabel="닫기"');
  });
});
