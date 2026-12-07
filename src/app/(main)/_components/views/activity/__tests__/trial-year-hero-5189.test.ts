// 5.189 D4 — 체험 연 Hero 빈칸. 체험은 스냅샷 쓰기가 막혀 올해 '자동' 항목이 생기지 않아
// `올해 순자산이 기록되면 2025년 말과 비교해 드려요`만 보였다. 표시용으로만 올해 항목(지금 순자산)을 더한다(저장 0).
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { withDisplayCurrentYear } from "@/lib/asset/yearly-auto";
import { yearlyHeroNoCurrentYear } from "../net-asset-chart";
import { buildYearSettlementModel } from "../year-settlement-block";
import { materializeDemo } from "@/lib/preview/demo-payload";
import { computeAssetCost, computeNetAsset } from "@/contexts/asset-data-context";
import type { AssetData, DailyAssetSnapshot, MonthlyAssetSnapshot, YearlyNetAsset } from "@/types/asset";

const TODAY = "2026-11-30";
const RATES = { USD: 1430, JPY: 925 };

describe("withDisplayCurrentYear", () => {
  const list: YearlyNetAsset[] = [{ year: 2025, netAsset: 505_840_000, note: "데모" }];
  it("올해 항목이 없으면 지금 순자산(원 반올림)으로 '자동' 항목을 더한 사본, 입력은 그대로", () => {
    const out = withDisplayCurrentYear(list, 2026, 550_699_200.4, { append: true });
    expect(out).toEqual([...list, { year: 2026, netAsset: 550_699_200, note: "자동" }]);
    expect(list).toHaveLength(1);
  });
  it("올해 항목이 있으면 netAsset만 지금 값(원 반올림)으로 바꾼 사본, 원본·year·note 불변(5.248)", () => {
    const has = [...list, { year: 2026, netAsset: 1, note: "자동" }];
    const out = withDisplayCurrentYear(has, 2026, 9.6);
    expect(out).toEqual([list[0], { year: 2026, netAsset: 10, note: "자동" }]);
    expect(out).not.toBe(has);
    expect(has[1].netAsset).toBe(1);
    expect(withDisplayCurrentYear(has, 2026, 9, { append: true })[1].netAsset).toBe(9);
  });
  it("올해 없음 + append 꺼짐 → 같은 배열(운영 빈 상태 유지)", () => {
    expect(withDisplayCurrentYear(list, 2026, 9)).toBe(list);
  });
  it("올해보다 뒤 항목이 있으면 같은 배열", () => {
    const later = [{ year: 2027, netAsset: 1 }];
    expect(withDisplayCurrentYear(later, 2026, 9)).toBe(later);
    expect(withDisplayCurrentYear(later, 2026, 9, { append: true })).toBe(later);
  });
  it("빈 목록이면 올해 1건(비교 대상 없음 — Hero는 기존 '작년 말 순자산 넣기' 경로)", () => {
    expect(withDisplayCurrentYear([], 2026, 5, { append: true })).toEqual([{ year: 2026, netAsset: 5, note: "자동" }]);
  });
});

describe("체험 데모 연 Hero — 2025년 말 대비 숫자와 올해 결산 블록", () => {
  const raw = JSON.parse(readFileSync(path.resolve(__dirname, "../../../../../../lib/preview/demo-data.json"), "utf8"));
  const p = materializeDemo(raw, TODAY) as unknown as { assetData: AssetData; snapshots: { monthly: MonthlyAssetSnapshot[]; daily: DailyAssetSnapshot[] } };
  const n = computeNetAsset(p.assetData, RATES);
  const summary = { ...n, ...computeAssetCost(p.assetData, RATES) } as never;

  it("앞: 올해 항목 없음 → 안내 문구 상태(qa-facts D4 재현)", () => {
    expect(yearlyHeroNoCurrentYear(p.assetData.yearlyNetAssets.at(-1)?.year, 2026)).toBe(true);
  });

  it("뒤: 올해 항목(지금 순자산)이 생겨 Hero = 지금 − 2025년 말, 결산 모델 증감도 같다", () => {
    const list = withDisplayCurrentYear(p.assetData.yearlyNetAssets, 2026, n.netAsset, { append: true });
    expect(yearlyHeroNoCurrentYear(list.at(-1)?.year, 2026)).toBe(false);
    const data = { ...p.assetData, yearlyNetAssets: list };
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${TODAY}T03:00:00Z`));
    try {
      const model = buildYearSettlementModel({ assetData: data, monthly: p.snapshots.monthly, daily: p.snapshots.daily, rates: RATES, exchangeHistory: {}, summary, today: TODAY });
      expect(model).not.toBeNull();
      expect(model!.target.year).toBe(2026);
      expect(model!.target.start?.year).toBe(2025);
      expect(model!.total).toBe(Math.round(n.netAsset) - 525_680_000); // 5.193 #398 A: 작년 말 값 505,840,000 → 527,300,000(기록 전 기간 행이 연 증감보다 작게) / 5.198 #410: 비중 재조정(부동산 ×0.8075·주담대 추가·금융 ↑)으로 525,680,000
    } finally {
      vi.useRealTimers();
    }
  });
});
