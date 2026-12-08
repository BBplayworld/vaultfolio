"use client";

// 자산 변화 › 주 Hero 값 단일 계산 훅(4.83) — 주 탭(WeekList)과 성과 허브 `최근 7일` 행이 같은 함수·같은 입력으로 같은 값을 만든다(C65).
// 계산 = 홈 Hero와 같은 computeAttributionView + resolveWeekHero. 저장 호출 0.
import { useMemo } from "react";
import { useAssetData } from "@/contexts/asset-data-context";
import { readDailySnapshots, readMonthlySnapshots } from "@/lib/asset/snapshot-storage";
import { readExchangeHistory } from "@/lib/finance/profit-utils";
import { useDividendTxIds } from "@/hooks/use-cash-tx-tags";
import { useReplaceDates } from "@/hooks/use-replace-dates";
import { replacedWithin } from "@/lib/asset/asset-storage";
import { signed } from "./change-hero";
import { computeAttributionView, resolveWeekHero, weekFallbackSince, weekSinceDate, weekStartDate, weekToday, type AttributionView, type WeekHero } from "./week-attribution";

export interface WeekHeroValue {
  today: string;
  view: AttributionView | null;
  hero: WeekHero;
  decomposed: AttributionView | null; // 원인 분해가 가능한 Hero(recent·since)일 때만
  delta: number | null; // Hero 증감(원)
  end: number; // 홈 Hero와 같은 끝(실시간 순자산)
  replaced: boolean; // 비교 시작 기록 뒤에 복원·불러오기로 상태를 통째로 바꿨다 — 주 탭·허브 행이 증감·원인을 숨긴다(#545)
}

// 주 탭 빈·부족 상태 문구 — 전체·주식 주 탭 공용(5.256 #565)
export const WEEK_INSUFFICIENT_MESSAGE = "최근 7일 기록이 부족해요";
export const WEEK_EMPTY_MESSAGE = "기록이 쌓이면 더 보여드려요";

// Hero(ChangeHero)·허브 행이 같은 문자열로 그린다 — change-hero의 signed 그대로(부호 + formatPriceByMode)
export const formatWeekDelta = signed;

/** 주 Hero의 비교 창 — 훅 본문에서 옮긴 순수 함수(5.256 #565, 출력 불변). 저장소 읽기는 호출부에 둔다 */
export function computeWeekView(args: Omit<Parameters<typeof computeAttributionView>[0], "sinceDate">, today: string): AttributionView | null {
  const first = computeAttributionView({ ...args, sinceDate: weekSinceDate(today) });
  // 휴면 복귀(비교 시작이 14일 초과 전) — 이번 주 기록이 2개 이상이면 가장 이른 기록부터 'M/D 이후'(4.92). 판정 표는 그대로
  if (resolveWeekHero(first, today).kind !== "insufficient") return first;
  const fallback = weekFallbackSince(args.daily, today);
  return fallback ? computeAttributionView({ ...args, sinceDate: fallback }) : first;
}

export function useWeekHero(): WeekHeroValue {
  const { assetData, exchangeRates, snapshotVersion, getAssetSummary } = useAssetData();
  const today = weekToday();
  const summary = getAssetSummary();
  const dividendIds = useDividendTxIds(); // 배당 입금 줄(5.190)
  const view = useMemo(
    () => computeWeekView({ assetData, rates: exchangeRates, summary, daily: readDailySnapshots(), monthly: readMonthlySnapshots(), exchangeHistory: readExchangeHistory(), dividendIds }, today),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [assetData, exchangeRates, snapshotVersion, today, dividendIds],
  );
  const hero = resolveWeekHero(view, today);
  const decomposed = view && (hero.kind === "recent" || hero.kind === "since") ? view : null;
  const replaceDates = useReplaceDates();
  const replaced = !!decomposed && replacedWithin(replaceDates, weekStartDate(decomposed));
  return { today, view, hero, decomposed, delta: decomposed ? decomposed.attr.deltaNet : null, end: summary.netAsset, replaced };
}
