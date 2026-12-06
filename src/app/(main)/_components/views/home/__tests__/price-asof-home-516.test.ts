// 5.238 #516 — 홈 '언제 시세' 줄은 평소 제거, 시세 받기 실패(N종목 이전 시세)가 있을 때만 경고 한 줄
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { homePriceAsOf } from "../../price-asof-line";

describe("홈 price-asof 거르기", () => {
  it("실패 없음 → null(줄 DOM 0)", () => {
    expect(homePriceAsOf({ main: "주식 12/4 종가", failedText: "" })).toBeNull();
    expect(homePriceAsOf(null)).toBeNull();
  });
  it("실패 있음 → 기준 시각 글자 없이 꼬리만", () => {
    expect(homePriceAsOf({ main: "주식 14시 시세", failedText: "2종목 이전 시세" })).toEqual({ main: "", failedText: "2종목 이전 시세" });
  });
  it("Dashboard가 이 거르기를 거쳐 NetAssetSummaryBox에 넘긴다", () => {
    const src = readFileSync(path.resolve(__dirname, "../dashboard.tsx"), "utf8");
    expect(src).toContain("homePriceAsOf(usePriceAsOfLine(assetData.stocks");
  });
});
