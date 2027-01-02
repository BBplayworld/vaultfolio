// 5.280 — 서명·스키마·구간화·운영 판정·글 키·닉네임
import { BODY_MAX, COMMENT_MAX, MAX_BODY_BYTES } from "../constants";
import { describe, expect, it } from "vitest";
import { FORUM_AUDIENCE, FORUM_HIDDEN_POST_IDS, FORUM_RESTORED_POST_IDS } from "@/config/forum-ops";
import { bucketize5, parseAttach } from "../attach";
import { NICK_ADJECTIVES, NICK_ANIMALS, NICK_BANNED, deriveReportKeys, deriveThreadKeys, nicknameOf } from "../identity";
import { resolveNs, untilValid, writeAllowed } from "../ops";
import { parseWriteBody } from "../request";
import { signBody, verifyBody } from "../sign";
import { buildComment, buildPost } from "../client";
import { checkStoryText, normBody } from "../text";
import { post, seedOf, tid } from "./helpers";

describe("운영 상수", () => {
  it("공개 범위 기본은 team(사용자 비공개), HIDDEN∩RESTORED 0", () => {
    expect(FORUM_AUDIENCE).toBe("team");
    expect(FORUM_HIDDEN_POST_IDS.filter((i) => FORUM_RESTORED_POST_IDS.includes(i))).toEqual([]);
  });
});
describe("데드맨·이름공간", () => {
  const now = Date.parse("2026-12-30T00:00:00+09:00");
  it("writeAllowed: ON=false 우선, 기한 안만 허용, 형식 오류·없음·경과 거절", () => {
    expect(writeAllowed({ on: false, until: "2027-01-01T00:00:00+09:00", now })).toBe(false);
    expect(writeAllowed({ on: true, until: "2026-12-31T12:00:00+09:00", now })).toBe(true);
    for (const u of [null, "", "내일", "2026-12-31", "2026-12-29T00:00:00+09:00"]) expect(writeAllowed({ on: true, until: u, now })).toBe(false);
    expect(writeAllowed({ on: true, until: "2026-12-31T12:00:00+09:00", now, envOff: true })).toBe(false);
    expect(untilValid("2026-12-31T12:00:00+09:00", now)).toBe(true);
  });
  const base = { auditUntil: "2027-01-05T00:00:00+09:00", now };
  it("preview·로컬은 pv 샌드박스", () => {
    expect(resolveNs({ ...base, vercelEnv: "preview", audience: "team", auditRequested: false })).toEqual({ ns: "pv" });
    expect(resolveNs({ ...base, vercelEnv: undefined, audience: "public", auditRequested: true })).toEqual({ ns: "pv" });
  });
  it("운영 team: 일반 요청 write-off, audit 요청은 기한 안만 audit, 기한 밖 404", () => {
    expect(resolveNs({ ...base, vercelEnv: "production", audience: "team", auditRequested: false })).toEqual({ closed: "write-off" });
    expect(resolveNs({ ...base, vercelEnv: "production", audience: "team", auditRequested: true })).toEqual({ ns: "audit" });
    expect(resolveNs({ ...base, vercelEnv: "production", audience: "team", auditRequested: true, now: Date.parse("2027-02-01T00:00:00+09:00") })).toEqual({ closed: "not-found" });
    expect(resolveNs({ ...base, vercelEnv: "production", audience: "team", auditRequested: true, auditUntil: null })).toEqual({ closed: "not-found" });
  });
  it("운영 public: 일반 u, audit 요청은 404", () => {
    expect(resolveNs({ ...base, vercelEnv: "production", audience: "public", auditRequested: false })).toEqual({ ns: "u" });
    expect(resolveNs({ ...base, vercelEnv: "production", audience: "public", auditRequested: true })).toEqual({ closed: "not-found" });
  });
});

