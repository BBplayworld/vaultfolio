import { describe, expect, it, vi } from "vitest";
import { bannedFor, runInvestorPosts, type Budget } from "../ai";
import { farNews, shapeVoice } from "../axes";
import { newsFamily, newsLink, type Composition } from "../compose-ai";
import { contentLines, strategyLabel } from "../content-pack";
import { readSnapshot } from "../store";
import { bodyOf, splitSentences } from "../text";
import { checkVoice, type VoiceCtx } from "../voice-check";
import { memStorage, okVoice } from "./helpers";

const T0 = Date.parse("2026-12-24T07:00:00Z");
const ops = { hidden: new Set<string>(), restored: new Set<string>() };
const comp = (persona: Composition["persona"], w: [string, number][]): Composition => ({ persona, weights: w.map(([key, pct5]) => ({ key, pct5 })), months: 24, topic: "why", top: w[0][0] });

describe("K1 — 소식과 보유 연결", () => {
  it("갈래를 넓히고 보유 종목명은 직접 잇는다", () => {
    for (const t of ["AI 투자 지침을 냈어요", "배당 제도를 바꿨어요", "퇴직연금 규정을 고쳤어요", "세제 개편을 알렸어요", "원유 재고를 알렸어요", "관세 조치를 알렸어요"]) expect(newsFamily(t), t).not.toBeNull();
    expect(newsFamily("은행 자본 요건을 유지했어요")).toBeNull();
    const c = comp("haram", [["005930", 40], ["NVDA", 30], ["AAPL", 30]]);
    expect(newsLink(c, "삼성전자 관련 절차를 알렸어요")).toMatchObject({ subj: "삼성전자", pct: 40 });
    expect(newsLink(c, "AI 지침을 냈어요")).toMatchObject({ pct: 100 });
    expect(newsLink(c, "유가 점검 결과를 알렸어요")).toBeNull();
  });
  it("이을 수 없는 소식은 거리가 있다는 코드 글 — 소식 문장 밖의 사실·숫자 0", async () => {
    const trend = { text: "연준이 은행 자본 요건을 유지했어요", src: "미국 연준", date: "2026-12-23" };
    const far = farNews(trend, []);
    expect(bodyOf(far.text).length).toBeGreaterThanOrEqual(3);
    expect(far.text).toContain(trend.text);
    expect(far.text).not.toMatch(/\d/);
    const voiceCalls: unknown[] = [];
    const st = memStorage();
    const draft = (async (k: string, i: unknown) => { if (k === "trend") return { text: trend.text }; voiceCalls.push(i); return okVoice(i); }) as never;
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await runInvestorPosts({ st, ns: "pv", draft, reserve: async () => true, ops, now: () => T0, trend: async () => ({ inst: "fed", item: { title: "Federal Reserve Board announces A", date: "2026-12-23" } }) }, T0 + 60_000, { calls: 0 }, { ignoreBusinessDay: true, add: 1 });
    log.mockRestore();
    const [p] = (await readSnapshot(st, "pv")).posts;
    expect(p.ai!.voice!.ax).toBe("news");
    expect(p.ai!.trend?.text).toBe(trend.text.replace(/\.$/, ""));
    expect(p.ai!.voice!.text).toContain("연준이 은행 자본 요건을 유지했어요");
    expect(voiceCalls).toHaveLength(0);
  });
  it("pv에서 소식 축을 건너뛰면 이유를 남긴다", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const budget: Budget = { calls: 0, reasons: {}, detail: {} };
    await runInvestorPosts({ st: memStorage(), ns: "pv", draft: (async (k: string, i: unknown) => (k === "voice" ? okVoice(i) : {})) as never, reserve: async () => true, ops, now: () => T0 }, T0 + 60_000, budget, { ignoreBusinessDay: true, add: 1 });
    expect(log).toHaveBeenCalledWith("[story] 소식 축 건너뜀: no-news");
    expect(budget.detail?.["news.skip.no-news"]).toBe(1);
    log.mockRestore();
  });
});

