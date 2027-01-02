// 5.280 B10·B11 — 크기 예산: 첨부 포함 최대 fixture(글·댓글 상한 = POST_CAP·COMMENT_CAP, 본문·댓글은 BODY_MAX·COMMENT_MAX 꽉 채움, 종목·비중 5종목 + 가장 긴 미국 이름, AI 글·첫 댓글·종합 포함)
// 응답 raw ≤512KB·gzip ≤150KB, 저장 스냅샷 ≤512KB(= Upstash 요청 한도 1MB의 50%, 한도는 dev-notes 인용).
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { US_TICKER_TO_NAME } from "@/lib/finance/us-master";
import { BODY_MAX, COMMENT_CAP, COMMENT_MAX, COMMENTS_PER_POST, POST_CAP, kFeed } from "../constants";
import { projectFeed } from "../project";
import type { AiBody, SComment, SPost, StorySnapshot } from "../types";
import { memStorage, tid } from "./helpers";

const WORDS = "배당 실적 업황 사업 구조 환율 변동 지배 구조 상품 설계 흐름 궁금 걱정 지켜 보는 중 이번 분기 발표 내용 이유 생각 다른 시각 같은 의견 공감 확인 필요 자료 공시 보고서 읽어 본 뒤 정리 비교 주기 계절 영향 크다 작다 안정 변화 꾸준 다양 균형 관점 질문".split(" ");
function rnd(seed: number, len: number): string {
  let x = seed * 2654435761 + 12345; let out = "";
  while ([...out].length < len) { x = (x * 1103515245 + 12345) & 0x7fffffff; out += (out ? " " : "") + WORDS[x % WORDS.length]; }
  return [...out].slice(0, len).join("");
}
const hex = (n: number, len: number) => (n.toString(16) + "f".repeat(len)).slice(0, len);
const ai = (seed: number, notes = false): AiBody => ({ p: "gaon", issue: rnd(seed, 60), pros: [rnd(seed + 1, 60), rnd(seed + 2, 60)], cons: [rnd(seed + 3, 60), rnd(seed + 4, 60)], question: rnd(seed + 5, 50), ...(notes ? { notes: [rnd(seed + 6, 60), rnd(seed + 7, 60), rnd(seed + 8, 60)] } : {}) });
const longest = Object.entries(US_TICKER_TO_NAME).sort((a, b) => b[1].length - a[1].length).slice(0, 5).map(([t]) => t);

function maxSnapshot(): StorySnapshot {
  const posts: SPost[] = Array.from({ length: POST_CAP }, (_, i) => i < 60
    ? { id: hex(i + 5000, 32), h: "ai", topic: "cycle", ai: { ...ai(i), voice: { t: "worry", tp: "concentration", mo: 60, text: rnd(i + 700, 320) }, trend: { text: rnd(i + 900, 55), src: "한국은행", date: "2026-12-29" } }, attach: { kind: "holdings", items: [...longest, longest[0]].slice(0, 6).map((ticker, k) => ({ ticker: k === 5 ? "005930" : ticker, pct5: 20 })), otherPct5: 0 }, sector: "블록체인 및 디지털자산", at: 1_800_000_000_000 + i, st: "shown" }
    : { id: hex(i, 32), h: hex(i * 31 + 1, 32), topic: "sector", body: rnd(i, BODY_MAX), at: 1_800_000_000_000 + i, st: "shown",
        attach: i % 2 ? { kind: "holdings", items: longest.map((ticker) => ({ ticker, pct5: 20 })), otherPct5: 0 } : { kind: "sector", buckets: [{ key: "블록체인 및 디지털자산", pct5: 50 }, { key: "방산 및 우주항공", pct5: 30 }, { key: "자율주행 및 모빌리티", pct5: 15 }], otherPct5: 5 } });
  const human = posts.filter((p) => !p.ai);
  const comments: SComment[] = Array.from({ length: COMMENT_CAP }, (_, i) => i < human.length
    ? { id: `c-${hex(i + 9000, 12)}`, pid: human[i].id, h: "ai", ai: ai(i + 100), at: 1_800_000_100_000 + i, st: "shown" }
    : { id: `c-${hex(i, 12)}`, pid: human[i % human.length].id, h: hex(i * 17 + 3, 32), body: rnd(i + 5000, COMMENT_MAX), at: 1_800_000_100_000 + i, st: "shown" });
  const rec: StorySnapshot["rec"] = {}; const summaries: StorySnapshot["summaries"] = {};
  for (const p of human.slice(0, 20)) { rec[p.id] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => 1_800_000_000_000 + n); summaries[p.id] = { pid: p.id, ai: ai(7, true), at: 1_800_000_200_000, basis: Array.from({ length: 20 }, (_, k) => `c-${hex(k + 77, 12)}`) }; }
  return { v: 1, posts, comments, rec, keys: Object.fromEntries(Array.from({ length: 200 }, (_, i) => [hex(i + 31, 32), 1_800_000_000_000])), summaries };
}
const feedOf = (s: StorySnapshot) => projectFeed(s, { now: 1_800_000_300_000, ops: { hidden: new Set(), restored: new Set() }, switchOn: true, paused: null, resumeAfter: null });

describe("크기 예산(B10·B11)", () => {
  const snap = maxSnapshot();
  const feed = JSON.stringify(feedOf(snap));
  const stored = JSON.stringify(snap);
const bytes = (x: string) => Buffer.byteLength(x, "utf8"); // 한도는 UTF-8 바이트 기준(한글 3바이트)
  it("story-feed 응답 raw ≤512KB·gzip ≤150KB(최대 fixture)", () => {
    console.info(`[size] feed raw=${bytes(feed)}B gz=${gzipSync(feed).length}B stored=${bytes(stored)}B`);
    expect(bytes(feed)).toBeLessThanOrEqual(512 * 1024);
    expect(gzipSync(feed).length).toBeLessThanOrEqual(150 * 1024);
  });
  it("저장 스냅샷 ≤512KB(Upstash 요청 한도 1MB의 50%)", () => expect(bytes(stored)).toBeLessThanOrEqual(512 * 1024));
  it("fixture는 상한 그대로(글·댓글 상한, 글당 댓글 ≤20)", () => {
    expect(snap.posts).toHaveLength(POST_CAP);
    expect(snap.comments).toHaveLength(COMMENT_CAP);
    const per = new Map<string, number>();
    for (const c of snap.comments) per.set(c.pid, (per.get(c.pid) ?? 0) + 1);
    expect(Math.max(...per.values())).toBeLessThanOrEqual(COMMENTS_PER_POST);
  });
  it("무작위 한글 최악도 응답 raw ≤512KB", () => {
    const s = maxSnapshot();
    const h = (seed: number, len: number) => Array.from({ length: len }, (_, i) => String.fromCodePoint(0xac00 + ((seed * 7919 + i * 104729) % 11172))).join("");
    for (const p of s.posts) if (p.body) p.body = h(1, BODY_MAX);
    for (const c of s.comments) if (c.body) c.body = h(2, COMMENT_MAX);
    expect(bytes(JSON.stringify(feedOf(s)))).toBeLessThanOrEqual(512 * 1024);
    expect(bytes(JSON.stringify(s))).toBeLessThanOrEqual(512 * 1024); // 저장본도 한글 3바이트 최악에서 예산 안
  });
  it("저장소 쓰기가 실제로 이 크기를 한 번에 SET한다(forumSet 단일 키)", async () => {
    const st = memStorage();
    await st.forumSet(kFeed("u"), snap, 100);
    expect(JSON.stringify(st.data.get(kFeed("u"))).length).toBe(stored.length);
    void tid;
  });
});
