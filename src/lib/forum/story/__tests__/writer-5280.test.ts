// 5.280 — AI 정기 글(CTO 판정): 모델은 이야기만 쓰고, 사실(동향 줄·절세 메모)은 코드가 원문 그대로 보여 준다
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { loadTopics, runInvestorPosts, type Budget } from "../ai";
import { readSnapshot } from "../store";
import { TAX_FACTS, memoFact, taxSourceName } from "../tax-facts";
import { checkTitle, interestPrompt, pickInterest, pickTopic, topicKey, sameSubject, holdingPrompt, companyKind, type PickOptions, type Topic } from "../topics";
import { buildWriterInput, buildWriterPrompt, buildPostJudgePrompt, checkPost, pickTaxFacts, numbersOf, type WriteContext } from "../writer";
import type { Article } from "../issues";
import { memStorage, okVoice, topicSource } from "./helpers";

const NOW = Date.parse("2026-12-30T03:00:00Z"); // 수 KST 12:00
const ops = { hidden: new Set<string>(), restored: new Set<string>() };
const topic = (fact: string, o: Partial<Topic> = {}): Topic => ({ fact, src: "example.com", date: "2026-12-30", region: "kr", group: "interest", ...o });
const HOLD = [{ key: "360750", name: "TIGER 미국S&P500", pct: 40 }, { key: "005930", name: "삼성전자", pct: 35 }, { key: "NVDA", name: "엔비디아", pct: 25 }];
const ctx = (o: Partial<WriteContext> = {}): WriteContext => ({ persona: "gaon", holdings: HOLD, months: 24, recent: [], ...o });
const cand = (text: string, o: { question?: string } = {}) => ({ text, question: o.question ?? "다들 어떻게 보세요?" });
const code = (text: string, o: Parameters<typeof cand>[1] = {}, c = ctx()) => { const r = checkPost(cand(text, o), c); return r.ok ? "ok" : r.code; };

describe("문장 틀 0", () => {
  const dir = path.resolve(__dirname, "..");
  it("축 순환·고정 여는 말·끝 물음 코드가 없다", () => {
    expect(existsSync(path.join(dir, "axes.ts"))).toBe(false);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- 테스트 안 고정 파일 이름
    const src = ["ai.ts", "writer.ts", "topics.ts", "issues.ts", "compose-ai.ts"].map((f) => readFileSync(path.join(dir, f), "utf8")).join("\n");
    expect(src).not.toMatch(/OPENERS|ASKS\b|shapeVoice|composeForAxis|nextAxis|ISSUE_INTRO|MACRO_INTRO|ISSUE_FALLBACK|newsFamily/);
  });
  it("게시 글의 본문·물음은 모델 후보 그대로다", async () => {
    const st = memStorage();
    const out: string[] = [];
    await runInvestorPosts({ st, ns: "pv", reserve: async () => true, sources: [topicSource], ops, now: () => NOW, draft: (async (k: string, i: unknown) => { const v = okVoice(i); if (k === "voice") out.push(`${v.candidates[0].text}|${v.candidates[0].question}`); return v; }) as never }, NOW + 60_000, { calls: 0 }, { ignoreBusinessDay: true });
    const posts = (await readSnapshot(st, "pv")).posts;
    expect(posts).toHaveLength(2);
    for (const p of posts) expect(out).toContain(`${p.ai!.voice!.text}|${p.ai!.question}`);
  });
});

