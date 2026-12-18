/**
 * /api/finance/dividend
 * 종목별 배당정보를 KIS OpenAPI에서 조회합니다. (30일 캐시)
 *
 * 쿼리 파라미터:
 *   ticker  - 종목코드 (국내: 6자리, 해외: 영문)
 *   type    - "domestic" | "foreign"
 *   (excd는 받지 않음 — 해외 배당 조회 URL에 쓰이지 않아 서버 고정값 사용)
 */

import { NextResponse } from "next/server";
import { badRequest, cdnCacheHeaders, guardRateLimit, guardRequest, isOneOf, isValidTicker, withinUpstreamBudget } from "@/server/api-guard";
import { fetchDividendDomestic, fetchDividendOverseas } from "@/lib/finance/finance-service";
import type { DividendPayoutResult, DividendFrequency } from "@/lib/finance/finance-service";
import { getCacheStorage } from "@/lib/cache-storage";
import { getKisAccessToken } from "@/lib/finance/kis-token";
import { markDomesticSpecials } from "@/lib/finance/dividend-outlier";
import { dropEstimatesInConfirmedMonths, mergeDomesticYearPayouts } from "@/lib/finance/dividend-year";

const KIS_APP_KEY = process.env.KIS_APP_KEY || "";
const KIS_APP_SECRET = process.env.KIS_APP_SECRET || "";
// v12: 캐시 키에 type 포함(type=domestic으로 해외 티커를 조회해 빈 배열을 30일 저장 → 전 사용자 배당 공백되던 오염 경로 차단)
// v13(#376, 5.183): 지난 달 추정 생성 중단 — 이전 버전 캐시에 남은 지난 달 추정을 버린다
// v15(#386, 5.187): 국내 특별배당 회차에 special:true — 표시가 없는 v13 응답을 버린다(v14는 5.186에서 쓰고 되돌려 건너뜀)
// v16(#382, 5.267): 국내 작년 조회분 중 지급일이 올해인 결산배당을 올해 행에 합침(005930 4월 지급 누락) — 합치기 전 응답을 버린다
const DIVIDEND_CACHE_VERSION = "v16";
// 실패·빈 결과 음성 캐시 — 반복 호출 방지용 짧은 TTL(정상 결과 30일과 분리)
const DIVIDEND_EMPTY_TTL_SEC = 600;
const DIVIDEND_TYPES = ["domestic", "foreign"] as const;
const IS_DEV = process.env.NODE_ENV === "development";

export const maxDuration = 20;

// 해외주식 이상값 필터: 전년도 중앙값 기준으로 올해 이상값 제거
function filterOverseasOutliers(
  thisYear: DividendPayoutResult[],
  prevYear: DividendPayoutResult[]
): DividendPayoutResult[] {
  const toAmt = (r: DividendPayoutResult) => r.amountForeign ?? r.amountPerShare;
  const prevAmounts = prevYear.map(toAmt).filter((v) => v > 0);
  const thisAmounts = thisYear.map(toAmt).filter((v) => v > 0);

  const calcMedian = (arr: number[]) => {
    const s = [...arr].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 === 0 ? (s[m - 1] + s[m]) / 2 : s[m];
  };

  const refAmounts = prevAmounts.length > 0 ? prevAmounts : [...prevAmounts, ...thisAmounts];
  if (refAmounts.length === 0) return thisYear;

  const refMedian = calcMedian(refAmounts);
  if (refMedian === 0) return thisYear;

  return thisYear.filter((r) => {
    const v = toAmt(r);
    return v >= refMedian / 20 && v <= refMedian * 20;
  });
}

function calcFrequency(count: number): DividendFrequency {
  if (count >= 10) return "monthly";
  if (count >= 3) return "quarterly";
  if (count >= 2) return "semiannual";
  return "annual";
}

