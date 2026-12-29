// 5.279 — 쓰기 실행: 한도·신고 인정·자동 숨김·삭제(A2)·정지(A3·A4)·room-feed 투영(A6)
import { describe, expect, it } from "vitest";
import { DAY_MS, LIMITS } from "../constants";
import { HumanError } from "../errors";
import { classifierShouldPause, isAutoPaused } from "../moderation";
import { projectFeed } from "../project";
import { executeWrite, verifyAndCheck } from "../service";
import { FEED_KEY } from "../constants";
import { readSnapshot, recordClassifierOutcome } from "../store";
import type { HumanSnapshot, FeedPost } from "../types";
import { STOCK, comment, del, memStorage, post, report, NOTE_OK } from "./helpers";

const T0 = Date.parse("2026-12-30T03:00:00Z");
const ops = { hidden: new Set<string>(), restored: new Set<string>() };
const ctx = (now: number) => ({ now, ops, resumeAfter: null });
const run = (st: ReturnType<typeof memStorage>, body: Awaited<ReturnType<typeof post>>, now: number) => executeWrite(st, body, ctx(now));
const code = async (p: Promise<unknown>) => { try { await p; return "ok"; } catch (e) { return e instanceof HumanError ? e.code : "other"; } };

describe("서명 시각·텍스트 검사", () => {
  it("±5분 밖은 stale, 매매 권유 한마디는 text-rule", async () => {
    expect(await code(verifyAndCheck(await post(1, T0 - 6 * 60_000), T0))).toBe("stale");
    expect(await code(verifyAndCheck(await post(1, T0), T0))).toBe("ok");
    expect(await code(verifyAndCheck(await post(1, T0, { note: "지금 사야 해요" }), T0))).toBe("text-rule");
  });
});

describe("글·댓글·신고·삭제", () => {
  it("글→댓글→room-feed에 sig·전체 공개키가 없다(A6)", async () => {
    const st = memStorage();
    const { id } = await run(st, await post(1, T0, { note: NOTE_OK }), T0);
    await run(st, await comment(2, T0 + 1000, id!), T0 + 1000);
    const feed = projectFeed(await readSnapshot(st), { now: T0 + 2000, ops, switchOn: true, resumeAfter: null });
    const p = feed.posts[0] as FeedPost;
    expect(p.comments).toHaveLength(1);
    const json = JSON.stringify(feed);
    expect(json).not.toMatch(/"sig"|"pub"|roomPub/);
    expect(p.h).toMatch(/^[0-9a-f]{32}$/);
  });
  it("같은 서명 재전송은 중복 거부(키별 같은 글 id)", async () => {
    const st = memStorage();
    const b = await post(1, T0);
    await run(st, b, T0);
    expect(await code(run(st, b, T0))).toBe("limit-newkey"); // 새 키 첫 24시간 글 1
  });
  it("작성자 삭제는 본문 즉시 제거(A2), 다른 키는 403", async () => {
    const st = memStorage();
    const { id } = await run(st, await post(1, T0, { note: NOTE_OK }), T0);
    await run(st, await comment(2, T0 + 1000, id!), T0 + 1000);
    expect(await code(run(st, await del(2, T0 + 2000, id!), T0 + 2000))).toBe("forbidden");
    await run(st, await del(1, T0 + 3000, id!), T0 + 3000);
    const raw = JSON.stringify(await st.forumGet(FEED_KEY));
    expect(raw).not.toContain(NOTE_OK);
    const snap = await readSnapshot(st);
    expect(snap.comments).toHaveLength(0);
    expect(snap.posts[0]).toMatchObject({ st: "deleted", tags: [] });
    const feed = projectFeed(snap, { now: T0 + 4000, ops, switchOn: true, resumeAfter: null });
    expect(feed.posts[0]).toMatchObject({ s: "deleted" });
  });
});

describe("한도", () => {
  it("새 키는 첫 24시간 글 1, 24시간 뒤 방 키당 하루 3", async () => {
    const st = memStorage();
    await run(st, await post(1, T0), T0);
    expect(await code(run(st, await post(1, T0 + 1000), T0 + 1000))).toBe("limit-newkey");
    const later = T0 + DAY_MS + 60_000;
    for (let i = 0; i < 3; i++) await run(st, await post(1, later + i * 1000), later + i * 1000);
    expect(await code(run(st, await post(1, later + 9000), later + 9000))).toBe("limit-key-post");
  });
  it("신고는 키당 하루 10, 전역 한도 상수가 고정", () => {
    expect(LIMITS).toMatchObject({ keyReportPerDay: 10, keyPostPerDay: 3, keyCommentPerDay: 10, globalPostPerDay: 50, globalCommentPerDay: 150, globalNewKeyPostPerDay: 20, globalReportPerDay: 200 });
  });
  it("전역 신규 키 글 20 초과는 거절", async () => {
    const st = memStorage();
    for (let i = 1; i <= LIMITS.globalNewKeyPostPerDay; i++) await run(st, await post(i, T0 + i), T0 + i);
    expect(await code(run(st, await post(99, T0 + 999), T0 + 999))).toBe("limit-global-newkey");
  });
  it("거절 시 카운터를 되돌린다", async () => {
    const st = memStorage();
    await run(st, await post(1, T0), T0);
    await code(run(st, await post(1, T0 + 1000), T0 + 1000));
    const sum = [...st.counters.entries()].filter(([k]) => k.startsWith("rl:forum:post:") && !k.includes("global")).map(([, v]) => v);
    expect(sum).toEqual([1]);
  });
});

