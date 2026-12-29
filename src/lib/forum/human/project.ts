// room-feed 응답 조립(5.279, CEO A6) — sig·전체 공개키·신고·키 장부는 싣지 않는다. 숨김·삭제 글은 본문 없는 stub(작성자 기기만 h로 알아봄).
import { isAutoPaused, isHidden, priorityReview, type OpsSets } from "./moderation";
import type { FeedComment, FeedPost, FeedStub, HumanSnapshot, RoomFeed } from "./types";

export function projectFeed(snap: HumanSnapshot, o: { now: number; ops: OpsSets; switchOn: boolean; resumeAfter: string | null }): RoomFeed {
  const posts: (FeedPost | FeedStub)[] = [];
  const bodyOf = (id: string, deleted: boolean) => !deleted && !isHidden(snap, id, o.now, o.ops);
  for (const p of [...snap.posts].sort((a, b) => b.at - a.at)) {
    if (p.st === "deleted") { posts.push({ id: p.id, ticker: p.ticker, h: p.h, at: p.at, s: "deleted" }); continue; }
    if (!bodyOf(p.id, false)) { posts.push({ id: p.id, ticker: p.ticker, h: p.h, at: p.at, s: "hidden" }); continue; }
    const comments: FeedComment[] = snap.comments
      .filter((c) => c.pid === p.id && c.st === "shown" && bodyOf(c.id, false))
      .sort((a, b) => a.at - b.at)
      .map((c) => ({ id: c.id, h: c.h, ...(c.reaction ? { reaction: c.reaction } : {}), reasons: c.reasons, ...(c.note ? { note: c.note } : {}), at: c.at }));
    posts.push({ id: p.id, ticker: p.ticker, h: p.h, ...(p.stance ? { stance: p.stance } : {}), tags: p.tags, reasons: p.reasons, ...(p.note ? { note: p.note } : {}), at: p.at, comments });
  }
  return { writeOn: o.switchOn && !isAutoPaused(snap.autopause, o.resumeAfter), priority: priorityReview(snap, o.now), posts };
}
