// 5.280 재설계 — 1인칭 정기 글 검증기(E1~E3·E5) + 구성 뽑기(E4·E6) 회귀
import { describe, expect, it } from "vitest";
import { checkVoice, type VoiceCtx } from "../voice-check";
import { pointsOf, drawComposition, drawWeights, historyOf, monthsLabel, sigOf, STOCK_META, DOAM_SECTORS } from "../compose-ai";
import type { SPost } from "../types";

const ctx = (p: VoiceCtx["persona"] = "haram"): VoiceCtx => ({ persona: p, names: ["SK하이닉스", "삼성전자", "엔비디아"], nums: [], periods: [] });
const Q = "회사가 여럿이어도 업종이 같으면 나뉘어 있다고 보시나요?";
const ok = (text: string, q = Q, c = ctx()) => checkVoice({ text, question: q }, c);

describe("정상 예시 통과(planner 예시 포함)", () => {
  it.each([
    ["하람", "AI 및 소프트웨어 분야 종목을 합친 비중이 절반이 넘게 잡혔는데요. 너무 한쪽으로 치우친 건 아닌지 의견이 궁금하네요."],
    ["기간", "오래 가져간 구성이에요. 처음에는 나눠 담았다는 설정이었는데 지금 보니 한쪽으로 기운 느낌이라 신경 쓰여요."],
    ["점검", "제 가상 구성을 다시 훑어봤어요. 삼성전자가 가장 크고, 같은 분야 종목이 모여 있는 모양이라는 생각이 들어요."],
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
    expect(checkVoice({ text: "오래 가져간 구성이에요. 한쪽으로 기운 느낌이에요. 신경이 쓰여요. 한 번 더 봤어요. 다섯 번째예요.", question: Q }, ctx()).ok).toBe(false); // 5문장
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
  it("monthsLabel 표기", () => {
    expect(monthsLabel(14)).toBe("1년 2개월"); expect(monthsLabel(24)).toBe("2년"); expect(monthsLabel(8)).toBe("8개월");
  });
});

describe("사실 지점(코드 계산)·비율어·1위 검사", () => {
  const comp = (persona: "haram" | "doam", w: [string, number][]) => ({ persona, weights: w.map(([key, pct5]) => ({ key, pct5 })), months: 12, topic: "concentration", top: w[0][0] });
  it("비율 표현어는 폐기, 카드 %만 허용(5.280 대표 지시)", () => {
    const c = { ...ctx(), names: ["애플"], nums: ["30", "55"], ratio: [] as string[], qKeys: ["애플", "분야"] };
    expect(checkVoice({ text: "애플이 30%인데요. 분야가 한쪽으로 모인 건 아닌지 궁금하네요.", question: "애플은 분야로 보세요?" }, c)).toMatchObject({ ok: true });
    expect(checkVoice({ text: "애플이 셋 중 하나쯤인데요. 분야가 한쪽으로 모인 건 아닌지 궁금하네요.", question: "애플은 분야로 보세요?" }, c)).toMatchObject({ ok: false, code: "ratio" });
    expect(checkVoice({ text: "애플이 40%인데요. 분야가 한쪽으로 모인 건 아닌지 궁금하네요.", question: "애플은 분야로 보세요?" }, c)).toMatchObject({ ok: false, code: "num" }); // 카드에 없는 %
    expect(checkVoice({ text: "애플이 절반쯤인데요. 분야가 한쪽으로 모인 건 아닌지 궁금하네요.", question: "애플은 분야로 보세요?" }, c)).toMatchObject({ ok: false, code: "ratio" });
  });
  it("하람: 1위·분야 합계 문장은 정확한 %, 허용 숫자 = 카드 값·합계", () => {
    const p = pointsOf(comp("haram", [["AAPL", 30], ["GOOGL", 20], ["NVDA", 25], ["000660", 25]]));
    expect(p.points[0]).toBe("가장 큰 비중: 애플 — 30%");
    expect(p.points.join("")).not.toMatch(/몫/);
    expect(p.points.some((x) => x.includes("AI 및 소프트웨어 분야") && x.includes("— 50%"))).toBe(true);
    expect(p.nums).toEqual(expect.arrayContaining(["30", "20", "25", "50"]));
    expect(p.points.join("")).not.toMatch(/표현|셋 중|절반/);
  });
  it("도담: 1위 분야만 topOk", () => {
    const p = pointsOf(comp("doam", [["ETF/펀드", 35], ["AI 및 반도체", 25], ["금융", 20], ["에너지", 20]]));
    expect(p.topOk).toEqual(["ETF/펀드"]);
  });
  const cx = { ...ctx(), names: ["애플", "알파벳", "엔비디아"], ratio: [] as string[], nums: ["30"], topOk: ["애플", "AI 및 소프트웨어", "소프트웨어"], entities: ["애플", "알파벳", "엔비디아", "AI 및 소프트웨어", "소프트웨어"], qKeys: ["애플", "분야", "업종", "구성"] };
  const o2 = (t: string, q = Q) => checkVoice({ text: t, question: q }, cx);
  it("1위가 아닌 대상에 '가장 큰'을 쓰면 폐기, 1위는 통과", () => {
    expect(o2("제 가상 구성에서 알파벳이 가장 큰 비중이라 신경 쓰여요. 같은 분야가 모여 있어서요.").ok).toBe(false);
    expect(o2("제 가상 구성에서 애플이 가장 큰 비중이라 신경 쓰여요. 같은 분야가 모여 있어서요.")).toMatchObject({ ok: true });
  });
  it("비율 표현어는 모두 폐기, 카드 %는 통과", () => {
    expect(o2("제 가상 구성에서 애플이 절반 가까이예요. 신경 쓰여요.").ok).toBe(false);
    expect(o2("제 가상 구성에서 애플이 제 몫에 가까운 비중이에요. 신경 쓰여요.").ok).toBe(false);
    expect(o2("제 가상 구성에서 애플이 셋 중 하나쯤이에요. 신경 쓰여요.").ok).toBe(false);
    expect(o2("제 가상 구성에서 애플이 30%예요. 신경 쓰여요.")).toMatchObject({ ok: true });
  });
  it("회사 상태·실적 서술, '~라는 쪽에서는', 막연한 질문 폐기", () => {
    expect(o2("삼성전자라는 쪽에서는 실적이 꾸준히 나오는 편이라 신경 쓰여요. 같은 분야가 모여 있어요.").ok).toBe(false);
    expect(o2("제 가상 구성에서 엔비디아 쪽이 더디게 회복하는 것 같아요. 신경 쓰여요.").ok).toBe(false);
    expect(o2("제 가상 구성에서 애플이 눈에 띄어요. 신경 쓰여요.", "어떤 기준으로 비중을 보시나요?").ok).toBe(false);
    expect(o2("제 가상 구성에서 애플이 눈에 띄어요. 신경 쓰여요.", "실적을 기준으로 애플을 보세요?").ok).toBe(false);
  });
  it("본문 물음표 폐기·질문 되풀이 폐기·보유 ETF 약칭(코스피) 허용", () => {
    // 물음표 문장·질문 되풀이 문장은 제거한 뒤 2문장 이상이면 통과, 아니면 폐기
    expect(o2("제 가상 구성을 봤어요. 이 구성이 어떤가요? 고민이 돼요.")).toMatchObject({ ok: true, text: "제 가상 구성을 봤어요. 고민이 돼요." });
    expect(o2("제 가상 구성을 봤어요. 고민이 돼요. 회사가 여럿이어도 업종이 같으면 나뉘어 있다고 보시나요.")).toMatchObject({ ok: true, text: "제 가상 구성을 봤어요. 고민이 돼요." });
    expect(o2("제 가상 구성을 봤어요. 이 구성이 어떤가요?").ok).toBe(true); // 1문장 남아도 허용(1~4문장)
    const c2 = { ...ctx("daon"), names: ["코스피200 추종 ETF"] };
    expect(checkVoice({ text: "제 가상 구성에서 코스피 쪽 상품이 하나 있어요. 나머지와 어떻게 나눠 볼지 고민이 돼요.", question: Q }, c2)).toMatchObject({ ok: true });
  });
  it("모의 배터리: 다온·가온 대표 문장은 3회 재시도 안에서 통과할 만큼 자연스러운 형태를 받아 준다", () => {
    const c = { ...ctx("daon"), names: ["미국 S&P500 추종 ETF", "코스피200 추종 ETF", "삼성전자", "카카오"], ratio: ["셋 중 하나쯤", "작은 편"], qKeys: ["지수", "해외", "개별"], topOk: ["삼성전자", "ETF/펀드"], entities: ["미국 S&P500 추종 ETF", "코스피200 추종 ETF", "삼성전자", "카카오", "ETF/펀드"] };
    const g = { ...ctx("gaon"), names: ["테슬라", "알파벳", "NAVER"], ratio: ["넷 중 하나쯤"], qKeys: ["업황", "알파벳"], topOk: ["알파벳"], entities: ["테슬라", "알파벳", "NAVER"] };
    const A: [typeof c, string, string][] = [
      [c, "지수 상품이 셋 중 하나쯤이라 삼성전자, 카카오 같은 개별 종목이랑 같이 놓고 보는 게 맞나 싶어요.", "다들 지수 상품이랑 개별 종목은 따로 보세요?"],
      [c, "코스피 상품과 미국 지수 상품이 같이 있는데요. 해외랑 국내를 나눠서 보는 게 편해요.", "다들 해외랑 국내는 따로 보세요?"],
      [g, "알파벳이 넷 중 하나쯤인데요. 테슬라와 NAVER는 업황이 달라서 같이 묶어도 되는지 궁금하네요.", "다들 업황이 다른 회사는 한 묶음으로 보세요?"],
    ];
    for (const [cc, t, q] of A) expect(checkVoice({ text: t, question: q }, cc)).toMatchObject({ ok: true });
  });
});

describe("새 형식(질문 칸 없음) — 대표 말투 12-30", () => {
  const c = { ...ctx("haram"), names: ["삼성전자"], qKeys: ["분야", "비중", "AI"], ratio: ["절반이 넘게"] };
  it("질문 칸 없이 본문만 통과, 본문 끝 물음 허용", () => {
    expect(checkVoice({ text: "AI 및 소프트웨어 분야 종목을 합친 비중이 절반이 넘게 잡혔는데요. 너무 한쪽으로 치우친 건 아닌지 의견이 궁금하네요." }, c)).toMatchObject({ ok: true, question: "" });
    expect(checkVoice({ text: "분야 비중이 절반이 넘게 잡혔어요. 다들 한 분야 비중 어디까지 괜찮다고 보세요?" }, c)).toMatchObject({ ok: true });
  });
  it("물음이 중간에 있거나 2개면 폐기, 질문 핵심어 없으면 폐기", () => {
    expect(checkVoice({ text: "분야 비중이 궁금한데요? 절반이 넘게 잡혔어요." }, c).ok).toBe(false);
    expect(checkVoice({ text: "분야 비중이 절반이 넘게 잡혔어요. 어때요? 다들 비중은 어떠세요?" }, c).ok).toBe(false);
    expect(checkVoice({ text: "분야 비중이 절반이 넘게 잡혔어요. 다들 요즘 어떠세요?" }, c).ok).toBe(false);
  });
  it("반려 문형·긴 문장·합쇼체 폐기", () => {
    for (const t of ["분야 비중이 절반이 넘게 잡혔어요. 이걸 두고 의견을 구하고 싶어요.", "분야 비중이 절반이 넘게 잡혔어요. 어떤 기준으로 바라봐야 할지 고민이에요.", "분야 비중이 절반이 넘게 잡혔어요. 나눠 보고 싶어요.", "분야 비중이 절반이 넘게 잡혔습니다.", "분야 비중이 절반이 넘게 잡혀서 한쪽으로 치우친 건 아닌지 계속 생각하게 되고 의견도 듣고 싶고 다른 분들은 어떻게 하는지도 정말 궁금해서 적어 봤어요."])
      expect(checkVoice({ text: t }, c).ok).toBe(false);
  });
  it("다양성: 최근 글과 첫 어절이 같으면 재시도", () => {
    const t = "분야 비중이 절반이 넘게 잡혔는데요. 너무 한쪽인가 싶네요.";
    expect(checkVoice({ text: t }, { ...c, recent: ["분야 구성을 보니 신기해요."] })).toMatchObject({ ok: false, code: "same" });
    expect(checkVoice({ text: t }, { ...c, recent: ["요즘 구성을 보니 신기해요."] }).ok).toBe(true);
  });
});

describe("few-shot 예시는 검증기를 통과한다(말투 기준 고정)", () => {
  it("VOICE_FEWSHOT 9개 전부 ok", async () => {
    const { VOICE_FEWSHOT } = await import("../ai-prompt");
    expect(VOICE_FEWSHOT.length).toBeGreaterThanOrEqual(8);
    for (const f of VOICE_FEWSHOT) {
      const persona = f.label.startsWith("다온") ? "daon" : f.label.startsWith("하람") ? "haram" : f.label.startsWith("가온") ? "gaon" : "doam";
      const c = { ...ctx(persona as never), names: ["삼성전자", "코스피200 추종 ETF"], ratio: [] as string[], nums: ["35", "70", "30", "60", "25", "20"], periods: ["4년"], qKeys: ["지수", "분야", "환율", "처음", "오래", "구성", "업황", "해외", "개별", "항목", "비중", "ETF", "종목", "국내", "점검", "손실", "앱", "기준", "배당", "ETF"], topOk: ["ETF/펀드", "삼성전자"], entities: ["ETF/펀드"] };
      expect(checkVoice({ text: f.text }, { ...c, purposeKind: f.kind, needPct: true, reason: { tokens: [] }, allow: { account: ["연금저축", "일반 계좌"], strategy: ["커버드콜"], mentor: ["린치"] } }), f.label).toMatchObject({ ok: true });
    }
  });
});

describe("종목 이름 한글 풀어쓰기 폐기·이름 속 숫자 허용", () => {
  const c = { ...ctx("daon"), names: ["코스피200 추종 ETF"], qKeys: ["지수", "분야", "구성"], ratio: ["셋 중 하나쯤"] };
  it("코스피이십백 추종 이티에프 → spell 폐기", () => {
    expect(checkVoice({ text: "코스피이십백 추종 이티에프가 셋 중 하나쯤인데요. 지수 구성이 궁금하네요." }, c)).toMatchObject({ ok: false, code: "spell" });
  });
  it("이름 그대로(코스피200 추종 ETF)는 통과", () => {
    expect(checkVoice({ text: "코스피200 추종 ETF가 셋 중 하나쯤인데요. 지수 구성이 궁금하네요." }, c)).toMatchObject({ ok: true });
  });
});

describe("지시어 유출·내용 없는 마무리·점검 글 구체 항목", () => {
  const c = { ...ctx("haram"), names: ["삼성전자"], qKeys: ["분야", "구성", "항목", "환율"], ratio: [] as string[] };
  it("'결을/결이' 유출 폐기", () => {
    expect(checkVoice({ text: "환율 변화가 자산에 미치는 결을 유심히 봤어요. 구성 얘기가 궁금하네요." }, c)).toMatchObject({ ok: false, code: "leak" });
  });
  it("'~봤는데요.'로 끝나면 폐기, 물음으로 끝나면 허용", () => {
    expect(checkVoice({ text: "오래 둔 구성이라 다시 볼 항목을 적어 봤는데요." }, c)).toMatchObject({ ok: false, code: "dangle" });
    expect(checkVoice({ text: "오래 둔 구성이라 분야 구성을 적어 봤는데요. 다들 구성은 어떻게 점검하세요?" }, c)).toMatchObject({ ok: true });
  });
  it("concrete가 있으면 구체 항목 말이 없는 글은 vague", () => {
    const cc = { ...c, concrete: ["분야", "국내", "해외", "지수", "개별", "처음", "이유", "비중"] };
    expect(checkVoice({ text: "오래 둔 구성을 한 번 훑어봤어요. 항목이 뭔지 모르겠어요." }, cc)).toMatchObject({ ok: false, code: "vague" });
    expect(checkVoice({ text: "오래 둔 구성을 훑어봤어요. 국내와 해외가 어떻게 섞였는지 모르겠어요." }, cc)).toMatchObject({ ok: true });
  });
});

describe("문법: '다들은' 비문", () => {
  const c = { ...ctx("haram"), names: ["삼성전자"], qKeys: ["분야", "구성"], ratio: [] as string[] };
  it("'다들은' 폐기, '다들'·'다른 분들은' 통과", () => {
    expect(checkVoice({ text: "분야 구성이 궁금한데요. 다들은 어떻게 보세요?" }, c)).toMatchObject({ ok: false, code: "gram" });
    expect(checkVoice({ text: "분야 구성이 궁금하네요. 다른 분들은 분야를 어떻게 보세요?" }, c)).toMatchObject({ ok: true });
    expect(checkVoice({ text: "분야 구성이 궁금하네요. 다들 분야는 어떻게 나누세요?" }, c)).toMatchObject({ ok: true });
  });
});

describe("블랙리스트(문어체·번역체) 폐기", () => {
  const c = { ...ctx("haram"), names: ["삼성전자"], qKeys: ["분야", "구성"], ratio: [] as string[] };
  it.each(["처음 산 가격에 마음이 묶이더라고요", "다시 한번 되짚어 봤어요", "분야 구성을 통해 알게 됐어요", "이 구성의 쟁점이에요", "여정이 길었어요"])("%s", (x) => {
    expect(checkVoice({ text: `분야 구성이 궁금한데요. ${x}.` }, c).ok).toBe(false);
  });
});

describe("다양성(구절)·점검 글 마무리·쏠림 주제 지점", () => {
  const c = { ...ctx("haram"), names: ["삼성전자"], qKeys: ["분야", "구성", "처음"], ratio: [] as string[] };
  it("최근 글과 3어절 구절이 겹치면 same", () => {
    const r = checkVoice({ text: "분야 구성을 보니 처음 산 가격이 계속 머릿속에 남아요." }, { ...c, recent: ["요즘은 처음 산 가격이 계속 머릿속에 남아요."] });
    expect(r).toMatchObject({ ok: false, code: "same" });
    expect(checkVoice({ text: "분야 구성을 보니 처음 이유가 자꾸 떠올라요." }, { ...c, recent: ["요즘은 처음 산 가격이 계속 머릿속에 남아요."] }).ok).toBe(true);
  });
  it("점검 글(concrete)은 사실 나열로 끝나면 nofeel, 느낌·물음이면 통과", () => {
    const cc = { ...c, concrete: ["분야", "처음"], nums: ["40"] };
    expect(checkVoice({ text: "분야 구성을 한 번 훑어봤어요. 처음 이유 쪽은 40%예요." }, cc)).toMatchObject({ ok: false, code: "nofeel" });
    expect(checkVoice({ text: "분야 구성을 한 번 훑어봤어요. 처음 이유가 아직 맞는지 모르겠어요." }, cc)).toMatchObject({ ok: true });
  });
  it("쏠림 주제(concentration)는 가장 큰 항목·합계 40% 이상만 짚는다", () => {
    const comp = { persona: "daon" as const, weights: [{ key: "AAPL", pct5: 25 }, { key: "GOOGL", pct5: 25 }, { key: "NVDA", pct5: 25 }, { key: "000660", pct5: 25 }], months: 12, topic: "concentration", top: "AAPL" };
    const p = pointsOf(comp as never);
    expect(p.points.every((x) => /— (\d+)%/.test(x) && Number(x.match(/— (\d+)%/)![1]) >= 40) || p.points[0] === "여러 항목으로 나뉜 구성").toBe(true);
  });
});

describe("라벨 접합 유출·news 연결 항목", () => {
  const c = { ...ctx("gaon"), names: ["테슬라"], qKeys: ["환율", "해외"], nums: ["35"], ratio: [] as string[] };
  it("'자산해외'·'포함을 합친' 접합 문구 폐기", () => {
    expect(checkVoice({ text: "해외에 투자하는 자산해외 종목·미국 지수 ETF 포함을 합친 비중이 35%예요. 환율이 신경 쓰이네요." }, c)).toMatchObject({ ok: false, code: "leak" });
  });
  it("mustPct가 있으면 본문이 그 %를 말해야 통과(link)", () => {
    const cc = { ...c, mustPct: 35 };
    expect(checkVoice({ text: "환율 소식을 봤는데요. 해외 비중이 35%예요." }, cc)).toMatchObject({ ok: true });
    expect(checkVoice({ text: "환율 소식을 봤는데요. 구성을 다시 봤어요." }, cc)).toMatchObject({ ok: false, code: "link" });
  });
  it("newsLink: 환율→해외, 금리→국내, 연결 항목 0이면 null", async () => {
    const { newsLink } = await import("../compose-ai");
    const comp = { persona: "gaon" as const, weights: [{ key: "AAPL", pct5: 35 }, { key: "000660", pct5: 65 }], months: 12, topic: "fx", top: "000660" };
    expect(newsLink(comp as never, "환율 변동성 점검")).toMatchObject({ pct: 35 });
    expect(newsLink(comp as never, "통화신용정책 운영방향 공개")).toMatchObject({ pct: 65 });
    expect(newsLink(comp as never, "금융안정 보고서 발간")).toBeNull();
  });
});

describe("nofeel 완화·막연한 '항목' 폐기", () => {
  const c = { ...ctx("haram"), names: ["삼성전자"], qKeys: ["분야", "구성", "처음", "국내"], ratio: [] as string[], nums: ["40"], concrete: ["분야", "처음", "국내"] };
  it("정상 느낌 문장은 통과, % 사실 단정으로만 끝나면 nofeel", () => {
    expect(checkVoice({ text: "분야 구성을 훑어봤어요. 처음 담았을 때가 생각나요." }, c)).toMatchObject({ ok: true });
    expect(checkVoice({ text: "분야 구성을 훑어봤어요. 처음 이유를 가만히 떠올려 보게 돼요." }, c)).toMatchObject({ ok: true });
    expect(checkVoice({ text: "분야 구성을 훑어봤어요. 국내 비중이 40%예요." }, c)).toMatchObject({ ok: false, code: "nofeel" });
  });
  it("'어떤 항목을 먼저 살필지' 같은 막연한 항목 표현 폐기", () => {
    expect(checkVoice({ text: "분야 구성을 훑어봤어요. 어떤 항목을 먼저 살필지 모르겠어요." }, c)).toMatchObject({ ok: false, code: "vague" });
    expect(checkVoice({ text: "분야 구성을 훑어봤어요. 국내 비중은 어떻게 점검하세요?" }, c)).toMatchObject({ ok: true });
  });
});

describe("1인칭 직접 서술(obs)·글 목적(purpose0/pend)", () => {
  const c = { ...ctx("daon"), names: ["삼성전자"], nums: ["30", "35"], qKeys: ["분야", "비중", "종목"], ratio: [] as string[] };
  it("비중 문장의 '-더라고요'·'30%나' 폐기", () => {
    expect(checkVoice({ text: "AI가 30%나 차지하고 있더라고요. 분야 비중이 신경 쓰여요." }, c)).toMatchObject({ ok: false, code: "obs" });
    expect(checkVoice({ text: "분야 비중이 30%나 돼요. 신경 쓰여요." }, c)).toMatchObject({ ok: false, code: "obs" });
    expect(checkVoice({ text: "삼성전자가 한 종목에 몰려 있더라고요. 비중이 신경 쓰여요." }, c)).toMatchObject({ ok: false, code: "obs" });
  });
  it("느낌 문장의 '-더라고요'와 직접 서술은 통과", () => {
    expect(checkVoice({ text: "AI 쪽이 30%예요. 분야 비중을 보니 신경 쓰여요." }, c)).toMatchObject({ ok: true });
    expect(checkVoice({ text: "분야 비중은 30% 담고 있어요. 앱 열 때마다 신경 쓰이더라고요." }, c)).toMatchObject({ ok: true });
  });
  it("목적 표지가 첫 문장에 없으면 purpose0", () => {
    const k = { ...c, purposeKind: "concern" as const };
    expect(checkVoice({ text: "삼성전자 비중이 30%예요. 요즘 고민이에요." }, k)).toMatchObject({ ok: false, code: "purpose0" });
    expect(checkVoice({ text: "비중 때문에 고민이에요. 삼성전자가 30%라서 신경 쓰여요." }, k)).toMatchObject({ ok: true });
  });
  it("목적별 마무리: 질문은 물음 필수·점검은 결과 한 줄", () => {
    expect(checkVoice({ text: "비율이 궁금한 게 있어요. 삼성전자 비중은 30%예요." }, { ...c, purposeKind: "ask" })).toMatchObject({ ok: false, code: "pend" });
    expect(checkVoice({ text: "비율이 궁금한 게 있어요. 삼성전자 비중이 30%인데 다들 한 종목은 어디까지 두세요?" }, { ...c, purposeKind: "ask" })).toMatchObject({ ok: true });
    expect(checkVoice({ text: "구성 점검해 봤어요. 비중은 삼성전자 30%예요." }, { ...c, purposeKind: "review" })).toMatchObject({ ok: true });
    expect(checkVoice({ text: "제 포트폴리오 공유해요. 삼성전자 비중은 30%예요." }, { ...c, purposeKind: "share" })).toMatchObject({ ok: true });
  });
});

describe("말투 보정(내→제·이중 연결·고민 대상 일치·막연한 느낌)", () => {
  const c = { ...ctx("daon"), names: ["알파벳"], nums: ["30"], qKeys: ["분야", "비중", "종목", "해외"], ratio: [] as string[] };
  it("'내 포트폴리오'·'내가'는 gram", () => {
    expect(checkVoice({ text: "내 포트폴리오 공유해요. 분야 비중은 알파벳 30%예요." }, { ...c, purposeKind: "share" })).toMatchObject({ ok: false, code: "gram" });
    expect(checkVoice({ text: "제 포트폴리오 공유해요. 분야 비중은 알파벳 30%예요." }, { ...c, purposeKind: "share" })).toMatchObject({ ok: true });
  });
  it("한 문장 '라서 … 라' 이중 연결은 conn", () => {
    expect(checkVoice({ text: "알파벳 비중이 30%라서 한 종목에 몰린 느낌이라 고민이에요." }, { ...c, purposeKind: "concern" })).toMatchObject({ ok: false, code: "conn" });
  });
  it("고민 대상(알파벳)과 다른 대상으로 묻으면 pend", () => {
    expect(checkVoice({ text: "알파벳이 30%라서 고민이에요. 해외 비중은 어디까지 두세요?" }, { ...c, purposeKind: "concern" })).toMatchObject({ ok: false, code: "pend" });
    expect(checkVoice({ text: "알파벳이 30%라서 고민이에요. 한 종목은 어디까지 두세요?" }, { ...c, purposeKind: "concern" })).toMatchObject({ ok: true });
  });
  it("공유 글의 막연한 느낌 문장은 vagfeel", () => {
    expect(checkVoice({ text: "제 분야 비중 공유해요. 오래 기다리는 시간이 신경 쓰이네요." }, { ...c, purposeKind: "share" })).toMatchObject({ ok: false, code: "vagfeel" });
    expect(checkVoice({ text: "제 포트폴리오 공유해요. 알파벳 비중이 30%라 신경 쓰이네요." }, { ...c, purposeKind: "share" })).toMatchObject({ ok: true });
  });
});

describe("지시어·반복·% 필수·표지 확장", () => {
  const c = { ...ctx("haram"), names: ["알파벳"], nums: ["30", "70"], qKeys: ["분야", "AI·소프트웨어 쪽", "AI·소프트웨어"], ratio: [] as string[] };
  it("물음의 짧은 지시어('이 비중')를 같은 대상으로 인정(qvague·pend)", () => {
    expect(checkVoice({ text: "AI·소프트웨어 쪽이 70%라서 고민이에요. 이 비중은 다들 어떻게 보세요?" }, { ...c, purposeKind: "concern" })).toMatchObject({ ok: true });
  });
  it("같은 구절 6자 이상 반복은 rep(이름 재언급은 허용)", () => {
    expect(checkVoice({ text: "자율주행 및 모빌리티 분야가 고민이에요. 자율주행 및 모빌리티 분야가 70%예요." }, { ...c, purposeKind: "concern" })).toMatchObject({ ok: false, code: "rep" });
    expect(checkVoice({ text: "알파벳이 30%라서 고민이에요. 알파벳은 한 종목 비중이 어디까지 맞는지 모르겠어요" }, { ...c, purposeKind: "concern" })).toMatchObject({ ok: true });
  });
  it("고민 글은 % 필수", () => {
    expect(checkVoice({ text: "분야 비중 때문에 고민이에요. 한 쪽으로 모인 것 같아서 신경 쓰이네요." }, { ...c, purposeKind: "concern", needPct: true })).toMatchObject({ ok: false, code: "nopct" });
  });
  it("표지 확장: 신경 쓰여요·보여 드려요·정리해 봤어요·물어볼게요", () => {
    expect(checkVoice({ text: "분야 비중이 신경 쓰여요. 알파벳이 30%예요. 한 종목은 어디까지 두세요?" }, { ...c, purposeKind: "concern" })).toMatchObject({ ok: true });
    expect(checkVoice({ text: "분야 구성 보여 드려요. 알파벳이 30%예요." }, { ...c, purposeKind: "share" })).toMatchObject({ ok: true });
    expect(checkVoice({ text: "분야 비중을 정리해 봤어요. 알파벳이 30%예요." }, { ...c, purposeKind: "review" })).toMatchObject({ ok: true });
    expect(checkVoice({ text: "분야 비중 물어볼게요. 알파벳이 30%인데 한 종목은 어디까지 두세요?" }, { ...c, purposeKind: "ask" })).toMatchObject({ ok: true });
  });
});

describe("같은 % 재언급·내용 없는 소감 종결·눈에 밟혀요", () => {
  const c = { ...ctx("haram"), names: ["삼성전자"], nums: ["75", "20"], qKeys: ["분야", "국내", "비중"], ratio: [] as string[] };
  it("같은 % 두 번은 dup", () => {
    expect(checkVoice({ text: "국내 비중은 75%예요. 국내 쪽에 75%가 쏠려 있어요." }, c)).toMatchObject({ ok: false, code: "dup" });
    expect(checkVoice({ text: "국내 비중은 75%예요. 해외는 20%예요." }, c)).toMatchObject({ ok: true });
  });
  it("'명확해졌어요'·'한눈에 들어와' 종결은 vague, '눈에 밟히'는 speech", () => {
    expect(checkVoice({ text: "분야 비중을 점검해 봤어요. 개별 회사와 지수 상품의 비중이 한눈에 들어와서 명확해졌어요." }, c)).toMatchObject({ ok: false, code: "vague" });
    const r = checkVoice({ text: "국내 비중이 75%라 눈에 밟히네요." }, c);
    expect(r.ok).toBe(false);
    expect(["speech", "obs"]).toContain(r.ok ? "" : r.code); // 눈에 밟히는 표현과 사실 문장 관찰형 종결 모두 폐기
  });
});

describe("첫 댓글·종합도 같은 말투 규칙(checkReply·reply 프롬프트)", () => {
  it("1인칭 구어체 댓글 통과, 남 얘기·문어체·숫자·글쓴이 지칭·권유는 폐기", async () => {
    const { checkReply } = await import("../ai");
    const ok = (t: string) => checkReply({ text: t }, "first", "haram", ["본문 원문 전혀 다른 내용입니다"]);
    expect(ok("저도 한 분야가 커서 비슷한 생각을 해 봤어요. 이 비중은 다들 어떻게 두세요?")).toMatchObject({ ok: true });
    expect(ok("저도 비중이 몰려 있더라고요. 신경 쓰이네요.")).toMatchObject({ ok: false, code: "obs" });
    expect(ok("글쓴이 구성이 좋아 보여요.")).toMatchObject({ ok: false });
    expect(ok("저는 30%쯤 두고 있어요.")).toMatchObject({ ok: false, code: "num" });
    expect(ok("이 분야는 지금 사세요.")).toMatchObject({ ok: false });
    expect(ok("분야를 살펴보았습니다.")).toMatchObject({ ok: false });
    const r = checkReply({ text: "저도 비슷해요. 분야가 나뉘어 있어요." }, "summary", "daon", []);
    expect(r).toMatchObject({ ok: true, body: { voice: { t: "sum" }, issue: "", pros: [] } });
  });
  it("buildAiPrompt(first·summary)는 공용 말투 규칙과 후보 3개 JSON을 쓴다", async () => {
    const { buildAiPrompt } = await import("../ai-prompt");
    const p = buildAiPrompt("summary", { 자료: { 본문: "x" } });
    expect(p).toContain("candidates");
    expect(p).toContain("'내 포트폴리오'·'내가' 금지");
    expect(p).toContain("지시문");
  });
});

describe("5.280 오탐 완화 — 회사라서·수익원·실적과·제 계좌", () => {
  const c = ctx("haram");
  const t = (text: string, extra: Partial<VoiceCtx> = {}) => checkVoice({ text }, { ...c, ...extra });
  it("'회사라서'·'회사만'은 사라·사만으로 걸리지 않는다", () => {
    const r = t("제 구성은 아는 회사라서 골랐어요. 그런데 회사만 모아 둔 구성이라 한쪽으로 쏠렸나 싶어요.");
    expect(r.ok ? "" : r.code === "dict" || r.code === "num" ? r.code : "").toBe("");
  });
  it("'수익원'은 predict, '실적과 사업 구조'는 eval로 걸리지 않는다", () => {
    const r = t("제 구성에서 삼성전자 실적과 사업 구조를 직접 챙겨 보고 싶어서 골랐어요.");
    expect(r.ok ? "" : r.code).not.toBe("eval");
    const r2 = t("달리오는 서로 덜 엮인 수익원을 여럿 두라고 했어요. 그런데 제 구성은 한쪽이 50%예요.");
    expect(r2.ok ? "" : r2.code).not.toBe("predict");
  });
  it("'제 계좌는'은 contact로 걸리지 않고 '계좌번호'는 걸린다", () => {
    const r = t("제 계좌는 해외 쪽이 80%예요.");
    expect(r.ok ? "" : r.code).not.toBe("contact");
    const r2 = t("제 계좌번호를 알려 드릴게요.");
    expect(r2.ok).toBe(false);
  });
});

describe("5.280 오탐 — 포트폴리오를", () => {
  it("'포트폴리오를'이 '오를'(예측어)로 걸리지 않는다", () => {
    const r = checkVoice({ text: "제 포트폴리오를 가볍게 보여 드릴게요. 해외 쪽은 55%예요." }, ctx("haram"));
    expect(r.ok ? "" : r.hit).not.toBe("오를");
  });
});

describe("5.280 오탐 — 이미 한 일의 이유(싶어서 ~했어요)", () => {
  const bad = (text: string) => { const r = checkVoice({ text }, ctx("haram")); return r.ok ? "" : r.code; };
  it("'~하고 싶어서 골랐어요'는 act가 아니고 지금 사고 싶다는 act다", () => {
    expect(bad("오래 들고 가고 싶어서 삼성전자를 골랐어요. 지금은 해외 쪽이 55%예요.")).not.toBe("act");
    expect(bad("삼성전자를 더 사고 싶어요. 지금은 해외 쪽이 큰 편이에요.")).toBe("act");
  });
});

describe("5.280 카드에 없는 자산 유형(absent)", () => {
  const run = (text: string, strategy: string[] = []) => checkVoice({ text }, { ...ctx("daon"), purposeKind: "share", needPct: true, reason: { tokens: ["IRP"] }, allow: { account: ["IRP"], strategy, mentor: [] } });
  it("채권·배당을 카드에 없는데 말하면 absent", () => {
    const r = run("제 포트폴리오 공유해요. IRP에 채권형을 섞고 싶어서 골랐어요.");
    expect(r.ok ? "" : r.code).toBe("absent");
    const r2 = run("제 포트폴리오 공유해요. IRP에 배당 나오는 종목을 넣고 싶어서 골랐어요.");
    expect(r2.ok ? "" : r2.code).toBe("absent");
  });
});

describe("5.280 소재 직복제(copy)·물음 대상 % 누락(pend)", () => {
  const base = { ...ctx("haram"), purposeKind: "share" as const, needPct: true, reason: { tokens: [] as string[] } };
  it("소재 문장과 연속 10자 이상 같으면 copy", () => {
    const material = ["달러로 들고 있는 것 자체가 분산이라고 생각해요"];
    const r = checkVoice({ text: "제 구성 공유해요. 달러로 들고 있는 것 자체가 분산이라고 생각해서 골랐어요. 알파벳은 30%예요." }, { ...base, material, nums: ["30"] });
    expect(r.ok ? "" : r.code).toBe("copy");
    const r2 = checkVoice({ text: "제 구성 공유해요. 환율 걱정보다 달러 자산을 같이 두고 싶어서 골랐어요. 알파벳은 30%예요." }, { ...base, material, nums: ["30"] });
    expect(r2.ok ? "" : r2.code).not.toBe("copy");
  });
  it("비중을 묻는 질문 글에 %가 없으면 pend", () => {
    const c = { ...ctx("haram"), purposeKind: "ask" as const, needPct: true, reason: { tokens: [] as string[] } };
    const r = checkVoice({ text: "제 구성에서 궁금한 게 있어요. 제가 아는 회사 위주로 담고 싶어서 골랐거든요. SK하이닉스 비중은 다들 어느 정도까지 두세요?" }, c);
    expect(r.ok ? "" : r.code).toBe("pend");
  });
});

describe("5.280 메타 도입 금지·이유-구성 일치", () => {
  it("'글을 쓰게 되었어요'·'글을 올려요'·'적어 봐요'는 meta 폐기", () => {
    for (const t of ["비율이 궁금해서 글을 쓰게 되었어요. 알파벳은 30%예요.", "제 구성을 공유하려고 글을 올려요. 알파벳은 30%예요.", "비중을 적어 봐요. 알파벳은 30%예요."]) {
      const r = checkVoice({ text: t }, { ...ctx("haram"), purposeKind: "share", nums: ["30"] });
      expect(r.ok ? "" : r.code, t).toBe("meta");
    }
  });
  it("이유가 구성을 전제하면 조건을 만족할 때만 cond", async () => {
    const { reasonContent } = await import("../compose-ai");
    const idx = [{ key: "360750", pct5: 60 }, { key: "005930", pct5: 40 }], single = [{ key: "005930", pct5: 60 }, { key: "000660", pct5: 40 }];
    expect(reasonContent("why", "daon", idx, () => 0).rk).toBe("cond");
    expect(reasonContent("why", "daon", single, () => 0).rk).toBe("plain");
    expect(reasonContent("why", "haram", single, () => 0).rk).toBe("cond");
    expect(reasonContent("why", "haram", idx, () => 0).rk).toBe("plain");
  });
});

describe("5.280 계좌 이야기 자격 검사·관찰형 어미·물음 혼합", () => {
  const c = { ...ctx("haram"), purposeKind: "share" as const, nums: ["35"], names: ["삼성전자", "애플"], reason: { tokens: ["연금저축"] }, allow: { account: ["연금저축"], strategy: [], mentor: [] }, acct: { token: "연금저축", okNames: ["코스피200 추종 ETF"], badNames: ["삼성전자", "애플"] } };
  const code = (t: string) => { const r = checkVoice({ text: t }, c); return r.ok ? "ok" : r.code; };
  it("자격 없는 보유·전체를 한 계좌로·대상 없음은 acct", () => {
    expect(code("제 구성 공유해요. 애플을 연금저축에 오래 두려고 넣었어요.")).toBe("acct");
    expect(code("제 구성 공유해요. 세금을 나중에 내려고 이 계좌로 골랐어요.")).toBe("acct");
    expect(code("제 구성 공유해요. 오래 두려고 연금저축에 넣었어요.")).toBe("acct");
    expect(code("제 구성 공유해요. 오래 두려고 코스피200 추종 ETF를 연금저축에 넣었어요.")).toBe("ok");
  });
  it("자기 보유 관찰형 어미(확인되네요·담았네요·들어 있어요)는 obs", () => {
    for (const t of ["제 구성 점검해 봤어요. 삼성전자는 35%로 확인되네요.", "제 구성 공유해요. 삼성전자를 담았네요.", "제 구성 공유해요. 삼성전자가 들어 있어요."]) expect(code(t)).toBe("obs");
  });
  it("'~볼지 ~볼까요' 혼합은 gram", () => {
    const r = checkVoice({ text: "제 구성 공유해요. 삼성전자는 35%예요. 따로 볼지 합쳐 볼까요?" }, { ...ctx("haram"), purposeKind: "share", nums: ["35"], names: ["삼성전자"] });
    expect(r.ok ? "" : r.code).toBe("gram");
  });
});

describe("5.280 대가 인용 이유 표지", () => {
  it("'린치처럼 ~'은 이유로 인정한다(why0 아님)", () => {
    const r = checkVoice({ text: "제 구성 공유해요. 린치처럼 아는 회사 위주로 담았어요. 삼성전자는 35%예요." }, { ...ctx("haram"), purposeKind: "share", nums: ["35"], reason: { tokens: ["린치"] }, allow: { account: [], strategy: [], mentor: ["린치"] } });
    expect(r.ok ? "" : r.code).not.toBe("why0");
  });
});

describe("5.280 사실 문장 관찰형 종결 일반화·이유-행동 연결", () => {
  const c = { ...ctx("haram"), purposeKind: "share" as const, nums: ["70", "35"], names: ["삼성전자"], reason: { tokens: [] as string[] } };
  const code = (t: string, extra = {}) => { const r = checkVoice({ text: t }, { ...c, ...extra }); return r.ok ? "ok" : r.code; };
  it("사실 문장이 -네요·나타났어요·들어차·잡혀 있·자리 잡으로 끝나면 obs, 감정 -네요는 허용", () => {
    for (const t of ["제 구성 공유해요. 해외 쪽이 70%로 나타났어요.", "제 구성 공유해요. 삼성전자가 70%나 들어차 있어요.", "제 구성 공유해요. 해외 쪽이 70%로 잡혀 있어요.", "제 구성 공유해요. 해외 쪽이 70%네요."]) expect(code(t), t).toBe("obs");
    expect(code("제 구성 공유해요. 제가 아는 회사를 담으려고 골랐어요. 해외 쪽이 70%예요. 이 비중이 신경 쓰이네요.")).not.toBe("obs");
  });
  it("이유(담으려고)와 점검 행동이 한 문장이면 ract", () => {
    expect(code("제 구성 공유해요. 국내와 해외를 같이 담으려고 제 구성을 점검해 봤어요. 해외 쪽이 70%예요.")).toBe("ract");
  });
});
