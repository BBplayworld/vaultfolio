import { describe, expect, it } from "vitest";
import { checkReply, fillSlots } from "../ai";
import { checkVoice } from "../voice-check";
import { TAX_LINES, TYPE_WHY, WHY_MARK, taxLineFor, targetTypeOf, whyFor, type TaxId } from "../content-pack";

const base = { persona: "gaon" as const, names: ["삼성전자", "애플"], nums: ["25"], periods: [] as string[], target: true };
const check = (text: string, taxLines: string[]) => checkVoice({ text }, { ...base, taxLines, softOut: [] });

describe("세금 이유 — 고정 문장만, 대상 유형에 맞게", () => {
  it.each(Object.keys(TAX_LINES) as TaxId[])("%s 문장은 숫자·권유 없이 검사를 통과", (id) => {
    const line = TAX_LINES[id].line;
    expect(line).not.toMatch(/\d|절세|유리|추천|고민|걱정/);
    expect([...line].length).toBeLessThanOrEqual(45);
    const r = check(`제 구성을 공유해요. 애플은 25%예요. ${line}.`, [line]);
    expect(r.ok ? "ok" : `${r.code}:${r.hit}`).toBe("ok");
  });
  it("목록 밖 세금 서술·절세 권유는 폐기", () => {
    expect(check("제 구성 공유해요. 삼성전자는 세금이 없어서 좋아요.", [TAX_LINES.krSell.line])).toMatchObject({ ok: false, code: "tax" });
    expect(check("제 구성 공유해요. 절세하려고 담았어요.", [])).toMatchObject({ ok: false, code: "tax" });
    expect(check("제 구성 공유해요. 이렇게 두면 유리해서 담았어요.", [])).toMatchObject({ ok: false, code: "tax" });
  });
  it("대상 유형·계좌에 맞는 문장만 고른다", () => {
    expect(taxLineFor("none", "krStock")).toBe(TAX_LINES.krSell.line);
    expect(taxLineFor("direct", "usStock")).toBe(TAX_LINES.usSell.line);
    expect(taxLineFor("isa", "krStock")).toBeUndefined();
    expect(taxLineFor("pension", "usStock")).toBeUndefined();
    expect(taxLineFor("irp", "krEtf")).toBeUndefined(); // 연금 과세이연 문구는 직접 근거가 없어 목록에서 뺐다
    expect(taxLineFor("none", "usEtf")).toBeUndefined();
    expect(taxLineFor("none", "krStock", [`어제 글. ${TAX_LINES.krSell.line}.`])).toBe(TAX_LINES.krDividend.line);
    expect(targetTypeOf("005930")).toBe("krStock");
    expect(targetTypeOf("SCHD", { etf: true, kind: "divgrowth" })).toBe("divEtf");
    expect(Object.values(TYPE_WHY).flat().join(" ")).not.toMatch(/세금|과세|\d/);
  });
  it("{세금} 자리표시를 빠뜨리면 계좌 문장 뒤에 넣는다", () => {
    const slots = [
      { tag: "{사실1}", subj: "애플", sentence: "애플은 25%예요" },
      { tag: "{계좌}", subj: "애플", token: "해외직투", sentence: "애플은 해외직투에 넣었어요" },
      { tag: "{세금}", sentence: TAX_LINES.usSell.line },
    ];
    const r = fillSlots({ text: "제 구성 공유해요. {사실1}. {계좌}. 서비스를 직접 써 봐서 골랐어요." }, slots, ["애플"]);
    expect(r.ok && (r.cand as { text: string }).text).toContain(`해외직투에 넣었어요. ${TAX_LINES.usSell.line}.`);
  });
  it("세금 문장이 더해져 5문장을 넘으면 모델 문장을 덜어내고, 세금 문장은 이유 문장으로 본다", () => {
    const tax = TAX_LINES.usSell.line;
    const slots = [{ tag: "{사실1}", subj: "애플", sentence: "애플은 25%예요" }, { tag: "{세금}", sentence: tax }];
    const r = fillSlots({ text: "제 구성 공유해요. {사실1}. {세금}. 서비스를 써 봐요. 익숙해요. 다들 어떠세요?" }, slots, ["애플"]);
    const text = r.ok ? (r.cand as { text: string }).text : "";
    expect(text.split(/[.?]\s*/).filter(Boolean).length).toBeLessThanOrEqual(5);
    expect(text).toContain(tax);
    expect(text.endsWith("다들 어떠세요?")).toBe(true);
    expect(checkVoice({ text: `제 구성 공유해요. 애플은 25%예요. ${tax}.` }, { ...base, taxLines: [tax], reason: { tokens: [] } }).ok).toBe(true);
  });
  it("공유 글은 세금 문장이 더해져도 끝맺음 검사에 걸리지 않고, 끼운 문장 뒤는 띄어 쓴다", () => {
    const tax = TAX_LINES.usSell.line;
    const text = `제 포트폴리오 공유해요. 애플은 25%예요. ${tax}. 서비스를 직접 써 봐서 골랐어요. 오래 두고 있어요.`;
    const r = checkVoice({ text }, { ...base, taxLines: [tax], purposeKind: "share", softOut: [] });
    expect(r.ok ? "ok" : r.code).not.toBe("pend");
    const f = fillSlots({ text: "제 구성 공유해요. {사실1}." }, [{ tag: "{사실1}", subj: "애플", sentence: "애플은 25%예요" }, { tag: "{세금}", sentence: tax }], ["애플"]);
    expect(f.ok && (f.cand as { text: string }).text).not.toMatch(/\.[가-힣]/);
  });
  it("세금 문장은 사실 문장 뒤로 옮기고, 사실보다 앞서면 폐기", () => {
    const tax = TAX_LINES.usSell.line;
    const slots = [{ tag: "{사실1}", subj: "애플", sentence: "애플은 25%예요" }, { tag: "{세금}", sentence: tax }];
    const r = fillSlots({ text: "제 구성 공유해요. {세금}. 제 이유를 말해요. {사실1}. 오래 두려고 골랐어요" }, slots, ["애플"]);
    const text = r.ok ? (r.cand as { text: string }).text : "";
    expect(text).toContain(`애플은 25%예요. ${tax}.`);
    expect(text.endsWith(".")).toBe(true);
    expect(checkVoice({ text: `제 구성 공유해요. ${tax}. 애플은 25%예요.` }, { ...base, taxLines: [tax], softOut: [] })).toMatchObject({ ok: false, code: "tax" });
  });
  it("'X 중심'은 X가 최대 비중일 때만, '담았네요'는 폐기", () => {
    const c = { ...base, topOk: ["애플"], softOut: [] as string[] };
    expect(checkVoice({ text: "삼성전자 중심의 구성 공유해요. 삼성전자는 25%예요." }, c)).toMatchObject({ ok: false, code: "whyfact" });
    expect(checkVoice({ text: "애플 위주로 구성한 걸 공유해요. 애플은 25%예요." }, c).ok).toBe(true);
    expect(checkVoice({ text: "제 구성 공유해요. 애플은 25%예요. 오래 두려고 담았네요." }, c)).toMatchObject({ ok: false, code: "vague" });
  });
  it("이유 소재는 최근 글에 나온 유형을 다시 배정하지 않는다", () => {
    expect(whyFor("usStock", 0)).toBe(TYPE_WHY.usStock[0]);
    expect(whyFor("usStock", 0, ["서비스를 직접 써 봐서 골랐어요."])).toBe(TYPE_WHY.usStock[1]);
    expect(whyFor("usStock", 0, ["익숙해서요.", "해외에도 나눠 뒀어요."])).toBeUndefined();
    for (const w of Object.values(TYPE_WHY).flat()) expect(WHY_MARK[w]).toBeDefined();
  });
  it("첫 댓글의 '저도 이 비중을 맞출지 고민 중'은 자기 보유 서술", () => {
    expect(checkReply({ text: "저도 이 비중을 어떻게 맞출지 고민 중이에요." }, "first", "gaon", ["비중이 궁금해요"])).toMatchObject({ ok: false, code: "own" });
  });
});
