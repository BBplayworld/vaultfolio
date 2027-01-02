// 5.280 QA 재점검 5 비차단 관찰 반영 — 약한 예측·동향 중복·쟁점 정합·마침표·가나다 정렬·폐기 사유
import { describe, expect, it } from "vitest";
import { PERSONA_SECTORS } from "../../constants";
import { checkAiOutput, predictHit, runInvestorPosts, runBackfill, type Budget } from "../ai";
import { koSort } from "../attach";
import { projectFeed } from "../project";
import type { FeedPost } from "../types";
import { readSnapshot } from "../store";
import { checkTrendText, pickRecent, trendKey } from "../trend";
import { memStorage, okVoice, topicSource } from "./helpers";

describe("약한 예측 형태 폐기 + 정상 문장 과차단 0", () => {
  const WEAK = ["최근 실적을 바탕으로 투자하는 것이 좋다는 시각이 있어요", "장기적인 성장성을 보고 투자해야 한다는 의견도 있어요", "더 사야 한다는 쪽이 있어요", "팔아야 한다는 시각이 있어요", "이 분야가 좋다는 쪽이 있어요", "비중이 늘어난다고 보는 쪽이 있어요", "앞으로 커질 거라고 보는 시각이 있어요", "값이 떨어질 수 있다고 보는 쪽이 있어요", "상황이 좋아진다고 보는 쪽이 있어요", "부담이 줄어든다고 보는 시각이 있어요", "원금을 지킬 수 있다고 보는 쪽이 있어요", "타이밍이 좋다고 보는 시각이 있어요", "금액이 떨어진다는 관점이 있어요", "좋아질 것이라는 쪽이 있어요", "줄어들 수 있다는 시각이 있어요"];
  const NORMAL = [
    "여러 회사의 배당이 모여 들어온다는 점을 안정감으로 보는 쪽이 있어요", "개별 회사 소식에 덜 흔들린다는 점을 중요하게 보는 쪽이 있어요", "회사마다 사정이 달라 분배금이 해마다 들쭉날쭉하다고 보는 쪽이 있어요",
    "운용 보수가 분배금을 조금씩 줄인다는 점을 짚는 쪽이 있어요", "처음 세운 이유가 지금도 맞는지를 먼저 보는 시각이 있어요", "한 분야에 모인 정도를 다시 따져 보는 시각이 있어요",
    "처음 가격에 묶여 판단이 흐려지는 점을 짚는 시각이 있어요", "기다리는 기간에도 비용이 든다는 점을 짚는 시각이 있어요", "묶음 상품의 구성 종목을 함께 살펴본다는 의견이 있어요", "지수와 대형주를 같이 두는 이유를 묻는 관점이 있어요",
    "환율이 회사 이익에 닿는 경로를 나눠 본다는 쪽이 있어요", "사업이 한 곳에 몰린 정도를 확인한다는 시각이 있어요", "공시에 나온 사업 구성을 먼저 읽는다는 의견이 있어요", "배당을 이어 온 기간을 따로 본다는 쪽이 있어요",
    "한 나라에 몰린 정도를 확인하는 시각이 있어요", "분기마다 보고서를 다시 읽는다는 쪽이 있어요", "투자 기간을 정해 두고 본다는 관점이 있어요", "다른 분야와 나란히 놓고 본다는 시각이 있어요", "비용 구조를 항목별로 나눠 본다는 쪽이 있어요", "경쟁 구도를 먼저 정리한다는 의견이 있어요",
  ];
  it.each(WEAK)("폐기: %s", (t) => { expect(predictHit(t)).toBe(true); });
  it("정상 시각 문장 20건은 통과", () => { for (const t of NORMAL) expect(predictHit(t), t).toBe(false); });
});

