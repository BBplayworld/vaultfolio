import { describe, expect, it } from "vitest";
import { runInvestorPosts, type Budget } from "../ai";
import { ASKS, AXES, OPENERS, newsOpeners } from "../axes";
import { drawComposition, feasibleContent } from "../compose-ai";
import { STOCK_META } from "../portfolio";
import { splitSentences } from "../text";
import { readSnapshot } from "../store";
import { memStorage, okVoice } from "./helpers";

const ops = { hidden: new Set<string>(), restored: new Set<string>() };
const T0 = Date.parse("2026-12-24T07:00:00Z");
const DAY = 86400_000;
const fed = async (_p: unknown, _n: number, ex?: ReadonlySet<string>) => {
  const items = Array.from({ length: 20 }, (_, i) => ({ title: `Federal Reserve Board announces ${i}`, date: "2026-12-23" }));
  const item = items.find((x) => !ex?.has(`${x.date}|${x.title}`));
  return item ? { inst: "fed" as const, item } : null;
};
const FIRST: Record<string, string> = { 고민: "금리 발표를 보고 고민이 생겼어요.", 공유: "금리 발표를 보고 제 이유를 적었어요.", 점검: "금리 발표가 나와서 다시 확인했어요.", 질문: "금리 발표를 보고 궁금한 게 있어요." };
const NEWS_LINE = "on"; // 빈 값이면 소식을 다루지 않는 본문
const voiceWith = (line: string) => (async (k: string, i: unknown) => {
  if (k === "trend") return { text: "연준이 기준금리를 유지하기로 했어요" };
  if (k !== "voice") return {};
  const x = i as { 동향?: string; 유형: string };
  const kind = x.유형.match(/이 글의 목적 — (고민|공유|점검|질문)/)?.[1] ?? "고민";
  return x.동향 && line ? { text: `${FIRST[kind]} {사실1}. 제가 오래 두려고 담았거든요. 그 비중이 고민이에요.${kind === "질문" ? " 그 비중은 다들 어떻게 보세요?" : ""}` } : okVoice(i);
}) as never;
const draft = voiceWith(NEWS_LINE);

async function simulate(runs: number, ns: "u" | "pv", add?: number, model = draft) {
  let a = 7;
  const spy = Math.random;
  Math.random = () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; };
  try {
    const st = memStorage();
    let now = T0;
    const deps = { st, ns, draft: model, reserve: async () => true, ops, now: () => now, trend: fed };
    const made: number[] = [];
    for (let r = 0; r < runs; r++) {
      now = T0 + r * DAY;
      const budget: Budget = { calls: 0, reasons: {}, detail: {} }; // 실행마다 새 호출 상한
      made.push(await runInvestorPosts(deps, now + 60_000, budget, { ignoreBusinessDay: true, ...(add === undefined ? {} : { add }) }));
    }
    const posts = (await readSnapshot(st, ns)).posts.filter((p) => p.ai?.voice).sort((x, y) => x.at - y.at);
    return { posts, made };
  } finally { Math.random = spy; }
}

