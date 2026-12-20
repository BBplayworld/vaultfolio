import { describe, it, expect } from "vitest";
import { axisFill, flowScale, flowStates, labelIndexes, labelIndexesByX, ledgerRows, monotonePath, niceStep, tickLabel, trendAxis } from "../performance-flow";

const d = { cost: 100_000_000, profit: 12_000_000, interest: 1_000_000, net: 12_000_000 };

describe("흐름 막대 구간 (5.269 B′: 막대는 넣은 돈 → 평가손익까지)", () => {
  const S = flowScale([12, 20]);
  it("눈금 폭 S = 100 + max(8, 두 기준 최대 이익률)", () => {
    expect(S).toBe(120);
    expect(flowScale([1, 2])).toBe(108);
    expect(flowScale([-5, Number.NaN])).toBe(108);
  });
  it("1단계 넣은 돈만, 2단계 평가손익이 base 끝에서 이어진다, 3·4단계는 막대 불변", () => {
    const s1 = flowStates(d, S, 1);
    expect(s1.base.width).toBeCloseTo((100 / S) * 100);
    expect(s1.gain.width).toBe(0);
    const s2 = flowStates(d, S, 2);
    expect(s2.gain.left).toBeCloseTo(s2.base.width);
    expect(s2.gain.width).toBeCloseTo((12 / S) * 100);
    expect(flowStates(d, S, 3)).toEqual(s2);
    expect(flowStates(d, S, 4)).toEqual(s2);
  });
  it("손실이면 넣은 돈 막대의 오른쪽 끝이 줄어든다(왼쪽 기준 유지)", () => {
    const x = { cost: 100, profit: -6, interest: 0, net: -6 };
    const s2 = flowStates(x, 108, 2);
    expect(s2.loss.left + s2.loss.width).toBeCloseTo(s2.base.width);
    expect(s2.gain.width).toBe(0);
  });
  it("트랙 밖·음수 폭 0 — 손실이 넣은 돈보다 커도, 이익이 눈금을 넘어도", () => {
    for (const x of [{ cost: 100, profit: -300, interest: 0, net: -300 }, { cost: 100, profit: 900, interest: 0, net: 900 }, { cost: 0, profit: 5, interest: 0, net: 5 }]) {
      for (const st of [0, 1, 2, 3, 4] as const) {
        const s = flowStates(x, 108, st);
        for (const g of [s.base, s.gain, s.loss]) {
          expect(g.width).toBeGreaterThanOrEqual(0);
          expect(g.left).toBeGreaterThanOrEqual(0);
          expect(g.left + g.width).toBeLessThanOrEqual(100 + 1e-9);
        }
      }
    }
  });
  it("넣은 돈 0이면 모두 0폭", () => {
    const s = flowStates({ cost: 0, profit: 0, interest: 0, net: 0 }, 108, 4);
    expect([s.base.width, s.gain.width, s.loss.width]).toEqual([0, 0, 0]);
  });
});

describe("원장 행 (5.269 B′)", () => {
  const all = { cost: 482_300_000, profit: 41_260_000, interest: 9_120_000, net: 41_260_000, asset: 523_560_000, loan: 200_000_000, deposit: 12_000_000, netAsset: 311_560_000 };
  it("모든 자산: 넣은 돈 / + 평가손익 / = 지금 자산 / − 대출 / − 받은 보증금 / = 순자산 — 항등식 2개", () => {
    const r = ledgerRows(all, "all");
    expect(r.map((x) => x.key)).toEqual(["base", "gain", "asset", "loan", "deposit", "net"]);
    expect(r.map((x) => x.label)).toEqual(["넣은 돈", "+ 평가손익", "= 지금 자산", "− 대출", "− 받은 보증금", "= 순자산"]);
    expect(r[0].amount + r[1].amount).toBe(r[2].amount);
    expect(r[2].amount + r[3].amount + r[4].amount).toBe(r[5].amount);
  });
  it("0원 행은 숨긴다: 대출만이면 보증금 행 없음, 보증금만이면 대출 행 없음", () => {
    expect(ledgerRows({ ...all, deposit: 0, loan: 212_000_000 }, "all").map((x) => x.key)).toEqual(["base", "gain", "asset", "loan", "net"]);
    expect(ledgerRows({ ...all, loan: 0, deposit: 212_000_000 }, "all").map((x) => x.key)).toEqual(["base", "gain", "asset", "deposit", "net"]);
  });
  it("빚 0이면 3행(넣은 돈 + 평가손익 = 순자산), 소계 행 없음", () => {
    const r = ledgerRows({ cost: 200, profit: 10, interest: 0, net: 10, asset: 210, loan: 0, deposit: 0, netAsset: 210 }, "all");
    expect(r.map((x) => x.key)).toEqual(["base", "gain", "net"]);
    expect(r[0].amount + r[1].amount).toBe(r[2].amount);
  });
  it("자본잠식(순자산 < 0)도 식이 성립, 옛 키(int·debt) 없음", () => {
    const r = ledgerRows({ cost: 100, profit: -10, interest: 1, net: -10, asset: 90, loan: 150, deposit: 0, netAsset: -60 }, "all");
    expect(r.map((x) => x.key)).toEqual(["base", "gain", "asset", "loan", "net"]);
    expect(r[2].amount + r[3].amount).toBe(-60);
    expect(r.map((x) => x.key)).not.toContain("int");
    expect(r.map((x) => x.key)).not.toContain("debt");
  });
  it("주식 탭: 넣은 돈 / 평가손익 두 줄", () => {
    const r = ledgerRows({ cost: 100, profit: 20, interest: 0, net: 20 }, "stock");
    expect(r.map((x) => [x.key, x.label])).toEqual([["base", "넣은 돈"], ["gain", "평가손익"]]);
  });
  it("병합(주식만): 모든 자산 원장과 같은 3~4행", () => {
    const r = ledgerRows({ cost: 100, profit: 20, interest: 0, net: 20, asset: 120, loan: 0, deposit: 0, netAsset: 120 }, "all", true);
    expect(r.map((x) => x.key)).toEqual(["base", "gain", "net"]);
  });
});

