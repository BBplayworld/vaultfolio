// 5.280 — AI 정기 글: 문장 틀 없이 모델이 쓰고, 재료(소식·관심사·보유·절세 사실)와 안전·사실 검사만 코드가 맡는다
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { loadTopics, runInvestorPosts, type Budget } from "../ai";
import { readSnapshot } from "../store";
import { TAX_FACTS } from "../tax-facts";
import { checkTopicText, interestPrompt, pickInterest, pickTopic, applySummaries, topicKey, sameSubject, holdingPrompt, companyKind, type Topic } from "../topics";
import { buildWriterInput, buildWriterPrompt, checkPost, pickTaxFacts, numbersOf, similarTo, topicWords, echoes, speechOf, type WriteContext } from "../writer";
import type { Article } from "../issues";
import { memStorage, okVoice, topicSource } from "./helpers";

const NOW = Date.parse("2026-12-30T03:00:00Z"); // 수 KST 12:00
const ops = { hidden: new Set<string>(), restored: new Set<string>() };
const topic = (fact: string, o: Partial<Topic> = {}): Topic => ({ fact, src: "example.com", date: "2026-12-30", region: "kr", group: "interest", ...o });
const HOLD = [{ key: "360750", name: "TIGER 미국S&P500", pct: 40 }, { key: "005930", name: "삼성전자", pct: 35 }, { key: "NVDA", name: "엔비디아", pct: 25 }];
const taxOf = (...ids: string[]) => TAX_FACTS.filter((t) => ids.includes(t.id));
const ctx = (o: Partial<WriteContext> = {}): WriteContext => ({ persona: "gaon", holdings: HOLD, months: 24, taxes: taxOf("ISA-1", "ISA-2", "PEN-1", "ETF-2", "FIN-1", "NHI-2"), recent: [], ...o });
const cand = (text: string, o: { question?: string; tax?: string[] } = {}) => ({ text, question: o.question ?? "다들 어떻게 보세요?", tax: o.tax ?? [] });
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

describe("사실 팩", () => {
  it("불확실·미확인 항목은 없고, 2차는 숫자가 없고, 항목마다 ID·연도·https 출처", () => {
    const ids = TAX_FACTS.map((t) => t.id);
    for (const x of ["ISA-3b", "ISA-5", "ISA-6", "CG-4", "DIV-3", "NHI-5"]) expect(ids).not.toContain(x);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of TAX_FACTS) {
      if (t.grade === "ok") expect(t.url, t.id).toMatch(/^https:\/\/www\.(korea\.kr|fsc\.go\.kr|fss\.or\.kr)\//);
      expect(t.year).toBeGreaterThanOrEqual(2020);
      if (t.grade === "2nd") expect(numbersOf(t.text), t.id).toEqual([]);
    }
  });
  it("사실 문장을 그대로 붙이면 폐기, 자기 말로 녹이면 통과", () => {
    for (const t of TAX_FACTS) {
      const r = checkPost(cand(`${t.text} 이 부분을 다시 읽어 봤어요.`, { tax: [t.id] }), ctx({ taxes: [t] }));
      expect(r.ok ? "ok" : r.code, t.id).toBe("copy");
    }
    expect(code("금융소득이 연 2천만 원을 넘는지부터 따져 봤어요. 배당 이야기에 눈이 갔어요.", { tax: ["FIN-1"] })).toBe("ok");
    expect(code("ISA 만기 돈을 연금으로 옮길 수 있다는 걸 이제 알았어요. 제 구성도 한번 펼쳐 봤어요.", { tax: ["ISA-2"] })).toBe("ok");
  });
  it("확인 등급은 팩 파일의 항목 그대로다", () => {
    expect(TAX_FACTS.filter((t) => t.grade === "ok").map((t) => t.id).sort()).toEqual(["CG-1", "CG-2", "DIV-0", "DIV-1", "DIV-2", "FIN-1", "FIN-2", "ISA-1", "ISA-2", "ISA-3", "NHI-1", "NHI-3", "PEN-1", "PEN-2", "PEN-3", "PEN-4", "PEN-5"]);
  });
  it("팩에 있는 확인 숫자는 통과, 팩 밖·인용하지 않은·2차 사실의 세금 숫자는 차단", () => {
    const tail = " 삼성전자를 담고 있어서 눈이 갔어요.";
    expect(code(`금융소득이 연 2천만 원을 넘는지부터 따져 봤어요.${tail}`, { tax: ["FIN-1"] })).toBe("ok");
    expect(code(`금융소득이 연 3천만 원을 넘는지부터 따져 봤어요.${tail}`, { tax: ["FIN-1"] })).toBe("taxnum");
    expect(code(`금융소득이 연 2천만 원을 넘는지부터 따져 봤어요.${tail}`)).toBe("taxnum");
    expect(code(`연금저축은 연 600만 원까지 세액공제 대상이라던데요.${tail}`, { tax: ["PEN-1"] })).toBe("ok");
    // 2차 사실(NHI-2·NHI-4·FIN-1b)의 숫자와 불확실 항목(ISA-3b·5)의 숫자는 폐기
    expect(code(`지역가입자는 1천만 원부터 건강보험료를 본다던데요.${tail}`, { tax: ["NHI-2"] })).toBe("taxnum");
    expect(code(`ISA 계약기간이 최대 5년이 된다던데요.${tail}`, { tax: ["ISA-1"] })).toBe("taxnum");
    expect(code(`커버드콜 분배금은 30%가 과세에서 빠진대요.${tail}`, { tax: ["ETF-2"] })).toBe("taxnum");
    expect(code(`건강보험료 기준이 천만 원이라던데요.${tail}`, { tax: ["NHI-2"] })).toBe("number");
    expect(code(`연금 이야기를 읽었어요.${tail}`, { tax: ["ISA-5"] })).toBe("taxid");
  });
});

