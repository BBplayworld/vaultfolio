// 5.280 — 최신 동향: 기관별 피드 파서(fixture)·수집 가드·text 검사·가상 투자자 글 통합(attach·trend·투영)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { koSort } from "../attach";
import { projectFeed } from "../project";
import { runInvestorPosts } from "../ai";
import { readSnapshot } from "../store";
import { PORTFOLIO_DISCLAIMER, VIRTUAL_PORTFOLIOS } from "../portfolio";
import { newTrendStats, TREND_PREF, TREND_SOURCES, checkTrendText, fetchInst, parseFeed, pickRecent, pickTrendSource, type FetchFn } from "../trend";
import type { FeedPost } from "../types";
import { memStorage, okVoice } from "./helpers";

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
    expect(await fetchInst("fsc", ok(FSC_ATOM), NOW)).toBeNull(); // 금융위 RSS 점검 중(503) — url null이라 호출 0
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
    await fetchInst("fsc", async () => ({ ok: true, text: async () => "" }), NOW, stats);
    expect(stats.fed).toEqual({ ok: 1, empty: 1, fail: 2, skip: 0 });
    expect(stats.fsc.skip).toBe(1);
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

describe("가상 투자자 글: 글마다 새 구성 attach + 동향 줄", () => {
  // 구성·유형 난수를 고정해 결정적으로(난수에 따라 목업 문구가 겹쳐 글 수가 흔들리던 flaky 제거)
  beforeEach(() => { let a = 20261231; vi.spyOn(Math, "random").mockImplementation(() => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }); });
  afterEach(() => { vi.restoreAllMocks(); });
  const T0 = Date.parse("2026-12-24T07:00:00Z"); // 목요일 — 도담 휴식
  const ops = { hidden: new Set<string>(), restored: new Set<string>() };
  const base = (st: ReturnType<typeof memStorage>, draft: (k: string, i: unknown) => unknown, trend = true) => ({
    st, ns: "u" as const, draft: (async (k: string, i: unknown) => draft(k, i)) as never, reserve: async () => true, ops, now: () => T0,
    ...(trend ? { trend: async (_p: unknown, _n: number, ex?: ReadonlySet<string>) => { const items = [{ title: "Federal Reserve Board announces A", date: "2026-12-23" }, { title: "Federal Reserve Board announces B", date: "2026-12-22" }, { title: "Federal Reserve Board announces C", date: "2026-12-21" }]; const item = items.find((x) => !ex?.has(`${x.date}|${x.title}`)); return item ? { inst: "fed" as const, item } : null; } } : {}),
  });
  const drafts = (k: string, i: unknown) => (k === "trend" ? { text: "연준이 대형 은행의 자본 요건을 유지한다고 밝혔어요" } : okVoice(i));
  it("4~6종목·5% 단위·각 10~40%·합 100, voice·trend 저장, 응답은 ETF 실제 종목명·분야·이유·가나다순", async () => {
    const st = memStorage();
    const n = await runInvestorPosts(base(st, drafts), T0 + 60_000);
    expect(n).toBe(2);
    const snap = await readSnapshot(st, "u");
    for (const p of snap.posts) {
      expect(p.attach?.kind).toBe("holdings");
      if (p.attach?.kind === "holdings") {
        const w = p.attach.items.map((x) => x.pct5 ?? 0);
        expect(w.length).toBeGreaterThanOrEqual(4); expect(w.length).toBeLessThanOrEqual(6);
        expect(w.every((x) => x % 5 === 0 && x >= 10 && x <= 40)).toBe(true);
        expect(w.reduce((a, b) => a + b, 0)).toBe(100);
      }
      // 동향 줄은 news 유형이고 본문이 그 소식을 말할 때만 저장된다(5.280 대표 지적). 그 외 글은 trend 없음
      if (p.ai?.trend) { expect(p.ai.voice?.t).toBe("news"); expect(p.ai.trend.src).toBe("미국 연준"); } else expect(p.ai?.voice?.t).not.toBe(undefined);
      expect(p.ai?.voice?.text.length).toBeGreaterThan(10);
      expect(p.ai?.voice?.mo).toBeGreaterThanOrEqual(3);
      expect(p.ai?.pros).toEqual([]);
    }
    const dates = snap.posts.map((p) => p.ai?.trend?.date).filter(Boolean);
    expect(new Set(dates).size).toBe(dates.length); // 같은 날 동향 중복 0
    const feed = projectFeed(snap, { now: T0 + 70_000, ops, switchOn: true, paused: null, resumeAfter: null });
    for (const p of feed.posts as FeedPost[]) {
      if (p.attach?.kind !== "holdings") throw new Error("attach");
      const names = p.attach.items.map((i) => i.name);
      expect(names).toEqual([...names].sort(koSort));
      expect(names.join("|")).not.toMatch(/추종|(?:커버드콜|고배당) ETF|Inc\.|Corporation/);
      expect(p.attach.items.every((i) => i.sector && i.why)).toBe(true);
    }
    expect(JSON.stringify(feed)).not.toMatch(/quantity|avgPrice|"sig"/);
  });
  it("동향 수집 실패면 trend 없이 글만 게시(구성은 유지)", async () => {
    const st = memStorage();
    await runInvestorPosts(base(st, drafts, false), T0 + 60_000);
    const snap = await readSnapshot(st, "u");
    expect(snap.posts).toHaveLength(2);
    expect(snap.posts.every((p) => !p.ai?.trend && p.attach)).toBe(true);
  });
  it("가상 구성 상수에 사용자 데이터 0(구성 상수·기관 제목뿐)", () => {
    expect(PORTFOLIO_DISCLAIMER).toContain("추천이 아니에요");
    expect(Object.keys(VIRTUAL_PORTFOLIOS).sort()).toEqual(["daon", "doam", "gaon", "haram"]);
  });
});
