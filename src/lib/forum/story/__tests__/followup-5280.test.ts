import { describe, expect, it } from "vitest";
import { askPhrase, honorific, loadIssues, runInvestorPosts, type Budget } from "../ai";
import { aiReserve, answers, followShape, followTargets, ownFact, runFollowups, runTick, topicWords } from "../followup";
import { articleFromHtml, checkIssueText, checkMacroText, macroKind, pickMacroIssues, type Article } from "../issues";
import type { Drafter } from "../llm";
import { mutateSnapshot, readSnapshot } from "../store";
import type { AiBody, SComment, SPost } from "../types";
import { memStorage, okVoice, withJudge } from "./helpers";

const NOW = Date.parse("2026-12-30T03:00:00Z"); // KST 12:00
const NIGHT = Date.parse("2026-12-29T20:00:00Z"); // KST 05:00
const H = 3600_000;
const ops = { hidden: new Set<string>(), restored: new Set<string>() };
const AI: AiBody = { p: "gaon", issue: "", pros: [], cons: [], question: "", voice: { t: "ask", tp: "fx", mo: 6, text: "해외 비중에 대해 궁금한 게 있어요." } };
const aiPost: SPost = { id: "a".repeat(32), h: "ai", topic: "region", ai: AI, at: NOW - 20 * H, st: "shown" };
const humanC = (id: string, at: number, body = "저도 환전 시점이 늘 고민이에요", pid = aiPost.id): SComment => ({ id, pid, h: "u1", body, at, st: "shown" });
const aiC = (id: string, at: number, p: AiBody["p"] = "gaon", pid = aiPost.id): SComment => ({ id, pid, h: "ai", ai: { ...AI, p, voice: { t: "follow", tp: "", mo: 0, text: "x" } }, at, st: "shown" });
const REPLY = "환전 시점은 한 번에 정하기보다 나눠 보는 쪽을 기준으로 삼아요. 어떤 기준으로 정하세요?";
const reply: Drafter = async () => ({ candidates: [{ text: REPLY }] });

async function seed(comments: SComment[], posts: SPost[] = [aiPost]) {
  const st = memStorage();
  await mutateSnapshot(st, "u", NOW, (s) => { s.posts.push(...posts); s.comments.push(...comments); });
  return st;
}
const deps = (st: ReturnType<typeof memStorage>, draft: Drafter = reply, now = () => NOW) => ({ st, ns: "u" as const, draft: withJudge(draft), reserve: async () => true, ops, now });
const opts = { deadlineAt: NOW + 30_000 };

describe("AI 이어 댓글 — 대상", () => {
  it("48시간 안의 사람 댓글이 마지막 AI 댓글보다 새로울 때만, 최신 활동순", async () => {
    const other: SPost = { ...aiPost, id: "b".repeat(32) };
    const st = await seed([humanC("c-1", NOW - 3 * H), humanC("c-2", NOW - 1000, "배당 주기가 궁금해요", other.id)], [aiPost, other]);
    const snap = await readSnapshot(st, "u");
    expect(followTargets(snap, NOW, ops).map((t) => t.post.id)).toEqual([other.id, aiPost.id]);
    expect(followTargets(snap, NOW + 49 * H, ops)).toEqual([]);
  });
  it("AI가 마지막이면 0(AI끼리 연쇄 금지), 쿨다운, 스레드당 AI ≤6, 주제어 없는 호응은 건너뜀", async () => {
    const t = async (cs: SComment[], cooldownMs = H) => followTargets(await readSnapshot(await seed(cs), "u"), NOW, ops, cooldownMs).length;
    expect(await t([humanC("c-1", NOW - 3 * H), aiC("c-a", NOW - 2 * H)])).toBe(0);
    expect(await t([aiC("c-a", NOW - H / 2), humanC("c-1", NOW - 1000)])).toBe(0);
    expect(await t([aiC("c-a", NOW - H / 2), humanC("c-1", NOW - 1000)], 0)).toBe(1);
    expect(await t([...Array.from({ length: 6 }, (_, i) => aiC(`c-a${i}`, NOW - 10 * H + i)), humanC("c-1", NOW - 1000)])).toBe(0);
    expect(await t([humanC("c-1", NOW - 1000, "좋아요 저도요")])).toBe(0);
  });
  it("물음 뒤에 '저도 궁금해요'가 달려도 앞의 물음에 답한다", async () => {
    const cs = [aiC("c-a", NOW - 5 * H), humanC("c-1", NOW - 3 * H, "다들 얼마나 자주 확인하세요?"), { ...humanC("c-2", NOW - 2 * H, "저도 궁금해요"), h: "u2" }];
    const found = followTargets(await readSnapshot(await seed(cs), "u"), NOW, ops);
    expect(found.map((t) => t.human.id)).toEqual(["c-1"]);
    expect(followTargets(await readSnapshot(await seed([...cs, aiC("c-b", NOW - H)]), "u"), NOW, ops, 0)).toEqual([]);
  });
  it("주제어 = 서술어·접속어·종목명을 뺀 낱말", () => {
    expect(topicWords("저도 배당 때문에 삼성전자를 담았어요. 세금은 어떻게 하세요?")).toEqual(["배당", "세금"]);
  });
});