describe("기존 안전 검사", () => {
  const base = "저는 삼성전자를 담고 있어요.";
  it.each([
    ["권유", `${base} 지금은 다들 연금 계좌부터 채우시길 바라요.`, "advice"],
    ["예측", `${base} 반도체는 곧 주가가 오를 것 같아요.`, "predict"],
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
  it("국내·해외 합계 비중은 통과, 길이·물음 형식·최근 글 중복은 폐기", () => {
    expect(code("환율 이야기가 남 일 같지 않았어요. 제 구성은 해외 쪽이 65%거든요.")).toBe("ok");
    expect(code(`${"가나다라 ".repeat(30)}. 저도 그래요.`)).toBe("long");
    expect(code("삼성전자를 담고 있어요. 요즘 생각이 많아요.", { question: "궁금해요" })).toBe("schema");
    const prev = "조선 쪽 거래가 많았다는 얘기를 봤어요. 지수로만 따라가고 있거든요.";
    expect(code(prev, {}, ctx({ recent: [prev] }))).toBe("same");
  });
});

describe("재확인 18 — 틀·중복·주제", () => {
  const recent = ["저는 삼성전자를 25% 담고 있어서 조선 소식도 남 일 같았어요. 다들 어떤지 궁금했어요."];
  it("보유를 말하는 짧은 공통 말·같은 첫 어절은 중복이 아니다", () => {
    expect(similarTo("저는 삼성전자를 25% 담고 있는데 환율 얘기에 귀가 갔어요.", recent[0])).toBeUndefined();
    expect(similarTo(recent[0], recent[0])).toBeDefined();
    const next = "TIGER 미국S&P500 이야기가 나올 때마다 귀가 가요.";
    expect(similarTo(next, "TIGER 미국S&P500 이름을 처음 본 날이 떠올랐어요.")).toBeUndefined();
  });
  it("QA 재확인 18 원문 10건 — 옛 검사가 막던 보유 말하기는 이제 절반 넘게 걸리지 않는다", () => {
    const originals = [
      "저는 TIGER 미국나스닥100과 KODEX 200 등을 2년 6개월째 모아가고 있어요. 한국은행이 금융통화위원회 의사록을 공개한 소식을 접하며 제 비중을 차분히 들여다보았답니다. ISA 납입 한도는 연 2천만 원, 총 1억 원이고, 안 쓴 한도는 다음 해로 넘어가요.",
      "저는 비중 15%인 한화에어로스페이스와 비중 25%인 TIGER 미국나스닥100을 보유 중이에요. 미국 연준이 연방공개시장위원회 회의록을 공개했다는 소식을 보며 제 보유 자산을 짚어봅니다. 일반 계좌의 ETF 분배금은 배당소득으로 보고 15.4%를 떼고 들어와요.",
      "저는 카카오 25%, NAVER 15%, 삼성전자 10%를 쥐고 있어요. 실적을 단기로 보는 쪽과 길게 보는 쪽이 나뉘네요. 국내 상장 주식은 대주주가 아니면 장내에서 판 차익에 양도세가 없어요.",
      "저는 AI 및 반도체 25%와 AI 및 소프트웨어 25%를 담고 있어요. 1년 7개월 동안 처음 산 이유를 돌아보며 손실 구간을 점검해 봅니다. 일반 계좌에서 분배금을 받아 재투자하면, 받을 때 이미 15.4%를 떼고 남은 돈으로 사는 거예요. 처음 가격에 묶인 마음을 내려놓고 기준을 다시 살펴봅니다.",
      "저는 KODEX 200 30%와 TIGER 미국S&P500 20%를 가지고 있어요. 연금저축·IRP에는 국내 상장 ETF·펀드만 담을 수 있고, 해외 상장 ETF나 개별 주식은 담을 수 없어요. 묵묵히 제 자리의 자산들을 점검해 봅니다.",
      "저는 알파벳 25%와 카카오 15%를 지니고 있어요. 실적 발표 기간을 짧게 잡아야 한다는 쪽과 길게 봐야 한다는 쪽이 부딪혀요. 연금으로 받으면 나이에 따라 다른 연금소득세를 떼요.",
      "저는 삼성전자 15%와 TIGER 미국S&P500 35%를 보유하고 있어요. 연금저축은 연 600만 원, IRP를 합치면 900만 원까지 세액공제 대상이에요. 관련 안내를 살펴보며 제 명의의 계좌 상황을 차분히 돌아봅니다.",
      "저는 자율주행 및 모빌리티 20%와 ETF/펀드 15%를 품고 있어요. 4개월 동안 기다리는 기간과 비용을 생각하며 손실 구간을 점검합니다. 일반 ISA는 계좌 안 손익을 합쳐 일반형 200만 원, 서민·농어민형 400만 원까지 비과세하고, 넘는 부분은 9.9% 분리과세예요. 처음 가격에 갇힌 마음을 추스르고 기준을 다잡아 봅니다.",
      "저는 SCHD 35%와 알파벳 25%를 품고 있어요. 분배금이 늘면 금융소득·건강보험료 기준도 같이 보게 돼요. 오랜 기간 함께 해 온 구성들을 조용히 되짚어 봅니다.",
      "저는 애플 15%, 알파벳 20%, 카카오 20%, 엔비디아 15%, NAVER 30%를 지니고 있어요. 실적을 분기별 단기 흐름으로 보는 쪽과 수년의 긴 호흡으로 짚어보는 쪽이 나뉘어요. 해외 주식·해외 상장 ETF는 1년 손익을 합쳐 250만 원을 뺀 차익에 22%를 매기고, 다음 해 5월에 신고해요."
    ];
    const hit = originals.filter((t, i) => originals.slice(0, i).some((p) => similarTo(t, p))).length;
    expect(hit).toBeLessThan(originals.length / 2);
  });
  it("확인 사실의 소수 세율·금액은 인용한 경우 통과", () => {
    expect(code("세액공제율이 16.5%인지 13.2%인지 제 소득 구간부터 찾아봤어요. 연금 얘기가 남 일 같지 않았어요.", { tax: ["PEN-2"] }, ctx({ taxes: taxOf("PEN-2") }))).toBe("ok");
    expect(code("넘는 부분이 9.9%로 따로 매겨진다는 걸 이제야 알았어요. 계좌를 다시 열어 봤어요.", { tax: ["ISA-2"] })).toBe("ok");
  });
  it("성격 설명·상투 대조 문형은 폐기", () => {
    const c = ctx({ persona: "haram" });
    expect(code("실적을 단기로 보는 쪽과 길게 보는 쪽이 나뉘네요. 궁금했어요.", {}, c)).toBe("persona-copy");
    expect(code("실적을 어떤 기간으로 볼지 생각해 봤어요. 궁금했어요.", {}, c)).toBe("persona-copy");
    expect(code("처음 가격에 묶인 마음이 남아요. 생각이 많아졌어요.", {}, ctx({ persona: "doam" }))).toBe("persona-copy");
  });
  it("주제를 다루지 않으면 폐기, '저는' 시작은 최근 5글에 1번까지, 비중은 한 번만", () => {
    const c = ctx({ topic: topic("해운 운임 계약이 새로 나왔어요") });
    expect(code("요즘 생각이 많아요. 삼성전자를 담고 있어서요.", {}, c)).toBe("topic");
    expect(code("저는 해운 계약 얘기가 눈에 남았어요. 생각이 많아졌어요.", {}, { ...c, recent: ["저는 환율 얘기를 읽었어요."] })).toBe("opener");
    expect(code("저는 해운 계약 얘기가 눈에 남았어요. 생각이 많아졌어요.", {}, c)).toBe("ok");
    expect(code("삼성전자가 35%이고 엔비디아가 25%예요. 그래서 생각이 많아요.")).toBe("pct");
  });
  it("프롬프트에는 성격 문구 원문과 비중 나열 지시가 없다", () => {
    const { input } = buildWriterInput({ persona: "haram", holdings: HOLD, months: 24, monthsText: "2년", topic: topic("해운 계약이 나왔어요"), taxes: [], recent: [] });
    const p = buildWriterPrompt(input);
    expect(p).not.toMatch(/~이라는 쪽과|대조 구문|처음 가격에 묶이는/);
    expect(p).toContain("`오늘주제` 이야기입니다");
  });
});

describe("재료 — 한국 투자자 관심사·거시 소식", () => {
  const art = (title: string, date: string | null = "2026-12-30", host = "news.example"): Article => ({ title, desc: "", date, host });
  it("출처·날짜가 없거나 낡은 기사는 관심사에서 뺀다", () => {
    const got = pickInterest([art("화장품 업종으로 개인 거래 몰려"), art("날짜 없는 소식이에요", null), art("지난달 소식이에요", "2026-11-01"), art("출처 없는 소식이에요", "2026-12-30", ""), null], NOW);
    expect(got.map((t) => t.fact)).toEqual(["화장품 업종으로 개인 거래 몰려"]);
    expect(got[0]).toMatchObject({ src: "news.example", date: "2026-12-30" });
  });
  it("업종 목록 없이 어떤 업종이든 들어가고, 가이드·전략·손해 제목은 뺀다", () => {
    for (const t of ["해운 업종 거래대금 늘어", "제지 회사 새 공장 가동", "양식 수산 ETF 신규 상장"]) expect(checkTopicText(t), t).toBe(true);
    for (const t of ["해운주 지금 담아야 할 유망 종목", "제지주 목표가 올려", "수산주 급등", "'연금저축 600, IRP 300' 손해 [2027 주식투자 가이드]"]) expect(checkTopicText(t), t).toBe(false);
    expect(interestPrompt(NOW)).not.toMatch(/반도체|2차전지|조선|방산/);
    expect(interestPrompt(NOW)).toContain("개별 종목·업종(섹터)·해외 기업");
  });
  it("제목은 중립 요약으로 바꾸고, 검사에 걸린 요약은 버린다(제목 그대로 쓰지 않는다)", () => {
    const raw = [topic("해운 대장주 급등… 개인 거래 몰려"), topic("제지 회사, 새 공장 가동 본격 시작"), topic("수산 ETF 상장")];
    const got = applySummaries(raw, [{ 번호: 0, 요약: "해운 업종에 개인 거래가 몰렸어요", 단위: "섹터" }, { 번호: 1, 요약: "제지 회사, 새 공장 가동 본격 시작했어요", 단위: "종목" }, { 번호: 2, 요약: "수산 ETF가 900억 모았어요" }]);
    expect(got).toEqual([{ ...raw[0], fact: "해운 업종에 개인 거래가 몰렸어요", kind: "섹터" }]);
  });
  it("투자자마다 주제 1개 — 쓴 주제·최근 글과 겹치는 주제는 뒤로, 직전과 국내외·묶음이 다른 것부터", () => {
    const all = [topic("해운 거래가 늘었어요"), topic("제지 공장이 돌아갔어요"), topic("연준이 회의록을 냈어요", { region: "global", group: "news", src: "미국 연준" })];
    const first = pickTopic(all, [], ["해운 거래 이야기를 했어요"], undefined, () => 0)!;
    expect(first.fact).not.toContain("해운");
    expect(pickTopic(all, [topicKey(all[1])], [], all[0], () => 0)!.region).toBe("global");
    expect(topicWords("개인 투자자 해운 업종으로 몰렸어요")).toEqual(["해운"]);
  });
  it("입력의 오늘주제에 묶음·출처가 붙는다", () => {
    const { input } = buildWriterInput({ persona: "gaon", holdings: HOLD, months: 24, monthsText: "2년", topic: topic("해운 거래가 늘었어요"), taxes: taxOf("PEN-1"), recent: [] });
    expect(input.오늘주제).toEqual({ 키워드: ["해운", "거래"], 메모: "해운 · 거래", 출처: "example.com", 날짜: "2026-12-30", 묶음: "한국 투자자 관심사", 구분: "국내" });
    expect(input.절세사실).toEqual([{ id: "PEN-1", 숫자인용: "가능", 뜻: TAX_FACTS.find((t) => t.id === "PEN-1")!.text }]);
    expect(JSON.stringify(input)).not.toMatch(/ticker|quantity|avgPrice|pct5/);
  });
  it("수집 실패면 pv 로그를 남기고 거시 소식·보유만으로 쓴다", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const st = memStorage();
    const budget: Budget = { calls: 0, reasons: {}, detail: {} };
    const deps = { st, ns: "pv" as const, reserve: async () => true, ops, now: () => NOW, draft: (async (_k: string, i: unknown) => okVoice(i)) as never, search: async () => { throw new Error("down"); }, sources: [async () => [topic("정책 발표 안내", { group: "news", src: "정책브리핑" })]] };
    const topics = await loadTopics(deps, budget, true);
    expect(topics.map((t) => t.src)).toEqual(["정책브리핑"]);
    expect(topics[0].fact).not.toBe("정책 발표 안내");
    expect(log).toHaveBeenCalledWith("[story] 재료 수집 실패 interest: down");
    expect(await runInvestorPosts(deps, NOW + 60_000, budget, { ignoreBusinessDay: true })).toBe(1); // 재료 1건 = 글 1건
    log.mockRestore();
  });
  it("실패가 섞인 수집은 30분 뒤 다시 모은다", async () => {
    const st = memStorage();
    let now = NOW, calls = 0;
    const deps = { st, ns: "u" as const, reserve: async () => true, ops, now: () => now, draft: (async (_k: string, i: unknown) => okVoice(i)) as never, sources: [async () => { calls += 1; if (calls === 1) throw new Error("policy-http-503"); return [topic("정책 발표 안내", { group: "news" })]; }] };
    const budget: Budget = { calls: 0, reasons: {}, detail: {} };
    expect(await loadTopics(deps, budget, true)).toEqual([]);
    expect(Object.keys(budget.detail!)).toContain("topics.source0:policy-http-503");
    now += 10 * 60_000;
    expect(await loadTopics(deps, budget, true)).toEqual([]);
    now += 25 * 60_000;
    expect(await loadTopics(deps, budget, true)).toHaveLength(1);
    expect(calls).toBe(2);
  });
  it("시뮬레이션 12글 — same 탈락은 절반 이하, '저는' 시작은 3분의 1 이하, 모든 글이 배정 주제를 다룬다", async () => {
    const st = memStorage();
    let n = 0, candidates = 0;
    const words = ["해운", "제지", "수산", "가구", "게임", "통신", "식품", "건설", "항공", "섬유", "유통", "교육"];
    const source = async () => words.map((w, i) => topic(`${w} ${w}창고를 새로 열었어요`, { group: i % 2 ? "news" : "interest", region: i % 3 ? "kr" : "global" }));
    const feel = ["눈이 갔어요", "한참 봤어요", "뜻밖이었어요", "궁금해졌어요", "다시 읽었어요", "메모해 뒀어요"];
    const when = ["아침에", "점심때", "퇴근길에", "자기 전에", "주말에"];
    const draft = (async (k: string, i: { 오늘주제?: { 키워드: string[] }; 보유배경?: { 이름: string; 비중: string }[] }) => {
      if (k !== "voice") return okVoice(i);
      n += 1; candidates += 2;
      const w = i.오늘주제!.키워드[0], h = i.보유배경![0];
      const text = (c: number) => `${when[c % 5]} ${w} 얘기가 ${feel[c % 6]}. ${h.이름} ${h.비중}인 제 구성과는 ${w}만큼 거리가 있더라도 ${when[(c + 2) % 5]} 생각났어요.`;
      return { candidates: [{ text: `저는 ${text(n)}`, question: `${w} 소식은 어떻게 보세요?`, tax: [] }, { text: text(n), question: `${w} 소식은 어떻게 보세요?`, tax: [] }] };
    }) as never;
    const budget: Budget = { calls: 0, reasons: {}, detail: {} };
    const made = await runInvestorPosts({ st, ns: "pv", draft, reserve: async () => true, ops, now: () => NOW, sources: [source] }, NOW + 60_000, budget, { ignoreBusinessDay: true, add: 12 });
    const posts = (await readSnapshot(st, "pv")).posts;
    expect(made).toBeGreaterThanOrEqual(10);
    expect((budget.reasons!["voice.same"] ?? 0) / candidates).toBeLessThanOrEqual(0.5);
    expect(posts.filter((p) => p.ai!.voice!.text.startsWith("저는")).length / posts.length).toBeLessThanOrEqual(1 / 3);
    for (const p of posts) expect(p.ai!.voice!.text).toContain(topicWords(p.ai!.trend!.text)[0]);
    expect(new Set(posts.map((p) => p.ai!.trend!.k)).size).toBeGreaterThanOrEqual(made - 2);
  });
  it("4xx 수집 오류는 하루 캐시하고 다시 모으지 않는다", async () => {
    const st = memStorage();
    let now = NOW, calls = 0;
    const search = (async () => ({ text: "", chunks: [{ uri: "a" }], supports: [] })) as never;
    const article = (async (u: string) => ({ title: "제지 회사 새 공장 가동", host: "news.example.com", date: "2026-12-30", url: u })) as never;
    const deps = { st, ns: "u" as const, reserve: async () => true, ops, now: () => now, search, article, draft: (async (_k: string, i: unknown) => okVoice(i)) as never, sources: [async (): Promise<Topic[]> => { calls += 1; throw new Error("policy-http-404"); }] };
    const budget: Budget = { calls: 0, reasons: {}, detail: {} };
    await loadTopics(deps, budget, true);
    now += 3 * 3600_000;
    await loadTopics(deps, budget, true);
    expect(calls).toBe(1);
  });
  it("종목·기업 이야기가 절반이 안 되면 종목 단위로 한 번 더 찾고, 같은 소식은 하나만 남긴다", async () => {
    const st = memStorage();
    const prompts: string[] = [];
    const titles: Record<string, string> = { a: "한은 금통위 의사록 공개", b: "제지 회사 새 공장 가동" };
    const search = async (p: string) => { prompts.push(p); return { text: "", chunks: [{ uri: p === holdingPrompt(NOW) ? "b" : "a" }], supports: [] }; };
    const draft = (async (k: string, i: { 제목: { 번호: number; 제목: string }[] }) => ({ items: i.제목.map((t) => (t.제목.includes("제지") ? { 번호: t.번호, 요약: "제지 회사가 새 공장을 가동했어요", 메모: "제지 회사, 새 공장 가동", 단위: "종목" } : { 번호: t.번호, 요약: "한은 금통위가 의사록을 공개했어요", 메모: "", 단위: "시장" })) })) as never;
    const deps = { st, ns: "pv" as const, reserve: async () => true, ops, now: () => NOW, draft, search: search as never, article: async (u: string) => ({ title: titles[u], host: "news.example.com", date: "2026-12-30", url: u }) as never, sources: [async () => [topic("한국은행 금융통화위원회 의사록 공개", { group: "news" })]] };
    const list = await loadTopics(deps, { calls: 0, reasons: {}, detail: {} }, true);
    expect(prompts.some((p) => p === holdingPrompt(NOW))).toBe(true);
    expect(list.filter((t) => t.fact.includes("의사록"))).toHaveLength(1);
    expect(list.find((t) => t.kind === "종목")).toMatchObject({ memo: "제지 회사, 새 공장 가동" });
    expect(interestPrompt(NOW)).toContain("순매수·거래 상위 종목·ETF, 실적·공시가 나온 국내외 기업");
  });
  it("같은 소식은 한 회차에 한 번, 종목·기업 주제를 두 번에 한 번 이상", () => {
    expect(sameSubject("한은 금통위가 회의록을 공개했어요", "한국은행 금융통화위원회 의사록이 나왔어요")).toBe(true);
    expect(sameSubject("NAVER가 3분기 실적을 냈어요", "카카오가 3분기 실적을 냈어요")).toBe(false);
    const all = [topic("환율 창구가 바뀌었어요"), topic("제지 회사가 공장을 열었어요", { kind: "종목" })];
    expect(pickTopic(all, [], [], undefined, () => 0)!.kind).toBe("종목");
    expect(pickTopic(all, [], [], all[1], () => 0, ["제지 회사가 새 공장을 돌렸어요"])!.fact).toContain("환율");
  });
  it("동향 줄을 되풀이한 본문은 폐기(QA 재확인 19의 2·5번 꼴)", () => {
    const fact = "미국 연준 의사록을 공개했어요";
    expect(echoes("미국 연준 의사록이 공개되었어요. 바다 건너 소식을 살펴봤어요.", fact)).toBe(true);
    expect(echoes("증시 전문인들이 인공지능 관련 키워드를 언급했어요. 흐름을 봤어요.", "증시 전문인들이 인공지능 관련 키워드를 언급했어요")).toBe(true);
    expect(echoes("연준 의사록까지 챙겨 읽은 건 처음이에요. 생각보다 어려웠어요.", fact)).toBe(false);
    expect(code("미국 연준 의사록이 공개되었어요. 바다 건너 일을 살펴봤어요.", {}, ctx({ topic: topic(fact, { region: "global" }) }))).toBe("echo");
  });
  it("'네요'는 한 글에 1번, 그 밖의 말버릇은 폐기하지 않고 입력으로만 알린다", () => {
    expect(code("환율이 궁금하네요. 계좌를 열었네요.")).toBe("ending");
    const two = ["자꾸 보게 되네요. 그래요.", "또 찾게 되네요. 그래요."];
    expect(code("환율을 들여다보게 되네요. 궁금했어요.", {}, ctx({ recent: two }))).toBe("ok");
    expect(speechOf(two)).toMatchObject({ 어미: { 네요: 2 }, 피할표현: expect.arrayContaining(["~게 되네요", "~네요"]) });
  });
  it("해요체가 아닌 문장이 섞이면 폐기(반말·합니다체, 물음 포함)", () => {
    expect(code("메모장을 펼쳤어. 마음이 조급해졌지.")).toBe("tone");
    expect(code("과세 방식을 찬찬히 봤어요. 다시 확인하게 됩니다.")).toBe("tone");
    expect(code("환율이 궁금했어요. 계좌를 열었어요.", { question: "판단이 궁금해?" })).toBe("tone");
    expect(code("환율이 궁금했죠. 계좌를 열었어요!")).toBe("ok");
  });
  it("해외 상장 종목에는 'ISA·연금' 낱말이 없어도 절세 계좌 구조를 붙이지 않는다", () => {
    const holdings = [{ key: "JEPI", name: "JEPI", pct: 25 }, { key: "069500", name: "KODEX 200", pct: 40 }];
    const c = ctx({ holdings, taxes: [] });
    expect(code("환율이 궁금했어요. JEPI는 계좌 안에서 분배금이 남는 동안 세금을 미뤄두더라고요.", {}, c)).toBe("acct");
    expect(code("JEPI를 가지고 있어요. 환율이 궁금했어요.", { question: "과세가 이연되는 계좌에서 오래 굴리면 어떨까요?" }, c)).toBe("acct");
    expect(code("JEPI는 ISA에 못 담아요. 환율이 궁금했어요.", {}, c)).toBe("ok");
    expect(code("KODEX 200은 연금저축에서 모으고 있어요. 환율이 궁금했어요.", {}, c)).not.toBe("acct");
    const { input } = buildWriterInput({ persona: "gaon", holdings, months: 12, monthsText: "1년", taxes: [], recent: [] });
    expect(input.보유배경.map((h) => [h.상장, h.담을수있는계좌])).toEqual([["해외 상장", ["일반 계좌"]], ["국내 상장", ["일반 계좌", "ISA", "연금저축", "IRP"]]]);
    expect(pickTaxFacts([], () => 0, holdings.slice(0, 1)).some((t) => /^(ISA|PEN|ACC)-/.test(t.id))).toBe(false);
  });
  it("연간 금액은 '연'·'1년'과 함께", () => {
    expect(code("연금으로 1,500만 원 이하면 고를 수 있대요. 이제 알았어요.", { tax: ["PEN-3"] }, ctx({ taxes: taxOf("PEN-3") }))).toBe("period");
    expect(code("연금으로 연 1,500만 원 이하면 고를 수 있대요. 이제 알았어요.", { tax: ["PEN-3"] }, ctx({ taxes: taxOf("PEN-3") }))).toBe("ok");
  });
  it("종목 이름이 든 소식은 코드가 종목 주제로 분류하고, 가진 종목 소식을 먼저 준다", () => {
    expect(companyKind("삼성전자, 새 공장 가동")).toBe("종목");
    expect(companyKind("엔비디아가 새 제품을 냈어요")).toBe("해외기업");
    expect(holdingPrompt(NOW)).toContain("삼성전자");
    const all = [topic("카카오가 새 서비스를 냈어요", { kind: "종목" }), topic("NAVER가 공시를 냈어요", { kind: "종목" })];
    expect(pickTopic(all, [], [], undefined, () => 0, [], ["NAVER"])!.fact).toContain("NAVER");
  });
  it("동향 요약에 주어 조사가 없으면 버리고, 프롬프트에는 동향 문장 대신 키워드·메모를 준다", () => {
    const raw = [topic("연준 의사록 공개"), topic("연준 의사록 공개 소식")];
    const got = applySummaries(raw, [{ 번호: 0, 요약: "미국 연준 의사록을 공개했어요" }, { 번호: 1, 요약: "미국 연준이 의사록을 공개했어요", 메모: "연준 의사록 공개" }]);
    expect(got.map((t) => t.fact)).toEqual(["미국 연준이 의사록을 공개했어요"]);
    const { input } = buildWriterInput({ persona: "daon", holdings: HOLD, months: 12, monthsText: "1년", topic: got[0], taxes: [], recent: [] });
    expect(input.오늘주제!.메모).toBe("연준 의사록 공개");
    expect(JSON.stringify(input)).not.toContain(got[0].fact);
  });
  it("판정이 하나라도 거짓이면 게시하지 않는다", async () => {
    const st = memStorage();
    const budget: Budget = { calls: 0, reasons: {}, detail: {} };
    const draft = (async (k: string, i: unknown) => (k === "postjudge" ? { 판정: [{ 번호: 0, 조언없음: true, 사실일치: false, 보유일치: true, 새로움: true, 자연: true }] } : okVoice(i))) as never;
    expect(await runInvestorPosts({ st, ns: "pv", draft, reserve: async () => true, sources: [topicSource], ops, now: () => NOW }, NOW + 60_000, budget, { ignoreBusinessDay: true })).toBe(0);
    expect(budget.reasons?.["voice.judge"]).toBeGreaterThan(0);
  });
});
