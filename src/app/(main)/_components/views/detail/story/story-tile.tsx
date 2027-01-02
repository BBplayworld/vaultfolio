"use client";

// 상세·주식 `이야기` 입구 타일(5.280) — 입구는 이 1곳뿐. 보조 줄은 고정 문구(금액·글 내용 미리보기 0). stock-tools는 공개 여부(storyVisible)일 때만 그린다.
import { MessagesSquare } from "lucide-react";
import { track } from "@/lib/analytics/ga";
import { useAssetNavigation } from "../../../layout/navigation/navigation-context";
import { ToolTile } from "../../../layout/ui/tool-tile";
import { markStoryFromHome } from "./use-story-entry";

export function StoryTile() {
  const { navigate } = useAssetNavigation();
  return (
    <ToolTile
      icon={MessagesSquare}
      name="이야기"
      testId="stock-tool-story"
      onClick={() => {
        track("feature_use", { category: "story_tile" });
        markStoryFromHome(false);
        navigate({ type: "detail", tab: "stocks-story" });
      }}
    >
      <span className="truncate">함께 이야기해요</span>
    </ToolTile>
  );
}
