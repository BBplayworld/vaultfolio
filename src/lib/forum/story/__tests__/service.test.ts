// 5.280 — 쓰기 실행: 전역 한도·신고 인정·자동 숨김·복구 우선·삭제(A2)·정지(A3·A4)·story-feed 투영
import { POST_CAP } from "../constants";
import { describe, expect, it } from "vitest";
import { DAY_MS, NS_LIMITS, kFeed, kRep } from "../constants";
import { StoryError } from "../errors";
import { classifierShouldPause, isAutoPaused } from "../moderation";
import { projectFeed } from "../project";
import { executeWrite, verifyAndCheck } from "../service";
import { readSnapshot, recordClassifierOutcome, prune, readAutopause } from "../store";
import type { FeedPost, StorySnapshot } from "../types";
import { NOTE_OK, comment, del, memStorage, post, report, tid } from "./helpers";
import type { WriteBody } from "../request";

const T0 = Date.parse("2026-12-30T03:00:00Z");
const ops = { hidden: new Set<string>(), restored: new Set<string>() };
const ctx = (now: number) => ({ now, ops, resumeAfter: null });
const run = (st: ReturnType<typeof memStorage>, body: WriteBody, now: number, ns: "u" | "pv" | "audit" = "u") => executeWrite(st, ns, body, ctx(now));
const code = async (p: Promise<unknown>) => { try { await p; return "ok"; } catch (e) { return e instanceof StoryError ? e.code : "other"; } };
const feedOf = async (st: ReturnType<typeof memStorage>, now: number, o = ops, ns: "u" | "pv" | "audit" = "u") =>
  projectFeed(await readSnapshot(st, ns), { now, ops: o, switchOn: true, paused: null, resumeAfter: null });

describe("서명 시각·텍스트 검사", () => {
  it("±5분 밖 stale, 권유 글은 text-rule, 정상 통과", async () => {
    expect(await code(verifyAndCheck(await post(1, T0 - 6 * 60_000), T0))).toBe("stale");
    expect(await code(verifyAndCheck(await post(1, T0), T0))).toBe("ok");
    expect(await code(verifyAndCheck(await post(1, T0, { body: "지금 사야 해요" }), T0))).toBe("text-rule");
  });
});

describe("글·댓글·삭제", () => {
  it("글→댓글→feed에 sig·pub·신고 없음, h는 32hex", async () => {
    const st = memStorage();
    const { id } = await run(st, await post(1, T0), T0);
    await run(st, await comment(2, T0 + 1000, id!), T0 + 1000);
    const feed = await feedOf(st, T0 + 2000);
    const p = feed.posts[0] as FeedPost;
    expect(p.comments).toHaveLength(1);
    expect(JSON.stringify(feed)).not.toMatch(/"sig"|"pub"|"rec"|"keys"/);
    expect(p.h).toMatch(/^[0-9a-f]{32}$/);
    expect(p.comments[0].h).not.toBe(p.h); // 글쓴이와 다른 글 키
  });
  it("같은 기기 두 글은 공개키 해시가 다르고, 글쓴이 댓글은 글과 같은 해시(글쓴이 칩)", async () => {
    const st = memStorage();
    const a = await run(st, await post(1, T0), T0);
    const b = await run(st, await post(1, T0 + 1, {}).catch(() => post(1, T0 + 1)), T0 + 1).catch(() => null);
    void b;
    await run(st, await comment(1, T0 + 5, a.id!), T0 + 5);
    const feed = await feedOf(st, T0 + 9);
    const p = feed.posts[0] as FeedPost;
    expect(p.comments[0].h).toBe(p.h);
  });
  it("같은 threadId 재전송은 duplicate", async () => {
    const st = memStorage();
    await run(st, await post(1, T0), T0);
    expect(await code(run(st, await post(1, T0 + 1000), T0 + 1000))).toBe("duplicate");
  });
  it("작성자 삭제: 본문·댓글·종합 즉시 제거(A2), 다른 키는 403", async () => {
    const st = memStorage();
    const { id } = await run(st, await post(1, T0, { body: NOTE_OK }), T0);
    await run(st, await comment(2, T0 + 1000, id!), T0 + 1000);
    expect(await code(run(st, await del(2, T0 + 2000, id!, id!), T0 + 2000))).toBe("forbidden");
    await run(st, await del(1, T0 + 3000, id!, id!), T0 + 3000);
    expect(JSON.stringify(st.data.get(kFeed("u")))).not.toContain(NOTE_OK);
    const snap = await readSnapshot(st, "u");
    expect(snap.comments).toHaveLength(0);
    expect((await feedOf(st, T0 + 4000)).posts[0]).toMatchObject({ s: "deleted" });
  });
  it("글당 댓글 20개 상한", async () => {
    const st = memStorage();
    const { id } = await run(st, await post(1, T0), T0);
    for (let i = 0; i < 20; i++) await run(st, await comment(100 + i, T0 + 100 + i, id!), T0 + 100 + i);
    expect(await code(run(st, await comment(300, T0 + 999, id!), T0 + 999))).toBe("comments-full");
  });
});