describe("월 결산 y축 눈금 (5.268 v5)", () => {
  it("간격은 범위/5를 1-2-2.5-5-10 단위로 올림", () => {
    expect(niceStep(10)).toBe(2);
    expect(niceStep(12)).toBe(2.5);
    expect(niceStep(20)).toBe(5);
    expect(niceStep(5)).toBe(1);
    expect(niceStep(0.5)).toBeCloseTo(0.1);
    expect(niceStep(100)).toBe(20);
    expect(niceStep(0)).toBe(1);
  });
  it("0%는 항상 눈금에 포함되고 값 범위를 덮는다", () => {
    for (const vals of [[1, 5, 10], [-5, 5, 10], [-8, -3, -1], [0.2, 0.4, 0.3]]) {
      const a = trendAxis(vals);
      expect(a.ticks).toContain(0);
      expect(a.lo).toBeLessThanOrEqual(Math.min(0, ...vals));
      expect(a.hi).toBeGreaterThanOrEqual(Math.max(0, ...vals));
      expect(a.ticks.length).toBeGreaterThanOrEqual(3);
      expect(a.ticks.length).toBeLessThanOrEqual(8);
      a.ticks.forEach((t) => { expect(Math.abs(t / a.step - Math.round(t / a.step))).toBeLessThan(1e-6); });
    }
  });
  it("전부 0이어도 깨지지 않는다", () => {
    const a = trendAxis([0, 0, 0]);
    expect(a.hi).toBeGreaterThan(a.lo);
    expect(a.ticks).toContain(0);
  });
  it("눈금 글자는 부호·퍼센트", () => {
    expect(tickLabel(2.5)).toBe("+2.5%");
    expect(tickLabel(-5)).toBe("−5%");
    expect(tickLabel(0)).toBe("0%");
  });
});

describe("곡선·x축 글자·5축 채움 (5.268 v5)", () => {
  it("monotonePath: 점 수만큼 C 구간, 단조 구간에서 넘치지 않는다", () => {
    const xs = [0, 10, 20, 30];
    const ys = [0, 5, 5, 20];
    const p = monotonePath(xs, ys);
    expect(p.startsWith("M0,0")).toBe(true);
    expect(p.match(/C/g)).toHaveLength(3);
    const nums = [...p.matchAll(/C([\d.-]+),([\d.-]+) ([\d.-]+),([\d.-]+)/g)];
    // 평평한 구간(5→5)의 제어점 y는 5로 유지
    expect(Number(nums[1][2])).toBeCloseTo(5);
    expect(Number(nums[1][4])).toBeCloseTo(5);
    expect(monotonePath([1], [2])).toBe("M1,2");
    expect(monotonePath([], [])).toBe("");
  });
  it("labelIndexes: 처음·끝 포함, 최대 5개", () => {
    expect(labelIndexes(3)).toEqual([0, 1, 2]);
    const l = labelIndexes(12);
    expect(l[0]).toBe(0);
    expect(l[l.length - 1]).toBe(11);
    expect(l.length).toBeLessThanOrEqual(5);
    expect(labelIndexes(0)).toEqual([]);
  });
  it("axisFill: 점수 ÷ 5, 측정불가 0, 범위 밖은 자른다", () => {
    expect(axisFill(3.5)).toBeCloseTo(0.7);
    expect(axisFill(null)).toBe(0);
    expect(axisFill(7)).toBe(1);
    expect(axisFill(-1)).toBe(0);
  });
});

describe("x축 월 라벨 간격 (5.268 v5)", () => {
  const T = { l: 36, r: 10, w: 326 };
  const col = (c: number) => T.l + ((T.w - T.l - T.r) * c) / 11;
  const run = (cols: number[]) => { const xs = cols.map(col); return { xs, idx: labelIndexesByX(xs) }; };
  it.each([
    [3, [9, 10, 11]], [4, [8, 9, 10, 11]], [6, [6, 7, 8, 9, 10, 11]], [12, Array.from({ length: 12 }, (_, i) => i)],
  ])("개수 %i: 첫·끝 포함, 인접 라벨 간격 ≥ 36", (_n, cols) => {
    const { xs, idx } = run(cols);
    expect(idx[0]).toBe(0);
    expect(idx[idx.length - 1]).toBe(xs.length - 1);
    for (let i = 1; i < idx.length; i++) expect(xs[idx[i]] - xs[idx[i - 1]]).toBeGreaterThanOrEqual(36);
  });
  it("4개월 붙은 달은 가운데를 건너뛴다(8·9·10·11월 → 8월·11월)", () => {
    expect(run([8, 9, 10, 11]).idx).toEqual([0, 3]);
  });
  it("넓게 떨어진 달은 모두 표시, 빈 입력·1개 안전", () => {
    expect(run([0, 4, 8, 11]).idx).toEqual([0, 1, 2, 3]);
    expect(labelIndexesByX([])).toEqual([]);
    expect(labelIndexesByX([10])).toEqual([0]);
  });
});
