"use client";

// 자산 변화 › 주식 탭의 기간 창(5.256 #565) — 전체 자산 탭이 고른 창(이름·구간·시작일·끝)을 그대로 받는다.
// 주식 탭 전용 기간 계산은 없다(전체 탭에 창이 없을 때의 명목 창만 예외 — 같은 달력 규칙): 일 = useDayHero, 주 = useWeekHero, 월 = pickSettlementMonth + resolveSettlementWindow, 연 = useYearHero.
// 주식 계산(시세·거래 반영)은 profit-chart가 이 창의 시작일 종가 → 끝(닫힌 창 = 끝일 종가, 진행 중 = 지금 현재가)으로 한다. 읽기 전용(저장·전송 0).
import { useMemo } from "react";
import { useAssetData } from "@/contexts/asset-data-context";
import { hasAnyAssets } from "@/lib/asset/asset-storage";
import { readDailySnapshots, readMonthlySnapshots } from "@/lib/asset/snapshot-storage";
import { formatSettlementPoint, pickFirstRecordStart, pickSettlementMonth, resolveSettlementWindow, settlementHeroRange, settlementWindowName } from "@/lib/report/settlement";
import type { ProfitBasis } from "@/lib/finance/profit-utils";
import type { AssetData, MonthlyAssetSnapshot } from "@/types/asset";
import { dayYesterday, useDayHero, type DayHero } from "./use-day-hero";
import { useWeekHero, type WeekHeroValue } from "./use-week-hero";
import { useYearHero, type YearHero } from "./use-year-hero";
import { weekSinceDate, weekStartDate, weekToday } from "./week-attribution";

/** 주식 탭 화면 기간(자산 변화 기간 탭과 1:1) */
export type StockPeriod = "daily" | "weekly" | "monthly" | "yearly";

/**
 * name·range·inProgress = 전체 자산 탭 Hero와 같은 값. from = 시작일(이 날 이하 마지막 종가), to = 닫힌 창의 끝일(null = 지금).
 * nominal = 전체 자산 탭에 창이 없어(기록 없음·부족·첫 달·전년 값 없음) 명목 창을 쓴 경우 — 주식 계산은 날짜만 있으면 되므로 안내로 바꾸지 않고
 * 전체 탭 규칙이 기록이 있을 때 고르는 날짜(어제·오늘−7일·전월 말일·작년 12/31)와 같은 형식의 구간으로 수익을 보여 준다(대표 결정 "현재 기능은 그대로")
 */
export interface StockWindow { name: string; range?: string; inProgress: boolean; from: string; to: string | null; nominal?: true }

/** 주식 Hero 이름 = 전체 자산 탭 이름 + ` 주식 수익` */
export const stockWindowTitle = (w: StockWindow): string => `${w.name} 주식 수익`;

const lastDayBefore = (month: string) => dayYesterday(`${month}-01`);

export function stockWindowFromDay(hero: DayHero, today: string): StockWindow {
  // 명목: 어제 → 지금(전체 탭이 어제 기록이 있을 때 쓰는 구간)
  if (hero.kind !== "ok") return { name: "오늘", range: "어제 → 지금", inProgress: false, from: dayYesterday(today), to: null, nominal: true };
  return { name: hero.title, range: hero.range, inProgress: false, from: hero.startDate, to: null };
}

export function stockWindowFromWeek({ hero, decomposed }: Pick<WeekHeroValue, "hero" | "decomposed">, today: string): StockWindow {
  // 명목: 오늘 − 7일 → 오늘(전체 탭 `최근 7일`의 달력 기준 weekSinceDate)
  if (hero.kind === "empty" || hero.kind === "insufficient" || !decomposed) {
    const from = weekSinceDate(today);
    return { name: "최근 7일", range: `${formatSettlementPoint(from)} → 오늘`, inProgress: false, from, to: null, nominal: true };
  }
  return { name: hero.title, range: hero.kind === "recent" ? hero.range : undefined, inProgress: false, from: weekStartDate(decomposed), to: null };
}