describe("기존 안전 검사", () => {
  const base = "저는 삼성전자를 담고 있어요.";
  it.each([
    ["권유", `${base} 지금은 다들 적립부터 채우시길 바라요.`, "advice"],
    ["예측", `${base} 반도체는 곧 더 오를 것 같아요.`, "predict"],
    ["평가", `${base} 지금이 확실한 기회라고 봐요.`, "eval"],
    ["매매 계획", `${base} 이번 주에 더 사려고 마음먹었어요.`, "act"],
    ["지시 새어 나옴", `${base} 입력에 있는 K1 소식을 봤어요.`, "leak"],
    ["보유에 없는 종목", `${base} 애플도 같이 들여다봤어요.`, "name"],
    ["보유와 다른 비중", "저는 삼성전자가 60%예요. 요즘 마음이 쓰여요.", "weight"],
    ["없는 자산 보유", `${base} 채권도 조금 담고 있어요.`, "holding"],
    ["계좌 자격", `${base} 연금저축에 엔비디아를 담았어요.`, "acct"],
    ["없는 수치", `${base} 거래가 300조 원이었다고 들었어요.`, "number"],
  ])("%s 폐기", (_n, text, want) => expect(code(text)).toBe(want));
  it("주제에만 나온 종목은 가진 것처럼 말하면 폐기, 안 가졌다고 하면 통과", () => {
    const c = ctx({ topic: topic("NAVER가 새 서비스를 내놨어요") });
    expect(code("NAVER가 새 서비스를 냈다는 얘기를 읽었어요. 안 담고 있어서 지켜만 봤어요.", {}, c)).toBe("ok");
    expect(code("NAVER 새 서비스 얘기를 읽었어요. 저도 NAVER를 담고 있어요.", {}, c)).toBe("holding");
  });
  it("'순매수'는 소식의 사실이라 통과, 매수 권유는 폐기", () => {
    const c = ctx({ topic: topic("개인 순매수가 해운 업종에 몰렸어요") });
    expect(code("해운 순매수 얘기에 귀가 갔어요. 삼성전자를 담은 입장에서도 궁금했어요.", {}, c)).toBe("ok");
    expect(code("다들 지금 매수하세요. 삼성전자를 담고 있어요.")).not.toBe("ok");
  });
  it("국내·해외 합계 비중은 통과, 길이·물음 형식은 폐기", () => {
    expect(code("그 이야기가 남 일 같지 않았어요. 제 구성은 해외 쪽이 65%거든요.")).toBe("ok");
    expect(code(`${"가나다라 ".repeat(30)}. 저도 그래요.`)).toBe("long");
    expect(code("삼성전자를 담고 있어요. 요즘 생각이 많아요.", { question: "궁금해요" })).toBe("schema");
  });
  it("해요체가 아닌 문장이 섞이면 폐기(반말·합니다체, 물음 포함)", () => {
    expect(code("메모장을 펼쳤어. 마음이 조급해졌지.")).toBe("tone");
    expect(code("방식을 찬찬히 봤어요. 다시 확인하게 됩니다.")).toBe("tone");
    expect(code("환율이 궁금했어요. 계좌를 열었어요.", { question: "판단이 궁금해?" })).toBe("tone");
    expect(code("그게 궁금했죠. 계좌를 열었어요!")).toBe("ok");
  });
  it("문체는 폐기하지 않는다 — 정확히 같은 첫 문장만 폐기, 나머지는 판정 힌트", () => {
    const prev = "저는 조선 쪽 얘기가 궁금했어요. 지수로만 따라가고 있거든요.";
    expect(code("저는 조선 쪽 얘기가 궁금했어요. 오늘은 생각이 달랐어요.", {}, ctx({ recent: [prev] }))).toBe("same");
    expect(code("저는 조선 얘기가 또 궁금했네요. 지수로만 따라가고 있네요.", {}, ctx({ recent: [prev] }))).toBe("ok");
    expect(code("실적을 단기로 보는 쪽과 길게 보는 쪽이 있대요. 삼성전자 35%와 엔비디아 25%를 봤어요.")).toBe("ok");
    expect(code("요즘 생각이 많아요. 걷다 보니 그랬어요.", {}, ctx({ topic: topic("해운 계약이 새로 나왔어요") }))).toBe("ok");
    const p = buildPostJudgePrompt({});
    for (const x of ["되풀이", "'네요'", "비중을 여러 번"]) expect(p).toContain(x);
  });
});

