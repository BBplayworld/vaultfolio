// 5.269 #599 — 5축 펼침 문장: 규칙 4개(권유 어미·평가어·비교 0, 금액·분모 낱말), 새 계산 0(facts), 저장 형식 불변.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { computeAssetGrade, toSnapshotGrade, type AssetGradeInputs } from "../asset-grade";
import { axisFactLines, splitNoBreak, type AxisLineCtx } from "../axis-fact-lines";
import type { AssetReport } from "../asset-report";
import type { AssetSummary } from "@/types/asset";

const fmt = (v: number) => `${Math.round(v).toLocaleString("en-US")}원`;
const summary = (o: Partial<AssetSummary> = {}): AssetSummary => ({
  totalValue: 523_560_000, totalCost: 482_300_000, totalProfit: 41_260_000, totalProfitRate: 8.55, netAsset: 311_560_000,
  loanBalance: 212_000_000, cashValue: 35_900_000, stockCurrencyGain: 0, tenantDepositTotal: 0, ...o,
} as AssetSummary);
const report = (o: Partial<AssetReport> = {}): AssetReport => ({
  totalProfitRate: 8.55, priceGain: 41_260_000, currencyGain: 0, equity: 270_300_000, debtRatio: 40.5, annualInterest: 9_120_000,
  perClass: [{ label: "부동산", value: 380_000_000 }, { label: "주식", value: 107_660_000 }], ...o,
} as unknown as AssetReport);
const inputs = (o: Partial<AssetGradeInputs> = {}): AssetGradeInputs => ({
  summary: summary(), report: report(), yearlyNetAssets: [{ year: 2023, netAsset: 230_000_000 }, { year: 2026, netAsset: 311_560_000 }],
  monthlySnapshots: [], topShare: 0.4, fxRatioSum: 10, dividend: { annual: 1_200_000, ready: true }, coverage: { value: 1_000_000, ready: true },
  savingsRhythm: { depositMonths: 5, windowMonths: 6 }, ...o,
});
const ctx = (o: Partial<AxisLineCtx> = {}): AxisLineCtx => ({ fmt, D: 482_300_000, P: 41_260_000, totalProfit: 41_260_000, currencyGain: 0, totalValue: 523_560_000, ...o });

const FORBIDDEN = /(하세요|해 보세요|하면 좋|위험|과도|쏠림|건전|좋은|나쁜|평균보다|다른 사람|또래)/;
const DENOM = /(넣은 돈 대비|지금 자산의|지금 자산 중|연평균|주식 중|지금 자산 \d)/;

describe("펼침 문장(시나리오 A: 부채 있음·국내)", () => {
  const g = computeAssetGrade(inputs());
  const lines = Object.fromEntries(g.axes.map((a) => [a.key, axisFactLines(a, ctx())]));
  it("5축 모두 문장 1~2개, 금지어·권유 어미 0", () => {
    for (const [k, l] of Object.entries(lines)) {
      expect(l.length, k).toBeGreaterThanOrEqual(1);
      expect(l.length, k).toBeLessThanOrEqual(2);
      for (const t of l) expect(t, `${k}: ${t}`).not.toMatch(FORBIDDEN);
    }
  });
  it("분모 표기 없는 % 0 — % 문장마다 분모 낱말", () => {
    for (const [k, l] of Object.entries(lines)) for (const t of l) if (t.includes("%")) expect(DENOM.test(t) || /\d%(를 넘|에 못|이상|미만|이에요|이라|예요)/.test(t), `${k}: ${t}`).toBe(true);
    expect(lines.earningQuality[0]).toContain("넣은 돈 대비 +8.6%");
    expect(lines.leverage[0]).toContain("지금 자산의 41%예요(보증금 제외)");
  });
  it("금액은 원장과 같은 값: 평가손익 P, 대출, 1년 이자, 부동산", () => {
    expect(lines.earningQuality[0]).toContain("41,260,000원");
    expect(lines.leverage[0]).toContain("212,000,000원");
    expect(lines.leverage[1]).toContain("9,120,000원");
    expect(lines.diversification[0]).toContain("부동산 380,000,000원이 지금 자산의 73%");
  });
  it("점수 구간은 실제 기준값(40%·60%·0.75점…)을 쓴다", () => {
    expect(lines.leverage[1]).toContain("부채비율 40%를 넘어 1.5점이 빠지는 구간이에요.");
    expect(lines.diversification[1]).toContain("60%를 넘어 0.75점이 빠지는 구간");
    expect(lines.growth[1]).toBe("연평균 10%를 넘는 구간이에요.");
    expect(lines.growth[0]).toContain("직접 적은 연도별 순자산 2023년 230,000,000원 → 2026년 311,560,000원");
  });
  it("수익의 질 원천은 #601 수정 후 값(시세차익·배당)", () => {
    expect(lines.earningQuality[1]).toBe("수익 원천은 시세차익·배당 2가지, 올해 배당 1,200,000원예요.");
  });
});

