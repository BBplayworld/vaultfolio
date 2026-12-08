// 5.124 #237 연 원인 블록 → 5.191 CauseBars 평탄화 — 행 금액·대출 없음·현금 링크·전부 예측 안내·1월 초 DOM.
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { AssetData, MonthlyAssetSnapshot } from "@/types/asset";
import {
  FIXTURE_TODAY, M, R0, R1, decEnd, fixtureMonthly, legacy, mkSnap, now, sDec, sNov, sOct, state, summaryOf,
} from "@/lib/report/__tests__/year-settlement-fixture";

const h = vi.hoisted(() => ({ track: vi.fn(), navigate: vi.fn() }));
vi.mock("@/lib/analytics/ga", async (orig) => ({ ...(await orig<typeof import("@/lib/analytics/ga")>()), track: h.track }));
vi.mock("@/app/(main)/_components/layout/navigation/navigation-context", async (orig) => ({
  ...(await orig<typeof import("@/app/(main)/_components/layout/navigation/navigation-context")>()),
  useAssetNavigation: () => ({ navigate: h.navigate }),
}));

import { buildYearSettlementModel, YearSettlementBlock } from "../year-settlement-block";
import { buildYearBars, yearFirstHeroTitle } from "../net-asset-chart";
import { withDisplayCurrentYear } from "@/lib/asset/yearly-auto";
import { readFileSync } from "node:fs";
import { featureTitleOf } from "@/lib/analytics/ga";

