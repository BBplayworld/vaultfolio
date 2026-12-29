"use client";

// 종목 이야기 feed 훅(5.277 #616) — 모듈 메모리 1회 공유(타일·블록·방), 저장소 0. 체험은 예시 글, 그 밖은 /api/forum/feed(질의 0)
import { useEffect, useSyncExternalStore } from "react";
import { getFeedSnapshot, getServerFeedSnapshot, loadFeed, subscribeFeed, type FeedState } from "@/lib/forum/client";

export function useForumFeed(): FeedState {
  const state = useSyncExternalStore(subscribeFeed, getFeedSnapshot, getServerFeedSnapshot);
  useEffect(() => {
    if (state.status === "loading") void loadFeed();
  }, [state.status]);
  return state;
}
