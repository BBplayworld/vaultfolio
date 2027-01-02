// 5.280 대상 일치(target) 하드 검사 · 계좌 문장 삽입 조건 · 사실 문장 연속 방지 · 사실 대상 정렬
import { describe, expect, it } from "vitest";
import { feasibleContent, isLopsided, reasonContent } from "../compose-ai";
import { contentLines } from "../content-pack";
import { checkVoice } from "../voice-check";
import { targetMismatch, reasonMismatch, sectorReasonMismatch, shortenRepeats } from "../voice-rules";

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
});


describe("실측 후속 보정", () => {
  it("정기 글에서 같은 %를 두 번 말하면 폐기", () => {
    const ctx = { persona: "gaon" as const, names: ["엔비디아"], nums: ["25"], periods: [] as string[], target: true };
    expect(checkVoice({ text: "제 구성 공유해요. 엔비디아는 25%예요. 25%라 그대로 뒀어요." }, { ...ctx, softOut: [] })).toMatchObject({ ok: false, code: "dup" });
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
  it("환율 주제에는 국내 계좌를 붙이지 않는다", () => {
    const w = [{ key: "035420", pct5: 30 }, { key: "069500", pct5: 20 }, { key: "NVDA", pct5: 50 }];
    for (let i = 0; i < 50; i++) { const c = reasonContent("fx", "gaon", w, () => (i + 0.5) / 50); expect(c.account === undefined || c.account === "direct", String(c.account)).toBe(true); }
  });
});

describe("3차 실측 보정", () => {
  const ctx = { persona: "haram" as const, names: ["애플"], nums: ["25"], periods: [] as string[], target: true, allow: { account: [] as string[], strategy: [] as string[], mentor: [] as string[] } };
  const run = (text: string, extra = {}) => checkVoice({ text }, { ...ctx, ...extra, softOut: [] });
  it.each([
    ["전체 비중이 적당해요.", "eval"], ["비중이 적정하게 유지되고 있어요.", "eval"], ["한쪽에 쏠리지 않고 있어요.", "eval"], ["제 기준에 딱 맞게 들어가 있어요.", "eval"],
    ["정해진 한도 안이에요.", "eval"], ["목표 비중대로예요.", "eval"], ["제 계좌를 점검했어요.", "acct"],
  ])("하드: %s → %s", (tail, code) => expect(run(`제 구성 공유해요. 애플은 25%예요. ${tail}`)).toMatchObject({ ok: false, code }));
  it("도담(분야 카드)의 회사·아는 곳 이유는 폐기, 도담에 린치·집중 소재는 뽑지 않는다", () => {
    expect(sectorReasonMismatch(["제 구성 보여 드려요.", "린치 방식처럼 익숙한 곳 위주로 담았어요.", "ETF/펀드 비중은 25%예요."])).not.toBeNull();
    expect(sectorReasonMismatch(["잘 아는 회사 몇 곳에 집중했어요.", "AI 및 반도체는 25%예요."])).not.toBeNull();
    expect(sectorReasonMismatch(["많이들 사는 분야라서 골랐어요.", "AI 및 반도체는 25%예요."])).toBeNull();
    const f = feasibleContent("doam", []);
    expect(f.mentor).not.toContain("lynch");
    expect(f.strategy).not.toContain("concentrated");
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
});
