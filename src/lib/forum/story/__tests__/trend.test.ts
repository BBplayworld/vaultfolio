// 5.280 — 최신 동향: 기관별 피드 파서(fixture)·수집 가드·text 검사·가상 투자자 글 통합(attach·trend·투영)
import { describe, expect, it } from "vitest";
import { projectFeed } from "../project";
import { runInvestorPosts } from "../ai";
import { readSnapshot } from "../store";
import { PORTFOLIO_DISCLAIMER, VIRTUAL_PORTFOLIOS } from "../portfolio";
import { newTrendStats, TREND_PREF, TREND_SOURCES, checkTrendText, fetchInst, parseFeed, pickRecent, pickTrendSource, type FetchFn } from "../trend";
import type { FeedPost } from "../types";
import { memStorage } from "./helpers";

// 연준: 실제 press_all.xml 형식(CDATA·GMT pubDate) 발췌
const FED = `<?xml version="1.0" encoding="utf-8" ?><rss version="2.0"><channel><title>FRB</title>
<item><title>Federal Reserve Board announces that its additional capital requirement will be maintained at 2026 levels</title><link><![CDATA[https://www.federalreserve.gov/x.htm]]></link><description><![CDATA[x]]></description><pubDate><![CDATA[Mon, 21 Dec 2026 21:00:00 GMT]]></pubDate></item>
<item><title>Federal Reserve Board invites comment on proposal to update thresholds</title><pubDate><![CDATA[Fri, 11 Dec 2026 15:00:00 GMT]]></pubDate></item>
<item><title>오래된 발표</title><pubDate>Mon, 01 Jun 2026 00:00:00 GMT</pubDate></item></channel></rss>`;
// 한국은행·금융위: RSS 2.0 일반 형식(실제 피드는 미검증 — 파서 호환 확인용 합성 fixture)
const BOK = `<rss version="2.0"><channel><item><title><![CDATA[금융안정 상황 점검 결과]]></title><pubDate>Tue, 29 Dec 2026 01:00:00 +0900</pubDate></item></channel></rss>`;
const FSC_ATOM = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>배당 절차 개선 방안 발표</title><updated>2026-12-28T10:00:00+09:00</updated></entry></feed>`;
const NOW = Date.parse("2026-12-29T03:00:00Z"); // 수 KST 12:00

describe("피드 파서", () => {
  it("연준 RSS: 제목·KST 날짜만, 최신순", () => {
    const r = parseFeed(FED);
    expect(r.map((x) => x.date)).toEqual(["2026-12-22", "2026-12-12", "2026-06-01"]);
    expect(r[0].title).toContain("Federal Reserve Board announces");
    expect(JSON.stringify(r)).not.toMatch(/https?:|link|description/);
  });
  it("한국은행 RSS·금융위 Atom", () => {
    expect(parseFeed(BOK)).toEqual([{ title: "금융안정 상황 점검 결과", date: "2026-12-29" }]);
    expect(parseFeed(FSC_ATOM)).toEqual([{ title: "배당 절차 개선 방안 발표", date: "2026-12-28" }]);
  });
  it("깨진·빈 피드는 빈 배열", () => { expect(parseFeed("")).toEqual([]); expect(parseFeed("<rss><item><title>x</title></item></rss>")).toEqual([]); });
  it("최근 14일 안만 고른다", () => {
    expect(pickRecent(parseFeed(FED), NOW)?.date).toBe("2026-12-22");
    expect(pickRecent(parseFeed(FED), NOW + 40 * 86_400_000)).toBeNull();
  });
});

describe("수집 가드", () => {
  const ok = (xml: string): FetchFn => async () => ({ ok: true, text: async () => xml });
  it("허용 호스트·https만, url 미확정(금융위)·HTTP 오류·예외는 null", async () => {
    expect((await fetchInst("fed", ok(FED), NOW))?.item.date).toBe("2026-12-22");
    expect((await fetchInst("fsc", ok(FSC_ATOM), NOW))?.item.title).toBe("배당 절차 개선 방안 발표"); // 주소 확정(안내 원문 fid=0111)
    expect(await fetchInst("fed", async () => ({ ok: false, text: async () => "" }), NOW)).toBeNull();
    expect(await fetchInst("fed", async () => { throw new Error("net"); }, NOW)).toBeNull();
    for (const s of Object.values(TREND_SOURCES)) if (s.url) { expect(new URL(s.url).protocol).toBe("https:"); expect(new URL(s.url).hostname).toBe(s.host); }
  });
  it("페르소나 우선순위대로 첫 유효 기관, 전부 실패면 null", async () => {
    const calls: string[] = [];
    const f: FetchFn = async (url) => { calls.push(url); return url.includes("federalreserve") ? { ok: true, text: async () => FED } : { ok: false, text: async () => "" }; };
    expect((await pickTrendSource("daon", f, NOW))?.inst).toBe("fed");
    expect(TREND_PREF.gaon[0]).toBe("fed");
    expect(await pickTrendSource("daon", async () => ({ ok: false, text: async () => "" }), NOW)).toBeNull();
  });
});

describe("원천별 수집 결과 건수(본문 0)", () => {
  it("ok·empty·fail·skip만 센다", async () => {
    const stats = newTrendStats();
    await fetchInst("fed", async () => ({ ok: true, text: async () => FED }), NOW, stats);
    await fetchInst("fed", async () => ({ ok: true, text: async () => "<rss/>" }), NOW, stats);
    await fetchInst("fed", async () => ({ ok: false, text: async () => "" }), NOW, stats);
    await fetchInst("fed", async () => { throw new Error("x"); }, NOW, stats);
    await fetchInst("fsc", async () => ({ ok: false, text: async () => "" }), NOW, stats);
    expect(stats.fed).toEqual({ ok: 1, empty: 1, fail: 2, skip: 0 });
    expect(stats.fsc.fail).toBe(1);
    expect(JSON.stringify(stats)).not.toMatch(/Federal|title/);
  });
});

describe("동향 text 검사", () => {
  const title = "Federal Reserve Board announces that its additional capital requirement will be maintained";
  it("정상: 과거형 사실 1문장", () => { expect(checkTrendText("연준이 대형 은행의 추가 자본 요건을 유지한다고 밝혔어요", title)).toEqual({ ok: true, text: "연준이 대형 은행의 추가 자본 요건을 유지한다고 밝혔어요" }); });
  it.each([
    ["숫자", "연준이 기준금리를 3.5%로 정했어요"], ["숫자(한글 수량)", "한국은행이 두 번째 점검을 알렸어요 3번"], ["URL", "자세한 내용은 www.fed.gov에서 밝혔어요"],
    ["전망", "금융위가 배당 제도를 바꿀 것으로 보인다고 밝혔어요"], ["예측", "연준이 금리 인하를 예고할 전망이라고 밝혔어요"], ["미래형", "한국은행이 내년에 점검할 예정이라고 알렸어요"],
    ["현재형", "연준이 자본 요건을 유지한다"], ["두 문장", "연준이 밝혔어요. 한국은행도 알렸어요"], ["길이", "가".repeat(61) + "했어요"], ["빈 값", ""], ["비문자", 12],
  ])("폐기: %s", (_n, t) => { expect(checkTrendText(t, title).ok).toBe(false); });
  it("원문과 12자 연속 일치하면 폐기", () => {
    expect(checkTrendText("금융안정 상황 점검 결과 및 향후 과제를 한국은행이 알렸어요", "금융안정 상황 점검 결과 및 향후 과제").ok).toBe(false);
  });
});

describe("가상 투자자 글: 가상 구성 attach + 동향 줄", () => {
  const T0 = Date.parse("2026-12-24T07:00:00Z");
  const GOOD = { issue: "여러 회사를 묶은 상품에서 분배금을 어떻게 볼지가 쟁점이에요", pros: ["여러 회사의 배당이 모여 들어온다는 점을 안정감으로 보는 쪽이 있어요", "개별 회사 소식에 덜 흔들린다는 점을 중요하게 보는 쪽이 있어요"], cons: ["회사마다 사정이 달라 분배금이 해마다 들쭉날쭉하다고 보는 쪽이 있어요", "운용 보수가 분배금을 조금씩 줄인다는 점을 짚는 쪽이 있어요"], question: "묶음 상품의 분배금은 회사 배당과 어떻게 다르게 보시나요?" };
  const ops = { hidden: new Set<string>(), restored: new Set<string>() };
  const base = (st: ReturnType<typeof memStorage>, draft: (k: string, i: object) => Promise<unknown>, trend = true) => ({
    st, ns: "u" as const, draft: draft as never, reserve: async () => true, ops, now: () => T0,
    ...(trend ? { trend: async () => ({ inst: "fed" as const, item: { title: "Federal Reserve Board announces that its additional capital requirement will be maintained", date: "2026-12-28" } }) } : {}),
  });
  it("attach(5종목·각 20%)와 trend(src·date 시스템 기입)가 저장되고, 응답은 ETF 성격명·가나다순", async () => {
    const st = memStorage();
    const seen: string[] = [];
    const n = await runInvestorPosts(base(st, async (k) => { seen.push(k); return k === "trend" ? { text: "연준이 대형 은행의 자본 요건을 유지한다고 밝혔어요" } : GOOD; }), T0 + 60_000);
    expect(n).toBe(3);
    expect(seen.filter((k) => k === "trend")).toHaveLength(3);
    const snap = await readSnapshot(st, "u");
    for (const p of snap.posts) {
      expect(p.attach).toMatchObject({ kind: "holdings", otherPct5: 0 });
      if (p.attach?.kind === "holdings") { expect(p.attach.items).toHaveLength(5); expect(p.attach.items.every((i) => i.pct5 === 20)).toBe(true); }
      expect(p.ai?.trend).toEqual({ text: "연준이 대형 은행의 자본 요건을 유지한다고 밝혔어요", src: "미국 연준", date: "2026-12-28" });
    }
    const feed = projectFeed(snap, { now: T0 + 70_000, ops, switchOn: true, paused: null, resumeAfter: null });
    const daon = (feed.posts as FeedPost[]).find((p) => p.ai?.p === "daon")!;
    if (daon.attach?.kind !== "holdings") throw new Error("attach");
    const names = daon.attach.items.map((i) => i.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "ko")));
    expect(names.join("|")).toContain("미국 S&P500 추종 ETF");
    expect(names.join("|")).not.toMatch(/TIGER|KODEX/);
    expect(JSON.stringify(feed)).not.toMatch(/quantity|avgPrice|"sig"/);
  });
  it("동향 수집 실패·검사 폐기면 trend 없이 글만 게시(구성은 유지)", async () => {
    const st = memStorage();
    await runInvestorPosts(base(st, async (k) => (k === "trend" ? { text: "금리를 3% 올릴 전망이에요" } : GOOD)), T0 + 60_000);
    const snap = await readSnapshot(st, "u");
    expect(snap.posts).toHaveLength(3);
    expect(snap.posts.every((p) => !p.ai?.trend && p.attach)).toBe(true);
    const st2 = memStorage();
    await runInvestorPosts({ ...base(st2, async () => GOOD), trend: async () => null }, T0 + 60_000);
    expect((await readSnapshot(st2, "u")).posts.every((p) => !p.ai?.trend)).toBe(true);
  });
  it("가상 구성과 동향 입력에 사용자 데이터 0(구성 상수·기관 제목뿐)", () => {
    expect(PORTFOLIO_DISCLAIMER).toContain("추천이 아니에요");
    expect(Object.keys(VIRTUAL_PORTFOLIOS).sort()).toEqual(["daon", "doam", "gaon", "haram"]);
  });
});
