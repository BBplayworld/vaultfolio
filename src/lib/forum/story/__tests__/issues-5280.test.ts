import { describe, expect, it } from "vitest";
import { loadIssues, runFirstComment, runInvestorPosts, type Budget } from "../ai";
import { checkIssueText, checkReaction, matchIssue, parseIssues, publishedFromHtml, verifyIssues, type Grounded, type Searcher } from "../issues";
import { checkVoice } from "../voice-check";
import type { Drafter } from "../llm";
import { executeWrite } from "../service";
import { readSnapshot } from "../store";
import { memStorage, okVoice, post, tid } from "./helpers";

const NOW = Date.parse("2026-12-30T03:00:00Z");
const ops = { hidden: new Set<string>(), restored: new Set<string>() };
const LINES = [
  "2026-12-30|AI 및 반도체|국내 업체들이 차세대 메모리 반도체 생산을 시작했어요",
  "2026-12-29|AI 및 소프트웨어|여러 기업이 AI 클라우드 서비스를 새로 선보였어요",
  "2026-12-20|AI 및 반도체|오래된 반도체 소식을 알렸어요",
  "2026-12-30|AI 및 반도체|반도체 가격이 크게 올랐어요",
  "2026-12-30|방산 및 우주항공|반도체 장비가 공개됐어요",
  "2026-12-30|AI 및 반도체|출처 없는 반도체 공장이 문을 열었어요",
];
const grounded: Grounded = { text: LINES.join("\n"), chunks: [{ title: "www.example.com" }], supports: LINES.slice(0, 5).map((l) => ({ text: l, chunks: [0] })) };
const search: Searcher = async () => grounded;
const draft: Drafter = async (k, i) => (k === "issue" ? { candidates: [{ text: "주가가 오를 것 같아요" }, { text: "저는 이 소식이 계속 눈에 남아요" }] } : k === "voice" ? okVoice(i) : k === "first" ? { candidates: [{ text: "저도 그 점이 궁금했어요. 어떤 기준으로 보세요?" }] } : { text: "" });
const deps = (st = memStorage()) => ({ st, ns: "pv" as const, draft, search, reserve: async () => true, ops, now: () => NOW });

describe("오늘의 이슈", () => {
  it("출처·날짜·태그·표현이 확인된 줄만 남긴다", () => {
    const got = parseIssues(grounded, NOW);
    expect(got.map((x) => x.tags[0])).toEqual(["AI 및 반도체", "AI 및 소프트웨어"]);
    expect(got[0].src).toBe("example.com");
    for (const t of ["반도체 수요가 늘 것으로 보였어요", "선거 뒤 반도체 정책이 바뀌었어요", "반도체 업체 주가가 움직였어요"]) expect(checkIssueText(t)).toBe(false);
  });
  it("느낌 문장: 전망·권유·새 사실·숫자는 폐기", () => {
    for (const t of ["곧 오를 것 같아요", "저는 더 담아야겠어요", "저는 실적 발표가 궁금해요", "저는 30%가 궁금해요", "반도체가 공개됐어요"]) expect(checkReaction(t, "업체들이 반도체 생산을 시작했어요")).toBe(false);
    expect(checkReaction("저는 이 소식이 계속 눈에 남아요", "업체들이 반도체 생산을 시작했어요")).toBe(true);
  });
  it("발행일이 확인되지 않거나 오래된 기사는 버린다", async () => {
    const list = parseIssues(grounded, NOW);
    const links = new Map(list.map((x, n) => [x.text, `u${n}`]));
    const got = await verifyIssues(list, links, async (u) => (u === "u0" ? publishedFromHtml('<meta property="article:published_time" content="2026-12-29T23:10:00+09:00">') : publishedFromHtml('<meta property="article:published_time" content="2026-10-08T09:00:00+09:00">')), NOW);
    expect(got.map((x) => x.date)).toEqual(["2026-12-29"]);
    expect(publishedFromHtml("<p>날짜 없음</p>")).toBeNull();
  });
  it("비중을 조절해야겠다는 계획 말은 폐기, 느낌 문장의 비중 말도 폐기", () => {
    const c = { persona: "gaon" as const, names: [], nums: [], periods: [], target: true, softOut: [] as string[] };
    expect(checkVoice({ text: "제 구성 공유해요. 비중 조절이 필요하다는 생각이 들어요." }, c)).toMatchObject({ ok: false, code: "act" });
    expect(checkReaction("저는 보유 비중이 열 뼛속까지 닿아 궁금해요", "업체들이 반도체 생산을 시작했어요")).toBe(false);
  });
  it("태그가 맞는 보유가 없으면 매칭하지 않는다", () => {
    const issues = parseIssues(grounded, NOW);
    expect(matchIssue(issues, [{ name: "KB금융", sector: "금융", pct: 100 }])).toBeUndefined();
    expect(matchIssue(issues, [{ name: "삼성전자", sector: "AI 및 반도체", pct: 30 }])).toMatchObject({ subj: "AI 및 반도체 분야", pct: 30 });
  });
  it("수집은 하루 1회(캐시), 이슈 글은 하루 최대 1개·출처 표기", async () => {
    const st = memStorage();
    let calls = 0;
    const d = { ...deps(st), search: (async () => { calls += 1; return grounded; }) as Searcher };
    const budget: Budget = { calls: 0 };
    await loadIssues(d, budget, true); await loadIssues(d, budget, true);
    expect(calls).toBe(1);
    await runInvestorPosts(d, NOW + 60_000, budget, { ignoreBusinessDay: true });
    const news = (await readSnapshot(st, "pv")).posts.filter((p) => p.ai?.voice?.t === "news");
    expect(news).toHaveLength(1);
    expect(news[0].ai?.trend?.src).toBe("example.com");
    expect(news[0].ai?.voice?.text).toMatch(/%.*저는 이 소식이 계속 눈에 남아요\.$/);
    expect(news[0].ai?.voice?.text).not.toContain("오를");
    expect(calls).toBe(1);
  });
  it("검색 실패·태그 불일치면 이슈 글 없이 기존대로", async () => {
    const st = memStorage();
    const n = await runInvestorPosts({ ...deps(st), search: async () => { throw new Error("x"); } }, NOW + 60_000, { calls: 0 }, { ignoreBusinessDay: true });
    expect(n).toBeGreaterThan(0);
    expect((await readSnapshot(st, "pv")).posts.some((p) => p.ai?.voice?.t === "news")).toBe(false);
  });
  it("첫 댓글: 첨부 분야와 맞는 이슈가 있을 때만 출처 줄을 덧붙인다", async () => {
    const st = memStorage();
    await executeWrite(st, "pv", await post(1, NOW, { attach: { kind: "sector", buckets: [{ key: "AI 및 반도체", pct5: 60 }, { key: "ETF/펀드", pct5: 40 }], otherPct5: 0 } }), { now: NOW, ops, resumeAfter: null });
    const d = deps(st);
    await loadIssues(d, { calls: 0 }, true);
    expect(await runFirstComment(d, tid(1))).toBe(true);
    expect((await readSnapshot(st, "pv")).comments[0].ai?.voice?.text).toContain("(example.com, 12/30)");
  });
  it("분야·비중 이유를 계좌에 붙인 문장은 폐기", () => {
    const r = checkVoice({ text: "제 구성 공유해요. 분야 비중을 정해 두고 싶어서 일반 계좌로 골랐어요." }, { persona: "doam", names: [], nums: [], periods: [], target: true, softOut: [] });
    expect(r).toMatchObject({ ok: false, code: "whyfact" });
  });
});
