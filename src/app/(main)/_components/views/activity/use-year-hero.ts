"use client";

// 자산 변화 › 연 Hero 단일 계산(5.256 #565) — net-asset-chart.tsx 연 분기(일반·첫 해·1/1~1/10 지난 해 결산)를 그대로 옮긴 것.
// 전체 자산 연 탭과 주식 연 탭이 같은 함수·같은 입력으로 같은 이름·구간·시작·끝을 만든다. 읽기 전용(저장·전송 0).
import { useMemo } from "react";
import { useAssetData } from "@/contexts/asset-data-context";
import { withDisplayCurrentYear } from "@/lib/asset/yearly-auto";
import { isTrialMode } from "@/lib/trial/trial-mode";
import { readDailySnapshots, readMonthlySnapshots } from "@/lib/asset/snapshot-storage";
import { readExchangeHistory } from "@/lib/finance/profit-utils";
import { useDividendTxIds } from "@/hooks/use-cash-tx-tags";
import { heroPct } from "@/lib/report/hero-cause-display";
import { mdOf } from "@/lib/report/year-settlement";
import { kstTodayString } from "@/lib/asset/import-inherit";
import type { YearlyNetAsset } from "@/types/asset";
import { buildYearSettlementModel, type YearSettlementModel } from "./year-settlement-block";

// 연 Hero(5.108) — 마지막 연도 항목이 올해보다 앞이면(올해 항목 없음) 비교·원인·진행 중 배지 없이 안내만
export const kstYear = () => Number(new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 4));
export const yearlyHeroNoCurrentYear = (latestYear: number | undefined, currentYear: number) => latestYear !== undefined && latestYear < currentYear;
export const yearlyNoCurrentMessage = (latestYear: number) => `올해 순자산이 기록되면 ${latestYear}년 말과 비교해 드려요`;
export const YEARLY_ADD_MESSAGE = "작년 말 순자산을 넣으면 올해와 비교할 수 있어요";

export interface YearHero {
  title: string;
  range: string | undefined;            // `2025년 말 → 오늘` · `M/D → 오늘` · `2024년 말 → 2025년 말`
  inProgress: boolean;                  // 진행 중 점선 배지
  diff: number | null;                  // null = 비교 없음(안내 문구 상태)
  pct: number | null;
  start: number | undefined;
  end: number | undefined;
  prevYear: number | null;              // 일반 비교의 직전 해
  prev: YearlyNetAsset | null;          // 자동 기록 캡션·[고치기] 대상(닫힌 결산은 끝값 항목)
  noCurrent: boolean;                   // 올해 항목 없음 안내
  latestYear: number | null;
  firstYear: YearSettlementModel | null;
  closedModel: YearSettlementModel | null;
  yearModel: YearSettlementModel | null; // 원인 블록에 그릴 모델(Hero와 같은 비교일 때만)
  replaceFrom: string | null;           // 복원 구간 판정 시작 키(연도 문자열 또는 첫 해 시작일)
  // 구간의 달력 날짜(주식 탭 종가 조회용, #565) — Hero가 보여 주는 구간 그대로: `N년 말` = N-12-31, 첫 해 = 시작 기록일. toDate null = 지금
  fromDate: string | null;
  toDate: string | null;
}

const yearEnd = (year: number) => `${year}-12-31`;

