// #383(5.186) 다크 팝업 안쪽 면 고도 — 틀(popover .275)보다 안쪽 면이 낮아지지 않게 고정한다.
// 라이트 클래스는 그대로 두고 dark: 변형만 덧붙였는지 소스 문자열로 확인한다(포털 대화상자는 정적 렌더가 안 됨).
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import path from "path";

const C = path.resolve(__dirname, "../../..");
const read = (rel: string) => readFileSync(path.join(C, rel), "utf8");

describe("#383 다크 팝업 안쪽 면", () => {
  it("프롬프트 대화상자 선택 칸 = InlineSelector 다크 규약, 라이트 면·글자색은 기존 값", () => {
    const s = read("layout/ui/prompt-preview-dialog.tsx");
    expect(s).toContain('"bg-background dark:bg-foreground/15 dark:ring-1 dark:ring-inset dark:ring-foreground/50 shadow-sm font-medium text-brand dark:text-foreground"');
    // 인라인 color 스타일은 dark 변형을 덮으므로 제거(라이트 색은 text-brand = #5b6fbf 동일)
    expect(s).not.toContain("color: MAIN_PALETTE[0]");
  });

  it("대화상자 안 행·박스는 라이트 bg-card 유지 + 다크 bg-muted(FAB 선례)", () => {
    const tool = read("header-menu/tool-menu.tsx");
    // 5.204 #427: 조작 면 → LAYER_ACTION_DARK(다크 foreground 알파)
    expect(tool.match(/rounded-xl bg-card shadow-xs hover:bg-accent \$\{LAYER_ACTION_DARK\}/g)?.length).toBe(4);
    // 더보기 페이지 행(대화상자 밖)은 대상 아님
    expect(tool).toContain('rounded-xl bg-card shadow-xs">');
    const sync = read("functions/cloud-sync/cloud-sync-menu-entry.tsx");
    expect(sync.match(/dark:bg-muted shadow-xs/g)?.length).toBe(3);
    expect(sync).toContain("LAYER_ACTION_DARK");
    expect(read("forms/trade/guards/delete-rollback-dialog.tsx")).toContain("rounded-lg bg-card dark:bg-muted shadow-xs p-3");
  });

  it("스크린샷 미리보기 선택 행 6파일 = 다크 bg-muted(해제 행보다 위)", () => {
    for (const f of ["cash", "crypto", "loan"]) {
      expect(read(`forms/asset-update/screenshot/${f}-screenshot-import.tsx`)).toContain('item.selected ? "bg-card dark:bg-muted border-border"');
    }
    expect(read("forms/asset-update/screenshot/stock-screenshot-import.tsx")).toContain('"bg-card dark:bg-muted border-primary/20 shadow-sm"');
    for (const f of ["trade-screenshot-import.tsx", "crypto-trade-screenshot-import.tsx"]) {
      expect(read(`forms/trade/${f}`)).toContain('active ? "bg-card dark:bg-muted cursor-pointer"');
    }
  });
});
