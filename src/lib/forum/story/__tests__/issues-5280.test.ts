import { describe, expect, it } from "vitest";
import { loadIssues, runFirstComment, runInvestorPosts, type Budget } from "../ai";
import { ISSUE_FALLBACK, articleFromHtml, checkIssueText, checkReaction, matchIssue, pickIssues, publishedFromHtml, type Article, type ArticleReader, type Searcher } from "../issues";
import { checkVoice } from "../voice-check";
import type { Drafter } from "../llm";
import { executeWrite } from "../service";
import { readSnapshot } from "../store";
import { memStorage, okVoice, post, tid, withJudge } from "./helpers";

const NOW = Date.parse("2026-12-30T03:00:00Z");
const ops = { hidden: new Set<string>(), restored: new Set<string>() };
const art = (title: string, date: string | null = "2026-12-30", desc = ""): Article => ({ title, desc, date, host: "example.com" });
const PAGES: Record<string, Article | null> = {
  u1: art("삼성전자, 차세대 메모리 반도체 생산 시작 - 예시신문"),
  u2: art("네이버, AI 클라우드 서비스 새로 선보여", "2026-12-29"),
  u3: art("삼성전자, 오래된 반도체 소식", "2026-12-20"),
  u4: art("삼성전자 반도체 가격 크게 올랐다"),
  u5: art("인공지능 발전에 반도체 공급망 규제 강화"),
  u6: null,
};
const search: Searcher = async () => ({ chunks: Object.keys(PAGES).map((uri) => ({ uri })) });
const article: ArticleReader = async (u) => PAGES[u];
const pages = () => Object.values(PAGES);
const draft: Drafter = async (k, i) => (k === "issue" ? { candidates: [{ text: "주가가 오를 것 같아요" }, { text: "반도체 생산이 어떻게 이어질지 궁금해요" }, { text: "클라우드 서비스가 어떻게 이어질지 궁금해요" }] } : k === "voice" ? okVoice(i) : k === "first" ? { candidates: [{ text: "분야가 한곳에 몰리는지를 기준으로 보는 편이에요. 어떤 기준으로 보세요?" }] } : { text: "" });
const deps = (st = memStorage()) => ({ st, ns: "pv" as const, draft: withJudge(draft), search, article, reserve: async () => true, ops, now: () => NOW });

