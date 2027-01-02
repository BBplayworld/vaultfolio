// 5.280 — 라우트: 이름공간 격리(preview pv / 운영 team audit / public u)·데드맨·L3·읽기 영향 0
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// 정기 글 재료 — 한은 RSS 대신 테스트 소식(재료가 없으면 글을 쓰지 않는다)
vi.mock("../topics", async (orig) => ({ ...(await orig<typeof import("../topics")>()), bokTopics: async () => (await import("./helpers")).topicSource() }));
import { buildPost } from "../client";
import { memStorage, okVoice, seedOf, tid } from "./helpers";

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
  it("본문 길이 헤더 없음 411·4KB 초과 413", async () => {
    const { write } = await load(OPEN, "preview");
    expect((await write.POST(new Request("https://x.test/api/forum/story-write", { method: "POST", body: "{}" }))).status).toBe(411);
    expect((await write.POST(new Request("https://x.test/api/forum/story-write", { method: "POST", body: "x", headers: { "content-length": "8192" } }))).status).toBe(413);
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
  it("after=1(전송 직후 재읽기)은 캐시 없이, 분당 60회를 넘으면 429", async () => {
    const { feed } = await load({ ...OPEN, audience: "public" }, "production");
    vi.useFakeTimers({ toFake: ["Date"] });
    const read = () => feed.GET(new Request("https://x.test/api/forum/story-feed?after=1"));
    const first = await read();
    expect([first.status, first.headers.get("cache-control")]).toEqual([200, "private, no-store"]);
    for (let i = 1; i < 60; i++) await read();
    expect((await read()).status).toBe(429);
    expect((await feed.GET(new Request("https://x.test/api/forum/story-feed?after=2"))).status).toBe(400);
    vi.useRealTimers();
  });
});

describe("preview 전용 수동 실행(story-run)", () => {
  // 구성·유형 난수를 고정해 결정적으로(글 수가 난수에 따라 2~3으로 흔들리던 flaky 제거)
  beforeEach(() => { let a = 20261231; vi.spyOn(Math, "random").mockImplementation(() => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }); });
  afterEach(() => { vi.restoreAllMocks(); });
  const GOOD = { issue: "여러 회사를 묶은 상품에서 분배금을 어떻게 볼지가 쟁점이에요", pros: ["여러 회사의 배당이 모여 들어온다는 점을 안정감으로 보는 쪽이 있어요", "개별 회사 소식에 덜 흔들린다는 점을 중요하게 보는 쪽이 있어요"], cons: ["회사마다 사정이 달라 분배금이 해마다 들쭉날쭉하다고 보는 쪽이 있어요", "운용 보수가 분배금을 조금씩 줄인다는 점을 짚는 쪽이 있어요"], question: "묶음 상품의 분배금은 회사 배당과 어떻게 다르게 보시나요?" };
  async function loadRun(env: string, draft: unknown) {
    vi.resetModules();
    vi.stubEnv("VERCEL_ENV", env);
    vi.doMock("@/config/forum-ops", () => ({ FORUM_AUDIENCE: "public", FORUM_AUDIT_UNTIL: null, FORUM_WRITE_ON: true, FORUM_WRITE_UNTIL: FUTURE, FORUM_WRITE_RESUME_AFTER: null, FORUM_HIDDEN_POST_IDS: [], FORUM_RESTORED_POST_IDS: [], FORUM_AI_ON: true }));
    vi.doMock("@/lib/cache-storage", () => ({ getCacheStorage: () => st }));
    vi.doMock("@/lib/forum/story/runtime", () => ({ getStoryRuntime: () => ({ classify: null, draft, reserve: async () => true }) }));
    return (await import("@/app/api/forum/story-run/route")).POST;
  }
  const call = (POST: (r: Request) => Promise<Response>) => POST(new Request("https://x.test/api/forum/story-run", { method: "POST" }));
  it("production·development(미설정)에서는 404이고 저장소·카운터를 건드리지 않는다", async () => {
    for (const env of ["production", ""]) {
      const POST = await loadRun(env, async () => GOOD);
      expect((await call(POST)).status).toBe(404);
    }
    expect(keys()).toEqual([]);
    expect(st.counters.size).toBe(0);
  });
  it("preview: forum:pv에만 쓰고(u·audit 0) 건수만 응답, 영업일 무시, 시간당 6회 초과는 429(일 10회)", async () => {
    const POST = await loadRun("preview", async (k: string, i: unknown) => (k === "voice" || k === "postjudge" || k === "topics" ? okVoice(i) : GOOD));
    const r = await call(POST);
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j.ok).toBe(true);
    expect(j.posts).toBe(2);
    expect(Object.keys(j).sort()).toEqual(["discardDetail", "discarded", "discards", "first", "geminiDailyLimit", "llmCalls", "ms", "ok", "posts", "summaries", "trend"]);
    expect(keys().length).toBeGreaterThan(0);
    expect(keys().every((k) => k.startsWith("forum:pv:"))).toBe(true);
    for (let i = 0; i < 5; i++) await call(POST);
    expect((await call(POST)).status).toBe(429);
  }, 20_000); // 로컬 0.3초 — CI 첫 동적 import(resetModules 후 전체 그래프) 콜드 스타트가 느려 5초를 넘긴 사례(run.ts 호출 횟수와 무관)
  it("preview regen=1: pv의 AI 정기 글만 지우고 다시 만든다(사람 글 유지), 별도 일 한도", async () => {
    const POST = await loadRun("preview", async (k: string, i: unknown) => (k === "voice" || k === "postjudge" || k === "topics" ? okVoice(i) : GOOD));
    const H = { "x-real-ip": "10.9.9.9" }; // 분당 L1 가드는 IP별 — 앞 테스트와 분리
    const run = (q = "") => POST(new Request(`https://x.test/api/forum/story-run${q}`, { method: "POST", headers: H }));
    const regen = () => run("?regen=1");
    expect((await run()).status).toBe(200);
    const again = await run();
    expect((await again.json()).posts).toBe(0); // 같은 날 두 번째는 0
    const r = await regen();
    expect(r.status).toBe(200);
    expect((await r.json()).posts).toBe(2);
    expect(keys().every((k) => k.startsWith("forum:pv:"))).toBe(true);
    expect(st.counters.get("rl:forum:pv:manual:d:" + new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10))).toBe(2); // regen은 일반 일 한도와 별도
  }, 20_000);
  it("preview reset=1: pv의 글·댓글·종합 전부(사람 글 포함)를 지우고 AI 글을 다시 만든다, 일 한도, 운영은 404", async () => {
    const POST = await loadRun("preview", async (k: string, i: unknown) => (k === "voice" || k === "postjudge" || k === "topics" ? okVoice(i) : GOOD));
    const H = { "x-real-ip": "10.8.8.8" };
    const run = (q = "") => POST(new Request(`https://x.test/api/forum/story-run${q}`, { method: "POST", headers: H }));
    expect((await run()).status).toBe(200);
    const { mutateSnapshot } = await import("../store");
    await mutateSnapshot(st, "pv", Date.now(), (snap) => {
      snap.posts.push({ id: "human-1", h: "abc", topic: "dividend", body: "사람 글", at: Date.now(), st: "shown" } as never);
      snap.comments.push({ id: "c-1", pid: "human-1", h: "abc", body: "댓글", at: Date.now(), st: "shown" } as never);
    });
    const day = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
    for (const k of ["post", "comment", "follow"]) { st.counters.set(`rl:forum:pv:${k}:${day}`, 9); st.counters.set(`rl:forum:u:${k}:${day}`, 9); }
    const r = await run("?reset=1");
    expect(r.status).toBe(200);
    for (const k of ["post", "comment", "follow"]) expect([st.counters.get(`rl:forum:pv:${k}:${day}`), st.counters.get(`rl:forum:u:${k}:${day}`)]).toEqual([0, 9]); // pv만 비운다
    expect((await r.json()).posts).toBe(2);
    const { readSnapshot } = await import("../store");
    const snap = await readSnapshot(st, "pv");
    expect(snap.posts.some((p) => p.id === "human-1")).toBe(false);
    expect(snap.comments.some((c) => c.id === "c-1")).toBe(false);
    expect(snap.posts.every((p) => p.h === "ai")).toBe(true);
    expect(keys().every((k) => k.startsWith("forum:pv:"))).toBe(true);
  });
  it("reset=1은 운영·미설정 환경에서 404(저장 0)", async () => {
    for (const env of ["production", ""]) {
      const POST = await loadRun(env, async () => GOOD);
      expect((await POST(new Request("https://x.test/api/forum/story-run?reset=1", { method: "POST" }))).status).toBe(404);
    }
    expect(keys()).toEqual([]);
  });
  it("preview에서도 production 가드(run.ts)는 그대로 — runStoryAfterPush는 운영·cron 비밀 없이는 skipped", async () => {
    vi.resetModules();
    vi.stubEnv("VERCEL_ENV", "preview");
    const { runStoryAfterPush } = await import("@/lib/forum/story/run");
    expect((await runStoryAfterPush(new Request("https://x.test/"), Date.now())).status).toBe("skipped");
  });
});

