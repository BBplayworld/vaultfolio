// 5.280 — AI 정기 글: 문장 틀 없이 모델이 쓰고, 재료(소식·관심사·보유·절세 사실)와 안전·사실 검사만 코드가 맡는다
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { loadTopics, runInvestorPosts, type Budget } from "../ai";
import { readSnapshot } from "../store";
import { TAX_FACTS } from "../tax-facts";
import { checkTopicText, interestPrompt, pickInterest, pickTopics, policyTopics, type Topic } from "../topics";
import { buildWriterInput, buildWriterPrompt, checkPost, numbersOf, type WriteContext } from "../writer";
import type { Article } from "../issues";
import { memStorage, okVoice } from "./helpers";

const NOW = Date.parse("2026-12-30T03:00:00Z"); // 수 KST 12:00
const ops = { hidden: new Set<string>(), restored: new Set<string>() };
const topic = (fact: string, o: Partial<Topic> = {}): Topic => ({ fact, src: "example.com", date: "2026-12-30", region: "kr", group: "interest", ...o });
const HOLD = [{ key: "360750", name: "TIGER 미국S&P500", pct: 40 }, { key: "005930", name: "삼성전자", pct: 35 }, { key: "NVDA", name: "엔비디아", pct: 25 }];
const taxOf = (...ids: string[]) => TAX_FACTS.filter((t) => ids.includes(t.id));
const ctx = (o: Partial<WriteContext> = {}): WriteContext => ({ persona: "gaon", holdings: HOLD, months: 24, topics: { K1: topic("개인 투자자, 조선 업종으로 거래 몰려") }, taxes: taxOf("ISA-2", "PEN-1", "ETF-2", "FIN-1", "NHI-2"), recent: [], ...o });
const cand = (text: string, o: { question?: string; topics?: string[]; tax?: string[] } = {}) => ({ text, question: o.question ?? "다들 어떻게 보세요?", topics: o.topics ?? [], tax: o.tax ?? [] });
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
    await runInvestorPosts({ st, ns: "pv", reserve: async () => true, ops, now: () => NOW, draft: (async (k: string, i: unknown) => { const v = okVoice(i); if (k === "voice") out.push(`${v.candidates[0].text}|${v.candidates[0].question}`); return v; }) as never }, NOW + 60_000, { calls: 0 }, { ignoreBusinessDay: true });
    const posts = (await readSnapshot(st, "pv")).posts;
    expect(posts).toHaveLength(2);
    for (const p of posts) expect(out).toContain(`${p.ai!.voice!.text}|${p.ai!.question}`);
  });
});