describe("5% 구간화(spec 3절)", () => {
  const b = (r: number[]) => bucketize5(r.map((x, i) => ({ key: `k${i}`, ratio: x / 100 })));
  it("47.4/31.2/21.4 → 50/30/20", () => {
    const o = b([47.4, 31.2, 21.4]);
    expect(o.buckets.map((x) => x.pct5)).toEqual([50, 30, 20]);
    expect(o.otherPct5).toBe(0);
  });
  it("경계: 50/50 → 50/50, 2.4%는 그 외로 합쳐진다, 동률은 입력 순서(키 사전순)", () => {
    expect(b([50, 50]).buckets.map((x) => x.pct5)).toEqual([50, 50]);
    const o = b([60, 37.6, 2.4]);
    expect(o.buckets.map((x) => x.pct5)).toEqual([60, 40]);
    expect(o.otherPct5).toBe(0);
    const t = b([33.4, 33.3, 33.3]);
    expect(t.buckets.map((x) => x.pct5).reduce((a, c) => a + c, 0) + t.otherPct5).toBe(100);
    expect(t.buckets[0].key).toBe("k0");
  });
  it("4개 이상이면 상위 3 + 그 외, 합은 항상 100", () => {
    const o = b([40, 25, 20, 10, 5]);
    expect(o.buckets).toHaveLength(3);
    expect(o.buckets.reduce((s, x) => s + x.pct5, 0) + o.otherPct5).toBe(100);
    expect(o.otherPct5).toBe(15);
  });
});

describe("attach strict 검증", () => {
  it("분야 모양: 2~3버킷·합 100·5배수, 1버킷·미지 분야·미지 키 거절", () => {
    const ok = { kind: "sector", buckets: [{ key: "AI 및 반도체", pct5: 50 }, { key: "금융 및 핀테크", pct5: 30 }], otherPct5: 20 };
    expect(parseAttach(ok).kind).toBe("sector");
    expect(() => parseAttach({ ...ok, buckets: [{ key: "AI 및 반도체", pct5: 80 }], otherPct5: 20 })).toThrow();
    expect(() => parseAttach({ ...ok, otherPct5: 25 })).toThrow();
    expect(() => parseAttach({ ...ok, buckets: [{ key: "없는분야", pct5: 50 }, { key: "금융 및 핀테크", pct5: 30 }] })).toThrow();
    expect(() => parseAttach({ ...ok, extra: 1 })).toThrow();
    expect(() => parseAttach({ ...ok, buckets: [{ key: "AI 및 반도체", pct5: 52 }, { key: "금융 및 핀테크", pct5: 28 }] })).toThrow();
  });
  it("종목·비중: 코드 1~5개, 비중 보이기 꺼짐이면 pct5 0·otherPct5 없음, 켜짐이면 합 100", () => {
    expect(parseAttach({ kind: "holdings", items: [{ ticker: "005930" }, { ticker: "000660" }] }).kind).toBe("holdings");
    expect(parseAttach({ kind: "holdings", items: [{ ticker: "005930" }] }).kind).toBe("holdings"); // 1종목 허용
    expect(parseAttach({ kind: "holdings", items: [{ ticker: "005930", pct5: 100 }], otherPct5: 0 }).kind).toBe("holdings"); // 1종목 100%
    expect(() => parseAttach({ kind: "holdings", items: [] })).toThrow();
    expect(() => parseAttach({ kind: "holdings", items: [{ ticker: "005930" }, { ticker: "ZZZZZZ" }] })).toThrow();
    expect(() => parseAttach({ kind: "holdings", items: [{ ticker: "005930" }, { ticker: "000660" }], otherPct5: 0 })).toThrow();
    expect(parseAttach({ kind: "holdings", items: [{ ticker: "005930", pct5: 60 }, { ticker: "NVDA", pct5: 40 }], otherPct5: 0 }).kind).toBe("holdings");
    expect(() => parseAttach({ kind: "holdings", items: [{ ticker: "005930", pct5: 60 }, { ticker: "NVDA" }], otherPct5: 40 })).toThrow();
    expect(() => parseAttach({ kind: "holdings", items: [{ ticker: "005930", name: "삼성전자" }, { ticker: "NVDA" }] })).toThrow(); // 이름 필드 거절
  });
});

