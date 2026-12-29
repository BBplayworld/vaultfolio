// 5.280 — 라우트: 이름공간 격리(preview pv / 운영 team audit / public u)·데드맨·L3·읽기 영향 0
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildPost } from "../client";
import { memStorage, seedOf, tid } from "./helpers";

type Cfg = { audience: "team" | "public"; on: boolean; until: string | null; auditUntil: string | null };
const FUTURE = new Date(Date.now() + 86_400_000 * 3).toISOString().replace("Z", "+00:00").replace(/\.\d+/, "");
const PAST = "2020-01-01T00:00:00+09:00";
let st: ReturnType<typeof memStorage>;
let label = "none";
let classifyThrows = false;
let classifyCalls = 0;

async function load(cfg: Cfg, vercelEnv: string | undefined) {
  vi.resetModules();
  vi.stubEnv("VERCEL_ENV", vercelEnv ?? "");
  if (!vercelEnv) vi.stubEnv("VERCEL_ENV", "");
  vi.doMock("@/config/forum-ops", () => ({
    FORUM_AUDIENCE: cfg.audience, FORUM_AUDIT_UNTIL: cfg.auditUntil, FORUM_WRITE_ON: cfg.on, FORUM_WRITE_UNTIL: cfg.until,
    FORUM_WRITE_RESUME_AFTER: null, FORUM_HIDDEN_POST_IDS: [], FORUM_RESTORED_POST_IDS: [], FORUM_AI_ON: true,
  }));
  vi.doMock("@/lib/cache-storage", () => ({ getCacheStorage: () => st }));
  vi.doMock("@/lib/forum/story/runtime", () => ({
    getStoryRuntime: () => ({
      classify: async () => { classifyCalls += 1; if (classifyThrows) throw new Error("429"); return label; },
      draft: null,
      reserve: async () => true,
    }),
  }));
  return { write: await import("@/app/api/forum/story-write/route"), feed: await import("@/app/api/forum/story-feed/route") };
}
async function req(path: string, n: number, body?: string) {
  const b = JSON.stringify(await buildPost(seedOf(n), { topic: "dividend", body: body ?? "배당 소식이 궁금해요" }, Date.now(), tid(n)));
  return new Request(`https://x.test${path}`, { method: "POST", body: b, headers: { "content-length": String(b.length), "content-type": "application/json" } });
}
const keys = () => [...st.data.keys()];

beforeEach(() => { st = memStorage(); label = "none"; classifyThrows = false; classifyCalls = 0; });
afterEach(() => { vi.unstubAllEnvs(); vi.doUnmock("@/config/forum-ops"); vi.doUnmock("@/lib/cache-storage"); vi.doUnmock("@/lib/forum/story/runtime"); });

const OPEN: Cfg = { audience: "team", on: true, until: FUTURE, auditUntil: FUTURE };

describe("preview 샌드박스(forum:pv:*)", () => {
  it("글이 pv에만 저장되고 u·audit 키는 0", async () => {
    const { write } = await load(OPEN, "preview");
    const res = await write.POST(await req("/api/forum/story-write", 1));
    expect(res.status).toBe(200);
    expect(keys().every((k) => k.startsWith("forum:pv:"))).toBe(true);
    expect(keys().some((k) => k.startsWith("forum:u:") || k.startsWith("forum:audit:"))).toBe(false);
  });
  it("L3: 라벨 거절 400 l3-reject·저장 0, 오류는 503 l3-error·저장 0", async () => {
    const { write } = await load(OPEN, "preview");
    label = "advice";
    const r1 = await write.POST(await req("/api/forum/story-write", 2));
    expect(r1.status).toBe(400);
    expect((await r1.json()).code).toBe("l3-reject");
    classifyThrows = true;
    const r2 = await write.POST(await req("/api/forum/story-write", 3));
    expect(r2.status).toBe(503);
    expect((await r2.json()).code).toBe("l3-error");
    expect(keys().some((k) => k.endsWith(":feed"))).toBe(false);
  });
  it("L3 결과를 날짜별 카운터로 센다(거절·오류 따로)", async () => {
    const { write } = await load(OPEN, "preview");
    label = "advice"; await write.POST(await req("/api/forum/story-write", 4));
    classifyThrows = true; await write.POST(await req("/api/forum/story-write", 5));
    const c = [...st.counters.keys()].filter((k) => k.includes(":l3:"));
    expect(c.some((k) => k.endsWith(":labelReject"))).toBe(true);
    expect(c.some((k) => k.endsWith(":error"))).toBe(true);
  });
});