describe("해외 보유 — 시세·환율 분리, 원천에 환차익", () => {
  it("(시세 +x%, 환율 +y%) 괄호와 시세차익·환차익 원천", () => {
    const s = summary({ totalProfit: 14_500_000, stockCurrencyGain: 15_000_000, totalCost: 145_000_000, totalValue: 159_500_000 });
    const g = computeAssetGrade(inputs({ summary: s, report: report({ priceGain: 14_500_000, currencyGain: 15_000_000 }) }));
    const a = g.axes.find((x) => x.key === "earningQuality")!;
    const l = axisFactLines(a, ctx({ D: 130_000_000, P: 29_500_000, totalProfit: 14_500_000, currencyGain: 15_000_000 }));
    expect(l[0]).toBe("평가손익 29,500,000원은 넣은 돈 대비 +22.7%예요(시세 +11.2%, 환율 +11.5%).");
    expect(l[1]).toContain("시세차익·환차익·배당 3가지");
  });
  it("환율 0이면 괄호 없음", () => {
    const a = computeAssetGrade(inputs()).axes[1];
    expect(axisFactLines(a, ctx())[0]).not.toContain("환율");
  });
});

describe("경계: 측정불가·잠정·대출 0·현금 0", () => {
  it("측정불가(growth 기록 부족)는 문장 없음 → 화면이 기존 문구를 유지", () => {
    const g = computeAssetGrade(inputs({ yearlyNetAssets: [] }));
    expect(g.axes[0].score).toBeNull();
    expect(axisFactLines(g.axes[0], ctx())).toEqual([]);
  });
  it("대출 0: `대출이 없어 이 축은 5점이에요.`", () => {
    const g = computeAssetGrade(inputs({ summary: summary({ loanBalance: 0 }), report: report({ debtRatio: 0, annualInterest: 0 }) }));
    expect(axisFactLines(g.axes[2], ctx())).toEqual(["대출이 없어 이 축은 5점이에요."]);
  });
  it("현금 0원: 투자 습관 `0.5점이 빠지는 구간`", () => {
    const g = computeAssetGrade(inputs({ summary: summary({ cashValue: 0 }) }));
    const l = axisFactLines(g.axes[4], ctx());
    expect(l[1]).toBe("현금이 0원이라 0.5점이 빠지는 구간이에요.");
    expect(l[0]).toContain("현금 0원을 뺀 자산이 지금 자산의 100%");
  });
  it("자본잠식 레버리지(0.5점)는 facts 없음 → 기존 문구", () => {
    const g = computeAssetGrade(inputs({ report: report({ equity: -1 }) }));
    expect(g.axes[2].facts).toBeUndefined();
  });
});

describe("저장·AI 형식 불변 — facts는 화면 전용", () => {
  const g = computeAssetGrade(inputs());
  it("toSnapshotGrade 출력에 facts·문장 없음(overall·tier·axes 점수만)", () => {
    const snap = toSnapshotGrade(g);
    expect(Object.keys(snap).sort()).toEqual(["axes", "overall", "tier"]);
    expect(JSON.stringify(snap)).not.toMatch(/facts|firstNet|topLabel|cagr/);
    expect(Object.values(snap.axes).every((v) => v === null || typeof v === "number")).toBe(true);
  });
  it("reason·action 데이터는 유지(AI 프롬프트 diff 0) — facts만 추가", () => {
    expect(g.axes.every((a) => typeof a.reason === "string" && a.reason.length > 0 && typeof a.action === "string")).toBe(true);
  });
});

describe("공유·인증 카드 미노출(소스) — 새 원장·5축 문장 금액이 카드에 실리지 않는다", () => {
  const root = process.cwd();
  const share = ["share-card.tsx", "share-menu.tsx"].map((f) => readFileSync(path.join(root, "src/app/(main)/_components/header-menu/share", f), "utf8")).join("\n");
  it("share 경로는 성적표 화면·문장·화면 기준 모듈을 import하지 않는다", () => {
    for (const w of ["performance-summary", "axis-fact-lines", "performance-basis", "asset-report-view", "trend-card", "grade-bars"]) expect(share).not.toContain(w);
    expect(share).not.toMatch(/\.facts\b|axisFactLines/);
  });
  it("AI 프롬프트 본문은 새 모듈을 쓰지 않는다", () => {
    const ai = readFileSync(path.join(root, "src/lib/ai-prompts.ts"), "utf8");
    for (const w of ["performance-basis", "axis-fact-lines", "facts"]) expect(ai).not.toContain(w);
  });
});