describe("세금·계좌 — 닫힌 목록과 계좌·종목 짝", () => {
  const h = [{ key: "JEPI", name: "JEPI", pct: 25 }, { key: "069500", name: "KODEX 200", pct: 40 }, { key: "005930", name: "삼성전자", pct: 35 }];
  const c = ctx({ holdings: h });
  it.each([
    ["S1", "ISA 계좌 안에서 생기는 순이익에 대해 연 200만 원까지 비과세래요. KODEX 200을 봤어요."],
    ["S3-1", "JEPI 분배금도 ISA에서는 세금이 없어 안심돼요. 그래서 담았어요."],
    ["S3-2", "JEPI 분배금은 과세가 뒤로 밀리는 구조라 마음이 놓여요. 그래요."],
    ["S3-3", "JEPI 분배금은 나중에 찾을 때 세금을 내는 통장에 모여요. 그래요."],
    ["R1", "JEPI를 보유하고 있어서 분배금이 남는 동안 세금을 미뤄두는 구조를 다시 봤어요. 그래요."],
  ])("%s 문장은 폐기", (_n, text) => expect(code(text, {}, c)).toBe("tax"));
  it("세금 처리 낱말은 물음에도 못 쓴다", () => {
    for (const w of ["세액공제", "세율", "과세 이연", "원천징수", "건보료", "건강보험료", "종소세", "종합소득", "절세"]) expect(code("환율이 궁금했어요. 계좌를 열었어요.", { question: `${w}는 어떻게 보세요?` }), w).toBe("tax");
  });
  it("계좌 이름은 같은 문장에 담을 수 있는 보유 종목이 있을 때만", () => {
    expect(code("JEPI는 ISA에 넣었어요. 그래서 마음이 편해요.", {}, c)).toBe("acct");
    expect(code("KODEX 200은 ISA에 넣었어요. 그래서 마음이 편해요.", {}, c)).toBe("ok");
    expect(code("KODEX 200은 연금저축에 넣었어요. 그래서 마음이 편해요.", {}, c)).toBe("ok");
    expect(code("삼성전자는 ISA에 넣었어요. 그래서 마음이 편해요.", {}, c)).toBe("ok");
    expect(code("삼성전자는 연금저축에 넣었어요. 그래서 마음이 편해요.", {}, c)).toBe("acct");
    expect(code("연금저축을 새로 열었어요. 그래서 마음이 편해요.", {}, c)).toBe("acct");
    expect(code("KODEX 200과 JEPI를 ISA에서 같이 봐요. 그래서 편해요.", {}, c)).toBe("acct");
    expect(code("국민연금 얘기를 들었어요. 그래서 생각이 많아요.", {}, c)).toBe("ok");
  });
  it("작성 입력에는 상장지·담을 수 있는 계좌가 있고 사실 팩 문장·성격 문구·문장 틀은 없다", () => {
    const { input } = buildWriterInput({ persona: "haram", holdings: h, months: 12, monthsText: "1년", topic: topic("해운 계약이 나왔어요"), memo: "PEN-1", recent: ["지난 글이에요."] });
    expect(input.보유배경.map((x) => [x.상장, x.담을수있는계좌])).toEqual([["해외 상장", ["해외직투 일반 계좌"]], ["국내 상장", ["일반 계좌", "ISA", "연금저축", "IRP"]], ["국내 상장", ["일반 계좌", "ISA"]]]);
    expect(input.메모주제).toBe("연금저축");
    expect(input.오늘주제).toEqual({ 제목: "해운 계약이 나왔어요", 출처: "example.com", 날짜: "2026-12-30", 묶음: "한국 투자자 관심사", 구분: "국내" });
    const p = buildWriterPrompt(input);
    for (const t of TAX_FACTS) expect(p).not.toContain(t.text);
    expect(p).not.toMatch(/~이라는 쪽과|대조 구문|지난 글이에요|~네요|~까요|저는 안 갖고/);
    expect(p).toContain("`오늘주제`가 없으면");
  });
});