describe("preview 읽기 틱(수동 호출 0)", () => {
  it("story-feed 읽기 뒤 틱: pv에 그 회차 정기 글 생성, 10분 안 두 번째는 0, 운영 이름공간 키 0", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.doMock("@/lib/cache-storage", () => ({ getCacheStorage: () => Object.assign(st, { getGeminiDailyCount: async () => 0 }), GEMINI_SERVER_DAILY_LIMIT: 1500 }));
    vi.doMock("@/lib/forum/story/runtime", () => ({ getStoryRuntime: () => ({ classify: null, draft: async (k: string, i: unknown) => (k === "voice" || k === "postjudge" || k === "topics" ? okVoice(i) : {}), reserve: async () => true }) }));
    vi.resetModules();
    const { runStoryTick } = await import("@/lib/forum/story/run");
    const { readSnapshot } = await import("@/lib/forum/story/store");
    vi.stubGlobal("fetch", async () => { throw new Error("no network"); });
    await runStoryTick(new Request("https://x.test/api/forum/story-feed"), "pv", Date.now());
    const n = (await readSnapshot(st, "pv")).posts.filter((p) => p.h === "ai").length;
    expect(n).toBeGreaterThan(0);
    await runStoryTick(new Request("https://x.test/api/forum/story-feed"), "pv", Date.now());
    expect((await readSnapshot(st, "pv")).posts.length).toBe(n);
    expect(keys().every((k) => k.startsWith("forum:pv:"))).toBe(true);
    vi.unstubAllGlobals();
  }, 20_000);
});

describe("거절 응답 — 걸린 문장 위치만", () => {
  it("L3 거절: code·why·at(문장 번호와 이유)만, 본문 반환·저장 0", async () => {
    const { write } = await load(OPEN, "preview");
    label = "price";
    const res = await write.POST(await req("/api/forum/story-write", 1, "2027년은 크게 달라지겠죠?"));
    expect(await res.json()).toEqual({ ok: false, code: "l3-reject", why: "predict", at: [{ i: 0, why: "predict" }] });
    expect(keys().some((k) => k === "forum:pv:feed")).toBe(false);
  });
});
