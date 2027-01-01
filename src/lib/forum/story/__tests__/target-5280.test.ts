// 5.280 대상 일치(target) 하드 검사 · 계좌 문장 삽입 조건 · 사실 문장 연속 방지 · 사실 대상 정렬
import { describe, expect, it } from "vitest";
import { dedupeNeighbors, fillSlots, leadFact, oneAccount, tidy } from "../ai";
import { feasibleContent, isLopsided, reasonContent } from "../compose-ai";
import { contentLines } from "../content-pack";
import { checkVoice } from "../voice-check";
import { targetMismatch, reasonMismatch, sectorReasonMismatch, shortenRepeats } from "../voice-rules";
import { buildVoicePrompt, buildVoiceInput, REVIEW_CRITERIA } from "../ai-prompt";
import { voiceSchemaOf } from "../llm";

const NAMES = ["엔비디아", "NAVER", "코스피200 ETF", "삼성전자", "국내 고배당 ETF"];
const SECTORS = ["AI 및 반도체", "ETF/펀드"];
const split = (t: string) => t.match(/[^.!?？]+[.!?？]*/g)!.map((x) => x.trim());
const off = (t: string) => targetMismatch(split(t), NAMES, SECTORS) !== null;

describe("대상 일치 표", () => {
  it.each([
    "비중이 고민이에요. 엔비디아는 25%예요. 국내 쪽은 어느 정도가 알맞을까요?",
    "비중이 궁금해요. NAVER는 30%예요. 지수 상품 쪽 비중은 다들 어떠세요?",
    "비중이 궁금해요. NAVER는 30%예요. 환율은 다들 어떻게 보세요?",
    "국내 비중 때문에 고민이에요. 엔비디아는 25%예요. 그냥 그래요.",
    "비중이 궁금해요. 삼성전자는 35%예요. NAVER는 어디까지 두세요?",
    "비중이 궁금해요. 코스피200 ETF는 20%예요. 국내 쪽은 어떠세요?",
    "비중이 궁금해요. 국내 고배당 ETF는 20%예요. 국내 쪽 비중은 어떠세요?",
    "궁금한 게 있어요. 지수 상품 쪽은 40%예요. 코스피200 ETF는 어떻게 보세요?",
  ])("폐기: %s", (t) => expect(off(t)).toBe(true));
  it.each([
    "비중이 고민이에요. 엔비디아는 25%예요. 다들 어떻게 하세요?",
    "비중이 고민이에요. 엔비디아는 25%예요. 다들 엔비디아는 어디까지 두세요?",
    "비중이 고민이에요. 엔비디아는 25%예요. 이 비중이 맞을까요?",
    "환율이 궁금해요. 해외 쪽 비중은 70%예요. 다들 환전은 어떻게 하세요?",
    "국내·해외가 궁금해요. 해외 쪽은 70%예요. 다들 국내·해외는 어떻게 나누세요?",
    "궁금한 게 있어요. 코스피200 ETF는 20%예요. 지수 ETF는 다들 어떻게 두세요?",
    "AI·반도체 쏠림이 걱정이에요. AI·반도체 쪽은 45%예요. 반도체는 어디까지 두세요?",
    "제 구성 공유해요. 삼성전자는 35%예요. 삼성전자는 일반 계좌에 넣었어요. 계좌는 어떻게 나누세요?",
    "궁금해요. 배당은 어떻게 보세요?",
  ])("허용: %s", (t) => expect(off(t)).toBe(false));
  it("checkVoice: target 켠 정기 글은 target 코드로 폐기", () => {
    const ctx = { persona: "haram" as const, names: ["엔비디아"], nums: ["25"], periods: [] as string[], target: true };
    expect(checkVoice({ text: "비중이 고민이에요. 엔비디아는 25%예요. 국내 쪽은 어느 정도가 알맞을까요?" }, ctx)).toMatchObject({ ok: false, code: "target" });
    expect(checkVoice({ text: "비중이 고민이에요. 엔비디아는 25%예요. 다들 어느 정도로 두세요?" }, ctx).ok).toBe(true);
  });
  it("프롬프트·검토 기준에 대상 안내", () => {
    const i = { ...buildVoiceInput("haram", "유형", "주제", ["삼성전자"], ["삼성전자"], "목적"), 대상: "삼성전자" };
    expect(buildVoicePrompt(i, () => 0.1)).toContain("대상 일치");
    expect(REVIEW_CRITERIA.join()).toContain("물음과 걱정의 대상");
  });
});

