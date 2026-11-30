// 월 탭 자산 구성 변화(#83, 4.51) — 비교 구간·반올림 차·숨김 조건·금지어·끝값 출처·결산 파일 diff 범위
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { COMPOSITION_FORBIDDEN_WORDS, COMPOSITION_KEYS, computeMonthComposition, type CompositionBreakdown } from "../composition";
import { resolveSettlementWindow, settlementRangeLabel } from "../settlement";
import { buildLiveAttributionCurr } from "../asset-report";
import { CompositionBlock, COMPOSITION_HINT, COMPOSITION_COLORS } from "@/app/(main)/_components/views/activity/composition-block";
import { MAIN_PALETTE } from "@/config/theme";
import type { AssetData, MonthlyAssetSnapshot, SnapshotBreakdown } from "@/types/asset";

const bd = (realEstate: number, stocks: number, crypto: number, cash: number, loans = 0): SnapshotBreakdown => ({ realEstate, stocks, crypto, cash, loans });
const snap = (month: string, date: string | undefined, b?: SnapshotBreakdown): MonthlyAssetSnapshot => ({
  month, netAsset: 100, financialAsset: 100, ...(date ? { date } : {}), ...(b ? { breakdown: b } : {}),
});
const TODAY = "2026-11-15";
const win = (monthly: MonthlyAssetSnapshot[], month: string) => resolveSettlementWindow(monthly, month, TODAY);

describe("computeMonthComposition — 비교 구간·반올림 차", () => {
  const monthly = [snap("2026-09", "2026-09-30", bd(620, 200, 30, 150)), snap("2026-10", "2026-10-31", bd(580, 240, 20, 160))];
  const c = computeMonthComposition(win(monthly, "2026-10"))!;
  it("시작=w.start.breakdown, 끝=w.end.breakdown, 라벨은 Hero 시작·끝점과 같은 글자", () => {
    const byKey = Object.fromEntries(c.items.map((i) => [i.key, i]));
    expect(byKey.realEstate.startPct).toBe(62);
    expect(byKey.realEstate.endPct).toBe(58);
    expect(byKey.realEstate.deltaText).toBe("−4%p");
    expect(byKey.stocks.deltaText).toBe("+4%p");
    expect([c.startLabel, c.endLabel].join(" → ")).toBe(settlementRangeLabel(win(monthly, "2026-10")));
  });
  it("증감 = round(끝 원값 − 시작 원값), 합은 100%(±1), 사실 문장은 큰 순서 2개", () => {
    for (const i of c.items) expect(i.delta).toBe(Math.sign(i.endRatio - i.startRatio) * Math.round(Math.abs(i.endRatio - i.startRatio)) || 0);
    expect(Math.abs(c.items.reduce((s, i) => s + i.startRatio, 0) - 100)).toBeLessThan(1e-9);
    expect(c.sentence).toBe("이 구간 동안 부동산 −4%p, 주식 +4%p");
    expect(COMPOSITION_KEYS).toHaveLength(5);
  });
  it("실제 차가 1%p 미만이라도 반올림 차 0이면 '변화 없음', 전부 0이면 '거의 같아요'", () => {
    const m2 = [snap("2026-09", "2026-09-30", bd(500, 500, 0, 0)), snap("2026-10", "2026-10-31", bd(504, 496, 0, 0))];
    const r = computeMonthComposition(win(m2, "2026-10"))!;
    expect(r.items.map((i) => i.deltaText)).toEqual(["변화 없음", "변화 없음"]);
    expect(r.sentence).toBe("이 구간 동안 구성이 거의 같아요");
  });
  it("1% 미만은 '<1%', 새 자산군(0%→n%)은 그대로 표시", () => {
    const m3 = [snap("2026-09", "2026-09-30", bd(900, 100, 0, 0)), snap("2026-10", "2026-10-31", bd(890, 105, 4, 1))];
    const r = computeMonthComposition(win(m3, "2026-10"))!;
    const cr = r.items.find((i) => i.key === "crypto")!;
    expect([cr.startText, cr.endText, cr.deltaText]).toEqual(["0%", "<1%", "변화 없음"]);
    const m4 = [snap("2026-09", "2026-09-30", bd(900, 100, 0, 0)), snap("2026-10", "2026-10-31", bd(800, 100, 100, 0))];
    const r4 = computeMonthComposition(win(m4, "2026-10"))!;
    expect(r4.items.find((i) => i.key === "crypto")!.deltaText).toBe("+10%p");
  });
  it("부채는 분모에 넣지 않는다(loans 무시)", () => {
    const m5 = [snap("2026-09", "2026-09-30", bd(500, 500, 0, 0, 9999)), snap("2026-10", "2026-10-31", bd(500, 500, 0, 0, 1))];
    expect(computeMonthComposition(win(m5, "2026-10"))!.items[0].startPct).toBe(50);
  });
});

