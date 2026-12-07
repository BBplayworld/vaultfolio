import { create } from "zustand";

// 5.249(#538) [불러오기·복원하기] 흐름 상태 — 1단계(출처 고르기) → 2단계(미리보기). UI 상태일 뿐 저장 0.
// ToolMenuPage가 구독해 step이 있으면 메뉴 대신 해당 화면을 그린다. 보관 알림 [보기]·완료 토스트 [되돌리기]는
// 이 store에 보관본 미리보기를 열어 두고 더보기로 이동한다(RestoreEntryHost).
export type RestoreSource =
  | { kind: "file"; name: string; payload: unknown }
  | { kind: "archive"; at: string };

interface RestoreFlowState {
  step: "source" | "preview" | null;
  source: RestoreSource | null;
  /** 미리보기에서 뒤로 갔을 때 1단계로 갈지(source) 흐름을 닫을지(direct — 알림·토스트로 바로 진입) */
  from: "source" | "direct";
  openSource: () => void;
  openPreview: (source: RestoreSource, from?: "source" | "direct") => void;
  back: () => void;
  close: () => void;
}

export const useRestoreFlowStore = create<RestoreFlowState>((set, get) => ({
  step: null,
  source: null,
  from: "source",
  openSource: () => set({ step: "source", source: null, from: "source" }),
  openPreview: (source, from = "source") => set({ step: "preview", source, from }),
  back: () => {
    const { step, from } = get();
    if (step === "preview" && from === "source") set({ step: "source", source: null });
    else set({ step: null, source: null });
  },
  close: () => set({ step: null, source: null, from: "source" }),
}));
