// hot 글 판정 — 목록 상단 고정과 보관 정리(prune)가 같은 함수를 쓴다
export const HOT_WINDOW_MS = 7 * 86_400_000;
export const HOT_MIN_COMMENTS = 2; // 사람 댓글만 — AI 첫·이어 댓글이 붙어 거의 모든 글이 hot이 되지 않게
export const HOT_MAX = 3;

export interface HotCandidate { id: string; at: number; comments: { at: number; h: string; ai?: unknown }[] }

/** 최근 7일 안에 등록되고 사람 댓글 2개 이상인 글 중 사람 댓글 많은 순(같으면 최근 사람 댓글 우선) 최대 3건의 id */
export function hotIds(posts: HotCandidate[], now: number): string[] {
  return posts
    .filter((p) => now - p.at <= HOT_WINDOW_MS)
    .map((p) => { const human = p.comments.filter((c) => c.h !== "ai" && !c.ai); return { id: p.id, n: human.length, last: Math.max(0, ...human.map((c) => c.at)) }; })
    .filter((p) => p.n >= HOT_MIN_COMMENTS)
    .sort((a, b) => b.n - a.n || b.last - a.last)
    .slice(0, HOT_MAX)
    .map((p) => p.id);
}
