import { describe, expect, it, vi } from "vitest";
import { commonChecks, validateHumanText } from "../../validate";
import { contentLines, strategyLabel } from "../content-pack";
import { readSnapshot } from "../store";
import { splitSentences } from "../text";
import { checkVoice, type VoiceCtx } from "../voice-check";
import { predictMatch } from "../predict-rules";
import { memStorage, okVoice } from "./helpers";

const T0 = Date.parse("2026-12-24T07:00:00Z");
const ops = { hidden: new Set<string>(), restored: new Set<string>() };


describe("K3·K4 — 라벨과 이유", () => {
  it("전략 라벨의 국내·미국은 실제 보유에서", () => {
    expect(strategyLabel("highdiv", ["SCHD", "005930"])).toBe("미국 고배당");
    expect(strategyLabel("semi", ["091160"])).toBe("국내 반도체 ETF");
    expect(contentLines({ strategy: "highdiv" }, "daon", [], undefined, "stock", ["SCHD"]).join(" ")).not.toContain("국내");
  });

});

describe("K5·어색한 문장", () => {
  it("가운데 문장이 3개 미만이면 폐기", () => {
    const ctx = { persona: "daon", names: [], nums: [], periods: [], ratio: [], recent: [], minBody: 3 } as unknown as VoiceCtx;
    expect(checkVoice({ text: "분야 비중에 대해 궁금한 게 있어요. 제 생각보다 많이 담겨 있네요. 다들 어떻게 보세요?" }, ctx)).toMatchObject({ ok: false, code: "short" });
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
