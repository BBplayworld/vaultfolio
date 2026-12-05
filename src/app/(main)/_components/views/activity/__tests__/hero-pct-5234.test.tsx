// 5.234 A — 순자산 증감률 규칙 통일: 시작값 ≤ 0이면 % 숨김(null), 표기는 formatHeroPct(U+2212, `-0.0%` 없음).
// 시작값 > 0이면 % 값은 main과 같다(C70). 각 호출 지점(홈 Hero·일·결산·ChangeHero)에서 main 규칙과 나란히 고정한다.
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/app/(main)/_components/layout/navigation/navigation-context", () => ({
  useAssetNavigation: () => ({ navigate: () => {} }),
}));

import { heroPct } from "@/lib/report/hero-cause-display";
import { NetAssetSummaryBox } from "../../home/dashboard";
import { ChangeHero, settlementDelta } from "../change-hero";
import { resolveDayHero } from "../use-day-hero";
import type { AttributionView } from "../week-attribution";
import type { SettlementWindow } from "@/lib/report/settlement";

const M = 10_000;
const stub = (deltaNet: number) => ({ attr: { fromDate: "2026-11-11", deltaNet }, causes: [] }) as unknown as AttributionView;

describe("heroPct — 시작값 ≤ 0·비유한 값이면 null", () => {
  it.each([[-500 * M], [0], [Number.NaN], [Number.POSITIVE_INFINITY]])("시작 %s → null", (start) => {
    expect(heroPct(500 * M, start)).toBeNull();
  });
  it("시작값 > 0이면 main 식 그대로(delta ÷ start × 100) — 소액 시작값도 숨기지 않는다(C70)", () => {
    expect(heroPct(10 * M, 100 * M)).toBe((10 * M / (100 * M)) * 100);
    expect(heroPct(-3 * M, 100 * M)).toBe(-3);
    expect(heroPct(6 * 10_000 * M, 10 * M)).toBe((6 * 10_000 * M / (10 * M)) * 100);
  });
  it("delta가 비유한이면 null", () => {
    expect(heroPct(Number.NaN, 100)).toBeNull();
  });
});

describe("일 Hero(resolveDayHero) — 홈 Hero와 같은 규칙", () => {
  it("시작값 0 → % 없음(main은 0)", () => {
    const h = resolveDayHero(stub(500 * M), "2026-11-11", 500 * M);
    expect(h.kind === "ok" && h.pct).toBeNull();
  });
  it("시작값 −500만 → % 없음", () => {
    const h = resolveDayHero(stub(500 * M), "2026-11-11", 0);
    expect(h.kind === "ok" && h.pct).toBeNull();
  });
  it("시작값 > 0 → main 값과 같다", () => {
    const h = resolveDayHero(stub(20_000), "2026-11-11", 1_000_000);
    expect(h.kind === "ok" && h.pct).toBe((20_000 / 980_000) * 100);
  });
});

describe("월·결산·허브(settlementDelta)", () => {
  const win = (start: number | null, end: number) =>
    ({ start: start === null ? null : { netAsset: start }, end: { netAsset: end } }) as unknown as SettlementWindow;
  it("시작값 −100만 → 900만이면 % 없음(main은 +1000%)", () => {
    expect(settlementDelta(win(-100 * M, 800 * M), 0).pct).toBeNull();
  });
  it("시작값 0 → % 없음, 시작 기록 없음 → % 없음", () => {
    expect(settlementDelta(win(0, 100 * M), 0).pct).toBeNull();
    expect(settlementDelta(win(null, 100 * M), 0).pct).toBeNull();
  });
  it("시작값 > 0 → main 값과 같다", () => {
    expect(settlementDelta(win(100 * M, 110 * M), 0).pct).toBe(10);
    expect(settlementDelta(win(100 * M, 90 * M), 0).pct).toBe(-10);
  });
});

describe("ChangeHero % 표기 — formatHeroPct", () => {
  const html = (pct: number | null) =>
    renderToStaticMarkup(<ChangeHero title="월" delta={-12 * M} pct={pct} start={100 * M} end={88 * M} />);
  it("음수는 U+2212, 하이픈 없음", () => {
    const h = html(-12);
    expect(h).toContain("−12.0%");
    expect(h).not.toContain("-12.0%");
  });
  it("−0.04는 `0.0%`(−0.0% 금지)", () => {
    const h = html(-0.04);
    expect(h).toContain(">0.0%<");
    expect(h).not.toMatch(/[-−]0\.0%/);
  });
  it("양수는 +, null이면 % 요소 없음", () => {
    expect(html(2.5)).toContain("+2.5%");
    expect(html(null)).not.toContain("%");
  });
});

describe("홈 Hero(NetAssetSummaryBox) — pct null이면 괄호 덩어리 없음", () => {
  const change = (pct: number | null) => ({
    deltaNet: 500 * M, pct, isBig: false, negligible: false, label: "전일 대비", estimated: false,
    sentence: null, causes: [], offsetTotal: 0,
  });
  const render = (pct: number | null) =>
    renderToStaticMarkup(<NetAssetSummaryBox netAsset={500 * M} treemapData={[]} change={change(pct) as never} />);
  it("pct null → `▲ +500만`만 있고 (…%) 없음, 라벨은 유지", () => {
    const h = render(null);
    expect(h).toContain("▲ +500만");
    expect(h).not.toMatch(/\(\s*[+−]?\d+\.\d%\)/);
    expect(h).toContain("전일 대비");
  });
  it("pct 값이 있으면 main과 같은 `(+10.0%)`", () => {
    expect(render(10)).toContain("(+10.0%)");
  });
});