describe("계좌 문장은 계좌 이야기를 할 때만 코드가 넣는다", () => {
  const slots = [{ tag: "{사실1}", sentence: "삼성전자는 35%예요" }, { tag: "{계좌}", sentence: "삼성전자는 일반 계좌에 넣었어요" }];
  const run = (text: string) => fillSlots({ text }, slots, ["삼성전자"]) as { cand: { text: string }; noAcct?: boolean };
  it("이유가 계좌와 무관하면 빼고 noAcct", () => {
    const r = run("고민이에요. {사실1}. 아는 회사라서 골랐어요.");
    expect(r.cand.text).not.toContain("계좌");
    expect(r.noAcct).toBe(true);
  });
  it("이유가 계좌와 관련 있으면 삽입", () => {
    const r = run("고민이에요. {사실1}. 세금을 따로 보려고 나눴어요.");
    expect(r.cand.text).toContain("삼성전자는 일반 계좌에 넣었어요");
    expect(r.noAcct).toBeUndefined();
  });
});

describe("사실 문장 2개 연속 방지", () => {
  const slots = [{ tag: "{사실1}", sentence: "A는 35%예요" }, { tag: "{사실2}", sentence: "B는 20%예요" }];
  const out = (text: string) => (fillSlots({ text }, slots, []) as { cand: { text: string } }).cand.text;
  it("바로 앞뒤에 붙으면 {사실2}를 뺀다", () => {
    expect(out("고민이에요. {사실1}. {사실2}. 다들 어때요?")).toBe("고민이에요. A는 35%예요. 다들 어때요?");
    expect(out("고민이에요. {사실2}. {사실1}. 다들 어때요?")).toBe("고민이에요. A는 35%예요. 다들 어때요?");
    expect(out("고민이에요. {사실2}. 다들 어때요?")).toBe("고민이에요. A는 35%예요. 다들 어때요?"); // 코드가 넣은 {사실1}과 붙은 경우
  });
  it("사이에 다른 문장이 있으면 둘 다 둔다", () => {
    expect(out("{사실1}. 오래 두려고 골랐어요. {사실2}.")).toContain("B는 20%예요");
  });
});

describe("사실 대상은 주제에 맞춘다", () => {
  const facts = [{ subj: "엔비디아", pct: 25, single: true }, { subj: "지수 상품 쪽", pct: 40, single: false }, { subj: "해외 쪽", pct: 60, single: false }];
  const comp = (topic: string) => ({ persona: "gaon" as const, weights: [], months: 1, topic, top: "" });
  it("환율 → 해외 쪽, 지수 → 지수 상품 쪽, 그 밖은 기본", () => {
    expect(leadFact(comp("fx"), facts, [])?.subj).toBe("해외 쪽");
    expect(leadFact(comp("index"), facts, [])?.subj).toBe("지수 상품 쪽");
    expect(leadFact(comp("why"), facts, [])).toBeUndefined();
  });
});

describe("설명 문구를 베끼면 자리표시로 되돌린다", () => {
  const slots = [{ tag: "{사실1}", sentence: "A는 35%예요", desc: "A 비중을 말하는 한 문장" }];
  it("설명 문구 → 코드 문장", () => {
    expect((fillSlots({ text: "고민이에요. A 비중을 말하는 한 문장. 다들 어때요?" }, slots, []) as { cand: { text: string } }).cand.text).toBe("고민이에요. A는 35%예요. 다들 어때요?");
  });
});

