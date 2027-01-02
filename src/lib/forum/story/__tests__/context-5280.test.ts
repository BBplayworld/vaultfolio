import { describe, expect, it } from "vitest";
import { checkReply, runFirstComment } from "../ai";
import type { Drafter } from "../llm";
import { missesContext, postContext, shareLines } from "../post-context";
import { fallbackReply, replyProblem } from "../reply-shape";
import { mutateSnapshot, readSnapshot } from "../store";
import type { Attach, SPost } from "../types";
import { memStorage, tid } from "./helpers";

const NOW = Date.parse("2026-12-30T03:00:00Z");
const ATTACH: Attach = { kind: "holdings", items: [{ ticker: "000660" }, { ticker: "NVDA" }, { ticker: "AAPL" }] };
const CASES: [string, string, Attach | undefined, RegExp][] = [
  ["물음 없는 공유 글 + 종목", "5년째 장투중인데 포트폴리오 공유해요", ATTACH, /SK하이닉스|엔비디아|애플|5년/],
  ["종목만 첨부", "제 구성이에요", ATTACH, /SK하이닉스|엔비디아|애플/],
  ["기간만", "어느덧 3년째 투자하고 있어요", undefined, /3년/],
  ["물음 글 + 종목", "비중은 어떤 기준으로 나누세요?", ATTACH, /SK하이닉스|엔비디아|애플/],
];
const ops = { hidden: new Set<string>(), restored: new Set<string>() };

async function comment(body: string, attach: Attach | undefined, candidates: string[]) {
  const st = memStorage();
  const p: SPost = { id: tid(1), h: "u1", topic: "dividend", body, at: NOW - 3600_000, st: "shown", ...(attach ? { attach } : {}) };
  await mutateSnapshot(st, "u", NOW, (s) => { s.posts.push(p); });
  const draft: Drafter = async (k, i) => (k === "judge" ? { 판정: (i as { 후보: { 번호: number }[] }).후보.map((c) => ({ 번호: c.번호, 답: true, 자연: true, 어미: true })) } : { candidates: candidates.map((text) => ({ text })) });
  await runFirstComment({ st, ns: "u", draft, reserve: async () => true, ops, now: () => NOW }, p.id);
  return (await readSnapshot(st, "u")).comments[0].ai!.voice!.text;
}

describe("첫 댓글은 글 내용을 짚는다", () => {
  it.each(CASES)("고정 답: %s", async (_n, body, attach, word) => {
    const text = await comment(body, attach, []);
    expect(text).toMatch(word);
    const ctx = postContext(body, attach);
    const r = checkReply({ text }, "first", "gaon", [body], [...ctx.sectors, ...ctx.names], ctx.allow);
    expect(r.ok ? "" : `${r.code}:${r.hit ?? ""}`).toBe("");
  });
  it.each(CASES.slice(0, 3))("틀의 모든 문장이 검사를 통과한다: %s", (_n, body, attach) => {
    const ctx = postContext(body, attach);
    expect(shareLines(ctx).length).toBeGreaterThan(0);
    for (const text of shareLines(ctx)) {
      const r = checkReply({ text }, "first", "gaon", [body], [...ctx.sectors, ...ctx.names], ctx.allow);
      expect(r.ok ? "" : `${r.code}:${r.hit ?? ""} ${text}`).toBe("");
      expect(replyProblem(text, body, `${body} ${ctx.sectors.join(" ")}`), text).toBeNull();
      expect(text).not.toMatch(/\d\s?%|추천|사세요|파세요/);
    }
  });
  it("글을 짚은 LLM 답은 그대로 쓴다", async () => {
    const good = "5년째 SK하이닉스와 엔비디아, 애플을 함께 담아 오셨군요. 처음 이 세 곳을 고른 계기가 있으셨나요?";
    expect(await comment("5년째 장투중인데 포트폴리오 공유해요", ATTACH, [good])).toBe(good);
  });
  it("실측에서 나온 글과 무관한 % 규칙·일반론은 쓰지 않는다", async () => {
    for (const bad of ["한 종목은 20%를 넘기지 않게 지키는 편이거든요. 이런 구성을 유지하면서 어떤 때 지키기 어려웠나요?", "저는 새 이야기를 들으면 담은 이유부터 맞춰 봐요. 처음에는 어떤 계기였나요?"]) {
      const text = await comment("5년째 장투중인데 포트폴리오 공유해요", ATTACH, [bad]);
      expect(text).not.toBe(bad);
      expect(missesContext(text, postContext("5년째 장투중인데 포트폴리오 공유해요", ATTACH))).toBe(false);
    }
  });
  it("글에 없는 종목명은 계속 폐기한다", () => {
    const ctx = postContext("제 구성이에요", ATTACH);
    const r = checkReply({ text: "삼성전자도 함께 보시는군요. 어떤 계기로 고르셨어요?" }, "first", "gaon", ["제 구성이에요"], ctx.sectors, ctx.allow);
    expect(r.ok).toBe(false);
  });
  it("대상이 없으면 일반 문장을 쓴다", () => {
    const t = fallbackReply("안녕하세요", [], "a", 0, postContext("안녕하세요"), true)!;
    expect(t).toMatch(/^(저라면|저는|제 경우에는)/);
  });
});

describe("크기를 묻지 않은 물음 글", () => {
  it("'얼마나 오래'에 % 규칙으로 답하면 폐기하고, 고정 답은 때를 말한다", () => {
    const q = "수익률 범위도 함께 올려 봐요. 다들 얼마나 오래 들고 가세요?";
    expect(replyProblem("한 종목은 20%를 넘기지 않게 잡아요. 처음 고를 때 어떤 기준을 두셨나요?", q, q)).not.toBeNull();
    const t = fallbackReply(q, [], "a")!;
    expect(t).not.toMatch(/%/);
    expect(t).toMatch(/날|달|해|때/);
  });
});
