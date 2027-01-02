// 보관 정리 — 작성 후 90일, 상한을 넘으면 보호되지 않은 글부터 글 단위로
import { describe, expect, it } from "vitest";
import { COMMENT_CAP, POST_CAP } from "../constants";
import { emptySnapshot, prune } from "../store";
import type { SPost, StorySnapshot } from "../types";
import { tid } from "./helpers";

const DAY = 86_400_000;
const NOW = Date.parse("2027-01-01T00:00:00Z");
const post = (n: number, age: number): SPost => ({ id: tid(n), h: "a".repeat(32), topic: "dividend", body: "가", at: NOW - age, st: "shown" });
const addComments = (s: StorySnapshot, n: number, count: number, age: number) => { for (let i = 0; i < count; i++) s.comments.push({ id: `c-${n}-${i}`, pid: tid(n), h: String(i % 10).repeat(32), body: "나", at: NOW - age + i, st: "shown" }); };
const ids = (s: StorySnapshot) => new Set(s.posts.map((p) => p.id));

describe("prune", () => {
  it("상한을 넘어도 hot 글과 7일 안 활동 글은 남고, 지운 글의 댓글은 0, 남은 글의 댓글 수는 그대로", () => {
    const s = emptySnapshot();
    for (let i = 1; i <= POST_CAP + 20; i++) s.posts.push(post(i, 20 * DAY + i * 1000)); // 활동 없는 옛 글
    s.posts.push(post(500, 6 * DAY)); addComments(s, 500, 5, DAY); // hot
    s.posts.push(post(501, 60 * DAY)); addComments(s, 501, 2, 2 * DAY); // 옛 글이지만 최근 활동
    s.posts.push(post(502, 30 * DAY)); addComments(s, 502, 4, 25 * DAY); // 댓글은 있으나 7일 밖
    const out = prune(s, NOW, "u");
    expect(out.posts).toHaveLength(POST_CAP);
    for (const n of [500, 501]) expect(ids(out).has(tid(n))).toBe(true);
    expect(out.comments.every((c) => ids(out).has(c.pid))).toBe(true);
    for (const n of [500, 501, 502]) expect(out.comments.filter((c) => c.pid === tid(n))).toHaveLength(ids(out).has(tid(n)) ? s.comments.filter((c) => c.pid === tid(n)).length : 0);
    expect(ids(out).has(tid(POST_CAP + 20))).toBe(false); // 마지막 활동이 가장 오래된 글부터
  });
  it("댓글 총량이 넘으면 오래된 글부터 통째로 지운다", () => {
    const s = emptySnapshot();
    const n = Math.floor(COMMENT_CAP / 20) + 3;
    for (let i = 1; i <= n; i++) { s.posts.push(post(i, (10 + i) * DAY)); addComments(s, i, 20, (10 + i) * DAY - 1000); }
    const out = prune(s, NOW, "u");
    expect(out.comments.length).toBeLessThanOrEqual(COMMENT_CAP);
    expect(out.posts.length).toBe(Math.floor(COMMENT_CAP / 20));
    for (const p of out.posts) expect(out.comments.filter((c) => c.pid === p.id)).toHaveLength(20);
    expect(ids(out).has(tid(n))).toBe(false);
  });
  it("새 글 100건이 들어와도 2일 전 hot 3건은 남는다", () => {
    const s = emptySnapshot();
    for (let i = 1; i <= POST_CAP; i++) s.posts.push(post(i, i * 1000));
    for (const n of [600, 601, 602]) { s.posts.push(post(n, 3 * DAY)); addComments(s, n, 2, 2 * DAY); }
    const out = prune(s, NOW, "u");
    expect(out.posts).toHaveLength(POST_CAP);
    for (const n of [600, 601, 602]) expect(ids(out).has(tid(n)), String(n)).toBe(true);
  });
  it("보호 글만으로 상한을 넘으면 활동이 오래된 것부터 지운다", () => {
    const s = emptySnapshot();
    for (let i = 1; i <= POST_CAP + 5; i++) s.posts.push(post(i, i * 60_000));
    const out = prune(s, NOW, "u");
    expect(out.posts).toHaveLength(POST_CAP);
    expect(ids(out).has(tid(1))).toBe(true);
    expect(ids(out).has(tid(POST_CAP + 5))).toBe(false);
  });
  it("작성 후 90일이 지나면 지우고, 상한 안의 구 스냅샷은 그대로다", () => {
    const s = emptySnapshot();
    s.posts.push(post(1, 91 * DAY), post(2, 89 * DAY), post(3, DAY));
    addComments(s, 1, 2, DAY); addComments(s, 2, 3, 88 * DAY);
    const out = prune(s, NOW, "u");
    expect([...ids(out)].sort()).toEqual([tid(2), tid(3)]);
    expect(out.comments).toHaveLength(3);
    const kept = prune(out, NOW, "u");
    expect(kept).toEqual(out);
  });
});
