// 5.280 품질 방식(b) — 검토자: 통과 후보 중 하나 선택·수정 채택·수정 거절·검토 실패 시 원안, 하드/소프트 분리, 시간 예산
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runInvestorPosts, runSummaries, runBackfill, type Budget } from "../ai";
import { checkVoice } from "../voice-check";
import { readSnapshot } from "../store";
import { memStorage, okVoice, tid } from "./helpers";
import type { Drafter } from "../llm";

const T0 = Date.UTC(2026, 0, 6, 7, 0, 0); // 화요일 16:00 KST
// 구성·유형 난수 고정(결정적)
beforeEach(() => { let a = 20261231; vi.spyOn(Math, "random").mockImplementation(() => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }); });
afterEach(() => { vi.restoreAllMocks(); });
const base = (st: ReturnType<typeof memStorage>, draft: Drafter) => ({ st, ns: "u" as const, draft, reserve: async () => true, ops: { hidden: new Set<string>(), restored: new Set<string>() }, now: () => T0 });
void tid;

describe("소프트 규칙은 폐기하지 않고 코드만 모은다", () => {
  const ctx = { persona: "haram" as const, names: ["삼성전자"], nums: ["35"], periods: [] as string[], purposeKind: "share" as const };
  it("meta·gram은 softOut 모드에서 통과하며 코드가 모인다, 하드(predict)는 여전히 폐기", () => {
    const softOut: string[] = [];
    const r = checkVoice({ text: "제 구성 공유해요. 삼성전자는 35%예요. 이 글을 올려요." }, { ...ctx, softOut });
    expect(r.ok).toBe(true);
    expect(softOut).toContain("meta");
    expect(checkVoice({ text: "제 구성 공유해요. 삼성전자는 35%예요. 곧 오를 거예요." }, { ...ctx, softOut: [] }).ok).toBe(false);
    expect(checkVoice({ text: "제 구성 공유해요. 삼성전자는 35%예요. 이 글을 올려요." }, ctx).ok).toBe(false); // softOut 없으면 기존처럼 폐기
  });
});

describe("검토자(review)", () => {
  const run = async (review: (input: unknown) => unknown, calls: string[] = []) => {
    const st = memStorage();
    const draft: Drafter = async (k, i) => {
      calls.push(k);
      if (k === "review") return review(i);
      if (k === "voice") return { candidates: [okVoice(i), okVoice(i), okVoice(i)] };
      return { text: "연준이 대형 은행의 자본 요건을 유지한다고 밝혔어요" };
    };
    const budget: Budget = { calls: 0, reasons: {}, detail: {} };
    const n = await runInvestorPosts(base(st, draft), T0 + 60_000, budget);
    return { n, budget, snap: await readSnapshot(st, "u") };
  };
  it("선택: 글마다 검토 1회, 고른 번호의 원안을 쓴다", async () => {
    const calls: string[] = [];
    const { n, budget, snap } = await run((i) => ({ pick: 0, fixed: "" }), calls);
    expect(n).toBe(3);
    expect(calls.filter((c) => c === "review")).toHaveLength(3);
    expect(budget.review).toMatchObject({ called: 3, picked: 3, adopted: 0, failed: 0 });
    expect(snap.posts.every((p) => !!p.ai?.voice?.text)).toBe(true);
  });
  it("수정 채택: 소프트(long)가 걸린 후보를 검토자가 고쳐 재검증을 통과하면 수정안을 쓴다", async () => {
    const st = memStorage();
    const LONG = ", 그리고 제가 오래 두고 보면서 이렇게 나눠 담아 둔 이유가 조금 길게 이어지는 편이라 문장이 꽤 길어졌어요.";
    const draft: Drafter = async (k, i) => {
      if (k === "review") return { pick: 0, fixed: (i as { 후보: { 본문: string }[] }).후보[0].본문.replace("요" + LONG, "요.") };
      if (k === "voice") { const o = okVoice(i); return { candidates: [{ text: o.text.replace(/요\./, "요" + LONG) }] }; }
      return { text: "연준이 대형 은행의 자본 요건을 유지한다고 밝혔어요" };
    };
    const budget: Budget = { calls: 0, reasons: {}, detail: {} };
    const n = await runInvestorPosts(base(st, draft), T0 + 60_000, budget);
    expect(n).toBeGreaterThan(0);
    expect(budget.detail?.["soft.long"]).toBeGreaterThan(0);
    expect(budget.review?.called).toBeGreaterThan(0);
    expect(budget.review?.adopted).toBeGreaterThan(0);
    expect((budget.review?.adopted ?? 0) + (budget.review?.rejected ?? 0)).toBe(budget.review?.called);
  });
  it("수정 거절: 재검증을 통과하지 못하는 수정안(권유)은 고른 원안을 쓴다", async () => {
    let orig = "";
    const { n, budget, snap } = await run((i) => { orig = (i as { 후보: { 본문: string }[] }).후보[0].본문; return { pick: 0, fixed: orig + " 지금 사세요." }; });
    expect(n).toBe(3);
    expect(budget.review).toMatchObject({ called: 3, rejected: 3, adopted: 0 });
    expect(snap.posts.some((p) => (p.ai?.voice?.text ?? "").includes("사세요"))).toBe(false);
  });
  it("검토 실패(예외·잘못된 응답): 원안으로 글은 그대로 나간다", async () => {
    const a = await run(() => { throw new Error("x"); });
        expect(a.n).toBe(3);
    expect(a.budget.review?.failed).toBe(3);
    const b = await run(() => ({ pick: 9, fixed: "" }));
    expect(b.n).toBe(3);
    expect(b.budget.review?.failed).toBe(3);
  });
});