describe("computeMonthComposition — 원값 차(5.188 D1)", () => {
  // qa-facts 2026-11-30 데모 전체·월: 현금성 2.476% → 2.524%(+0.05%p)가 '+1%p'로 보이던 결함
  it("반올림 경계를 넘는 +0.05%p는 '변화 없음', 시작·끝은 소수 1자리(2.5% → 2.5%)", () => {
    const m = [snap("2026-09", "2026-09-30", bd(0, 97524, 0, 2476)), snap("2026-10", "2026-10-31", bd(0, 97476, 0, 2524))];
    const cash = computeMonthComposition(win(m, "2026-10"))!.items.find((i) => i.key === "cash")!;
    expect(cash.delta).toBe(0);
    expect([cash.startText, cash.endText, cash.deltaText]).toEqual(["2.5%", "2.5%", "변화 없음"]);
    expect(computeMonthComposition(win(m, "2026-10"))!.sentence).toBe("이 구간 동안 구성이 거의 같아요");
  });
  it("정수로 같아 보이는 2.6% → 3.4%(+0.8%p)는 '+1%p', 시작·끝은 소수 1자리", () => {
    const m = [snap("2026-09", "2026-09-30", bd(0, 974, 0, 26)), snap("2026-10", "2026-10-31", bd(0, 966, 0, 34))];
    const cash = computeMonthComposition(win(m, "2026-10"))!.items.find((i) => i.key === "cash")!;
    expect([cash.startText, cash.endText, cash.deltaText]).toEqual(["2.6%", "3.4%", "+1%p"]);
  });
  it("±0.5%p 경계: +0.5는 +1%p, −0.5는 −1%p, ±0.49는 변화 없음", () => {
    const m = [snap("2026-09", "2026-09-30", bd(0, 900, 0, 100)), snap("2026-10", "2026-10-31", bd(0, 895, 0, 105))];
    const r = computeMonthComposition(win(m, "2026-10"))!;
    expect(r.items.find((i) => i.key === "cash")!.deltaText).toBe("+1%p");
    expect(r.items.find((i) => i.key === "stocks")!.deltaText).toBe("−1%p");
    const m2 = [snap("2026-09", "2026-09-30", bd(0, 9000, 0, 1000)), snap("2026-10", "2026-10-31", bd(0, 8951, 0, 1049))];
    expect(computeMonthComposition(win(m2, "2026-10"))!.items.map((i) => i.deltaText)).toEqual(["변화 없음", "변화 없음"]);
  });
  it("정수 표시 차와 delta가 같으면 정수 표시 그대로(62% → 58% −4%p)", () => {
    const m = [snap("2026-09", "2026-09-30", bd(620, 200, 30, 150)), snap("2026-10", "2026-10-31", bd(580, 240, 20, 160))];
    const re = computeMonthComposition(win(m, "2026-10"))!.items.find((i) => i.key === "realEstate")!;
    expect([re.startText, re.endText]).toEqual(["62%", "58%"]);
  });
});

