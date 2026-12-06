// 5.238 1단계 — 입력·가져오기 창 공용 셸(ModalShell): 규격 상수·푸터 마크업·소비처 소스 단언 (node 환경, jsdom 없음)
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ModalFooter, MODAL_SHELL } from "../modal-shell";

const root = path.join(__dirname, "../../../");
const read = (p: string) => readFileSync(path.join(root, p), "utf8");
const F = "app/(main)/_components/forms/";

const INPUT_DIALOGS = [
  "asset-update/input/stock-input.tsx",
  "asset-update/input/crypto-input.tsx",
  "asset-update/input/real-estate-input.tsx",
  "asset-update/input/physical-input.tsx",
  "asset-update/input/cash-input.tsx",
  "asset-update/input/loan-input.tsx",
  "trade/trade-input.tsx",
  "asset-update/input/crypto-tx-input.tsx",
  "asset-update/input/cash-tx-input.tsx",
  "asset-update/input/loan-tx-input.tsx",
];

describe("ModalShell 규격(spec 4절)", () => {
  it("높이 dvh 상한·머리 고정·본문만 스크롤·푸터 고정, dialog.tsx 기본값은 불변", () => {
    expect(MODAL_SHELL.content).toContain("max-h-[calc(100dvh-48px)]");
    expect(MODAL_SHELL.content).toContain("sm:max-h-[90dvh]");
    expect(MODAL_SHELL.content).toContain("flex-col");
    expect(MODAL_SHELL.content).toContain("overflow-hidden");
    expect(MODAL_SHELL.content).toContain("p-0");
    expect(MODAL_SHELL.body).toContain("min-h-0 flex-1 overflow-y-auto");
    expect(MODAL_SHELL.close).toContain("size-10");
    expect(read("components/ui/dialog.tsx")).not.toMatch(/dvh|sa-bottom/);
  });
  it("푸터: 하단 인셋 --sa-bottom 훅 + 버튼 40px, 저장(첫 자식)은 시각상 오른쪽 2배 폭", () => {
    expect(MODAL_SHELL.footer).toContain("pb-[max(12px,calc(var(--sa-bottom,env(safe-area-inset-bottom))+20px))]");
    expect(MODAL_SHELL.footer).toContain("[&>*]:h-10");
    expect(MODAL_SHELL.footer).toContain("flex-row-reverse");
    expect(MODAL_SHELL.footer).toContain("sticky bottom-0");
  });
  it("ModalFooter는 자식 DOM 순서(주요, 취소)를 그대로 둔다", () => {
    const html = renderToStaticMarkup(
      createElement(ModalFooter, null, createElement("button", { type: "submit" }, "저장"), createElement("button", { type: "button" }, "취소")),
    );
    expect(html.indexOf("저장")).toBeLessThan(html.indexOf("취소"));
    expect(html).toContain('data-slot="modal-footer"');
    expect(html).toContain('type="submit"');
  });
});

describe("입력 창 10종이 공용 셸을 쓴다", () => {
  for (const f of INPUT_DIALOGS) {
    it(f, () => {
      const src = read(F + f);
      expect(src).toMatch(/from "@\/components\/ui\/modal-shell"/);
      expect(src).toContain("<ModalShell");
      expect(src).not.toContain("<DialogContent");
      expect(src).not.toContain("<DialogFooter");
      expect(src).not.toMatch(/max-h-\[(85|90)vh\]/);
      expect(src).toMatch(/<Button[^>]*type="submit"/); // 저장 버튼 type=submit 유지(Enter 제출)
    });
  }
});

const IMPORT_DIALOGS = [
  "asset-update/screenshot/stock-screenshot-import.tsx",
  "asset-update/screenshot/crypto-screenshot-import.tsx",
  "asset-update/screenshot/cash-screenshot-import.tsx",
  "asset-update/screenshot/loan-screenshot-import.tsx",
  "trade/trade-screenshot-import.tsx",
  "trade/crypto-trade-screenshot-import.tsx",
];

describe("스크린샷 가져오기 창 6종이 공용 셸을 쓴다", () => {
  for (const f of IMPORT_DIALOGS) {
    it(f, () => {
      const src = read(F + f);
      expect(src).toMatch(/from "@\/components\/ui\/modal-shell"/);
      expect(src).toContain("<ModalShell");
      expect(src).toContain("<ModalFooter");
      expect(src).not.toContain("<DialogContent");
      expect(src).not.toContain("<DialogFooter");
      expect(src).not.toMatch(/max-h-\[(85|90)vh\]/);
    });
  }
  it("파싱 중 보호(바깥 클릭·Esc 차단) 핸들러가 그대로 남는다", () => {
    const src = read(F + IMPORT_DIALOGS[0]);
    expect(src).toContain("onEscapeKeyDown={(e) => e.preventDefault()}");
    expect(read(F + IMPORT_DIALOGS[1])).toContain("onPointerDownOutside={(e) => e.preventDefault()}");
  });
});