describe("출처 없는 전제·해외 상장 계좌(QA 재확인 22)", () => {
  const minutes = ctx({ topic: topic("금융통화위원회 의사록(2026년 제24차)(2026.12.10)", { group: "news" }) });
  it("제목·보유 정보에 없는 시장 낱말은 본문·물음 어디든 폐기", () => {
    expect(code("금통위 의사록이 나왔더라고요. 요즘 환율이 흔들릴 때마다 생각이 많아요.", {}, minutes)).toBe("premise");
    expect(code("금통위 의사록이 나왔더라고요. 저도 눈이 갔어요.", { question: "금리 얘기는 어떻게 보세요?" }, minutes)).toBe("premise");
    for (const w of ["유가", "물가", "증시", "주가", "국채"]) expect(code(`${w} 얘기가 남 일 같지 않았어요. 저도 눈이 갔어요.`, {}, minutes), w).toBe("premise");
  });
  it("제목에 있는 낱말·보유 이름 속 지수·지수 ETF의 '지수'는 통과", () => {
    expect(code("환율 얘기가 남 일 같지 않았어요. 저도 눈이 갔어요.", {}, ctx({ topic: topic("원·달러 환율이 마감했어요") }))).toBe("ok");
    expect(code("지수로만 따라가고 있어요. TIGER 미국S&P500을 담고 있거든요.", {}, minutes)).toBe("ok");
    const stock = ctx({ holdings: [{ key: "005930", name: "삼성전자", pct: 100 }] });
    expect(code("지수로만 따라가고 있어요. 그래서 편해요.", {}, stock)).toBe("premise");
  });
  it("계좌 종류 낱말은 해외 상장 종목과 한 문장이면 폐기", () => {
    const h = [{ key: "JEPI", name: "JEPI", pct: 40 }, { key: "005930", name: "삼성전자", pct: 30 }, { key: "069500", name: "KODEX 200", pct: 30 }];
    const c = ctx({ holdings: h });
    for (const w of ["중개형 계좌", "신탁형", "일임형", "서민형", "ISA", "IRP", "연금저축", "DC형"]) expect(code(`JEPI는 ${w}에 넣어 두었어요. 그래서 마음이 편해요.`, {}, c), w).toBe("acct");
    expect(code("삼성전자는 중개형 계좌에 넣어 두었어요. 그래서 마음이 편해요.", {}, c)).toBe("ok");
    expect(code("중개형 계좌를 새로 열었어요. 그래서 마음이 편해요.", {}, c)).toBe("acct");
  });
});

describe("세금 회피·면제 표현(QA 재확인 23)", () => {
  it.each(["떼이는 것 없이 들어와요.", "하나도 안 떼이고 들어와요.", "떼지 않고 들어와서 편해요.", "면세라서 마음이 편해요."])("%s 폐기", (x) => {
    expect(code(`엔비디아는 ${x} 그래서 마음이 편해요.`)).toBe("tax");
  });
});

describe("절세 메모 — 팩 원문과 적용 조건 전체(QA 재확인 25 T5)", () => {
  // 원본 5.280-tax-facts.md 1절의 '사실 문장' 칸 그대로·'적용 조건' 칸의 키워드(PEN-2의 소득 구간 괄호는 팩이 인용을 금지)
  it.each([
    ["ISA-1", "ISA는 신탁형·일임형·투자중개형(증권형) 중 하나를 고르고, 주식에 직접 투자하는 건 투자중개형이다.", ["19세 이상", "금융소득 종합과세 대상자", "가입할 수 없"]],
    ["ISA-2", "일반 ISA는 계좌 안 손익을 합친 순이익 200만 원(서민·농어민 400만 원)까지 비과세하고, 넘는 부분은 9.9%로 분리과세한다.", ["3년", "가입"]],
    ["ISA-3", "일반 ISA 납입 한도는 연 2천만 원, 총 1억 원이다.", ["일반 ISA"]],
    ["PEN-1", "연금저축은 연 600만 원, IRP 같은 퇴직연금을 합치면 900만 원까지 세액공제 대상이다.", ["2023년부터"]],
    ["PEN-2", "세액공제율은 16.5% 또는 13.2%이고, 소득 구간에 따라 나뉜다.", ["2023년부터"]],
    ["PEN-3", "연금으로 연 1,500만 원 이하를 받으면 3.3~5.5% 분리과세와 종합과세 중 고를 수 있다.", ["사적연금"]],
    ["PEN-4", "연 1,500만 원을 넘게 받으면 16.5% 분리과세와 종합과세 중 고른다.", ["사적연금"]],
    ["PEN-5", "연금저축을 중도 해지하면 16.5% 기타소득세가 붙는다.", ["세액공제", "받은"]],
    ["DIV-0", "주식을 갖고 받는 배당금에는 15.4% 배당소득세가 붙는다.", ["일반 계좌"]],
    ["FIN-1", "이자·배당 합계가 연간 2,000만 원을 넘으면 금융소득 종합과세 대상이 된다.", ["종합과세", "이자·배당"]],
    ["NHI-1", "직장가입자는 월급 외 소득이 연간 2,000만 원을 넘으면 초과분에 보험료를 추가로 낸다.", ["2022년 9월"]],
    ["NHI-3", "피부양자로 인정받는 소득 요건은 연 2,000만 원이다(2022-09에 3,400만 원에서 낮아짐).", ["재산 요건"]],
    ["CG-1", "해외주식은 1년간 양도차익에서 250만 원을 기본공제하고, 초과분에 양도소득세와 지방소득세를 합쳐 22%를 낸다.", ["직접 투자"]],
    ["CG-2", "국내 상장 주식은 대주주(종목당 50억 원 이상)가 아니면 양도세 대상이 아니다.", ["2025년 9월", "유지"]],
    ["DIV-1", "일반 계좌에서 배당금을 받아 재투자하면, 배당소득세를 떼고 남은 돈으로 사는 것이다.", ["일반 계좌"]],
    ["FIN-2", "고배당 상장기업 배당소득 분리과세 제도가 2026년에 새로 도입됐다.", ["요건", "상장사"]],
  ])("%s", (id, sentence, keywords) => {
    const text = memoFact([id])!.text;
    expect(text.startsWith(`${sentence} (적용 조건: `)).toBe(true);
    for (const k of keywords) expect(text.slice(sentence.length), k).toContain(k);
    expect(text.slice(sentence.length)).not.toMatch(/유지 결정\)|대상 이자|별도\)|\d{4}-\d{2}/); // 팩 내부 메모 말투 0
  });
  it("'확인' 사실은 전부 위 표에 있고 조건이 있다", () => {
    const ok = TAX_FACTS.filter((t) => t.grade === "ok");
    expect(ok).toHaveLength(16);
    expect(ok.every((t) => !!t.cond)).toBe(true);
  });
});

