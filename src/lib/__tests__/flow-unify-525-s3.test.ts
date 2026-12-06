// 5.242 #525 흐름 통일 ③ — 입력 폼·holdings-resync 박스 제거(클래스·래퍼만), 업로드 행 7곳 공용
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const FORMS = path.resolve(__dirname, "../../app/(main)/_components/forms");
const files: string[] = [];
const walk = (d: string) => { for (const n of readdirSync(d)) { if (n === "__tests__") continue; const f = path.join(d, n); if (statSync(f).isDirectory()) walk(f); else if (f.endsWith(".tsx")) files.push(f); } };
walk(FORMS);
const rel = (f: string) => path.relative(FORMS, f);
// 예외: 목록 팝업 항목(ticker 검색 hover)
const EXEMPT = new Set(["common/ticker-search-field.tsx"]);
const BOX = /bg-muted\/(40|50|60|70)|LAYER_ACTION_DARK|bg-primary\/5|bg-amber-500\/(10|20)|bg-destructive\/(10|20)|border-dashed|border-primary\/30/;

describe("폼·가져오기 본문 박스·틴트 0", () => {
  it("forms 하위 tsx에 박스 패턴 없음(예외 2파일)", () => {
    const bad: string[] = [];
    for (const f of files) {
      if (EXEMPT.has(rel(f))) continue;
      readFileSync(f, "utf8").split("\n").forEach((l, i) => { if (!l.trim().startsWith("//") && BOX.test(l)) bad.push(`${rel(f)}:${i + 1}`); });
    }
    expect(bad).toEqual([]);
  });
});

describe("업로드 행 7곳 공용(holdings-resync 포함, testId 보존)", () => {
  it("공용 컴포넌트 사용처", () => {
    const users = files.filter((f) => readFileSync(f, "utf8").includes("<ScreenshotUploadRow")).map(rel).sort();
    expect(users).toHaveLength(7);
    expect(users).toContain("asset-update/screenshot/holdings-resync-dialog.tsx");
    expect(readFileSync(path.join(FORMS, "asset-update/screenshot/holdings-resync-dialog.tsx"), "utf8")).toContain('testId="resync-dropzone"');
  });
});

describe("의미색 안내는 아이콘 또는 의미색 제목 유지", () => {
  it("입력 폼의 중복 경고는 warningText 제목 텍스트 유지", () => {
    for (const f of ["asset-update/input/cash-tx-input.tsx", "asset-update/input/crypto-tx-input.tsx", "asset-update/input/loan-tx-input.tsx", "trade/trade-input.tsx"]) {
      expect(readFileSync(path.join(FORMS, f), "utf8"), f).toContain("ASSET_THEME.warningText");
    }
  });
  it("대상 종목 선택은 brand ring 없이 중립 면", () => {
    expect(readFileSync(path.join(FORMS, "trade/stock-target-picker.tsx"), "utf8")).not.toContain("ring-brand");
  });
});

describe("5.242 ui-review 수정", () => {
  const rd = (p: string) => readFileSync(path.join(process.cwd(), "src/app/(main)/_components/forms", p), "utf8");
  it("업로드 행 bleed prop과 resync 5", () => {
    const row = rd("common/screenshot-upload-row.tsx");
    expect(row).toMatch(/bleed\?: "3" \| "5"/);
    expect(row).toContain('"px-5" : "px-3"');
    expect(rd("asset-update/screenshot/holdings-resync-dialog.tsx")).toContain('bleed="5"');
  });
  it("실거래·주소검색·체크 행 박스 제거", () => {
    const re = rd("asset-update/input/real-estate-input.tsx");
    expect(re).not.toMatch(/rounded-lg border border-border dark:border-border\/60/);
    for (const p of ["trade/trade-screenshot-import.tsx", "trade/crypto-trade-screenshot-import.tsx"]) {
      const s = rd(p);
      expect(s).not.toContain("rounded-lg border p-3");
      expect(s).toContain("items-start gap-2 border-t border-border/40 py-3");
    }
    expect(rd("asset-update/relink/relink-entry.tsx")).not.toContain("bg-muted/40");
  });
  it("안내 문구는 text-xs(모바일앱 13px 토큰)", () => {
    expect(rd("common/screenshot-upload-row.tsx")).toContain("text-xs text-muted-foreground");
  });
});