/** yearly = 연도 오름차순 항목, model = buildYearSettlementModel 결과(없으면 null) */
export function resolveYearHero({ yearly, currentYear, model }: { yearly: readonly YearlyNetAsset[]; currentYear: number; model: YearSettlementModel | null }): YearHero {
  // 올해 항목이 아직 없으면(마지막 항목이 올해보다 앞) 마지막 항목을 '진행 중'으로 오인하지 않는다(5.108 연 Hero)
  const noCurrent = yearlyHeroNoCurrentYear(yearly.at(-1)?.year, currentYear);
  const lastIdx = yearly.length - 1;
  const latest = lastIdx >= 0 ? yearly[lastIdx] : null;
  const prev = lastIdx >= 1 && !noCurrent ? yearly[lastIdx - 1] : null;
  let diff: number | null = (latest && prev) ? latest.netAsset - prev.netAsset : null;
  let pct: number | null = diff !== null && prev ? heroPct(diff, prev.netAsset) : null;
  // 5.191: 이름 = 그 해(`2026년`) + 진행 중 배지 + 구간 `2025년 말 → 오늘`
  let heroTitle = prev && latest ? `${latest.year}년` : "전년 대비";
  let heroRange: string | undefined = prev ? `${prev.year}년 말 → 오늘` : undefined;
  let inProgress = !!prev;
  const prevYear = prev ? prev.year : null;
  let heroPrev: YearlyNetAsset | null = null;
  heroPrev = prev;
  let heroStart = prev?.netAsset;
  let heroEnd = latest?.netAsset;
  let fromDate: string | null = prev ? yearEnd(prev.year) : null;
  let toDate: string | null = null;

  // 첫 해(직전 해 값 없음) — 시작점 기록이 있으면 Hero 제목·증감·시작값을 블록과 같은 점으로 채운다(같은 객체 → AC-8)
  const openModel = model && !model.target.closed && yearly.at(-1)?.year === model.target.year ? model : null;
  const firstYear = openModel?.firstStart && prevYear === null ? openModel : null;
  if (firstYear) {
    heroTitle = `${firstYear.target.year}년`;
    heroRange = `${mdOf(firstYear.firstStart!)} → 오늘`;
    inProgress = true;
    heroStart = firstYear.heroStart;
    heroEnd = firstYear.target.end.netAsset;
    diff = heroEnd - heroStart;
    pct = heroPct(diff, heroStart);
    fromDate = firstYear.firstStart;
  }
  // 블록은 Hero와 같은 비교일 때만 그린다. 1/1~1/10은 직전 해 결산을 유지한다 — Hero(새해 기준·문구 상태)와 무관하게 뜨고 새해 원인 블록은 1/11부터
  const closedModel = model?.target.closed ? model : null;
  // 1/1~1/10(5.191) — Hero도 블록과 같은 지난 해 결산(`2025년 결산`·`2024년 말 → 2025년 말`)을 보여 준다. 값은 블록 모델 그대로(계산 0)
  if (closedModel) {
    const t = closedModel.target;
    heroTitle = `${t.year}년 결산`;
    heroRange = t.start ? `${t.start.year}년 말 → ${t.year}년 말` : closedModel.firstStart ? `${mdOf(closedModel.firstStart)} → ${t.year}년 말` : undefined;
    inProgress = false;
    heroStart = closedModel.heroStart;
    heroEnd = t.end.netAsset;
    diff = closedModel.total;
    pct = heroPct(diff, heroStart);
    // 5.251(#547): 닫힌 결산의 캡션·[고치기] 대상은 끝값(그해 마지막 기록) — 시작값 캡션은 이 모드에서 내린다
    heroPrev = t.end;
    fromDate = t.start ? yearEnd(t.start.year) : closedModel.firstStart;
    toDate = yearEnd(t.year);
  }
  const yearModel = closedModel ?? firstYear ?? (openModel && prevYear !== null && openModel.target.start?.year === prevYear ? openModel : null);
  // 연 Hero·원인 구간 = Hero와 같은 시작(직전 해 말 또는 첫 해 시작일) → 끝(닫힌 결산은 그 해 말, 진행 중은 지금)
  const replaceFrom = closedModel
    ? (closedModel.target.start ? String(closedModel.target.start.year) : closedModel.firstStart)
    : firstYear ? firstYear.firstStart : prevYear !== null ? String(prevYear) : null;
  return {
    title: heroTitle, range: heroRange, inProgress, diff, pct, start: heroStart, end: heroEnd, prevYear, prev: heroPrev, noCurrent, latestYear: yearly.at(-1)?.year ?? null,
    firstYear, closedModel, yearModel, replaceFrom, fromDate: diff === null ? null : fromDate, toDate,
  };
}

/** enabled = 연 결산 모델(원인 체인)을 계산할지. 꺼져 있으면 모델 없이 연도 항목만으로 Hero를 만든다 */
export function useYearHero(enabled: boolean) {
  const { assetData, snapshotVersion, getAssetSummary, exchangeRates } = useAssetData();
  // 자산·환율이 바뀔 때만 다시 계산(연 원인 useMemo가 매 렌더 무효화되지 않게)
  const summary = useMemo(() => getAssetSummary(), [getAssetSummary]);
  // 체험은 스냅샷 쓰기가 막혀 올해 항목이 없다 — 표시용으로만 올해 항목(지금 순자산)을 더한다(5.189 D4, 저장 0). 운영은 저장된 값 그대로
  const trial = isTrialMode();
  const dividendIds = useDividendTxIds(); // 올해 결산 배당 입금(5.190)
  const yearData = useMemo(() => {
    const list = withDisplayCurrentYear(assetData.yearlyNetAssets, kstYear(), summary.netAsset, { append: trial });
    return list === assetData.yearlyNetAssets ? assetData : { ...assetData, yearlyNetAssets: list };
  }, [trial, assetData, summary.netAsset]);
  // 올해 항목은 saveSnapshots에서 종가 기준으로 자동 upsert됨
  const allYearlyData = useMemo(() => [...yearData.yearlyNetAssets].sort((a, b) => a.year - b.year), [yearData]);

  // 연 탭 올해 결산(5.124) — 작년 값(또는 전년 12월 기록) → 올해 enrich 월 → 오늘 체인을 3묶음 + 월 기록 전 기간 행으로. 합계 = Hero 증감.
  // 읽기 전용 계산(저장 0). 올해 항목이 없으면 블록 없음
  const todayKst = kstTodayString();
  const yearSettle = useMemo(() => {
    if (!enabled) return null;
    try {
      const ver = snapshotVersion >= 0;
      const model = buildYearSettlementModel({
        assetData: yearData, monthly: ver ? readMonthlySnapshots() : [], daily: ver ? readDailySnapshots() : [],
        rates: exchangeRates, exchangeHistory: readExchangeHistory(), summary, today: todayKst, dividendIds,
      });
      return { model, error: false };
    } catch {
      return { model: null, error: true };
    }
  }, [enabled, snapshotVersion, todayKst, yearData, exchangeRates, summary, dividendIds]);

  const hero = resolveYearHero({ yearly: allYearlyData, currentYear: kstYear(), model: yearSettle?.model ?? null });
  return { summary, yearData, allYearlyData, yearSettle, hero, todayKst };
}
