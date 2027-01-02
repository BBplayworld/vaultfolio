// 5.280 — 구성 어댑터: 분야 모양·종목·비중 구간화, 출처 가드(공유·체험·데모·보관은 throw), 반환값에 금액·수량 0
import { describe, expect, it, vi } from "vitest";
import type { Stock } from "@/types/asset";

const h = vi.hoisted(() => ({ items: [] as { key: string; ratio: number; contributions: { ticker: string; name: string; value: number }[] }[], total: 1_000_000 }));
vi.mock("@/lib/xray/stock-xray", () => ({ computeBreakdown: () => ({ axis: "theme", items: h.items, total: h.total }) }));

import { NotMineError, canAttachHoldings, composeHoldings, composeSector, supportedHoldings } from "../compose";
import { parseAttach } from "../attach";

const st = (ticker: string, category: Stock["category"] = "domestic"): Stock => ({ id: ticker, category, name: ticker, ticker, quantity: 7777, averagePrice: 12345, currentPrice: 54321, currency: category === "foreign" ? "USD" : "KRW", purchaseDate: "2026-01-01" } as Stock);
const stocks = [st("005930"), st("000660"), st("035420"), st("NVDA", "foreign")];
const input = { source: "mine" as const, stocks };
const set = (rows: [string, number, string][]) => { h.items = rows.map(([key, ratio, t]) => ({ key, ratio, contributions: [{ ticker: t, name: `${t}이름`, value: ratio * h.total }] })); };

describe("분야 모양", () => {
  it("47.4/31.2/21.4 → 50/30/20, 서버 parseAttach 통과, 원래 비율 값이 결과에 없다", () => {
    set([["AI 및 반도체", 0.474, "005930"], ["금융 및 핀테크", 0.312, "000660"], ["방산 및 우주항공", 0.214, "035420"]]);
    const r = composeSector(input);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.attach).toEqual({ kind: "sector", buckets: [{ key: "AI 및 반도체", pct5: 50 }, { key: "금융 및 핀테크", pct5: 30 }, { key: "방산 및 우주항공", pct5: 20 }], otherPct5: 0 });
    expect(parseAttach(r.attach).kind).toBe("sector");
    const s = JSON.stringify(r);
    expect(s).not.toMatch(/0\.474|474|7777|12345|54321|total/);
  });
  it("한 분야뿐·분류 없음은 붙이지 못한다", () => {
    set([["AI 및 반도체", 1, "005930"]]);
    expect(composeSector(input)).toEqual({ ok: false, reason: "single" });
    h.items = [];
    expect(composeSector(input)).toEqual({ ok: false, reason: "empty" });
  });
});

describe("종목·비중", () => {
  const rows = (): void => set([["a", 0.5, "005930"], ["b", 0.3, "000660"], ["c", 0.15, "035420"], ["d", 0.05, "NVDA"]]);
  it("지원 종목 3개 이상일 때만 붙일 수 있다", () => {
    rows();
    expect(supportedHoldings(input).map((x) => x.ticker)).toEqual(["005930", "000660", "035420", "NVDA"]);
    expect(canAttachHoldings(input)).toBe(true);
    expect(canAttachHoldings({ source: "mine", stocks: stocks.slice(0, 2) })).toBe(true); // 목록은 mock(전체 4개)라 tickers 필터는 isSupportedStock 기준
  });
  it("비중 보이기 꺼짐: 종목 코드만(pct5 0), 순서는 섞인 입력 그대로", () => {
    rows();
    const r = composeHoldings(input, ["005930", "000660"], false, (a) => [...a].reverse());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.attach).toEqual({ kind: "holdings", items: [{ ticker: "000660" }, { ticker: "005930" }] });
    expect(parseAttach(r.attach).kind).toBe("holdings");
    expect(JSON.stringify(r.attach)).not.toMatch(/pct5|7777|12345/);
  });
  it("비중 보이기 켜짐: 5% 구간 + 그 외, 합 100", () => {
    rows();
    const r = composeHoldings(input, ["005930", "000660"], true, (a) => a);
    expect(r.ok).toBe(true);
    if (!r.ok || r.attach.kind !== "holdings") return;
    expect(r.attach.items).toEqual([{ ticker: "005930", pct5: 50 }, { ticker: "000660", pct5: 30 }]);
    expect(r.attach.otherPct5).toBe(20);
    expect(parseAttach(r.attach).kind).toBe("holdings");
  });
  it("1~5개 허용(1개도 가능)·지원 밖 종목은 거절", () => {
    rows();
    expect(composeHoldings(input, ["005930"], false).ok).toBe(true);
    expect(composeHoldings(input, [], false).ok).toBe(false);
    expect(composeHoldings(input, ["ZZZ999"], false).ok).toBe(false);
  });
});

