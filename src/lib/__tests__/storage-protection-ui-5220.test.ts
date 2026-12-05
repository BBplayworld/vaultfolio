// 5.220 ⓕ 동기화 시작 창 배치·placeholder·히트 40px, 앱 잠금·삭제 다이얼로그 버튼 40px — 소스 가드(jsdom 없음)
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const MAIN = "src/app/(main)/_components";
const entry = readFileSync(`${MAIN}/functions/cloud-sync/cloud-sync-menu-entry.tsx`, "utf8");
const settings = readFileSync(`${MAIN}/header-menu/settings-page.tsx`, "utf8");
const noneBlock = entry.slice(entry.indexOf('cs.status === "none"'), entry.indexOf('cs.status === "locked"'));

describe("ⓕ 동기화 시작 창(none)", () => {
  it("금고 암호 입력·시작 버튼이 설명·4컷보다 위(첫 화면)", () => {
    const input = noneBlock.indexOf("<Input");
    const start = noneBlock.indexOf("동기화 시작\n");
    expect(input).toBeGreaterThan(-1);
    expect(input).toBeLessThan(start);
    expect(start).toBeLessThan(noneBlock.indexOf("<SyncSetupAnimation"));
    expect(start).toBeLessThan(noneBlock.indexOf("언제 어디서나"));
  });
  it("placeholder 축소(375·320에서 잘리지 않는 길이), 조건 문장·보안 문장 불변", () => {
    expect(noneBlock).toContain('placeholder="8~50자, 영문·숫자·특수문자"');
    expect(noneBlock).not.toContain("특수문자 포함 8~50자");
    expect(noneBlock).toContain("저장·전송되지 않습니다.");
    expect(noneBlock).toContain("8~50자, 영문 소문자 + 숫자 + 특수문자 필수 포함");
  });
  it("시작·기존 기기 연결 버튼 size=lg(40px), 시작=brand", () => {
    expect(noneBlock).toMatch(/variant="brand" size="lg" className="w-full" onClick=\{doEnable\}/);
    expect(noneBlock).toMatch(/variant="outline"\s+size="lg"/);
  });
});

describe("ⓕ 앱 잠금·삭제 다이얼로그 히트 40px", () => {
  it("앱 잠금 설정 완료(brand)·취소 size=lg", () => {
    expect(settings).toMatch(/variant="brand"\s+size="lg"\s+onClick=\{handleAuthSubmit\}/);
    expect(settings).toContain('<Button variant="secondary" size="lg" onClick={() => setShowAuthDialog(false)}>');
  });
  it("삭제 AlertDialog: [삭제, 취소] 순서, 삭제는 buttonVariants destructive+lg(직접 색 클래스 0), 취소 h-10", () => {
    const dlg = settings.slice(settings.indexOf("<AlertDialog open={showClearDialog}"), settings.indexOf("<Dialog open={showAuthDialog}"));
    expect(dlg.indexOf("삭제\n")).toBeLessThan(dlg.indexOf("취소"));
    expect(dlg).toContain('buttonVariants({ variant: "destructive", size: "lg" })');
    expect(dlg).toContain('<AlertDialogCancel className="h-10 px-6">');
    expect(dlg).not.toContain("bg-destructive");
  });
});
