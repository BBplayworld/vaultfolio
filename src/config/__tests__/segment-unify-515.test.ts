// 5.238 #515 — 세그먼트 컨트롤 다크 통일: SEGMENT_* 토큰 단일 출처, #513 레이어 한정 radiogroup CSS 흡수, 선택 ring 대비 ≥3:1
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as theme from "../theme";

const SRC = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(SRC, rel), "utf8");
const C = "app/(main)/_components/";

const T = theme as unknown as Record<string, string>;

describe("SEGMENT_* 토큰", () => {
  it("theme.ts가 트랙·선택 토큰을 export하고 신규 hex가 없다", () => {
    for (const k of ["SEGMENT_TRACK_DARK", "SEGMENT_ON_FILL_DARK", "SEGMENT_ON_DARK", "SEGMENT_TABS_ON_DARK"]) expect(typeof T[k]).toBe("string");
    for (const k of ["SEGMENT_TRACK_DARK", "SEGMENT_ON_DARK"]) expect(T[k]).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
  // #516: 선택 칸 = C안(foreground 10% 면 + 언더라인, ring 없음)으로 교체 — 대비·모션은 segment-c-516.test.ts
  it("트랙 = foreground 4% + ring 10%", () => {
    expect(T.SEGMENT_TRACK_DARK).toContain("dark:bg-foreground/[0.04]");
    expect(T.SEGMENT_TRACK_DARK).toContain("rgb(255_255_255/.10)");
  });
});

describe("사용처 배선·회색 선택 칸 0", () => {
  const files = [
    C + "layout/ui/inline-selector.tsx",
    C + "views/activity/asset-report-view.tsx",
    C + "layout/ui/prompt-preview-dialog.tsx",
    C + "views/activity/grow-pick-panel.tsx",
    "components/ui/tabs.tsx",
  ];
  it("세그먼트 사용 5개 파일이 SEGMENT 토큰을 쓴다", () => {
    for (const f of files) expect(read(f), f).toContain("SEGMENT_");
  });
  it("다크 회색 선택 칸(foreground/15·ring-foreground/50·muted/40·muted/50 트랙)이 세그먼트 파일에 없다", () => {
    for (const f of files) {
      const s = read(f);
      expect(s, f).not.toContain("dark:bg-foreground/15");
      expect(s, f).not.toContain("ring-foreground/50");
      expect(s, f).not.toMatch(/dark:bg-muted\/(40|50)/);
    }
  });
  it("globals.css에 [role=radiogroup] 레이어 한정 규칙 0", () => {
    expect(read("app/globals.css")).not.toContain("[role=radiogroup]");
  });
  it("GrowKindTabs 선택 칸 다크 = SEGMENT_ON_FILL_DARK (링 없음)", () => {
    expect(read(C + "views/activity/grow-pick-panel.tsx")).toContain("SEGMENT_ON_FILL_DARK");
  });
});
