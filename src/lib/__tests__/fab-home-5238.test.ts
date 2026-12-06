// 5.238 2단계 — 자산 업데이트 첫 화면 구조(정적 소스 단언) + GA '자산 업데이트 열기'
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PARAM_VALUES, featureTitleOf } from "@/lib/analytics/ga";

const fab = readFileSync(path.join(__dirname, "../../app/(main)/_components/layout/floating/floating-add-button.tsx"), "utf8");

describe("첫 화면 구조", () => {
  it("허브 단계·행 연필·직행 분기·옛 캡션 삭제", () => {
    expect(fab).not.toMatch(/step === "hub"|setStep\("hub"\)|"hub" \|/);
    expect(fab).not.toContain("directList");
    expect(fab).not.toContain("fab-hub-");
    expect(fab).not.toContain("Pencil");
    expect(fab).not.toContain("탭으로 이동");
    expect(fab).not.toContain("잔고 그대로 · 거래 기록 안 남음");
    expect(fab).not.toContain("fab-holdings-caption");
    expect(fab).not.toContain("handleActionEdit");
  });
  it("제목 '자산 업데이트', 2depth 순서 알림 → 보유 목록 → 자산 추가 접힘(5.240 #521)", () => {
    expect(fab).toContain('if (step !== "select-method") return "자산 업데이트"');
    const order = ['data-testid="fab-resync-notice"', 'data-testid="asset-update-list"', 'data-testid="asset-update-add-toggle"', 'data-testid="fab-resync-done"'].map((k) => fab.indexOf(k));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
  it("행 testid·고정 순서 모듈·오래됨 속성·상태 메타", () => {
    expect(fab).toMatch(/asset-row-\$\{/);
    expect(fab).toContain("data-stale=");
    expect(fab).toContain("buildUpdateRows(");
    expect(fab).toContain("missingAddTypes(");
    for (const c of ["font-bold text-orange-700", "dark:text-orange-400"]) expect(fab).toContain(c);
  });
  it("부동산·실물 행: 1건이면 기존 trigger-edit 이벤트, 2건 이상이면 상세 탭 이동", () => {
    expect(fab).toContain("trigger-edit-real-estate");
    expect(fab).toContain("trigger-edit-physical");
    expect(fab).toMatch(/list\.length === 1/);
    expect(fab).toMatch(/navigate\(\{ type: "detail", tab: /);
  });
  it("열릴 때 GA 1회(이어서 맞추기 복귀 재열림은 세지 않음), 자산 데이터 파라미터 0", () => {
    expect(fab.match(/asset_update_open/g)).toHaveLength(1);
    expect(fab).toMatch(/track\("feature_use", \{ category: "asset_update_open" \}\)/);
    const open = fab.slice(fab.indexOf("const openSheet"), fab.indexOf("const restoreSheetFocus"));
    expect(open).toContain("asset_update_open");
  });
  it("저장 키·서버 호출 추가 0", () => {
    expect(fab).not.toMatch(/localStorage|STORAGE_KEYS|fetch\(/);
  });
});

describe("GA 자산 업데이트 열기", () => {
  it("category 값 등록 + title", () => {
    expect((PARAM_VALUES.category as readonly string[]).includes("asset_update_open")).toBe(true);
    expect(featureTitleOf("feature_use", { category: "asset_update_open" }, "home")).toBe("자산 업데이트 열기");
  });
});
