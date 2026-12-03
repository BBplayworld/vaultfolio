// 웰컴 미리보기(screenshotMode) 도넛 마크업 고정 — #4.46 #82 이전(main 5391ba3)에서 뽑은 값.
// 홈 도넛 정돈이 웰컴 경로를 건드리지 않는지 이후 회귀도 잡는다.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { AssetDonutChart, DonutLabel } from "../dashboard";

const ITEMS = [
  { key: "realEstate", name: "부동산", value: 300_000_000, color: "#5b6fbf", pct: 60 },
  { key: "financial", name: "금융자산", value: 150_000_000, color: "#3a9e6e", pct: 30 },
  { key: "liability", name: "부채", value: 50_000_000, color: "#c0625a", pct: 10 },
];

describe("웰컴 도넛(screenshotMode) 고정 스냅샷", () => {
  it("DonutLabel 3줄 라벨", () => {
    const html = renderToStaticMarkup(
      <svg>
        <DonutLabel cx={100} cy={100} midAngle={45} innerRadius={45} outerRadius={110} name="부동산" pct={60} value={300_000_000} activeTab="all" itemKey="realEstate" legacy />
        <DonutLabel cx={100} cy={100} midAngle={200} innerRadius={45} outerRadius={110} name="부채" pct={4} value={5_000_000} activeTab="all" itemKey="liability" legacy />
      </svg>,
    );
    expect(html).toMatchSnapshot();
  });
  it("AssetDonutChart 래퍼·범례", () => {
    const html = renderToStaticMarkup(<AssetDonutChart items={ITEMS} netAsset={400_000_000} screenshotMode />);
    expect(html).toMatchSnapshot();
  });
});

// 5.197 R1 — 웰컴 미리보기만 범례 3줄을 켠다(showLegend). 미지정 소비처(인증카드·홈 경로)는 위 스냅샷 그대로
describe("웰컴 범례 켬(showLegend, 5.197 R1)", () => {
  const label = (name: string, pct: number, fitMin: boolean) =>
    renderToStaticMarkup(<svg><DonutLabel cx={100} cy={100} midAngle={45} innerRadius={45} outerRadius={110} name={name} pct={pct} value={1} activeTab="all" itemKey="k" legacy fitMin={fitMin} /></svg>);
  it("라벨은 DONUT_LABEL_MIN_PCT 미만 숨김 — 금융자산 6.0%·부채 3.5% 0, 부동산 90.6%만", () => {
    expect(label("금융자산", 6.0, true)).not.toContain("<text");
    expect(label("부채", 3.5, true)).not.toContain("<text");
    expect(label("부동산", 90.6, true)).toContain("부동산");
    // 기본(fitMin 없음)은 기존 legacy 기준(5%) 그대로
    expect(label("금융자산", 6.0, false)).toContain("금융자산");
  });
  it("범례 3줄 노출(hidden 해제)·금액 tabular-nums, 미지정이면 기존 hidden 유지", () => {
    const on = renderToStaticMarkup(<AssetDonutChart items={ITEMS} netAsset={400_000_000} screenshotMode showLegend />);
    const legend = on.match(/<div data-testid="preview-donut-legend" class="([^"]*)"/)?.[1] ?? "";
    expect(legend).not.toMatch(/(^| )hidden( |$)/);
    expect(on.match(/class="ml-auto text-sm tabular-nums /g)?.length).toBe(3);
    const off = renderToStaticMarkup(<AssetDonutChart items={ITEMS} netAsset={400_000_000} screenshotMode />);
    expect(off).not.toContain("preview-donut-legend");
    expect(off).toContain('class="grid gap-x-2 hidden gap-y-0.5');
  });
});