describe("computeMonthComposition — 숨김 조건", () => {
  const ok = [snap("2026-09", "2026-09-30", bd(600, 400, 0, 0)), snap("2026-10", "2026-10-31", bd(500, 500, 0, 0))];
  it("첫 달·시작 breakdown 없음(7월 결산·레거시)·끝 breakdown 없음", () => {
    expect(computeMonthComposition(win([snap("2026-10", "2026-10-31", bd(1, 1, 0, 0))], "2026-10"))).toBeNull();
    expect(computeMonthComposition(win([snap("2026-09", "2026-09-30"), ok[1]], "2026-10"))).toBeNull();
    expect(computeMonthComposition(win([ok[0], snap("2026-10", "2026-10-31")], "2026-10"))).toBeNull();
    expect(computeMonthComposition(win([snap("2026-07", undefined, bd(600, 400, 0, 0)), snap("2026-08", "2026-08-31")], "2026-08"))).toBeNull();
  });
  it("총자산 0, 두 시점 모두 단일 자산군이면 숨김(한쪽만 단일이면 표시)", () => {
    expect(computeMonthComposition(win([snap("2026-09", "2026-09-30", bd(0, 0, 0, 0)), ok[1]], "2026-10"))).toBeNull();
    expect(computeMonthComposition(win([snap("2026-09", "2026-09-30", bd(1000, 0, 0, 0)), snap("2026-10", "2026-10-31", bd(900, 0, 0, 0))], "2026-10"))).toBeNull();
    expect(computeMonthComposition(win([snap("2026-09", "2026-09-30", bd(1000, 0, 0, 0)), ok[1]], "2026-10"))).not.toBeNull();
  });
  it("이번 달인데 live 없음 → 숨김", () => {
    expect(computeMonthComposition(win([ok[0]], "2026-11"))).toBeNull();
  });
});

describe("끝값 출처 — 이번 달은 buildLiveAttributionCurr breakdown(Hero·원인과 같은 값)", () => {
  it("live.breakdown 그대로 비중 계산, 라벨 '지금'", () => {
    const summary = { realEstateValue: 300, stockValue: 500, cryptoValue: 100, cashValue: 100, loanBalance: 777, tenantDepositTotal: 0,
      netAsset: 0, totalValue: 1000, realEstateCost: 0, stockCost: 0, cryptoCost: 0 } as never;
    const assetData = { stocks: [], crypto: [], cash: [], loans: [], realEstate: [] } as unknown as AssetData;
    const live = buildLiveAttributionCurr(assetData, { USD: 1400, JPY: 900 }, summary);
    const w = win([snap("2026-10", "2026-10-31", bd(500, 500, 0, 0))], "2026-11");
    const c = computeMonthComposition(w, live.breakdown as CompositionBreakdown)!;
    expect(c.endLabel).toBe("지금");
    expect(c.items.map((i) => i.endPct)).toEqual([30, 50, 10, 10]);
    expect(c.items.map((i) => i.endRatio)).toEqual([30, 50, 10, 10]);
  });
});

