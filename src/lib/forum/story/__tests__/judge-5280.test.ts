import { describe, expect, it } from "vitest";
import { judgeReplies, runFirstComment } from "../ai";
import { buildJudgePrompt } from "../ai-prompt";
import { checkReply } from "../ai";
import { runFollowups } from "../followup";
import type { Drafter } from "../llm";
import { mutateSnapshot, readSnapshot } from "../store";
import { checkStoryText } from "../text";
import type { SPost } from "../types";
import { checkVoice } from "../voice-check";
import { memStorage, tid } from "./helpers";

// R2(판정) · 어미 규칙 · R5 · R6
const NOW = Date.parse("2026-12-30T03:00:00Z");
const ops = { hidden: new Set<string>(), restored: new Set<string>() };
const post: SPost = { id: tid(1), h: "u1", topic: "region", body: "한 분야 비중은 어느 정도까지 두는 편이세요?", at: NOW - 3600_000, st: "shown" };
const A = "가장 큰 분야도 전체의 40%를 넘지 않게 맞춰요. 어떤 계기로 그렇게 보게 되셨어요?";
const B = "제일 큰 분야는 전체의 30%까지만 둬요. 어떤 때 조절하기 어려우셨어요?";
type Verdict = { 답: boolean; 자연: boolean; 어미: boolean };

async function setup(verdicts: (n: number) => Verdict, comment = false) {
  const st = memStorage();
  await mutateSnapshot(st, "u", NOW, (s) => { s.posts.push(post); if (comment) s.comments.push({ id: "c-1", pid: post.id, h: "u1", body: "분야 비중은 어느 정도까지가 편하세요", at: NOW - 1000, st: "shown" }); });
  const calls = { draft: 0, judge: 0 };
  const draft: Drafter = async (k, i) => {
    if (k !== "judge") { calls.draft += 1; return { candidates: [{ text: A }, { text: B }] }; }
    calls.judge += 1;
    return { 판정: (i as { 후보: { 번호: number }[] }).후보.map((c) => ({ 번호: c.번호, ...verdicts(c.번호) })) };
  };
  return { st, calls, deps: { st, ns: "u" as const, draft, reserve: async () => true, ops, now: () => NOW } };
}
const ALL = { 답: true, 자연: true, 어미: true };

describe("댓글 판정", () => {
  it("세 가지가 모두 참인 후보만 쓴다(후보 묶음에 1회)", async () => {
    const { st, calls, deps } = await setup((n) => (n === 0 ? { ...ALL, 답: false } : ALL));
    expect(await runFirstComment(deps, post.id)).toBe(true);
    expect((await readSnapshot(st, "u")).comments[0].ai?.voice?.text).toBe(B);
    expect(calls).toEqual({ draft: 1, judge: 1 });
  });
  it("모두 탈락하면 한 번 다시 생성하고, 그래도 탈락하면 탈락 후보가 아니라 코드가 쓴 답을 단다 — 초안 2·판정 2", async () => {
    for (const comment of [false, true]) {
      const { st, calls, deps } = await setup(() => ({ ...ALL, 답: false }), comment);
      if (comment) expect(await runFollowups(deps, { deadlineAt: NOW + 30_000 })).toMatchObject({ made: 1, calls: 4 });
      else expect(await runFirstComment(deps, post.id)).toBe(true);
      expect(calls).toEqual({ draft: 2, judge: 2 });
      const said = (await readSnapshot(st, "u")).comments.filter((c) => c.ai).map((c) => c.ai!.voice!.text);
      expect(said).toHaveLength(1);
      expect([A, B]).not.toContain(said[0]);
      expect(said[0]).toMatch(/\d+%/); // 정도 물음의 고정 답도 크기를 말한다
    }
  });
  it("판정 호출이 실패하면 규칙 통과 후보를 쓴다", async () => {
    for (const comment of [false, true]) {
      const { st, deps } = await setup(() => ALL, comment);
      const draft: Drafter = async (k, i, ...rest) => { if (k === "judge") throw new Error("timeout"); return deps.draft(k, i, ...rest); };
      const d = { ...deps, draft };
      if (comment) await runFollowups(d, { deadlineAt: NOW + 30_000 });
      else await runFirstComment(d, post.id);
      expect((await readSnapshot(st, "u")).comments.find((c) => c.ai)?.ai?.voice?.text).toBe(A);
    }
  });
  it("판정 호출 실패·형식 오류는 -2(규칙 통과 후보 사용), 값이 참이 아니면 -1, 지시문은 세 가지를 묻는다", async () => {
    expect(await judgeReplies({ draft: async () => { throw new Error("x"); } }, "q", [A])).toBe(-2);
    expect(await judgeReplies({ draft: async () => ({}) }, "q", [A])).toBe(-2);
    expect(await judgeReplies({ draft: async () => ({ 판정: [{ 번호: 5, ...ALL }, { 번호: 0, 답: "true", 자연: true, 어미: true }] }) }, "q", [A])).toBe(-1);
    const p = buildJudgePrompt({ 원글: "q", 후보: [{ 번호: 0, 댓글: A }] });
    for (const w of ["- 답:", "- 자연:", "- 어미:", "정도를 물었는데 기간으로 답하는"]) expect(p).toContain(w);
  });
});

describe("평서형 어미에 물음표", () => {
  it.each(["어떤 때 지키기 어려웠는지 듣고 싶어요?", "다른 분들 생각이 궁금하네요?", "어떻게 정하셨는지 궁금해요?"])("폐기: %s", (back) => {
    expect(checkReply({ text: `한 곳이 몰리지 않게 정해요. ${back}` }, "followup", "gaon", ["비중이 고민이에요"])).toMatchObject({ ok: false });
  });
});

describe("R5 변형 단언", () => {
  it.each(["코스닥  더  간다", "코스닥 계속 간다고.", "코스닥 더 가요", "반도체는 더 간다", "반도체주는 계속 갑니다. 다들 어때요?"])("차단: %s", (t) => {
    expect(checkStoryText(t, false)).toMatchObject({ ok: false, code: "predict" });
  });
  it.each([
    "큰 상승이 오겠죠?", "올해는 좋아질 것 같아요", "금리가 내려가면 어떨까요", "코스닥 더 가요?", "코스닥 계속 간다고 해서 궁금해요", "반도체는 더 갈 수 있을까요?",
    "반도체 공장에 견학 간다", "코스닥 더 간다고 생각하세요?", "올해 반도체는 어떻게들 보세요?", "자동차로 출근해서 은행에 간다",
  ])("통과: %s", (t) => expect(checkStoryText(t, false)).toEqual({ ok: true }));
});

describe("R6 크기 판단은 최대 보유이거나 절반 이상일 때만", () => {
  const ctx = { persona: "daon" as const, names: ["코스피200 ETF"], nums: ["15"], periods: [], maxPct: 40, target: true, softOut: [] };
  const run = (pct: number, tail: string) => checkVoice({ text: `구성을 점검해 봤어요. 코스피200 ETF를 ${pct}% 담고 있어요. ${tail}` }, { ...ctx, nums: [String(pct)] });
  it("작은 비중에 '제법 높다'는 폐기", () => {
    for (const t of ["이 비중이 제법 높다는 것을 알게 되었어요.", "생각보다 많이 담긴 것 같아요.", "비중이 많은 것 같아요."]) expect(run(15, t), t).toMatchObject({ ok: false, code: "whyfact" });
    expect(run(15, "다들 이 비중은 어떻게 보세요?")).not.toMatchObject({ code: "whyfact" });
  });
});
