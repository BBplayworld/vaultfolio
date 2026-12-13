// #576(5.258) 맞추기 — 다 판 종목은 삭제 후보에 보이되 기본 해제, 우선순위, 무체크 적용 뒤 보존, 재매수 연결(수용 7②·8·10)
import { describe, expect, it } from "vitest";
import { row, run, screen, st } from "./fixtures";

// 같은 증권사·분류에 일반 보유 3개 + 다 판 1개. 화면에는 보유 3개 중 일부만 올린다.
const base = () => [
  st("a", "005930", "domestic", "토스증권", 1, 1), st("b", "000660", "domestic", "토스증권", 1, 1), st("c", "035420", "domestic", "토스증권", 1, 1),
  st("d", "035720", "domestic", "토스증권", 1, 1), st("e", "005380", "domestic", "토스증권", 1, 1),
  st("z", "111111", "domestic", "토스증권", 0, 0),
];
const screenAll = () => screen(0, [row("005930", 1, 1, { brokerHint: "토스증권" }), row("000660", 1, 1), row("035420", 1, 1), row("035720", 1, 1), row("005380", 1, 1)]);

describe("soldOut 기본 해제", () => {
  it("0주 항목은 삭제 후보에 보이되 기본 해제, 사유는 soldOut", () => {
    const { diff, sel } = run(base(), [screenAll()]);
    expect(diff.removes.map((r) => r.stock.id)).toEqual(["z"]);
    expect(diff.removes[0]).toMatchObject({ defaultChecked: false, offReason: "soldOut" });
    expect(sel.remove.has("z")).toBe(false);
  });
  it("수량 1e-10 잔량도 soldOut", () => {
    const ex = base();
    ex[5] = st("z", "111111", "domestic", "토스증권", 1e-10, 0);
    const { diff } = run(ex, [screenAll()]);
    expect(diff.removes[0].offReason).toBe("soldOut");
  });
  it("우선순위 incomplete > half > inactive > soldOut", () => {
    // inactive + 0주 -> inactive
    const a = base(); a[5] = st("z", "111111", "domestic", "토스증권", 0, 0, { inactiveStatus: "halted" });
    expect(run(a, [screenAll()]).diff.removes[0].offReason).toBe("inactive");
    // half(후보가 절반 이상) + 0주 -> half
    const b = base();
    const half = run(b, [screen(0, [row("005930", 1, 1, { brokerHint: "토스증권" })])]).diff;
    expect(half.removes.find((r) => r.stock.id === "z")?.offReason).toBe("half");
    // incomplete + 0주 -> incomplete
    const inc = run(base(), [screenAll(), screen(1, [], "failed")]).diff;
    expect(inc.removes.find((r) => r.stock.id === "z")?.offReason).toBe("incomplete");
  });
  it("보유 항목이 함께 있어도 일반 후보는 기본 체크 그대로", () => {
    const ex = [...base(), st("x", "222222", "domestic", "토스증권", 2, 1)];
    const { diff } = run(ex, [screenAll()]);
    const by = Object.fromEntries(diff.removes.map((r) => [r.stock.id, r]));
    expect(by.z.offReason).toBe("soldOut");
    expect(by.x.defaultChecked).toBe(true);
  });
});

describe("무체크 적용 뒤 보존 (수용 7②)", () => {
  it("아무 체크도 바꾸지 않고 적용하면 0주 항목(id 동일)이 남는다", () => {
    const { result } = run(base(), [screenAll()]);
    const z = result.stocks.find((s) => s.id === "z");
    expect(z).toMatchObject({ id: "z", quantity: 0, ticker: "111111" });
    expect(result.stocks).toHaveLength(6);
  });
  it("사용자가 직접 체크하면 지금처럼 삭제된다", () => {
    const { result } = run(base(), [screenAll()], { sel: () => ({ remove: new Set(["z"]) }) });
    expect(result.stocks.find((s) => s.id === "z")).toBeUndefined();
  });
});

describe("재매수 연결 (수용 8)", () => {
  it("화면에 같은 티커가 3주로 보이면 같은 id의 수량이 3으로 갱신된다", () => {
    const { diff, result } = run(base(), [screen(0, [
      row("005930", 1, 1, { brokerHint: "토스증권" }), row("000660", 1, 1), row("035420", 1, 1), row("035720", 1, 1), row("005380", 1, 1),
      row("111111", 3, 1),
    ])]);
    expect(diff.removes.find((r) => r.stock.id === "z")).toBeUndefined();
    const z = result.stocks.filter((s) => s.ticker === "111111");
    expect(z).toHaveLength(1);
    expect(z[0]).toMatchObject({ id: "z", quantity: 3 });
  });
});
