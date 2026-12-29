// 5.277 #616 1-a — feed 클라이언트(1회 공유·5분 재요청·오류 보류·체험 예시)·API 라우트(헤더·preview fixture·끄기)·푸시 cron 격리(CEO D3)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fixtureFeed } from "../fixtures";
import { __resetFeedCache, FEED_TTL_MS, getFeedSnapshot, loadFeed, FEED_URL } from "../client";
import { K, savePost, type ForumStorage } from "../store";
import type { ForumPost } from "../types";

const mem = () => {
  const m = new Map<string, unknown>();
  const st: ForumStorage = {
    forumGet: async <T,>(k: string) => (m.has(k) ? (JSON.parse(JSON.stringify(m.get(k))) as T) : null),
    forumSet: async (k, v) => { m.set(k, v); },
    forumDel: async (k) => { m.delete(k); },
    acquireLock: async () => "t",
  };
  return { m, st };
};
const store = vi.hoisted(() => ({ cur: null as unknown }));
vi.mock("@/lib/cache-storage", () => ({ getCacheStorage: () => store.cur }));
vi.mock("@/lib/trial/trial-mode", () => ({ isTrialMode: () => trial.on }));
const trial = vi.hoisted(() => ({ on: false }));

describe("feed 클라이언트", () => {
  beforeEach(() => { __resetFeedCache(); trial.on = false; });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
  it("질의·body 없는 GET 1회, 이후 5분 안에는 재요청 0, 5분 뒤 다시", async () => {
    vi.useFakeTimers();
    const f = vi.fn(async () => ({ ok: true, json: async () => fixtureFeed("2026-12-30") }));
    vi.stubGlobal("fetch", f);
    await Promise.all([loadFeed(), loadFeed(), loadFeed()]); // 타일·블록·방이 동시에 요청해도 1회
    expect(f).toHaveBeenCalledTimes(1);
    expect(f).toHaveBeenCalledWith(FEED_URL, { method: "GET" });
    expect(FEED_URL).not.toContain("?");
    await loadFeed();
    expect(f).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(FEED_TTL_MS + 1);
    expect(getFeedSnapshot().status).toBe("loading");
    await loadFeed();
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("오류(HTTP·형식·네트워크)는 상태 6 error로 30초 보류", async () => {
    vi.useFakeTimers();
    const f = vi.fn(async () => ({ ok: false }));
    vi.stubGlobal("fetch", f);
    expect((await loadFeed()).status).toBe("error");
    expect(getFeedSnapshot().status).toBe("error");
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ nope: 1 }) })));
    __resetFeedCache();
    expect((await loadFeed()).status).toBe("error");
    vi.advanceTimersByTime(31_000);
    expect(getFeedSnapshot().status).toBe("loading");
  });
  it("체험은 fetch 없이 예시 글(오늘 KST로 치환, 같은 객체 재사용)", () => {
    trial.on = true;
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const a = getFeedSnapshot();
    expect(a.status).toBe("ready");
    expect(getFeedSnapshot()).toBe(a);
    if (a.status === "ready") expect(a.feed.today.every((p) => p.date === new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10))).toBe(true);
    expect(f).not.toHaveBeenCalled();
  });
});

