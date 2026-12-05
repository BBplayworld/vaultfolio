import { create } from "zustand";

// #462(5.219) 가져오기 확인 요청 — 동기화 연결 상태에서만 확인창을 거친다. 호스트(ImportConfirmHost)가 구독해 AlertDialog로 연다.
interface ImportConfirmState {
  pending: (() => void) | null; // 확인 시 실행할 가져오기 적용 함수 (null = 닫힘)
  confirm: () => void;
  cancel: () => void;
}

export const useImportConfirmStore = create<ImportConfirmState>((set, get) => ({
  pending: null,
  confirm: () => {
    const run = get().pending;
    set({ pending: null });
    run?.();
  },
  cancel: () => set({ pending: null }),
}));

/** 연결(armed)이면 확인 대기로 넘기고, 아니면 즉시 실행(현행과 동일). */
export function requestImport(armed: boolean, run: () => void): void {
  if (!armed) { run(); return; }
  useImportConfirmStore.setState({ pending: run });
}
