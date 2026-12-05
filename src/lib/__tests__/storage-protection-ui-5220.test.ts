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

import { clearAllBackupHint } from "../delete-confirm";
describe("ⓔ 모든 데이터 삭제 전 백업 권유", () => {
  it("백업 이력 없음 + 미연결: '아직 백업하지 않았어요'로 강조", () => {
    expect(clearAllBackupHint({ lastBackupAt: null, synced: false })).toBe("아직 백업하지 않았어요. 삭제하기 전에 '데이터 백업'으로 파일을 저장해 두세요.");
  });
  it("백업 이력 있음·동기화 연결: 일반 권유(연결 기기에 '백업 안 함' 단정 0)", () => {
    const general = "필요하면 삭제하기 전에 '데이터 백업'으로 파일을 저장해 두세요.";
    expect(clearAllBackupHint({ lastBackupAt: "2026-12-01T00:00:00Z", synced: false })).toBe(general);
    expect(clearAllBackupHint({ lastBackupAt: null, synced: true })).toBe(general);
  });
  it("다이얼로그가 문장을 되돌릴 수 없음 문장 뒤·동기화 보존 문장 앞에 두고, 닫힘 상태에서는 읽지 않는다", () => {
    const i = settings.indexOf("이 작업은 되돌릴 수 없습니다.");
    const h = settings.indexOf("clearAllBackupHint(");
    const sync = settings.indexOf("동기화 데이터는 보존되어");
    expect(i).toBeLessThan(h);
    expect(h).toBeLessThan(sync);
    expect(settings).toContain("{showClearDialog && clearAllBackupHint(");
  });
});

import { APP_LOCK_ENABLE_DESC, APP_LOCK_FORGOT_HELP } from "../pwa/app-lock";
describe("ⓓ PIN 분실 안내·사전 경고(C26 대조)", () => {
  it("사전 경고: 잊으면 열 수 없음 · 사이트 데이터 삭제 · 백업 없으면 복구 불가 · 먼저 백업, 부정확한 '설치 시 PIN' 문장 제거", () => {
    for (const w of ["잊으면 앱을 열 수 없어요", "사이트 데이터를 지우면", "백업 파일이 없으면", "복구되지 않아요", "'데이터 백업'"]) expect(APP_LOCK_ENABLE_DESC).toContain(w);
    expect(settings).not.toContain("설치 시 사용했던 데이터 전송용 PIN");
    expect(settings).toContain("APP_LOCK_ENABLE_DESC");
  });
  it("잠금 화면: 3회 이상 오입력(failCount>=3) 블록에서만, 클라우드 복원 조건은 동기화 사용 기기로 한정", () => {
    for (const w of ["PIN을 잊으셨나요?", "백업 파일이 없으면", "동기화 링크와 금고 암호"]) expect(APP_LOCK_FORGOT_HELP).toContain(w);
    expect(APP_LOCK_FORGOT_HELP).not.toMatch(/모든 기기|영구/);
    const lock = readFileSync(`${MAIN}/pwa/pwa-lock-screen.tsx`, "utf8");
    const block = lock.slice(lock.indexOf("failCount >= 3 ?"), lock.indexOf(": failCount > 0 ?"));
    expect(block).toContain("APP_LOCK_FORGOT_HELP");
    expect(lock.match(/APP_LOCK_FORGOT_HELP/g)).toHaveLength(2); // import + 사용 1곳
  });
});
