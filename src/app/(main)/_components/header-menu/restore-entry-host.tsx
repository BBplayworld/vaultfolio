"use client";

// 5.249(#538) 복원 진입 호스트 — (main) layout에 1개 상시 마운트, DOM 0.
//  - 보관 알림: 조용히 보관된 순간(pull 제거·다른 창 병합·마이그레이션·연결) sonner info 1개(고정 id, 8초) + [보기] → 그 보관본의 2단계
//  - 'open-restore-preview' 이벤트(완료 토스트 [되돌리기]): 더보기로 이동해 해당 보관본의 2단계를 연다(바로 바꾸지 않음)
//  - 더보기를 벗어나면 복원 흐름 상태를 닫는다
import { useEffect } from "react";
import { toast } from "sonner";
import { onArchiveSaved, readArchivedRaw } from "@/lib/asset/asset-storage";
import { useRestoreFlowStore } from "@/stores/restore-flow-store";
import { useAssetNavigation } from "../layout/navigation/navigation-context";

import { ARCHIVE_SAVED_TOAST_ID } from "@/lib/toast-ids";
export { ARCHIVE_SAVED_TOAST_ID };

// 브라우저·하드웨어 뒤로가기 동기화(#525 하위 화면 패턴) — 1단계·2단계 진입 때 history를 push해 popstate로 한 단계씩 되돌린다.
// 같은 URL(#more)을 push하므로 화면(view)은 그대로고 흐름 상태만 바뀐다. 저장 0.
let pushed = 0;
let ignorePop = 0;
const depthOf = (step: "source" | "preview" | null, from: "source" | "direct") => (step === null ? 0 : step === "preview" && from === "source" ? 2 : 1);

/** 상단바 뒤로 — history가 쌓여 있으면 한 단계 pop(popstate가 상태를 맞춘다), 아니면 상태만 한 단계 되돌린다 */
export function restoreGoBack() {
  if (pushed > 0 && typeof window !== "undefined") window.history.back();
  else useRestoreFlowStore.getState().back();
}
/** 더보기를 벗어났을 때 — 쌓인 history는 그대로 두고 카운터만 비운다 */
export function resetRestoreHistory() { pushed = 0; }

const REWIND_FALLBACK_MS = 500;
/**
 * 바꾸기 완료(5.250, #541) — 흐름이 쌓은 #more 기록(1~2칸)을 먼저 되감은 뒤 done을 부른다(쌓인 게 없으면 바로).
 * history.go는 비동기라, popstate를 모든 리스너가 처리한 다음(setTimeout 0)에 done을 불러야 이어지는 navigate(home)의
 * pushState가 되감긴 자리(더보기) 위에 쌓인다 → 뒤로 1회 = 더보기, 2회 = 더보기 진입 전 화면.
 * 카운터를 먼저 비워 깊이 맞추기(syncRestoreHistory)가 go를 또 부르지 않는다(5.249 U-1: 홈 도착 후 더보기로 되돌아가지 않음).
 */
export function rewindRestoreHistory(done: () => void) {
  const n = pushed;
  pushed = 0;
  if (n === 0 || typeof window === "undefined") { done(); return; }
  let settled = false;
  const settle = () => {
    if (settled) return;
    settled = true;
    window.removeEventListener("popstate", onRewound);
    clearTimeout(fallback);
    done();
  };
  const onRewound = () => { setTimeout(settle, 0); };
  // popstate가 오지 않는 환경(되감을 기록이 없음) 대비 — 무시 카운터를 되돌리고 그대로 진행
  const fallback = setTimeout(() => { if (!settled) ignorePop = Math.max(0, ignorePop - 1); settle(); }, REWIND_FALLBACK_MS);
  window.addEventListener("popstate", onRewound);
  ignorePop += 1; // 이 되감기의 popstate는 흐름 뒤로가기가 아니다
  window.history.go(-n);
}

/** 흐름 상태 → history 깊이 맞추기(진입 시 push, 앱 안 뒤로 시 go(-n)) */
export function syncRestoreHistory(step: "source" | "preview" | null, from: "source" | "direct") {
  const want = depthOf(step, from);
  if (want > pushed) {
    for (; pushed < want; pushed++) window.history.pushState(null, "", window.location.href);
  } else if (want < pushed) {
    const diff = pushed - want;
    pushed = want;
    ignorePop += 1;
    window.history.go(-diff);
  }
}
/** popstate — 브라우저·하드웨어 뒤로면 흐름을 한 단계 되돌린다(앱이 부른 go의 popstate는 건너뜀) */
export function onRestorePop() {
  if (ignorePop > 0) { ignorePop -= 1; return; }
  if (pushed === 0) return;
  pushed -= 1; // 브라우저·하드웨어 뒤로 = history 한 칸 이미 이동
  useRestoreFlowStore.getState().back();
}

export function RestoreEntryHost() {
  const { view, navigate } = useAssetNavigation();

  useEffect(() => {
    const open = (at: string) => {
      useRestoreFlowStore.getState().openPreview({ kind: "archive", at }, "direct");
      navigate({ type: "more" });
    };
    const onEvent = (ev: Event) => {
      const at = (ev as CustomEvent<{ at?: string }>).detail?.at;
      if (at) open(at);
    };
    window.addEventListener("open-restore-preview", onEvent);
    const off = onArchiveSaved(() => {
      // 방금 쌓인 보관본 = 가장 최근 항목
      const latest = readArchivedRaw()[0];
      toast.info("이전 상태를 보관했어요", {
        id: ARCHIVE_SAVED_TOAST_ID,
        duration: 8000,
        ...(latest ? { action: { label: "보기", onClick: () => open(latest.at) } } : {}),
      });
    });
    return () => { window.removeEventListener("open-restore-preview", onEvent); off(); };
  }, [navigate]);

  // 흐름 상태 → history 깊이 맞추기(진입 시 push, 앱 안 뒤로 시 go(-n))
  const step = useRestoreFlowStore((s) => s.step);
  const from = useRestoreFlowStore((s) => s.from);
  useEffect(() => { syncRestoreHistory(step, from); }, [step, from]);
  useEffect(() => {
    window.addEventListener("popstate", onRestorePop);
    return () => window.removeEventListener("popstate", onRestorePop);
  }, []);

  const type = view.type;
  useEffect(() => {
    if (type !== "more") { resetRestoreHistory(); useRestoreFlowStore.getState().close(); }
  }, [type]);
  return null;
}
