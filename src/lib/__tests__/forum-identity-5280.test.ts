// 5.280 #616 — C218 복원 테스트 6종 + 사용자 자산 데이터 전송 0 소스 단언(A1·A8)
/* eslint-disable security/detect-non-literal-fs-filename -- 테스트가 저장소 소스 경로를 읽어 단언한다 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyImportedPayload, buildExportPayload, clearAssetData, getAssetData, saveAssetData } from "../asset/asset-storage";
import { clearForumIdentity, ensureIdentity, readIdentity } from "../forum/story/identity";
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
  it("ensureIdentity는 identity 모듈과 쓰기 액션(story-data) 두 곳뿐 — 읽기·화면 진입은 키를 만들지 않는다", () => {
    const src = path.resolve(__dirname, "../../");
    const hits = walk(src).filter((f) => /\.(ts|tsx)$/.test(f) && /ensureIdentity\(/.test(readFileSync(f, "utf8")));
    expect(hits.map((f) => path.relative(src, f).replaceAll("\\", "/")).sort()).toEqual(["app/(main)/_components/views/detail/story/story-data.tsx", "lib/forum/story/identity.ts"]);
  });
});

describe("A7 홈·상세 요청 증가 0", () => {
  it("story-feed·story-write를 호출하는 코드가 story 모듈 밖(화면·훅)에 이야기 화면 외 0이다", () => {
    const src = path.resolve(__dirname, "../../");
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === "__tests__" || e.name === "api" ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]));
    const hits = walk(src).filter((f) => /\.(ts|tsx)$/.test(f) && /forum\/story-feed|forum\/story-write|fetchStoryFeed|postWrite\(/.test(readFileSync(f, "utf8"))).map((f) => path.relative(src, f).replaceAll("\\", "/")).sort();
    // 호출은 클라이언트 모듈과 이야기 화면 훅(진입할 때만)뿐 — 홈·상세·주식 진입 코드에는 없다
    expect(hits).toEqual(["app/(main)/_components/views/detail/story/story-data.tsx", "lib/forum/story/client.ts"]);
  });
});

describe("사용자 자산 데이터 전송 0 소스 단언(A1)", () => {
  const dir = path.resolve(__dirname, "../forum/story");
  const files = ["client.ts", "request.ts", "service.ts", "sign.ts", "identity.ts", "store.ts", "project.ts", "attach.ts", "bucket.ts", "portfolio.ts", "trend.ts", "compose-ai.ts", "voice-check.ts", "nick.ts", "predict-rules.ts", "text.ts", "l3.ts", "ai.ts", "ai-prompt.ts", "llm.ts", "constants.ts", "types.ts"];
  // 정적 import 그래프 — 서버·전송 모듈에서 시작해 자산 저장소·동기화·공유·X-Ray 계산·자산 컨텍스트에 도달하지 않는다
  const importsOf = (f: string): string[] => [...readFileSync(f, "utf8").matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
  const resolveImport = (from: string, spec: string): string | null => {
    const root = path.resolve(__dirname, "../../");
    const base = spec.startsWith("@/") ? path.join(root, spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null;
    if (!base) return null;
    for (const c of [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")]) { try { readFileSync(c); return c; } catch { /* next */ } }
    return null;
  };
  it("import 그래프에 asset-storage·useAssetData·cloud-sync(sync-client)·share-crypto·stock-xray·asset-data-context 0", () => {
    const seen = new Set<string>();
    const stack = files.map((f) => path.join(dir, f));
    while (stack.length) {
      const f = stack.pop() as string;
      if (seen.has(f)) continue;
      seen.add(f);
      for (const spec of importsOf(f)) {
        expect(spec, `${path.basename(f)} → ${spec}`).not.toMatch(/asset-storage|asset-data-context|use-asset-data|sync-client|share-crypto|stock-xray|stock-labels|physical-assets|useAssetData/);
        const r = resolveImport(f, spec);
        if (r && !r.includes("node_modules")) stack.push(r);
      }
    }
    expect(seen.size).toBeGreaterThan(files.length);
  });
  it("client는 credentials omit·식별 헤더 0·document.cookie 0", () => {
    const c = readFileSync(path.join(dir, "client.ts"), "utf8");
    expect(c).toContain('credentials: "omit"');
    expect(c).not.toMatch(/credentials:\s*"include"|document\.cookie|x-device|x-sync|authorization|client_id/i);
    expect(c.match(/headers:\s*\{[^}]*\}/g)).toEqual(['headers: { "content-type": "application/json" }']);
  });
  it("write·feed 라우트가 쿠키·헤더 식별값을 읽거나 쓰지 않는다", () => {
    for (const r of ["story-write", "story-feed"]) {
      const s = readFileSync(path.resolve(__dirname, `../../app/api/forum/${r}/route.ts`), "utf8");
      expect(s, r).not.toMatch(/cookies\(|set-cookie|headers\.get\("cookie|getClientIp|x-sync|x-device/i);
    }
  });
  it("글 body 키 집합이 고정이다(자산 필드·계좌·수량 0)", async () => {
    const { buildPost } = await import("../forum/story/client");
    const b = await buildPost("AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=", { topic: "dividend", body: "궁금해요" }, 1);
    expect(Object.keys(b).sort()).toEqual(["action", "body", "pub", "sig", "threadId", "topic", "ts", "v"]);
    const r = readFileSync(path.join(dir, "request.ts"), "utf8") + readFileSync(path.join(dir, "attach.ts"), "utf8");
    expect(r).not.toMatch(/quantity|avgPrice|balance|amount|holding[^s]|shares|accountKey|account/i);
  });
  it("구간화 함수는 비율만 받고 원래 값을 돌려주지 않는다(소스 단언)", () => {
    const s = readFileSync(path.join(dir, "bucket.ts"), "utf8");
    expect(s).toMatch(/export function bucketize5\(entries: \{ key: string; ratio: number \}\[\]/);
  });
});
