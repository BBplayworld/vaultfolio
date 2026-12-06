// 5.242 #525 흐름 통일 ③ — 입력 폼·holdings-resync 박스 제거(클래스·래퍼만), 업로드 행 7곳 공용
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const FORMS = path.resolve(__dirname, "../../app/(main)/_components/forms");
const files: string[] = [];
const walk = (d: string) => { for (const n of readdirSync(d)) { if (n === "__tests__") continue; const f = path.join(d, n); if (statSync(f).isDirectory()) walk(f); else if (f.endsWith(".tsx")) files.push(f); } };
walk(FORMS);
const rel = (f: string) => path.relative(FORMS, f);
// 예외: 목록 팝업 항목(ticker 검색 hover)·재연결 진입 버튼(relink-entry, 이번 감사 범위 밖)
const EXEMPT = new Set(["common/ticker-search-field.tsx", "asset-update/relink/relink-entry.tsx"]);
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
  it("입력 폼의 중복 경고는 amber 제목 텍스트 유지", () => {
    for (const f of ["asset-update/input/cash-tx-input.tsx", "asset-update/input/crypto-tx-input.tsx", "asset-update/input/loan-tx-input.tsx", "trade/trade-input.tsx"]) {
      expect(readFileSync(path.join(FORMS, f), "utf8"), f).toMatch(/text-amber-(600|700)/);
    }
  });
  it("대상 종목 선택은 brand ring 없이 중립 면", () => {
    expect(readFileSync(path.join(FORMS, "trade/stock-target-picker.tsx"), "utf8")).not.toContain("ring-brand");
  });
});
