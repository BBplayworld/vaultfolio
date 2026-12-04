// 5.204 #426 PC 상세·주식 비중 범례 컷 — 순수 함수 단위 테스트
import { describe, expect, it } from "vitest";
import { legendCutCount } from "../legend-cut";

const total = (v: number[]) => v.reduce((s, x) => s + x, 0);
const W = { wide: true, legendMax: 4, legendMaxWide: 8 };
const M = { wide: false, legendMax: 4, legendMaxWide: 8 };
// 합계 대비 % 합 검증용: 상위 k개 + 나머지 합 = 100
const sumPct = (v: number[], k: number) => v.slice(0, k).reduce((s, x) => s + (x / total(v)) * 100, 0) + (v.slice(k).reduce((s, x) => s + x, 0) / total(v)) * 100;

describe("legendCutCount", () => {
  it("PC 12종목(모두 2% 이상 아님 포함 X): 상위 7 + 그 외", () => {
    const v = [20, 15, 12, 10, 9, 8, 7, 6, 5, 4, 2, 2];
    expect(legendCutCount(v, total(v), W)).toBe(7);
  });
  it("PC 8종목 이하 모두 2% 이상이면 컷 없음", () => {
    const v = [30, 20, 15, 10, 10, 8, 4, 3];
    expect(legendCutCount(v, total(v), W)).toBeUndefined();
    const v5 = [40, 30, 20, 6, 4];
    expect(legendCutCount(v5, total(v5), W)).toBeUndefined();
  });
  it("PC 2% 미만은 순위 안이어도 그 외로 합산", () => {
    const v = [50, 30, 10, 5, 3, 1, 0.5, 0.5]; // 합 100, 6번째부터 2% 미만
    expect(legendCutCount(v, total(v), W)).toBe(5);
    expect(sumPct(v, 5)).toBeCloseTo(100, 6);
  });
  it("PC 8종목 중 마지막만 2% 미만이면 그 외 1종목", () => {
    const v = [30, 20, 15, 12, 10, 8, 4, 1];
    expect(legendCutCount(v, total(v), W)).toBe(7);
  });
  it("PC 9종목 이상은 항상 7", () => {
    const v = [20, 15, 12, 11, 10, 9, 8, 8, 7];
    expect(legendCutCount(v, total(v), W)).toBe(7);
  });
  it("모바일은 현행(5종목 이상 3, 2% 규칙 없음)", () => {
    const v = [50, 30, 10, 5, 3, 1, 0.5, 0.5];
    expect(legendCutCount(v, total(v), M)).toBe(3);
    const four = [97, 1, 1, 1];
    expect(legendCutCount(four, total(four), M)).toBeUndefined();
    expect(legendCutCount([1, 1, 1, 1, 1], 5, M)).toBe(3);
  });
  it("legendMaxWide 미지정이면 PC에서도 모바일 규칙", () => {
    expect(legendCutCount([5, 4, 3, 2, 1], 15, { wide: true, legendMax: 4 })).toBe(3);
  });
});
