import { describe, expect, it } from "vitest";
import { fillSlots } from "../ai";
import { factSentence, josaEunNeun, type Fact } from "../compose-ai";
import { CODE_FACT_RE } from "../voice-check";
import { buildVoicePrompt, buildVoiceInput } from "../ai-prompt";

const slots = [{ tag: "{사실1}", sentence: "삼성전자는 35%예요" }, { tag: "{계좌}", sentence: "코스피200 ETF는 연금저축에 넣었어요" }];
describe("사실 문장은 코드가 만든다(자리표시)", () => {
  it("치환: 자리표시 한 번씩, 한 문장일 때 코드 문장으로 바뀐다", () => {
    const r = fillSlots({ text: "고민이에요. {사실1}. 오래 두려고 골랐어요. {계좌}. 다들 어떠세요?" }, slots, ["삼성전자"]);
    expect(r.ok).toBe(true);
    expect((r as { cand: { text: string } }).cand.text).toBe("고민이에요. 삼성전자는 35%예요. 오래 두려고 골랐어요. 코스피200 ETF는 연금저축에 넣었어요. 다들 어떠세요?");
  });
  it("누락·중복·덧붙인 문장은 폐기(slot), 숫자·%를 직접 쓰면 num", () => {
    // 빠뜨린 {사실1}·{계좌}는 코드가 직접 넣는다(첫 문장 뒤·사실1 뒤). 모델이 계좌 문장을 직접 쓰면 폐기
    expect((fillSlots({ text: "고민이에요. 오래 두려고 골랐어요. {계좌}." }, slots, []) as { cand: { text: string } }).cand.text).toBe("고민이에요. 삼성전자는 35%예요. 오래 두려고 골랐어요. 코스피200 ETF는 연금저축에 넣었어요.");
    expect(fillSlots({ text: "고민이에요. {사실1}. 삼성전자는 일반 계좌에 넣었어요." }, slots, ["삼성전자"])).toMatchObject({ ok: false, code: "slot" });
    expect(fillSlots({ text: "{사실1}. {사실1}. {계좌}." }, slots, [])).toMatchObject({ ok: false, code: "slot" });
    expect(fillSlots({ text: "{사실1} 많이 담았어요. {계좌}." }, slots, [])).toMatchObject({ ok: false, code: "slot" });
    expect(fillSlots({ text: "{사실1}. 35%가 걱정이에요. {계좌}." }, slots, ["삼성전자"])).toMatchObject({ ok: false, code: "num" });
    expect(fillSlots({ text: "{사실1}. {계좌}. {사실2}." }, slots, [])).toMatchObject({ ok: false, code: "slot" });
  });
  it("{사실2}는 선택(0~1회), {사실1}·{계좌}는 필수", () => {
    const sl = [{ tag: "{사실1}", sentence: "A는 35%예요" }, { tag: "{사실2}", sentence: "B는 20%예요" }];
    expect(fillSlots({ text: "고민이에요. {사실1}. 다들 어때요?" }, sl, []).ok).toBe(true);
    expect(fillSlots({ text: "고민이에요. {사실1}. {사실2}. 다들 어때요?" }, sl, []).ok).toBe(true);
    expect(fillSlots({ text: "고민이에요. {사실1}. {사실2}. {사실2}." }, sl, [])).toMatchObject({ ok: false, code: "slot" });
  });
  it("자리표시 설명 문구를 베낀 글은 폐기", () => {
    expect(fillSlots({ text: "{사실1}. 삼성전자 비중을 말하는 한 문장. 다들 어때요?" }, [{ tag: "{사실1}", sentence: "A는 35%예요" }], ["삼성전자"])).toMatchObject({ ok: false, code: "slot", hit: "설명복사" });
  });
  it("모델이 쓴 숫자는 num(어떤 숫자인지 단위만 기록)", () => {
    expect(fillSlots({ text: "{사실1}. 4년 됐어요." }, [{ tag: "{사실1}", sentence: "A는 35%예요" }], [])).toMatchObject({ ok: false, code: "num", hit: "slot4년" });
  });
  it("종목 이름 속 숫자(코스피200·S&P500)는 허용", () => {
    expect(fillSlots({ text: "코스피200 ETF가 궁금해요. {사실1}. {계좌}." }, slots, ["코스피200 ETF"]).ok).toBe(true);
  });
  it("factSentence: 직접형 변형, 시드로 결정적, 조사 처리", () => {
    const f: Fact = { subj: "삼성전자", pct: 35, single: true };
    const seen = new Set<string>();
    for (let i = 0; i < 3; i++) seen.add(factSentence(f, () => i / 3));
    expect([...seen].sort()).toEqual(["삼성전자는 35%예요", "삼성전자를 35% 담고 있어요", "삼성전자 비중은 35%예요"].sort());
    expect(factSentence({ subj: "국내 쪽", pct: 40, single: false }, () => 0.9)).toBe("국내 쪽 비중은 40%예요");
    expect(josaEunNeun("SK하이닉스")).toBe("는");
    expect(josaEunNeun("엔비디아")).toBe("는");
    expect(josaEunNeun("삼성전자")).toBe("는");
    expect(josaEunNeun("현대차")).toBe("는");
    expect(josaEunNeun("NAVER")).toBe("는");
    expect(josaEunNeun("한화에어로스페이스")).toBe("는");
    expect(josaEunNeun("셀트리온")).toBe("은");
    expect(josaEunNeun("코스피200")).toBe("은");
    expect(josaEunNeun("미국 S&P500")).toBe("은");
  });
  it("코드 문장 틀은 중복 비교에서 제외된다", () => {
    for (const t of ["삼성전자는 35%예요", "삼성전자를 35% 담고 있어요", "국내 쪽 비중은 40%예요", "코스피200 ETF는 연금저축에 넣었어요"]) expect(CODE_FACT_RE.test(t), t).toBe(true);
    expect(CODE_FACT_RE.test("분산하려고 담았어요")).toBe(false);
  });
  it("프롬프트: 자리표시 입력이면 규칙·예시 %문장이 {사실1}로 바뀐다", () => {
    const input = buildVoiceInput("daon", "유형", "주제", ["삼성전자"], ["x"], "목적", undefined, undefined, { "{사실1}": "삼성전자 비중을 말하는 한 문장" });
    const p = buildVoicePrompt(input, () => 0.1);
    expect(p).toContain("자리표시");
    expect(p).not.toContain("정확한 %로");
    expect(p).not.toContain("그대로 쓰고");
    expect(p).toMatch(/\{사실1\}\./);
    expect(p).not.toMatch(/· \[[^\]]+\][^\n]*\d+%/);
  });
});
