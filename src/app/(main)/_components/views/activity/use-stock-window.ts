"use client";

// 자산 변화 › 주식 탭의 기간 창(5.256 #565) — 전체 자산 탭이 고른 창(이름·구간·시작일·끝)을 그대로 받는다.
// 주식 탭 전용 기간 계산은 없다: 일 = useDayHero, 주 = useWeekHero, 월 = pickSettlementMonth + resolveSettlementWindow, 연 = useYearHero.
// 주식 계산(시세·거래 반영)은 profit-chart가 이 창의 시작일 종가 → 끝(닫힌 창 = 끝일 종가, 진행 중 = 지금 현재가)으로 한다. 읽기 전용(저장·전송 0).
import { useMemo } from "react";
import { useAssetData } from "@/contexts/asset-data-context";
import { hasAnyAssets } from "@/lib/asset/asset-storage";
import { readDailySnapshots, readMonthlySnapshots } from "@/lib/asset/snapshot-storage";
import {
  pickFirstRecordStart, pickSettlementMonth, resolveSettlementWindow, settlementHeroRange, settlementWindowName,
  SETTLEMENT_EMPTY_MESSAGE, SETTLEMENT_FIRST_MONTH_MESSAGE,
} from "@/lib/report/settlement";
import type { AssetData, MonthlyAssetSnapshot } from "@/types/asset";
import { settlementName } from "./change-hero";
import { DAY_EMPTY_MESSAGE, useDayHero, type DayHero } from "./use-day-hero";
import { useWeekHero, WEEK_EMPTY_MESSAGE, WEEK_INSUFFICIENT_MESSAGE, type WeekHeroValue } from "./use-week-hero";
import { useYearHero, YEARLY_ADD_MESSAGE, yearlyNoCurrentMessage, type YearHero } from "./use-year-hero";
import { weekStartDate, weekToday } from "./week-attribution";

/** 주식 탭 화면 기간(자산 변화 기간 탭과 1:1) */
export type StockPeriod = "daily" | "weekly" | "monthly" | "yearly";

export type StockWindow =
  // name·range·inProgress = 전체 자산 탭 Hero와 같은 값. from = 시작일(이 날 이하 마지막 종가), to = 닫힌 창의 끝일(null = 지금)
  | { kind: "ok"; name: string; range?: string; inProgress: boolean; from: string; to: string | null }
  // 전체 자산 탭에 창이 없다(기록 없음·부족·첫 달) — 같은 상태 문구를 보여 준다
  | { kind: "none"; name: string; message: string };

/** 주식 Hero 이름 = 전체 자산 탭 이름 + ` 주식 수익` */
export const stockWindowTitle = (w: StockWindow): string => `${w.name} 주식 수익`;

export function stockWindowFromDay(hero: DayHero): StockWindow {
  if (hero.kind !== "ok") return { kind: "none", name: "오늘", message: DAY_EMPTY_MESSAGE };
  return { kind: "ok", name: hero.title, range: hero.range, inProgress: false, from: hero.startDate, to: null };
}

export function stockWindowFromWeek({ hero, decomposed }: Pick<WeekHeroValue, "hero" | "decomposed">): StockWindow {
  if (hero.kind === "empty") return { kind: "none", name: hero.title, message: WEEK_EMPTY_MESSAGE };
  if (hero.kind === "insufficient" || !decomposed) return { kind: "none", name: hero.title, message: WEEK_INSUFFICIENT_MESSAGE };
  return { kind: "ok", name: hero.title, range: hero.kind === "recent" ? hero.range : undefined, inProgress: false, from: weekStartDate(decomposed), to: null };
}

/** 월 — 전체 자산 월 탭의 기본 달(1~10일이고 지난달 기록이 21일 이후면 지난달 결산)과 같은 창. 달 화살표는 없다 */
export function stockWindowFromMonth({ monthly, hasAssets, today, firstRecord }: {
  monthly: MonthlyAssetSnapshot[]; hasAssets: boolean; today: string; firstRecord: MonthlyAssetSnapshot | null;
}): StockWindow {
  const month = pickSettlementMonth(monthly, today);
  if (monthly.length === 0 || !hasAssets) return { kind: "none", name: settlementName(month, today, false), message: SETTLEMENT_EMPTY_MESSAGE };
  const w = resolveSettlementWindow(monthly, month, today, firstRecord);
  const { name, inProgress } = settlementWindowName(w, today);
  if (w.kind === "first_month" || !w.startDate) return { kind: "none", name, message: SETTLEMENT_FIRST_MONTH_MESSAGE };
  // 날짜 없는 옛 기록(`YYYY-MM 기록`)의 startDate·endDate는 그 달 말일 — 전체 탭 계산과 같은 폴백(snapshotDate)
  return { kind: "ok", name, range: settlementHeroRange(w, today), inProgress, from: w.startDate, to: w.end ? w.endDate : null };
}

export function stockWindowFromYear(hero: YearHero, currentYear: number): StockWindow {
  if (hero.diff === null || !hero.fromDate) {
    // 전체 탭 이름은 `전년 대비`(비교 없음) — 주식 탭은 그 해 이름으로 둔다
    const message = hero.noCurrent && hero.latestYear !== null ? yearlyNoCurrentMessage(hero.latestYear) : YEARLY_ADD_MESSAGE;
    return { kind: "none", name: `${currentYear}년`, message };
  }
  return { kind: "ok", name: hero.title, range: hero.range, inProgress: hero.inProgress, from: hero.fromDate, to: hero.toDate };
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
  if (period === "daily") return stockWindowFromDay(day);
  if (period === "weekly") return stockWindowFromWeek(week);
  if (period === "monthly") return month ?? { kind: "none", name: settlementName(today.slice(0, 7), today, false), message: SETTLEMENT_EMPTY_MESSAGE };
  return stockWindowFromYear(year.hero, Number(today.slice(0, 4)));
}
