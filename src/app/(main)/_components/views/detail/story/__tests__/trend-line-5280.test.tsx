// 5.280 — 동향 줄: 링크 필드(url)가 없는 이전 데이터도 그대로 읽고 그린다
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { projectFeed } from "@/lib/forum/story/project";
import { readSnapshot, mutateSnapshot } from "@/lib/forum/story/store";
import type { FeedPost } from "@/lib/forum/story/types";
import { memStorage } from "@/lib/forum/story/__tests__/helpers";
import { TrendLine } from "../story-card";

vi.mock("../../../../layout/navigation/navigation-context", () => ({ useAssetNavigation: () => ({ navigate: vi.fn() }) }));

const old = { text: "연준이 의사록을 공개했어요", src: "미국 연준", date: "2026-12-29", k: "2026-12-29|A" };
const NOW = Date.parse("2026-12-30T03:00:00Z");

describe("AiTrend.url 하위 호환", () => {
  it("url 없는 저장 글을 읽고 링크 없이 그대로 보여 준다", async () => {
    const st = memStorage();
    const ai = { p: "daon" as const, issue: "", pros: [], cons: [], question: "어떻게 보세요?", trend: old, voice: { t: "news", tp: "시장", mo: 12, text: "저도 눈이 갔어요." } };
    await mutateSnapshot(st, "u", NOW, (s) => { s.posts.push({ id: "a".repeat(32), h: "ai", topic: "sector", ai, at: NOW, st: "shown" }); });
    const feed = projectFeed(await readSnapshot(st, "u"), { now: NOW, ops: { hidden: new Set(), restored: new Set() }, switchOn: true, paused: null, resumeAfter: null });
    const trend = (feed.posts[0] as FeedPost).ai!.trend!;
    expect(trend).toEqual(old);
    const html = renderToStaticMarkup(<TrendLine t={trend} />);
    expect(html).toContain("연준이 의사록을 공개했어요");
    expect(html).toContain("미국 연준, 12/29");
    expect(html).not.toContain("<a ");
  });
  it("url이 있으면 새 창 링크, https가 아니면 링크 없음", () => {
    const html = renderToStaticMarkup(<TrendLine t={{ ...old, src: "원문: 영어 · example.com", url: "https://example.com/a" }} />);
    expect(html).toContain('href="https://example.com/a"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain("원문: 영어 · example.com, 12/29");
    expect(renderToStaticMarkup(<TrendLine t={{ ...old, url: "javascript:alert(1)" }} />)).not.toContain("<a ");
  });
});