describe("실측에서 나온 결함 차단·계획 형식", () => {
  const ctx = { persona: "gaon" as const, names: ["엔비디아", "알파벳", "NAVER"], nums: ["30"], periods: [] as string[], target: true };
  it.each([
    ["제 구성 공유해요. 엔비디아는 적립식 계좌에 넣었어요.", "acct"],
    ["제 구성 공유해요. 엔비디아는 적립식에 넣고 싶었어요.", "acct"],
    ["제 구성 공유해요. 참고한 사람처럼 골랐어요.", "leak"],
    ["제 구성 공유해요. 엔비디아, 알파벳, NAVER를 골랐어요.", "list"],
  ])("%s → %s", (text, code) => expect(checkVoice({ text }, { ...ctx, softOut: [] })).toMatchObject({ ok: false, code }));
  it("'분배금'은 배당 지점이 아니다", () => expect(off("궁금해요. NAVER는 30%예요. 분배금은 다들 어떻게 쓰세요?")).toBe(false));
  it("대상이 있으면 계획을 본문보다 먼저 받고 대상·물음 대상은 enum, 없으면 기존 형식", () => {
    const i = buildVoiceInput("haram", "유형", "주제", ["삼성전자"], ["삼성전자"], "목적");
    const item = (voiceSchemaOf({ ...i, 대상: "삼성전자" }).properties.candidates as { items: { propertyOrdering?: string[]; properties: Record<string, unknown> } }).items;
    expect(item.propertyOrdering).toEqual(["plan", "text"]);
    expect(JSON.stringify(item.properties.plan)).toContain('"enum":["삼성전자"]');
    expect(JSON.stringify(voiceSchemaOf(i))).not.toContain("plan");
    expect(buildVoicePrompt({ ...i, 대상: "삼성전자", 필수단어: ["린치"] }, () => 0.1)).toMatch(/필수단어[\s\S]*린치/);
  });
});

describe("모델이 직접 쓴 사실·계좌 문장", () => {
  const slots = [{ tag: "{사실1}", subj: "삼성전자", sentence: "삼성전자는 35%예요" }, { tag: "{계좌}", subj: "삼성전자", token: "일반 계좌", sentence: "삼성전자는 일반 계좌에 넣었어요" }];
  const run = (text: string) => fillSlots({ text }, slots, ["삼성전자"]) as { ok: boolean; cand?: { text: string }; code?: string };
  it("순수 사실 문장의 숫자는 코드 값으로 바꾼다", () => {
    expect(run("고민이에요. 삼성전자 비중은 25%예요. 아는 회사라서 골랐어요.").cand?.text).toBe("고민이에요. 삼성전자는 35%예요. 아는 회사라서 골랐어요.");
  });
  it("다른 말이 섞인 숫자 문장은 num", () => expect(run("고민이에요. 삼성전자가 25%라 걱정이에요.")).toMatchObject({ ok: false, code: "num" }));
  it("같은 대상·계좌의 긍정문은 받아들이고, 다른 대상·부정문은 폐기", () => {
    expect(run("공유해요. {사실1}. 오래 두려고 삼성전자는 일반 계좌에 넣었어요.").cand?.text).toBe("공유해요. 삼성전자는 35%예요. 오래 두려고 삼성전자는 일반 계좌에 넣었어요.");
    expect(run("공유해요. {사실1}. NAVER는 일반 계좌에 넣었어요.").ok).toBe(false);
    expect(run("공유해요. {사실1}. 삼성전자는 일반 계좌에 안 넣었어요.").ok).toBe(false);
  });
});

describe("실측 후속 보정", () => {
  it("이름 뒤 조사 오류를 바로잡는다", () => {
    const r = fillSlots({ text: "공유해요. {사실1}. 해외직투에 엔비디아을 넣었어요." }, [{ tag: "{사실1}", sentence: "엔비디아는 30%예요" }], ["엔비디아"]) as { cand: { text: string } };
    expect(r.cand.text).toContain("엔비디아를 넣었어요");
  });
  it("정기 글에서 같은 %를 두 번 말하면 폐기", () => {
    const ctx = { persona: "gaon" as const, names: ["엔비디아"], nums: ["25"], periods: [] as string[], target: true };
    expect(checkVoice({ text: "제 구성 공유해요. 엔비디아는 25%예요. 25%라 그대로 뒀어요." }, { ...ctx, softOut: [] })).toMatchObject({ ok: false, code: "dup" });
  });
  it("보글 원칙은 지수 상품 대상", () => {
    const facts = [{ subj: "애플", pct: 30, single: true }, { subj: "지수 상품 쪽", pct: 40, single: false }];
    expect(leadFact({ persona: "daon", weights: [], months: 1, topic: "mentor", top: "", content: { mentor: "bogle" } }, facts, [])?.subj).toBe("지수 상품 쪽");
  });
});

