// 5.280 내용 보강 — 계좌·전략·대가 소재: 구성과 맞을 때만 뽑기, 글당 1개 상한, 금지(권유·수치·브랜드·권위 단정), 일반명 ETF 4종
import { describe, expect, it } from "vitest";
import { ACCOUNTS, MENTORS, STRATEGIES, PERSONA_CONTENT, contentLines, allowedTokens } from "../content-pack";
import { checkVoice } from "../voice-check";
import { contentOf, drawComposition, feasibleContent, pointsOf, topicOf, toAttach, displayName } from "../compose-ai";
import { STOCK_META } from "../portfolio";
import { parseAttach } from "../attach";
import type { VoiceCtx } from "../voice-check";
const ctx = (p: VoiceCtx["persona"] = "haram"): VoiceCtx => ({ persona: p, names: [], nums: [], periods: [] });

const seq = (...v: number[]) => { let i = 0; return () => v[i++ % v.length]; };
const lcg = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

describe("소재 상수", () => {
  it("이유 문장에는 숫자·브랜드·권유어가 없다", () => {
    const all = [...[...Object.values(ACCOUNTS), ...Object.values(MENTORS)].map((x) => x.line), ...Object.values(STRATEGIES).flatMap((x) => [x.pros, x.cons])].join(" ");
    expect(all).not.toMatch(/\d/);
    expect(all).not.toMatch(/KODEX|TIGER|SCHD|QQQ|추천|안전|꼭 |유리/);
  });
  it("페르소나 매핑은 자료집 5절", () => {
    expect(PERSONA_CONTENT.daon.account).toEqual(["pension", "irp", "dca"]);
    expect(PERSONA_CONTENT.gaon.strategy).toContain("covered");
    expect(PERSONA_CONTENT.haram.mentor).toEqual(["lynch", "buffett"]);
    expect(PERSONA_CONTENT.doam.mentor).toEqual(["swensen", "lynch"]);
  });
  it("contentLines·allowedTokens: 고른 것만", () => {
    expect(contentLines({ account: "pension" })).toHaveLength(1);
    expect(allowedTokens({ mentor: "swensen" }).mentor).toEqual(["스웬슨", "예일"]);
  });
});

describe("보유 풀·일반명", () => {
  it("소득형·테마 ETF 4종: 분야 ETF/펀드·표시명은 실제 종목명(국내)·티커(해외)", () => {
    for (const k of ["458730", "JEPI", "SCHD", "091160"]) expect(STOCK_META[k].sector).toBe("ETF/펀드");
    expect(["458730", "JEPI", "SCHD", "091160"].map((k) => displayName(k, "gaon"))).toEqual(["TIGER 미국배당다우존스", "JEPI", "SCHD", "KODEX 반도체"]);
    expect(() => parseAttach({ kind: "holdings", items: [{ ticker: "JEPI", pct5: 50 }, { ticker: "091160", pct5: 50 }], otherPct5: 0 })).not.toThrow();
  });
});

describe("구성과 맞을 때만 뽑기", () => {
  it("커버드콜 ETF가 없으면 전략 후보에 covered가 없다", () => {
    const f = feasibleContent("gaon", [{ key: "360750", pct5: 50 }, { key: "GOOGL", pct5: 50 }]);
    expect(f.strategy).not.toContain("covered");
    const g = feasibleContent("gaon", [{ key: "JEPI", pct5: 50 }, { key: "GOOGL", pct5: 50 }]);
    expect(g.strategy).toContain("covered");
  });
  it("계좌 이야기는 국내·해외가 섞였을 때만", () => {
    expect(feasibleContent("daon", [{ key: "069500", pct5: 50 }, { key: "005930", pct5: 50 }]).account).toEqual([]);
    expect(feasibleContent("daon", [{ key: "069500", pct5: 50 }, { key: "360750", pct5: 50 }]).account.length).toBeGreaterThan(0);
  });
  it("뽑힌 구성은 글마다 소재 1개(새 주제는 해당 소재). 40번 뽑아 모두 구성 정합", () => {
    const rand = lcg(7);
    let seen = 0;
    for (let k = 0; k < 120; k++) {
      for (const p of ["daon", "haram", "gaon", "doam"] as const) {
        const c = drawComposition(p, [], new Set(), rand);
        const n = Object.keys(c.content ?? {}).filter((x) => x !== "rk").length;
        expect(n).toBe(1); // 모든 정기 글은 '내 이유' 소재 1개(계좌·전략·대가·구성 이유 중 하나)
        if (["account", "strategy", "mentor"].includes(c.topic)) seen += 1;
        if (c.content?.strategy === "covered") expect(c.weights.some((w) => w.key === "JEPI")).toBe(true);
        if (c.content?.account) expect(PERSONA_CONTENT[p].account).toContain(c.content.account);
        expect(contentOf("why", p, c.weights, rand)).toBeUndefined();
        expect(topicOf(p, c.weights, seq(0))).toBeTruthy();
      }
    }
    expect(seen).toBeGreaterThan(20);
  });
  it("소득형 ETF는 짚을지점에 이름과 %로 나오고 attach는 기존 형식", () => {
    const c = { persona: "gaon" as const, weights: [{ key: "JEPI", pct5: 40 }, { key: "GOOGL", pct5: 30 }, { key: "360750", pct5: 30 }], months: 12, topic: "strategy", top: "JEPI", content: { strategy: "covered" as const } };
    expect(pointsOf(c).points.join(" ")).toContain("JEPI — 40%");
    expect(toAttach(c).kind).toBe("holdings");
  });
});

