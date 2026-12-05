import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { deleteConfirmMessage } from "../delete-confirm";

describe("deleteConfirmMessage (#455)", () => {
  it("이름 포함 단일", () => {
    expect(deleteConfirmMessage("급여통장")).toBe("'급여통장' 삭제할까요?");
    expect(deleteConfirmMessage("2025년 순자산")).toBe("'2025년 순자산' 삭제할까요?");
  });
  it("묶음 N개", () => {
    expect(deleteConfirmMessage("비트코인", { count: 3 })).toBe("'비트코인' 3개 모두 삭제할까요?");
    expect(deleteConfirmMessage("비트코인", { count: 1 })).toBe("'비트코인' 삭제할까요?");
    expect(deleteConfirmMessage("비트코인", { count: 0 })).toBe("'비트코인' 삭제할까요?");
  });
  it("빈·공백 이름은 따옴표 빈 쌍 없이 폴백", () => {
    for (const n of ["", "   ", null, undefined]) {
      const m = deleteConfirmMessage(n);
      expect(m).toBe("이 항목 삭제할까요?");
      expect(m).not.toContain("''");
    }
    expect(deleteConfirmMessage("", { fallback: "이 실물 자산" })).toBe("이 실물 자산 삭제할까요?");
    expect(deleteConfirmMessage(" ", { count: 2 })).toBe("이 항목 2개 모두 삭제할까요?");
  });
  it("이름 앞뒤 공백 제거, 작은따옴표 포함 이름 안전", () => {
    expect(deleteConfirmMessage("  금 10돈 ")).toBe("'금 10돈' 삭제할까요?");
    expect(deleteConfirmMessage("a'b")).toBe("'a'b' 삭제할까요?");
  });
});

// 호출부 구조 고정: 옛 문구 제거·헬퍼 사용·삭제 호출 순서 유지(취소 시 delete 0)
const V = "src/app/(main)/_components/views/";
const files = ["detail/tabs/cash-tab.tsx", "detail/tabs/loan-tab.tsx", "detail/tabs/real-estate-tab.tsx", "detail/tabs/physical-tab.tsx", "detail/tabs/crypto-tab.tsx", "detail/tabs/stock-tab.tsx", "activity/net-asset-chart.tsx"];
describe("삭제 confirm 호출부", () => {
  for (const f of files) {
    it(f, () => {
      const s = readFileSync(V + f, "utf8");
      expect(s).not.toContain("정말 삭제하시겠습니까?");
      expect(s).not.toContain("이 실물 자산을 삭제할까요?");
      expect(s).toMatch(/confirm\(deleteConfirmMessage\(/);
    });
  }
  it("취소하면 delete 호출 전에 return/미실행", () => {
    const g = (f: string) => readFileSync(V + f, "utf8");
    expect(g("detail/tabs/cash-tab.tsx")).toMatch(/if \(confirm\(deleteConfirmMessage\(assetData\.cash\.find[^\n]*\{ deleteCash\(id\);/);
    expect(g("detail/tabs/loan-tab.tsx")).toMatch(/if \(confirm\(deleteConfirmMessage\(assetData\.loans\.find[^\n]*\{ deleteLoan\(id\);/);
    expect(g("detail/tabs/real-estate-tab.tsx")).toMatch(/if \(confirm\(deleteConfirmMessage\(assetData\.realEstate\.find[^\n]*\{ deleteRealEstate\(id\);/);
    expect(g("detail/tabs/physical-tab.tsx")).toMatch(/if \(!confirm\(deleteConfirmMessage\(item\.name[^\n]*return;\n\s*const isLast/);
    expect(g("detail/tabs/crypto-tab.tsx")).toMatch(/count: effectiveGroupItems\.length \}\)\)\) return;\n\s*if \(effectiveGroupItems\.length <= 1\)/);
    expect(g("detail/tabs/stock-tab.tsx")).toMatch(/count: effectiveGroupItems\.length \}\)\)\) return;\n\s*if \(effectiveGroupItems\.length === 1\)/);
  });
});