describe("ETF 미보유 투자자의 ETF 쟁점 폐기·동향 숫자 완화", () => {
  const b = { issue: "AI 및 소프트웨어 분야 ETF의 구성을 어떻게 볼지가 쟁점이에요", pros: ["여러 회사의 사업 구성을 함께 살펴본다는 점을 중요하게 보는 쪽이 있어요", "개별 회사 소식에 덜 흔들린다는 점을 중요하게 보는 쪽이 있어요"], cons: ["회사마다 사정이 달라 구성이 다르다고 보는 쪽이 있어요", "운용 보수를 따로 살펴본다는 점을 짚는 쪽이 있어요"], question: "이 분야의 구성은 어떻게 보시나요?" };
  it("하람(ETF 없음)은 ETF 쟁점 폐기, 다온(ETF 보유)은 허용", () => {
    expect(checkAiOutput(b, "post", "haram", [])).toMatchObject({ ok: false, code: "scope" });
    expect(checkAiOutput(b, "post", "daon", []).ok).toBe(true);
  });
  it("회차·월 숫자는 허용, 금액·퍼센트는 폐기", () => {
    const t = "Federal Reserve announces schedule";
    expect(checkTrendText("한국은행이 제1차 회의 의사록을 공개했어요", t).ok).toBe(true);
    expect(checkTrendText("한국은행이 12월 회의 의사록을 공개했어요", t).ok).toBe(true);
    expect(checkTrendText("한국은행이 기준금리를 3.5로 정했어요", t).ok).toBe(false);
    expect(checkTrendText("한국은행이 금리를 2% 올렸어요", t).ok).toBe(false);
    expect(checkTrendText("한국은행이 5조원 규모를 밝혔어요", t).ok).toBe(false);
  });
});

describe("권유 검사 한정·재시도 피드백·상세 사유", () => {
  it("점검 서술('따져 봐야 한다는 시각')은 통과, 권유 동사는 폐기", () => {
    for (const t of ["처음 세운 이유를 다시 따져 봐야 한다는 시각이 있어요", "기준을 먼저 정해 봐야 한다는 쪽이 있어요"]) expect(predictHit(t), t).toBe(false);
    for (const t of ["지금 사야 한다는 쪽이 있어요", "더 담아야 한다는 의견이 있어요", "줄여야 한다는 시각이 있어요", "투자해야 한다는 의견도 있어요"]) expect(predictHit(t), t).toBe(true);
  });
  const BAD = { issue: "묶음 상품의 분배금을 어떻게 볼지가 쟁점이에요", pros: ["장기적인 성장성을 보고 투자해야 한다는 의견도 있어요", "개별 회사 소식에 덜 흔들린다는 점을 중요하게 보는 쪽이 있어요"], cons: ["회사마다 사정이 달라 분배금이 해마다 들쭉날쭉하다고 보는 쪽이 있어요", "운용 보수가 분배금을 조금씩 줄인다는 점을 짚는 쪽이 있어요"], question: "묶음 상품의 분배금은 어떻게 보시나요?" };
  const GOOD = { ...BAD, pros: ["여러 회사의 배당이 모여 들어온다는 점을 안정감으로 보는 쪽이 있어요", BAD.pros[1]] };
  const ops = { hidden: new Set<string>(), restored: new Set<string>() };
  it("정기 글 본문은 2회까지 시도하고 2번째부터 직전 걸린 부분(코드|문장)을 힌트로 받는다, 상세 사유 기록", async () => {
    const hints: (string | undefined)[] = [];
    const budget: Budget = { calls: 0, reasons: {}, detail: {} };
    const T0 = Date.parse("2026-12-24T07:00:00Z");
    let n = 0;
    let seed = 20261224; const rand = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; // 난수 고정(flaky 제거)
    await runInvestorPosts({ st: memStorage(), ns: "u", rand, reserve: async () => true, sources: [topicSource], ops, now: () => T0,
      draft: (async (k: string, i: unknown, _s?: AbortSignal, h?: string) => {
        if (k === "postjudge") return okVoice(i);
        if (k !== "voice") return k === "topics" ? okVoice(i) : {};
        hints.push(h); n += 1;
        const ok = okVoice(i).candidates[0];
        return { candidates: [n % 2 === 1 ? { ...ok, text: `장기적인 성장성을 보고 투자해야 한다고 생각해요. ${ok.text}` } : ok] };
      }) as never }, T0 + 60_000, budget);
    expect(hints[0]).toBeUndefined();
    expect(hints[1]).toMatch(/^predict\|advice/);
    expect(budget.reasons?.["voice.predict"]).toBeGreaterThan(0);
    expect(Object.keys(budget.detail ?? {})).toContain("voice.predict:advice");
    expect(JSON.stringify(budget.detail)).not.toMatch(/성장성/);
  });
  it("스키마 폐기는 상세로 어느 항목인지 남는다", () => {
    expect(checkAiOutput({ ...GOOD, issue: "가".repeat(61) }, "post", "daon", [])).toMatchObject({ ok: false, code: "schema", hit: "issue" });
  });
});

