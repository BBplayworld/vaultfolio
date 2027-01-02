// story-feed 응답 조립(5.280) — sig·전체 공개키·신고·키 장부 없음. 숨김·삭제 글은 본문 없는 stub(작성자 기기만 h로 알아봄). 종합은 쓰인 댓글이 모두 공개일 때만.
import { projectAiAttach, projectAttach } from "./attach";
import { isAutoPaused, isHidden, priorityReview, type OpsSets } from "./moderation";
import type { FeedComment, FeedPost, FeedStub, StoryFeed, StorySnapshot } from "./types";

export function projectFeed(snap: StorySnapshot, o: { now: number; ops: OpsSets; switchOn: boolean; paused: string | null; resumeAfter: string | null }): StoryFeed {
  const posts: (FeedPost | FeedStub)[] = [];
  const shown = (id: string) => !isHidden(snap, id, o.now, o.ops);
  for (const p of [...snap.posts].sort((a, b) => b.at - a.at)) {
    if (p.st === "deleted") { posts.push({ id: p.id, h: p.h, at: p.at, s: "deleted" }); continue; }
    if (!shown(p.id)) { posts.push({ id: p.id, h: p.h, at: p.at, s: "hidden" }); continue; }
    const mine = snap.comments.filter((c) => c.pid === p.id && c.st === "shown" && shown(c.id)).sort((a, b) => a.at - b.at);
    const comments: FeedComment[] = mine.map((c) => ({ id: c.id, h: c.h, ...(c.body ? { body: c.body } : {}), ...(c.ai ? { ai: c.ai } : {}), ...(c.nick ? { nick: c.nick } : {}), at: c.at }));
    const sum = snap.summaries[p.id];
    const live = new Set(mine.map((c) => c.id));
    const summary = sum && sum.basis.every((id) => live.has(id)) ? { ai: sum.ai, at: sum.at } : undefined;
    posts.push({ id: p.id, h: p.h, topic: p.topic, ...(p.body ? { body: p.body } : {}), ...(p.nick ? { nick: p.nick } : {}), ...(p.attach ? { attach: p.ai ? projectAiAttach(p.attach) : projectAttach(p.attach) } : {}), ...(p.ai ? { ai: p.ai } : {}), ...(p.sector ? { sector: p.sector } : {}), at: p.at, comments, ...(summary ? { summary } : {}) });
  }
  return { paused: false, writeOn: o.switchOn && !isAutoPaused(o.paused, o.resumeAfter), priority: priorityReview(snap, o.now), posts };
}
