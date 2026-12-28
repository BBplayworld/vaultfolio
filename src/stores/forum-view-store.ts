import { create } from "zustand";

// 종목 이야기 화면 진입 대상(5.277 #616) — 종목 한 장 블록이 그 종목 글을 펼친 채 열 때 쓴다(xray-view-store와 같은 1회 소비 패턴, 저장·해시 0)
interface ForumViewState {
  openTicker: string | null;
  setOpenTicker: (t: string) => void;
  clear: () => void;
}

export const useForumViewStore = create<ForumViewState>((set) => ({
  openTicker: null,
  setOpenTicker: (t) => set({ openTicker: t }),
  clear: () => set({ openTicker: null }),
}));