describe("이유-사실 일치 · 이름 반복 · 첫 문장 틀 · 점검 마무리", () => {
  const names = ["애플", "SK하이닉스", "코스피200 추종 ETF", "미국 커버드콜 ETF"];
  const bad = (t: string) => reasonMismatch(t.match(/[^.!?？]+[.!?？]*/g)!.map((x) => x.trim()), names) !== null;
  it.each([
    "보글처럼 시장 전체와 길게 가고 싶어서 담았어요. 애플을 20% 담고 있어요.",
    "노르웨이 전략을 참고해서 골랐거든요. SK하이닉스 비중은 25%예요.",
    "한 나라에만 몰리지 않게 골랐어요. 애플은 25%예요.",
    "제가 아는 회사 위주로 골랐어요. 코스피200 추종 ETF는 30%예요.",
  ])("폐기: %s", (t) => expect(bad(t)).toBe(true));
  it.each([
    "보글처럼 시장 전체와 길게 가려고 담았어요. 지수 상품 쪽은 70%예요.",
    "한 나라에만 몰리지 않게 골랐어요. 해외 쪽은 60%예요.",
    "제가 아는 회사 위주로 골랐어요. 애플은 25%예요.",
    "지수 ETF를 중심으로 나머지는 아는 회사예요. 코스피200 추종 ETF는 30%예요.",
  ])("허용: %s", (t) => expect(bad(t)).toBe(false));
  it("같은 이름 3번 이상이면 사실·계좌 문장 밖 두 번째부터 짧은 호칭", () => {
    expect(shortenRepeats("코스피200 추종 ETF 비중이 궁금해요. 코스피200 추종 ETF 비중은 30%예요. 다들 코스피200 추종 ETF를 어떻게 보세요? 코스피200 추종 ETF 비중은 어때요?", names))
      .toBe("코스피200 추종 ETF 비중이 궁금해요. 코스피200 추종 ETF 비중은 30%예요. 다들 이 ETF를 어떻게 보세요? 이 비중은 어때요?");
    expect(shortenRepeats("애플이 궁금해요. 애플은 25%예요. 다들 애플은 어때요?", names)).toContain("다들 이 종목은 어때요?");
    expect(shortenRepeats("애플이 궁금해요. 애플은 25%예요.", names)).toBe("애플이 궁금해요. 애플은 25%예요.");
  });
  it("같은 첫 문장 틀은 하루 글 사이에 폐기, 점검 글은 사실 문장으로 끝나면 폐기", () => {
    const ctx = { persona: "haram" as const, names: ["애플"], nums: ["25"], periods: [] as string[], target: true };
    expect(checkVoice({ text: "애플 비율이 궁금한 게 있어요. 애플은 25%예요." }, { ...ctx, todayFirsts: ["NAVER 비중에 대해 궁금한 점이 있어요."], softOut: [] })).toMatchObject({ ok: false, code: "same0" });
    expect(checkVoice({ text: "제 구성을 점검해 봤어요. 애플은 25%예요." }, { ...ctx, purposeKind: "review" as const, softOut: [] })).toMatchObject({ ok: false, code: "nofeel" });
    expect(checkVoice({ text: "제 구성을 점검해 봤어요. 애플은 25%예요. 생각보다 비중이 많이 커졌어요." }, { ...ctx, purposeKind: "review" as const, needPct: true, softOut: [] }).ok).toBe(true);
  });
});