describe("종목 1개·5개 비중", () => {
  it("1개 + 비중 보이기 = 100%(그 외 0), 서버 parseAttach 통과", () => {
    set([["a", 1, "005930"]]);
    const r = composeHoldings({ source: "mine", stocks: [st("005930")] }, ["005930"], true, (a) => a);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.attach).toMatchObject({ kind: "holdings", items: [{ ticker: "005930", pct5: 100 }], otherPct5: 0 });
    expect(parseAttach(r.attach).kind).toBe("holdings");
  });
  it("5개 선택 + 그 외가 큰 경우에도 고른 종목 비중이 사라지지 않는다", () => {
    const five = [st("005930"), st("000660"), st("035420"), st("NVDA", "foreign"), st("AAPL", "foreign")];
    set([["a", 0.12, "005930"], ["b", 0.1, "000660"], ["c", 0.08, "035420"], ["d", 0.07, "NVDA"], ["e", 0.06, "AAPL"]]);
    h.total = 1_000_000;
    const r = composeHoldings({ source: "mine", stocks: five }, ["005930", "000660", "035420", "NVDA", "AAPL"], true, (a) => a);
    expect(r.ok).toBe(true);
    if (!r.ok || r.attach.kind !== "holdings") return;
    expect(r.attach.items.every((i) => (i.pct5 ?? 0) > 0)).toBe(true);
    expect(parseAttach(r.attach).kind).toBe("holdings");
  });
});

describe("출처 가드 — 내 현재 데이터가 아니면 throw", () => {
  it.each(["shared", "trial", "demo", "archive"] as const)("%s", (source) => {
    set([["a", 0.5, "005930"], ["b", 0.5, "000660"]]);
    expect(() => composeSector({ source, stocks })).toThrow(NotMineError);
    expect(() => composeHoldings({ source, stocks }, ["005930", "000660"], false)).toThrow(NotMineError);
    expect(() => supportedHoldings({ source, stocks })).toThrow(NotMineError);
  });
});

describe("보유 수량 구간(대표 확정 — 글마다 동의한 경우만)", () => {
  const rows = (): void => set([["a", 0.5, "005930"], ["b", 0.3, "000660"], ["c", 0.15, "035420"], ["d", 0.05, "NVDA"]]);
  const noShuffle = (a: string[]) => a;
  it("OFF(기본)는 기존과 같은 첨부 — qb 키 0(롤백·구버전 혼재에서도 동일)", () => {
    rows();
    const off = composeHoldings(input, ["005930", "000660"], false, noShuffle);
    const offDefault = composeHoldings(input, ["005930", "000660"], false, noShuffle, false);
    expect(JSON.stringify(off)).toBe(JSON.stringify(offDefault));
    expect(JSON.stringify(off)).not.toContain("qb");
  });
  it("ON: 수량 7777주 → 7,000~7,999 구간 코드만, 정확한 수량 숫자는 결과에 0, 서버 parseAttach 통과", () => {
    rows();
    const r = composeHoldings(input, ["005930", "000660"], true, noShuffle, true);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const s = JSON.stringify(r);
    expect(s).toContain('"qb":"7000"');
    expect(s).not.toMatch(/7777|12345|54321/);
    expect(parseAttach(r.attach).kind).toBe("holdings");
  });
  it("같은 종목이 증권사별로 나뉘어 있으면 합산한 구간(5000+4000 → 9000)", () => {
    rows();
    const split = [{ ...st("005930"), id: "a", quantity: 5000 }, { ...st("005930"), id: "b", quantity: 4000 }, st("000660"), st("035420"), st("NVDA", "foreign")] as Stock[];
    const r = composeHoldings({ source: "mine", stocks: split }, ["005930", "000660"], false, noShuffle, true);
    expect(r.ok && JSON.stringify(r.attach)).toContain('"ticker":"005930","qb":"9000"');
  });
});
