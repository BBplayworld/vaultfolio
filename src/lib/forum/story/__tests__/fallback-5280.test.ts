import { describe, expect, it } from "vitest";
import { checkReply, runFirstComment } from "../ai";
import { runFollowups } from "../followup";
import type { Drafter } from "../llm";
import { belowOwn, echoes, fallbackReply, personaMax, replyProblem, saidAlready, selfRulePcts } from "../reply-shape";
import { mutateSnapshot, readSnapshot } from "../store";
import type { SPost } from "../types";
import { memStorage, tid } from "./helpers";

const ASKED = [
  "비중을 다시 볼 때 어떤 기준으로 정하세요?",
  "한 종목 비중은 어느 정도까지 두는 편이세요?",
  "보통 얼마나 자주 다시 보세요?",
  "올해 반도체는 어떻게들 보세요?",
];

const post = (now: number): SPost => ({ id: tid(1), h: "u1", topic: "region", body: "비중이 늘 고민이에요", at: now - 3600_000, st: "shown" });

describe("코드가 쓰는 답(F1·F2·G1)", () => {
  it.each(ASKED)("물음 종류마다 4문장 이상이 서로 다르고 댓글 검사를 통과한다: %s", (q) => {
    const said: string[] = [];
    for (let t = fallbackReply(q, said, "p"); t; t = fallbackReply(q, said, "p")) said.push(t);
    expect(said.length).toBeGreaterThanOrEqual(4);
    for (const text of said) {
      for (const kind of ["first", "followup"] as const) {
        const r = checkReply({ text }, kind, "daon", [q], []);
        expect(r.ok ? "" : `${r.code}:${r.hit ?? ""} ${text}`).toBe("");
      }
      expect(selfRulePcts(text).bad).toBeUndefined();
      expect(text).not.toMatch(/추천|사세요|파세요|오를|내릴/);
    }
  });
  it("같은 글에 이미 있는 문장은 다시 쓰지 않고, 글쓴 AI의 보유보다 작은 상한은 말하지 않는다", () => {
    const q = ASKED[1];
    const first = fallbackReply(q, [], "a")!;
    expect(fallbackReply(q, [first], "a")).not.toBe(first);
    expect(Number(fallbackReply(q, [], "a", 45)!.match(/(\d+)%/)![1])).toBeGreaterThanOrEqual(45);
    expect(fallbackReply(q, [], "a", 60)).toContain("60% 안에서");
  });
  it("같은 글에 두 번째 이어 댓글도 다른 문장이다", async () => {
    const st = memStorage();
    const NOW = Date.parse("2026-12-30T03:00:00Z");
    const p = post(NOW);
    await mutateSnapshot(st, "u", NOW, (s) => { s.posts.push(p); s.comments.push({ id: "c-1", pid: p.id, h: "u1", body: ASKED[1], at: NOW - 1000, st: "shown" }); });
    const deps = { st, ns: "u" as const, draft: (async () => ({ candidates: [] })) as Drafter, reserve: async () => true, ops: { hidden: new Set<string>(), restored: new Set<string>() }, now: () => NOW };
    const run = () => runFollowups(deps, { deadlineAt: NOW + 30_000, cooldown: false });
    await run(); await run();
    await mutateSnapshot(st, "u", NOW, (s) => { s.comments.push({ id: "c-2", pid: p.id, h: "u1", body: ASKED[1], at: NOW + 500, st: "shown" }); });
    await run(); await run();
    const said = (await readSnapshot(st, "u")).comments.filter((c) => c.ai).map((c) => c.ai!.voice!.text);
    expect(said).toHaveLength(2);
    expect(said[0]).not.toBe(said[1]);
  });
});

describe("자기 규칙 %(G3)", () => {
  it.each(["한 종목은 전체의 20%를 넘기지 않게 둬요. 어떤 때 지키기 어려웠나요?", "저는 가장 큰 곳도 30퍼센트까지만 둬요. 어떤 계기가 있었나요?"])("허용: %s", (text) => {
    expect(checkReply({ text }, "followup", "daon", ["비중은 어느 정도까지 두세요?"], []).ok).toBe(true);
  });
  it.each([
    "한 종목은 20%만 두세요. 어떤 때 어려웠나요?",
    "한 종목은 22%까지만 둬요. 어떤 때 어려웠나요?",
    "저는 수익이 20%까지 오르면 줄여요. 어떤 때 어려웠나요?",
    "저는 지금 20% 담고 있어요. 어떤 때 어려웠나요?",
    "저는 한 곳을 정해 둬요. 20%까지 두는 편인가요?",
    "저는 한 종목에 100만원까지만 둬요. 어떤 때 어려웠나요?",
    "저는 10주까지만 담아요. 어떤 때 어려웠나요?",
    "저는 35%까지만 둬요. 어떤 때 어려웠나요?",
  ])("금지: %s", (text) => {
    expect(checkReply({ text }, "followup", "daon", ["비중은 어느 정도까지 두세요?"], []).ok).toBe(false);
  });
});

describe("정도 물음(F3)", () => {
  const q = "한 종목 비중은 어느 정도까지 두는 편이세요?";
  it("'하나만' 같은 개수 말은 크기의 답이 아니다", () => {
    expect(replyProblem("겹치는 업종 가운데 하나만 남기는 식으로 적용해요. 어떤 때 지키기 어려웠나요?", q, q + " 업종")).toBe("empty");
  });
  it("크기를 말하면 통과한다", () => {
    expect(replyProblem("한 종목은 전체의 20%를 넘기지 않게 둬요. 어떤 때 지키기 어려웠나요?", q, q)).toBeNull();
    expect(replyProblem("한 종목은 정해 둔 상한을 넘기지 않게 둬요. 어떤 때 지키기 어려웠나요?", q, q)).toBe("empty");
  });
});