describe("2차 실측 보정", () => {
  const ctx = { persona: "haram" as const, names: ["NAVER", "엔비디아"], nums: ["30"], periods: [] as string[], target: true };
  const run = (text: string, extra = {}) => checkVoice({ text }, { ...ctx, ...extra, softOut: [] });
  it.each([
    ["제 구성 공유해요. NAVER는 30%예요. 요즘 계속 눈에 밟혀요.", "speech"],
    ["제 구성 공유해요. NAVER는 30%예요. 차분히 훑어봤어요.", "speech"],
    ["제 구성 공유해요. NAVER는 30%예요. 여러 곳이 들어차 있어요.", "speech"],
    ["제 구성 공유해요. NAVER는 30%예요. 편해서 담았는데요.", "dangle"],
    ["제 구성 공유해요. NAVER는 30%예요. 잘 분산되어 있어요.", "eval"],
    ["제 구성 공유해요. NAVER는 30%예요. 비중이 크게 치우쳐 있어요.", "eval"],
    ["제 구성 공유해요. NAVER는 30%예요. 균형 잡혀 있어요.", "eval"],
  ])("하드: %s → %s", (text, code) => expect(run(text)).toMatchObject({ ok: false, code }));
  it.each([
    "비중이 고민이에요. NAVER는 30%예요. 한쪽에 치우친 것 같아 고민이에요.",
    "비중이 고민이에요. NAVER는 30%예요. 너무 치우쳐 있나요?",
    "제 구성 공유해요. NAVER는 30%예요. 한쪽에 치우치지 않게 골랐어요.",
  ])("평가어라도 고민·물음·의도는 허용: %s", (t) => expect(run(t).ok).toBe(true));
  it("ISA 개별 국내 주식에는 손익·세금 서술 폐기, ETF는 허용", () => {
    const acct = { token: "ISA", okNames: ["NAVER"], badNames: [] as string[], taxOk: false };
    const t = "제 구성 공유해요. NAVER는 30%예요. NAVER는 ISA에 넣었어요. 손익을 묶어 세금을 나중에 내려고 골랐어요.";
    expect(run(t, { acct })).toMatchObject({ ok: false, code: "acct" });
    expect(contentLines({ account: "isa" }, "gaon", ["NAVER"], undefined, "stock")[0]).not.toMatch(/세금|손익/);
    expect(contentLines({ account: "isa" }, "gaon", ["국내 고배당 ETF"], undefined, "etf")[0]).toMatch(/세금/);
  });
  it("환율 주제에는 국내 계좌를 붙이지 않는다", () => {
    const w = [{ key: "035420", pct5: 30 }, { key: "069500", pct5: 20 }, { key: "NVDA", pct5: 50 }];
    for (let i = 0; i < 50; i++) { const c = reasonContent("fx", "gaon", w, () => (i + 0.5) / 50); expect(c.account === undefined || c.account === "direct", String(c.account)).toBe(true); }
  });
  it("겹말·이름보다 앞선 지시어 보정", () => {
    expect(tidy("비중이 걱정돼서 고민이에요.", [])).toBe("비중이 고민이에요.");
    expect(tidy("이 종목을 골랐어요. 엔비디아는 30%예요.", ["엔비디아"], "엔비디아")).toBe("엔비디아을 골랐어요. 엔비디아는 30%예요.");
    const r = fillSlots({ text: "이 종목을 골랐어요. {사실1}." }, [{ tag: "{사실1}", subj: "엔비디아", sentence: "엔비디아는 30%예요" }], ["엔비디아"]) as { cand: { text: string } };
    expect(r.cand.text).toBe("엔비디아를 골랐어요. 엔비디아는 30%예요.");
  });
});

describe("3차 실측 보정", () => {
  const ctx = { persona: "haram" as const, names: ["애플"], nums: ["25"], periods: [] as string[], target: true, allow: { account: [] as string[], strategy: [] as string[], mentor: [] as string[] } };
  const run = (text: string, extra = {}) => checkVoice({ text }, { ...ctx, ...extra, softOut: [] });
  it.each([
    ["전체 비중이 적당해요.", "eval"], ["비중이 적정하게 유지되고 있어요.", "eval"], ["한쪽에 쏠리지 않고 있어요.", "eval"], ["제 기준에 딱 맞게 들어가 있어요.", "eval"],
    ["정해진 한도 안이에요.", "eval"], ["목표 비중대로예요.", "eval"], ["제 계좌를 점검했어요.", "acct"],
  ])("하드: %s → %s", (tail, code) => expect(run(`제 구성 공유해요. 애플은 25%예요. ${tail}`)).toMatchObject({ ok: false, code }));
  it("물음·고민, 국민연금 소재의 목표 비중은 허용", () => {
    expect(run("비중이 궁금해요. 애플은 25%예요. 이 비중이 적당할까요?").ok).toBe(true);
    expect(run("비중이 고민이에요. 애플은 25%예요. 적정한지 모르겠어요.").ok).toBe(true);
    const so = run("제 구성 공유해요. 애플은 25%예요. 국민연금처럼 목표 비중대로 두고 있어요.", { allow: { ...ctx.allow, mentor: ["국민연금"] } });
    expect(so.ok ? "" : so.code).not.toBe("eval");
  });
  it("도담(분야 카드)의 회사·아는 곳 이유는 폐기, 도담에 린치·집중 소재는 뽑지 않는다", () => {
    expect(sectorReasonMismatch(["제 구성 보여 드려요.", "린치 방식처럼 익숙한 곳 위주로 담았어요.", "ETF/펀드 비중은 25%예요."])).not.toBeNull();
    expect(sectorReasonMismatch(["잘 아는 회사 몇 곳에 집중했어요.", "AI 및 반도체는 25%예요."])).not.toBeNull();
    expect(sectorReasonMismatch(["많이들 사는 분야라서 골랐어요.", "AI 및 반도체는 25%예요."])).toBeNull();
    const f = feasibleContent("doam", []);
    expect(f.mentor).not.toContain("lynch");
    expect(f.strategy).not.toContain("concentrated");
  });
  it("'이 종목 이 비중' 합치기와 계좌 문장 하나로", () => {
    expect(shortenRepeats("애플이 궁금해요. 애플은 25%예요. 이 종목 애플 비중을 어떻게 보세요?", ["애플"])).toContain("세요");
    expect(shortenRepeats("애플이 궁금해요. 애플은 25%예요. 이 종목 애플 비중을 어떻게 보세요?", ["애플"])).not.toContain("이 종목 이 비중");
    expect(oneAccount("애플은 해외직투에 넣었어요. 미국 회사를 담고 싶어서 해외직투로 골랐어요.", "해외직투", "애플은 해외직투에 넣었어요")).toBe("애플은 해외직투에 넣었어요. 미국 회사를 담고 싶어서 골랐어요.");
  });
});

