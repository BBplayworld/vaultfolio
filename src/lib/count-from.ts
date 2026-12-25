// 카운트업 시작값(5.271 #603) — 실제 기준값만. 저장 0(스냅샷은 읽기만, 직전 값은 모듈 메모리).
// ① 상세 Hero = 마지막 일별 스냅샷(오늘 이전)의 같은 항목 값 ④ 이번 세션에서 마지막으로 본 값(필터 중·스냅샷 항목 없음)
import { useEffect, useState } from "react";
import type { DailyAssetSnapshot, SnapshotBreakdown } from "@/types/asset";
import { readDailySnapshots } from "@/lib/asset/snapshot-storage";
import { kstTodayString } from "@/lib/asset/import-inherit";

export type SnapshotCountKey = "stocks" | "realEstate" | "crypto" | "cash" | "loans" | "physical";

/** 오늘 이전 가장 최근 일별 스냅샷의 breakdown 항목 값 — 없거나 항목이 없으면 null(순수) */
export function snapshotCountFrom(snaps: DailyAssetSnapshot[], key: SnapshotCountKey, today: string): number | null {
  let best: DailyAssetSnapshot | null = null;
  for (const s of snaps) {
    if (!s.breakdown || s.date >= today) continue;
    if (!best || s.date > best.date) best = s;
  }
  const v = best?.breakdown?.[key as keyof SnapshotBreakdown];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

const lastSeen = new Map<string, number>();
export const countFromSession = {
  get: (id: string) => lastSeen.get(id),
  set: (id: string, v: number) => { lastSeen.set(id, v); },
  reset: () => lastSeen.clear(),
};

/**
 * 상세 Hero 시작값. snapshotKey가 있으면(필터 없는 전체 합계) 스냅샷, 없으면 이 세션에서 직전에 본 값(④).
 * 첫 렌더는 항상 최종값이라 이 값은 진입 효과에서만 쓰인다(hydration 안전).
 */
export function useDetailCountFrom(id: string, value: number, snapshotKey?: SnapshotCountKey): { from: number | null; once: boolean } {
  const [init] = useState(() => {
    const prev = countFromSession.get(id);
    if (snapshotKey) {
      const f = snapshotCountFrom(readDailySnapshots(), snapshotKey, kstTodayString());
      if (f !== null) return { from: f, once: true };
    }
    return { from: prev ?? null, once: false };
  });
  useEffect(() => { countFromSession.set(id, value); }, [id, value]);
  return init;
}