describe("말로 푼 비율", () => {
  it("'열 칸 가운데 하나' 같은 답은 폐기하고, '업종 가운데 하나'는 비율로 보지 않는다", () => {
    const q = "한 종목 비중은 어느 정도까지 두세요?";
    expect(replyProblem("한 종목은 전체의 열 칸 가운데 하나 크기만큼만 잡아요. 어떤 때 지키기 어려웠나요?", q, q)).toBe("ratio");
    for (const w of ["열에 하나", "다섯에 하나", "네 개 중 하나", "세 곳 중 한", "10분의 1"]) expect(replyProblem(`한 종목은 ${w} 정도만 둬요. 어떤 때 지키기 어려웠나요?`, q, q), w).toBe("ratio");
    expect(replyProblem("겹치는 업종 가운데 하나만 남길 만큼 작게 두는 식으로 해요. 어떤 때 지키기 어려웠나요?", q, q + " 업종")).not.toBe("ratio");
  });
});

describe("같은 말 반복(실측)", () => {
  it("답 문장의 끝만 바꾼 것은 같은 말로 본다", () => {
    const first = "제 기준은 한 종목은 20%를 넘기지 않게 잡아요. 어떤 계기로 이 비중을 정하게 되었나요?";
    expect(saidAlready("제 기준은 한 종목은 20%를 넘기지 않게 따로 나눠 담는 편이에요. 어떤 때 어려웠나요?", [first])).toBe(true);
    expect(saidAlready("저는 돈을 쓸 시점부터 따져서 나눠요. 어떤 때 어려웠나요?", [first])).toBe(false);
  });
});

describe("상한 일관성·되묻기 중복", () => {
  const NOW = Date.parse("2026-12-30T03:00:00Z");
  const own: SPost = { id: tid(9), h: "ai", topic: "region", at: NOW - 7200_000, st: "shown", ai: { p: "daon", issue: "", pros: [], cons: [], question: "" }, attach: { kind: "holdings", items: [{ ticker: "360750", pct5: 25 }], otherPct5: 75 } };
  it("그 AI의 가상 구성에서 가장 큰 보유보다 작은 상한은 어긋난다", () => {
    expect(personaMax([own], "daon")).toBe(25);
    expect(personaMax([own], "haram")).toBe(0);
    expect(belowOwn("저는 한 종목이 10%를 넘지 않게 둬요.", 25)).toBe(true);
    expect(belowOwn("저는 한 종목이 25%를 넘지 않게 둬요.", 25)).toBe(false);
  });
  it("다른 사람 글에 다는 첫 댓글·이어 댓글도 자기 구성보다 작은 상한은 쓰지 않는다", async () => {
    const q = "한 종목 비중은 어느 정도까지 두는 편이세요?";
    const human: SPost = { id: tid(1), h: "u1", topic: "region", body: q, at: NOW - 3600_000, st: "shown" };
    const low = "저는 한 종목이 전체의 10%를 넘기지 않게 둬요. 어떤 때 지키기 어려웠나요?";
    for (const comment of [false, true]) {
      const st = memStorage();
      await mutateSnapshot(st, "u", NOW, (s) => { s.posts.push(own, human); if (comment) s.comments.push({ id: "c-1", pid: human.id, h: "u1", body: q, at: NOW - 1000, st: "shown" }); });
      const draft: Drafter = async (k, i) => (k === "judge" ? { 판정: (i as { 후보: { 번호: number }[] }).후보.map((c) => ({ 번호: c.번호, 답: true, 자연: true, 어미: true })) } : { candidates: [{ text: low }] });
      const deps = { st, ns: "u" as const, draft, reserve: async () => true, ops: { hidden: new Set<string>(), restored: new Set<string>() }, now: () => NOW };
      if (comment) { await runFollowups(deps, { deadlineAt: NOW + 30_000, cooldown: false }); await runFollowups(deps, { deadlineAt: NOW + 30_000, cooldown: false }); }
      else await runFirstComment(deps, human.id);
      const said = (await readSnapshot(st, "u")).comments.filter((c) => c.ai);
      expect(said).toHaveLength(1);
      const persona = said[0].ai!.p;
      expect(said[0].ai!.voice!.text).not.toBe(low);
      expect(belowOwn(said[0].ai!.voice!.text, personaMax([own], persona))).toBe(false);
    }
  });
  it("사람이 기준을 물었는데 같은 종류를 되묻는 물음은 폐기한다", () => {
    const q = "비중을 다시 맞출 때 어떤 기준으로 정하세요?";
    for (const back of ["정할 때 어떤 방식을 주로 쓰나요?", "보통 어떻게 나누세요?", "어떤 원칙을 두고 계세요?"]) expect(echoes(`저는 쓸 시점부터 따져요. ${back}`, q), back).toBe(true);
    expect(echoes("저는 쓸 시점부터 따져요. 어떤 때 지키기 어려웠나요?", q)).toBe(false);
    expect(replyProblem("저는 돈을 쓸 시점부터 따져서 나눠요. 정할 때 어떤 방식을 주로 쓰나요?", q, q)).toBe("echo");
  });
});