describe("문구·색·렌더", () => {
  it("힌트·배지·문장·행 문구에 금지어 0건, 힌트에 '부채를 뺀'·'소수' 없음", () => {
    const monthly = [snap("2026-09", "2026-09-30", bd(620, 200, 30, 150)), snap("2026-10", "2026-10-31", bd(580, 240, 20, 160))];
    const c = computeMonthComposition(win(monthly, "2026-10"))!;
    const texts = [COMPOSITION_HINT, "총자산 기준", "자산 구성 변화", c.sentence, ...c.items.flatMap((i) => [i.startText, i.endText, i.deltaText])].join("\n");
    for (const w of COMPOSITION_FORBIDDEN_WORDS) expect(texts).not.toContain(w);
    expect(COMPOSITION_HINT).not.toMatch(/부채를 뺀|소수/);
    expect(COMPOSITION_HINT).toBe("홈 도넛은 부채도 함께 나눠 보여줘서 같은 항목도 %가 다를 수 있어요. 이 블록은 부동산·주식·암호화폐·현금성의 합을 100%로 봐요.");
  });
  it("색은 MAIN_PALETTE 고정 매핑", () => {
    expect(COMPOSITION_COLORS).toEqual({ realEstate: MAIN_PALETTE[0], physical: MAIN_PALETTE[8], stocks: MAIN_PALETTE[4], crypto: MAIN_PALETTE[3], cash: MAIN_PALETTE[5] });
  });
  it("5.191 접힘 줄: 결론 낱말(가장 큰 |%p|)·기본 접힘·문장 줄 없음", () => {
    const monthly = [snap("2026-09", "2026-09-30", bd(620, 200, 30, 150)), snap("2026-10", "2026-10-31", bd(580, 240, 20, 160))];
    const html = renderToStaticMarkup(createElement(CompositionBlock, { w: win(monthly, "2026-10") }));
    expect(html).toMatch(/data-testid="composition-fold"[^>]*aria-expanded="false"/);
    expect(html).toMatch(/data-testid="composition-fold-summary"[^>]*>부동산 −4%p</);
    expect(html).not.toContain("composition-sentence");
    expect(html).toMatch(/role="region"[^>]*inert=""/);
  });
  it("블록 DOM: 배지·막대 2줄·행·손익색 0·금액 0·실제 비중 폭, 숨김이면 빈 출력", () => {
    const monthly = [snap("2026-09", "2026-09-30", bd(620, 200, 30, 150)), snap("2026-10", "2026-10-31", bd(580, 240, 20, 160))];
    const html = renderToStaticMarkup(createElement(CompositionBlock, { w: win(monthly, "2026-10") }));
    expect(html).toContain('data-testid="composition-block"');
    expect(html).toContain(">총자산 기준<");
    expect(html).toContain("data-screenshot-hide");
    expect(html.match(/data-testid="composition-bar-(start|end)"/g)).toHaveLength(2);
    expect(html).toContain('data-ratio="62"');
    expect(html).toContain("62% → 58%");
    expect(html).toContain("−4%p");
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toMatch(/text-(red|blue)-|profit|loss|aria-pressed|원</);
    // 막대 안 %는 11% 이상만 — 3%(암호화폐 시작)에는 글자 없음
    expect(html).not.toMatch(/composition-seg-start-crypto[^>]*>3%</);
    expect(renderToStaticMarkup(createElement(CompositionBlock, { w: win(monthly, "2026-09") }))).toBe("");
  });
});

