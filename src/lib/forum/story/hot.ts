// hot 글 판정 — 목록 상단 고정과 보관 정리(prune)가 같은 함수를 쓴다
export const HOT_WINDOW_MS = 7 * 86_400_000;
export const HOT_MIN_PEOPLE = 2; // 댓글 단 서로 다른 사람(글쓴이·AI 제외) — 혼자 두 번 달거나 AI 댓글이 붙는 것으로는 hot이 되지 않게
export const HOT_MAX = 3;

export interface HotCandidate { id: string; h: string; at: number; comments: { at: number; h: string; ai?: unknown }[] }

/** 최근 7일 안에 등록되고 2명 이상이 댓글을 단 글 중 사람 수가 많은 순(같으면 최근 댓글 우선) 최대 3건의 id */
export function hotIds(posts: HotCandidate[], now: number): string[] {
  return posts
    .filter((p) => now - p.at <= HOT_WINDOW_MS)
    .map((p) => { const others = p.comments.filter((c) => c.h !== "ai" && !c.ai && c.h !== p.h); return { id: p.id, n: new Set(others.map((c) => c.h)).size, last: Math.max(0, ...others.map((c) => c.at)) }; })
    .filter((p) => p.n >= HOT_MIN_PEOPLE)
    .sort((a, b) => b.n - a.n || b.last - a.last)
    .slice(0, HOT_MAX)
    .map((p) => p.id);
}