describe("글 키·서명", () => {
  it("같은 seed·글은 같고, 글이 다르면 서로 다르며, 신고 키는 주마다 다르다", async () => {
    const a = await deriveThreadKeys(seedOf(1), tid(1));
    expect((await deriveThreadKeys(seedOf(1), tid(1))).pub).toBe(a.pub);
    expect((await deriveThreadKeys(seedOf(1), tid(2))).pub).not.toBe(a.pub);
    expect((await deriveThreadKeys(seedOf(2), tid(1))).pub).not.toBe(a.pub);
    expect((await deriveReportKeys(seedOf(1), "2026-12-28")).pub).not.toBe((await deriveReportKeys(seedOf(1), "2027-01-04")).pub);
    expect(a.h).toMatch(/^[0-9a-f]{32}$/);
  });
  it("서명 검증 / 변조 거부 / 한마디 정규화(B12)", async () => {
    const k = await deriveThreadKeys(seedOf(1), tid(1));
    const b = await buildPost(seedOf(1), { topic: "dividend", body: "  공백 포함 한마디  " }, 1000, tid(1));
    expect(b.body).toBe("공백 포함 한마디");
    expect(await verifyBody(b)).toBe(true);
    expect(await verifyBody({ ...b, body: "다른 말" } as typeof b)).toBe(false);
    expect(await verifyBody({ ...b, ts: 1001 })).toBe(false);
    expect(await verifyBody({ ...b, pub: (await deriveThreadKeys(seedOf(2), tid(1))).pub })).toBe(false);
    expect((await signBody({ ...b }, k.priv)).sig).toBe(b.sig);
    // 서버는 정규화되지 않은 body를 거절한다(기기가 정규화 후 서명)
    expect(() => parseWriteBody({ ...b, body: "  공백 포함 한마디  " })).toThrow();
    expect(normBody("  가 ")).toBe("가");
  });
  it("상한 꽉 찬 글·댓글 요청도 MAX_BODY_BYTES 안", async () => {
    const attach = { kind: "holdings" as const, items: ["005930", "000660", "NVDA", "AAPL", "MSFT"].map((ticker) => ({ ticker, pct5: 20 })), otherPct5: 0 };
    const post = await buildPost(seedOf(1), { topic: "dividend", body: "가".repeat(BODY_MAX), attach }, 1000, tid(1));
    expect(Buffer.byteLength(JSON.stringify(post), "utf8")).toBeLessThanOrEqual(MAX_BODY_BYTES);
    const c = await buildComment(seedOf(1), { threadId: tid(1), body: "가".repeat(COMMENT_MAX) });
    expect(Buffer.byteLength(JSON.stringify(c), "utf8")).toBeLessThanOrEqual(MAX_BODY_BYTES);
  });
  it("strict 스키마: 미지 키·number 추가·길이 초과·주제 밖 거절", async () => {
    const b = await buildPost(seedOf(1), { topic: "dividend", body: "안녕" }, 1000, tid(1));
    expect(parseWriteBody(b).action).toBe("post");
    expect(() => parseWriteBody({ ...b, extra: 1 })).toThrow();
    expect(() => parseWriteBody({ ...b, ts: 1.5 })).toThrow();
    expect(() => parseWriteBody({ ...b, body: "가".repeat(BODY_MAX + 1) })).toThrow();
    expect(() => parseWriteBody({ ...b, body: "가".repeat(BODY_MAX) })).not.toThrow(); // 상한까지는 통과(화면은 제한 없이 서버만 검증)
    expect(() => parseWriteBody({ ...b, topic: "stock" })).toThrow();
    expect(() => parseWriteBody({ ...b, threadId: "abc" })).toThrow();
    expect(() => parseWriteBody({ ...b, v: 2 })).toThrow();
    expect(() => parseWriteBody(null)).toThrow();
  });
  it("닉네임: 같은 해시는 같고 금지어 0", async () => {
    const h = (await deriveThreadKeys(seedOf(1), tid(1))).h;
    expect(nicknameOf(h)).toBe(nicknameOf(h));
    const all = [...NICK_ADJECTIVES, ...NICK_ANIMALS].join(" ");
    for (const w of NICK_BANNED) expect(all.includes(w)).toBe(false);
    expect(nicknameOf((await deriveThreadKeys(seedOf(1), tid(2))).h)).not.toBe(nicknameOf(h)); // 같은 기기의 두 글 닉네임이 다르다(대부분)
  });
});

describe("L1·L2 본문 검사", () => {
  it("평범한 글 통과 / 권유·숫자·연락처 거절", () => {
    expect(checkStoryText("배당 소식이 궁금해요", false).ok).toBe(true);
    expect(checkStoryText("지금 사야 해요", false).ok).toBe(false);
    expect(checkStoryText("목표가 50000원", false).ok).toBe(false);
    expect(checkStoryText("010-1234-5678 연락주세요", false).ok).toBe(false);
  });
  it("구성을 붙인 글은 리밸런싱 변화 낱말도 거절(10건)", () => {
    for (const w of ["비중을 늘렸어요", "분야를 바꿨어요", "예전에는 달랐어요", "이제는 달라요", "줄였어요", "옮겼어요", "갈아탔어요", "리밸런싱 했어요", "조정했어요", "전에는 이랬어요"]) {
      expect(checkStoryText(w, true).ok, w).toBe(false);
    }
    expect(checkStoryText("이 구성이 한쪽에 쏠렸는지 궁금해요", true).ok).toBe(true);
  });
});