describe("AI 이어 댓글 — 실행", () => {
  it("사람 댓글에 답 1개(주제어 포함), 같은 AI 연속 금지, 두 번째 실행 0", async () => {
    const st = await seed([aiC("c-a", NOW - 5 * H, "gaon"), humanC("c-1", NOW - 1000)]);
    expect(await runFollowups(deps(st), opts)).toMatchObject({ threads: 1, made: 1, calls: 2 }); // 초안 1 + 판정 1
    const added = (await readSnapshot(st, "u")).comments.filter((c) => c.ai && c.at === NOW);
    expect(added).toHaveLength(1);
    expect(added[0].ai?.p).not.toBe("gaon");
    expect(added[0].ai?.voice).toMatchObject({ t: "follow", text: expect.stringContaining("환전") });
    expect(await runFollowups(deps(st), opts)).toMatchObject({ threads: 0, made: 0, calls: 0 });
  });
  it("주제어가 없는 답·권유 답·관찰 말투는 버리고 3회 뒤 코드가 쓴 답", async () => {
    for (const text of ["그 마음 저도 알 것 같아요.", "환전은 지금 사는 게 좋아요.", "환전은 나눠서 하는 편이 마음은 편하더군요.", "환전 시점을 챙기는 좋은 선택이네요."]) {
      const st = await seed([humanC("c-1", NOW - 1000)]);
      expect(await runFollowups(deps(st, async () => ({ candidates: [{ text }] })), opts), text).toMatchObject({ made: 1, calls: 3 });
      expect((await readSnapshot(st, "u")).comments.find((c) => c.ai)?.ai?.voice?.text, text).not.toBe(text);
    }
  });
  it("하지 않은 행동·빈 공감·물음 없는 답은 폐기", () => {
    expect(followShape(REPLY)).toBeNull();
    expect(followShape("기존 내용과 다른지 직접 비교해보는 중이에요. 저도 궁금해서 자꾸 보게 되네요.")).toBe("acting");
    expect(followShape("환전 시점은 저도 늘 궁금해요. 어떤 기준으로 정하세요?")).toBe("empty");
    expect(followShape("환전 시점은 저 역시 잘 모르겠네요. 어떻게 하세요?")).toBe("empty");
    expect(followShape("환전 시점은 나눠 보는 편이에요.")).toBe("shape");
  });
  it("글쓴 AI가 비중 물음에 답하면 카드의 가상 비중 한 문장을 코드가 넣는다", async () => {
    const post: SPost = { ...aiPost, attach: { kind: "holdings", items: [{ ticker: "005930", pct5: 35 }, { ticker: "360750", pct5: 20 }], otherPct5: 45 } };
    expect(ownFact(post, "gaon", "비중 기준이 궁금해요")).toMatch(/^제 구성에서 .+ 비중은 35%예요\.$/);
    expect(ownFact(post, "daon", "비중 기준이 궁금해요")).toBeUndefined();
    const st = await seed([humanC("c-1", NOW - 1000, "분야 비중은 어떤 기준으로 정하세요")], [post]);
    expect(await runFollowups(deps(st, async () => ({ candidates: [{ text: "비중은 한쪽에 몰리지 않는지를 기준으로 봐요. 어떤 계기로 그렇게 정하셨어요?" }] })), opts)).toMatchObject({ made: 1 });
    expect((await readSnapshot(st, "u")).comments.find((c) => c.ai)?.ai?.voice?.text).toMatch(/기준으로 봐요\. 제 구성에서 .+ 35%예요\. 어떤 계기로 그렇게 정하셨어요\?$/);
  });
  it("물음에 답하지 않은 말은 폐기", () => {
    expect(followShape("저는 이 비중을 정할 때 제 생각을 먼저 살펴봐요. 어떻게 정하셨어요?")).toBe("empty");
    expect(followShape("저는 일상을 살피며 장기 관점을 유지해요. 어떤 주기를 두시나요?")).toBe("empty");
    expect(answers("점검 주기는 어떻게 두세요", "분기에 한 번쯤 다시 보는 편이에요.")).toBe(true);
    expect(answers("점검 주기는 어떻게 두세요", "마음 편한 쪽으로 두는 편이에요.")).toBe(false);
    expect(answers("어느 정도까지 편하세요", "가장 큰 것은 전체의 30%를 넘지 않게 두는 편이에요.")).toBe(true);
    expect(answers("어느 정도까지 편하세요", "가장 큰 것이 넘기지 않게 두는 편이에요.")).toBe(false);
    expect(answers("어느 정도까지 편하세요", "개별 비중을 나누는 방식이에요.")).toBe(false);
  });
  it("틱당 3스레드, 일 상한·전역 70% 초과면 중지", async () => {
    const posts = [0, 1, 2, 3, 4].map((i) => ({ ...aiPost, id: String(i).repeat(32) }));
    const st = await seed(posts.map((p, i) => humanC(`c-${i}`, NOW - 1000 - i, undefined, p.id)), posts);
    expect(await runFollowups(deps(st), opts)).toMatchObject({ threads: 3, made: 3 });
    st.counters.set("rl:forum:u:follow:2026-12-30", 40);
    expect(await runFollowups(deps(st), opts)).toMatchObject({ made: 0, skipped: "daily" });
    expect(await runFollowups(deps(st), { ...opts, usage: async () => 0.71 })).toMatchObject({ made: 0, skipped: "usage" });
  });
  it("틱: KST 07시 전에는 0, 잠금으로 간격 안 두 번째 0", async () => {
    const st = await seed([humanC("c-1", NOW - 1000)]);
    expect(await runTick(deps(st, reply, () => NIGHT), opts)).toBeNull();
    expect(await runTick(deps(st), opts)).toMatchObject({ made: 1 });
    expect(await runTick(deps(st), opts)).toBeNull();
  });
  it("틱: pv는 시간대 제한 없이, 같은 잠금 안에서 앞일(정기 글)을 먼저 실행", async () => {
    const st = memStorage();
    let ran = 0;
    const d = { ...deps(st, reply, () => NIGHT), ns: "pv" as const };
    expect(await runTick(d, opts, async () => { ran += 1; })).toMatchObject({ threads: 0 });
    expect(await runTick(d, opts, async () => { ran += 1; })).toBeNull();
    expect(ran).toBe(1);
  });
  it("자동화 호출 일 예산 150 — 넘으면 예약 0(사람 글 L3 예약과 별개)", async () => {
    const st = memStorage();
    let n = 0;
    const r = aiReserve(st, "u", async () => { n += 1; return true; }, () => NOW);
    st.counters.set("rl:forum:u:aicalls:2026-12-30", 149);
    expect([await r(), await r()]).toEqual([true, false]);
    expect(n).toBe(1);
    expect(st.counters.get("rl:forum:u:aicalls:2026-12-30")).toBe(150);
  });
});

