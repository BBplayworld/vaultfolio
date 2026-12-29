// 5.279 #616 1-b A — C218 복원 테스트 6종 + 사용자 자산 데이터 전송 0 소스 단언(A1·A8)
/* eslint-disable security/detect-non-literal-fs-filename -- 테스트가 저장소 소스 경로를 읽어 단언한다 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyImportedPayload, buildExportPayload, clearAssetData, getAssetData, saveAssetData } from "../asset/asset-storage";
import { clearForumIdentity, ensureIdentity, readIdentity } from "../forum/human/identity";
import { STORAGE_KEYS } from "../local-storage";
import { cashItem, emptyData, g, memoryStorage } from "./physical-fixtures";

const K = STORAGE_KEYS.forumIdentity;
const snapshotOf = (s: Storage) => JSON.stringify(Object.keys(s).sort().map((k) => [k, s.getItem(k)]));

beforeEach(() => {
  g.window = Object.assign(globalThis, { dispatchEvent: () => true }) as never;
  g.localStorage = memoryStorage();
});
afterEach(() => { delete g.window; delete g.localStorage; });

describe("C218 ① 구버전(키 없음) → 신버전 diff 0", () => {
  it("읽기만 하면 키를 만들지 않는다", () => {
    saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1)] });
    const before = snapshotOf(g.localStorage!);
    expect(readIdentity()).toBeNull();
    getAssetData();
    expect(g.localStorage!.getItem(K)).toBeNull();
    expect(snapshotOf(g.localStorage!)).toBe(before);
  });
});

describe("C218 ② 키 있는 데이터 → 구버전 로직이 키를 지우지 않는다", () => {
  it("clearAssetData·가져오기가 forum_identity를 보존한다(점 구분 키)", () => {
    const id = ensureIdentity();
    saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1)] });
    clearAssetData();
    expect(readIdentity()).toEqual(id);
    applyImportedPayload({ assetData: { ...emptyData(), cash: [cashItem("n1", 2)], physicalAssets: [] } });
    expect(readIdentity()).toEqual(id);
    expect(K.includes("secretasset_")).toBe(false); // 접두 삭제 대상이 아니다
  });
});

describe("C218 ③ 손상 JSON", () => {
  it("앱은 정상, 읽기는 null, 다음 쓰기에서 새 키(손상 값은 읽기에서 지우지 않는다)", () => {
    g.localStorage!.setItem(K, "{깨짐");
    expect(readIdentity()).toBeNull();
    expect(g.localStorage!.getItem(K)).toBe("{깨짐");
    expect(() => getAssetData()).not.toThrow();
    const id = ensureIdentity();
    expect(readIdentity()).toEqual(id);
    g.localStorage!.setItem(K, JSON.stringify({ v: 1, seed: "짧음", createdAt: 1 }));
    expect(readIdentity()).toBeNull();
  });
});

describe("C218 ④ 내보내기·공유·동기화·보관에 forum 0", () => {
  it("내보내기 payload에 키·seed가 없다", () => {
    const id = ensureIdentity();
    saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1)] });
    const json = JSON.stringify(buildExportPayload());
    expect(json).not.toContain(id.seed);
    expect(json.toLowerCase()).not.toContain("forum");
  });
  it("백업·동기화·공유·보관 소스가 forumIdentity를 참조하지 않는다", () => {
    const root = path.resolve(__dirname, "..");
    for (const f of ["asset/asset-storage.ts", "asset/backup-status.ts", "cloud-sync/sync-client.ts", "asset/share-crypto.ts"]) {
      expect(readFileSync(path.join(root, f), "utf8").toLowerCase(), f).not.toMatch(/forum_identity|forumidentity/);
    }
  });
});

describe("C218 ⑤ 전체 삭제가 키를 제거", () => {
  it("clearForumIdentity", () => {
    ensureIdentity();
    clearForumIdentity();
    expect(g.localStorage!.getItem(K)).toBeNull();
  });
  it("settings-page의 전체 삭제 경로에서 1곳 호출", () => {
    const src = readFileSync(path.resolve(__dirname, "../../app/(main)/_components/header-menu/settings-page.tsx"), "utf8");
    expect(src.match(/clearForumIdentity\(\)/g)).toHaveLength(1);
  });
});

describe("C218 ⑥ 저장 키 집합 — 의도한 1키만 추가", () => {
  it("STORAGE_KEYS에 forumIdentity가 추가되고 점 구분이다", () => {
    expect(STORAGE_KEYS.forumIdentity).toBe("secretasset.forum_identity");
  });
});

describe("A8 키 생성 호출 경로 0", () => {
  const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === "__tests__" ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]));
  it("ensureIdentity를 부르는 곳이 identity 모듈 자신뿐이다(UI·훅에서 0)", () => {
    const src = path.resolve(__dirname, "../../");
    const hits = walk(src).filter((f) => /\.(ts|tsx)$/.test(f) && /ensureIdentity\(/.test(readFileSync(f, "utf8")));
    expect(hits.map((f) => path.relative(src, f))).toEqual(["lib/forum/human/identity.ts"]);
  });
});

describe("A7 홈·상세 요청 증가 0", () => {
  it("room-feed·write를 호출하는 코드가 human 모듈 밖(화면·훅)에 0이다", () => {
    const src = path.resolve(__dirname, "../../");
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === "__tests__" || e.name === "api" ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]));
    const hits = walk(src).filter((f) => /\.(ts|tsx)$/.test(f) && /forum\/room-feed|forum\/write|fetchRoomFeed|postWrite/.test(readFileSync(f, "utf8"))).map((f) => path.relative(src, f));
    expect(hits).toEqual(["lib/forum/human/client.ts"]);
  });
});

describe("사용자 자산 데이터 전송 0 소스 단언(A1)", () => {
  const dir = path.resolve(__dirname, "../forum/human");
  const files = ["client.ts", "request.ts", "service.ts", "sign.ts", "identity.ts", "store.ts", "project.ts"];
  it("쓰기 모듈이 자산 저장소·훅을 import하지 않는다", () => {
    for (const f of files) expect(readFileSync(path.join(dir, f), "utf8"), f).not.toMatch(/asset-storage|useAssetData|AssetData|physical-assets|stock-labels/);
  });
  it("client는 credentials omit·식별 헤더 0·document.cookie 0", () => {
    const c = readFileSync(path.join(dir, "client.ts"), "utf8");
    expect(c).toContain('credentials: "omit"');
    expect(c).not.toMatch(/credentials:\s*"include"|document\.cookie|x-device|x-sync|authorization|client_id/i);
    expect(c.match(/headers:\s*\{[^}]*\}/g)).toEqual(['headers: { "content-type": "application/json" }']);
  });
  it("write·room-feed 라우트가 쿠키·헤더 식별값을 읽거나 쓰지 않는다", () => {
    for (const r of ["write", "room-feed"]) {
      const s = readFileSync(path.resolve(__dirname, `../../app/api/forum/${r}/route.ts`), "utf8");
      expect(s, r).not.toMatch(/cookies\(|set-cookie|headers\.get\("cookie|getClientIp|x-sync|x-device/i);
    }
  });
  it("body 키 집합이 고정이다(자산 필드 0)", async () => {
    const { buildPostBody } = await import("../forum/human/client");
    const { keysFor } = await import("../forum/human/__tests__/helpers");
    const b = await buildPostBody(await keysFor(1), { ticker: "098120", stance: "pos", tags: ["earnings"], reasonIds: ["earnings:p1"], note: "궁금해요" }, 1);
    expect(Object.keys(b).sort()).toEqual(["action", "note", "pub", "reasonIds", "sig", "stance", "tags", "ticker", "ts"]);
  });
  it("보유 수량·금액 등 자산 키가 body 스키마에 없다", () => {
    const r = readFileSync(path.join(dir, "request.ts"), "utf8");
    expect(r).not.toMatch(/quantity|avgPrice|balance|amount|holding|shares/i);
  });
});
