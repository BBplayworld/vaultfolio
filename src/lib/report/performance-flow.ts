// 성적표 모션 시안 v5(5.268 #595) — 화면에 쓰는 순수 계산. 저장·서버 접근 0.
// 흐름 막대 구간·원장 행·월 결산 추이 축(y축 % 눈금)·단조 3차 곡선·5축 막대 폭.

/** 흐름 막대 입력 — 넣은 돈(cost)·평가손익(profit)·연간 이자(interest)·이자 낸 뒤 남긴 돈(net) */
export interface FlowInput { cost: number; profit: number; interest: number; net: number }

/** 두 기준(모든 자산·주식)이 같은 눈금을 쓰도록 — 넣은 돈 100% + 최대 이익률(최소 8%)의 폭 S */
export function flowScale(ratesPct: readonly number[]): number {
  return 100 + Math.max(8, ...ratesPct.filter((r) => Number.isFinite(r)));
}

export interface FlowSeg { left: number; width: number; opacity: number }
export interface FlowStates { base: FlowSeg; gain: FlowSeg; loss: FlowSeg; int: FlowSeg }
/** 1 넣은 돈 → 2 평가손익 → 3 이자 → 4 이자 낸 뒤 남긴 돈 */
export type FlowStage = 0 | 1 | 2 | 3 | 4;

const seg = (left = 0, width = 0, opacity = 1): FlowSeg => ({ left, width, opacity });

/** 단계별 구간 위치·폭(트랙 폭 대비 %) */
export function flowStates(d: FlowInput, S: number, stage: FlowStage): FlowStates {
  const f = (v: number) => (d.cost > 0 ? Math.max(0, ((v / d.cost) * 100) / S) * 100 : 0);
  const b = f(d.cost);
  const profitUp = d.profit > 0;
  const gain = profitUp ? f(d.profit) : 0;
  const lossP = d.profit < 0 ? f(-d.profit) : 0;
  const intUp = profitUp ? f(Math.min(d.interest, d.profit)) : 0;
  const intDown = d.profit <= 0 ? f(d.interest) : 0;
  const netGain = d.net > 0 ? f(d.net) : 0;
  const netLoss = d.net < 0 ? f(-d.net) : 0;
  const out: FlowStates = { base: seg(0, stage >= 1 ? b : 0), gain: seg(b, 0), loss: seg(b, 0), int: seg(b, 0, 0) };
  if (stage >= 2 && stage < 4) {
    if (profitUp) out.gain = seg(b, gain);
    else out.loss = seg(b - (stage === 3 ? lossP + intDown : lossP), stage === 3 ? lossP + intDown : lossP);
  }
  if (stage === 3 && d.interest > 0) {
    out.int = profitUp ? seg(b + gain - intUp, intUp, 1) : seg(b - lossP - intDown, intDown, 1);
  }
  if (stage === 4) {
    if (d.net > 0) out.gain = seg(b, netGain);
    else if (d.net < 0) out.loss = seg(b - netLoss, netLoss);
  }
  return out;
}

export interface LedgerRow { key: "base" | "gain" | "int" | "net"; label: string; amount: number; stage: 1 | 2 | 3 | 4; total?: boolean }

/** 원장 행 — 모든 자산: 넣은 돈 / ± 평가손익 / − 연간 이자(있을 때) / = 이자 내고 남긴 돈. 주식: 넣은 돈 / 평가손익 */
export function ledgerRows(d: FlowInput, mode: "all" | "stock", merged = false): LedgerRow[] {
  const rows: LedgerRow[] = [{ key: "base", label: "넣은 돈", amount: d.cost, stage: 1 }];
  if (mode === "stock" && !merged) {
    rows.push({ key: "net", label: "평가손익", amount: d.net, stage: 4, total: true });
    return rows;
  }
  rows.push({ key: "gain", label: d.profit < 0 ? "− 평가손익" : "+ 평가손익", amount: d.profit, stage: 2 });
  if (d.interest > 0) rows.push({ key: "int", label: "− 연간 이자", amount: -d.interest, stage: 3 });
  rows.push({ key: "net", label: merged ? "= 평가손익" : "= 이자 내고 남긴 돈", amount: d.net, stage: 4, total: true });
  return rows;
}