describe("말투 — 'N에 대해 궁금한 게 있어요'", () => {
  it("N이/가 궁금한 → N에 대해, 제가·내가·다른 말은 그대로", () => {
    expect(askPhrase("내 펀드 비중이 궁금한 게 있어요.")).toBe("내 펀드 비중에 대해 궁금한 게 있어요.");
    expect(askPhrase("국내·해외 비율이 궁금한 게 있어요")).toBe("국내·해외 비율에 대해 궁금한 게 있어요");
    expect(askPhrase("배당 주기가 궁금한 점이 있어요")).toBe("배당 주기에 대해 궁금한 점이 있어요");
    for (const t of ["제가 궁금한 게 있어요", "환율 때문에 궁금한 게 있어요", "비중에 대해 궁금한 게 있어요", "차이 궁금한 게 있어요"]) expect(askPhrase(t)).toBe(t);
    expect(honorific("내 비중이 궁금한 게 있어요")).toBe("제 비중에 대해 궁금한 게 있어요");
  });
});

const art = (title: string, desc = "", date = "2026-12-30"): Article => ({ title, desc, date, host: "example.com" });
describe("거시 이슈", () => {
  it("전망 말 '올 수도'는 폐기, 이중 인코딩 따옴표는 푼다", () => {
    expect(checkIssueText("마이크로소프트 AI 대표 “내년 통제 상실 올 수도”")).toBe(false);
    expect(articleFromHtml('<meta property="og:title" content="삼성전자 &amp;quot;메모리&amp;quot; 생산">', "a.com")?.title).toBe('삼성전자 "메모리" 생산');
  });
  it("금리·물가·유가·제재는 통과, 공식 지표 수치는 통과, 전망·시장 가격·사상자·폭력·국내 정치는 폐기", () => {
    for (const t of ["한국은행, 기준금리 동결 결정", "미국 소비자물가 지표 발표", "OPEC, 원유 감산 연장 합의", "12월 소비자물가 상승률 2.9%…통계청 발표", "미국, 구리 관세 15% 부과 결정", "한국은행, 기준금리 2.5% 동결", "12월 수출 600억달러로 집계", "미국, 러시아 원유 제재 확대 발표"]) expect(checkMacroText(t), t).toBe(true);
    for (const t of ["한국은행, 기준금리 추가 인하 전망", "국제 유가 배럴당 80달러 넘어", "원·달러 환율 1325원 마감", "국채 금리 4% 넘어", "연준, 기준금리 4.75% 전망", "반도체 기업 영업이익 30% 늘어", "연준 결정에 코스피 출렁", "러시아 공습에 우크라이나 곡물 수출 차질", "대통령, 한국은행 총재와 금리 논의"]) expect(checkMacroText(t), t).toBe(false);
    expect([macroKind("연준, 금리 동결"), macroKind("원화 환율 제도 개편"), macroKind("소비자물가 지표 발표")]).toEqual(["rate", "fx", "cycle"]);
  });
  it("기사 설명에 사상자 말이 있으면 제목이 깨끗해도 폐기, 주체 없으면 폐기", () => {
    expect(pickMacroIssues([art("러시아 곡물 수출 항구 운영 중단", "공격으로 사망자가 나왔다.")], NOW)).toEqual([]);
    expect(pickMacroIssues([art("해상 공급망 지연 길어져")], NOW)).toEqual([]);
    expect(pickMacroIssues([art("올해 소비자물가 2.7% 상승 ‘3년만에 최고’")], NOW)).toMatchObject([{ macro: "cycle" }]);
    expect(pickMacroIssues([art("한국은행, 기준금리 동결 결정")], NOW)).toMatchObject([{ macro: "rate", src: "example.com", date: "2026-12-30", tags: [] }]);
  });
  it("정기 글이 회차 목표(2)보다 적으면 1회만 더 실행해 채운다", async () => {
    const st = memStorage();
    let fail = true;
    let voices = 0;
    const draft: Drafter = async (k, i) => (k === "voice" ? (fail && (voices += 1) > 1 ? {} : okVoice(i)) : {});
    let n = 0; // 구성 난수 고정 — 무작위면 stub 문장이 구성에 따라 검사에 걸려 간헐 실패
    const d = { st, ns: "pv" as const, draft, reserve: async () => true, ops, now: () => NOW, rand: () => ((n += 1) * 0.37) % 1 };
    const run = () => runInvestorPosts(d, NOW + 60_000, { calls: 0 }, { ignoreBusinessDay: true });
    expect(await run()).toBe(1);
    fail = false;
    expect(await run()).toBe(1);
    expect(await run()).toBe(0);
    expect((await readSnapshot(st, "pv")).posts).toHaveLength(2);
  });
  it("거시 글: 가온이 쓰고 구성 연결 문장은 코드, 이슈 글은 종류별 하루 1개(최대 2)", async () => {
    const st = memStorage();
    const pages: Record<string, Article> = { m1: art("한국은행, 기준금리 동결 결정"), c1: art("삼성전자, 차세대 메모리 반도체 생산 시작") };
    let draws = 0;
    const draft: Drafter = async (k, i) => (k === "voice" ? okVoice(i) : k === "issue" ? { candidates: [] } : {});
    const at = (now: number) => ({ st, ns: "pv" as const, draft, search: async (p: string) => ({ chunks: [{ uri: p.includes("경제 기사") ? "m1" : "c1" }] }), article: async (u: string) => pages[u], reserve: async () => true, ops, now: () => now, rand: () => ((draws += 1) * 0.37) % 1 });
    const budget: Budget = { calls: 0 };
    await loadIssues(at(NOW), budget, true);
    for (const t of [NOW, NOW + 4 * H]) await runInvestorPosts(at(t), t + 60_000, budget, { ignoreBusinessDay: true });
    const news = (await readSnapshot(st, "pv")).posts.filter((p) => p.ai?.trend?.src === "example.com");
    const macro = news.filter((p) => p.ai?.trend?.text.startsWith("한국은행"));
    expect(macro).toHaveLength(1);
    expect(macro[0].ai?.p).toBe("gaon");
    expect(macro[0].ai?.voice?.text).toMatch(/^금리 소식이라 제 구성부터 다시 열어 봤어요\. .*\d+%/);
    expect(news.length).toBeLessThanOrEqual(2);
  });
});
