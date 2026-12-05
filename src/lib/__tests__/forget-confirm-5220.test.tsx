// 5.220 ⓒ '이 기기 연결 끊기' 확인 — armed·locked → 확인창 → 취소 시 forget 0, 확인 시 1회
// (jsdom 없음: 컴포넌트 요소 트리를 걸어 onClick·onOpenChange를 직접 호출 + 소스 배선 가드)
import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";

vi.mock("@/components/ui/alert-dialog", () => {
  const Pass = ({ children, className }: { children?: React.ReactNode; className?: string }) => <div className={className}>{children}</div>;
  const Btn = ({ children, className, ...p }: { children?: React.ReactNode; className?: string }) => <button className={className} {...p}>{children}</button>;
  return {
    AlertDialog: Pass, AlertDialogContent: Pass, AlertDialogHeader: Pass, AlertDialogFooter: Pass,
    AlertDialogTitle: Pass, AlertDialogDescription: Pass, AlertDialogAction: Btn, AlertDialogCancel: Btn,
  };
});

import { ForgetConfirmDialog, FORGET_CONFIRM_BODY, FORGET_CONFIRM_TITLE } from "@/app/(main)/_components/functions/cloud-sync/forget-confirm-dialog";

type El = React.ReactElement<{ children?: React.ReactNode; "data-testid"?: string; onClick?: () => void; onOpenChange?: (o: boolean) => void }>;
function find(node: React.ReactNode, testid: string): El | null {
  if (!React.isValidElement(node)) return null;
  const el = node as El;
  if (el.props["data-testid"] === testid) return el;
  for (const c of React.Children.toArray(el.props.children)) { const r = find(c, testid); if (r) return r; }
  return null;
}

// armed/locked 진입점의 동작을 같은 연결(열기 → 취소/확인 → forget)로 모사
function setup() {
  const forget = vi.fn();
  let open = false;
  const setOpen = (v: boolean) => { open = v; };
  const tree = () => ForgetConfirmDialog({ open, onOpenChange: setOpen, onConfirm: () => { setOpen(false); forget(); } });
  return { forget, setOpen, tree, isOpen: () => open };
}

describe("ForgetConfirmDialog", () => {
  it("연결 끊기 버튼 누름 = 확인창만 연다(forget 0)", () => {
    const t = setup();
    t.setOpen(true); // 진입점 버튼의 onClick
    expect(t.forget).not.toHaveBeenCalled();
    expect(t.isOpen()).toBe(true);
  });
  it("취소 버튼·바깥 닫기 → forget 0", () => {
    const t = setup();
    t.setOpen(true);
    const root = t.tree() as El;
    root.props.onOpenChange!(false); // Esc·바깥·취소(AlertDialogCancel이 onOpenChange(false) 호출)
    expect(t.isOpen()).toBe(false);
    expect(t.forget).not.toHaveBeenCalled();
  });
  it("연결 끊기 확인 → forget 1회", () => {
    const t = setup();
    t.setOpen(true);
    find(t.tree(), "forget-confirm-ok")!.props.onClick!();
    expect(t.forget).toHaveBeenCalledTimes(1);
    expect(t.isOpen()).toBe(false);
  });
  it("버튼 순서 [연결 끊기, 취소], destructive variant 클래스(직접 색 클래스 0)", () => {
    const html = renderToStaticMarkup(<ForgetConfirmDialog open onOpenChange={() => {}} onConfirm={() => {}} />);
    expect(html.indexOf("연결 끊기")).toBeLessThan(html.indexOf("취소"));
    expect(html).toContain("h-10");
    const src = readFileSync("src/app/(main)/_components/functions/cloud-sync/forget-confirm-dialog.tsx", "utf8");
    expect(src).toContain('buttonVariants({ variant: "destructive", size: "lg" })');
    expect(src).not.toContain("bg-destructive");
  });
});

describe("문구(C26 대조)", () => {
  it("로컬 자산·클라우드 데이터·다른 기기 유지 + 재연결 조건, 구현보다 넓은 표현(모든 기기·삭제) 0", () => {
    expect(FORGET_CONFIRM_TITLE).toBe("이 기기 연결을 끊을까요?");
    for (const w of ["이 기기의 자산", "클라우드에 있는 데이터는 그대로", "다른 기기의 동기화도 유지", "동기화 링크와 금고 암호"]) expect(FORGET_CONFIRM_BODY).toContain(w);
    expect(FORGET_CONFIRM_BODY).not.toMatch(/모든 기기|영구|삭제돼요/);
  });
});

describe("진입점 배선(소스 가드)", () => {
  const src = readFileSync("src/app/(main)/_components/functions/cloud-sync/cloud-sync-menu-entry.tsx", "utf8");
  it("cs.forget을 버튼에서 직접 호출하지 않는다 — 확인창 onConfirm 경유 1곳", () => {
    expect(src).not.toContain("onClick={cs.forget}");
    expect(src.match(/cs\.forget\(\)/g)).toHaveLength(1);
    expect(src.match(/onClick=\{\(\) => setConfirmForget\(true\)\}/g)).toHaveLength(2); // locked + armed
    expect(src).toContain("onConfirm={doForget}");
  });
});
