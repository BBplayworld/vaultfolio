// 5.280 대표 지시 7항 — 사람 글·댓글 문맥 검사(매수·매도 낱말 자체가 아니라 권유 문맥), AI 가상 수량·목적·상투어, 댓글 상한
import { describe, expect, it } from "vitest";
import { checkStoryText, reasonLine } from "../text";
import { BODY_MAX, COMMENT_MAX } from "../constants";
import { parseAttach, projectAiAttach, projectAttach } from "../attach";
import { drawComposition, pointsOf, purposeOf, trendNoun, toAttach, VOICE_TYPES } from "../compose-ai";
import { checkVoice } from "../voice-check";
import { buildPost } from "../client";
import { parseWriteBody } from "../request";
import { verifyBody } from "../sign";
import { seedOf, tid } from "./helpers";
import { isQb, qbLabel, qbOf } from "../qty-band";

describe("사람 글·댓글 문맥 검사 — 통과(설명·질문·기록)", () => {
  it.each([
    "매수 기준이 궁금해요", "매도 이유를 어떻게 적어 두는지 궁금해요", "분할 매수라는 말이 무슨 뜻인지 궁금해요", "매수 단가라는 표현이 헷갈려요",
    "매도 후기를 읽다가 생각이 많아졌어요", "한 분야 비중이 큰 구성은 어떻게 보세요?", "비중이라는 말을 어떻게 이해하면 좋을까요", "사라진 종목 이야기가 궁금해요",
    "분야가 모여 있으면 어떤 항목을 먼저 보세요?", "배당 소식이 궁금해요", "환율이 구성에 닿는 방식이 궁금해요", "지수와 개별 회사를 따로 보시나요?",
  ])("통과: %s", (t) => { expect(checkStoryText(t, false)).toMatchObject({ ok: true }); });
});
describe("사람 글·댓글 문맥 검사 — 거절(권유·예측·시점 단정)", () => {
  it.each([
    "지금 매수하세요", "내일 매도하세요", "이 종목 사세요", "빨리 담으세요", "손절하세요", "물타기 하세요", "급등 예정이에요", "이건 무조건 오릅니다",
    "목표가를 올려요", "지금 팔아야 해요", "매수 타이밍이에요", "매도 추천해요", "더 늦기 전에 사 두면 마음이 편해요", "지금이 기회예요", "수익 인증합니다", "물량 모으는 중이에요", "몰빵했어요", "풀매수 갑니다", "저 따라 사세요",
  ])("거절: %s", (t) => { expect(checkStoryText(t, false).ok).toBe(false); });
  it("사유 안내 문구", () => {
    expect(reasonLine("advice")).toMatch(/사고파는 권유로 읽혀요/);
    expect(reasonLine("action")).toMatch(/사고파는 권유로 읽혀요/);
    expect(reasonLine("dict")).toMatch(/구호·은어/);
  });
});

describe("글자 수 상한·숫자 허용", () => {
  it("상한은 댓글 500·글 1000 유지", () => { expect(COMMENT_MAX).toBe(500); expect(BODY_MAX).toBe(1000); });
  it.each(["배당이 2번 나온다는 말이 궁금해요", "구성에서 한 분야가 40퍼센트라 어떻게 보세요?", "10년째 이어 가는 구성은 어떻게 점검하세요?", "1,000원 단위 표현이 헷갈려요", "3개 분야로 나눠 봤어요"])("숫자 포함 통과: %s", (t) => {
    expect(checkStoryText(t, false)).toMatchObject({ ok: true });
  });
  it.each(["010-1234-5678로 연락 주세요", "계좌 123-45-678901 보내요", "내일 5000원에 사세요"])("전화·계좌 모양·권유는 숫자와 무관하게 거절: %s", (t) => {
    expect(checkStoryText(t, false).ok).toBe(false);
  });
});

