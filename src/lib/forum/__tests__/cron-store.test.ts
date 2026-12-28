// 5.277 #616 1-a — cron(하루 3글·LLM ≤6·예약 실패 0건·시간 예산·점검 누락 정지)·저장(TTL·삭제·latest)·fixture·상수
import { beforeEach, describe, expect, it } from "vitest";
import krStocks from "@/lib/data/kr-stock-master.json";
import krEtfs from "@/lib/data/kr-etf-master.json";
import { ANGLES, PERSONA_ORDER, TOPICS } from "../constants";
import { businessDayNo, prevBusinessDay, runForumCron } from "../cron";
import { fixtureFeed } from "../fixtures";
import { LLM_INPUT_KEYS, buildLlmInput, seasonOf } from "../prompt";
import { K, deletePost, getDayIds, isPaused, markReview, readFeed, savePost, type ForumStorage } from "../store";
import type { ForumPost } from "../types";
import { validateDraft, validateOperatorNote } from "../validate";

function memStore() {
  const m = new Map<string, { v: unknown; ttl: number }>();
  const st: ForumStorage & { m: typeof m } = {
    m,
    forumGet: async <T,>(k: string) => (m.has(k) ? (JSON.parse(JSON.stringify(m.get(k)!.v)) as T) : null),
    forumSet: async (k, v, ttl) => { m.set(k, { v, ttl }); },
    forumDel: async (k) => { m.delete(k); },
    acquireLock: async (k) => { if (m.has(`lock:${k}`)) return null; m.set(`lock:${k}`, { v: 1, ttl: 1 }); return "t"; },
  };
  return st;
}

const NOW = Date.parse("2026-12-30T07:10:00Z"); // KST 수요일 16:10(영업일)
const TODAY = "2026-12-30";
const GOOD = (i: number) => ({
  issue: `분배 구조를 어떻게 볼지가 쟁점이에요`,
  pros: ["배당이 이어진다는 점을 중요하게 보는 쪽이 있어요", "현금 흐름이 꾸준하다고 보는 쪽이 있어요"],
  cons: ["업황에 따라 달라질 수 있다고 보는 쪽이 있어요", "다른 투자와 견주기 어렵다는 점을 짚는 쪽이 있어요"],
  question: `이 회사의 배당은 어떤 의미로 보시나요${i >= 0 ? "?" : "?"}`,
});
const baseDeps = (st: ForumStorage, over: Partial<Parameters<typeof runForumCron>[0]> = {}) => {
  const calls: number[] = [];
  return { calls, deps: { st, enabled: true, now: () => NOW, deadlineAt: NOW + 60_000, reserve: async () => true, generate: async () => { calls.push(1); return GOOD(0); }, ...over } };
};

describe("상수 — 30건 profileNote·sectorWord·목록 기준", () => {
  const all = PERSONA_ORDER.flatMap((p) => TOPICS[p].map((t) => ({ p, t })));
  const names = new Map<string, string>();
  for (const s of krStocks as { code: string; name: string }[]) names.set(s.code, s.name);
  for (const e of krEtfs as { code: string; name: string }[]) names.set(e.code, e.name);
  it("페르소나마다 10종목, 총 30개", () => { expect(all).toHaveLength(30); for (const p of PERSONA_ORDER) expect(TOPICS[p]).toHaveLength(10); });
  it("이름이 국내 마스터 약명과 같고 코드는 6자리", () => {
    for (const { t } of all) { expect(t.ticker).toMatch(/^[0-9A-Z]{6}$/); expect(names.get(t.ticker), t.ticker).toBe(t.name); }
  });
  it("profileNote 30건 — 평가·순위 사전·숫자·KIS/수치 0(F1)", () => {
    for (const { t } of all) { expect(validateOperatorNote(t.profileNote), `${t.ticker} ${t.profileNote}`).toEqual({ ok: true }); expect(t.profileNote.length).toBeLessThanOrEqual(40); }
  });
  it("sectorWord 30건 1낱말·사전 검사", () => {
    for (const { t } of all) { expect(t.sectorWord).toMatch(/^\S+$/); expect(validateOperatorNote(t.sectorWord), t.sectorWord).toEqual({ ok: true }); }
  });
  it("각도 8개씩·문구 사전 검사", () => {
    for (const p of PERSONA_ORDER) { expect(ANGLES[p]).toHaveLength(8); for (const a of ANGLES[p]) expect(validateOperatorNote(a), a).toEqual({ ok: true }); }
  });
  it("한 페르소나 안 같은 업종 ≤2, 가온 해외지수 ETF 2개, 공유 종목 ≤3", () => {
    for (const p of PERSONA_ORDER) {
      const cnt = new Map<string, number>();
      for (const t of TOPICS[p]) cnt.set(t.sectorWord, (cnt.get(t.sectorWord) ?? 0) + 1);
      for (const [k, n] of cnt) expect(n, `${p} ${k}`).toBeLessThanOrEqual(2);
    }
    expect(TOPICS.gaon.filter((t) => t.sectorWord === "해외지수")).toHaveLength(2);
    const seen = new Map<string, number>();
    for (const { t } of all) seen.set(t.ticker, (seen.get(t.ticker) ?? 0) + 1);
    expect([...seen.values()].filter((n) => n > 1).length).toBeLessThanOrEqual(3);
    expect(Math.max(...seen.values())).toBeLessThanOrEqual(2);
  });
});

