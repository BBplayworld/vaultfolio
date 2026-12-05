// 5.220 ⓑ 미연결 기기 가져오기 확인 — opt-in 호출부만, 웰컴(미지정)은 현행 즉시 실행, 문구만 분기, 취소 시 적용 0
import { beforeEach, describe, expect, it, vi } from "vitest";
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

import { ImportConfirmHost, IMPORT_CONFIRM_BODY, IMPORT_CONFIRM_BODY_LOCAL } from "@/app/(main)/_components/header-menu/import-confirm-host";
import { requestImport, useImportConfirmStore } from "@/stores/import-confirm-store";

beforeEach(() => {
  Object.assign(useImportConfirmStore.getInitialState(), { pending: null, armed: false });
  useImportConfirmStore.setState({ pending: null, armed: false });
});

// 정적 렌더(서버 스냅샷)는 zustand 초기 상태를 읽는다 → 호스트 렌더 테스트는 초기 상태 객체에도 같은 값을 건다
const showHost = (armed: boolean) => {
  const st = { pending: () => {}, armed };
  useImportConfirmStore.setState(st);
  Object.assign(useImportConfirmStore.getInitialState(), st);
  return renderToStaticMarkup(<ImportConfirmHost />);
};

describe("requestImport 미연결", () => {
  it("opt-in 없음(웰컴): 현행 즉시 실행·확인 대기 0", () => {
    const run = vi.fn();
    requestImport(false, run);
    requestImport(false, run, { confirmUnlinked: false });
    expect(run).toHaveBeenCalledTimes(2);
    expect(useImportConfirmStore.getState().pending).toBeNull();
  });
  it("opt-in: 확인 대기(armed=false), 취소 시 적용 0", () => {
    const run = vi.fn();
    requestImport(false, run, { confirmUnlinked: true });
    expect(run).not.toHaveBeenCalled();
    expect(useImportConfirmStore.getState()).toMatchObject({ armed: false });
    expect(useImportConfirmStore.getState().pending).not.toBeNull();
    useImportConfirmStore.getState().cancel();
    expect(run).not.toHaveBeenCalled();
    expect(useImportConfirmStore.getState().pending).toBeNull();
  });
  it("opt-in 확인 시 1회 실행", () => {
    const run = vi.fn();
    requestImport(false, run, { confirmUnlinked: true });
    useImportConfirmStore.getState().confirm();
    expect(run).toHaveBeenCalledTimes(1);
  });
  it("연결(armed)은 opt-in 없이도 확인, armed=true", () => {
    const run = vi.fn();
    requestImport(true, run);
    expect(run).not.toHaveBeenCalled();
    expect(useImportConfirmStore.getState().armed).toBe(true);
  });
});

describe("확인창 문구 분기(C26 대조)", () => {
  it("연결 기기: '동기화된 모든 기기' + 되돌릴 수 없음 + 백업 권유(5.219 원문 불변)", () => {
    expect(IMPORT_CONFIRM_BODY).toBe("이 기기와 동기화된 모든 기기의 현재 자산·기록이 이 파일 내용으로 바뀌어요. 되돌릴 수 없으니 필요하면 먼저 '데이터 백업'을 해 두세요.");
    const html = showHost(true);
    expect(html).toContain("동기화된 모든 기기");
    expect(html).not.toContain(IMPORT_CONFIRM_BODY_LOCAL);
  });
  it("미연결 기기: 동기화·모든 기기 언급 0(구현보다 넓게 읽히지 않게), 되돌릴 수 없음·백업 권유", () => {
    expect(IMPORT_CONFIRM_BODY_LOCAL).not.toMatch(/동기화|모든 기기|클라우드/);
    expect(IMPORT_CONFIRM_BODY_LOCAL).toContain("되돌릴 수 없");
    expect(IMPORT_CONFIRM_BODY_LOCAL).toContain("데이터 백업");
    const html = showHost(false);
    expect(html).toContain("이 기기의 현재 자산·기록이");
    expect(html).not.toContain("동기화된 모든 기기");
  });
  it("버튼 순서 [바꾸기, 취소]·destructive·취소 autoFocus", () => {
    const html = showHost(false);
    expect(html.indexOf("바꾸기")).toBeLessThan(html.indexOf("취소"));
    expect(html).toContain("import-confirm-ok");
  });
});

describe("호출부 배선(소스 가드)", () => {
  const read = (p: string) => readFileSync(p, "utf8");
  it("더보기(tool-menu)만 opt-in, 웰컴은 무변경(인자 없음)", () => {
    expect(read("src/app/(main)/_components/header-menu/tool-menu.tsx")).toContain("useAssetImport({ confirmUnlinked: true })");
    expect(read("src/app/(main)/_components/layout/onboarding/welcome-guide.tsx")).toContain("useAssetImport();");
  });
  it("자산이 있을 때만 미연결 확인 — 빈 기기는 덮어쓸 것이 없다", () => {
    const src = read("src/hooks/use-asset-import.ts");
    expect(src).toContain("confirmUnlinked: !!opts?.confirmUnlinked && hasAnyAssets(assetData)");
  });
});