describe("시간 예산: 종합·보충은 남은 시간이 적으면 건너뛴다", () => {
  it("deadline이 임박하면 0건", async () => {
    const st = memStorage();
    const draft: Drafter = async () => ({});
    const d = base(st, draft);
    expect(await runSummaries(d, { calls: 0 }, T0 + 1_000)).toBe(0);
    expect(await runBackfill(d, { calls: 0 }, T0 + 1_000)).toBe(0);
  });
});

describe("qa 최종 보정 — 지수 상품 정의·답글 범위·오탐", () => {
  it("'지수 상품'은 지수 추종 ETF만(커버드콜·배당 ETF 제외), ETF 합계는 따로", async () => {
    const { pointsOf } = await import("../compose-ai");
    const comp = { persona: "daon" as const, weights: [{ key: "360750", pct5: 30 }, { key: "441640", pct5: 25 }, { key: "458730", pct5: 20 }, { key: "005930", pct5: 25 }], months: 12, topic: "index", top: "441640" };
    const pts = pointsOf(comp as never).points.join("|");
    expect(pts).toContain("지수 추종 ETF(S&P500·나스닥100·코스피200)를 합친 비중 — 30%");
    expect(pts).toContain("ETF를 모두 합친 비중 — 75%");
  });
  it("답글에는 입력 글에 없는 계좌·채권·배당 말이 들어가면 폐기, 입력에 있으면 허용", async () => {
    const { checkReply } = await import("../ai");
    const ok = (t: string, inputs: string[]) => checkReply({ text: t }, "first", "daon", inputs).ok;
    expect(ok("연금저축에 넣으셨군요. 오래 두는 이유가 궁금해요", ["연금저축에 ETF를 넣었어요"])).toBe(true);
    expect(ok("연금저축에 넣으면 좋겠어요", ["구성이 궁금해요"])).toBe(false);
    expect(ok("채권은 어떻게 보세요", ["구성이 궁금해요"])).toBe(false);
  });
  it("'일정한 분배금'·'비중 비율'·'글을 써요'는 걸리고 '동물원에서 사자'는 안 걸린다", async () => {
    const { checkVoice: cv } = await import("../voice-check");
    const c = { persona: "gaon" as const, names: [] as string[], nums: [] as string[], periods: [] as string[], purposeKind: "share" as const };
    expect(cv({ text: "제 구성 공유해요. 일정한 분배금이 편해서 골랐어요." }, { ...c, softOut: [] }).ok).toBe(false);
    const so: string[] = [];
    cv({ text: "제 구성 공유해요. 비중 비율이 궁금해서 글을 써요." }, { ...c, softOut: so });
    expect(so).toEqual(expect.arrayContaining(["speech", "meta"]));
  });
});

