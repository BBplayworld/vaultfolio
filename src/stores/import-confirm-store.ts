import { create } from "zustand";

// #462(5.219) 가져오기 확인 요청 — 동기화 연결 상태는 항상, 미연결(5.220)은 호출부가 요청할 때만 확인창을 거친다.
// 호스트(ImportConfirmHost)가 구독해 AlertDialog로 연다. armed로 문구만 나눈다.
interface ImportConfirmState {
  pending: (() => void) | null; // 확인 시 실행할 가져오기 적용 함수 (null = 닫힘)
  armed: boolean; // 동기화 연결 기기 여부 — 확인창 문구 분기용
  kind: "file" | "share" | "restore"; // 문구 종류 — 파일 가져오기(기본) / 공유 링크 받기(5.236) / 보관본 복원(5.249)
  evictAt: string | null; // 이번 바꾸기로 지워질 가장 오래된 보관본의 보관 시각(ISO) — 있으면 확인창에 밀림 안내 1줄(5.249)
  onCancel: (() => void) | null; // 취소 시 1회 실행(확인 후 닫힘에서는 호출 안 함)
  confirm: () => void;
  cancel: () => void;
}

export const useImportConfirmStore = create<ImportConfirmState>((set, get) => ({
  pending: null,
  armed: false,
  kind: "file",
  evictAt: null,
  onCancel: null,
  confirm: () => {
    const run = get().pending;
    set({ pending: null, onCancel: null });
    run?.();
  },
  cancel: () => {
    const cb = get().onCancel;
    set({ pending: null, onCancel: null });
    cb?.();
  },
}));

/**
 * 연결(armed)이면 확인 대기로 넘긴다(5.219). 미연결은 confirmUnlinked일 때만 확인(5.220) —
 * 웰컴처럼 덮어쓸 기존 데이터가 없는 호출부는 지정하지 않아 현행과 동일하게 즉시 실행.
 */
export function requestImport(armed: boolean, run: () => void, opts?: { confirmUnlinked?: boolean; kind?: "file" | "share" | "restore"; evictAt?: string | null; onCancel?: () => void }): void {
  if (!armed && !opts?.confirmUnlinked) { run(); return; }
  useImportConfirmStore.setState({ pending: run, armed, kind: opts?.kind ?? "file", evictAt: opts?.evictAt ?? null, onCancel: opts?.onCancel ?? null });
}
