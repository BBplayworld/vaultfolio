// 5.202 #421 홈 7일 막대 오늘 칸 = Hero 순자산(C65) — qa 패턴표 9행(qa-defects D1)
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/app/(main)/_components/layout/navigation/navigation-context", () => ({
  useAssetNavigation: () => ({ navigate: () => {} }),
}));

import { computeNetAsset, computeSnapshotRow, refreshTodayDailyRow } from "@/contexts/asset-data-context";
import { readDailySnapshots } from "@/lib/asset/snapshot-storage";
import { STORAGE_KEYS } from "@/lib/asset/asset-storage";
import { WeekTrendCard } from "@/app/(main)/_components/views/home/dashboard";
import { formatNarrowKRW } from "@/lib/number-utils";
import { weekTrendDisplay } from "../home-today";
import type { AssetData, DailyAssetSnapshot, Stock } from "@/types/asset";
import type { ProfitRefResponse } from "@/app/api/finance/profit/route";

const RATES = { USD: 1400, JPY: 900 };
const TODAY = "2026-12-04"; // 금

function installStorage() {
  const m = new Map<string, string>();
  vi.stubGlobal("window", {});
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
    clear: () => m.clear(),
  });
  return m;
}

// 오늘 등록한 국내 주식 1종목: 장중 현재가 926,700 / 전일 종가 884,000
const stock = (o: Partial<Stock> = {}): Stock => ({
  id: "s1", category: "domestic", name: "A", ticker: "000001", quantity: 10,
  averagePrice: 800_000, currentPrice: 926_700, currency: "KRW", purchaseDate: "2026-01-01", ...o,
} as Stock);
const data = (cash = 0): AssetData => ({
  realEstate: [], stocks: [stock()], crypto: [],
  cash: cash > 0 ? [{ id: "c1", type: "bank", name: "계좌", balance: cash, currency: "KRW" }] : [],
  loans: [], yearlyNetAssets: [], transactions: [], cashTransactions: [], loanTransactions: [], cryptoTransactions: [], physicalAssets: [],
  lastUpdated: `${TODAY}T01:00:00.000Z`, nickname: "",
} as unknown as AssetData);
const REF = { "000001": { refPrice: 884_000 } } as unknown as ProfitRefResponse;

const row = (date: string, netAsset: number) => ({ date, netAsset, financialAsset: netAsset }) as DailyAssetSnapshot;
const SIX = ["2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03"].map((d, i) => row(d, 10_000_000 + i * 100_000));

describe("weekTrendDisplay 패턴표", () => {
  it("1 평일 장중 첫날, 주식만: 저장 884만 → 표시 926만 = Hero (쓰기→저장소→재읽기→렌더)", () => {
    const m = installStorage();
    const r = computeSnapshotRow(data(), RATES, REF);
    m.set(STORAGE_KEYS.dailySnapshots, JSON.stringify([{ date: TODAY, netAsset: r.netAsset, financialAsset: r.financialAsset, ...r.enrich }]));
    const snaps = readDailySnapshots() as DailyAssetSnapshot[];
    const hero = computeNetAsset(data(), RATES).netAsset;
    expect(snaps[0].netAsset).toBe(8_840_000);
    const html = renderToStaticMarkup(<WeekTrendCard snapshots={weekTrendDisplay(snaps, TODAY, hero)} />);
    expect(html).toContain("926만");
    expect(html).not.toContain("884만");
    // 저장값 불변
    expect((readDailySnapshots() as DailyAssetSnapshot[])[0].netAsset).toBe(8_840_000);
  });
  it("2 장중 + 현금 300만 입금: 0.11억 → 0.12억 = Hero", () => {
    const m = installStorage();
    const r = computeSnapshotRow(data(), RATES, REF);
    m.set(STORAGE_KEYS.dailySnapshots, JSON.stringify([{ date: TODAY, netAsset: r.netAsset, financialAsset: r.financialAsset, ...r.enrich }]));
    expect(refreshTodayDailyRow(data(3_000_000), RATES, REF, TODAY)).toBe(true);
    const snaps = readDailySnapshots() as DailyAssetSnapshot[];
    const hero = computeNetAsset(data(3_000_000), RATES).netAsset;
    expect(snaps[0].netAsset).toBe(11_840_000);
    const shown = weekTrendDisplay(snaps, TODAY, hero);
    expect(formatNarrowKRW(shown[0].netAsset)).toBe("0.12억");
    expect(renderToStaticMarkup(<WeekTrendCard snapshots={shown} />)).toContain("0.12억");
  });
  it.each([
    ["3 장중 출금 동반(현금 −100만 → 같은 날 매수)", 9_500_000, 9_812_000],
    ["4 대출 상환(순자산 불변, 종가 기준 행)", 9_000_000, 9_420_000],
    ["5 16:00 이후·토요일(refPrice ≈ 현재가)", 9_267_000, 9_267_000],
    ["6 주식 0건(현금·부동산·대출만)", 5_000_000, 5_000_000],
  ])("%s: 오늘 칸 = Hero", (_n, saved, hero) => {
    const out = weekTrendDisplay([...SIX, row(TODAY, saved)], TODAY, hero);
    expect(out[6].netAsset).toBe(hero);
  });
  it("7 일요일(마지막 행 = 토요일): 저장값 유지", () => {
    const sat = [...SIX.slice(1), row("2026-12-05", 9_000_000)];
    const out = weekTrendDisplay(sat, "2026-12-06", 9_999_999);
    expect(out).toEqual(sat);
  });
  it("8 KIS 점검으로 오늘 행 저장 스킵(마지막 = 어제): 저장값 유지(대체 금지)", () => {
    const out = weekTrendDisplay(SIX, TODAY, 12_345_678);
    expect(out).toEqual(SIX);
    expect(out).toHaveLength(6);
  });
  it("9 과거 6칸 저장값 그대로·높이 순서 = 값 순서, 입력 배열·행 객체 불변", () => {
    const input = [...SIX, row(TODAY, 9_000_000)];
    const frozen = JSON.stringify(input);
    const out = weekTrendDisplay(input, TODAY, 11_000_000);
    expect(out.slice(0, 6)).toEqual(SIX);
    expect(JSON.stringify(input)).toBe(frozen);
    const html = renderToStaticMarkup(<WeekTrendCard snapshots={out} />);
    const heights = [...html.matchAll(/style="height:([\d.]+)px"/g)].map((x) => Number(x[1])).filter((h) => h <= 72);
    const order = (a: number[]) => a.map((_, i) => i).sort((i, j) => a[i] - a[j]).join();
    expect(order(heights)).toBe(order(out.map((s) => s.netAsset)));
  });
  it("빈 기록은 빈 배열", () => {
    expect(weekTrendDisplay([], TODAY, 1)).toEqual([]);
  });
  it("배선: 홈 DailyNetAssetTrend가 Hero와 같은 getAssetSummary().netAsset·KST 오늘(weekToday)을 넘긴다", () => {
    const src = readFileSync(path.resolve(__dirname, "../../../app/(main)/_components/views/home/dashboard.tsx"), "utf8");
    expect(src).toContain("<WeekTrendCard snapshots={weekTrendDisplay(snapshots, weekToday(), getAssetSummary().netAsset)} />");
  });
});
