import { describe, expect, it } from "vitest";
import { runInvestorPosts, type Budget } from "../ai";
import { ASKS, AXES, OPENERS } from "../axes";
import { feasibleContent } from "../compose-ai";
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
const draft = (async (k: string, i: unknown) => (k === "trend" ? { text: "연준이 대형 은행의 자본 요건을 유지한다고 밝혔어요" } : k === "voice" ? okVoice(i) : {})) as never;

async function simulate(runs: number, ns: "u" | "pv", add?: number) {
  let a = 7;
  const spy = Math.random;
  Math.random = () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; };
  try {
    const st = memStorage();
    let now = T0;
    const deps = { st, ns, draft, reserve: async () => true, ops, now: () => now, trend: fed };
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
    expect(posts.length).toBeGreaterThanOrEqual(30);
    const first20 = posts.slice(0, 20);
    const axes = new Set(first20.map((p) => p.ai!.voice!.ax));
    for (const ax of AXES) expect(axes, ax).toContain(ax);
    const count = (xs: string[]) => Math.max(...[...new Set(xs)].map((x) => xs.filter((y) => y === x).length));
    expect(count(first20.map((p) => splitSentences(p.ai!.voice!.text)[0]))).toBeLessThan(3);
    expect(count(first20.map((p) => splitSentences(p.ai!.voice!.text).at(-1)!))).toBeLessThan(3);
    expect(first20.filter((p) => /\d%/.test(p.ai!.voice!.text)).length).toBeLessThanOrEqual(10);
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
    for (const t of [...Object.values(OPENERS).flat(), ...Object.values(ASKS).flat()]) expect(t).not.toMatch(/\d|%|오를|내릴|사세요|파세요|추천|매수|매도|전망|수익률|유망/);
  });
  it("add — pv에서만 N건(≤12) 더, 그 밖의 이름공간은 무시", async () => {
    const pv = await simulate(1, "pv", 30);
    expect(pv.posts.length).toBe(12);
    expect(new Set(pv.posts.map((p) => p.id)).size).toBe(12);
    const u = await simulate(1, "u", 12);
    expect(u.posts.length).toBeLessThanOrEqual(2);
  });
});