describe("diff 0 소스 가드 — 공용 계산·스냅샷 쓰기는 그대로", () => {
  const ctxSrc = readFileSync(path.join(process.cwd(), "src/contexts/asset-data-context.tsx"), "utf8");
  it("getAssetSummary 합산식·환차 식 불변", () => {
    expect(ctxSrc).toContain("const totalCost = realEstateCost + physicalCost + stockCost + cryptoCost + cashValue; // 현금은 원금=현재가로 취급");
    expect(ctxSrc).toContain("const totalProfit = totalValue - totalCost;");
    expect(ctxSrc).toContain("return sum + item.quantity * item.averagePrice * getMultiplier(item.currency);");
  });
  it("성적표 기준 모듈·문장 모듈은 저장·서버·GA 접근 0", () => {
    for (const f of ["performance-basis.ts", "axis-fact-lines.ts", "performance-flow.ts"]) {
      expect(readFileSync(path.join(process.cwd(), "src/lib/report", f), "utf8"), f).not.toMatch(/localStorage|sessionStorage|fetch\(|track\(|STORAGE_KEYS/);
    }
  });
});

describe("D2·D1 (5.269 qa)", () => {
  it("숫자 덩어리(%·원+조사)는 줄바꿈 불가 조각이고 원문은 보존된다", () => {
    const t = "지금 자산의 88%이고, 대출 118,000,000원은 72%로 보여요.";
    const parts = splitNoBreak(t);
    expect(parts.map((p) => p.t).join("")).toBe(t);
    const nb = parts.filter((p) => p.nb).map((p) => p.t);
    expect(nb).toContain("88%이고,");
    expect(nb).toContain("72%로");
  });
  it("모든 축 문장의 숫자 덩어리는 공백 없이 한 조각", () => {
    const g = computeAssetGrade(inputs());
    for (const a of g.axes) for (const l of axisFactLines(a, ctx())) for (const p of splitNoBreak(l)) if (p.nb) expect(/\s/.test(p.t)).toBe(false);
  });
  it("레버리지 잠정(이자 대비 수익 대기)도 평가어 없는 사실 문장 + 분모 낱말", () => {
    const g = computeAssetGrade(inputs({ coverage: { value: 0, ready: false } }));
    const ax = g.axes.find((a) => a.key === "leverage")!;
    expect(ax.pending).toBe(true);
    const l = axisFactLines(ax, ctx());
    expect(l.length).toBe(2);
    for (const t of l) expect(FORBIDDEN.test(t)).toBe(false);
    expect(l[0]).toContain("지금 자산의");
    expect(l[0]).not.toMatch(/건전|높음/);
  });
});

describe("R1·R2 (5.269 CEO)", () => {
  it("divUnknown(noBand) 레버리지: 평가어 0, 지금 자산 N원의 N%, 구간 문장 없음", () => {
    const g = computeAssetGrade(inputs({ coverage: { value: 0, ready: false } }));
    const ax = g.axes.find((a) => a.key === "leverage")!;
    const l = axisFactLines(ax, ctx({ noBand: true }));
    expect(l.length).toBe(2);
    expect(l[0]).toContain("지금 자산 523,560,000원의 41%예요(보증금 제외)");
    expect(l[1]).toContain("1년 이자(추정)");
    for (const t of l) { expect(FORBIDDEN.test(t)).toBe(false); expect(t).not.toMatch(/구간|건전|높음/); }
  });
  it("환율 몫이 반올림해 0.0%면 시세·환율 괄호 생략", () => {
    const g = computeAssetGrade(inputs());
    const ax = g.axes.find((a) => a.key === "earningQuality")!;
    const tiny = axisFactLines(ax, ctx({ currencyGain: 10_000 }))[0];
    expect(tiny).not.toContain("환율");
    const real = axisFactLines(ax, ctx({ currencyGain: 3_000_000, totalProfit: 38_260_000 }))[0];
    expect(real).toContain("환율 +0.6%");
  });
  it("뷰: divUnknown여도 레버리지는 noBand 문장을 쓴다(소스 가드)", () => {
    const src = readFileSync(path.join(process.cwd(), "src/app/(main)/_components/views/activity/asset-report-view.tsx"), "utf-8");
    expect(src).toContain("noBand: divUnknown");
  });
});

describe("5축 레버리지 펼침 투자 대출 4행(5.269 대표 수정 2차) — 소스 연결·낱말·조건", () => {
  const src = readFileSync(path.join(process.cwd(), "src/app/(main)/_components/views/activity/asset-report-view.tsx"), "utf-8");
  it("낱말 4개·testId 4개, 옛 `남긴 돈`·`금융자산·연간` 없음, main과 같은 값 변수 사용", () => {
    for (const t of ["투자 대출(부동산 담보 제외)", "1년 투자 수익 몫", "− 투자 대출 이자(추정)", "= 이자 뺀 투자 수익 몫", "grade-leverage-invest-${k}", "report.investLoanBalance", "leveragedReturn", "report.annualInterestInvest", "netLeverage"]) expect(src).toContain(t);
    expect(src).not.toContain('>금융자산·연간<');
    expect(src).not.toContain("몫 남긴 돈\"");
  });
  it("투자 대출·원가 0이거나 수익 조회 전·실패면 행 숨김(빈 값·불러오는 중 행 없음)", () => {
    expect(src).toContain("const investRowsReady = report.investLoanBalance > 0 && report.financialInvestCost > 0 && interestCompareReady && !kisUnavailable;");
    expect(src).toContain('axis.key === "leverage" && investRowsReady');
    expect(src).not.toContain("불러오는 중…");
  });
});
