// 5.280 — 재료 소스(CTO 추가 판정): 허용 호스트·리다이렉트 거부·실패 건너뛰기·48시간·시세 제목·상수 검색어·환경변수 없는 소스 호출 0
import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { makeFeedFetch, CONNECT_OPTIONS } from "../feed-fetch";
import { titleReject } from "../topics";
import { issuePrompt, macroPrompt, pickIssues, pickMacroIssues } from "../issues";
import { GDELT_MAX_RECORDS, COLLECT_STAGE_MS, FEED_STAGE_MS } from "../trend";
import { collectFeeds, loadTopics, runInvestorPosts, type Budget } from "../ai";
import { readSnapshot } from "../store";
import { ALLOWED_HOSTS, CALL_TIMEOUT_MS, FEED_SOURCES, GDELT_GAP_MS, GDELT_TIMEOUT_MS, HELD_EN, HELD_KO, MAX_BYTES, SEARCH_KR, fetchSource, gdeltQueries, guardedGet, linkOf, newTrendStats, type FetchFn, type SourceDef } from "../trend";
import { TRANSLATE_MAX, applyTranslation, faithful, feedTopics, issueTopics, pickInterest, pickTopic, type Topic } from "../topics";
import { DISPLAY_ALIAS, VIRTUAL_PORTFOLIOS } from "../portfolio";
import { tickerName } from "../attach";
import { memStorage, okVoice } from "./helpers";

const NOW = Date.parse("2026-12-30T03:00:00Z"); // 수 KST 12:00
const ops = { hidden: new Set<string>(), restored: new Set<string>() };
const res = (body: string): FetchFn => async () => ({ ok: true, text: async () => body });
const sleep = async () => {};
const art = (title: string, o: Record<string, unknown> = {}) => ({ title, seendate: "20261230T010000Z", domain: "example.co.kr", url: "https://www.example.co.kr/a/1", ...o });
const gdelt = (...a: unknown[]) => res(JSON.stringify({ articles: a }));
const def = (id: SourceDef["id"]) => FEED_SOURCES.find((s) => s.id === id)!;

describe("공용 fetch", () => {
  it("허용 목록 밖·http·포트는 호출 0, 리다이렉트는 error로 보내고 거부되면 null", async () => {
    const f = vi.fn(res("x"));
    for (const u of ["https://evil.example.com/", "http://www.bok.or.kr/", "https://www.bok.or.kr:8443/", "https://api.gdeltproject.org.evil.com/", "깨진 주소"]) expect(await guardedGet(u, f, {}), u).toBeNull();
    expect(f).not.toHaveBeenCalled();
    expect(await guardedGet("https://www.bok.or.kr/", f, {})).toBe("x");
    expect(f.mock.calls[0][1].redirect).toBe("error");
    expect(await guardedGet("https://www.bok.or.kr/", async () => { throw new TypeError("redirect"); }, {})).toBeNull();
    for (const s of FEED_SOURCES) expect(ALLOWED_HOSTS).toContain(s.host);
  });
  it("4초를 넘기면 null, 응답은 256KB에서 자른다", async () => {
    vi.useFakeTimers();
    try {
      const hang = guardedGet("https://www.bok.or.kr/", () => new Promise(() => {}), {});
      await vi.advanceTimersByTimeAsync(CALL_TIMEOUT_MS);
      expect(await hang).toBeNull();
    } finally { vi.useRealTimers(); }
    expect((await guardedGet("https://www.bok.or.kr/", res("a".repeat(MAX_BYTES + 10)), {}))!.length).toBe(MAX_BYTES);
  });
  it("링크는 https·출처 호스트일 때만", () => {
    expect(linkOf("https://news.example.co.kr/1", "example.co.kr")).toBeDefined();
    expect(linkOf("http://example.co.kr/1", "example.co.kr")).toBeUndefined();
    expect(linkOf("https://evil.com/1", "example.co.kr")).toBeUndefined();
    expect(linkOf("javascript:alert(1)", "example.co.kr")).toBeUndefined();
  });
});

