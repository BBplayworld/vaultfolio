// 5축 상세 펼침 문장(5.269 #599) — [0] 근거 금액 1문장(화면 12px 본문) + [1] 점수 구간·원천 등 보조 문장(12px muted). 새 계산 0: `AxisScore.facts`(점수 함수가 이미 계산한 값)와
// 성적표 요약의 같은 값만 쓴다. 규칙: 권유 어미 0·평가어 0·비교 0, 금액은 원장과 같은 낱말·값, %에는 분모 낱말.
import { GRADE_THRESHOLDS, type AxisScore } from "./asset-grade";

export interface AxisLineCtx {
  fmt: (v: number) => string;      // formatPriceByMode
  D: number;                       // 넣은 돈
  P: number;                       // 평가손익
  totalProfit: number;             // 시세 몫(환차 제외)
  currencyGain: number;            // 환율 몫
  totalValue: number;              // 지금 자산
  noBand?: boolean;                // 시세·배당 조회 실패 잠정: 레버리지 점수 구간 문장 생략
}

const sp = (v: number, d = 1) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(d)}%`;
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** 펼침 문장(0~2개). 측정불가·잠정으로 근거가 없으면 빈 배열 */
export function axisFactLines(axis: AxisScore, c: AxisLineCtx): string[] {
  const f = axis.facts;
  if (!f || axis.score === null) return [];
  const m = (v: number) => `${v < 0 ? "−" : ""}${c.fmt(Math.abs(v))}`;
  if (axis.key === "growth") {
    const cagr = num(f.cagr), fn = num(f.firstNet), ln = num(f.lastNet);
    if (cagr === null || fn === null || ln === null) return [];
    const G = GRADE_THRESHOLDS.growth;
    const cut = [G.cagrExcellent, G.cagrGood, G.cagrReal].find((t) => cagr >= t);
    return [
      `직접 적은 연도별 순자산 ${f.firstYear}년 ${m(fn)} → ${f.lastYear}년 ${m(ln)}, 연평균 ${sp(cagr)}예요.`,
      cut !== undefined ? `연평균 ${cut}%를 넘는 구간이에요.` : `연평균 ${G.cagrReal}%에 못 미치는 구간이에요.`,
    ];
  }
  if (axis.key === "earningQuality") {
    const sources = Array.isArray(f.sources) ? f.sources : [];
    const div = num(f.dividendAnnual) ?? 0;
    const first = c.D > 0
      ? `평가손익 ${m(c.P)}은 넣은 돈 대비 ${sp((c.P / c.D) * 100)}예요${(c.currencyGain / c.D * 100).toFixed(1).replace(/^-/, "") !== "0.0" ? `(시세 ${sp((c.totalProfit / c.D) * 100)}, 환율 ${sp((c.currencyGain / c.D) * 100)})` : ""}.`
      : `평가손익은 ${m(c.P)}이에요.`;
    return [first, sources.length > 0 ? `수익 원천은 ${sources.join("·")} ${sources.length}가지${div > 0 ? `, 올해 배당 ${c.fmt(div)}` : ""}예요.` : "아직 플러스 수익 원천이 없어요."];
  }
  if (axis.key === "leverage") {
    const loan = num(f.loanBalance);
    if (loan === null) return [];
    if (loan <= 0) return ["대출이 없어 이 축은 5점이에요."];
    const ratio = num(f.debtRatio), avg = num(f.avgRate), interest = num(f.annualInterest);
    if (ratio === null || avg === null || interest === null) return [];
    if (c.noBand) {
      return [
        `대출 ${c.fmt(loan)}은 지금 자산 ${c.fmt(c.totalValue)}의 ${ratio.toFixed(0)}%예요(보증금 제외).`,
        `1년 이자(추정) ${c.fmt(interest)}(평균 ${avg.toFixed(1)}%)이에요.`,
      ];
    }
    const L = GRADE_THRESHOLDS.leverage;
    const parts: string[] = [];
    parts.push(ratio > L.debtRatioHigh ? `부채비율 ${L.debtRatioHigh}%를 넘어 3점이 빠지는 구간` : ratio > L.debtRatioElevated ? `부채비율 ${L.debtRatioElevated}%를 넘어 1.5점이 빠지는 구간` : `부채비율 ${L.debtRatioElevated}% 이하라 감점 없는 구간`);
    if (avg > L.avgRateHigh) parts.push(`평균 금리 ${L.avgRateHigh}%를 넘어 1점이 더 빠지는 구간`);
    return [
      `대출 ${c.fmt(loan)}은 지금 자산의 ${ratio.toFixed(0)}%예요(보증금 제외).`,
      `1년 이자(추정) ${c.fmt(interest)}(평균 ${avg.toFixed(1)}%)이에요. ${parts.join(", ")}이에요.`,
    ];
  }
  if (axis.key === "diversification") {
    const D = GRADE_THRESHOLDS.diversification;
    const lines: string[] = [];
    const cuts: string[] = [];
    if (f.cashOnly === true) {
      lines.push("현금이 지금 자산의 100%예요.");
      cuts.push("현금만 있어 1.5점이 빠지는 구간");
    } else {
      const label = typeof f.topLabel === "string" ? f.topLabel : null, val = num(f.topValue), ratio = num(f.topRatio);
      if (label !== null && val !== null && ratio !== null) {
        lines.push(`${label} ${c.fmt(val)}이 지금 자산의 ${ratio.toFixed(0)}%예요.`);
        cuts.push(ratio >= D.classShareHigh ? `${D.classShareHigh}%를 넘어 1.5점이 빠지는 구간` : ratio >= D.classShareElevated ? `${D.classShareElevated}%를 넘어 0.75점이 빠지는 구간` : `${D.classShareElevated}% 미만이라 이 항목은 감점 없는 구간`);
      }
    }
    const theme = num(f.themeShare), fx = num(f.fxRatio);
    if (theme !== null && theme >= D.themeShareElevated) cuts.push(`주식 중 한 분야 ${(theme * 100).toFixed(0)}%로 ${theme >= D.themeShareHigh ? `${D.themeShareHigh * 100}%를 넘어 1.5점` : `${D.themeShareElevated * 100}%를 넘어 0.75점`}이 빠지는 구간`);
    if (fx !== null && fx >= D.fxRatioElevated) cuts.push(`외화가 지금 자산의 ${fx.toFixed(0)}%로 ${fx >= D.fxRatioHigh ? `${D.fxRatioHigh}%를 넘어 1점` : `${D.fxRatioElevated}%를 넘어 0.5점`}이 빠지는 구간`);
    if (lines.length === 0) return [];
    return [lines[0], `${cuts.join(", ")}이에요.`];
  }
  if (axis.key === "habit") {
    const ratio = num(f.investRatio), cash = num(f.cashValue);
    if (ratio === null || cash === null) return [];
    const H = GRADE_THRESHOLDS.habit;
    const w = num(f.steadyWindow), mo = num(f.steadyMonths);
    const kind = f.steadyKind === "savings" ? "입금" : "순자산 증가";
    const tail = f.steadyKind !== "none" && w !== null && mo !== null ? `이고, 최근 ${w}개월 중 ${mo}개월 ${kind}이 있었어요.` : "이에요.";
    const band = ratio >= H.investRatioHigh ? `${H.investRatioHigh}% 이상` : ratio >= H.investRatioMid ? `${H.investRatioMid}% 이상 ${H.investRatioHigh}% 미만` : ratio >= H.investRatioLow ? `${H.investRatioLow}% 이상 ${H.investRatioMid}% 미만` : `${H.investRatioLow}% 미만`;
    return [
      `현금 ${c.fmt(cash)}을 뺀 자산이 지금 자산의 ${ratio.toFixed(0)}%${tail}`,
      f.noCash === true ? `현금이 0원이라 0.5점이 빠지는 구간이에요.` : `지금 자산 중 현금을 뺀 비중 ${band} 구간이에요.`,
    ];
  }
  return [];
}

// 5.269 D2 — 숫자(%·원 포함)와 바로 붙은 조사·부호가 줄 사이에서 갈라지지 않게, 숫자가 든 공백 없는 덩어리를 줄바꿈 불가 조각으로 나눈다.
// 화면은 nb 조각만 whitespace-nowrap span으로 감싼다(문자열 자체는 그대로라 테스트·스크린리더 영향 0).
export function splitNoBreak(text: string): { t: string; nb: boolean }[] {
  const out: { t: string; nb: boolean }[] = [];
  for (const part of text.split(/(\s+)/)) {
    if (part === "") continue;
    const nb = /\d/.test(part) && !/^\s+$/.test(part);
    const last = out[out.length - 1];
    if (last && last.nb === nb) last.t += part;
    else out.push({ t: part, nb });
  }
  return out;
}
