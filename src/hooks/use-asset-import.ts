"use client";

import { useRef, useState } from "react";
import { track } from "@/lib/analytics/ga";
import { toast } from "sonner";
import { importAssetData, hasAnyAssets, PreserveRequiredError } from "@/lib/asset/asset-storage";
import { usePreserveFailedStore } from "@/stores/preserve-failed-store";
import { useProfitBasisStore } from "@/stores/profit-basis-store";
import { skipAllTutorialSteps } from "@/lib/local-storage";
import { tutorialStore } from "@/stores/tutorial/tutorial-store";
import { useAssetData, notifyAssetUserEdit } from "@/contexts/asset-data-context";
import { useCloudSync } from "@/lib/cloud-sync/cloud-sync-provider";
import { requestImport } from "@/stores/import-confirm-store";
import { useAssetNavigation } from "@/app/(main)/_components/layout/navigation/navigation-context";

/**
 * 자산 데이터 가져오기(JSON) 공용 훅 — tool-menu·welcome-guide 공유.
 * 숨김 file input ref와 핸들러를 반환한다.
 * confirmUnlinked: 동기화 미연결 기기도 기존 자산이 있으면 확인창을 거친다(더보기, 5.220). 웰컴은 지정하지 않는다.
 */
export function useAssetImport(opts?: { confirmUnlinked?: boolean }) {
  const { bumpSnapshotVersion, initAndSync, assetData } = useAssetData();
  const { navigate } = useAssetNavigation();
  const cs = useCloudSync();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isImporting, setIsImporting] = useState(false);

  const openFilePicker = () => fileInputRef.current?.click();

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (fileInputRef.current) fileInputRef.current.value = ""; // 같은 파일 재선택 허용(확인 대기 중에도 file 참조는 유지)
    // 동기화 연결(armed) 상태면 확인창 통과 후에만 적용 — 취소 시 apply·push 0 (#462)
    // 미연결은 덮어쓸 자산이 있을 때만(opt-in) 같은 확인창 — 가져오기 적용·push 동작은 그대로(5.220)
    requestImport(cs.status === "armed", () => { void runImport(file); }, { confirmUnlinked: !!opts?.confirmUnlinked && hasAnyAssets(assetData) });
  };

  const runImport = async (file: File) => {
    setIsImporting(true);
    try {
      const { assetData: imported, snapshotRestored, physicalKept } = await importAssetData(file);
      useProfitBasisStore.getState().hydrate(); // 복원된 종가 기준 옵션을 store에 반영
      notifyAssetUserEdit(); // 파일 가져오기는 사용자 행동 — 동기화 push 트리거
      toast.success("자산 데이터를 불러왔습니다.");
      track("data_action", { method: "import", result: "success" });
      if (snapshotRestored) toast.info("순자산 히스토리(일별·월별)도 복원되었습니다.");
      if (physicalKept) toast.info("실물 자산은 기존 값을 유지했어요."); // 구 백업엔 실물이 없어 로컬 값을 지키는 경우
      bumpSnapshotVersion(); // 차트(useDailySnapshots/useMonthlySnapshots) localStorage 재구독 트리거
      skipAllTutorialSteps();
      tutorialStore.getState().initTutorial();
      navigate({ type: "home" }); // 가져오기 후 항상 홈으로 (웰컴/더보기 등 어느 화면에서 들어와도)
      void initAndSync(imported); // 주식 현재가 갱신은 백그라운드 처리
    } catch (error) {
      if (error instanceof PreserveRequiredError) {
        // 교체 전 원문 보관본을 만들지 못했다(S6) — 자산은 그대로 두고, 파일로 내려받은 뒤 같은 가져오기를 다시 시도
        usePreserveFailedStore.getState().show(() => { void runImport(file); });
        return;
      }
      console.error("[데이터 가져오기 실패]:", error);
      toast.error("데이터 가져오기에 실패했습니다. 파일 형식을 확인해주세요.");
      track("data_action", { method: "import", result: "fail" });
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return { fileInputRef, isImporting, openFilePicker, handleFileChange };
}