describe("GDELT·SEC·DART", () => {
  it("검색어는 코드 상수만, 요청 2회를 5초 간격으로", async () => {
    expect(gdeltQueries).toHaveLength(0); // 입력을 받지 않는다
    const queries = gdeltQueries();
    expect(queries.map((q) => q.replace(/^\(|\) sourcelang:\w+$/g, "").split(" OR ").map((x) => x.replace(/"/g, "")))).toEqual([[...SEARCH_KR], [...HELD_EN]]);
    expect(queries.map((q) => q.split(" ").pop())).toEqual(["sourcelang:korean", "sourcelang:english"]);
    for (const q of queries) { expect(q).toMatch(/^\(.* OR .*\) sourcelang:\w+$/); expect(q).not.toMatch(/[가-힣]|"[^" ]+"/); } // 영어 검색, 한 낱말은 따옴표 없음
    const held = new Set(Object.values(VIRTUAL_PORTFOLIOS).flatMap((p) => p.items.map((i) => i.ticker)));
    for (const ticker of held) { const name = DISPLAY_ALIAS[ticker] ?? tickerName(ticker); expect(HELD_KO, name).toContain(name === "NAVER" ? "네이버" : name); }
    const f = vi.fn(gdelt()), slept: number[] = [];
    await fetchSource(def("gdelt"), { fetchFn: f, now: NOW, env: {}, sleep: async (ms) => { slept.push(ms); } });
    expect(f).toHaveBeenCalledTimes(2);
    expect(slept).toEqual([GDELT_GAP_MS]);
  });
  it("환경변수가 없으면 SEC·DART 호출 0(skip), 있으면 호출하고 키는 건수에 남지 않는다", async () => {
    const f = vi.fn(res(JSON.stringify({ status: "013" }))), stats = newTrendStats();
    for (const id of ["sec", "dart"] as const) await fetchSource(def(id), { fetchFn: f, now: NOW, env: {}, stats, sleep });
    expect(f).not.toHaveBeenCalled();
    expect([stats.sec.skip, stats.dart.skip]).toEqual([1, 1]);
    await fetchSource(def("dart"), { fetchFn: f, now: NOW, env: { OPENDART_API_KEY: "k-test" }, stats, sleep });
    expect(f).toHaveBeenCalledTimes(1);
    expect(stats.dart.empty).toBe(1);
    expect(JSON.stringify(stats)).not.toContain("k-test");
  });
  it("DART는 보유 국내 종목만, SEC는 회사 이름 한 줄", async () => {
    const dart = res(JSON.stringify({ status: "000", list: [{ corp_name: "삼성전자", report_nm: "현금배당결정", rcept_dt: "20261230", rcept_no: "1" }, { corp_name: "다른회사", report_nm: "현금배당결정", rcept_dt: "20261230", rcept_no: "2" }] }));
    const sec = res(`<feed><entry><title>8-K - Current report</title><updated>2026-12-29T20:00:00-05:00</updated><link href="https://www.sec.gov/Archives/x.htm"/></entry></feed>`);
    const d = await fetchSource(def("dart"), { fetchFn: dart, now: NOW, env: { OPENDART_API_KEY: "k" }, sleep });
    expect(d.items.map((i) => i.title)).toEqual(["삼성전자 현금배당결정"]);
    const s = await fetchSource(def("sec"), { fetchFn: sec, now: NOW, env: { SEC_UA_CONTACT: "a@b.example" }, sleep });
    expect(s.items[0]).toMatchObject({ outlet: "SEC", url: "https://www.sec.gov/Archives/x.htm", held: true });
  });
  it("48시간 초과·시각 없음·시세 제목은 버리고 보유·관심을 구분한다", async () => {
    const list = await feedTopics({ fetchFn: gdelt(
      art("삼성전자 , 새 반도체 공장 착공"),
      art("배당 절차를 바꾸는 회사가 늘었다", { url: "https://other.com/1" }),
      art("삼성전자 오래된 공장 소식 공개", { seendate: "20261227T010000Z" }),
      art("삼성전자 시각 없는 소식 공개", { seendate: "" }),
      art("삼성전자 주가 상승 마감"), art("SK하이닉스 목표가 올려 잡은 곳"), art("카카오 3% 오른 채 거래"),
      art("상관없는 회사의 새 공장 소식"),
    ), now: NOW, env: {}, sleep });
    expect(list.map((t) => [t.fact, t.via])).toEqual([["삼성전자, 새 반도체 공장 착공", "held"], ["배당 절차를 바꾸는 회사가 늘었다", "feed"]]);
    expect(list[0]).toMatchObject({ src: "example.co.kr", date: "2026-12-30", url: "https://www.example.co.kr/a/1" });
    expect(list[1].url).toBeUndefined(); // 매체 호스트가 아닌 링크
  });
  it("재료 순서: 보유 종목 제목 → 관심 제목 → 공식 거시 → 검색", () => {
    const t = (fact: string, o: object = {}) => ({ fact, src: "example.com", date: "2026-12-30", region: "kr" as const, group: "interest" as const, ...o });
    const all = [t("검색으로 찾은 삼성전자 이야기"), t("금융통화위원회 회의 결과 공개", { src: "한국은행" }), t("배당 절차를 바꾸는 곳이 늘었다", { via: "feed" }), t("삼성전자 새 공장 착공", { via: "held" })];
    const order: string[] = [];
    for (let i = 0; i < all.length; i++) order.push(pickTopic(all, { run: order, past: [], own: [], holds: ["삼성전자"], recent: [], rand: () => 0 })!.fact);
    expect(order).toEqual([all[3], all[2], all[1], all[0]].map((x) => x.fact));
  });
  it.each([
    ["시간 초과·예외", async () => { throw new Error("timeout"); }],
    ["5xx", async () => ({ ok: false, text: async () => "" })],
    ["깨진 JSON", res("{깨짐")],
  ] as [string, FetchFn][])("%s — 소스를 건너뛰고 글은 1건 이상", async (_n, fetchFn) => {
    const st = memStorage(), stats = newTrendStats(), budget: Budget = { calls: 0 };
    const d = { st, ns: "pv" as const, reserve: async () => true, ops, now: () => NOW, feeds: (now: number) => feedTopics({ fetchFn, now, env: {}, stats, sleep }), draft: (async (_k: string, i: unknown) => okVoice(i)) as never };
    await collectFeeds(d, budget);
    const made = await runInvestorPosts(d, NOW + 60_000, budget, { ignoreBusinessDay: true });
    expect(made).toBeGreaterThanOrEqual(1);
    expect((await readSnapshot(st, "pv")).posts.length).toBe(made);
    expect(stats.gdelt.fail).toBe(1);
  });
});

describe("실패 사유 코드(QA 재확인 23)", () => {
  const run = async (fetchFn: FetchFn, wait = sleep) => { const stats = newTrendStats(); await fetchSource(def("gdelt"), { fetchFn, now: NOW, env: {}, stats, sleep: wait }); return stats.gdelt; };
  it.each([
    ["http-503", async () => ({ ok: false, status: 503, text: async () => "본문" })],
    ["redirect", async () => { throw Object.assign(new TypeError("fetch failed"), { cause: { message: "unexpected redirect" } }); }],
    ["network", async () => { throw new TypeError("fetch failed"); }],
    ["parse", res("Your search was too short")],
    ["too-large", res("{".repeat(MAX_BYTES + 1))],
    ["empty", res("  ")],
    ["empty", res("{}")],
    ["stale", gdelt(art("삼성전자 예전 공장 소식", { seendate: "20261220T010000Z" }))],
  ] as [string, FetchFn][])("%s", async (code, fetchFn) => {
    const s = await run(fetchFn);
    expect(s.why).toEqual({ [code]: 2 });
    expect(s.fail).toBe(code === "empty" || code === "stale" ? 0 : 1);
    expect(JSON.stringify(s)).not.toMatch(/본문|삼성|http:|gdeltproject/);
  });
  it("GDELT는 8초까지 기다리고 timeout으로 남긴다", async () => {
    vi.useFakeTimers();
    try {
      const p = run(() => new Promise(() => {}));
      await vi.advanceTimersByTimeAsync(GDELT_TIMEOUT_MS - 1);
      let done = false; void p.then(() => { done = true; });
      await vi.advanceTimersByTimeAsync(0);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(GDELT_GAP_MS + 1);
      const s = await p;
      expect(s.why).toEqual({ timeout: 2 });
      expect(s.calls).toEqual([{ ms: GDELT_TIMEOUT_MS, headers: false, status: null }, { ms: GDELT_TIMEOUT_MS, headers: false, status: null }]);
    } finally { vi.useRealTimers(); }
  });
  it("429면 요청마다 5초 뒤 한 번만 다시 부른다", async () => {
    const f = vi.fn<FetchFn>(async () => ({ ok: false, status: 429, text: async () => "" }));
    const stats = newTrendStats(), slept: number[] = [];
    await fetchSource(def("gdelt"), { fetchFn: f, now: NOW, env: {}, stats, sleep: async (ms) => { slept.push(ms); } });
    expect(f).toHaveBeenCalledTimes(4);
    expect(slept).toEqual([GDELT_GAP_MS, GDELT_GAP_MS, GDELT_GAP_MS]); // 둘째 요청 시작 간격 + 재시도 2번
    expect(stats.gdelt).toMatchObject({ fail: 1, why: { "http-429": 2 } });
  });
  it("429 뒤 다시 부른 응답이 오면 쓴다", async () => {
    let n = 0;
    const ok = gdelt(art("삼성전자 새 공장 착공"));
    const f: FetchFn = async (u, i) => (n++ === 0 ? { ok: false, status: 429, text: async () => "" } : ok(u, i));
    const stats = newTrendStats();
    const { items } = await fetchSource(def("gdelt"), { fetchFn: f, now: NOW, env: {}, stats, sleep });
    expect(items.length).toBeGreaterThan(0);
    expect(stats.gdelt).toMatchObject({ ok: 1, fail: 0 });
  });
  it("낚시성·시세 제목은 검색 경로에서도 버린다", async () => {
    const a = (title: string) => ({ title, desc: "", host: "www.example.com", date: "2026-12-30" });
    const bad = ["삼성전자 새 공장, 어디에 짓나?", "삼성전자 새 공장 착공!", "삼성전자, 결국 새 공장 착공", "충격적인 삼성전자 새 공장 소식", "삼성전자 새 공장 착공에 주가 상승"];
    expect(pickInterest([a("삼성전자…새 반도체 공장 착공")], NOW)).toHaveLength(1);
    const drops: string[] = [];
    await feedTopics({ fetchFn: gdelt(art("삼성전자 새 공장 착공!"), art("삼성전자 새 공장 착공에 주가 상승")), now: NOW, env: {}, sleep, dropped: (w) => drops.push(w) });
    issueTopics([{ text: "삼성전자 새 공장 착공!", title: "", src: "example.com", date: "2026-12-30", tags: [] }], (w) => drops.push(w));
    expect(drops).toEqual(expect.arrayContaining(["clickbait", "predict"]));
    expect(drops.length).toBeGreaterThanOrEqual(3);
    for (const t of bad) {
      expect(pickInterest([a(t)], NOW), t).toEqual([]);
      expect(issueTopics([{ text: t, title: t, src: "example.com", date: "2026-12-30", tags: [] }]), t).toEqual([]);
    }
    expect(pickInterest([a("삼성전자 새 반도체 공장 착공")], NOW)).toHaveLength(1);
  });
});

describe("영어 제목 번역", () => {
  const src = "Nvidia to invest 5 billion dollars in new Taiwan plant";
  const names = [{ 한글: "엔비디아", 원문: "Nvidia" }];
  it("원문의 숫자·이름만 쓴 번역은 통과", () => {
    expect(faithful(src, "엔비디아, 대만 새 공장에 투자하기로 했어요", names)).toBe(true);
  });
  it.each([
    ["없는 숫자", "엔비디아, 대만 새 공장 3곳에 투자", names],
    ["단위를 바꾼 숫자", "엔비디아, 대만 공장에 5억 달러 투자", names],
    ["없는 이름(사전)", "엔비디아와 삼성, 대만 공장에 투자", names],
    ["없는 나라", "엔비디아, 일본 새 공장에 투자", names],
    ["없는 로마자 이름", "엔비디아와 TSMC가 새 공장에 투자", names],
    ["짝의 원문이 제목에 없음", "엔비디아와 팔란티어가 새 공장에 투자", [...names, { 한글: "팔란티어", 원문: "Palantir" }]],
    ["짝 없이 들어온 종목", "엔비디아와 카카오가 새 공장에 투자", names],
  ])("%s — 폐기", (_n, ko, pairs) => expect(faithful(src, ko, pairs)).toBe(false));

  const CORE = [{ 한글: "새 공장", 원문: "new Taiwan plant" }, { 한글: "대만", 원문: "Taiwan" }];
  const en: Topic = { fact: src, src: "example.com", date: "2026-12-30", region: "global", group: "interest", via: "held", en: true };
  it("번역 결과도 제목 검사를 거친다", () => {
    const run = (번역: string) => applyTranslation([en], { items: [{ 번호: 0, 번역, 이름: names, 핵심: CORE }] });
    expect(run("엔비디아, 대만에 새 공장을 짓기로").map((t) => t.fact)).toEqual(["엔비디아, 대만에 새 공장을 짓기로"]);
    expect(run("엔비디아 주가가 대만 공장 소식에 상승")).toEqual([]);
    expect(run(src)).toEqual([]); // 번역하지 않은 영어
    expect(applyTranslation([en], null)).toEqual([]);
  });

  const english = Array.from({ length: 14 }, (_, i) => art(`Nvidia opens new research center number ${i}`));
  const deps = (draft: (k: string, i: unknown) => unknown, titles = english) => {
    const st = memStorage();
    return { st, ns: "pv" as const, reserve: async () => true, ops, now: () => NOW, feeds: (now: number) => feedTopics({ fetchFn: gdelt(art("삼성전자 새 반도체 공장 착공"), ...titles), now, env: {}, sleep }), draft: (async (k: string, i: unknown) => draft(k, i)) as never };
  };
  it("실행당 1회 호출에 최대 10개, 통과한 것만 재료가 되고 출처에 '원문: 영어'가 붙는다", async () => {
    const calls: number[] = [];
    const translate = (i: unknown) => { const list = (i as { 제목: unknown[] }).제목; calls.push(list.length); return { items: [{ 번호: 0, 번역: "엔비디아, 새 연구 거점 문을 열어", 이름: names, 핵심: [{ 한글: "연구 거점", 원문: "research center" }] }] }; };
    const d = deps((k, i) => (k === "translate" ? translate(i) : okVoice(i)));
    const budget: Budget = { calls: 0 };
    await collectFeeds(d, budget);
    const list = await loadTopics(d, budget, true);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toBeLessThanOrEqual(TRANSLATE_MAX);
    expect(list.map((t) => t.fact).sort()).toEqual(["삼성전자 새 반도체 공장 착공", "엔비디아, 새 연구 거점 문을 열어"]);
    expect(budget.calls).toBe(1);
    await runInvestorPosts(d, NOW + 60_000, budget, { ignoreBusinessDay: true });
    const srcs = (await readSnapshot(d.st, "pv")).posts.map((p) => p.ai?.trend?.src).filter(Boolean);
    expect(srcs).toContain("원문: 영어 · example.co.kr");
    expect(calls).toHaveLength(1);
  });
  it("번역 호출이 실패하면 영어 제목만 빼고 글은 계속 쓴다", async () => {
    const d = deps((k, i) => { if (k === "translate") throw new Error("429"); return okVoice(i); });
    await collectFeeds(d, { calls: 0 });
    const made = await runInvestorPosts(d, NOW + 60_000, { calls: 0 }, { ignoreBusinessDay: true });
    expect(made).toBeGreaterThanOrEqual(1);
    const facts = (await readSnapshot(d.st, "pv")).posts.map((p) => p.ai?.trend?.text ?? "");
    expect(facts).toContain("삼성전자 새 반도체 공장 착공");
    expect(facts.join()).not.toContain("Nvidia");
  });
});

describe("탈락하면 다시 쓰기·수집 분리(QA 재확인 24)", () => {
  const mk = (materials: Topic[], failFirst: "judge" | "rule") => {
    const st = memStorage(), hints: (string | undefined)[] = [];
    let judged = 0, voiced = 0;
    const draft = async (k: string, i: unknown, _s?: AbortSignal, hint?: string) => {
      if (k === "voice") { hints.push(hint); voiced += 1; if (failFirst === "rule" && voiced === 1) return { candidates: [{ text: "삼성전자는 곧 오를 것 같아. 두고 보자.", question: "어때?" }] }; }
      if (k === "postjudge") { judged += 1; if (failFirst === "judge" && judged === 1) return { 판정: [{ 번호: 0, 자연: false }] }; }
      return okVoice(i);
    };
    return { hints, deps: { st, ns: "pv" as const, reserve: async () => true, ops, now: () => NOW, sources: [async () => materials], draft: draft as never } };
  };
  const one: Topic = { fact: "해운 회사가 새 창고를 열었어요", src: "example.com", date: "2026-12-30", region: "kr", group: "interest" };
  it.each([[0, "judge"], [1, "judge"], [0, "rule"], [1, "rule"]] as const)("재료 %i건, 첫 시도가 %s에서 탈락해도 실행당 2건", async (n, how) => {
    const { deps, hints } = mk(n ? [one] : [], how);
    const budget: Budget = { calls: 0 };
    expect(await runInvestorPosts(deps, NOW + 60_000, budget, { ignoreBusinessDay: true })).toBe(2);
    expect(hints[0]).toBeUndefined();
    expect(hints[1]).toBeTruthy();
    const posts = (await readSnapshot(deps.st, "pv")).posts;
    expect(new Set(posts.map((p) => p.ai!.p)).size).toBe(2);
    expect(posts.filter((p) => p.ai!.trend)).toHaveLength(n);
    expect(budget.calls).toBeLessThanOrEqual(40);
  });
  it("한 투자자가 3번 다 탈락한 소식은 다른 투자자에게 다시 간다", async () => {
    let judged = 0;
    const st = memStorage();
    const draft = async (k: string, i: unknown) => { if (k === "postjudge" && ++judged <= 3) return { 판정: [{ 번호: 0 }] }; return okVoice(i); };
    await runInvestorPosts({ st, ns: "pv", reserve: async () => true, ops, now: () => NOW, sources: [async () => [one]], draft: draft as never }, NOW + 60_000, { calls: 0 }, { ignoreBusinessDay: true });
    const posts = (await readSnapshot(st, "pv")).posts;
    expect(posts.map((p) => p.ai!.trend?.text)).toContain(one.fact);
    expect(posts).toHaveLength(2);
  });
  it("글쓰기는 제목 소스를 부르지 않고 캐시만 읽는다", async () => {
    const feeds = vi.fn(async () => [{ ...one, via: "feed" as const, at: NOW }]);
    const st = memStorage();
    const d = { st, ns: "pv" as const, reserve: async () => true, ops, now: () => NOW, feeds, draft: (async (_k: string, i: unknown) => okVoice(i)) as never };
    await runInvestorPosts(d, NOW + 60_000, { calls: 0 }, { ignoreBusinessDay: true });
    expect(feeds).not.toHaveBeenCalled();
    await collectFeeds(d, { calls: 0 });
    expect((await loadTopics(d, { calls: 0 }, false)).map((t) => t.fact)).toContain(one.fact);
    expect(await collectFeeds(d, { calls: 0 }, NOW)).toBe(0); // 남은 시간이 없으면 호출 0
    expect(feeds).toHaveBeenCalledTimes(1);
  });
});

describe("연결(QA 재확인 25)", () => {
  const url = "https://api.gdeltproject.org/api/v2/doc/doc";
  /** node:https 대역 — 응답(상태·본문) 또는 연결 오류를 돌려준다 */
  const fake = (o: { status?: number; body?: string; code?: string }) => vi.fn((_u: unknown, _opts: unknown, cb: (res: unknown) => void) => {
    const req = new EventEmitter() as EventEmitter & { end: () => void };
    req.end = () => queueMicrotask(() => {
      if (o.code) { req.emit("error", Object.assign(new Error("x"), { code: o.code })); return; }
      const res = Object.assign(new EventEmitter(), { statusCode: o.status ?? 200, destroy: () => {} });
      cb(res);
      res.emit("data", Buffer.from(o.body ?? ""));
      res.emit("end");
    });
    return req;
  });
  it("IPv4 먼저·주소 자동 선택, 연결 제한은 호출 signal 하나", async () => {
    const f = fake({ body: "본문" });
    const signal = new AbortController().signal;
    const out = await makeFeedFetch(f as never)(url, { signal, headers: {}, redirect: "error" });
    expect(await out.text()).toBe("본문");
    const opts = f.mock.calls[0][1] as Record<string, unknown>;
    expect(opts).toMatchObject({ autoSelectFamily: true, signal, lookup: CONNECT_OPTIONS.lookup });
    expect(opts.timeout).toBeUndefined();
  });
  it.each(["ENOTFOUND", "ECONNRESET", "CERT_HAS_EXPIRED", "UND_ERR_CONNECT_TIMEOUT"])("연결 오류 %s를 코드로만 남긴다", async (code) => {
    const stats = newTrendStats();
    await fetchSource(def("gdelt"), { fetchFn: makeFeedFetch(fake({ code }) as never), now: NOW, env: {}, stats, sleep });
    expect(stats.gdelt.calls?.map((c) => c.cause)).toEqual([code, code]);
    expect(stats.gdelt.why).toEqual({ network: 2 });
    expect(JSON.stringify(stats)).not.toMatch(/gdeltproject|https/);
  });
  it("3xx는 따라가지 않고 redirect", async () => {
    const stats = newTrendStats(), f = fake({ status: 301 });
    await fetchSource(def("gdelt"), { fetchFn: makeFeedFetch(f as never), now: NOW, env: {}, stats, sleep });
    expect(stats.gdelt.why).toEqual({ redirect: 2 });
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("환경변수 FORUM_GDELT=off면 호출 0", async () => {
    const f = vi.fn(gdelt()), stats = newTrendStats();
    await fetchSource(def("gdelt"), { fetchFn: f, now: NOW, env: { FORUM_GDELT: "off" }, stats, sleep });
    expect(f).not.toHaveBeenCalled();
    expect(stats.gdelt.skip).toBe(1);
  });
  it("전날 수집한 제목도 발행 48시간 이내면 쓴다", async () => {
    const st = memStorage();
    const d = (now: number) => ({ st, ns: "pv" as const, reserve: async () => true, ops, now: () => now, feeds: (t: number) => feedTopics({ fetchFn: gdelt(art("삼성전자 새 반도체 공장 착공")), now: t, env: {}, sleep }), draft: (async (_k: string, i: unknown) => okVoice(i)) as never });
    await collectFeeds(d(NOW), { calls: 0 });
    const facts = async (now: number) => (await loadTopics(d(now), { calls: 0 }, false)).map((t) => t.fact);
    expect(await facts(NOW + 24 * 3600_000)).toEqual(["삼성전자 새 반도체 공장 착공"]);
    expect(await facts(NOW + 47 * 3600_000)).toEqual([]); // 발행 뒤 48시간이 지남
  });
});

describe("재료 확보·세금 제목·링크(QA 재확인 26)", () => {
  it("GDELT는 30초·50건, 수집 45초 안이고 48시간 기사를 20건에서 자르지 않는다", async () => {
    expect([GDELT_TIMEOUT_MS, GDELT_GAP_MS, GDELT_MAX_RECORDS]).toEqual([30_000, 5_000, 50]);
    expect(GDELT_GAP_MS + GDELT_TIMEOUT_MS).toBeLessThanOrEqual(FEED_STAGE_MS);
    expect(COLLECT_STAGE_MS).toBeLessThanOrEqual(45_000);
    const f = vi.fn<FetchFn>(gdelt(...Array.from({ length: 50 }, (_, i) => art(`삼성전자 ${i}번 새 공장 착공`))));
    const { items } = await fetchSource(def("gdelt"), { fetchFn: f, now: NOW, env: {}, sleep });
    expect(f.mock.calls[0][0]).toContain("maxrecords=50");
    expect(items).toHaveLength(100);
  });
  it("GDELT 제목 탈락 사유를 코드별로 남긴다", async () => {
    const drops: string[] = [];
    await feedTopics({ fetchFn: gdelt(
      art("상관없는 회사의 새 공장 소식"), art("삼성전자 예전 소식 공개", { seendate: "20261220T010000Z" }),
      art("삼성전자 새 공장 착공!"), art("삼성전자 세금 혜택 이야기 공개"),
    ), now: NOW, env: {}, sleep, dropped: (w) => drops.push(w) });
    expect([...new Set(drops)].sort()).toEqual(["clickbait", "no-term", "stale", "tax"]);
  });
  it.each(["코인 과세 또 2년 미뤄진다", "비과세 계좌 가입이 늘었다", "가상자산 세금 유예 확정", "양도세 기준을 바꾼 소식", "배당소득세 개편안 공개"])("세금 말이 든 제목 '%s'은 재료가 아니다", (t) => {
    expect(titleReject(t)).toBeDefined();
  });
  it("관세·증가세 같은 말은 세금 제목이 아니고, 이미 캐시에 든 세금 제목도 뺀다", async () => {
    for (const t of ["관세 협상을 다시 시작한 두 나라", "반도체 수출 증가세가 이어진 하루"]) expect(titleReject(t), t).toBeUndefined();
    const d = { st: memStorage(), ns: "pv" as const, reserve: async () => true, ops, now: () => NOW, sources: [async () => [{ fact: "코인 과세 또 2년 미뤄진다", src: "example.com", date: "2026-12-30", region: "kr" as const, group: "interest" as const }]], draft: (async () => ({})) as never };
    expect(await loadTopics(d, { calls: 0 }, true)).toEqual([]);
  });
  it("검색 경로 제목은 원문 링크가 없으면 내보내지 않는다", async () => {
    const article = async (u: string) => ({ title: u === "a" ? "삼성전자 새 반도체 공장 착공" : "해운 회사가 새 창고를 열었어요", desc: "", host: "www.example.com", date: "2026-12-30", ...(u === "a" ? { url: "https://www.example.com/a" } : {}) });
    const d = { st: memStorage(), ns: "pv" as const, reserve: async () => true, ops, now: () => NOW, search: (async () => ({ chunks: [{ uri: "a" }, { uri: "b" }] })) as never, article, draft: (async () => ({})) as never };
    const budget: Budget = { calls: 0, detail: {} };
    const list = await loadTopics(d, budget, true);
    expect(list.map((t) => [t.fact, t.url])).toEqual([["삼성전자 새 반도체 공장 착공", "https://www.example.com/a"]]);
    expect(budget.detail?.["title.search:no-link"]).toBeGreaterThan(0);
  });
});

describe("검색 이슈 링크·매수매도 제목·번역 대응·별칭(QA 재확인 27)", () => {
  const a = (title: string, path: string) => ({ title, desc: "", host: "www.example.com", date: "2026-12-30", url: `https://www.example.com/${path}` });
  it("pickIssues·pickMacroIssues가 원문 주소를 넘기고 검색 이슈가 링크 필터를 통과한다", async () => {
    const company = a("삼성전자, 새 반도체 공장 착공 계획 확정", "c"), macro = a("한국은행, 기준금리를 그대로 두기로 결정", "m");
    expect(pickIssues([company], NOW).map((i) => i.url)).toEqual([company.url]);
    expect(pickMacroIssues([macro], NOW).map((i) => i.url)).toEqual([macro.url]);
    const pages: Record<string, ReturnType<typeof a>> = { c: company, m: macro };
    const d = { st: memStorage(), ns: "pv" as const, reserve: async () => true, ops, now: () => NOW, search: (async (p: string) => ({ chunks: [{ uri: p === macroPrompt(NOW) ? "m" : p === issuePrompt(NOW) ? "c" : "x" }] })) as never, article: async (u: string) => pages[u] ?? null, draft: (async () => ({})) as never };
    const list = await loadTopics(d, { calls: 0 }, true);
    expect(list.map((t) => t.url).sort()).toEqual([company.url, macro.url].sort());
  });
  it.each(["외국인 순매도 상위에 오른 회사", "개인 순매수가 몰린 해운 업종", "지금 팔아라 말하는 곳", "이 회사를 사라 권한 곳"])("매수·매도 제목 '%s'은 trade로 뺀다", (t) => {
    expect(titleReject(t)).toBe("trade");
  });
  it("'사라진'은 매매 말이 아니고, 캐시에 든 매매 제목도 뺀다", async () => {
    expect(titleReject("동네에서 사라진 은행 창구 이야기")).toBeUndefined();
    const budget: Budget = { calls: 0, detail: {} };
    const d = { st: memStorage(), ns: "pv" as const, reserve: async () => true, ops, now: () => NOW, sources: [async () => [{ fact: "외국인 순매도 상위에 오른 회사", src: "example.com", date: "2026-12-30", region: "kr" as const, group: "interest" as const }]], draft: (async () => ({})) as never };
    expect(await loadTopics(d, budget, true)).toEqual([]);
    expect(budget.detail?.["title.merged:trade"]).toBe(1);
  });
  it.each(["Should you own Apple stock now", "What it means for Nvidia investors", "Best Nvidia rivals to buy in January", "How to invest in Microsoft", "Is it time to revisit Alphabet", "Why funds sell Nvidia shares"])("영어 조언·가이드 제목 '%s'은 번역 전에 뺀다", async (t) => {
    const drops: string[] = [];
    await expect(feedTopics({ fetchFn: gdelt(art(t)), now: NOW, env: {}, sleep, dropped: (w) => drops.push(w) })).resolves.toEqual([]);
    expect(drops).toContain("advice");
  });
  it("핵심 명사구 절반 미만 대응·빈 어구로 끝나는 번역은 폐기", () => {
    const src: Topic = { fact: "Nvidia unveils robotics platform for factory automation partners", src: "example.com", date: "2026-12-30", region: "global", group: "interest", en: true };
    const drops: string[] = [];
    const run = (번역: string, 핵심: object[]) => applyTranslation([src], { items: [{ 번호: 0, 번역, 이름: [{ 한글: "엔비디아", 원문: "Nvidia" }], 핵심 }] }, (w) => drops.push(w));
    const core = [{ 한글: "로봇 플랫폼", 원문: "robotics platform" }, { 한글: "공장 자동화", 원문: "factory automation" }, { 한글: "협력사", 원문: "partners" }];
    expect(run("엔비디아, 공장 자동화 협력사를 위한 로봇 플랫폼 공개", core)).toHaveLength(1);
    expect(run("엔비디아, 새 소식을 내놓아", core)).toEqual([]);
    expect(run("엔비디아 로봇 플랫폼 공장 자동화 협력사 내용은", core)).toEqual([]);
    expect(run("엔비디아 로봇 플랫폼과 공장 자동화 협력사, 다음과 같습니다", core)).toEqual([]);
    expect(drops).toEqual(["coverage", "empty-end", "empty-end"]);
  });
  it("영문명·국문 약칭 별칭은 보유 종목 제목으로 본다", async () => {
    const { items } = await fetchSource(def("gdelt"), { fetchFn: gdelt(art("Google opens a data center"), art("Samsung opens a new line"), art("삼전 새 공장 착공"), art("하닉 새 공장 착공"), art("Tesla opens a plant"), art("Some company opens a plant")), now: NOW, env: {}, sleep });
    expect([...new Set(items.map((i) => `${i.title}|${i.held}`))]).toEqual(["Google opens a data center|true", "Samsung opens a new line|true", "삼전 새 공장 착공|true", "하닉 새 공장 착공|true", "Tesla opens a plant|false"]);
  });
});