describe("AI 가상 수량 → 구간 코드", () => {
  let seed = 7;
  const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  it("글마다 3~480 정수를 뽑아 구간 코드로만 저장·투영한다(정확한 수량은 attach에 없다), 도담은 수량 0", () => {
    for (const p of ["daon", "haram", "gaon"] as const) {
      const c = drawComposition(p, [], new Set(), rand);
      for (const w of c.weights) { expect(Number.isInteger(w.vq)).toBe(true); expect(w.vq!).toBeGreaterThanOrEqual(3); expect(w.vq!).toBeLessThanOrEqual(480); }
      const a = toAttach(c);
      expect(JSON.stringify(a)).not.toMatch(/vq|quantity/);
      const f = projectAiAttach(a);
      expect(f?.kind === "holdings" && f.items.every((i) => !!i.qb && isQb(i.qb))).toBe(true);
    }
    const d = drawComposition("doam", [], new Set(), rand);
    expect(d.weights.every((w) => w.vq === undefined)).toBe(true);
  });
});
describe("보유 수량 구간 — 경계(사용자·AI 공통 함수)", () => {
  it.each([[1, "1", "1~9주"], [9, "1", "1~9주"], [10, "10", "10~49주"], [49, "10", "10~49주"], [50, "50", "50~99주"], [99, "50", "50~99주"], [100, "100", "100~499주"], [499, "100", "100~499주"], [500, "500", "500~999주"], [999, "500", "500~999주"], [1000, "1000", "1,000~1,999주"], [1999, "1000", "1,000~1,999주"], [2000, "2000", "2,000~2,999주"], [9999, "9000", "9,000~9,999주"], [10000, "10000", "10,000주 이상"], [123456, "10000", "10,000주 이상"], [37.9, "10", "10~49주"]])("%s주 → %s", (n, code, label) => {
    expect(qbOf(n)).toBe(code); expect(qbLabel(code as string)).toBe(label);
  });
  it("0·음수·소수 지분(1주 미만)은 구간 없음", () => { expect(qbOf(0)).toBeUndefined(); expect(qbOf(0.4)).toBeUndefined(); expect(qbOf(-3)).toBeUndefined(); expect(qbOf(Number.NaN)).toBeUndefined(); });
});
describe("서버 qb 검증(strict) · 하위호환", () => {
  const base = (qb?: unknown) => ({ kind: "holdings", items: [{ ticker: "005930", pct5: 50, ...(qb !== undefined ? { qb } : {}) }, { ticker: "000660", pct5: 50 }], otherPct5: 0 });
  it("enum 코드만 통과, 정확 수량·가격 필드·잘못된 코드는 거절", () => {
    expect(parseAttach(base("10"))).toMatchObject({ kind: "holdings" });
    for (const bad of ["37", "10~49", 10, "", "9999999"]) expect(() => parseAttach(base(bad))).toThrow();
    expect(() => parseAttach({ ...base(), items: [{ ticker: "005930", quantity: 37 }, { ticker: "000660" }] })).toThrow();
    expect(() => parseAttach({ ...base(), items: [{ ticker: "005930", price: 1000 }, { ticker: "000660" }] })).toThrow();
  });
  it("사람 글 투영에 qb가 실린다(행 보조 텍스트용), 없으면 키 0", () => {
    const f = projectAttach(parseAttach(base("100")));
    expect(f?.kind === "holdings" && f.items[0].qb).toBe("100");
    expect(JSON.stringify(projectAttach(parseAttach(base())))).not.toContain("qb");
  });
  it("구 클라이언트(qb 없음) 데이터는 그대로 통과하고 결과에 qb 키가 없다", () => {
    const r = parseAttach(base()) as { items: object[] };
    expect(JSON.stringify(r.items)).not.toContain("qb");
  });
});