describe("API 라우트", () => {
  const OLD = { ...process.env };
  beforeEach(() => { vi.resetModules(); process.env = { ...OLD }; const { st } = mem(); store.cur = st; });
  afterEach(() => { process.env = OLD; });
  const post = (): ForumPost => ({ v: 1, id: "2026-12-29-daon", persona: "daon", ticker: "005930", name: "삼성전자", date: "2026-12-29", angle: "a", issue: "i", pros: ["p", "p"], cons: ["c", "c"], question: "q?", model: "m", createdAt: 1 });

  it("feed: 캐시 헤더(s-maxage=60·SWR 60)·질의 무시·저장된 글 반환", async () => {
    await savePost(store.cur as ForumStorage, post());
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-30T03:00:00Z"));
    const { GET } = await import("@/app/api/forum/feed/route");
    const res = await GET();
    vi.useRealTimers();
    expect(res.headers.get("cache-control")).toBe("public, max-age=0, s-maxage=60, stale-while-revalidate=60");
    const body = await res.json();
    expect(body.paused).toBe(false);
    expect(body.today[0].id).toBe("2026-12-29-daon");
    expect(Object.keys(body.latest)).toEqual(["005930"]);
    // 요청에서 읽는 것은 URL 질의 유무뿐 — 헤더·IP·본문 0(질의가 있으면 400)
    expect((await GET(new Request("http://x/api/forum/feed?x=1"))).status).toBe(400);
    expect((await GET(new Request("http://x/api/forum/feed?"))).status).toBe(400);
    expect((await GET(new Request("http://x/api/forum/feed"))).status).toBe(200);
  });
  it("feed: env 꺼짐 → paused:true·빈 응답, 저장소를 읽지 않는다", async () => {
    process.env.FORUM_AI_ENABLED = "off";
    store.cur = new Proxy({}, { get() { throw new Error("읽으면 안 됨"); } });
    const { GET } = await import("@/app/api/forum/feed/route");
    expect(await (await GET()).json()).toEqual({ paused: true, today: [], latest: {} });
  });
  it("feed: 코드 상수 FORUM_AI_ON=false → paused:true·저장소 미조회, cron 라우트 생성 0(B안)", async () => {
    vi.doMock("@/config/forum-ops", () => ({ FORUM_AI_ON: false, FORUM_HIDDEN_POST_IDS: [], FORUM_AI_RESUME_AFTER: null }));
    store.cur = new Proxy({}, { get() { throw new Error("읽으면 안 됨"); } });
    const { GET } = await import("@/app/api/forum/feed/route");
    expect(await (await GET()).json()).toEqual({ paused: true, today: [], latest: {} });
    const { forumEnabled } = await import("../run");
    expect(forumEnabled()).toBe(false);
    process.env.VERCEL_ENV = "production"; process.env.CRON_SECRET = "s"; process.env.GEMINI_API_KEY = "k";
    store.cur = mem().st;
    const { runForumAfterPush } = await import("../run");
    expect(await runForumAfterPush(new Request("http://x", { headers: { authorization: "Bearer s" } }), Date.now())).toEqual({ status: "skipped", reason: "off" });
    vi.doUnmock("@/config/forum-ops");
  });
  it("feed: FORUM_HIDDEN_POST_IDS의 글은 응답에서 빠진다(운영 상수 1줄)", async () => {
    vi.doMock("@/config/forum-ops", () => ({ FORUM_AI_ON: true, FORUM_HIDDEN_POST_IDS: ["2026-12-29-daon"], FORUM_AI_RESUME_AFTER: null }));
    await savePost(store.cur as ForumStorage, post());
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-30T03:00:00Z"));
    const { GET } = await import("@/app/api/forum/feed/route");
    const body = await (await GET()).json();
    vi.useRealTimers();
    expect(body.today).toEqual([]);
    expect(body.latest).toEqual({});
    vi.doUnmock("@/config/forum-ops");
  });
  it("feed: Redis paused 키 → paused:true", async () => {
    await (store.cur as ForumStorage).forumSet(K.paused, "1", 10);
    const { GET } = await import("@/app/api/forum/feed/route");
    expect((await (await GET()).json()).paused).toBe(true);
  });
  it("feed: preview는 저장소 없이 fixture, 저장소 장애는 503 no-store", async () => {
    process.env.VERCEL_ENV = "preview";
    store.cur = new Proxy({}, { get() { throw new Error("읽으면 안 됨"); } });
    let { GET } = await import("@/app/api/forum/feed/route");
    const pv = await (await GET()).json();
    expect(pv.today).toHaveLength(3);
    process.env.VERCEL_ENV = "production";
    vi.resetModules();
    ({ GET } = await import("@/app/api/forum/feed/route"));
    const bad = await GET();
    expect(bad.status).toBe(503);
    expect(bad.headers.get("cache-control")).toBe("private, no-store");
  });
  it("cron 라우트: 인증 없음 401, preview 403, 운영 인증 통과 시 조작(pause/resume/review/delete) 동작", async () => {
    process.env.CRON_SECRET = "s3cret";
    const mk = (body?: unknown, auth = "Bearer s3cret") => new Request("http://x/api/forum/cron", { method: body ? "POST" : "GET", headers: { authorization: auth }, body: body ? JSON.stringify(body) : undefined });
    process.env.VERCEL_ENV = "production";
    const r = await import("@/app/api/forum/cron/route");
    expect((await r.GET(mk(undefined, "Bearer wrong"))).status).toBe(401);
    expect((await r.POST(mk({ action: "pause" }, "Bearer wrong"))).status).toBe(401);
    expect((await r.POST(mk({ action: "pause" }))).status).toBe(200);
    expect(await (store.cur as ForumStorage).forumGet(K.paused)).toBe("1");
    expect((await r.POST(mk({ action: "resume" }))).status).toBe(200);
    expect(await (store.cur as ForumStorage).forumGet(K.paused)).toBeNull();
    expect((await r.POST(mk({ action: "review", date: "2026-12-29" }))).status).toBe(200);
    expect(await (store.cur as ForumStorage).forumGet(K.review("2026-12-29"))).toBe("done");
    await savePost(store.cur as ForumStorage, post());
    expect(await (await r.POST(mk({ action: "delete", id: "2026-12-29-daon" }))).json()).toEqual({ ok: true });
    expect((await r.POST(mk({ action: "delete", id: "../../x" }))).status).toBe(400);
    process.env.VERCEL_ENV = "preview";
    vi.resetModules();
    const p = await import("@/app/api/forum/cron/route");
    expect((await p.GET(mk())).status).toBe(403);
    expect((await p.POST(mk({ action: "pause" }))).status).toBe(403);
  });
});