// ── 월 결산 추이 ─────────────────────────────────────────────

export interface TrendAxis { lo: number; hi: number; step: number; ticks: number[] }

/** y축 눈금 간격 = (범위/5)를 1-2-2.5-5-10 × 10^n 중 이상인 가장 작은 값으로 올림 */
export function niceStep(rawSpan: number): number {
  const raw = rawSpan / 5;
  if (!(raw > 0)) return 1;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  return [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= raw - 1e-12) ?? 10 * mag;
}

/** 값 범위(0 포함) 위아래로 여백을 둔 y축과 눈금(% 단위) */
export function trendAxis(values: readonly number[]): TrendAxis {
  const mn = Math.min(0, ...values);
  const mx = Math.max(0, ...values);
  const pad = (mx - mn) * 0.14 || 1;
  const lo = mn - (mn < 0 ? pad : Math.max(pad * 0.8, mx * 0.14));
  const hi = mx + pad;
  const step = niceStep(hi - lo);
  const ticks: number[] = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi + 1e-9; t += step) ticks.push(Math.round(t * 100) / 100);
  return { lo, hi, step, ticks };
}

/** y축 눈금 글자 — `+2.5%`·`−5%`·`0%` */
export const tickLabel = (v: number): string => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)}%`;

/** 단조 3차 곡선(Fritsch–Carlson) SVG path — 점 2개 미만이면 빈 문자열 */
export function monotonePath(xs: readonly number[], ys: readonly number[]): string {
  const n = xs.length;
  if (n < 2) return n === 1 ? `M${xs[0]},${ys[0]}` : "";
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) { dx.push(xs[i + 1] - xs[i]); m.push((ys[i + 1] - ys[i]) / dx[i]); }
  const t: number[] = [m[0]];
  for (let i = 1; i < n - 1; i++) t.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2);
  t.push(m[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i];
    const b = t[i + 1] / m[i];
    const s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
  }
  let d = `M${xs[0]},${ys[0]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C${xs[i] + h},${ys[i] + t[i] * h} ${xs[i + 1] - h},${ys[i + 1] - t[i + 1] * h} ${xs[i + 1]},${ys[i + 1]}`;
  }
  return d;
}

/** x축 글자를 달 수에 맞춰 고르게 — 처음·끝 포함 최대 5개 */
export function labelIndexes(n: number, max = 5): number[] {
  if (n <= 0) return [];
  if (n <= max) return Array.from({ length: n }, (_, i) => i);
  return Array.from(new Set(Array.from({ length: max }, (_, k) => Math.round((k * (n - 1)) / (max - 1)))));
}

/** 5축 막대 채움 비율(0~1) — 점수 ÷ 5 */
export const axisFill = (score: number | null): number => (score === null ? 0 : Math.max(0, Math.min(1, score / 5)));

/**
 * x축 월 라벨 — 실제 x 간격 기준. 첫·마지막은 항상, 그 사이는 앞 라벨·마지막 라벨과 minGap(viewBox 단위) 이상 떨어진 것만(겹침 0).
 * 첫 라벨은 start·마지막은 end 앵커라 두 끝은 안쪽으로 자란다.
 */
export function labelIndexesByX(xs: readonly number[], minGap = 36): number[] {
  const n = xs.length;
  if (n === 0) return [];
  if (n === 1) return [0];
  const out = [0];
  for (let i = 1; i < n - 1; i++) {
    if (xs[i] - xs[out[out.length - 1]] >= minGap && xs[n - 1] - xs[i] >= minGap) out.push(i);
  }
  out.push(n - 1);
  return out;
}