describe("목적·상투어", () => {
  it("목적 한 줄: 유형 라벨 — 주제별 문장", () => {
    for (const t of VOICE_TYPES) expect(purposeOf("concentration", t)).toMatch(/^(의견 구하기|내 생각 공유|점검 기록|동향 이야기) — /);
    expect(purposeOf("concentration", "worry")).toContain("분야로 나눠 볼지 회사로 볼지");
  });
  const ctx = { persona: "haram" as const, names: ["애플", "알파벳"], nums: [], periods: [], qKeys: ["애플", "분야"] };
  const Q = "애플을 분야로 보세요, 회사로 보세요?";
  it("고민·생각 상투어 3회 이상은 폐기, 2회까지 통과", () => {
    expect(checkVoice({ text: "애플이 큰 구성이라 고민이 돼요. 같은 분야가 모여 있어서 신경 쓰여요.", question: Q }, ctx)).toMatchObject({ ok: true });
    expect(checkVoice({ text: "애플이 큰 구성이라 고민이 돼요. 같은 분야가 모여 있어서 신경 쓰여요. 그래서 생각하게 돼요.", question: Q }, ctx)).toMatchObject({ ok: false, code: "cliche" });
    expect(checkVoice({ text: "애플이 큰 구성이라 한 분야로 묶어 볼지 따로 볼지 정하고 싶어요. 그래서 고민이 돼요.", question: Q }, ctx)).toMatchObject({ ok: true });
  });
  it("첫 문장에 목적(구성·분야 말)이 없으면 폐기", () => {
    expect(checkVoice({ text: "요즘 날씨가 참 좋네요. 점심은 먹었어요. 커피도 마셨어요. 애플이 큰 구성이에요.", question: Q }, ctx)).toMatchObject({ ok: false, code: "purpose" });
  });
});

describe("요청 본문 — qb 서명·왕복, OFF는 기존과 동일", () => {
  const attach = (qb?: string) => ({ kind: "holdings" as const, items: [{ ticker: "005930", ...(qb ? { qb } : {}) }, { ticker: "000660" }] });
  it("qb 포함 본문은 서명 검증·strict 파싱을 통과하고 요청에 정확한 수량 숫자가 없다", async () => {
    const b = await buildPost(seedOf(1), { topic: "sector", body: "보유 범위가 궁금해요", attach: attach("10") }, Date.now(), tid(1));
    expect(await verifyBody(b)).toBe(true);
    expect(parseWriteBody(JSON.parse(JSON.stringify(b)))).toMatchObject({ action: "post" });
    expect(JSON.stringify(b.attach)).toBe('{"kind":"holdings","items":[{"ticker":"005930","qb":"10"},{"ticker":"000660"}]}');
  });
  it("OFF 본문은 qb 키가 없는 기존 형태 그대로", async () => {
    const b = await buildPost(seedOf(2), { topic: "sector", body: "구성이 궁금해요", attach: attach() }, Date.now(), tid(2));
    expect(JSON.stringify(b)).not.toContain(`"qb":`); // 키 존재만 검사(서명·해시 문자열에 qb가 우연히 포함될 수 있음)
    expect(await verifyBody(b)).toBe(true);
  });
  it("서명 뒤 qb를 바꾸면 검증 실패(위조 불가)", async () => {
    const b = await buildPost(seedOf(3), { topic: "sector", body: "구성이 궁금해요", attach: attach("10") }, Date.now(), tid(3));
    const t = JSON.parse(JSON.stringify(b)); t.attach.items[0].qb = "9000";
    expect(await verifyBody(t)).toBe(false);
  });
});

describe("후보 3개·주제 규칙", () => {
  it("ETF 합계는 concentration 주제가 되지 않고 '지수 상품' 지점으로만 나온다", () => {
    let seed = 3;
    const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    for (let k = 0; k < 80; k++) {
      const c = drawComposition("daon", [], new Set(), rand);
      const pt = pointsOf(c);
      expect(pt.points.some((x) => x.includes("ETF/펀드 분야"))).toBe(false);
      if (c.topic === "concentration") expect(c.weights.some((w) => w.key && true)).toBe(true);
    }
  });
});

