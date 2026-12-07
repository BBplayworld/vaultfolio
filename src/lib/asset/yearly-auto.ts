// 연 탭 '작년 말' 값이 앱 자동 기록인지 알리는 캡션·고치기 폼 기본값(#99 p2-2). 순수 함수, 저장 호출 없음.
import type { MonthlyAssetSnapshot, YearlyNetAsset } from "@/types/asset";

export interface YearlyAutoCaption {
  year: number;
  /** 확신할 때만 "M/D", 아니면 null(날짜 없는 문구) */
  date: string | null;
}

/** Hero 비교 기준(prev)의 note가 "자동"일 때만. 날짜 = 그해 마지막 월 스냅샷의 date + netAsset이 연 값과 같을 때 */
export function yearlyAutoCaption(prev: YearlyNetAsset | null, monthly: MonthlyAssetSnapshot[]): YearlyAutoCaption | null {
  if (!prev || prev.note !== "자동") return null;
  const inYear = monthly.filter((s) => s.month.startsWith(`${prev.year}-`)).sort((a, b) => a.month.localeCompare(b.month));
  const last = inYear[inYear.length - 1];
  if (!last?.date || last.netAsset !== prev.netAsset) return { year: prev.year, date: null };
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(last.date);
  return { year: prev.year, date: m ? `${Number(m[1])}/${Number(m[2])}` : null };
}

export function yearlyAutoCaptionText(c: YearlyAutoCaption): string {
  return c.date ? `${c.year}년 말 값은 ${c.date} 기록이에요` : `${c.year}년 말 값은 자동으로 기록된 값이에요`;
}

/** 수정 폼 기본값 — 지난 연도 '자동' 항목은 메모를 빈 칸으로 시작(저장 = 확정). 올해 항목·수동 항목은 그대로 */
export function yearlyEditDefaults(editData: YearlyNetAsset, currentYear: number): YearlyNetAsset {
  return editData.note === "자동" && editData.year < currentYear ? { ...editData, note: "" } : editData;
}

/**
 * 연 탭 표시용 올해 끝값(5.189 D4 → 5.248 #535) — 운영·체험이 함께 쓴다. 저장 호출 없음, 입력 배열 불변.
 * - 올해 항목이 있으면 netAsset만 지금 순자산(원 반올림)으로 바꾼 사본(year·note 유지). 저장된 종가 값 대신 홈·일 탭과 같은 값.
 * - 올해 항목이 없으면 `append: true`일 때만 지금 순자산 '자동' 항목을 더한다(체험: 스냅샷 쓰기가 막혀 항목이 없음). 운영은 기본 꺼짐.
 * - 올해보다 뒤 항목이 있으면(기기 시계 이상) 입력 그대로(같은 배열).
 */
export function withDisplayCurrentYear(list: YearlyNetAsset[], year: number, netAsset: number, opts?: { append?: boolean }): YearlyNetAsset[] {
  if (list.some((y) => y.year > year)) return list;
  const idx = list.findIndex((y) => y.year === year);
  if (idx >= 0) return list.map((y, i) => (i === idx ? { ...y, netAsset: Math.round(netAsset) } : y));
  if (!opts?.append) return list;
  return [...list, { year, netAsset: Math.round(netAsset), note: "자동" }];
}