// 지급 월 배열에서 최소 간격(월)을 구해 빈도 역산
// ex) [2, 5] → gap=3 → quarterly / [2, 8] → gap=6 → semiannual
function inferFrequencyFromMonths(months: number[]): DividendFrequency {
  if (months.length < 2) return "annual";
  const sorted = [...months].sort((a, b) => a - b);
  let minGap = 12;
  for (let i = 1; i < sorted.length; i++) {
    const gap = sorted[i] - sorted[i - 1];
    if (gap < minGap) minGap = gap;
  }
  if (minGap <= 1) return "monthly";
  if (minGap <= 3) return "quarterly";
  if (minGap <= 6) return "semiannual";
  return "annual";
}

// 올해 실제 데이터 기준으로 예상 지급 생성
// - 빈도 판단 우선순위: 올해 월 간격 → 작년 건수 → 올해 1건+작년 1건 월 간격 → annual
// - 금액: 최신 실제 지급액 사용 (평균 아닌 가장 최근)
// - 특별배당(special, #386)은 빈도·금액 기준에서 뺀다(정기 회차만). 그 달은 이미 지급 행이 있어 예상 후보에서도 빠진다
function inferEstimatedPayouts(
  thisYearFiltered: DividendPayoutResult[],
  prevYear: DividendPayoutResult[],
  todayStr: string,
  year: number
): { payouts: DividendPayoutResult[]; frequency: DividendFrequency; debugInfo: Record<string, unknown> } {
  const [todayYear, todayMonth] = todayStr.split("-");
  const currentMonthEnd = `${todayYear}-${todayMonth}-31`;

  const confirmedUpToNow = thisYearFiltered.filter((p) => p.payoutDate <= currentMonthEnd && !p.isEstimated);
  const actualPayouts = confirmedUpToNow
    .filter((p) => !p.special)
    .sort((a, b) => a.payoutDate.localeCompare(b.payoutDate));
  const actualMonths = actualPayouts.map((p) => parseInt(p.payoutDate.split("-")[1], 10));
  const actualMonthsSet = new Set(confirmedUpToNow.map((p) => parseInt(p.payoutDate.split("-")[1], 10)));

  const debugInfo: Record<string, unknown> = {
    actualPayouts: actualPayouts.map((p) => ({ payoutDate: p.payoutDate, amountPerShare: p.amountPerShare })),
    actualMonths,
    prevYearCount: prevYear.length,
  };

  if (actualPayouts.length === 0) {
    return { payouts: [], frequency: "annual", debugInfo: { ...debugInfo, decision: "actualPayouts 없음 → annual" } };
  }

  let frequency: DividendFrequency;
  let decisionReason: string;

  if (actualPayouts.length >= 2) {
    // 올해 2건 이상: 건수 대신 월 간격으로 빈도 역산 (2건=반기/분기 모호 문제 해결)
    frequency = inferFrequencyFromMonths(actualMonths);
    decisionReason = `올해 ${actualPayouts.length}건, 월간격 역산: ${actualMonths.join(",")} → ${frequency}`;
  } else if (prevYear.length >= 2) {
    frequency = calcFrequency(prevYear.length);
    decisionReason = `올해 1건, 작년 ${prevYear.length}건 기준: ${frequency}`;
  } else if (prevYear.length === 1) {
    const thisMonth = parseInt(actualPayouts[0].payoutDate.split("-")[1], 10);
    const prevMonth = parseInt(prevYear[0].payoutDate.split("-")[1], 10);
    // 양방향 최소 간격 사용: 작년→올해, 올해→내년 두 방향 중 짧은 쪽이 실제 배당 주기
    // ex) 작년 3월 + 올해 12월 → 단방향 gap=9, 양방향 minGap=3 → quarterly
    const forwardGap = ((thisMonth - prevMonth + 12) % 12) || 12;
    const backwardGap = ((prevMonth - thisMonth + 12) % 12) || 12;
    const gap = Math.min(forwardGap, backwardGap);
    if (gap <= 1) frequency = "monthly";
    else if (gap <= 3) frequency = "quarterly";
    else if (gap <= 6) frequency = "semiannual";
    else frequency = "annual";
    decisionReason = `올해 1건(${thisMonth}월)+작년 1건(${prevMonth}월), 양방향 gap=${gap}개월(forward=${forwardGap}, backward=${backwardGap}) → ${frequency}`;
  } else {
    frequency = "annual";
    decisionReason = "데이터 부족 → annual";
  }

  debugInfo.frequencyDecision = decisionReason;

  if (frequency === "annual") {
    return { payouts: [], frequency, debugInfo };
  }

  const gap = frequency === "monthly" ? 1 : frequency === "quarterly" ? 3 : 6;
  const anchorMonth = Math.min(...actualMonths);
  const expectedMonths = new Set<number>();
  for (let offset = 0; offset < 12; offset += gap) {
    expectedMonths.add(((anchorMonth - 1 + offset) % 12) + 1);
  }

  // 지난 달은 후보에서 뺀다(#376) — 이번 달은 늦게 반영될 수 있어 남긴다. 정본 규칙은 클라이언트 isPastEstimate
  const nowMonth = parseInt(todayMonth, 10);
  const candidateMonths = [...expectedMonths].filter((m) => !actualMonthsSet.has(m) && m >= nowMonth).sort((a, b) => a - b);
  debugInfo.anchorMonth = anchorMonth;
  debugInfo.expectedMonths = [...expectedMonths].sort((a, b) => a - b);
  debugInfo.candidateMonths = candidateMonths;

  if (candidateMonths.length === 0) return { payouts: [], frequency, debugInfo };

  // 금액: 가장 최근 실제 지급액 사용
  const latestPayout = actualPayouts[actualPayouts.length - 1];
  const useAmount = latestPayout.amountPerShare;
  const hasForeign = latestPayout.amountForeign !== undefined;
  const useForeign = hasForeign ? (latestPayout.amountForeign ?? latestPayout.amountPerShare) : undefined;
  const currency = latestPayout.currency;

  debugInfo.amountSource = `최신 지급액 (${latestPayout.payoutDate} ${useAmount})`;

  const payouts = candidateMonths.map((month) => ({
    payoutDate: `${year}-${String(month).padStart(2, "0")}-15`,
    amountPerShare: useAmount,
    ...(useForeign !== undefined ? { amountForeign: useForeign } : {}),
    ...(currency ? { currency } : {}),
    frequency,
    isEstimated: true,
  }));

  return { payouts, frequency, debugInfo };
}