describe("정기 글 모델 선택·괄호·샘플", () => {
  it("기본 flash, 환경변수는 허용 목록(flash-lite·flash)만, 그 밖의 값은 기본", async () => {
    const { storyModelOf, FORUM_MODEL } = await import("../../constants");
    expect(storyModelOf(undefined)).toBe("gemini-2.5-flash");
    expect(storyModelOf("gemini-2.5-flash-lite")).toBe("gemini-2.5-flash-lite");
    expect(storyModelOf("gemini-2.5-pro")).toBe("gemini-2.5-flash");
    expect(FORUM_MODEL).toBe("gemini-2.5-flash-lite"); // 첫 댓글·종합·동향·L3는 현행
  });
  const ctx2 = { persona: "haram" as const, names: ["애플", "알파벳"], nums: [], periods: [], ratio: ["셋 중 하나쯤"], qKeys: ["애플", "분야"] };
  it("본문의 괄호는 벗기고 내용은 유지해 통과", () => {
    const r = checkVoice({ text: "애플이 가장 큰 구성이에요 (셋 중 하나쯤). 같은 분야가 모여 있어서 따로 볼지 궁금해요.", question: "애플을 분야로 보세요, 회사로 보세요?" }, { ...ctx2, topOk: ["애플"], entities: ["애플", "알파벳"] });
    expect(r).toMatchObject({ ok: true });
    expect(r.ok && r.text).not.toMatch(/[()]/);
  });
  it("purpose는 첫 두 문장 안이면 통과, 폐기 샘플은 앞 30자, eval은 걸린 낱말", () => {
    expect(checkVoice({ text: "요즘 이런 생각을 해요. 애플이 큰 구성이라 분야가 모였어요.", question: "애플을 분야로 보세요, 회사로 보세요?" }, ctx2)).toMatchObject({ ok: true });
    expect(checkVoice({ text: "요즘 날씨가 좋네요. 점심은 먹었어요. 커피도 마셨어요. 애플이 큰 구성이에요.", question: "애플을 분야로 보세요, 회사로 보세요?" }, ctx2)).toMatchObject({ ok: false, code: "purpose", hit: "요즘 날씨가 좋네요" });
    expect(checkVoice({ text: "애플은 실적이 꾸준해요. 분야가 모였어요.", question: "애플을 분야로 보세요, 회사로 보세요?" }, ctx2)).toMatchObject({ ok: false, code: "eval" });
  });
});

describe("동향 명사형 전달·종결형 이어붙임 폐기", () => {
  it("과거형 종결 → 명사형, 못 바꾸면 undefined", () => {
    expect(trendNoun("금융통화위원회 의사록을 공개했어요")).toBe("금융통화위원회 의사록 공개");
    expect(trendNoun("연준이 자본 요건을 유지한다")).toBeUndefined();
    expect(trendNoun("한국은행이 점검을 알렸어요")).toBeUndefined();
  });
  const c = { persona: "daon" as const, names: ["삼성전자", "코스피200 추종 ETF"], nums: [], periods: [], qKeys: ["지수", "개별"] };
  it("'~했어요 소식' 이어붙임은 폐기, 명사 연결은 통과", () => {
    const Qx = "지수 상품과 개별 회사를 따로 보세요, 합쳐서 보세요?";
    expect(checkVoice({ text: "금융통화위원회 의사록을 공개했어요 소식을 들으며 지수 상품을 떠올렸어요. 개별 회사와 나눠 볼지 궁금해요.", question: Qx }, c)).toMatchObject({ ok: false, code: "join" });
    expect(checkVoice({ text: "금융통화위원회 의사록 공개 소식을 보며 지수 상품을 떠올렸어요. 개별 회사와 나눠 볼지 궁금해요.", question: Qx }, c)).toMatchObject({ ok: true });
  });
});

describe("동향 줄 저장 조건(5.280)", () => {
  it("mentionsTrend: 소식 첫 낱말이 본문에 있어야 한다", async () => {
    const { mentionsTrend } = await import("../compose-ai");
    expect(mentionsTrend("금융통화위원회 의사록 공개 소식을 봤는데요.", "금융통화위원회 의사록 공개")).toBe(true);
    expect(mentionsTrend("오래 둔 구성을 훑어봤어요.", "금융통화위원회 의사록 공개")).toBe(false);
  });
});