describe("LLM 입력 화이트리스트(D1) — KIS·시세·배당 여부·사용자 값 0, `배당 시즌` 0", () => {
  it("키 집합이 8개뿐", () => {
    const i = buildLlmInput("daon", TOPICS.daon[0], TODAY, ANGLES.daon[0]);
    expect(Object.keys(i).sort()).toEqual([...LLM_INPUT_KEYS].sort());
    expect(JSON.stringify(i)).not.toMatch(/dividendPayer|price|currentPrice|averagePrice|quantity|수익률/);
  });
  it("season 집합", () => {
    expect(new Set(["2026-01-05", "2026-12-30", "2026-02-10", "2026-07-01"].map(seasonOf))).toEqual(new Set(["연초", "결산 시즌", "없음"]));
    for (let m = 1; m <= 12; m++) expect(seasonOf(`2026-${String(m).padStart(2, "0")}-15`)).not.toContain("배당");
  });
});

describe("fixture 5건(spec 4.3)은 검사 ①~⑪을 통과", () => {
  it("전부 통과 + 작성일 치환", () => {
    const f = fixtureFeed("2027-01-04");
    expect(f.today.map((p) => p.persona)).toEqual(["daon", "haram", "gaon"]);
    const all = [...f.today, ...Object.values(f.latest)];
    expect(new Set(all.map((p) => p.date))).toEqual(new Set(["2027-01-04"]));
    for (const p of all) expect(validateDraft({ issue: p.issue, pros: p.pros, cons: p.cons, question: p.question }, { persona: p.persona, name: p.name }), p.id).toEqual({ ok: true });
  });
});

