import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AFTER_WRITE_MS, scheduleAfterWrite } from "../../../../app/(main)/_components/views/detail/story/story-data";
import { fetchStoryFeed } from "../client";

// 운영에는 주기 갱신이 없다 — 전송 직후에만 6초·20초 뒤 한 번씩 다시 읽어 AI 댓글이 보이게 한다
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("전송 뒤 재읽기", () => {
  it("6초·20초에 한 번씩만, 취소하면 0", () => {
    vi.useFakeTimers();
    const read = vi.fn();
    scheduleAfterWrite(read);
    expect(AFTER_WRITE_MS).toEqual([6000, 20000]);
    vi.advanceTimersByTime(5999); expect(read).toHaveBeenCalledTimes(0);
    vi.advanceTimersByTime(1); expect(read).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(14_000); expect(read).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(600_000); expect(read).toHaveBeenCalledTimes(2);
    const cancelled = vi.fn();
    scheduleAfterWrite(cancelled)(); vi.advanceTimersByTime(60_000);
    expect(cancelled).not.toHaveBeenCalled();
  });
  it("재읽기 주소만 after=1, 화면은 전송에만 연결하고 주기 갱신은 preview 전용", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (u: string) => { urls.push(u); return { ok: false } as Response; });
    await fetchStoryFeed(false); await fetchStoryFeed(false, true); await fetchStoryFeed(true, true);
    expect(urls).toEqual(["/api/forum/story-feed", "/api/forum/story-feed?after=1", "/api/forum/story-feed?audit=1&after=1"]);
    const dir = path.resolve(__dirname, "../../../../app/(main)/_components/views/detail/story");
    const view = readFileSync(path.resolve(dir, "story-view.tsx"), "utf8");
    const data = readFileSync(path.resolve(dir, "story-data.tsx"), "utf8");
    expect(view).toContain("onPosted={afterWrite}");
    expect(view).toContain("onSent={afterWrite}");
    expect(data).toMatch(/if \(!isPreviewEnv\(\) \|\| isTrialMode\(\)\) return;\s+const t = window\.setInterval/);
  });
});
