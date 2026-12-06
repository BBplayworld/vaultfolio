// 5.238 #517 후속 — 홈 stagger 대상에 분포 블록(세그먼트·도넛·범례) 추가, 히어로 즉시, 총 지연 ≤240ms
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const C = path.resolve(__dirname, "../../app/(main)/_components");
const d = readFileSync(path.join(C, "views/home/dashboard.tsx"), "utf8");

describe("홈 stagger", () => {
  const orders = [...d.matchAll(/staggerAt\(\w+, (\d+)\)/g)].map((m) => Number(m[1]));
  it("히어로(순서 0)는 stagger 대상이 아니다", () => {
    expect(orders).not.toContain(0);
  });
  it("분포 블록(도넛·범례)이 대상에 들어 있다(세그먼트 필터는 #518에서 제거)", () => {
    expect(d).toContain("staggerIn");
    expect(d).not.toMatch(/ariaLabel="자산 분포 필터"/);
    expect(d).toMatch(/<AssetDonutChart[\s\S]{0,300}stagger=\{/);
  });
  it("순서 최대 × 40ms ≤ 240ms (한 번에 2~6번째)", () => {
    expect(orders.length).toBeGreaterThanOrEqual(2); // 도넛 1(prop)·세부 분포 2·팁 박스 3
    expect(Math.max(...orders) * 40).toBeLessThanOrEqual(240);
    expect(Math.min(...orders)).toBeGreaterThanOrEqual(1);
  });
  it("웰컴·인증카드 미리보기는 stagger를 받지 않는다(기본 undefined → DOM diff 0)", () => {
    expect(d).toMatch(/staggerIn\?: boolean/);
  });
});
