// 5.280 재설계 — 1인칭 정기 글 검증기(E1~E3·E5) + 구성 뽑기(E4·E6) 회귀
import { describe, expect, it } from "vitest";
import { checkVoice, type VoiceCtx } from "../voice-check";
import { allowedNumbers, drawComposition, drawWeights, historyOf, monthsLabel, sigOf, STOCK_META, DOAM_SECTORS } from "../compose-ai";
import type { SPost } from "../types";

const ctx = (p: VoiceCtx["persona"] = "haram"): VoiceCtx => ({ persona: p, names: ["SK하이닉스", "삼성전자", "엔비디아"], nums: [], periods: [] });
const Q = "회사가 여럿이어도 업종이 같으면 나뉘어 있다고 보시나요?";
const ok = (text: string, q = Q, c = ctx()) => checkVoice({ text, question: q }, c);

describe("정상 예시 통과(planner 예시 포함)", () => {
  it.each([
    ["하람", "제 가상 구성에서 SK하이닉스와 삼성전자가 가장 커서 반도체 쪽으로 기운 모양이에요. 실적 발표를 하나씩 따라가 보려고 고른 설정인데, 같은 업황을 타는 회사들이라 한 이야기에 모여 있는 것 같기도 해요."],
    ["기간", "오래 가져간 구성이에요. 처음에는 나눠 담았다는 설정이었는데 지금 보니 한쪽으로 기운 느낌이라 신경 쓰여요."],
    ["점검", "제 가상 구성을 다시 훑어봤어요. 삼성전자가 가장 크고, 이런 모양이면 실적 소식에 같이 움직일 수 있겠다는 생각이 들어요."],
  ])("%s", (_n, t) => { expect(ok(t)).toMatchObject({ ok: true }); });
  it("질문: 기준 양자택일은 통과", () => {
    expect(ok("제 가상 구성은 해외 비중이 절반쯤이라 원화로 보면. 환율 때문에 원화로 본 모습이 달라지는 게 신경 쓰여요.", "해외 자산은 원화 기준으로 보세요, 달러 기준으로 보세요?")).toMatchObject({ ok: true });
  });
});

describe("재검 4~6 폐기 문장은 새 검증기에서도 폐기", () => {
  const BAD = [
    "배당 증가는 주가 상승 요인이 될 수 있어요", "배당 지급 후 주가가 하락할 수 있어요",
    "금리 상승은 경기 침체를 유발해 업황 부진을 가져올 수 있다는 의견도 있어요", "금리 하락은 투자 심리를 개선시켜 업황 성장을 이끈다고 보는 시각도 있어요",
    "배당 지급 결정이 투자 매력을 높일 것이라는 시각도 있어요", "배당 소식이 긍정적인 영향을 줄 것이라는 쪽이 있어요", "꾸준한 현금 흐름을 기대하는 시각이 있어요",
    "미래 성장성을 고려하면 현재의 부진한 실적은 중요하지 않다는 의견도 있어요", "배당금으로 수익을 얻는다는 시각도 있어요",
    "최근 실적을 바탕으로 투자하는 것이 좋다는 시각이 있어요", "장기적인 성장성을 보고 투자해야 한다는 의견도 있어요",
    "비중이 늘어난다고 보는 쪽이 있어요", "앞으로 커질 거라고 보는 시각이 있어요", "원금을 지킬 수 있다고 보는 쪽이 있어요", "타이밍이 좋다고 보는 시각이 있어요",
  ];
  it.each(BAD)("본문 안에서 폐기: %s", (t) => { expect(ok(`제 가상 구성을 봤어요. ${t}. 그래서 고민이 돼요.`).ok).toBe(false); });
  it("질문 '어떤 분야 구성을 기대할까요?' 폐기", () => { expect(ok("제 가상 구성을 봤어요. 고민이 돼요.", "어떤 분야 구성을 기대할까요?").ok).toBe(false); });
});