describe("같은 날 동향 중복 제외", () => {
  const items = [{ title: "A 발표", date: "2026-12-28" }, { title: "B 발표", date: "2026-12-27" }];
  const NOW = Date.parse("2026-12-29T03:00:00Z");
  it("이미 쓴 발표는 건너뛰고 다음 발표를 고른다", () => {
    expect(pickRecent(items, NOW)?.title).toBe("A 발표");
    expect(pickRecent(items, NOW, new Set([trendKey(items[0])]))?.title).toBe("B 발표");
    expect(pickRecent(items, NOW, new Set(items.map(trendKey)))).toBeNull();
  });
});

describe("쟁점·가상 보유 정합", () => {
  const base = { issue: "묶음 상품의 분배금을 어떻게 볼지가 쟁점이에요", pros: ["여러 회사의 배당이 모여 들어온다는 점을 안정감으로 보는 쪽이 있어요", "개별 회사 소식에 덜 흔들린다는 점을 중요하게 보는 쪽이 있어요"], cons: ["회사마다 사정이 달라 분배금이 해마다 들쭉날쭉하다고 보는 쪽이 있어요", "운용 보수가 분배금을 조금씩 줄인다는 점을 짚는 쪽이 있어요"], question: "묶음 상품의 분배금은 어떻게 보시나요?" };
  it("보유 분야 밖 분야를 말하면 정기 글은 폐기, 사람 글 대상(첫 댓글)은 그대로", () => {
    const out = { ...base, issue: "방산 및 우주항공 분야의 사업 구성을 어떻게 볼지가 쟁점이에요" };
    expect(checkAiOutput(out, "post", "haram", [])).toMatchObject({ ok: false, code: "scope" });
    expect(checkAiOutput(out, "post", "gaon", []).ok).toBe(true);
    expect(checkAiOutput(out, "first", "haram", []).ok).toBe(true);
  });
  it("정기 글 분야 풀은 가상 보유와 맞다(하람은 방산·ETF 없음)", () => {
    expect(PERSONA_SECTORS.haram).not.toContain("방산 및 우주항공");
    expect(PERSONA_SECTORS.haram).not.toContain("ETF/펀드");
    expect(PERSONA_SECTORS.gaon).toContain("방산 및 우주항공");
  });
});

describe("가나다 정렬 규칙", () => {
  it("한글 먼저(가나다), 영문 시작은 그 뒤 알파벳순", () => {
    const names = ["SK하이닉스", "삼성전자", "Microsoft Corp.", "카카오", "Apple Inc.", "NAVER", "미국 S&P500 추종 ETF"];
    expect(names.sort(koSort)).toEqual(["미국 S&P500 추종 ETF", "삼성전자", "카카오", "Apple Inc.", "Microsoft Corp.", "NAVER", "SK하이닉스"]);
  });
});

describe("폐기 사유 코드 건수(본문 0)", () => {
  it("첫 댓글 보충에서 폐기되면 kind.code 건수만 쌓인다", async () => {
    const st = memStorage();
    const ops = { hidden: new Set<string>(), restored: new Set<string>() };
    const T0 = Date.parse("2026-12-24T07:00:00Z");
    const budget: Budget = { calls: 0, reasons: {} };
    await runBackfill({ st, ns: "u", reserve: async () => true, ops, now: () => T0, draft: (async () => ({ nonsense: 1 })) as never }, budget);
    expect(JSON.stringify(budget.reasons)).not.toMatch(/nonsense/);
    for (const v of Object.values(budget.reasons!)) expect(Number.isInteger(v)).toBe(true);
  });
});

