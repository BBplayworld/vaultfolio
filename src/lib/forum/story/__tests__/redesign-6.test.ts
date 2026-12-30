// 5.280 대표 지시 7항 — 사람 글·댓글 문맥 검사(매수·매도 낱말 자체가 아니라 권유 문맥), AI 가상 수량·목적·상투어, 댓글 상한
import { describe, expect, it } from "vitest";
import { checkStoryText, reasonLine } from "../text";
import { BODY_MAX, COMMENT_MAX } from "../constants";
import { parseAttach, projectAiAttach } from "../attach";
import { drawComposition, purposeOf, toAttach, VOICE_TYPES } from "../compose-ai";
import { checkVoice } from "../voice-check";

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
    "목표가를 올려요", "지금 팔아야 해요", "매수 타이밍이에요", "매도 추천해요", "더 늦기 전에 사 두면 마음이 편해요", "지금이 기회예요",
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

describe("AI 가상 수량 vq", () => {
  let seed = 7;
  const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  it("글마다 정수 3~120, 종목 구성(도담 제외)에만, 투영에 실린다", () => {
    for (const p of ["daon", "haram", "gaon"] as const) {
      const c = drawComposition(p, [], new Set(), rand);
      for (const w of c.weights) { expect(Number.isInteger(w.vq)).toBe(true); expect(w.vq!).toBeGreaterThanOrEqual(3); expect(w.vq!).toBeLessThanOrEqual(120); }
      const f = projectAiAttach(toAttach(c));
      expect(f?.kind === "holdings" && f.items.every((i) => typeof i.vq === "number")).toBe(true);
    }
    const d = drawComposition("doam", [], new Set(), rand);
    expect(d.weights.every((w) => w.vq === undefined)).toBe(true);
  });
  it("사용자 첨부에 vq를 실으면 거절(사용자 보유수량은 서버 전송 0)", () => {
    expect(() => parseAttach({ kind: "holdings", items: [{ ticker: "005930", pct5: 50, vq: 3 }, { ticker: "000660", pct5: 50 }], otherPct5: 0 })).toThrow();
  });
});

describe("목적·상투어", () => {
  it("목적 한 줄: 유형 라벨 — 주제별 문장", () => {
    for (const t of VOICE_TYPES) expect(purposeOf("concentration", t)).toMatch(/^(의견 구하기|내 생각 공유|점검 기록|동향 이야기) — /);
    expect(purposeOf("concentration", "worry")).toContain("분야로 나눠 볼지 회사로 볼지");
  });
  const ctx = { persona: "haram" as const, names: ["애플", "알파벳"], nums: [], periods: [], qKeys: ["애플", "분야"] };
  const Q = "애플을 분야로 보세요, 회사로 보세요?";
  it("고민·생각 상투어 2회 이상은 폐기, 1회는 통과", () => {
    expect(checkVoice({ text: "애플이 큰 구성이라 고민이 돼요. 같은 분야가 모여 있어서 신경 쓰여요.", question: Q }, ctx)).toMatchObject({ ok: false, code: "cliche" });
    expect(checkVoice({ text: "애플이 큰 구성이라 한 분야로 묶어 볼지 따로 볼지 정하고 싶어요. 그래서 고민이 돼요.", question: Q }, ctx)).toMatchObject({ ok: true });
  });
  it("첫 문장에 목적(구성·분야 말)이 없으면 폐기", () => {
    expect(checkVoice({ text: "요즘 날씨가 참 좋네요. 애플이 큰 구성이에요.", question: Q }, ctx)).toMatchObject({ ok: false, code: "purpose" });
  });
});