describe("오늘의 이슈", () => {
  it("기사 제목 그대로만 — 날짜·주체 고유명사·표현이 확인된 것만 남긴다", () => {
    const got = pickIssues(pages(), NOW);
    expect(got.map((x) => x.text)).toEqual(["삼성전자, 차세대 메모리 반도체 생산 시작", "네이버, AI 클라우드 서비스 새로 선보여"]);
    expect(got[0]).toMatchObject({ src: "example.com", tags: ["삼성전자", "AI 및 반도체"], title: "삼성전자, 차세대 메모리 반도체 생산 시작 - 예시신문" });
    for (const t of ["삼성전자 반도체 수요 늘 것으로 보여", "선거 뒤 삼성전자 반도체 정책 변화", "삼성전자 반도체 수율 20% 개선", "삼성전자 반도체 덕에 환율 수혜", "삼성전자 시총 500조 돌파", "용인 SK하이닉스 반도체 건설 현장서 외주 직원 부상", "삼성전자, 영업이익 늘려 새해엔 더 큰 성과 바라본다"]) expect(checkIssueText(t)).toBe(false);
    expect(checkIssueText("삼성전자, CES 2027서 반도체 신제품 공개")).toBe(true);
    expect(checkIssueText("삼성전자, HBM4 반도체 양산 시작")).toBe(true);
  });
  it("제목이 걸리면 설명 첫 문장을 그대로 쓴다", () => {
    const [got] = pickIssues([art("삼성전자 주가 급등", "2026-12-30", "[서울=예시] 홍길동 기자 = 삼성전자가 반도체 생산시설 투자 계획을 밝혔다. 이어 설명했다.")], NOW);
    expect(got.text).toBe("삼성전자가 반도체 생산시설 투자 계획을 밝혔다.");
  });
  it("페이지에서 제목·설명·발행일을 읽는다", () => {
    const html = '<meta property="og:title" content="SK하이닉스, &quot;메모리&quot; 생산 시작"><meta name="description" content="설명"><meta property="article:published_time" content="2026-12-29T23:10:00+09:00">';
    expect(articleFromHtml(html, "www.a.co.kr")).toEqual({ title: 'SK하이닉스, "메모리" 생산 시작', desc: "설명", date: "2026-12-29", host: "a.co.kr" });
    expect(publishedFromHtml("<p>날짜 없음</p>")).toBeNull();
  });
  it("느낌 문장: 전망·권유·새 사실·숫자는 폐기", () => {
    for (const t of ["곧 오를 것 같아요", "저는 더 담아야겠어요", "저는 실적 발표가 궁금해요", "저는 30%가 궁금해요", "반도체가 공개됐어요", "우리 기술이 넓은 세상에 닿는 모습에 마음이 뭉클하네요", "저는 참 좋네요", "제가 가진 대상이 궁금해요", "내 소프트웨어 작업에 필요한 태도인지 궁금해요"]) expect(checkReaction(t, "업체들이 반도체 생산을 시작했어요")).toBe(false);
    expect(checkReaction("반도체 생산이 어떻게 이어질지 궁금해요", "업체들이 반도체 생산을 시작했어요")).toBe(true);
  });
  it("느낌 문장은 물음 어미·기사 낱말·보유 1인칭만", () => {
    const news = "삼성전자, 차세대 메모리 반도체 생산 시작";
    for (const t of ["삼성전자 소식이 궁금해요", "제가 가진 삼성전자의 생산 소식이 궁금하네요"]) expect(checkReaction(t, news)).toBe(true);
    for (const t of ["메모리 쪽이 어떻게 될지 봐요", "메모리 생산이 계속될까요", "삼성전자 소식이 눈에 남아요", "앞으로가 궁금해요", "저는 삼성전자를 써 봐서 궁금해요", "제 일에도 반도체가 필요한지 궁금해요", "저도 메모리 생산을 하면서 궁금해요", "제가 가진 메모리 생산 방향이 궁금해요"]) expect(checkReaction(t, news)).toBe(false);
  });
  it("기사에 있는 제품 이름의 숫자는 허용, 그 밖의 숫자는 폐기", () => {
    const news = "한화에어로스페이스가 개량형 ‘K9A2’ 개발을 마쳤다.";
    expect(checkReaction("제가 가진 한화에어로스페이스의 K9A2 소식이 궁금해요", news)).toBe(true);
    for (const t of ["K9A3 소식이 궁금해요", "한화에어로스페이스 3분기가 궁금해요"]) expect(checkReaction(t, news)).toBe(false);
  });
  it("통과 문장이 없으면 고정 문구로 게시한다(글 수 유지)", async () => {
    const st = memStorage();
    const d = { ...deps(st), draft: (async (k, i) => (k === "issue" ? { candidates: [{ text: "주가가 오를 것 같아요" }] } : draft(k, i))) as Drafter };
    await loadIssues(d, { calls: 0 }, true);
    await runInvestorPosts(d, NOW + 60_000, { calls: 0 }, { ignoreBusinessDay: true });
    const [news] = (await readSnapshot(st, "pv")).posts.filter((p) => p.ai?.voice?.t === "news");
    expect(ISSUE_FALLBACK.some((x) => news.ai?.voice?.text.endsWith(x))).toBe(true);
  });
  it("비중을 조절해야겠다는 계획 말은 폐기, 느낌 문장의 비중 말도 폐기", () => {
    const c = { persona: "gaon" as const, names: [], nums: [], periods: [], target: true, softOut: [] as string[] };
    expect(checkVoice({ text: "제 구성 공유해요. 비중 조절이 필요하다는 생각이 들어요." }, c)).toMatchObject({ ok: false, code: "act" });
    expect(checkReaction("저는 보유 비중이 열 뼛속까지 닿아 궁금해요", "업체들이 반도체 생산을 시작했어요")).toBe(false);
  });
  it("대가가 비중·분야를 정한 말, 빈 이유, 남 일 말투는 폐기", () => {
    const c = { persona: "doam" as const, names: [], nums: [], periods: [], target: true, softOut: [] as string[] };
    expect(checkVoice({ text: "제 구성 공유해요. 스웬슨이 정한 비중을 지키며 담아 봤어요." }, c)).toMatchObject({ ok: false, code: "whyfact" });
    expect(checkVoice({ text: "제 구성 공유해요. 스웬슨 뜻대로 나누고 싶어서 이 분야를 골랐거든요." }, c)).toMatchObject({ ok: false, code: "whyfact" });
    expect(checkVoice({ text: "제 구성 공유해요. 분야 비중을 정해 두고 싶어서 담았어요." }, c)).toMatchObject({ ok: false, code: "whyfact" });
    expect(checkVoice({ text: "제 구성 공유해요. 일반 계좌에서 언제든 뺄 수 있게 골랐거든요." }, { ...c, names: ["삼성전자"] })).toMatchObject({ ok: false, code: "whyfact" });
    expect(checkVoice({ text: "제 구성 공유해요. 환전 시점도 같이 고민하게 되더라고요." }, c)).toMatchObject({ ok: false });
    expect(checkVoice({ text: "제 구성 공유해요. 따로 담아봤네요." }, c)).toMatchObject({ ok: false, code: "vague" });
    expect(checkVoice({ text: "제 구성 공유해요. 제가 가진 종목을 계속 지켜보게 되네요." }, c)).toMatchObject({ ok: false, code: "vague" });
  });
  it("크기 판단은 가장 큰 보유에만, 반대되는 이유·번역투는 폐기", () => {
    const c = { persona: "gaon" as const, names: ["삼성전자"], nums: ["15", "40", "60"], periods: [], target: true, softOut: [] as string[], maxPct: 40 };
    for (const t of ["삼성전자는 15%예요. 이 비중이 큰 것 같아요.", "삼성전자는 15%예요. 한쪽에 많이 쏠려 있어요.", "국내 쪽은 40%예요. 무게가 느껴져요."]) expect(checkVoice({ text: `제 구성 공유해요. ${t}` }, c)).toMatchObject({ ok: false, code: "whyfact" });
    for (const t of ["삼성전자는 40%예요. 이 비중이 큰 것 같아요.", "국내 쪽은 60%예요. 무게가 느껴져요."]) { const r = checkVoice({ text: `제 구성 공유해요. ${t}` }, c); expect(r.ok ? "ok" : r.code).not.toBe("whyfact"); }
    expect(checkVoice({ text: "제 구성 공유해요. 넓게 나누고 싶어서 골랐어요. 계속 한 자리로 모아두려고 해요." }, c)).toMatchObject({ ok: false });
    expect(checkVoice({ text: "제 구성 공유해요. 한쪽이 묵직하다는 점검 결과를 얻었어요." }, c)).toMatchObject({ ok: false, code: "nofeel" });
  });
  it("태그가 맞는 보유가 없으면 매칭하지 않는다", () => {
    const issues = pickIssues(pages(), NOW);
    expect(matchIssue(issues, [{ name: "KB금융", sector: "금융", pct: 100 }])).toBeUndefined();
    expect(matchIssue(issues, [{ name: "SK하이닉스", sector: "AI 및 반도체", pct: 30 }])).toMatchObject({ subj: "AI 및 반도체 분야", pct: 30 });
  });
  it("수집은 하루 1회(캐시, 기업·거시 검색 각 1), 실행당 이슈 글 1개·출처 표기", async () => {
    const st = memStorage();
    let calls = 0;
    const d = { ...deps(st), search: (async () => { calls += 1; return search(""); }) as Searcher };
    const budget: Budget = { calls: 0 };
    await loadIssues(d, budget, true); await loadIssues(d, budget, true);
    expect(calls).toBe(2);
    await runInvestorPosts(d, NOW + 60_000, budget, { ignoreBusinessDay: true });
    const news = (await readSnapshot(st, "pv")).posts.filter((p) => p.ai?.voice?.t === "news");
    expect(news).toHaveLength(1);
    expect(news[0].ai?.trend?.src).toBe("example.com");
    expect(news[0].ai?.voice?.text).toMatch(/%.*(?:반도체 생산|클라우드 서비스)이?가? 어떻게 이어질지 궁금해요\.$/);
    expect(news[0].ai?.voice?.text).not.toContain("오를");
    expect(calls).toBe(2);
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