describe("E1~E3 신규 금지", () => {
  const T = (s: string) => `제 가상 구성을 봤어요. ${s}. 고민이 돼요.`;
  it.each([
    ["행동 의도(살)", "다음에는 엔비디아를 더 살 생각이에요"], ["행동 의도(줄)", "삼성전자 비중을 줄이려고 해요"], ["행동 의도(바꿀)", "구성을 바꿀 계획이에요"],
    ["2인칭 권유", "여러분도 이렇게 나눠 보세요"], ["평가 단정", "이 구성이 좋은 선택이라고 생각해요"], ["평가(확신)", "저는 확신해요"],
    ["가격 감정", "가격이 올라서 기쁘고 내려가면 불안해요"], ["보유 근거 판단", "담았으니까 괜찮아요"], ["회사 장점", "성장성이 우수한 회사라 골랐어요"],
    ["숫자(전면 금지)", "엔비디아가 35%예요"], ["기간 숫자", "가상으로 8개월 보유했어요"], ["종목 나열", "삼성전자와 SK하이닉스와 엔비디아를 담았어요"], ["숫자(비허용 비중)", "엔비디아가 35%예요"], ["가격 숫자", "5만원이에요"], ["구성 밖 종목", "테슬라도 궁금해요"], ["연락처", "카톡으로 이야기해요"],
  ])("%s", (_n, s) => { expect(ok(T(s)).ok).toBe(false); });
  it("질문의 행동 양자택일 폐기", () => {
    for (const q of ["엔비디아를 더 담을까요?", "지금 팔까요, 둘까요?", "무엇을 더 사야 할까요?"]) expect(ok("제 가상 구성을 봤어요. 고민이 돼요.", q).ok).toBe(false);
  });
  it("구조: 키·문장 수·질문 문형", () => {
    expect(checkVoice({ text: "한 문장이에요.", question: Q }, ctx()).ok).toBe(false);
    expect(checkVoice({ text: "제 가상 구성이에요. 고민이 돼요.", question: "질문이 아니에요" }, ctx()).ok).toBe(false);
    expect(checkVoice({ text: "제 가상 구성이에요. 고민이 돼요.", question: Q, extra: 1 }, ctx()).ok).toBe(false);
    expect(checkVoice("x", ctx()).ok).toBe(false);
  });
  it("도담 금지어·다온 시점어", () => {
    expect(ok("제 가상 구성을 봤어요. 본전 생각이 나요.", Q, ctx("doam")).ok).toBe(false);
    expect(ok("산 시점 때문에 손실 구간이라고 가정한 구성이에요. 처음 가격이 자꾸 먼저 떠올라요.", "처음 세운 이유와 지금 모습 중 무엇을 기준으로 다시 보세요?", ctx("doam"))).toMatchObject({ ok: true });
  });
});

describe("구성 뽑기", () => {
  let seed = 1;
  const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  it("비중: 5% 단위·각 10~40·합 100, n=4~6", () => {
    for (let n = 4; n <= 6; n++) for (let k = 0; k < 50; k++) { const w = drawWeights(n, rand); expect(w.reduce((a, b) => a + b, 0)).toBe(100); expect(w.every((x) => x % 5 === 0 && x >= 10 && x <= 40)).toBe(true); }
  });
  it("성향 규칙: 다온 지수 ETF≥2, 하람 개별만, 가온 국내+해외, 도담 분야 4~5·풀 안", () => {
    for (let k = 0; k < 60; k++) {
      const d = drawComposition("daon", [], new Set(), rand); expect(d.weights.filter((w) => STOCK_META[w.key].index).length).toBeGreaterThanOrEqual(2);
      const h = drawComposition("haram", [], new Set(), rand); expect(h.weights.every((w) => !STOCK_META[w.key].etf)).toBe(true);
      const g = drawComposition("gaon", [], new Set(), rand); expect(g.weights.some((w) => STOCK_META[w.key].region === "kr") && g.weights.some((w) => STOCK_META[w.key].region === "us")).toBe(true);
      const o = drawComposition("doam", [], new Set(), rand); expect(o.weights.length).toBeGreaterThanOrEqual(4); expect(o.weights.every((w) => DOAM_SECTORS.includes(w.key))).toBe(true);
      for (const c of [d, h, g, o]) expect(c.months).toBeGreaterThanOrEqual(3);
    }
  });
  it("E4: 오늘 다른 글의 최대 비중 종목과 겹치지 않는다, 최근 이력과 같은 구성·연속 최대 종목 재추첨", () => {
    for (let k = 0; k < 40; k++) {
      const a = drawComposition("daon", [], new Set(), rand);
      const b = drawComposition("haram", [], new Set([a.top]), rand);
      expect(b.top).not.toBe(a.top);
    }
    const first = drawComposition("daon", [], new Set(), rand);
    const post = { id: "x", h: "ai", topic: "sector", at: 1, st: "shown", ai: { p: "daon", issue: "", pros: [], cons: [], question: "?", voice: { t: "worry", tp: first.topic, mo: 5, text: "t" } }, attach: { kind: "holdings", items: first.weights.map((w) => ({ ticker: w.key, pct5: w.pct5 })), otherPct5: 0 } } as unknown as SPost;
    const hist = historyOf([post]);
    expect(hist[0].sig).toBe(sigOf(first.weights));
    for (let k = 0; k < 40; k++) { const n = drawComposition("daon", hist, new Set(), rand); expect(sigOf(n.weights)).not.toBe(hist[0].sig); expect(n.top).not.toBe(hist[0].top); }
  });
  it("허용 숫자는 비중·분야·지역·ETF 합계뿐, 보유 기간 표기", () => {
    const c = drawComposition("daon", [], new Set(), rand);
    const nums = allowedNumbers(c);
    for (const w of c.weights) expect(nums).toContain(String(w.pct5));
    expect(monthsLabel(14)).toBe("1년 2개월"); expect(monthsLabel(24)).toBe("2년"); expect(monthsLabel(8)).toBe("8개월");
  });
});
