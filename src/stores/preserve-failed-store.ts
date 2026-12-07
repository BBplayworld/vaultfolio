import { create } from "zustand";

// #534(5.247) S6 — 교체 전 보관본(복사)을 만들지 못했을 때 원문 파일 내려받기를 요구하는 확인창 상태.
// 호스트(PreserveFailedHost)가 구독해 AlertDialog로 연다. retry는 내려받은 뒤 같은 작업을 다시 시도하는 함수(없으면 닫기만).
interface PreserveFailedState {
  open: boolean;
  retry: (() => void) | null;
  show: (retry?: () => void) => void;
  /** 자동 동기화용 — 같은 세션에서 이미 띄웠으면 다시 띄우지 않는다(저장 공간이 거의 찬 기기에서 60초 폴링마다 반복 방지). 동기화가 한 번 성공하면 다시 허용 */
  showOnceForSync: () => void;
  resetSyncShown: () => void;
  close: () => void;
}

let syncShown = false;
export const usePreserveFailedStore = create<PreserveFailedState>((set) => ({
  open: false,
  retry: null,
  show: (retry) => set({ open: true, retry: retry ?? null }),
  showOnceForSync: () => { if (syncShown) return; syncShown = true; set({ open: true, retry: null }); },
  resetSyncShown: () => { syncShown = false; },
  close: () => set({ open: false, retry: null }),
}));