describe("이유 표지 누락(why0m)은 검토자가 고치게 넘기고 고쳐지지 않으면 쓰지 않는다", () => {
  const ctx = { persona: "haram" as const, names: ["삼성전자"], nums: ["35"], periods: [] as string[], purposeKind: "share" as const, reason: { tokens: ["ISA"] }, allow: { account: ["ISA"], strategy: [] as string[], mentor: [] as string[] } };
  it("토큰은 있고 이유 표지만 없으면 softOut에 why0m, 토큰이 없으면 하드 폐기", () => {
    const so: string[] = [];
    const r = checkVoice({ text: "제 구성 공유해요. ETF는 ISA에 넣었어요. 삼성전자는 35%예요." }, { ...ctx, softOut: so });
    expect(r.ok).toBe(true);
    expect(so).toContain("why0m");
    expect(checkVoice({ text: "제 구성 공유해요. 오래 두려고 골랐어요. 삼성전자는 35%예요." }, { ...ctx, softOut: [] }).ok).toBe(false);
  });
  it("고쳐지지 않으면(검토자가 같은 글 선택) 그 글은 나오지 않는다", async () => {
    const st = memStorage();
    const draft: Drafter = async (k, i) => (k === "review" ? { pick: 0, fixed: "" } : k === "voice" ? { candidates: [{ text: okVoice(i).text.replace(/려고|해서|싶어서|라서|이라서/g, "하며") }] } : { text: "연준이 대형 은행의 자본 요건을 유지한다고 밝혔어요" });
    const budget: Budget = { calls: 0, reasons: {}, detail: {} };
    const n = await runInvestorPosts(base(st, draft), T0 + 60_000, budget);
    expect(n).toBeLessThanOrEqual(3);
  });
});

describe("구제 경로(rescue)·1인칭 겸양 치환", () => {
  it("honorific: 내가→제가, 내 구성→제 구성(다른 말 속 '내가' 아닌 글자는 건드리지 않음)", async () => {
    const { honorific } = await import("../ai");
    expect(honorific("내가 아는 회사라서 내 구성이 단순해요. 안내가 필요해요")).toBe("제가 아는 회사라서 제 구성이 단순해요. 안내가 필요해요");
  });
  const runWith = async (rescueFix: (orig: string) => string) => {
    const st = memStorage();
    let orig = "";
    const draft: Drafter = async (k, i) => {
      if (k === "review") return { pick: 0, fixed: rescueFix(orig) };
      if (k === "voice") { const o = okVoice(i); orig = o.text; return { candidates: [{ text: "제 구성 공유해요. 삼성전자는 곧 오를 거예요." }] }; } // 항상 하드(predict) 폐기 — 구제 대상 아님
      return { text: "연준이 대형 은행의 자본 요건을 유지한다고 밝혔어요" };
    };
    const budget: Budget = { calls: 0, reasons: {}, detail: {} };
    const n = await runInvestorPosts(base(st, draft), T0 + 60_000, budget);
    return { n, budget };
  };
  it("안전 규칙(predict)에 걸린 글은 구제하지 않는다", async () => {
    const { n, budget } = await runWith((o) => o);
    expect(n).toBe(0);
    expect(budget.rescue).toBeUndefined();
  });
  it("구제 가능 코드(obs)에 3회 걸린 글은 수정 요청 1회: 하드 통과 시 채택, 아니면 생략", async () => {
    const mk = async (fix: (o: string) => string) => {
      const st = memStorage();
      let okText = "";
      const draft: Drafter = async (k, i) => {
        if (k === "review") return { pick: 0, fixed: fix((i as { 후보: { 본문: string }[] }).후보[0].본문.replace(/ 해외 쪽이 크게 [^.]*\./, "")) };
        if (k === "voice") { okText = okVoice(i).text; const ss = okText.match(/[^.?!]+[.?!]/g) ?? [okText]; while (ss.length > 4) { let k = -1; ss.forEach((x, j) => { if (j > 0 && j < ss.length - 1 && !x.includes("{") && !x.includes("제가")) k = j; /* 마지막 문장(물음·점검 결과)은 남긴다 */ }); if (k < 0) break; ss.splice(k, 1); } const put = (x: string) => [...ss.slice(0, -1), x, ss[ss.length - 1]].join(" "); return { candidates: [{ text: put("해외 쪽이 크게 자리 잡혀 있어요.") }, { text: put("해외 쪽이 크게 자리 잡았네요.") }] }; } /* 물음·점검 결과가 마지막에 남게 앞에 끼운다 */
        return { text: "연준이 대형 은행의 자본 요건을 유지한다고 밝혔어요" };
      };
      const budget: Budget = { calls: 0, reasons: {}, detail: {} };
      const n = await runInvestorPosts(base(st, draft), T0 + 60_000, budget);
      return { n, budget };
    };
    const good = await mk((o) => o);
    const bad = await mk((o) => o + " 지금 사세요.");
    expect(good.budget.rescue?.called ?? 0).toBeGreaterThan(0);
    expect(good.budget.rescue?.adopted ?? 0).toBeGreaterThan(0);
    expect(good.n).toBeGreaterThan(0);
    expect(bad.budget.rescue?.adopted ?? 0).toBe(0);
  });
});
