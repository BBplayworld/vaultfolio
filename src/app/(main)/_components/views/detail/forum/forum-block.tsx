"use client";

// 종목 한 장 `이 종목 이야기` 블록(5.277 #616 1-a, ui.md 8절) — 차트 카드 직후 별도 카드. 읽기 전용 줄 + AI 글 1개 + 면책.
// 종목 이야기 끄기·feed 오류에서는 DOM 0(빈 카드 없음). question은 블록에 없고 펼친 글(방 화면)에만 있다.
import { ChevronRight } from "lucide-react";
import { useEffect, useMemo } from "react";
import { useForumFeed } from "@/hooks/use-forum-feed";
import { track } from "@/lib/analytics/ga";
import { kstTodayString } from "@/lib/asset/import-inherit";
import { EMPTY_DOMESTIC, EMPTY_OVERSEAS, EMPTY_TITLE, FACTS_ERROR, OTHER_ROOMS, READONLY_LINE } from "@/lib/forum/copy";
import { useForumViewStore } from "@/stores/forum-view-store";
import { useAssetNavigation } from "../../../layout/navigation/navigation-context";
import { PostCard } from "./forum-parts";

export interface ForumFacts { state: "ready" | "error" | "loading"; prev: number | null; pos52: number | null }

const pct = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(1)}%`; // 중립 글자색 — 손익색 0

export function ForumFactsLine({ facts }: { facts?: ForumFacts }) {
  if (!facts || facts.state === "loading") return null;
  if (facts.state === "error" || (facts.prev === null && facts.pos52 === null)) return <p data-testid="forum-facts" className="text-xs text-muted-foreground">{FACTS_ERROR}</p>;
  return (
    <p data-testid="forum-facts" className="text-xs tabular-nums text-muted-foreground">
      오늘 기준{facts.prev !== null ? ` 전일 대비 ${pct(facts.prev)}` : ""}{facts.prev !== null && facts.pos52 !== null ? " ·" : ""}{facts.pos52 !== null ? ` 52주 범위 안 ${facts.pos52}% 위치` : ""}
    </p>
  );
}

export function ForumBlock({ ticker, domestic, facts }: { ticker: string; domestic: boolean; facts?: ForumFacts }) {
  const state = useForumFeed();
  const { navigate } = useAssetNavigation();
  const today = useMemo(() => kstTodayString(), []);
  const ready = state.status === "ready" && !state.feed.paused;
  useEffect(() => { if (ready) track("feature_use", { category: "forum_block_seen" }); }, [ready]);

  if (state.status === "error" || (state.status === "ready" && state.feed.paused)) return null; // 끄기·오류: DOM 0
  const post = state.status === "ready" ? state.feed.latest[ticker.toUpperCase()] : undefined;
  const open = (t?: string) => {
    track("feature_use", { category: "forum_block" });
    if (t) useForumViewStore.getState().setOpenTicker(t);
    navigate({ type: "detail", tab: "stocks-forum" });
  };
  return (
    <section data-testid="forum-block" data-screenshot-hide className="flex flex-col gap-2 rounded-xl bg-card p-4 dark:shadow-sm">
      <div className="flex min-h-10 items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">이 종목 이야기</h3>
        <button type="button" data-testid="forum-block-more" onClick={() => open(post ? ticker.toUpperCase() : undefined)} className="tap-row flex min-h-10 items-center gap-0.5 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">
          전체 보기 <ChevronRight aria-hidden className="size-3.5" />
        </button>
      </div>
      <p data-testid="forum-readonly" role="status" className="text-xs text-muted-foreground text-pretty">{READONLY_LINE}</p>
      {state.status === "loading" && <div data-testid="forum-block-loading" aria-hidden className="h-24 rounded-lg bg-muted/60 motion-safe:animate-pulse" />}
      {post && <PostCard post={post} today={today} clampIssue facts={<ForumFactsLine facts={facts} />} />}
      {state.status === "ready" && !post && (
        <div data-testid="forum-empty" className="flex flex-col gap-1.5 rounded-lg bg-muted/40 p-3">
          <p className="text-sm font-semibold">{EMPTY_TITLE}</p>
          <p className="text-xs text-muted-foreground text-pretty">{domestic ? EMPTY_DOMESTIC : EMPTY_OVERSEAS}</p>
          <button type="button" onClick={() => open()} className="tap-row min-h-10 self-start text-sm font-medium text-foreground underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50">{OTHER_ROOMS}</button>
        </div>
      )}
    </section>
  );
}
