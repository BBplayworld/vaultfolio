// 5.242 #525 흐름 통일 ② — 업로드 행(공용 1개)·보안 안내 상시·pill/박스 제거·알림 줄
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const F = path.resolve(__dirname, "../../app/(main)/_components/");
const r = (rel: string) => readFileSync(path.join(F, rel), "utf8");
const ASSET = ["stock", "crypto", "cash", "loan"].map((n) => `forms/asset-update/screenshot/${n}-screenshot-import.tsx`);
const TRADE = ["forms/trade/trade-screenshot-import.tsx", "forms/trade/crypto-trade-screenshot-import.tsx"];

describe("업로드 행 공용 컴포넌트 1개", () => {
  const comp = r("forms/common/screenshot-upload-row.tsx");
  it("컴포넌트: 한 줄 행(min-h-16·위아래 헤어라인·tap-row), 점선·틴트 없음, disabled 시 opacity-50", () => {
    expect(comp).toContain("export function ScreenshotUploadRow");
    expect(comp).toMatch(/min-h-16[^"]*border-y border-border\/40/);
    expect(comp).toContain("tap-row");
    expect(comp).not.toMatch(/border-dashed|bg-primary\/5/);
    expect(comp).toContain("opacity-50");
  });
  it("6곳 모두 사용, 점선·인디고 틴트 영역 0", () => {
    for (const f of [...ASSET, ...TRADE]) {
      const s = r(f);
      expect(s, f).toContain("<ScreenshotUploadRow");
      expect(s, f).not.toMatch(/border-dashed|bg-primary\/5|border-primary\/30/);
    }
  });
});

describe("안내·pill·경고 박스 제거(의미색 텍스트 유지)", () => {
  it("보안 안내는 박스 없이 상시 표시, 문구는 상수 그대로", () => {
    for (const f of ASSET) {
      const s = r(f);
      expect(s, f).toContain("{SCREENSHOT_UPLOAD_NOTICE}");
      expect(s, f).not.toMatch(/rounded-md bg-muted\/50 px-3 py-2 text-sm leading-relaxed/);
      expect(s, f).not.toMatch(/InfoHint[^\n]*SCREENSHOT_UPLOAD_NOTICE/);
    }
  });
  it("AI 인식 횟수 pill·한도 박스·경고 박스 0, ≤2회 destructive 텍스트 유지", () => {
    for (const f of ASSET) {
      const s = r(f);
      expect(s, f).not.toMatch(/<Badge variant=\{remaining|bg-secondary text-secondary-foreground|bg-destructive\/10 border|bg-amber-500\/10|bg-primary\/5/);
      expect(s, f).toMatch(/text-destructive/);
      expect(s, f).toContain("AlertTriangle");
    }
  });
  it("충돌 처리 카드(border-primary bg-primary/5) 대신 행", () => {
    for (const f of ASSET) expect(r(f), f).not.toMatch(/border-primary bg-primary\/5|rounded-lg border p-4/);
  });
  it("거래 가져오기 제목 앞 인디고 아이콘 0", () => {
    for (const f of TRADE) expect(r(f), f).not.toContain('<ImageUp className="size-5 text-primary"');
  });
});

describe("저장 후 복귀 알림 줄(fab-resync-notice) — 박스 0, ✓ brand + 텍스트", () => {
  const fab = r("layout/floating/floating-add-button.tsx");
  const i = fab.indexOf('data-testid="fab-resync-notice"');
  const blk = fab.slice(i - 200, i + 700);
  it("bg-muted 박스·rounded 없음, role=status 유지, text-sm font-medium", () => {
    expect(blk).toContain('role="status"');
    expect(blk).not.toMatch(/bg-muted|rounded-lg/);
    expect(blk).toContain("text-sm font-medium");
    expect(blk).toContain("text-brand");
  });
});