describe("사실 팩", () => {
  it("불확실·미확인 항목은 없고, 2차는 숫자가 없고, 항목마다 ID·연도·https 출처", () => {
    const ids = TAX_FACTS.map((t) => t.id);
    for (const x of ["ISA-5", "ISA-6", "FIN-2", "CG-4", "DIV-3", "NHI-5"]) expect(ids).not.toContain(x);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of TAX_FACTS) {
      expect(t.url).toMatch(/^https:\/\//);
      expect(t.year).toBeGreaterThanOrEqual(2026);
      if (t.grade === "2nd") expect(numbersOf(t.text), t.id).toEqual([]);
    }
  });
  it("모든 사실 문장은 그대로 인용해도 검사를 통과한다", () => {
    for (const t of TAX_FACTS) {
      const r = checkPost(cand(`${t.text} 저는 이 부분을 다시 읽어 봤어요.`, { tax: [t.id] }), ctx({ taxes: [t] }));
      expect(r.ok ? "ok" : `${r.code}:${r.hit}`, t.id).toBe("ok");
    }
  });
  it("팩에 있는 확인 숫자는 통과, 팩 밖·인용하지 않은·2차 사실의 세금 숫자는 차단", () => {
    const tail = " 저는 삼성전자를 담고 있어요.";
    expect(code(`연금저축은 연 600만 원까지 세액공제 대상이라던데요.${tail}`, { tax: ["PEN-1"] })).toBe("ok");
    expect(code(`연금저축은 연 700만 원까지 세액공제 대상이라던데요.${tail}`, { tax: ["PEN-1"] })).toBe("taxnum");
    expect(code(`연금저축은 연 600만 원까지 세액공제 대상이라던데요.${tail}`)).toBe("taxnum");
    expect(code(`커버드콜 분배금은 30%가 과세에서 빠진대요.${tail}`, { tax: ["ETF-2"] })).toBe("taxnum");
    expect(code(`배당소득세가 15.4%라서 생각이 많아요.${tail}`)).toBe("taxnum");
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
  it("소식에만 나온 종목은 가진 것처럼 말하면 폐기, 안 가졌다고 하면 통과", () => {
    const c = ctx({ topics: { K1: topic("NAVER, 새 서비스 공개") } });
    expect(code("NAVER 소식을 읽었어요. 저는 안 담고 있어서 지켜만 봤어요.", { topics: ["K1"] }, c)).toBe("ok");
    expect(code("NAVER 소식을 읽었어요. 저도 NAVER를 담고 있어요.", { topics: ["K1"] }, c)).toBe("holding");
  });
  it("'순매수'는 소식의 사실이라 통과, 매수 권유는 폐기", () => {
    const c = ctx({ topics: { K1: topic("개인 순매수, 해운 업종에 몰려") } });
    expect(code("개인 순매수가 해운 쪽에 몰렸다는 소식을 읽었어요. 저는 삼성전자를 담고 있어요.", { topics: ["K1"] }, c)).toBe("ok");
    expect(code("다들 지금 매수하세요. 저는 삼성전자를 담고 있어요.")).not.toBe("ok");
  });
  it("본문이 다루지 않은 소식은 적었어도 동향 줄에서 뺀다", () => {
    const r = checkPost(cand("저는 삼성전자를 담고 있어요. 요즘 생각이 많아요.", { topics: ["K1"] }), ctx());
    expect(r.ok && r.value.topics).toEqual([]);
  });
  it("국내·해외 합계 비중은 통과, 길이·물음 형식·최근 글 중복은 폐기", () => {
    expect(code("제 구성은 해외 쪽이 65%예요. 환율 이야기가 남 일 같지 않았어요.")).toBe("ok");
    expect(code(`${"가나다라 ".repeat(30)}. 저도 그래요.`)).toBe("long");
    expect(code("저는 삼성전자를 담고 있어요. 요즘 생각이 많아요.", { question: "궁금해요" })).toBe("schema");
    const prev = "조선 쪽 거래가 많았다는 얘기를 봤어요. 저는 지수로만 따라가고 있거든요.";
    expect(code(prev, {}, ctx({ recent: [prev] }))).toBe("same");
  });
});

describe("재료 — 한국 투자자 관심사·거시 소식", () => {
  const art = (title: string, date: string | null = "2026-12-30", host = "news.example"): Article => ({ title, desc: "", date, host });
  it("출처·날짜가 없거나 낡은 기사는 관심사에서 뺀다", () => {
    const got = pickInterest([art("화장품 업종으로 개인 거래 몰려"), art("날짜 없는 소식이에요", null), art("지난달 소식이에요", "2026-11-01"), art("출처 없는 소식이에요", "2026-12-30", ""), null], NOW);
    expect(got.map((t) => t.fact)).toEqual(["화장품 업종으로 개인 거래 몰려"]);
    expect(got[0]).toMatchObject({ src: "news.example", date: "2026-12-30" });
  });
  it("업종 목록 없이 어떤 업종이든 들어가고, 예측·추천 제목은 뺀다", () => {
    for (const t of ["해운 업종 거래대금 늘어", "제지 회사 새 공장 가동", "양식 수산 ETF 신규 상장"]) expect(checkTopicText(t), t).toBe(true);
    for (const t of ["해운주 지금 담아야 할 유망 종목", "제지주 목표가 올려", "수산주 급등"]) expect(checkTopicText(t), t).toBe(false);
    expect(interestPrompt(NOW)).not.toMatch(/반도체|2차전지|조선|방산/);
  });
  it("국내·해외가 섞여 들어가고, 쓴 주제는 빼고, 최근 글과 겹치는 주제는 뒤로 간다", () => {
    const all = [topic("해운 거래 늘어"), topic("제지 공장 가동"), topic("수산 ETF 상장"), topic("게임 신작 출시"), topic("가구 수출 계약"), topic("연준 의사록 공개", { region: "global", group: "news", src: "미국 연준" })];
    const got = pickTopics(all, new Set(["2026-12-30|제지 공장 가동"]), ["해운 거래 이야기를 했어요"], () => 0);
    const list = [...got.interest, ...got.news];
    expect(new Set(list.map((t) => t.region))).toEqual(new Set(["kr", "global"]));
    expect(list.map((t) => t.fact)).not.toContain("제지 공장 가동");
    expect(got.interest.map((t) => t.fact)).not.toContain("해운 거래 늘어");
  });
  it("프롬프트 입력에 한국투자자관심·거시소식이 따로 담기고 출처가 붙는다", () => {
    const { input } = buildWriterInput({ persona: "gaon", holdings: HOLD, months: 24, monthsText: "2년", interest: [topic("해운 거래 늘어")], news: [topic("연준 의사록 공개", { region: "global", group: "news", src: "미국 연준" })], taxes: taxOf("PEN-1"), recent: [] });
    expect(input.한국투자자관심).toEqual([{ 번호: "K1", 사실: "해운 거래 늘어", 출처: "example.com", 날짜: "2026-12-30" }]);
    expect(input.거시소식[0]).toMatchObject({ 번호: "M1", 구분: "해외", 출처: "미국 연준" });
    expect(input.절세사실).toEqual([{ id: "PEN-1", 숫자인용: "가능", 문장: TAX_FACTS.find((t) => t.id === "PEN-1")!.text }]);
    expect(buildWriterPrompt(input)).toContain("해운 거래 늘어");
    expect(JSON.stringify(input)).not.toMatch(/ticker|quantity|avgPrice|pct5/);
  });
  it("수집 실패면 pv 로그를 남기고 거시 소식·보유만으로 쓴다", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const st = memStorage();
    const budget: Budget = { calls: 0, reasons: {}, detail: {} };
    const deps = { st, ns: "pv" as const, reserve: async () => true, ops, now: () => NOW, draft: (async (_k: string, i: unknown) => okVoice(i)) as never, search: async () => { throw new Error("down"); }, sources: [async () => [topic("정책 발표 안내", { group: "news", src: "정책브리핑" })]] };
    const topics = await loadTopics(deps, budget, true);
    expect(topics.map((t) => t.src)).toEqual(["정책브리핑"]);
    expect(log).toHaveBeenCalledWith("[story] 재료 수집 실패 interest: Error");
    expect(await runInvestorPosts(deps, NOW + 60_000, budget, { ignoreBusinessDay: true })).toBe(2);
    log.mockRestore();
  });
  it("정책브리핑은 투자·절세 관련 최근 제목만", async () => {
    const item = (title: string, d: string) => `<item><title>${title}</title><pubDate>${d}</pubDate></item>`;
    const xml = `<rss><channel>${item("ISA 제도 안내 발표", "Wed, 30 Dec 2026 01:00:00 +0900")}${item("겨울철 도로 제설 대책", "Wed, 30 Dec 2026 01:00:00 +0900")}${item("연금 제도 옛 발표", "Mon, 01 Jun 2026 00:00:00 +0900")}</channel></rss>`;
    expect((await policyTopics(async () => ({ ok: true, text: async () => xml }), NOW)).map((t) => t.fact)).toEqual(["ISA 제도 안내 발표"]);
  });
  it("판정이 하나라도 거짓이면 게시하지 않는다", async () => {
    const st = memStorage();
    const budget: Budget = { calls: 0, reasons: {}, detail: {} };
    const draft = (async (k: string, i: unknown) => (k === "postjudge" ? { 판정: [{ 번호: 0, 조언없음: true, 사실일치: false, 보유일치: true, 새로움: true, 자연: true }] } : okVoice(i))) as never;
    expect(await runInvestorPosts({ st, ns: "pv", draft, reserve: async () => true, ops, now: () => NOW }, NOW + 60_000, budget, { ignoreBusinessDay: true })).toBe(0);
    expect(budget.reasons?.["voice.judge"]).toBeGreaterThan(0);
  });
});