describe("K3·K4 — 라벨과 이유", () => {
  it("전략 라벨의 국내·미국은 실제 보유에서", () => {
    expect(strategyLabel("highdiv", ["SCHD", "005930"])).toBe("미국 고배당");
    expect(strategyLabel("semi", ["091160"])).toBe("국내 반도체 ETF");
    expect(contentLines({ strategy: "highdiv" }, "daon", [], undefined, "stock", ["SCHD"]).join(" ")).not.toContain("국내");
  });
  const banned = (c: Composition, t: string) => bannedFor(c, c.persona).some((r) => r.test(t));
  it("단점은 담은 이유로 말하지 않고, 없는 국내 배당·'이 상품'·작은 비중 쏠림·정리 말은 폐기", () => {
    const g = comp("gaon", [["JEPI", 30], ["069500", 30], ["NVDA", 40]]);
    expect(banned(g, "오르는 장에선 덜 따라가는 커버드콜 특성이 마음에 걸려서 담았거든요.")).toBe(true);
    expect(banned(g, "덜 따라가는 점은 아직 신경 쓰여요.")).toBe(false);
    expect(banned(g, "국내 고배당 흐름을 보며 골라봤어요.")).toBe(true);
    expect(banned(comp("doam", [["ETF/펀드", 35]]), "자주 접하는 분야라서 이 상품을 담았어요.")).toBe(true);
    expect(banned(comp("haram", [["005930", 20], ["NVDA", 20]]), "한쪽으로 비중이 몰려 있는 결과가 나왔어요.")).toBe(true);
    expect(banned(g, "중복된 자산이 많아서 정리할 필요가 있겠어요.")).toBe(true);
  });
});

describe("K5·어색한 문장", () => {
  const prev = { ai: { p: "daon", voice: { t: "opinion", tp: "", mo: 0, text: "저는 그래요. 삼성전자는 30%예요." } }, at: 1 } as never;
  it("비중을 빼도 대상은 남고, 머리말 문장은 본문에서 뺀다", () => {
    const r = shapeVoice("마이크로소프트 비율에 대해 궁금한 게 있어요. 마이크로소프트는 20% 비중으로 해외직투에 넣었어요. JEPI는 30%예요. SK하이닉스를 25% 담고 있어요.", { ax: "direct", type: "worry", persona: "gaon" }, [prev]);
    expect(r.text).not.toMatch(/\d|궁금한 게/);
    for (const name of ["마이크로소프트는 해외직투에 넣었어요", "JEPI도 담고 있어요", "SK하이닉스도 담고 있어요"]) expect(r.text).toContain(name);
    expect(splitSentences(r.text)).toHaveLength(5);
  });
  it("가운데 문장이 3개 미만이면 폐기", () => {
    const ctx = { persona: "daon", names: [], nums: [], periods: [], ratio: [], recent: [], minBody: 3 } as unknown as VoiceCtx;
    expect(checkVoice({ text: "분야 비중에 대해 궁금한 게 있어요. 제 생각보다 많이 담겨 있네요. 다들 어떻게 보세요?" }, ctx)).toMatchObject({ ok: false, code: "short" });
  });
  it("세금 문장은 세금 축 글에만, 글당 하나", async () => {
    const st = memStorage();
    let a = 7;
    const spy = vi.spyOn(Math, "random").mockImplementation(() => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; });
    let now = T0;
    const deps = { st, ns: "u" as const, draft: (async (k: string, i: unknown) => (k === "voice" ? okVoice(i) : {})) as never, reserve: async () => true, ops, now: () => now };
    for (let r = 0; r < 20; r++) { now = T0 + r * 86400_000; await runInvestorPosts(deps, now + 60_000, { calls: 0 }, { ignoreBusinessDay: true }); }
    spy.mockRestore();
    const posts = (await readSnapshot(st, "u")).posts.filter((p) => p.ai?.voice);
    expect(posts.some((p) => p.ai!.voice!.ax === "tax")).toBe(true);
    for (const p of posts) {
      const n = splitSentences(p.ai!.voice!.text).filter((x) => /양도세|소득세|종합과세|차익에 세금/.test(x)).length;
      if (p.ai!.voice!.ax === "tax") expect(n, p.ai!.voice!.text).toBeLessThanOrEqual(1);
      else expect(n, p.ai!.voice!.text).toBe(0);
    }
  });
});