describe("AI 정기 글 다양성 — 시드 고정 20회", () => {
  it("모든 축이 1회 이상, 같은 첫 문장·끝 물음은 3회 미만, 말투 고르게", async () => {
    const { posts } = await simulate(20, "u");
    expect(posts.length).toBeGreaterThanOrEqual(20);
    const first20 = posts.slice(0, 20);
    const axes = new Set(first20.map((p) => p.ai!.voice!.ax));
    for (const ax of AXES) expect(axes, ax).toContain(ax);
    const count = (xs: string[]) => Math.max(...[...new Set(xs)].map((x) => xs.filter((y) => y === x).length));
    expect(count(first20.map((p) => splitSentences(p.ai!.voice!.text)[0]))).toBeLessThan(3);
    expect(count(first20.map((p) => splitSentences(p.ai!.voice!.text).at(-1)!))).toBeLessThan(3);
    expect(first20.filter((p) => /\d%/.test(p.ai!.voice!.text)).length).toBeLessThanOrEqual(12);
    expect(first20.some((p) => p.ai!.p === "doam" && p.ai!.voice!.ax === "loss")).toBe(true);
    for (const t of ["worry", "opinion", "check"]) expect(first20.filter((p) => p.ai!.voice!.t === t).length).toBeGreaterThanOrEqual(3);
    for (const p of first20) expect(p.ai!.voice!.text).not.toMatch(/소개해|공유해|점검해 봤/);
  });
  it("대가·기관 인용은 보유 구성이 맞을 때만 — 기술 위주 구성에 분산 원칙 0", () => {
    const tech = ["NVDA", "AAPL", "MSFT", "GOOGL"].map((key) => ({ key, pct5: 25 }));
    expect(feasibleContent("gaon", tech).mentor).toEqual([]);
    for (const k of ["NVDA", "AAPL"]) expect(STOCK_META[k]).toBeDefined();
  });
  it("코드가 쓰는 여는 말·끝 물음에 숫자·권유·예측 말 0", () => {
    for (const t of [...Object.values(OPENERS).flat(2), ...Object.values(ASKS).flat(), ...newsOpeners("발표").flat()]) expect(t).not.toMatch(/\d|%|오를|내릴|사세요|파세요|추천|매수|매도|전망|수익률|유망/);
  });
  it("소식 축 — 말투와 무관하게 본문이 소식을 다루고 소식 연결 비중을 말해야 동향 줄이 붙는다", async () => {
    const { posts } = await simulate(20, "u");
    const news = posts.filter((p) => p.ai!.voice!.ax === "news");
    expect(news.length).toBeGreaterThan(0);
    for (const p of news) {
      const body = splitSentences(p.ai!.voice!.text).slice(1, -1);
      expect(body.some((x) => x.includes("금리") && !/\d/.test(x)), p.ai!.voice!.text).toBe(true);
      expect(body.join(" ")).toMatch(/\d+%/);
      expect(p.ai!.trend).toBeDefined();
    }
    for (const p of posts.filter((x) => x.ai!.voice!.ax !== "news")) expect(p.ai!.trend).toBeUndefined();
  });
  it("소식을 다루지 않는 본문은 버린다 — 동향 줄 0", async () => {
    const { posts } = await simulate(20, "u", undefined, voiceWith(""));
    expect(posts.filter((p) => p.ai!.voice!.ax === "news" || p.ai!.trend)).toEqual([]);
  });
  it("분야 카드의 대가 인용도 구성 조건을 따른다 — 맞는 것이 없으면 인용 없이", () => {
    let a = 3;
    const rand = () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; };
    for (let k = 0; k < 200; k++) {
      const c = drawComposition("doam", [], new Set(), rand);
      const etf = c.weights.filter((w) => w.key === "ETF/펀드").reduce((n, w) => n + w.pct5, 0);
      if (etf < 50) expect(feasibleContent("doam", c.weights).mentor).toEqual([]);
      expect(c.content?.mentor).toBeUndefined();
    }
    expect(feasibleContent("doam", [{ key: "ETF/펀드", pct5: 60 }]).mentor).toEqual(["swensen"]);
  });
  it("여는 말·끝 물음 후보는 축마다 5개 이상", () => {
    for (const v of Object.values(OPENERS)) expect(new Set(v.flat()).size).toBeGreaterThanOrEqual(5);
    for (const v of Object.values(ASKS)) expect(new Set(v).size).toBeGreaterThanOrEqual(5);
  });
  it("add — pv에서만 N건(≤12) 더, 그 밖의 이름공간은 무시", async () => {
    const pv = await simulate(1, "pv", 30);
    expect(pv.posts.length).toBeLessThanOrEqual(12); // 가짜 모델 글 일부는 규칙에서 탈락한다
    expect(pv.posts.length).toBeGreaterThan(2);
    expect(new Set(pv.posts.map((p) => p.id)).size).toBe(pv.posts.length);
    const u = await simulate(1, "u", 12);
    expect(u.posts.length).toBeLessThanOrEqual(2);
  });
});