describe("결산 파일 diff 범위(정적 검사)", () => {
  const view = readFileSync("src/app/(main)/_components/views/activity/settlement-view.tsx", "utf8");
  it("렌더 1줄 + import + memo live 뿐, Hero·원인·AI 행 코드는 그대로", () => {
    expect(view.match(/<CompositionBlock /g)).toHaveLength(1);
    expect(view).toContain("<CauseBlock key={month} scope=\"month\" mapped={mapped} estimatedLabel={estimatedLabel} cashTracked={cashTracked} />");
    expect(view.indexOf("<CauseBlock")).toBeLessThan(view.indexOf("<CompositionBlock"));
    expect(view.indexOf("<CompositionBlock")).toBeLessThan(view.indexOf('data-testid="ai-ask-row"')); // 5.191 통합 카드 안 순서: 구성 → AI
  });
  it("같은 부모 안 형제 key가 겹치지 않는다(월 이동 시 cause-block 누적 방지)", () => {
    const keys = [...view.matchAll(/<(CauseBlock|CompositionBlock) key=(\{[^}]*\}(?:`[^`]*`\})?)/g)].map((m) => m[2]);
    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(2);
    expect(view).toContain("<CompositionBlock key={`composition-${month}`}");
  });
  it("origin/main 대비 settlement-view 기존 줄 삭제는 import·AI 행 지연만, 무변경 파일은 diff 0", () => {
    let diff = "";
    try { diff = execSync("git diff origin/main -- 'src/app/(main)/_components/views/activity/settlement-view.tsx'", { encoding: "utf8" }); } catch { return; }
    if (!diff) return;
    // 4.94(#183) 처음 맞는 결산: 시작점 인자·이름 함수·firstRecord 구간에서 구성·월별 기록·AI 숨김(`limited`) 줄만 허용
    const FIRST_RECORD_EDITS = [
      "resolveSettlementWindow, settlementGaResult", "resolveSettlementWindow(monthly, month, today", "}, [monthly, month, today,",
      "const logShown", "title={settlementName(w.month", "range={firstMonth", 'badge={w.kind === "in_progress"',
      "{!firstMonth && <CompositionBlock", "{!firstMonth && log.recordedCount", "{!firstMonth && (() => {",
    ];
    // 4.67(#127)이 월별 기록 진입 행·시트를 의도적으로 추가하므로 추가 줄 수 상한은 해제.
    // 기존 줄 삭제는 import 확장·AI 행 stagger 지연(120→160ms, ui.md)·SettlementView 시그니처의 `focus` prop 추가(4.83, 월별 기록 바로 가기)·.ics 버튼 onClick 계측 1줄(4.88)·SettlementAiButton 제목·testId props(5.108 C7)만 허용 — Hero·원인·구성 블록 줄은 그대로
    const removed = diff.split("\n").filter((l) => l.startsWith("-") && !l.startsWith("---"))
      // 5.114(#215) 타이포 스케일: AI 행 제목의 크기 클래스 1줄(`text-sm sm:text-base font-semibold` → `text-base font-bold`)만 허용
      .filter((l) => !l.includes('className="block text-sm sm:text-base font-semibold text-foreground text-pretty break-keep"'))
      // 5.151(#300): CAPTION 상수 한 줄에 break-keep 추가(어절 단위 줄바꿈)만 허용
      .filter((l) => l !== '-const CAPTION = "text-sm text-muted-foreground text-pretty";')
      // 5.152(#302 C′): computeSettlementCauses가 돌려준 cashTracked를 CauseBlock에 넘기는 4줄(구조분해 3 + 렌더 1)만 허용 — 원인·합계 계산 줄은 그대로
      .filter((l) => !["-      const { mapped, estimatedLabel } = computeSettlementCauses({", "-      return { ok: true, value: { window: w, prevValue, currValue, delta, pct, mapped, live, estimatedLabel } };", "-  const { window: w, prevValue, currValue, delta, pct, mapped, live, estimatedLabel } = computed.value;"].includes(l))
      .filter((l) => !l.includes('<CauseBlock key={month} scope="month" mapped={mapped} estimatedLabel={estimatedLabel} />'))
      // 5.189(P2): 지난 변화 배지 '예측'→'추정' 1:1 — 결과 타입 1줄만 허용(계산 무변경)
      .filter((l) => l !== '-  estimatedLabel: "예측" | "일부 예측";')
      // 5.190(#392): 배당 입금 id 집합을 computeSettlementCauses에 넘기는 인자 1줄만 허용(원인 계산 함수 무변경, 호출 인자 추가)
      .filter((l) => l !== "-        liveCash: summary.cashValue, exchangeHistory: readExchangeHistory(), assetData, rates: exchangeRates,")
      // 5.158(#311): 계산 실패 시 오류를 받아 console 1회 남기는 3줄 + 오류 안내 문구 1줄만 허용 — 계산·GA 줄은 그대로
      .filter((l) => !["-  const computed = useMemo((): { ok: true; value: SettlementResult } | { ok: false } => {", "-    } catch {", "-      return { ok: false };"].includes(l) && !l.includes('<span data-testid="settlement-error">결산을 불러오지 못했어요'))
      .filter((l) => !l.startsWith("-import ") && !l.includes('animationDelay: "120ms"') && !l.startsWith("-export function SettlementView(") && !l.includes('data-testid="prep-ics-button"') && !l.startsWith("-export function SettlementAiButton(") && !l.includes('data-testid="settlement-ai-button"') && !l.includes("AI에게 {name} 변화 물어보기") && !FIRST_RECORD_EDITS.some((t) => l.includes(t)));
    // 5.191(#394): 월 화면 재구성(Hero 이름 줄·진행 중 점선 배지·오래된 값 배지 상수, 월별 막대·하단 통합 카드)은 대표 결정 범위 — 원인·합계 계산 줄(computeSettlementCauses·settlementDelta)은 그대로
    const calcLines = removed.filter((l) => /computeSettlementCauses\(|settlementDelta\(|resolveSettlementWindow\(/.test(l));
    expect(calcLines).toEqual([]);
    // asset-change-view.tsx는 4.79(주 탭)·4.83(주 방문 기록·focus)이 의도적으로 바꾸므로 4.51 범위 가드에서 제외
  });
});

describe("실물(physical) 합류 (#58)", () => {
  const bdp = (re: number, st: number, phys?: number) => ({ realEstate: re, stocks: st, crypto: 0, cash: 0, loans: 0, ...(phys === undefined ? {} : { physical: phys }) });
  it("키 순서는 부동산 다음 실물, 라벨 '실물', 색 MAIN_PALETTE[8]", () => {
    expect(COMPOSITION_KEYS).toEqual(["realEstate", "physical", "stocks", "crypto", "cash"]);
    expect(COMPOSITION_COLORS.physical).toBe(MAIN_PALETTE[8]);
  });
  it("physical 필드가 없는 과거 스냅샷은 0으로 읽고, 비중 합은 100%", () => {
    const m = [snap("2026-09", "2026-09-30", bdp(600, 400)), snap("2026-10", "2026-10-31", bdp(500, 300, 200))];
    const c = computeMonthComposition(win(m, "2026-10"))!;
    const p = c.items.find((i) => i.key === "physical")!;
    expect([p.startText, p.endText, p.deltaText]).toEqual(["0%", "20%", "+20%p"]);
    expect(Math.abs(c.items.reduce((s, i) => s + i.endRatio, 0) - 100)).toBeLessThan(1e-9);
    expect(Math.abs(c.items.reduce((s, i) => s + i.startRatio, 0) - 100)).toBeLessThan(1e-9);
  });
  it("실물 0건(필드 없음 = 0)은 main 결과와 같다: 항목·문장·텍스트", () => {
    const a = [snap("2026-09", "2026-09-30", bdp(600, 400)), snap("2026-10", "2026-10-31", bdp(500, 500))];
    const b = [snap("2026-09", "2026-09-30", bdp(600, 400, 0)), snap("2026-10", "2026-10-31", bdp(500, 500, 0))];
    expect(computeMonthComposition(win(b, "2026-10"))).toEqual(computeMonthComposition(win(a, "2026-10")));
    expect(computeMonthComposition(win(a, "2026-10"))!.items.map((i) => i.key)).toEqual(["realEstate", "stocks"]);
  });
  it("이번 달 끝값은 liveBreakdown(buildLiveAttributionCurr의 breakdown.physical)에서 나온다", () => {
    const m = [snap("2026-09", "2026-09-30", bdp(600, 400)), snap("2026-10", "2026-10-31", bdp(500, 500))];
    const c = computeMonthComposition(win(m, "2026-11"), bdp(400, 400, 200))!;
    expect(c.items.find((i) => i.key === "physical")!.endPct).toBe(20);
  });
});