describe("L3는 사전 검사 뒤", () => {
  it("중복 글은 Gemini 호출 없이 409", async () => {
    const { write } = await load(OPEN, "preview");
    expect((await write.POST(await req("/api/forum/story-write", 1))).status).toBe(200);
    expect(classifyCalls).toBe(1);
    const r = await write.POST(await req("/api/forum/story-write", 1));
    expect(r.status).toBe(409);
    expect(classifyCalls).toBe(1);
  });
});

describe("운영 audience=team", () => {
  it("일반 요청은 write-off 503이고 저장소를 건드리지 않는다", async () => {
    const { write } = await load(OPEN, "production");
    const res = await write.POST(await req("/api/forum/story-write", 1));
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe("write-off");
    expect(keys()).toEqual([]);
    expect(st.counters.size).toBe(0);
  });
  it("audit=1은 forum:audit:*에만 쓰고 forum:u:*는 0", async () => {
    const { write } = await load(OPEN, "production");
    const res = await write.POST(await req("/api/forum/story-write?audit=1", 1));
    expect(res.status).toBe(200);
    expect(keys().every((k) => k.startsWith("forum:audit:"))).toBe(true);
  });
  it("audit 기한이 없거나 지났으면 404", async () => {
    for (const auditUntil of [null, PAST]) {
      const { write } = await load({ ...OPEN, auditUntil }, "production");
      expect((await write.POST(await req("/api/forum/story-write?audit=1", 1))).status).toBe(404);
    }
  });
  it("공개 feed는 {paused:true}만, audit feed는 격리 공간 내용", async () => {
    const { write, feed } = await load(OPEN, "production");
    await write.POST(await req("/api/forum/story-write?audit=1", 1));
    const pub = await feed.GET(new Request("https://x.test/api/forum/story-feed"));
    expect(await pub.json()).toEqual({ paused: true, writeOn: false, priority: false, posts: [] });
    const aud = await feed.GET(new Request("https://x.test/api/forum/story-feed?audit=1"));
    expect((await aud.json()).posts).toHaveLength(1);
    expect(aud.headers.get("cache-control")).toContain("no-store");
  });
});

describe("운영 audience=public", () => {
  it("일반 요청은 u 이름공간, audit 요청은 404(오픈 뒤 차단)", async () => {
    const { write } = await load({ ...OPEN, audience: "public", auditUntil: null }, "production");
    expect((await write.POST(await req("/api/forum/story-write", 1))).status).toBe(200);
    expect(keys().every((k) => k.startsWith("forum:u:"))).toBe(true);
    expect((await write.POST(await req("/api/forum/story-write?audit=1", 2))).status).toBe(404);
  });
});

describe("데드맨·스위치", () => {
  it("기한 경과·누락 → deadman 503, 읽기는 200", async () => {
    for (const until of [PAST, null]) {
      const { write, feed } = await load({ ...OPEN, until, audience: "public" }, "production");
      const res = await write.POST(await req("/api/forum/story-write", 1));
      expect(res.status).toBe(503);
      expect((await res.json()).code).toBe("deadman");
      expect((await feed.GET(new Request("https://x.test/api/forum/story-feed"))).status).toBe(200);
    }
  });
  it("WRITE_ON=false가 기한 안에서도 우선(write-off)", async () => {
    const { write } = await load({ ...OPEN, on: false, audience: "public" }, "production");
    expect((await (await write.POST(await req("/api/forum/story-write", 1))).json()).code).toBe("write-off");
  });
  it("본문 길이 헤더 없음 411·3KB 초과 413", async () => {
    const { write } = await load(OPEN, "preview");
    expect((await write.POST(new Request("https://x.test/api/forum/story-write", { method: "POST", body: "{}" }))).status).toBe(411);
    expect((await write.POST(new Request("https://x.test/api/forum/story-write", { method: "POST", body: "x", headers: { "content-length": "4096" } }))).status).toBe(413);
  });
});

describe("story-feed", () => {
  it("질의가 있으면 400(audit=1 단독만 예외), 정상 응답 헤더 s-maxage=60·쿠키 0", async () => {
    const { feed } = await load({ ...OPEN, audience: "public" }, "production");
    expect((await feed.GET(new Request("https://x.test/api/forum/story-feed?ticker=005930"))).status).toBe(400);
    expect((await feed.GET(new Request("https://x.test/api/forum/story-feed?audit=1&x=1"))).status).toBe(400);
    const ok = await feed.GET(new Request("https://x.test/api/forum/story-feed"));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toContain("s-maxage=60");
    expect(ok.headers.get("set-cookie")).toBeNull();
    expect(await ok.json()).toEqual({ paused: false, writeOn: true, priority: false, posts: [] });
  });
});