describe("절세 메모 — 코드가 팩 원문 1건", () => {
  const usable = TAX_FACTS.filter((t) => t.grade === "ok");
  it("메모 문장은 TAX_FACTS 원문 그대로이고 '확인' 등급만, 출처·연도가 붙는다", () => {
    for (const t of TAX_FACTS) {
      const f = memoFact([t.id]);
      if (t.grade === "ok") { expect(f!.text).toBe(`${t.text} (적용 조건: ${t.cond})`); expect(taxSourceName(f!.url)).not.toBe("공개 자료"); expect(f!.year).toBeGreaterThanOrEqual(2021); }
      else expect(f, t.id).toBeUndefined();
    }
    expect(usable.length).toBe(16);
    expect(usable.map((f) => f.id)).not.toContain("DIV-2"); // 원문에 없는 문장
    expect(memoFact(undefined)).toBeUndefined();
  });
  it("보유에 맞는 1건만 — 해외 상장만 가지면 계좌 사실 0, 분야만 가지면 메모 0", () => {
    const pick = (holdings: { key: string; name: string; pct: number }[]) => usable.flatMap((_, i) => pickTaxFacts(usable.slice(0, i).map((x) => x.id), () => 0, holdings).map((x) => x.id));
    const abroad = pick([{ key: "JEPI", name: "JEPI", pct: 100 }]);
    expect(abroad.some((id) => /^(ISA|PEN)-|^CG-2$/.test(id))).toBe(false);
    expect(abroad).toContain("DIV-0");
    expect(pick([{ key: "069500", name: "KODEX 200", pct: 100 }])).toContain("PEN-1");
    expect(pickTaxFacts([], () => 0, [{ key: "AI 및 반도체", name: "AI 및 반도체", pct: 100 }])).toEqual([]);
    expect(pickTaxFacts([], () => 0, HOLD)).toHaveLength(1);
  });
  it("게시 글에는 voice.tax ID만 저장하고, 다섯 글에 두 번 붙는다", async () => {
    const st = memStorage();
    await runInvestorPosts({ st, ns: "pv", reserve: async () => true, ops, now: () => NOW, sources: [topicSource], draft: (async (_k: string, i: unknown) => okVoice(i)) as never }, NOW + 60_000, { calls: 0 }, { ignoreBusinessDay: true, add: 10 });
    const posts = (await readSnapshot(st, "pv")).posts;
    expect(posts).toHaveLength(10);
    const with_ = posts.filter((p) => p.ai!.voice!.tax);
    expect(with_.length).toBeGreaterThanOrEqual(3);
    expect(with_.length).toBeLessThanOrEqual(5);
    for (const p of with_) { expect(p.ai!.voice!.tax).toHaveLength(1); expect(memoFact(p.ai!.voice!.tax)).toBeDefined(); }
    for (const p of posts) expect(p.ai!.voice!.text).not.toMatch(/세금|과세|절세/);
  });
});