describe("동결 전 다듬기", () => {
  const ctx = { persona: "doam" as const, names: ["자율주행 및 모빌리티"], nums: ["25"], periods: [] as string[], target: true };
  const run = (text: string, extra = {}) => checkVoice({ text }, { ...ctx, ...extra, softOut: [] });
  it.each([
    ["제 구성 공유해요. 비중이 한눈에 들어와요.", "speech"],
    ["제 구성 공유해요. 이 비중이 크게 다가와요.", "speech"],
    ["제 구성 공유해요. 일반 계좌로만 두고 싶어서 이쪽 분야를 잡았어요.", "whyfact"],
    ["제 구성 공유해요. 일반 계좌에서 편하게 쓰려고 자율주행 및 모빌리티를 담았어요.", "whyfact"],
  ])("폐기: %s → %s", (t, code) => expect(run(t)).toMatchObject({ ok: false, code }));
  it("한쪽 70% 이상이면 '몰리지 않게' 이유 폐기, 아니면 허용", () => {
    const t = "제 구성 공유해요. 한 나라에만 몰리지 않게 골랐어요.";
    expect(run(t, { persona: "gaon", lopsided: true })).toMatchObject({ ok: false, code: "whyfact" });
    expect(run(t, { persona: "gaon" }).ok).toBe(true);
    expect(isLopsided([{ key: "005930", pct5: 80 }, { key: "AAPL", pct5: 20 }])).toBe(true);
    expect(isLopsided([{ key: "005930", pct5: 50 }, { key: "AAPL", pct5: 50 }])).toBe(false);
  });
  it("이름보다 먼저 나온 지시어는 이름으로, 분야 이름에는 쓰지 않는다", () => {
    expect(tidy("설명할 수 있는 회사만 담으려고 이 기업을 골랐거든요. 알파벳을 25% 담고 있어요.", ["알파벳"], "알파벳")).toContain("알파벳을 골랐거든요");
    expect(tidy("알파벳이 좋아서요. 이 기업을 골랐어요.", ["알파벳"])).toContain("이 기업을");
    expect(tidy("이 기업을 골랐어요.", ["AI 및 반도체"], "AI 및 반도체")).toContain("이 기업을");
  });
  it("같은 말을 하는 이웃 문장은 하나로", () => {
    expect(dedupeNeighbors("알파벳을 25% 담고 있어요. 이 비중이 꽤 크게 느껴져요. 점검해 보니 비중이 커 보였어요.")).toBe("알파벳을 25% 담고 있어요. 이 비중이 꽤 크게 느껴져요.");
    expect(dedupeNeighbors("오래 두려고 골랐어요. 다들 어떠세요?")).toBe("오래 두려고 골랐어요. 다들 어떠세요?");
  });
});
