import { describe, expect, it } from "vitest";
import { TICK_INTERVAL_SEC } from "../constants";
import { FAIL_TTL, runFollowups } from "../followup";
import type { Drafter } from "../llm";
import { fallbackReply, replyProblem } from "../reply-shape";
import { mutateSnapshot, readSnapshot } from "../store";
import type { SPost } from "../types";
import { tid, ttlStorage } from "./helpers";

const START = Date.parse("2026-12-30T00:00:00Z");
const ASKED = "한 종목 비중은 어느 정도까지 두는 편이세요?";

describe("운영 간격 시뮬레이션(I1)", () => {
  it.each([3660, 7 * 3600])("후보가 모두 규칙에서 탈락해도 첫 틱에 한 번 답하고 더 부르지 않는다(간격 %i초)", async (gap) => {
    let now = START, calls = 0;
    const st = ttlStorage(() => now);
    const post: SPost = { id: tid(1), h: "u1", topic: "region", body: "비중이 늘 고민이에요", at: START - 3600_000, st: "shown" };
    await mutateSnapshot(st, "u", now, (s) => { s.posts.push(post); s.comments.push({ id: "c-1", pid: post.id, h: "u1", body: ASKED, at: START - 1000, st: "shown" }); });
    const draft: Drafter = async () => { calls += 1; return { candidates: [{ text: "관심이 많아요." }] }; };
    const deps = { st, ns: "u" as const, draft, reserve: async () => true, ops: { hidden: new Set<string>(), restored: new Set<string>() }, now: () => now };
    let made = 0;
    for (let i = 0; i < 10; i++, now += gap * 1000) made += (await runFollowups(deps, { deadlineAt: now + 30_000 })).made;
    expect(made).toBe(1);
    expect(calls).toBeLessThanOrEqual(3);
    expect((await readSnapshot(st, "u")).comments.filter((c) => c.ai)).toHaveLength(1);
  });
  it("실패 카운터는 틱 간격보다 훨씬 오래 남는다", () => {
    expect(FAIL_TTL).toBeGreaterThan(TICK_INTERVAL_SEC.u * 10);
  });
});

describe("물음의 대상어", () => {
  const q = "한 분야 비중은 어느 정도까지 두세요?";
  it("분야를 물었는데 한 곳·종목으로 크기를 답하면 폐기", () => {
    expect(replyProblem("저는 한 곳을 30%까지만 둬요. 어떤 때 어려웠나요?", q, q)).toBe("target");
    expect(replyProblem("저는 한 분야를 30%까지만 둬요. 어떤 때 어려웠나요?", q, q)).toBeNull();
    expect(replyProblem("저는 한 분야를 30%까지만 둬요. 어떤 때 어려웠나요?", ASKED, ASKED)).toBe("target");
  });
  it("고정 답은 물음의 대상어(분야)를 쓴다", () => {
    const said: string[] = [];
    for (let t = fallbackReply(q, said, "p"); t; t = fallbackReply(q, said, "p")) said.push(t);
    expect(said.length).toBeGreaterThanOrEqual(4);
    for (const t of said) expect(t.split(/(?<=[.?])\s/)[0]).toContain("분야");
  });
});
