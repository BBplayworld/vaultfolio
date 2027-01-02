// hot 글 상단 고정 — 판정 함수와 목록 배치(중복 0)
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { __setAuditFlagForTest } from "@/lib/forum/story/audit-flag";
import { HOT_MAX, hotIds } from "@/lib/forum/story/hot";
import type { FeedPost } from "@/lib/forum/story/types";
import { StoryView } from "../story-view";

const NOW = Date.now();
const DAY = 86_400_000;
const post = (n: number, age: number, comments: number, lastAt = 0): FeedPost => ({ id: String(n).repeat(32), h: "b".repeat(32), topic: "sector", body: `글${n}번`, at: NOW - age, comments: Array.from({ length: comments }, (_, i) => ({ id: `c-${n}-${i}`, h: `x${i}`, body: "댓글", at: lastAt + i })) });
const posts = [post(1, 1000, 0), post(2, 2 * DAY, 3, 10), post(3, 3 * DAY, 5, 1), post(4, 4 * DAY, 3, 99), post(5, 5 * DAY, 4, 5), post(6, 8 * DAY, 9, 5), post(7, 2000, 2)];

vi.mock("../../../../layout/navigation/navigation-context", () => ({ useAssetNavigation: () => ({ navigate: vi.fn() }) }));
vi.mock("../story-write-sheet", () => ({ WriteSheet: () => null, BRAND_PILL: "" }));
vi.mock("../story-data", async (orig) => ({ ...(await orig<typeof import("../story-data")>()), useStoryFeed: () => ({ state: { status: "ready", feed: { posts, paused: null, writeOn: true } }, reload: vi.fn(), afterWrite: vi.fn() }), useMineHashes: () => new Set<string>() }));

describe("hot 글", () => {
  it("글쓴이·AI를 빼고 서로 다른 2명부터 hot", () => {
    const p = { id: "a".repeat(32), h: "me", at: NOW, comments: [{ at: 1, h: "ai" }, { at: 2, h: "x", ai: {} }, { at: 3, h: "me" }, { at: 4, h: "me" }, { at: 5, h: "y" }, { at: 6, h: "y" }] };
    expect(hotIds([p], NOW)).toEqual([]);
    expect(hotIds([{ ...p, comments: [...p.comments, { at: 7, h: "z" }] }], NOW)).toEqual([p.id]);
  });
  it("7일 안·댓글 단 사람 2명 이상, 사람 많은 순(같으면 최근 댓글) 최대 3건", () => {
    expect(HOT_MAX).toBe(3);
    expect(hotIds(posts, NOW)).toEqual([posts[2].id, posts[4].id, posts[3].id]);
  });
  it("목록 맨 위에 두고 나머지는 최신 먼저, 중복 0, HOT 배지는 hot 글에만", () => {
    __setAuditFlagForTest(true);
    const html = renderToStaticMarkup(<StoryView />);
    __setAuditFlagForTest(false);
    expect([...html.matchAll(/글(\d)번/g)].map((m) => m[1])).toEqual(["3", "5", "4", "1", "7", "2", "6"]);
    expect(html.match(/story-hot-badge/g)).toHaveLength(3);
    expect(html).toContain("사람과 AI가 함께 쓰는 공개 이야기예요");
    expect(html).not.toContain("모두 시간순");
  });
});