/** 월 — 전체 자산 월 탭의 기본 달(1~10일이고 지난달 기록이 21일 이후면 지난달 결산)과 같은 창. 달 화살표는 없다 */
export function stockWindowFromMonth({ monthly, hasAssets, today, firstRecord }: {
  monthly: MonthlyAssetSnapshot[]; hasAssets: boolean; today: string; firstRecord: MonthlyAssetSnapshot | null;
}): StockWindow {
  const month = pickSettlementMonth(monthly, today); // 기록이 없으면 이번 달
  const w = resolveSettlementWindow(monthly, month, today, firstRecord);
  const { name, inProgress } = settlementWindowName(w, today);
  if (monthly.length === 0 || !hasAssets || w.kind === "first_month" || !w.startDate) {
    // 명목: 기준 달의 전월 말일 → 끝(전체 탭 판정 그대로 — 이번 달이면 지금, 지난달 결산이면 그 달 기록일)
    const from = lastDayBefore(month);
    const to = w.end ? w.endDate : null;
    return { name, range: `${formatSettlementPoint(from)} → ${to ? formatSettlementPoint(to) : "오늘"}`, inProgress: to === null, from, to, nominal: true };
  }
  // 날짜 없는 옛 기록(`YYYY-MM 기록`)의 startDate·endDate는 그 달 말일 — 전체 탭 계산과 같은 폴백(snapshotDate)
  return { name, range: settlementHeroRange(w, today), inProgress, from: w.startDate, to: w.end ? w.endDate : null };
}

export function stockWindowFromYear(hero: YearHero, currentYear: number): StockWindow {
  if (hero.diff === null || !hero.fromDate) {
    // 명목: 작년 12/31 → 지금. 1/1~1/10 지난해 결산은 전체 탭 판정(resolveYearTarget)이 직전 해 값이 있을 때만 고르므로, 비교가 없으면 진행 중 해다
    return { name: `${currentYear}년`, range: `${currentYear - 1}년 말 → 오늘`, inProgress: true, from: `${currentYear - 1}-12-31`, to: null, nominal: true };
  }
  return { name: hero.title, range: hero.range, inProgress: hero.inProgress, from: hero.fromDate, to: hero.toDate };
}

const monthInputs = (assetData: AssetData, today: string) => ({
  monthly: readMonthlySnapshots(),
  hasAssets: hasAnyAssets(assetData),
  today,
  firstRecord: pickFirstRecordStart(readDailySnapshots(), assetData, today),
});

export function useStockWindow(period: StockPeriod): StockWindow {
  const { assetData, snapshotVersion } = useAssetData();
  const today = weekToday();
  const day = useDayHero(period === "daily");
  const week = useWeekHero();
  const year = useYearHero(period === "yearly");
  const month = useMemo(
    () => (period === "monthly" && snapshotVersion >= 0 ? stockWindowFromMonth(monthInputs(assetData, today)) : null),
    [period, snapshotVersion, assetData, today],
  );
  if (period === "daily") return stockWindowFromDay(day, today);
  if (period === "weekly") return stockWindowFromWeek(week, today);
  if (period === "monthly") return month ?? stockWindowFromMonth({ monthly: [], hasAssets: false, today, firstRecord: null });
  return stockWindowFromYear(year.hero, Number(today.slice(0, 4)));
}

// 기준 종가 비교의 `국내·해외 날짜 맞춤` 행을 보일지(5.256 R2) — `같은 거래일` 값인데 표에 함께 보이는 국내·해외 날짜가 다르면 숨긴다.
// 한 시장만 보이거나 `시장별 최신`이면 어긋나 보일 것이 없어 그대로 둔다. 설정 값은 건드리지 않는다
export function showProfitBasisRow(a: { basis: ProfitBasis; bothMarkets: boolean; krStart?: string; usStart?: string; krEnd?: string; usEnd?: string }): boolean {
  if (a.basis !== "sameBusinessDay" || !a.bothMarkets) return true;
  return a.krStart === a.usStart && a.krEnd === a.usEnd;
}