describe("검증: 금지 규칙", () => {
  const base = { ...ctx("gaon"), names: ["미국 커버드콜 ETF"], nums: ["20"], qKeys: ["커버드콜", "비중", "ETF"], ratio: [] as string[], allow: { account: [], strategy: ["커버드콜"], mentor: [] } };
  const k = { ...base, purposeKind: "concern" as const, needPct: true };
  it("정상: 전략 1개·1인칭 이유·수치는 카드 %만", () => {
    expect(checkVoice({ text: "미국 커버드콜 ETF 비중이 20%라서 고민이에요. 매달 분배금이 들어오는 건 마음이 편해요. 그 비중은 다들 어디까지 두세요?" }, k)).toMatchObject({ ok: true });
  });
  it.each([
    ["브랜드·티커", "KODEX 커버드콜이 20%라서 고민이에요. 비중이 신경 쓰여요."],
    ["수치", "커버드콜 분배율이 높아서 고민이에요. 20% 비중이 신경 쓰여요."],
    ["안전 단정", "커버드콜은 안전해서 20% 담아요. 비중이 고민이에요."],
    ["추천", "커버드콜 비중 20%가 고민이에요. 이건 추천해요."],
    ["범위 밖 계좌", "커버드콜 비중 20%가 고민이에요. 연금저축에 넣어서 신경 쓰여요."],
  ])("폐기: %s", (_n, t) => { expect(checkVoice({ text: t }, k).ok).toBe(false); });
  it("계좌 2개·대가 2명은 multi", () => {
    const a = { ...base, allow: { account: ["ISA", "연금저축"], strategy: [], mentor: [] }, purposeKind: "share" as const };
    expect(checkVoice({ text: "제 계좌 공유해요. ISA와 연금저축에 나눠 뒀어요." }, a)).toMatchObject({ ok: false, code: "multi" });
    const m = { ...base, allow: { account: [], strategy: [], mentor: ["버핏", "린치"] }, purposeKind: "review" as const };
    expect(checkVoice({ text: "버핏과 린치 원칙으로 점검해 봤어요. 제 건 비중이 다르네요." }, m)).toMatchObject({ ok: false, code: "multi" });
  });
  it("대가: 이름+원칙 뒤 내 고민으로 돌아오면 통과, 권위 단정·보유 공시·내 이야기 없음은 폐기", () => {
    const m = { ...base, allow: { account: [], strategy: [], mentor: ["린치"] }, purposeKind: "review" as const };
    expect(checkVoice({ text: "린치 말처럼 아는 회사 위주로 점검해 봤어요. 그런데 제 건 비중이 한쪽이에요." }, m)).toMatchObject({ ok: true });
    expect(checkVoice({ text: "린치가 했으니 맞아서 비중을 점검해 봤어요. 제 건 한쪽이에요." }, m)).toMatchObject({ ok: false, code: "auth" });
    expect(checkVoice({ text: "린치 원칙으로 비중을 점검해 봤어요. 아는 회사가 많아요." }, m)).toMatchObject({ ok: false, code: "auth" });
    expect(checkVoice({ text: "린치가 샀다고 해서 비중을 점검해 봤어요. 제 건 한쪽이에요." }, m)).toMatchObject({ ok: false, code: "disclose" });
  });
  it("소재에서 고르지 않은 대가 이름은 scope", () => {
    const m = { ...base, allow: { account: [], strategy: [], mentor: [] }, purposeKind: "review" as const };
    expect(checkVoice({ text: "보글 말처럼 점검해 봤어요. 제 건 비중이 한쪽이에요." }, m)).toMatchObject({ ok: false, code: "scope" });
  });
});

