import { describe, expect, it, vi } from "vitest";
import { commonChecks, validateHumanText } from "../../validate";
import { bannedFor, runInvestorPosts, type Budget } from "../ai";
import { newsOpeners, shapeVoice } from "../axes";
import { newsFamily, newsLink, newsText, newsTopic, type Composition } from "../compose-ai";
import { contentLines, strategyLabel } from "../content-pack";
import { readSnapshot } from "../store";
import { splitSentences } from "../text";
import { checkVoice, type VoiceCtx } from "../voice-check";
import { predictMatch } from "../predict-rules";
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
  const trend = { text: "금융위가 은행 자본 요건을 유지했어요", src: "금융위원회", date: "2026-12-23" };
  const runNews = async (voice: (i: unknown) => unknown) => {
    const calls: { 유형: string; 동향?: string }[] = [];
    const st = memStorage();
    const draft = (async (k: string, i: unknown) => { if (k === "trend") return { text: trend.text }; if (k !== "voice") return {}; calls.push(i as never); return voice(i); }) as never;
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await runInvestorPosts({ st, ns: "pv", draft, reserve: async () => true, ops, now: () => T0, trend: async () => ({ inst: "fsc", item: { title: "Federal Reserve Board announces A", date: "2026-12-23" } }) }, T0 + 60_000, { calls: 0 }, { ignoreBusinessDay: true, add: 1 });
    log.mockRestore();
    const [p] = (await readSnapshot(st, "pv")).posts;
    return { p, calls };
  };
  it("이을 수 없는 소식도 모델이 분산 점검 의견을 쓰고, 소식 문장은 동향 줄에 한 번만", async () => {
    const { p, calls } = await runNews(() => ({ text: "자본 요건 소식을 읽고 분산을 다시 챙겨 봤어요. {사실1}. 제가 담은 것과 바로 이어지진 않아 고민이에요. 나눠 둔 이유를 적어 두었거든요." }));
    expect(calls[0].동향).toBeDefined();
    expect(calls[0].유형).toContain("분산이나 비중을 점검하는 관점");
    expect(p.ai!.voice!.text).toContain("자본 요건 소식을 읽고");
    expect(p.ai!.voice!.text).not.toContain(trend.text);
    expect(p.ai!.trend?.text).toBe(trend.text);
  });
  it("모델이 소식 문장을 옮기거나 생각이 없거나 지시가 새면 글을 만들지 않는다(고정 대체 글 0)", async () => {
    for (const text of [`${trend.text}. 분산을 다시 챙겨 봤어요. 제가 담은 것과는 멀어 고민이에요.`, "자본 요건 소식을 보면서 생각을 해봤는데요. {사실1}. 생각을 좀 해 봤어요.", "자본 요건 소식을 읽었어요. {사실1}. 제 구성에 끼워 맞추지는 않으려고요. 분산은 그대로 두려는 이유를 적었거든요."]) {
      const { p } = await runNews(() => ({ text }));
      expect(p?.ai?.voice?.ax, text).not.toBe("news");
    }
  });
  it("FOMC·연준은 미국 자산, 한은은 국내 자산과 잇는다", () => {
    const c = comp("gaon", [["005930", 20], ["JEPI", 25], ["000660", 20], ["133690", 35]]);
    const fed = { src: "미국 연준", text: "2026년 12월 연방공개시장위원회 의사록을 공개했어요" };
    expect(newsLink(c, newsText(fed))).toMatchObject({ subj: "미국 자산 쪽", pct: 60 });
    expect(newsLink(c, newsText({ src: "한국은행", text: "통화정책 결정문을 냈어요" }))).toMatchObject({ subj: "국내 쪽", pct: 40 });
    expect(newsTopic(fed)).toBe("연준 의사록");
    for (const o of newsOpeners(newsTopic(fed)).flat()) expect(o).not.toContain("공개");
  });
  it("같은 소식은 다시 쓰지 않는다", async () => {
    const st = memStorage();
    const items = [{ title: "Federal Reserve Board announces A", date: "2026-12-23" }];
    const asked: number[] = [];
    const deps = { st, ns: "pv" as const, reserve: async () => true, ops, now: () => T0,
      draft: (async (k: string, i: { 동향?: string }) => (k === "trend" ? { text: trend.text } : k !== "voice" ? {} : i.동향 ? { text: "자본 요건 소식을 읽었어요. {사실1}. 분산을 다시 챙겨 본 이유를 적었거든요. 나눠 둔 비중이 고민이에요." } : okVoice(i))) as never,
      trend: async (_p: unknown, _n: number, ex?: ReadonlySet<string>) => { asked.push(ex?.size ?? 0); const item = items.find((x) => !ex?.has(`${x.date}|${x.title}`)); return item ? { inst: "fed" as const, item } : null; } };
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await runInvestorPosts(deps, T0 + 60_000, { calls: 0 }, { ignoreBusinessDay: true, add: 1 });
    const snap = await readSnapshot(st, "pv");
    expect(snap.posts[0].ai!.trend?.k).toBe("2026-12-23|Federal Reserve Board announces A");
    for (let k = 1; k <= 40; k++) await runInvestorPosts({ ...deps, now: () => T0 + k * 60_000 }, T0 + k * 60_000 + 60_000, { calls: 0 }, { ignoreBusinessDay: true, add: 1 });
    log.mockRestore();
    expect(asked.length).toBeGreaterThan(1);
    expect(asked.at(-1)).toBe(1);
    expect((await readSnapshot(st, "pv")).posts.filter((p) => p.ai!.trend).length).toBe(1);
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
  it("%를 뺄 때 문장을 바꿔 쓰지 않는다 — '도 담고 있어요' 0, 3문장이 안 남으면 그대로", () => {
    const text = "저는 아는 회사를 골랐어요. 삼성전자는 20%예요. 실적을 직접 확인하거든요. 삼성전자 소식을 챙겨 봐요.";
    const cut = shapeVoice(text, { ax: "single", type: "check", persona: "haram", targets: ["삼성전자"] }, [prev]);
    expect(cut.text).not.toMatch(/\d|도 담고 있어요/);
    const keep = shapeVoice("저는 아는 회사를 골랐어요. 삼성전자는 20%예요. 실적을 직접 확인하거든요.", { ax: "single", type: "check", persona: "haram", targets: ["삼성전자"] }, [prev]);
    expect(keep.text).toContain("삼성전자는 20%예요");
  });
  it("계좌 문장은 숫자 구절만 빼고 머리말 문장은 본문에서 뺀다", () => {
    const r = shapeVoice("마이크로소프트 비율에 대해 궁금한 게 있어요. 마이크로소프트는 20% 비중으로 해외직투에 넣었어요. JEPI는 30%예요. 환전이 늘 신경 쓰여요. 달러로 들고 있는 게 편해서 골랐어요.", { ax: "direct", type: "worry", persona: "gaon", targets: ["마이크로소프트", "JEPI"] }, [prev]);
    expect(r.text).not.toMatch(/\d|궁금한 게|도 담고/);
    expect(r.text).toContain("마이크로소프트는 해외직투에 넣었어요");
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

describe("예측어 '고점' — 공백을 지운 비교의 낱말 경계(사람 글 공용 검사)", () => {
  const hit = (t: string) => commonChecks([t])?.ok === false;
  it("앞 단어 끝 '-고'와 뒤 단어 '점'은 잡지 않는다", () => {
    for (const t of ["보고 점검해 봤어요", "하고 점수를 매겼어요", "먹고 점심 얘기를 했어요", "읽고, 점검했어요", "보고점검했어요", "최고 점수였어요"]) {
      expect(hit(t), t).toBe(false);
      expect(validateHumanText(t), t).toMatchObject({ ok: true });
    }
  });
  it("고점은 그대로 잡는다", () => {
    for (const t of ["고점", "고점 매도", "지금이 고점", "지금이고점", "전고점 돌파", "최고점이에요", "고.점 같아요", "고 점 같아요", "보고 고점이라 생각했어요"]) expect(hit(t), t).toBe(true);
  });
});

describe("예측어 — '기대는(의지하다)' 오탐과 '고점' 우회", () => {
  it("의지한다는 뜻은 통과, 기대(예측)는 그대로 잡는다", () => {
    for (const t of ["한 분야에 기대는 편이에요", "분야에 크게 기대고 있어요", "회사 몇 곳에 기대서 마음이 쓰여요"]) expect(predictMatch(t), t).toBeNull();
    for (const t of ["기대돼요", "기대하고 있어요", "실적에 기대가 커요", "다음 해가 기대되는 종목이에요", "상승에 기대를 걸어요"]) expect(predictMatch(t)?.name, t).toBe("assert");
  });
  it("붙여 쓰고 띄운 '고 점'도 잡는다", () => {
    for (const t of ["여기가고 점", "여기가고 점이에요", "지금이고 점 같아요", "여기가고 점 매도"]) expect(commonChecks([t])?.ok, t).toBe(false);
    for (const t of ["보고 점검했어요", "하고 점수를 냈어요", "가고 점심을 먹었어요"]) expect(commonChecks([t]), t).toBeNull();
  });
});
