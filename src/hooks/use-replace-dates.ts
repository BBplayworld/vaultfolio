"use client";

// 복원·불러오기로 저장 상태를 통째로 바꾼 날짜 목록(5.250, #545) — 증감을 그리는 화면이 구간별로 replacedWithin에 넘긴다.
// 보관 원문은 클 수 있어 렌더마다 읽지 않고 snapshotVersion(저장·복원 때 증가)이 바뀔 때만 다시 읽는다. 저장 호출 0.
import { useMemo } from "react";
import { useAssetData } from "@/contexts/asset-data-context";
import { getReplaceDates } from "@/lib/asset/asset-storage";

export function useReplaceDates(): string[] {
  const { snapshotVersion } = useAssetData();
  return useMemo(() => (snapshotVersion >= 0 ? getReplaceDates() : []), [snapshotVersion]);
}