describe("신고 인정·자동 숨김(A3)", () => {
  async function setup() {
    const st = memStorage();
    const { id } = await run(st, await post(1, T0, { note: NOTE_OK }), T0);
    return { st, id: id! };
  }
  it("키가 24h 안인 신고는 인정되지 않는다 → 숨김 0", async () => {
    const { st, id } = await setup();
    for (const n of [2, 3, 4]) await run(st, await report(n, T0 + n, id), T0 + n);
    const feed = projectFeed(await readSnapshot(st), { now: T0 + 3600_000, ops, switchOn: true, resumeAfter: null });
    expect((feed.posts[0] as FeedPost).note).toBe(NOTE_OK);
  });
  it("24h 경과 + 서로 다른 키 3건 → 자동 숨김(본문 없음), 같은 키 중복은 1건", async () => {
    const { st, id } = await setup();
    for (const n of [2, 3]) await run(st, await report(n, T0 + n, id), T0 + n);
    await run(st, await report(2, T0 + 50, id), T0 + 50); // 중복 무시
    const mid = projectFeed(await readSnapshot(st), { now: T0 + 2 * DAY_MS, ops, switchOn: true, resumeAfter: null });
    expect((mid.posts[0] as FeedPost).note).toBe(NOTE_OK); // 2건만
    await run(st, await report(4, T0 + 100, id), T0 + 100);
    const after = projectFeed(await readSnapshot(st), { now: T0 + 2 * DAY_MS, ops, switchOn: true, resumeAfter: null });
    expect(after.posts[0]).toMatchObject({ s: "hidden" });
    expect(JSON.stringify(after)).not.toContain(NOTE_OK);
  });
  it("운영 복구가 숨김보다 우선한다", async () => {
    const { st, id } = await setup();
    for (const n of [2, 3, 4]) await run(st, await report(n, T0 + n, id), T0 + n);
    const feed = projectFeed(await readSnapshot(st), { now: T0 + 2 * DAY_MS, ops: { hidden: new Set([id]), restored: new Set([id]) }, switchOn: true, resumeAfter: null });
    expect((feed.posts[0] as FeedPost).note).toBe(NOTE_OK);
  });
  it("자기 글 신고는 거절", async () => {
    const { st, id } = await setup();
    expect(await code(run(st, await report(1, T0 + 5, id), T0 + 5))).toBe("own-report");
  });
  it("자동 숨김이 5건 이상이어도 쓰기를 정지하지 않고 priority만 켠다", async () => {
    const st = memStorage();
    const ids: string[] = [];
    for (let i = 1; i <= 5; i++) ids.push((await run(st, await post(i, T0 + i), T0 + i)).id!);
    for (const id of ids) for (const n of [11, 12, 13]) await run(st, await report(n, T0 + 100 + n, id), T0 + 100 + n);
    const snap = await readSnapshot(st);
    const feed = projectFeed(snap, { now: T0 + 2 * DAY_MS, ops, switchOn: true, resumeAfter: null });
    expect(feed.priority).toBe(true);
    expect(feed.writeOn).toBe(true);
    expect(snap.autopause).toBeUndefined();
  });
});

describe("자동 정지(A4)", () => {
  it("라벨 거절만 집계 — 표본 10 미만·오류는 정지하지 않는다", () => {
    expect(classifierShouldPause({ labelReject: 9, labelOk: 0, error: 0 })).toBe(false);
    expect(classifierShouldPause({ labelReject: 2, labelOk: 2, error: 50 })).toBe(false);
    expect(classifierShouldPause({ labelReject: 6, labelOk: 4, error: 0 })).toBe(true);
    expect(classifierShouldPause({ labelReject: 5, labelOk: 5, error: 0 })).toBe(false);
  });
  it("정지 기록 후 쓰기 거절·읽기 writeOn=false, 재개 날짜가 뒤면 풀림", async () => {
    const st = memStorage();
    for (let i = 0; i < 10; i++) await recordClassifierOutcome(st, T0, "2026-12-30", "labelReject");
    const snap = await readSnapshot(st);
    expect(snap.autopause).toBe("2026-12-30");
    expect(await code(run(st, await post(1, T0 + 1), T0 + 1))).toBe("write-paused");
    expect(projectFeed(snap, { now: T0, ops, switchOn: true, resumeAfter: null }).writeOn).toBe(false);
    expect(isAutoPaused("2026-12-30", "2026-12-31")).toBe(false);
    expect(isAutoPaused("2026-12-30", "2026-12-30")).toBe(true);
  });
  it("오류 기록은 정지를 만들지 않는다", async () => {
    const st = memStorage();
    for (let i = 0; i < 30; i++) await recordClassifierOutcome(st, T0, "2026-12-30", "error");
    expect((await readSnapshot(st)).autopause).toBeUndefined();
  });
});

describe("저장 오류·잠금", () => {
  it("락을 못 잡으면 busy(503)", async () => {
    const st = memStorage();
    await st.acquireLock("forum:u:w", 5);
    expect(await code(run(st, await post(1, T0), T0))).toBe("busy");
  });
  it("저장소 예외는 store(503)", async () => {
    const st = memStorage();
    st.forumSet = async () => { throw new Error("down"); };
    expect(await code(run(st, await post(1, T0), T0))).toBe("store");
  });
});

describe("스냅샷 상한", () => {
  it("글 상한 초과 시 오래된 글부터 버린다", async () => {
    const { prune } = await import("../store");
    const snap: HumanSnapshot = { v: 1, posts: [], comments: [], reports: {}, keys: {}, stats: {} };
    for (let i = 0; i < 310; i++) snap.posts.push({ id: `p-${String(i).padStart(12, "0")}`, ticker: STOCK, h: "a".repeat(32), tags: [], reasons: [], at: T0 + i, st: "shown" });
    expect(prune(snap, T0 + 1000).posts).toHaveLength(300);
  });
});