describe("푸시 cron 부착 격리(CEO D3 조건 1·2·4)", () => {
  const OLD = { ...process.env };
  beforeEach(() => { vi.resetModules(); process.env = { ...OLD }; });
  afterEach(() => { process.env = OLD; vi.doUnmock("@/lib/push/cron-run"); vi.doUnmock("@/lib/forum/run"); vi.doUnmock("next/server"); });

  async function load(forum: () => Promise<unknown>, afterThrows = false) {
    const order: string[] = [];
    const pushRes = new Response(JSON.stringify({ ok: 1 }), { status: 200 });
    vi.doMock("@/lib/push/cron-run", () => ({ runPushCron: async () => { order.push("push"); return pushRes; } }));
    vi.doMock("@/lib/forum/run", () => ({ runForumAfterPush: async () => { order.push("forum"); return forum(); } }));
    const queued: (() => Promise<void>)[] = [];
    vi.doMock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => Promise<void>) => { if (afterThrows) throw new Error("no ctx"); queued.push(fn); } }));
    const { GET } = await import("@/app/api/push/cron/kr/route");
    return { GET, order, queued, pushRes };
  }
  it("푸시가 끝난 뒤에야 forum이 실행된다(응답 이후 after 단계)", async () => {
    const { GET, order, queued, pushRes } = await load(async () => ({ status: "ran" }));
    const res = await GET(new Request("http://x/api/push/cron/kr"));
    expect(res).toBe(pushRes); // 푸시 응답을 그대로 돌려준다
    expect(order).toEqual(["push"]); // 응답 시점에는 forum 미실행
    await queued[0]();
    expect(order).toEqual(["push", "forum"]);
  });
  it("forum이 throw해도(runForumAfterPush 밖 예외) 푸시 응답·상태 불변", async () => {
    const { GET, queued, pushRes } = await load(async () => { throw new Error("boom"); });
    const res = await GET(new Request("http://x/api/push/cron/kr"));
    expect(res).toBe(pushRes);
    await expect(queued[0]()).rejects.toThrow(); // after 단계 안의 예외 — 응답은 이미 나갔다
  });
  it("after 등록 자체가 실패해도 푸시 응답 불변", async () => {
    const { GET, pushRes } = await load(async () => ({}), true);
    expect(await GET(new Request("http://x/api/push/cron/kr"))).toBe(pushRes);
  });
});

describe("runForumAfterPush — 허용 조건·삼킴", () => {
  const OLD = { ...process.env };
  beforeEach(() => { vi.resetModules(); process.env = { ...OLD, CRON_SECRET: "s3cret", GEMINI_API_KEY: "k" }; });
  afterEach(() => { process.env = OLD; });
  const req = (auth = "Bearer s3cret") => new Request("http://x", { headers: { authorization: auth } });
  it("인증 실패·운영 아님·키 없음은 not-allowed(쓰기·LLM 0)", async () => {
    const { runForumAfterPush } = await import("../run");
    process.env.VERCEL_ENV = "production";
    expect(await runForumAfterPush(req("Bearer x"), Date.now())).toEqual({ status: "skipped", reason: "not-allowed" });
    process.env.VERCEL_ENV = "preview";
    expect(await runForumAfterPush(req(), Date.now())).toEqual({ status: "skipped", reason: "not-allowed" });
    process.env.VERCEL_ENV = "production"; delete process.env.GEMINI_API_KEY;
    expect(await runForumAfterPush(req(), Date.now())).toEqual({ status: "skipped", reason: "not-allowed" });
  });
  it("저장소 예외는 error로 삼킨다(throw 0), env off면 생성 0", async () => {
    process.env.VERCEL_ENV = "production";
    store.cur = new Proxy({}, { get() { throw new Error("redis down"); } });
    const { runForumAfterPush } = await import("../run");
    expect(await runForumAfterPush(req(), Date.now())).toEqual({ status: "skipped", reason: "error" });
    process.env.FORUM_AI_ENABLED = "off";
    store.cur = mem().st;
    expect(await runForumAfterPush(req(), Date.now())).toEqual({ status: "skipped", reason: "off" });
  });
});

describe("vercel.json·푸시 cron — 새 슬롯 0", () => {
  it("vercel.json cron은 기존 2개 그대로", async () => {
    const { readFileSync } = await import("node:fs");
    const v = JSON.parse(readFileSync("vercel.json", "utf8"));
    expect(v.crons).toEqual([{ path: "/api/push/cron", schedule: "0 0 * * *" }, { path: "/api/push/cron/kr", schedule: "0 7 * * *" }]);
  });
});