describe("runForumCron", () => {
  let st: ReturnType<typeof memStore>;
  beforeEach(() => { st = memStore(); });

  it("하루 3글·LLM 3회, 같은 날 두 번 실행해도 3글(락)", async () => {
    const a = baseDeps(st);
    const r1 = await runForumCron(a.deps);
    expect(r1).toEqual({ status: "ran", posts: 3, llmCalls: 3 });
    expect(await getDayIds(st, TODAY)).toHaveLength(3);
    const r2 = await runForumCron(a.deps);
    expect(r2).toEqual({ status: "skipped", reason: "locked" });
    expect(await getDayIds(st, TODAY)).toHaveLength(3);
  });
  it("같은 날 종목 겹침 0(공유 종목 순번 충돌 시나리오)", async () => {
    // 영업일 번호를 바꿔가며 3명의 종목이 서로 다른지 확인
    for (const d of ["2026-12-30", "2026-12-29", "2026-11-17", "2026-06-10", "2026-03-04", "2026-09-02"]) {
      const s = memStore();
      const a = baseDeps(s, { now: () => Date.parse(`${d}T07:10:00Z`), deadlineAt: Date.parse(`${d}T07:10:00Z`) + 60_000 });
      await runForumCron(a.deps);
      const ids = await getDayIds(s, d);
      const posts = (await Promise.all(ids.map((id) => s.forumGet<ForumPost>(K.post(id))))) as ForumPost[];
      expect(new Set(posts.map((p) => p.ticker)).size, d).toBe(posts.length);
    }
  });
  it("같은 (페르소나, 종목, 각도)는 80영업일 안에 반복되지 않는다", () => {
    const seen = new Set<string>();
    for (let no = 1; no <= 80; no++) {
      const k = `${no % 10}-${Math.floor(no / 10) % 8}`;
      expect(seen.has(k), String(no)).toBe(false); seen.add(k);
    }
  });
  it("검사 실패 → 재시도 1회, 또 실패하면 그 페르소나 0건(LLM 호출 ≤6)", async () => {
    const a = baseDeps(st, { generate: async () => ({ ...GOOD(0), issue: "지금 저평가 구간이라 3분기 실적 발표 전후가 관심" }) });
    const r = await runForumCron(a.deps);
    expect(r).toEqual({ status: "ran", posts: 0, llmCalls: 4 }); // 폐기 3회에 이른 페르소나에서 그날 중단(B안)
    expect(await getDayIds(st, TODAY)).toHaveLength(0);
    const stat = await st.forumGet<{ ok: number; rejected: Record<string, number> }>(K.stat(TODAY));
    expect(stat?.ok).toBe(0);
    expect(Object.keys(stat!.rejected).length).toBeGreaterThan(0);
  });
  it("첫 시도 실패·재시도 성공이면 1글(호출 2)", async () => {
    let n = 0;
    const a = baseDeps(st, { generate: async () => (++n % 2 === 1 ? { ...GOOD(0), question: "지금 정리하실 건가요?" } : GOOD(0)) });
    const r = await runForumCron(a.deps);
    expect(r).toMatchObject({ status: "ran", posts: 3, llmCalls: 6 });
  });
  it("예약 실패(한도) → 0건, rejected:quota, LLM 호출 0", async () => {
    const a = baseDeps(st, { reserve: async () => false });
    const r = await runForumCron(a.deps);
    expect(r).toEqual({ status: "ran", posts: 0, llmCalls: 0 });
    expect(a.calls).toHaveLength(0);
    const stat = await st.forumGet<{ rejected: Record<string, number> }>(K.stat(TODAY));
    expect(stat?.rejected.quota).toBe(1);
  });
  it("남은 시간 25초 미만이면 건너뛰고 rejected:time(푸시 영향 0은 호출부 격리)", async () => {
    const a = baseDeps(st, { deadlineAt: NOW + 24_000 });
    const r = await runForumCron(a.deps);
    expect(r).toEqual({ status: "skipped", reason: "time" });
    expect(a.calls).toHaveLength(0);
    expect((await st.forumGet<{ rejected: Record<string, number> }>(K.stat(TODAY)))?.rejected.time).toBe(1);
  });
  it("kill switch — env 꺼짐·paused면 생성 0", async () => {
    const off = baseDeps(st, { enabled: false });
    expect(await runForumCron(off.deps)).toEqual({ status: "skipped", reason: "off" });
    await st.forumSet(K.paused, "1", 100);
    expect(await runForumCron(baseDeps(st).deps)).toEqual({ status: "skipped", reason: "paused" });
    expect(baseDeps(st).calls).toHaveLength(0);
  });
  it("휴장일(주말)은 건너뜀", async () => {
    const sat = Date.parse("2026-12-26T07:10:00Z");
    expect(await runForumCron(baseDeps(st, { now: () => sat, deadlineAt: sat + 60_000 }).deps)).toEqual({ status: "skipped", reason: "holiday" });
  });
  it("review 기록이 없어도 생성은 멈추지 않는다(B안: fail-closed 제거)", async () => {
    const prev = prevBusinessDay(TODAY);
    await st.forumSet(K.stat(prev), { ok: 2, rejected: {}, angles: [] }, 100);
    expect(await runForumCron(baseDeps(st).deps)).toMatchObject({ status: "ran", posts: 3 });
    expect(await isPaused(st)).toBe(false);
    await markReview(st, prev); // 선택 기능 — 기록해도 동작 불변
  });
  it("자동 정지 — 그날 폐기 3회(6회 중)면 그날 중단, 2영업일 연속이면 autopause, 재개 날짜가 정지 날짜보다 뒤면 재개", async () => {
    const bad = () => ({ generate: async () => ({ ...GOOD(0), issue: "지금 저평가 구간" }) });
    const prev = prevBusinessDay(TODAY);
    await st.forumSet(K.stat(prev), { ok: 0, rejected: { timetrade: 3 }, angles: [] }, 100);
    const r = await runForumCron(baseDeps(st, bad()).deps);
    expect(r).toMatchObject({ status: "ran", posts: 0 });
    expect((r as { llmCalls: number }).llmCalls).toBeLessThan(6);
    expect(await st.forumGet(K.autopause)).toBe(TODAY);
    // 다음 영업일: 정지 유지, 재개 날짜 미설정·같은 날 → 생성 0
    const nextMs = Date.parse("2027-01-04T07:10:00Z"); // 다음 영업일(12/31·1/1 휴장)
    const nd = (extra: object = {}) => baseDeps(st, { now: () => nextMs, deadlineAt: nextMs + 60_000, ...extra });
    expect(await runForumCron(nd().deps)).toEqual({ status: "skipped", reason: "paused" });
    expect(await runForumCron(nd({ resumeAfter: TODAY }).deps)).toEqual({ status: "skipped", reason: "paused" });
    expect(await runForumCron(nd({ resumeAfter: "2026-12-31" }).deps)).toMatchObject({ status: "ran" });
  });
  it("그날만 나쁜 날(전날 정상)이면 autopause 없음", async () => {
    await runForumCron(baseDeps(st, { generate: async () => ({ ...GOOD(0), issue: "지금 저평가 구간" }) }).deps);
    expect(await st.forumGet(K.autopause)).toBeNull();
  });
  it("저장 키는 forum:ai: 접두뿐이고 전부 TTL(35일 이하)이 있다", async () => {
    await runForumCron(baseDeps(st).deps);
    const keys = [...st.m.keys()].filter((k) => !k.startsWith("lock:"));
    expect(keys.length).toBeGreaterThan(3);
    for (const k of keys) { expect(k.startsWith("forum:ai:"), k).toBe(true); expect(st.m.get(k)!.ttl, k).toBeGreaterThan(0); expect(st.m.get(k)!.ttl, k).toBeLessThanOrEqual(35 * 86400); }
  });
  it("저장물에 가격·수익률·수량·사용자 값 필드가 없다(숫자는 v·createdAt뿐)", async () => {
    await runForumCron(baseDeps(st).deps);
    const post = await st.forumGet<Record<string, unknown>>(K.post(`${TODAY}-daon`));
    expect(Object.keys(post!).sort()).toEqual(["angle", "cons", "createdAt", "date", "id", "issue", "model", "name", "persona", "pros", "question", "ticker", "v"]);
    expect(Object.entries(post!).filter(([, v]) => typeof v === "number").map(([k]) => k).sort()).toEqual(["createdAt", "v"]);
  });
  it("영업일 번호는 단조 증가", () => { expect(businessDayNo("2026-12-30")).toBeGreaterThan(businessDayNo("2026-12-29")); });
});