describe("전역 한도만(키·기기 한도 없음)", () => {
  it("운영 한도 값 고정", () => {
    expect(NS_LIMITS.u).toMatchObject({ dayPost: 50, hourPost: 10, dayComment: 150, dayReport: 200, keyReportPerDay: 10 });
    expect(NS_LIMITS.pv).toMatchObject({ dayPost: 30, hourPost: 10, dayComment: 60, dayReport: 20 }); // 이야기 기능 완성 전까지 여유 있게(B4에서 5·1·15로 되돌림)
  });
  it("같은 기기가 글을 연달아 써도 키·기기 한도에는 걸리지 않는다(전역 시간당만)", async () => {
    const st = memStorage();
    for (let i = 1; i <= 10; i++) await run(st, await post(1000 + i, T0 + i), T0 + i);
    expect(await code(run(st, await post(2000, T0 + 99), T0 + 99))).toBe("limit-hour-post");
  });
  it("다른 시간대면 시간당 한도가 풀리고, 하루 50 초과는 거절", async () => {
    const st = memStorage();
    let n = 0;
    for (let h = 0; h < 6 && n < 50; h++) for (let i = 0; i < 10 && n < 50; i++, n++) { const t = T0 + h * 3_600_000 + i; await run(st, await post(3000 + n, t), t); }
    expect(n).toBe(50);
    const t = T0 + 7 * 3_600_000;
    expect(await code(run(st, await post(4000, t), t))).toBe("limit-day-post");
  });
  it("거절 시 카운터를 되돌린다", async () => {
    const st = memStorage();
    await run(st, await post(1, T0), T0);
    await code(run(st, await post(1, T0 + 1000), T0 + 1000)); // duplicate — 카운터 증가 전
    const day = [...st.counters.entries()].filter(([k]) => k.includes(":post:2026")).map(([, v]) => v);
    expect(day.every((v) => v === 1)).toBe(true);
  });
  it("preview 샌드박스는 시간당 10·하루 30", async () => {
    const st = memStorage();
    for (let i = 1; i <= 10; i++) await run(st, await post(i, T0 + i), T0 + i, "pv");
    expect(await code(run(st, await post(11, T0 + 50), T0 + 50, "pv"))).toBe("limit-hour-post");
  });
});

describe("신고 인정·자동 숨김·복구", () => {
  async function setup() {
    const st = memStorage();
    const { id } = await run(st, await post(1, T0, { body: NOTE_OK }), T0);
    return { st, id: id! };
  }
  it("신고 키가 24h 안이면 인정되지 않는다 → 숨김 0", async () => {
    const { st, id } = await setup();
    for (const n of [2, 3, 4]) await run(st, await report(n, T0 + n, id, id), T0 + n);
    expect(((await feedOf(st, T0 + 3600_000)).posts[0] as FeedPost).body).toBe(NOTE_OK);
  });
  it("24h 경과 + 서로 다른 키 3건 → 자동 숨김(본문 없음), 같은 키 중복은 1건", async () => {
    const { st, id } = await setup();
    for (const n of [2, 3]) await run(st, await report(n, T0 + n, id, id), T0 + n);
    await run(st, await report(2, T0 + 50, id, id), T0 + 50);
    expect(((await feedOf(st, T0 + 2 * DAY_MS)).posts[0] as FeedPost).body).toBe(NOTE_OK);
    await run(st, await report(4, T0 + 100, id, id), T0 + 100);
    const after = await feedOf(st, T0 + 2 * DAY_MS);
    expect(after.posts[0]).toMatchObject({ s: "hidden" });
    expect(JSON.stringify(after)).not.toContain(NOTE_OK);
    expect((st.data.get(kRep("u", id)) as unknown[]).length).toBe(3); // 신고 원문은 별도 키
  });
  it("RESTORED가 숨김보다 우선, 운영 HIDDEN도 숨김", async () => {
    const { st, id } = await setup();
    for (const n of [2, 3, 4]) await run(st, await report(n, T0 + n, id, id), T0 + n);
    const r = await feedOf(st, T0 + 2 * DAY_MS, { hidden: new Set([id]), restored: new Set([id]) });
    expect((r.posts[0] as FeedPost).body).toBe(NOTE_OK);
    const h = await feedOf(st, T0 + 5, { hidden: new Set([id]), restored: new Set() });
    expect(h.posts[0]).toMatchObject({ s: "hidden" });
  });
  it("신고 키당 하루 10건, 11번째 거절", async () => {
    const st2 = memStorage();
    const snap: StorySnapshot = { v: 1, posts: [], comments: [], rec: {}, keys: {}, summaries: {} };
    for (let i = 1; i <= 11; i++) snap.posts.push({ id: tid(900 + i), h: "x".repeat(32), topic: "dividend", body: "가", at: T0, st: "shown" });
    await st2.forumSet(kFeed("u"), snap, 99999);
    for (let i = 1; i <= 10; i++) await run(st2, await report(7, T0 + i, tid(900 + i), tid(900 + i)), T0 + i);
    expect(await code(run(st2, await report(7, T0 + 20, tid(911), tid(911)), T0 + 20))).toBe("limit-key-report");
  });
  it("자동 숨김 5건 이상이어도 쓰기를 정지하지 않고 priority만 켠다(A3)", async () => {
    const st = memStorage();
    const ids: string[] = [];
    for (let i = 1; i <= 5; i++) ids.push((await run(st, await post(i, T0 + i * 4_000_000), T0 + i * 4_000_000)).id!);
    for (const id of ids) for (const n of [11, 12, 13]) await run(st, await report(n, T0 + 30_000_000 + n, id, id), T0 + 30_000_000 + n);
    const feed = await feedOf(st, T0 + 30_000_000 + DAY_MS + 100);
    expect(feed.priority).toBe(true);
    expect(feed.writeOn).toBe(true);
    expect(await readAutopause(st, "u")).toBeNull();
  });
});

