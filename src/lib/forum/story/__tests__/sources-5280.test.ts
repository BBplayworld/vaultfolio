// 5.280 — 재료 소스(CTO 추가 판정): 허용 호스트·리다이렉트 거부·실패 건너뛰기·48시간·시세 제목·상수 검색어·환경변수 없는 소스 호출 0
import { describe, expect, it, vi } from "vitest";
import { runInvestorPosts, type Budget } from "../ai";
import { readSnapshot } from "../store";
import { ALLOWED_HOSTS, CALL_TIMEOUT_MS, FEED_SOURCES, GDELT_GAP_MS, HELD_EN, HELD_KO, MAX_BYTES, POPULAR_KO, fetchSource, gdeltQueries, guardedGet, linkOf, newTrendStats, type FetchFn, type SourceDef } from "../trend";
import { feedTopics, pickTopic } from "../topics";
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
    const terms = gdeltQueries().flatMap((q) => [...q.matchAll(/"([^"]+)"/g)].map((m) => m[1]));
    expect(terms.sort()).toEqual([...HELD_KO, ...POPULAR_KO, ...HELD_EN].sort());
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
    const made = await runInvestorPosts({ st, ns: "pv", reserve: async () => true, ops, now: () => NOW, sources: [(now) => feedTopics({ fetchFn, now, env: {}, stats, sleep })], draft: (async (_k: string, i: unknown) => okVoice(i)) as never }, NOW + 60_000, budget, { ignoreBusinessDay: true });
    expect(made).toBeGreaterThanOrEqual(1);
    expect((await readSnapshot(st, "pv")).posts.length).toBe(made);
    expect(stats.gdelt.fail).toBe(1);
  });
});
