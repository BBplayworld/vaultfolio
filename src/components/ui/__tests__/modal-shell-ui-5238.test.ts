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

describe("재검수 수정 — 스크롤 여지 감지·토스트 가림", () => {
  it("useScrollMore는 Portal 마운트 후에도 붙도록 콜백 ref + state element를 쓴다(useEffect([]) + ref.current 금지)", () => {
    const src = read("components/ui/modal-shell.tsx");
    expect(src).toMatch(/useState<HTMLDivElement \| null>\(null\)/);
    expect(src).toMatch(/ref=\{setBody\}/);
    expect(src).not.toMatch(/useRef<HTMLDivElement>/);
  });
  it("모바일에서 모달 푸터가 있으면 토스트를 푸터 위로 올린다(푸터 가림 0, 전역 기본값은 불변)", () => {
    const css = read("app/globals.css");
    expect(css).toMatch(/body:has\(\[data-slot="modal-footer"\]\)[\s\S]{0,200}--mobile-offset-bottom/);
    expect(css).toContain("var(--sa-bottom, env(safe-area-inset-bottom))");
    expect(read("components/ui/sonner.tsx")).toContain('mobileOffset={{ bottom: "12px" }}');
  });
});

describe("qa D1 — 포커스 칸이 sticky 푸터 뒤에 가려지지 않는다", () => {
  it("본문 scroll-padding-bottom = 푸터 높이(12+40+max(12, 인셋))", () => {
    expect(MODAL_SHELL.body).toContain("has-[[data-slot=modal-footer]]:scroll-pb-[calc(64px+max(12px,var(--sa-bottom,env(safe-area-inset-bottom))))]");
  });
});
