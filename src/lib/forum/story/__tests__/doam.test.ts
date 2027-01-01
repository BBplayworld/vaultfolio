// 5.280 — 4번째 가상 투자자 도담(손실 구간 가정): 순환·분야 모양·금지어·역할 한정
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_POSTS_PER_DAY, PERSONA_ORDER, PERSONA_SECTORS, restingPersona } from "../../constants";
import { personaForTopic } from "../ai-prompt";
import { runInvestorPosts } from "../ai";
import { projectFeed } from "../project";
import { readSnapshot } from "../store";
import { LOSS_NOTE, VIRTUAL_PORTFOLIOS } from "../portfolio";
import { SECTOR_KEYS, koSort } from "../attach";
import { DOAM_BAN, validateDraft } from "../../validate";
import type { FeedPost } from "../types";
import { TOPICS } from "../constants";
import { TREND_AVOID_DOAM, checkTrendText } from "../trend";
import { memStorage, okVoice } from "./helpers";

describe("도담 순환·규모", () => {
  it("4명 중 요일별 1명이 쉬고 하루 상한은 3", () => {
    expect(PERSONA_ORDER).toHaveLength(4);
    expect(MAX_POSTS_PER_DAY).toBe(3);
    expect([1, 2, 3, 4, 5].map(restingPersona)).toEqual(["daon", "haram", "gaon", "doam", "daon"]);
  });
  it("도담은 글 주제 배정에서 나오지 않는다(첫 댓글·종합 0)", () => {
    for (const t of TOPICS) expect(personaForTopic(t)).not.toBe("doam");
  });
  it("도담 구성은 분야 5개×20%·종목 0·X-ray 분류 이름·레버리지 0", () => {
    const v = VIRTUAL_PORTFOLIOS.doam;
    expect(v.items).toHaveLength(0);
    expect(v.sectors).toHaveLength(5); // 분야 풀(글마다 4~5개를 뽑는다)
    for (const s of v.sectors!) expect(SECTOR_KEYS).toContain(s);
    expect(new Set(v.sectors).size).toBe(5);
    expect([...PERSONA_SECTORS.doam]).toEqual([...v.sectors!]);
    expect(LOSS_NOTE).toBe("산 시점 때문에 손실 구간이라고 가정했어요 · 분야나 종목 평가가 아니에요");
    expect(LOSS_NOTE).not.toMatch(/\d|%/);
  });
});

describe("도담 글 생성·투영", () => {
  // 구성·유형 난수를 고정해 결정적으로(난수에 따라 목업 문구가 겹쳐 글 수가 흔들리던 flaky 제거)
  beforeEach(() => { let a = 20261231; vi.spyOn(Math, "random").mockImplementation(() => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }); });
  afterEach(() => { vi.restoreAllMocks(); });
  const GOOD = { issue: "처음 세운 이유를 어떤 기준으로 다시 볼지가 쟁점이에요", pros: ["처음 세운 이유가 지금도 맞는지를 먼저 보는 시각이 있어요", "한 분야에 모인 정도를 다시 따져 보는 시각이 있어요"], cons: ["처음 가격에 묶여 판단이 흐려지는 점을 짚는 시각이 있어요", "기다리는 기간에도 비용이 든다는 점을 짚는 시각이 있어요"], question: "구성을 다시 볼 때 무엇을 기준으로 보세요?" };
  const ops = { hidden: new Set<string>(), restored: new Set<string>() };
  // 2026-12-24 목요일 = 도담이 쉬는 날은 아님? 목(4)=도담 휴식 → 월~수·금으로 검증
  // 하루 2회 — 오전(KST 09:00) 2글 뒤 오후(KST 16:00) 2글
  const run = async (iso: string, draft: (k: string, i: unknown) => unknown) => {
    const st = memStorage();
    const T = Date.parse(iso);
    const one = (t: number) => runInvestorPosts({ st, ns: "u", draft: (async (k: string, i: unknown) => draft(k, i)) as never, reserve: async () => true, ops, now: () => t }, t + 60_000);
    const n1 = await one(T - 7 * 3600_000);
    const am = (await readSnapshot(st, "u")).posts.map((p) => p.ai!.p);
    const n = n1 + (await one(T));
    return { n, am, snap: await readSnapshot(st, "u"), T };
  };
  it("도담이 쉬지 않는 날(화): 도담 글은 분야 모양(종목 0)·가나다순, 하루 4글", async () => {
    const { n, snap, T } = await run("2026-12-29T07:00:00Z", (k, i) => (k === "voice" ? okVoice(i) : GOOD)); // 화요일(휴식=하람)
    expect(n).toBe(4);
    expect(snap.posts.map((p) => p.ai?.p).sort()).toEqual(["daon", "doam", "gaon", "haram"]);
    const feed = projectFeed(snap, { now: T + 60_000, ops, switchOn: true, paused: null, resumeAfter: null });
    const doam = (feed.posts as FeedPost[]).find((p) => p.ai?.p === "doam")!;
    if (doam.attach?.kind !== "sector") throw new Error("sector");
    const keys = doam.attach.buckets.map((b) => b.key);
    expect(keys).toEqual([...keys].sort(koSort));
    expect(doam.attach.buckets.length).toBeGreaterThanOrEqual(4);
    expect(doam.attach.buckets.every((b) => b.pct5 % 5 === 0 && b.pct5 >= 10 && b.pct5 <= 40)).toBe(true);
    expect(doam.attach.buckets.reduce((a, b) => a + b.pct5, 0)).toBe(100);
    expect(JSON.stringify(doam)).not.toMatch(/ticker|005930/);
  });
  it("도담이 쉬는 순번인 날(목): 오전 2글에 도담 없음, 오후 맨 뒤 순번", async () => {
    const { am } = await run("2026-12-24T07:00:00Z", (k, i) => (k === "voice" ? okVoice(i) : GOOD));
    expect(am).toHaveLength(2);
    expect(am).not.toContain("doam");
  });
  it("도담 글에 회복·반등 등 금지어가 있으면 폐기, 다른 페르소나에는 과차단 0", () => {
    const bad = { ...GOOD, pros: ["본전을 되찾는 쪽으로 보는 시각이 있어요", GOOD.pros[1]] };
    expect(validateDraft(bad, { persona: "doam", name: "도담", sector: "AI 및 반도체" } as never).ok).toBe(false);
    for (const w of ["본전", "회복", "반등", "바닥", "탈출", "버티", "만회", "복구", "더 사", "추가로", "기다리면", "물렸", "존버", "폭락", "패닉", "공포", "지금이라도", "손실 확정", "털고"]) expect(DOAM_BAN.test(`그 ${w} 이야기`)).toBe(true);
    for (const ok of ["처음 세운 이유를 다시 보는 시각이 있어요", "기다리는 기간에도 비용이 든다는 시각이 있어요", "분산 정도를 따져 보는 시각이 있어요", "처음 가격에 묶이는 마음을 짚는 시각이 있어요"]) expect(DOAM_BAN.test(ok)).toBe(false);
  });
  it("도담 동향은 분야·시장 말이 들어가면 폐기", () => {
    const title = "Federal Reserve Board announces schedule";
    expect(checkTrendText("연준이 다음 회의 일정을 알렸어요", title, TREND_AVOID_DOAM).ok).toBe(true);
    expect(checkTrendText("연준이 반도체 증시 일정을 알렸어요", title, TREND_AVOID_DOAM).ok).toBe(false);
  });
});