const build = (o: { data?: AssetData; monthly?: MonthlyAssetSnapshot[]; today?: string } = {}) => {
  const data = o.data ?? now;
  const today = o.today ?? FIXTURE_TODAY;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${today}T03:00:00Z`));
  try {
    return buildYearSettlementModel({ assetData: data, monthly: o.monthly ?? fixtureMonthly, daily: [], rates: R1, exchangeHistory: {}, summary: summaryOf(data, R1), today });
  } finally {
    vi.useRealTimers();
  }
};
const html = (o: Parameters<typeof build>[0] = {}) => renderToStaticMarkup(<YearSettlementBlock model={build(o)} />);
const valueOf = (markup: string, testId: string) => Number(new RegExp(`data-testid="${testId}" data-value="(-?\\d+)"`).exec(markup)?.[1]);

// 5.191: 연 원인은 월·주·일과 같은 CauseBars 행(묶음 머리·결론 문장 없음). 행 합 = 현행 묶음·기간 행 합
const rowOf = (markup: string, key: string) => Number(new RegExp(`data-testid="cause-row" data-key="${key}" data-value="(-?\\d+)"`).exec(markup)?.[1]);
const rowKeys = (markup: string) => [...markup.matchAll(/data-testid="cause-row" data-key="([a-z]+)"/g)].map((m) => m[1]);

describe("예측 섞임 픽스처(S2)", () => {
  const out = html();
  it("제목 `변화 원인`, 순유입·시세·환율·대출·기록 안 된 변화·`1~10월(기록 전)` 행 금액", () => {
    expect(out).toContain('data-testid="cause-bars" data-period="year" data-state="mixed"');
    expect(out).toContain(">변화 원인<");
    expect(rowOf(out, "income")).toBe(3 * M);
    expect(rowOf(out, "price") + rowOf(out, "fx")).toBe(3_300_000); // 현행 불어난 돈 묶음 값
    expect(rowOf(out, "loan")).toBe(-200_000);
    expect(rowOf(out, "unrecorded")).toBe(-100_000);
    expect(rowOf(out, "period")).toBe(12 * M);
    expect(out.replace(/<[^>]+>/g, "")).toContain("1~10월(기록 전)"); // 5.194 #401 B: 괄호 앞 <wbr> — 보이는 글자로 비교
  });
  it("행은 |금액| 큰 순, 4줄 이상이라 상위 2 + 외 N개(보이는 행 + 외 = 합계)", () => {
    expect(rowKeys(out).slice(0, 2)).toEqual(["period", "income"]);
    const more = Number(/data-testid="cause-more" data-value="(-?\d+)"/.exec(out)?.[1]);
    expect(rowOf(out, "period") + rowOf(out, "income") + more).toBe(build()!.total);
  });
  it("결론 문장·묶음 머리·머리 줄이 없다(CEO 확인: 연 결산 결론 문장 제거)", () => {
    for (const w of ["year-settle-conclusion", "순자산을 늘린 금액은", "넣은 돈", "불어난 돈", "빠져나간 돈", "year-settle-head", "year-settle-group-", "올해 결산", "cause-estimated-badge", "예측", ">0원<"]) expect(out, w).not.toContain(w);
  });
});

describe("상태별 DOM", () => {
  it("하위 1행이면 시세 변동 행 1개(묶음 없음)", () => {
    const flatFx = now; // 환율이 같은 구간(R0)만 쓰면 시세 변동 1행
    const out = renderToStaticMarkup(<YearSettlementBlock model={(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(`${FIXTURE_TODAY}T03:00:00Z`));
      try {
        return buildYearSettlementModel({ assetData: flatFx, monthly: fixtureMonthly, daily: [], rates: R0, exchangeHistory: {}, summary: summaryOf(flatFx, R0), today: FIXTURE_TODAY });
      } finally { vi.useRealTimers(); }
    })()} />);
    expect(rowKeys(out)).toContain("price");
    expect(rowKeys(out)).not.toContain("fx");
  });
  it("대출 없음(S10): 대출 행 DOM 없음", () => {
    const mk = (krwPrice: number, cash: number, y: number) => state({ krwPrice, cash, loan: 0, tx: now.cashTransactions, y2026: y, noLoan: true });
    const cur = mk(63000, 35 * M, 128_400_000);
    const out = html({ data: cur, monthly: [mkSnap(mk(60000, 32 * M, 0), R0, "2026-10", "2026-10-31"), mkSnap(mk(61000, 34 * M, 0), R0, "2026-11", "2026-11-30")] });
    expect(rowKeys(out)).toContain("income");
    expect(rowKeys(out)).not.toContain("loan");
  });
  it("현금 링크: 기록 안 된 변화가 크고 입출금 기록이 없고 현금 계좌가 있으면 1개(행 아래), 계좌 0개면 DOM 없음", () => {
    const noTx = (noCashAccount: boolean) => {
      const mk = (krwPrice: number, cash: number) => state({ krwPrice, cash, loan: 0, tx: [], y2026: 0, noLoan: true, noCashAccount });
      const cur = mk(61000, 40 * M);
      const sO = mkSnap(mk(60000, 32 * M), R0, "2026-10", "2026-10-31");
      const sN = mkSnap(mk(61000, 34 * M), R0, "2026-11", "2026-11-30");
      cur.yearlyNetAssets = [{ year: 2025, netAsset: sO.netAsset - 10 * M, note: "" }, { year: 2026, netAsset: sN.netAsset + 6 * M, note: "자동" }];
      return html({ data: cur, monthly: [sO, sN] });
    };
    const withCash = noTx(false);
    expect(withCash.match(/data-testid="year-settle-cash-link"/g)).toHaveLength(1);
    expect(withCash).toContain("입출금을 기록할 현금 계좌 고르기");
    expect(withCash.lastIndexOf('data-testid="cause-row"')).toBeLessThan(withCash.indexOf("year-settle-cash-link"));
    expect(noTx(true)).not.toContain("year-settle-cash-link");
  });
  it("부호 섞임이어도 결론 줄·기간 캡션 없이 행만", () => {
    const big = { ...now, yearlyNetAssets: [{ year: 2025, netAsset: 100 * M, note: "" }, { year: 2026, netAsset: 140 * M, note: "" }] };
    const out = html({ data: big });
    expect(out).not.toContain("year-settle-conclusion");
    expect(out).not.toContain("year-settle-period-note");
    expect(rowKeys(out)).toContain("period");
  });
  it("전부 예측(S3): 안내 1줄만, 행·결론·링크 없음", () => {
    const out = html({ monthly: [...legacy, fixtureMonthly.at(-1)!] });
    expect(out).toContain('data-state="estimated-only"');
    expect(out).toMatch(/data-testid="year-settle-empty"[^>]*>월 기록이 쌓이면 원인을 나눠 보여드려요</);
    for (const id of ["year-settle-group-", "year-settle-period-row", "year-settle-conclusion", "year-settle-cash-link", 'data-testid="cause-row"', "data-value="]) expect(out, id).not.toContain(id);
  });
  it("1월 초(S6): 닫힌 해 행(머리 줄 없음 — Hero가 `2026년 결산`), 현금 링크 없음", () => {
    const out = html({ data: decEnd, monthly: [sOct, sNov, sDec], today: "2027-01-05" });
    expect(out).toContain('data-state="closed"');
    expect(out).not.toContain("year-settle-head");
    expect(build({ data: decEnd, monthly: [sOct, sNov, sDec], today: "2027-01-05" })!.total).toBe(19 * M);
    expect(out).not.toContain("year-settle-cash-link");
  });
  it("오류: 현행 문구 유지", () => {
    const out = renderToStaticMarkup(<YearSettlementBlock status="error" />);
    expect(out).toMatch(/data-testid="cause-error"[^>]*>변화 원인을 불러오지 못했어요</);
  });
});

describe("첫 해(S4) — Hero와 블록이 같은 시작점(AC-8)", () => {
  const firstYear = { ...now, yearlyNetAssets: [{ year: 2026, netAsset: 118 * M, note: "자동" }] };
  const model = build({ data: firstYear })!;
  it("Hero 제목 `10/31 이후`, 블록 제목 `10/31 이후 결산`, 합계 = 끝값 − 시작점 기록", () => {
    expect(yearFirstHeroTitle(model.firstStart!)).toBe("10/31 이후");
    expect(model.title).toBe(`${yearFirstHeroTitle(model.firstStart!)} 결산`);
    expect(model.total).toBe(model.target.end.netAsset - model.heroStart);
  });
  it("블록: 기간 행 없이 원인 행, 결론 문장 없음", () => {
    const out = renderToStaticMarkup(<YearSettlementBlock model={model} />);
    expect(out).toContain('data-state="first-year"');
    expect(out).not.toContain("순자산을 늘린 금액은");
    expect(rowKeys(out)).not.toContain("period");
  });
  it("Hero는 블록 모델의 시작값·끝값을 그대로 쓰고 `작년 말 순자산 넣기` 링크를 note로 유지한다", () => {
    const src = readFileSync("src/app/(main)/_components/views/activity/net-asset-chart.tsx", "utf8");
    // 5.256(#565): 연 Hero 분기는 use-year-hero.ts(resolveYearHero)로 옮겼다 — 전체·주식 연 탭 공용
    const hero = readFileSync("src/app/(main)/_components/views/activity/use-year-hero.ts", "utf8");
    expect(hero).toContain("heroStart = firstYear.heroStart;");
    expect(hero).toContain("heroEnd = firstYear.target.end.netAsset;");
    expect(src).toMatch(/data-testid="year-first-note"[\s\S]{0,120}<YearlyAddLink \/>/);
    expect(hero).toContain("heroTitle = `${firstYear.target.year}년`;"); // 5.191 이름 = 그 해 + 진행 중 + `10/31 → 오늘`
  });
});

describe("1월 초(S6·S7) — Hero 상태와 무관하게 직전 해 블록", () => {
  it("닫힌 결산 모델이 있으면 새해 블록·첫 해 블록보다 먼저 쓴다(새해 원인 블록은 1/11부터)", () => {
    const src = readFileSync("src/app/(main)/_components/views/activity/net-asset-chart.tsx", "utf8");
    expect(readFileSync("src/app/(main)/_components/views/activity/use-year-hero.ts", "utf8")).toContain("const yearModel = closedModel ?? firstYear ??");
    expect(src).not.toContain('scope="year"');
  });
  it("1/10까지 2026년 값, 1/11부터는 닫힌 결산이 아니다", () => {
    const monthly = [sOct, sNov, sDec];
    expect(build({ data: decEnd, monthly, today: "2027-01-10" })!.title).toBe("2026년 결산");
    expect(build({ data: decEnd, monthly, today: "2027-01-11" })).toBeNull(); // 2027 항목 없음 → 현행 문구, 블록 없음
  });
  it("12/31 화면과 행 구성이 같다(금액은 12월 기록 확정분만큼만 다름)", () => {
    const keys = (m: NonNullable<ReturnType<typeof build>>) => [m.groups?.income !== null, !!m.groups?.growth, m.groups?.loan !== null, !!m.groups?.unrecorded, !!m.period, m.period?.amount];
    const dec31 = build({ data: decEnd, monthly: [sOct, sNov, sDec], today: "2026-12-31" })!;
    const jan1 = build({ data: decEnd, monthly: [sOct, sNov, sDec], today: "2027-01-01" })!;
    expect(keys(jan1)).toEqual(keys(dec31));
    expect(jan1.total).toBe(dec31.total);
  });
});

describe("GA(AC-14) — 값과 함께 그려졌을 때 1회, category만", () => {
  const src = readFileSync("src/app/(main)/_components/views/activity/year-settlement-block.tsx", "utf8");
  it("page_title = `성과·자산 변화·올해 결산`(화면 title `성과·자산 변화`와 분리)", () => {
    expect(featureTitleOf("feature_use", { category: "year_settlement" }, "activity:change")).toBe("성과·자산 변화·올해 결산");
  });
  it("전송은 행이 있을 때만(전부 예측·오류 상태는 0), ref로 1회, 파라미터는 category 하나", () => {
    expect(src).toMatch(/if \(!hasRows \|\| sent\.current\) return;\s*sent\.current = true;\s*track\("feature_use", \{ category: "year_settlement" \}\);/);
    expect(src.match(/track\(/g)).toHaveLength(1);
  });
  it("저장·네트워크 호출이 없다(AC-13)", () => {
    const lib = readFileSync("src/lib/report/year-settlement.ts", "utf8");
    for (const w of ["localStorage", "fetch(", "saveAssetData", "setItem"]) { expect(src).not.toContain(w); expect(lib).not.toContain(w); }
  });
});

describe("ui-review R-1~R-3", () => {
  const NB = " ";
  it("R-3 도움말 2개의 묶음 이름 안 공백은 U+00A0", async () => {
    const { YEAR_SETTLE_COPY } = await import("@/lib/report/year-settlement");
    expect(YEAR_SETTLE_COPY.help).toBe(`배당 입금으로 적은 배당은 불어난${NB}돈에, 적지 않은 배당은 넣은${NB}돈 또는 기록 안 된 변화에 들어가요`); // 5.190 문구
    expect(YEAR_SETTLE_COPY.periodHint).toBe(`달마다 남긴 기록이 없어 넣은${NB}돈과 불어난${NB}돈을 나누지 못해요`);
  });
  it("R-2 새 소식: 경로는 제목, 본문은 월 기록이 쌓인 기간 + 묶음 이름 3개(U+00A0)", async () => {
    const { WHATS_NEW } = await import("@/config/whats-new");
    const e = WHATS_NEW.find((x) => x.id === "20261116-02")!;
    expect(e.title).toBe("성과 › 자산 변화 › 연에 올해 결산이 생겼어요");
    expect(e.body).toBe(`월 기록이 쌓인 기간을 넣은${NB}돈, 불어난${NB}돈, 빠져나간${NB}돈으로 나눠 보여드려요`);
  });
});

describe("5.248 #535 — 올해 저장값 X·지금 값 Y: 합계 = 지금 − 작년 = 올해 막대", () => {
  const prevY = now.yearlyNetAssets.find((y) => y.year === 2025)!;
  it("표시 사본으로 모델을 만들면 total = Y − 작년 값, 올해 막대 net = Y, 저장 원본 불변", () => {
    const Y = Math.round(summaryOf(now, R1).netAsset);
    const X = Y + 3_500_000; // 저장된 종가 기준 값(지금과 다름)
    const stored = now.yearlyNetAssets.map((y) => (y.year === 2026 ? { ...y, netAsset: X } : y));
    const list = withDisplayCurrentYear(stored, 2026, Y);
    const model = build({ data: { ...now, yearlyNetAssets: list } })!;
    expect(model.total).toBe(Y - prevY.netAsset);
    expect(buildYearBars(list, 2026, null).find((b) => b.id === "2026")!.net).toBe(Y);
    expect(stored.find((y) => y.year === 2026)!.netAsset).toBe(X);
  });
  it("닫힌 결산(1/5)은 직전 해 저장값 그대로 — 올해 항목에만 R1 적용", () => {
    const monthly = [sOct, sNov, sDec];
    const before = build({ data: decEnd, monthly, today: "2027-01-05" })!;
    const list = withDisplayCurrentYear(decEnd.yearlyNetAssets, 2027, 123_456_789);
    expect(list.filter((y) => y.year <= 2026)).toEqual(decEnd.yearlyNetAssets.filter((y) => y.year <= 2026));
    expect(build({ data: { ...decEnd, yearlyNetAssets: list }, monthly, today: "2027-01-05" })!.total).toBe(before.total);
  });
});
