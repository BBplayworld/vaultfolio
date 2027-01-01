import { describe, expect, it } from "vitest";
import { checkReply, mergeAccountFact, runFirstComment, type Budget } from "../ai";
import { buildAiPrompt } from "../ai-prompt";
import { FOLLOW_COOLDOWN_SEC, TICK_INTERVAL_SEC } from "../constants";
import { followTargets, runFollowups } from "../followup";
import { copied, followShape } from "../reply-shape";
import { mutateSnapshot, readSnapshot } from "../store";
import type { SPost } from "../types";
import { memStorage, tid, withJudge } from "./helpers";

const NOW = Date.parse("2026-12-30T03:00:00Z");
const ops = { hidden: new Set<string>(), restored: new Set<string>() };
const post: SPost = { id: tid(1), h: "u1", topic: "region", body: "두 회사를 같이 담고 있어요. 다들 어떻게 보세요", at: NOW - 3600_000, st: "shown" };
const GOOD = "두 회사가 따로 움직이는지를 기준으로 나눠 보는 편이에요. 두 회사를 어떤 점으로 구분하세요?";
const HOLLOW = "이 두 기업에 관심이 많아요. 앞으로의 움직임이 어떻게 펼쳐질지 알고 싶어요.";
const EXAMPLE = "가장 큰 곳이 전체 반을 넘지 않게 두는 편이에요. 어떻게 나누세요?";

async function setup(texts: string[], comments = false) {
  const st = memStorage();
  await mutateSnapshot(st, "u", NOW, (s) => { s.posts.push(post); if (comments) s.comments.push({ id: "c-1", pid: post.id, h: "u1", body: "두 회사 비중 기준이 고민이에요", at: NOW - 1000, st: "shown" }); });
  const deps = { st, ns: "u" as const, reserve: async () => true, ops, now: () => NOW, draft: withJudge(async () => ({ candidates: texts.map((text) => ({ text })) })) };
  return { st, deps };
}

describe("첫 댓글 알맹이", () => {
  it("빈말·예시 베끼기는 폐기하고 답+되묻기만 남긴다", async () => {
    const { st, deps } = await setup([HOLLOW, EXAMPLE, GOOD]);
    expect(await runFirstComment(deps, post.id)).toBe(true);
    expect((await readSnapshot(st, "u")).comments[0].ai?.voice?.text).toBe(GOOD);
    expect(followShape("이 두 기업에 관심이 많아요. 어떻게 보세요?")).toBe("empty");
  });
  it("모두 탈락해도 코드가 쓴 답이 한 번 달리고, 다시 부르지 않는다", async () => {
    const { st, deps } = await setup([HOLLOW]);
    const b: Budget = { calls: 0 };
    expect(await runFirstComment(deps, post.id, b)).toBe(true);
    expect(await runFirstComment(deps, post.id, b)).toBe(false);
    expect(b.calls).toBe(2); // 규칙에서 모두 탈락하면 판정 호출 0
    expect((await readSnapshot(st, "u")).comments.filter((c) => c.ai)).toHaveLength(1);
  });
});

describe("이어 댓글 예시·간격·포기", () => {
  it("지시문에는 답 예시 문장이 없고, 거의 같은 문장은 폐기한다", () => {
    for (const k of ["first", "followup"] as const) expect(copied(buildAiPrompt(k, {}))).toBe(false);
    for (const t of [EXAMPLE, "분기에 한번쯤은 다시 보는 편이에요.", "업종이 서로 겹치지 않는지를 기준으로 봐요."]) expect(copied(t), t).toBe(true);
    expect(copied(GOOD)).toBe(false);
    expect(checkReply({ text: GOOD }, "followup", "daon", [post.body!]).ok).toBe(true);
  });
  it("대기 시간은 틱 잠금보다 짧다", () => {
    for (const ns of ["u", "pv", "audit"] as const) expect(FOLLOW_COOLDOWN_SEC[ns]).toBeLessThan(TICK_INTERVAL_SEC[ns]);
  });
  it("두 틱째에도 쓸 후보가 없으면 코드가 쓴 답을 달고, 새 사람 댓글이 오면 다시 만든다", async () => {
    const { st, deps } = await setup([EXAMPLE], true);
    const run = () => runFollowups(deps, { deadlineAt: NOW + 30_000 });
    expect(await run()).toMatchObject({ made: 0, calls: 3 });
    expect(await run()).toMatchObject({ made: 1, calls: 3 });
    expect(await run()).toMatchObject({ threads: 0, calls: 0 });
    await mutateSnapshot(st, "u", NOW, (s) => { s.comments.push({ id: "c-2", pid: post.id, h: "u1", body: "두 회사 비중 기준을 다시 생각해요", at: NOW + 500, st: "shown" }); });
    expect(followTargets(await readSnapshot(st, "u"), NOW, ops, 0)).toHaveLength(1);
    expect(await runFollowups(deps, { deadlineAt: NOW + 30_000, cooldown: false })).toMatchObject({ calls: 3 });
  });
});

describe("계좌·비중 문장 합치기", () => {
  it("같은 대상을 두 번 말하면 한 문장으로", () => {
    const slots = [{ tag: "{계좌}", subj: "국내 고배당 ETF", token: "ISA", sentence: "국내 고배당 ETF는 ISA에 넣었어요" }];
    expect(mergeAccountFact("국내 고배당 ETF는 ISA에 넣었어요. 국내 고배당 ETF를 30% 담고 있어요. 배당을 보고 골랐어요.", slots)).toBe("국내 고배당 ETF는 30% 비중으로 ISA에 넣었어요. 배당을 보고 골랐어요.");
    const other = "국내 고배당 ETF는 ISA에 넣었어요. 애플은 25%예요.";
    expect(mergeAccountFact(other, slots)).toBe(other);
  });
});
