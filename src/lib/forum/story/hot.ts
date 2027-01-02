// hot 글 판정 — 목록 상단 고정과 보관 정리(prune)가 같은 함수를 쓴다
export const HOT_WINDOW_MS = 7 * 86_400_000;
export const HOT_MIN_COMMENTS = 3;
export const HOT_MAX = 3;

export interface HotCandidate { id: string; at: number; comments: { at: number }[] }

/** 최근 7일 안에 등록되고 댓글 3개 이상인 글 중 댓글 많은 순(같으면 최근 댓글 우선) 최대 3건의 id */
export function hotIds(posts: HotCandidate[], now: number): string[] {
  const last = (p: HotCandidate) => Math.max(0, ...p.comments.map((c) => c.at));
  return posts
    .filter((p) => now - p.at <= HOT_WINDOW_MS && p.comments.length >= HOT_MIN_COMMENTS)
    .sort((a, b) => b.comments.length - a.comments.length || last(b) - last(a))
    .slice(0, HOT_MAX)
    .map((p) => p.id);
}
