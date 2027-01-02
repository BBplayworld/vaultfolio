// 5.277 #616 — 로컬 저장 키 집합 기준선. 5.279(1-b A)에서 `secretasset.forum_identity` 1키만 의도적으로 추가(C218 ⑥).
import { describe, expect, it } from "vitest";
import { LEGACY_KEYS, STORAGE_KEYS } from "../local-storage";

describe("로컬 저장 키 집합(5.277 기준선 + 5.279·5.280 추가 키)", () => {
  it("forum 키는 STORAGE_KEYS의 forumIdentity 1개뿐이고 LEGACY_KEYS에는 없다", () => {
    const hits = Object.entries(STORAGE_KEYS).filter(([k, v]) => /forum/i.test(k) || /forum/i.test(v));
    expect(hits).toEqual([["forumIdentity", "secretasset.forum_identity"]]);
    expect(JSON.stringify(LEGACY_KEYS)).not.toMatch(/forum/i);
  });
  it("키 집합 스냅샷 — 이 릴리스에서 추가는 forumIdentity 1개", () => {
    expect(Object.values(STORAGE_KEYS).sort()).toMatchSnapshot();
  });
});