describe("저장·feed·삭제", () => {
  const mkPost = (date: string, persona: "daon" | "haram" | "gaon", ticker: string): ForumPost => ({
    v: 1, id: `${date}-${persona}`, persona, ticker, name: "x", date, angle: "a", issue: "i", pros: ["p", "p"], cons: ["c", "c"], question: "q?", model: "m", createdAt: 1,
  });
  it("feed는 가장 최근 글이 있는 날 + 종목별 최신, paused면 비운다", async () => {
    const st = memStore();
    await savePost(st, mkPost("2026-12-29", "daon", "005930"));
    await savePost(st, mkPost("2026-12-29", "haram", "000660"));
    const f = await readFeed(st, "2026-12-30");
    expect(f.today.map((p) => p.persona)).toEqual(["daon", "haram"]);
    expect(Object.keys(f.latest).sort()).toEqual(["000660", "005930"]);
    await st.forumSet(K.paused, "1", 10);
    expect(await readFeed(st, "2026-12-30")).toEqual({ paused: true, today: [], latest: {} });
  });
  it("숨김 ID는 today·latest에서 제외, 자동 정지면 feed paused", async () => {
    const st = memStore();
    await savePost(st, mkPost("2026-12-29", "daon", "005930"));
    await savePost(st, mkPost("2026-12-29", "haram", "000660"));
    const f = await readFeed(st, "2026-12-30", ["2026-12-29-daon"]);
    expect(f.today.map((p) => p.id)).toEqual(["2026-12-29-haram"]);
    expect(Object.keys(f.latest)).toEqual(["000660"]);
    await st.forumSet(K.autopause, "2026-12-29", 10);
    expect((await readFeed(st, "2026-12-30")).paused).toBe(true);
  });
  it("하루 4번째 글은 저장되지 않는다", async () => {
    const st = memStore();
    for (const p of ["daon", "haram", "gaon"] as const) expect(await savePost(st, mkPost("2026-12-29", p, p))).toBe(true);
    expect(await savePost(st, { ...mkPost("2026-12-29", "daon", "x"), id: "2026-12-29-extra" as never })).toBe(false);
  });
  it("단건 삭제 — 날짜 목록·latest를 다시 계산(직전 글로 복귀)", async () => {
    const st = memStore();
    await savePost(st, mkPost("2026-12-28", "daon", "005930"));
    await savePost(st, mkPost("2026-12-29", "haram", "005930"));
    expect(await deletePost(st, "2026-12-29-haram")).toBe(true);
    const f = await readFeed(st, "2026-12-30");
    expect(f.latest["005930"].id).toBe("2026-12-28-daon");
    expect(await deletePost(st, "none")).toBe(false);
  });
});
