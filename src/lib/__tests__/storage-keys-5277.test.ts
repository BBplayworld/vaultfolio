// 5.277 #616 — 로컬 저장 키 집합 diff 0(종목 이야기는 새 키를 만들지 않는다, 규칙 카드 닫힘은 feature_usage.dismissedTipIds 재사용)
import { describe, expect, it } from "vitest";
import { LEGACY_KEYS, STORAGE_KEYS } from "../local-storage";

describe("로컬 저장 키 집합(5.277 기준선)", () => {
  it("STORAGE_KEYS·LEGACY_KEYS에 forum 키가 없다", () => {
    expect(JSON.stringify([STORAGE_KEYS, LEGACY_KEYS])).not.toMatch(/forum/i);
  });
  it("키 집합 스냅샷 — 이 릴리스에서 추가·삭제 0", () => {
    expect(Object.values(STORAGE_KEYS).sort()).toMatchSnapshot();
  });
});