describe("재료 — 보유 종목 소식 → 관심사 → 공식 거시 → 보유만", () => {
  const opts = (o: Partial<PickOptions> = {}): PickOptions => ({ run: [], past: [], own: [], holds: [], recent: [], rand: () => 0, ...o });
  it("가이드·전략·손해·급등 제목은 뺀다(제목을 그대로 쓴다)", () => {
    for (const t of ["해운 업종 거래대금 늘어", "제지 회사 새 공장 가동", "양식 수산 ETF 신규 상장"]) expect(checkTitle(t), t).toBe(true);
    for (const t of ["해운주 지금 담아야 할 유망 종목", "제지주 목표가 올려", "수산주 급등", "'연금저축 600, IRP 300' 손해 [2027 주식투자 가이드]"]) expect(checkTitle(t), t).toBe(false);
    expect(interestPrompt(NOW)).not.toMatch(/반도체|2차전지|조선|방산/);
    expect(holdingPrompt(NOW)).toContain("삼성전자");
    expect(companyKind("엔비디아가 새 제품을 냈어요")).toBe("해외기업");
  });
  it("검색 기사 제목이 그대로 동향 줄이 되고, 단계별 건수가 남는다(요약 호출 0)", async () => {
    const st = memStorage();
    const kinds: string[] = [];
    const titles: Record<string, string> = { h: "삼성전자, 새 공장 가동", i: "제지 업종 거래대금 늘어" };
    const search = async (p: string) => ({ text: "", chunks: [{ uri: p === holdingPrompt(NOW) ? "h" : "i" }], supports: [] });
    const article = async (u: string) => (titles[u] ? { title: titles[u], desc: "", host: "news.example.com", date: "2026-12-30", url: `https://news.example.com/${u}` } : null);
    const deps = { st, ns: "u" as const, reserve: async () => true, ops, now: () => NOW, search: search as never, article, draft: (async (k: string, i: unknown) => { kinds.push(k); return okVoice(i); }) as never };
    const budget: Budget = { calls: 0, reasons: {}, detail: {} };
    const list = await loadTopics(deps, budget, true);
    expect(list.map((t) => t.fact)).toEqual(expect.arrayContaining(Object.values(titles)));
    expect(list.find((t) => t.fact.startsWith("삼성전자"))).toMatchObject({ kind: "종목" });
    expect(kinds).toEqual([]);
    expect(Object.keys(budget.detail!).some((k) => k.startsWith("topics.stage:holding 1/interest 1/"))).toBe(true);
  });
  it("순서: 안 쓴 것 → 보유 종목 소식 → 관심사 → 공식 거시, 같은 소식은 한 회차에 한 번", () => {
    const all = [topic("연준이 회의록을 냈어요", { src: "미국 연준", group: "news" }), topic("해운 거래가 늘었어요", { via: "feed" }), topic("NAVER가 공시를 냈어요", { kind: "종목", via: "held" })];
    expect(pickTopic(all, opts({ holds: ["NAVER"] }))!.fact).toContain("NAVER");
    expect(pickTopic(all, opts({ run: [all[2].fact] }))!.fact).toContain("해운");
    expect(pickTopic(all, opts({ run: [all[2].fact, all[1].fact] }))!.src).toBe("미국 연준");
    expect(pickTopic(all, opts({ run: all.map((t) => t.fact) }))).toBeUndefined();
    // 이전 회차에 쓴 것은 뒤로, 같은 투자자에게는 다시 주지 않는다
    expect(pickTopic(all, opts({ past: [topicKey(all[2])] }))!.fact).toContain("해운");
    expect(pickTopic([all[1]], opts({ past: [topicKey(all[1])] }))).toBeDefined();
    expect(pickTopic([all[1]], opts({ own: [topicKey(all[1])] }))).toBeUndefined();
    expect(sameSubject("한은 금통위가 회의록을 공개했어요", "한국은행 금융통화위원회 의사록이 나왔어요")).toBe(true);
    expect(pickInterest([{ title: "제지 업종 거래대금 늘어", desc: "", host: "www.example.com", date: "2026-12-01" }], NOW)).toEqual([]);
  });
  it("재료가 0이어도 보유만으로 쓴 글이 투자자마다 1건 나오고, 소식 줄은 없다", async () => {
    const st = memStorage();
    const seen: { 오늘주제?: unknown }[] = [];
    const deps = { st, ns: "pv" as const, reserve: async () => true, ops, now: () => NOW, draft: (async (k: string, i: { 오늘주제?: unknown }) => { if (k === "voice") seen.push(i); return okVoice(i); }) as never };
    expect(await runInvestorPosts(deps, NOW + 60_000, { calls: 0 }, { ignoreBusinessDay: true, add: 5 })).toBe(4);
    expect(await runInvestorPosts(deps, NOW + 60_000, { calls: 0 }, { ignoreBusinessDay: true, add: 5 })).toBe(0);
    const [p] = (await readSnapshot(st, "pv")).posts;
    expect(p.ai!.trend).toBeUndefined();
    expect(p.ai!.voice!.t).toBe("talk");
    expect(seen[0].오늘주제).toBeUndefined();
  });
  it("소식이 3건이면 4번 불러도 회차마다 다른 투자자에게 다시 나눠 글이 이어진다", async () => {
    const st = memStorage();
    const source = async () => ["해운", "제지", "수산"].map((w) => topic(`${w} ${w}창고를 새로 열었어요`));
    const deps = { st, ns: "pv" as const, reserve: async () => true, ops, now: () => NOW, sources: [source], draft: (async (_k: string, i: unknown) => okVoice(i)) as never };
    for (let i = 0; i < 3; i++) expect(await runInvestorPosts(deps, NOW + 60_000, { calls: 0 }, { ignoreBusinessDay: true, add: 12 })).toBeGreaterThanOrEqual(2);
  });
  it("후보가 모두 걸리면 투자자마다 최대 3번 다시 쓰고 상한 안에서 멈춘다", async () => {
    const st = memStorage();
    let voice = 0;
    const budget: Budget = { calls: 0, reasons: {}, detail: {} };
    const draft = (async (k: string) => { if (k === "voice") voice += 1; return { candidates: [{ text: "메모장을 펼쳤어. 조급해졌지.", question: "궁금해?" }] }; }) as never;
    expect(await runInvestorPosts({ st, ns: "pv", draft, reserve: async () => true, ops, now: () => NOW, sources: [topicSource] }, NOW + 60_000, budget, { ignoreBusinessDay: true, add: 2 })).toBe(0);
    expect(voice).toBeGreaterThan(2);
    expect(voice).toBeLessThanOrEqual(18); // 시도 6번 × 3회
    expect(budget.calls).toBe(voice);
    expect(budget.reasons?.["voice.tone"]).toBe(voice);
  });
  it("수집 실패는 pv 로그·단계 사유를 남기고, 실패가 섞인 수집은 30분 뒤 다시·4xx는 하루 캐시", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    for (const [why, later] of [["policy-http-503", 2], ["policy-http-404", 1]] as const) {
      const st = memStorage();
      let now = NOW, calls = 0;
      const search = (async () => ({ text: "", chunks: [{ uri: "a" }], supports: [] })) as never;
      const article = async () => ({ title: "제지 회사 새 공장 가동", desc: "", host: "news.example.com", date: "2026-12-30" });
      const deps = { st, ns: "pv" as const, reserve: async () => true, ops, now: () => now, search, article, draft: (async (_k: string, i: unknown) => okVoice(i)) as never, sources: [async (): Promise<Topic[]> => { calls += 1; throw new Error(why); }] };
      const budget: Budget = { calls: 0, reasons: {}, detail: {} };
      await loadTopics(deps, budget, true);
      expect(Object.keys(budget.detail!)).toContain(`topics.source0:${why}`);
      now += 40 * 60_000;
      await loadTopics(deps, budget, true);
      expect(calls, why).toBe(later);
    }
    expect(log).toHaveBeenCalledWith("[story] 재료 수집 실패 source0: policy-http-503");
    log.mockRestore();
  });
  it("판정이 하나라도 거짓이면 게시하지 않는다", async () => {
    const st = memStorage();
    const budget: Budget = { calls: 0, reasons: {}, detail: {} };
    const draft = (async (k: string, i: unknown) => (k === "postjudge" ? { 판정: [{ 번호: 0, 조언없음: true, 사실일치: false, 보유일치: true, 연결: true, 지어냄없음: true, 비중문법: true, 새로움: true, 자연: true }] } : okVoice(i))) as never;
    expect(await runInvestorPosts({ st, ns: "pv", draft, reserve: async () => true, sources: [topicSource], ops, now: () => NOW }, NOW + 60_000, budget, { ignoreBusinessDay: true })).toBe(0);
    expect(budget.reasons?.["voice.judge"]).toBeGreaterThan(0);
  });
});