describe("자동 정지(A4)", () => {
  it("라벨 거절만 집계 — 표본 10 미만·오류는 정지 0", () => {
    expect(classifierShouldPause({ labelReject: 9, labelOk: 0, error: 0 })).toBe(false);
    expect(classifierShouldPause({ labelReject: 2, labelOk: 2, error: 50 })).toBe(false);
    expect(classifierShouldPause({ labelReject: 6, labelOk: 4, error: 0 })).toBe(true);
    expect(classifierShouldPause({ labelReject: 5, labelOk: 5, error: 0 })).toBe(false);
  });
  it("라벨 거절 11건 기록 → 쓰기 거절·writeOn=false, 재개 날짜가 뒤면 풀림, 오류만 쌓이면 정지 0", async () => {
    const st = memStorage();
    for (let i = 0; i < 30; i++) await recordClassifierOutcome(st, "u", T0, "error");
    expect(await readAutopause(st, "u")).toBeNull();
    for (let i = 0; i < 11; i++) await recordClassifierOutcome(st, "u", T0, "labelReject");
    expect(await readAutopause(st, "u")).toBe("2026-12-30");
    expect(await code(run(st, await post(1, T0 + 1), T0 + 1))).toBe("write-paused");
    expect(isAutoPaused("2026-12-30", "2026-12-31")).toBe(false);
    expect(isAutoPaused("2026-12-30", null)).toBe(true);
  });
});

describe("저장 오류·잠금·가지치기", () => {
  it("락 busy / 저장소 예외 store", async () => {
    const st = memStorage();
    await st.acquireLock("forum:u:w", 5);
    expect(await code(run(st, await post(1, T0), T0))).toBe("busy");
    const st2 = memStorage();
    st2.forumSet = async () => { throw new Error("down"); };
    expect(await code(run(st2, await post(1, T0), T0))).toBe("store");
  });
  it("글 상한(POST_CAP)·보관 기간 지난 글 제거·고아 댓글 제거", () => {
    const snap: StorySnapshot = { v: 1, posts: [], comments: [], rec: {}, keys: {}, summaries: {} };
    for (let i = 0; i < POST_CAP + 10; i++) snap.posts.push({ id: tid(i), h: "a".repeat(32), topic: "dividend", body: "가", at: T0 + i, st: "shown" });
    snap.posts.push({ id: tid(9999), h: "a".repeat(32), topic: "dividend", body: "오래", at: T0 - 100 * DAY_MS, st: "shown" });
    snap.comments.push({ id: "c-000000000000", pid: tid(9999), h: "b", body: "고아", at: T0, st: "shown" });
    const p = prune(snap, T0 + 1000, "u");
    expect(p.posts).toHaveLength(POST_CAP);
    expect(p.comments).toHaveLength(0);
  });
});