export async function GET(request: Request) {
  const blocked = guardRequest(request, { route: "dividend", l1PerMinute: 120 });
  if (blocked) return blocked;

  // 단계별 메시지는 개발 환경에서만 응답에 포함(운영은 내부 처리 정보 비노출, 서버 콘솔에는 error만 출력)
  const messages: string[] = [];
  const log = (msg: string, type: "log" | "error" = "log") => {
    if (type === "error") console.error(msg);
    if (IS_DEV) messages.push(`[${new Date().toISOString()}] ${msg}`);
  };
  const withMessages = <T extends object>(body: T) => (IS_DEV ? { ...body, messages } : body);

  try {
    const { searchParams } = new URL(request.url);
    const ticker = searchParams.get("ticker")?.trim().toUpperCase();
    const type = searchParams.get("type");
    // excd는 해외 배당 조회 URL에 쓰이지 않는 로그용 값 — 클라이언트 입력을 받지 않고 고정
    const excd = "NAS";

    if (!ticker || !isValidTicker(ticker) || !isOneOf(type, DIVIDEND_TYPES)) {
      return badRequest("ticker, type 파라미터 필요");
    }

    const nowKST = new Date(Date.now() + 9 * 60 * 60 * 1000);
    const todayStr = nowKST.toISOString().split("T")[0];
    const cacheKey = `${ticker}-${type}-${DIVIDEND_CACHE_VERSION}`;

    const storage = getCacheStorage();

    // 1단계: 캐시 확인
    const cached = await storage.getDividend(cacheKey);
    if (cached) {
      log(`[배당 캐시 히트 - ${ticker}]: ${Array.isArray(cached) ? cached.length : "?"}건`);
      // 저장된 원본 그대로 — 추정(isEstimated:true)을 이번 달이라고 확정으로 바꾸지 않는다(#313). 지급 판정은 클라이언트가 날짜로 한다
      const data = cached as DividendPayoutResult[];
      return NextResponse.json(withMessages({ data }), { headers: cdnCacheHeaders(data.length === 0 ? DIVIDEND_EMPTY_TTL_SEC : 6 * 3600, 600) });
    }

    if (!KIS_APP_KEY || !KIS_APP_SECRET) {
      return NextResponse.json(withMessages({ data: [] }), { status: 200 });
    }

    // 캐시 미스만 L2 rate limit·전역 예산(연도별 조회 최대 3회 × 해외 prdtType 3종) 적용
    const limited = await guardRateLimit(request, "dividend", 30, 60);
    if (limited) return limited;
    if (!(await withinUpstreamBudget("kis", type === "foreign" ? 9 : 3))) {
      return NextResponse.json(withMessages({ data: [] }), { status: 200, headers: { "X-KIS-Unavailable": "1" } });
    }

    const year = nowKST.getUTCFullYear();
    const prevYear = year - 1;
    const { token: accessToken, unavailable } = await getKisAccessToken(todayStr);
    if (!accessToken) {
      return NextResponse.json(
        withMessages({ data: [] }),
        { status: 200, headers: unavailable ? { "X-KIS-Unavailable": "1" } : undefined }
      );
    }

    // 2단계: KIS 원본 응답 수집용 (로컬 로그)
    const kisRawLog: Record<string, unknown> = {};

    // 3단계: 올해 데이터 조회
    const fdt = `${year}0101`;
    const tdt = `${year}1231`;
    log(`[배당 조회 시작 - ${ticker}]: type=${type}, excd=${excd}, 기간=${fdt}~${tdt}`);

    const thisYearRaw =
      type === "domestic"
        ? await fetchDividendDomestic(ticker, fdt, tdt, accessToken, KIS_APP_KEY, KIS_APP_SECRET, kisRawLog)
        : await fetchDividendOverseas(ticker, excd, fdt, tdt, accessToken, KIS_APP_KEY, KIS_APP_SECRET, kisRawLog);

    log(`[배당 올해 조회 완료 - ${ticker}]: ${thisYearRaw.length}건`);

    // 4단계: 전년도 데이터 조회
    await new Promise<void>((r) => setTimeout(r, 500));
    const pfdt = `${prevYear}0101`;
    const ptdt = `${prevYear}1231`;
    log(`[배당 전년도 조회 - ${ticker}]: 기간=${pfdt}~${ptdt}`);

    let prevYearRaw =
      type === "domestic"
        ? await fetchDividendDomestic(ticker, pfdt, ptdt, accessToken, KIS_APP_KEY, KIS_APP_SECRET, kisRawLog)
        : await fetchDividendOverseas(ticker, excd, pfdt, ptdt, accessToken, KIS_APP_KEY, KIS_APP_SECRET, kisRawLog);

    log(`[배당 전년도 조회 완료 - ${ticker}]: ${prevYearRaw.length}건`);

    // 4-1단계: 전년도 0건이면 재작년 추가 조회 (QQQ처럼 KIS가 전년도 데이터를 안 주는 경우)
    if (prevYearRaw.length === 0) {
      await new Promise<void>((r) => setTimeout(r, 500));
      const twoYearsAgo = prevYear - 1;
      const p2fdt = `${twoYearsAgo}0101`;
      const p2tdt = `${twoYearsAgo}1231`;
      log(`[배당 재작년 조회 - ${ticker}]: 기간=${p2fdt}~${p2tdt}`);
      prevYearRaw =
        type === "domestic"
          ? await fetchDividendDomestic(ticker, p2fdt, p2tdt, accessToken, KIS_APP_KEY, KIS_APP_SECRET, kisRawLog)
          : await fetchDividendOverseas(ticker, excd, p2fdt, p2tdt, accessToken, KIS_APP_KEY, KIS_APP_SECRET, kisRawLog);
      log(`[배당 재작년 조회 완료 - ${ticker}]: ${prevYearRaw.length}건`);
    }

    // 5단계: 해외는 이상값 필터(불변), 국내는 특별배당 표시만(행·금액 유지, #386)
    const thisYearFiltered =
      type === "foreign"
        ? filterOverseasOutliers(thisYearRaw, prevYearRaw)
        : markDomesticSpecials(thisYearRaw, prevYearRaw);

    // 6단계: 예상 지급 추정
    const { payouts: estimated, frequency: finalFrequency, debugInfo } = inferEstimatedPayouts(
      thisYearFiltered, prevYearRaw, todayStr, year
    );
    log(`[배당 예상 추정 - ${ticker}]: ${estimated.length}건, frequency=${finalFrequency}`);

    // 6-1단계: 국내는 작년 조회분 중 지급일이 올해인 행을 합치고 지급일이 올해가 아닌 행은 뺀다(#382). 빈도·추정은 위에서 합치기 전 행으로 이미 판정(변경 없음)
    const confirmedRows =
      type === "domestic"
        ? markDomesticSpecials(mergeDomesticYearPayouts(thisYearRaw, prevYearRaw, year), prevYearRaw)
        : thisYearFiltered;
    const estimatedRows = type === "domestic" ? dropEstimatesInConfirmedMonths(confirmedRows, estimated) : estimated;

    // 7단계: 최종 결과에 frequency 통일 적용
    const results: DividendPayoutResult[] = [...confirmedRows, ...estimatedRows].map((r) => ({
      ...r,
      frequency: finalFrequency,
    }));

    // 8단계: 로컬 파일 로그 (KIS 원본 + 처리 단계별)
    if (process.env.NODE_ENV === "development") {
      try {
        const fs = await import("fs");
        const path = await import("path");
        const logDir = path.join(process.cwd(), "data", "dividend-logs");
        fs.mkdirSync(logDir, { recursive: true });

        // KIS 원본 응답 로그
        fs.writeFileSync(
          path.join(logDir, `${ticker}-${todayStr}-kis-raw.json`),
          JSON.stringify(kisRawLog, null, 2),
          "utf8"
        );

        // 처리 결과 로그
        fs.writeFileSync(
          path.join(logDir, `${ticker}-${todayStr}.json`),
          JSON.stringify({
            ticker, type, excd, todayStr,
            "1_thisYearRaw": thisYearRaw,
            "2_prevYearRaw": prevYearRaw,
            "3_thisYearFiltered": thisYearFiltered,
            "4_inferDebug": debugInfo,
            "5_estimated": estimated,
            "6_finalFrequency": finalFrequency,
            "7_results": results,
          }, null, 2),
          "utf8"
        );
      } catch (e) {
        console.error("[배당 파일 로그 오류]:", e);
      }
    }

    // 9단계: 캐시 저장 — 빈 결과(무배당·조회 실패 구분 불가)는 짧은 음성 캐시로만 저장
    await storage.setDividend(cacheKey, results, results.length === 0 ? DIVIDEND_EMPTY_TTL_SEC : undefined);

    return NextResponse.json(withMessages({ data: results }), { headers: cdnCacheHeaders(results.length === 0 ? DIVIDEND_EMPTY_TTL_SEC : 6 * 3600, 600) });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    log(`[배당 조회 서버 오류]: ${errorMsg}`, "error");
    return NextResponse.json(withMessages({ error: "배당 조회 중 오류가 발생했습니다." }), { status: 500 });
  }
}