describe("모든 글에 '내 이유' 문장·'항목' 노출 금지·점검 글 구체 결과", () => {
  const b = { ...ctx("daon"), names: ["삼성전자"], nums: ["35"], qKeys: ["분야", "비중", "삼성전자"], ratio: [] as string[] };
  it("이유 표현이 없으면 why0, 고른 소재의 말이 있어야 통과", () => {
    const r = { ...b, purposeKind: "share" as const, reason: { tokens: ["연금저축"] }, allow: { account: ["연금저축"], strategy: [], mentor: [] } };
    expect(checkVoice({ text: "제 포트폴리오 공유해요. 분야 비중은 삼성전자 35%예요." }, r)).toMatchObject({ ok: false, code: "why0" });
    expect(checkVoice({ text: "제 포트폴리오 공유해요. 오래 두려고 삼성전자를 담았어요." }, r)).toMatchObject({ ok: false, code: "why0" }); // 연금저축 말이 없음
    expect(checkVoice({ text: "제 포트폴리오 공유해요. 오래 두려고 연금저축에 삼성전자 35%를 넣었어요." }, r)).toMatchObject({ ok: true });
  });
  it("'항목' 낱말·내용 없는 종결·% 없는 점검 끝은 폐기", () => {
    const k = { ...b, purposeKind: "review" as const, needPct: true };
    expect(checkVoice({ text: "분야 비중을 점검해 봤어요. 환율 같은 항목은 신경 쓰이네요." }, b)).toMatchObject({ ok: false, code: "item" });
    expect(checkVoice({ text: "분야 비중을 점검해 봤어요. 특정 비중에 쏠려 있다는 사실을 알게 되었어요." }, k)).toMatchObject({ ok: false, code: "vague" });
    expect(checkVoice({ text: "분야 비중을 점검해 봤어요. 삼성전자가 한쪽으로 많아요." }, k)).toMatchObject({ ok: false, code: "pend" });
    expect(checkVoice({ text: "분야 비중을 점검해 봤어요. 삼성전자 비중이 35%예요." }, k)).toMatchObject({ ok: true });
  });
});

describe("계좌별 보유 가능 대상", () => {
  it("연금저축·IRP는 국내 상장 ETF가 있을 때만, 해외직투는 해외 상장 종목이 있을 때만, ISA는 국내 상장이 있을 때만 배정", () => {
    const stocksOnly = [{ key: "005930", pct5: 30 }, { key: "AAPL", pct5: 40 }, { key: "000660", pct5: 30 }]; // 개별주만
    const f = feasibleContent("daon", stocksOnly);
    expect(f.account).not.toContain("pension");
    expect(f.account).not.toContain("irp");
    const withEtf = [{ key: "360750", pct5: 40 }, { key: "005930", pct5: 30 }, { key: "AAPL", pct5: 30 }];
    expect(feasibleContent("daon", withEtf).account).toContain("pension");
    const g = feasibleContent("gaon", [{ key: "069500", pct5: 50 }, { key: "360750", pct5: 50 }]); // 해외 상장 종목 없음
    expect(g.account).not.toContain("direct");
  });
});

describe("해외직투 소재 문구는 배정 대상 종류별", () => {
  it("개별주면 '회사를 직접', ETF면 '현지 ETF', 계좌 대상 줄에 문장 틀", () => {
    expect(contentLines({ account: "direct" }, "gaon", ["알파벳"], "stock")[0]).toContain("미국 회사를 직접 담음");
    expect(contentLines({ account: "direct" }, "gaon", ["알파벳"], "stock")[0]).not.toContain("현지 ETF");
    expect(contentLines({ account: "direct" }, "gaon", ["미국 나스닥100 추종 ETF"], "etf")[0]).toContain("현지 ETF를 바로 담음");
    expect(contentLines({ account: "direct" }, "gaon", ["알파벳"], "stock")[1]).toContain("알파벳은 해외직투에 넣었어요");
  });
});