describe("해외 종목 한국어 통칭·시각 문장 마침표·동향 재시도 힌트", () => {
  const ops = { hidden: new Set<string>(), restored: new Set<string>() };
  const T0 = Date.parse("2026-12-24T07:00:00Z");
  let q = 0; const seqRand = () => { q += 0.137; return q % 1; };
  const GOOD = { issue: "사업 구성을 어떻게 볼지가 쟁점이에요", pros: ["여러 회사의 사업 구성을 함께 살펴본다는 점을 중요하게 보는 쪽이 있어요.", "개별 회사 소식에 덜 흔들린다는 점을 중요하게 보는 쪽이 있어요."], cons: ["회사마다 사정이 달라 구성이 다르다고 보는 쪽이 있어요.", "비용 구조를 따로 살펴본다는 점을 짚는 쪽이 있어요."], question: "사업 구성은 어떻게 보시나요?" };
  it("AI 카드는 해외 종목을 한국어 통칭으로(Inc.·Corporation 0), 이름은 한글 먼저 가나다·영문 시작은 뒤", async () => {
    const st = memStorage();
    await runInvestorPosts({ st, ns: "u", reserve: async () => true, sources: [topicSource], ops, now: () => T0, draft: (async (k: string, i: unknown) => (k === "voice" || k === "postjudge" || k === "topics" ? okVoice(i) : GOOD)) as never, rand: seqRand }, T0 + 60_000);
    const snap = await readSnapshot(st, "u");
    const feed = projectFeed(snap, { now: T0 + 70_000, ops, switchOn: true, paused: null, resumeAfter: null });
    for (const p of feed.posts as FeedPost[]) {
      if (p.attach?.kind !== "holdings") throw new Error("attach");
      const names = p.attach.items.map((i) => i.name);
      expect(names).toEqual([...names].sort(koSort));
      expect(names.join("|")).not.toMatch(/Inc\.|Corporation/);
    }
  });
  it("동향 재시도에는 직전 폐기 코드에 맞는 안내가 붙는다", async () => {
    const seen: (string | undefined)[] = [];
    const st = memStorage();
    await runInvestorPosts({ st, ns: "u", reserve: async () => true, sources: [topicSource], ops, now: () => T0,
      draft: (async (k: string, _i: object, _s?: AbortSignal, h?: string) => { if (k === "trend") { seen.push(h); return { text: "금융안정 상황 점검 결과 및 향후 과제를 한국은행이 알렸어요" }; } if (k === "voice") return okVoice(_i); return GOOD; }) as never,
      trend: async () => ({ inst: "bok", item: { title: "금융안정 상황 점검 결과 및 향후 과제", date: "2026-12-23" } }) }, T0 + 60_000);
    expect(seen.slice(0, 2)).toEqual([undefined, "overlap"]);
  });
});

describe("정기 글 후보 3개 — 첫 통과안 채택·실패 사유 묶음 힌트", () => {
  const ops = { hidden: new Set<string>(), restored: new Set<string>() };
  it("후보 중 하나만 통과해도 글이 되고, 모두 실패하면 사유가 묶여 다음 힌트로 간다", async () => {
    const hints: (string | undefined)[] = [];
    const budget: Budget = { calls: 0, reasons: {}, detail: {} };
    const T0 = Date.parse("2026-12-24T07:00:00Z");
    let n = 0;
    const bad = { text: "제 가상 구성을 보면 장기적인 성장성을 보고 투자해야 한다고 생각해요. 그래서 고민이 돼요.", question: "어떻게 보시나요?" };
    const made = await runInvestorPosts({ st: memStorage(), ns: "u", reserve: async () => true, sources: [topicSource], ops, now: () => T0,
      draft: (async (k: string, i: unknown, _s?: AbortSignal, h?: string) => {
        if (k === "postjudge") return okVoice(i);
        if (k !== "voice") return k === "topics" ? okVoice(i) : {};
        hints.push(h); n += 1;
        return n === 1 ? { candidates: [bad, bad, bad] } : { candidates: [bad, okVoice(i).candidates[0], bad] };
      }) as never }, T0 + 60_000, budget);
    expect(made).toBeGreaterThan(0);
    expect(hints[0]).toBeUndefined();
    expect(hints[1]).toContain("|"); // 첫 호출의 실패 사유가 묶여 전달
    expect(Object.keys(budget.reasons ?? {}).length).toBeGreaterThan(0); // 실패한 후보도 사유로 집계
  });
});
