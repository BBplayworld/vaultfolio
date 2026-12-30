"use client";

// 홈 상단 상시 진입(5.280 ui v8 §4) — A. TopBar 아이콘(StoryEntryButton) · B. 자산 카드 위 소개 줄(HomeStoryLine).
// 공통 조건: 공개 범위(storyVisible)·자산 있음·공유받은 데이터 아님. 금액·권유 문구 0, 순자산 위계를 건드리지 않는다.
import { ChevronRight, MessagesSquare, X } from "lucide-react";
import { useEffect, useState } from "react";
import { track } from "@/lib/analytics/ga";
import { storyVisible } from "@/lib/forum/story/audit-flag";
import { HEADER_ENTRY_BTN_GHOST, HEADER_ICON_BTN } from "../../../header-menu/menu-styles";
import { useAssetNavigation } from "../../../layout/navigation/navigation-context";
import { markStoryFromHome, useStoryEntryFlags } from "./use-story-entry";

/** 공개 여부 — hydration 일치를 위해 마운트 뒤에 읽는다 */
function useStoryOpen(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => { setOn(storyVisible()); }, []);
  return on;
}

function useGoStory() {
  const { navigate } = useAssetNavigation();
  return () => {
    track("feature_use", { category: "story_home" });
    markStoryFromHome(true);
    navigate({ type: "detail", tab: "stocks-story" });
  };
}

export function StoryEntryButton() {
  const open = useStoryOpen();
  const { ready, visited } = useStoryEntryFlags();
  const go = useGoStory();
  if (!open || !ready) return null;
  return (
    <button type="button" onClick={go} aria-label="이야기" title="이야기" data-testid="top-bar-story" className={`${HEADER_ICON_BTN} ${HEADER_ENTRY_BTN_GHOST} sm:w-auto sm:gap-1.5 sm:px-3`}>
      <MessagesSquare aria-hidden className="size-6" />
      <span className="hidden text-sm font-bold sm:inline">이야기</span>
      {!visited && <span aria-hidden data-testid="top-bar-story-dot" className="absolute right-1.5 top-1.5 size-2 rounded-full bg-brand sm:right-1 sm:top-1.5" />}
    </button>
  );
}

/** 자산 카드 위 소개 줄 — X 또는 이야기 첫 진입 뒤 영구 숨김. showable=false(첫 저장 당일·체험 모드)면 그리지 않는다 */
export function HomeStoryLine({ showable }: { showable: boolean }) {
  const open = useStoryOpen();
  const { ready, promoSeen, dismissPromo } = useStoryEntryFlags();
  const go = useGoStory();
  if (!showable || !open || !ready || promoSeen) return null;
  return (
    <div data-testid="home-story-line" data-screenshot-hide className="-mb-2 flex min-h-12 items-center rounded-xl bg-muted/50 lg:col-span-2">
      <button type="button" onClick={go} className="tap-row flex min-h-12 min-w-0 flex-1 items-center gap-2 self-stretch rounded-l-xl px-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
        <MessagesSquare aria-hidden className="size-5 shrink-0 text-brand" />
        <span className="min-w-0 truncate text-sm font-bold">내 투자 고민, 함께 나눠요<span className="hidden font-normal text-muted-foreground sm:inline"> · AI 가상 투자자도 이야기해요</span></span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </button>
      <button type="button" aria-label="소개 닫기" data-testid="home-story-dismiss" onClick={dismissPromo} className="tap-icon grid size-10 shrink-0 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/50"><X aria-hidden className="size-4" /></button>
    </div>
  );
}
