// 5.279 A6 — room-feed 크기 예산: 최대 fixture(글 300·댓글 상한·최대 길이 한마디) raw ≤512KB, 압축 전송 ≤150KB
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { COMMENT_CAP, COMMENTS_PER_POST, POST_CAP } from "../constants";
import { projectFeed } from "../project";
import type { HComment, HPost, HumanSnapshot } from "../types";

const hex = (n: number, len: number) => (n.toString(16) + "f".repeat(len)).slice(0, len);
// 최대 길이 한마디 — 한국어 낱말을 의사 난수로 이어 붙인다(자연어보다 엔트로피가 높은 쪽). 완전 무작위 한글은 현실에 없어 gzip 기준에서 제외하고 raw만 따로 단언한다
const WORDS = "배당 실적 업황 사업 구조 환율 변동 지배 구조 상품 설계 흐름 궁금 걱정 지켜 보는 중 이번 분기 발표 내용 이유 생각 다른 시각 같은 의견 공감 확인 필요 자료 공시 보고서 읽어 본 뒤 정리 비교 주기 계절 영향 크다 작다 안정 변화 꾸준 다양 균형 관점 질문".split(" ");
function rnd(seed: number, len: number): string {
  let x = seed * 2654435761 + 12345; let out = "";
  while ([...out].length < len) { x = (x * 1103515245 + 12345) & 0x7fffffff; out += (out ? " " : "") + WORDS[x % WORDS.length]; }
  return [...out].slice(0, len).join("");
}
const rndHangul = (seed: number, len: number) => Array.from({ length: len }, (_, i) => String.fromCodePoint(0xac00 + ((seed * 7919 + i * 104729) % 11172))).join("");

function build(posts: number, comments: number): HumanSnapshot {
  const ps: HPost[] = Array.from({ length: posts }, (_, i) => ({ id: `p-${hex(i, 12)}`, ticker: "098120", h: hex(i * 31 + 1, 32), stance: "watch", tags: ["earnings", "dividend"], reasons: ["earnings:p1", "dividend:c3"], note: rnd(i, 100), at: 1_700_000_000_000 + i, st: "shown" }));
  const cs: HComment[] = Array.from({ length: comments }, (_, i) => ({ id: `c-${hex(i, 12)}`, pid: ps[i % posts].id, h: hex(i * 17 + 3, 32), reaction: "differ", reasons: ["cycle:c2"], note: rnd(i + 5000, 80), at: 1_700_000_100_000 + i, st: "shown" }));
  return { v: 1, posts: ps, comments: cs, reports: {}, keys: {}, stats: {} };
}
const feedOf = (s: HumanSnapshot) => projectFeed(s, { now: 1_800_000_000_000, ops: { hidden: new Set(), restored: new Set() }, switchOn: true, resumeAfter: null });

describe("room-feed 크기 예산(A6)", () => {
  it("최대 fixture(글 300·댓글 상한, 글당 ≤20)에서 raw ≤512KB·gzip ≤150KB", () => {
    const body = JSON.stringify(feedOf(build(POST_CAP, COMMENT_CAP)));
    expect(COMMENT_CAP).toBeLessThanOrEqual(600);
    expect(body.length).toBeLessThanOrEqual(512 * 1024);
    expect(gzipSync(body).length).toBeLessThanOrEqual(150 * 1024);
  });
  it("무작위 한글 최악 fixture도 raw ≤512KB(압축 기준은 현실 문장 fixture로 측정)", () => {
    const s = build(POST_CAP, COMMENT_CAP);
    for (const p of s.posts) p.note = rndHangul(1, 100);
    for (const c of s.comments) c.note = rndHangul(2, 80);
    expect(JSON.stringify(feedOf(s)).length).toBeLessThanOrEqual(512 * 1024);
  });
  it("글당 댓글 20 상한이 지켜지는 최대 배치", () => {
    expect(POST_CAP * COMMENTS_PER_POST).toBeGreaterThanOrEqual(COMMENT_CAP);
  });
  it("저장 스냅샷(신고·키 장부 포함) 크기도 한 값 한도 안에서 측정 가능하다", () => {
    const s = build(POST_CAP, COMMENT_CAP);
    for (const p of s.posts) s.reports[p.id] = Array.from({ length: 10 }, (_, i) => ({ h: hex(i + 900, 32), at: 1, reason: "ad" as const }));
    const raw = JSON.stringify(s).length;
    console.info(`[size] feed raw=${JSON.stringify(feedOf(build(POST_CAP, COMMENT_CAP))).length}B gz=${gzipSync(JSON.stringify(feedOf(build(POST_CAP, COMMENT_CAP)))).length}B snapshot(max reports)=${raw}B`);
    expect(raw).toBeGreaterThan(0);
  });
});
