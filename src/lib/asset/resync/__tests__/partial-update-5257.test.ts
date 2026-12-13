// 5.257 #574 — 스크린샷에서 인식된 항목(수량·평단·매입환율)만 갱신하고 인식 못 한 항목은 기존 값을 둔다.
// 경우 매트릭스: 수량·평단·매입환율 인식/미인식 2^3 × 경로 2(맞추기·첫 등록) × 기존 항목 있음/없음,
// 업로드 방식(1장·2장 동시·순차)과 같은 계좌 판정, 실제 스크린샷 두 장(① 수량·현재가·평단 / ② 평가금액·매입금액·환율)의 값으로 기대 결과를 고정한다.
import { describe, expect, it } from "vitest";
import type { Stock } from "@/types/asset";
import { inheritStock, planStockImport, suspectImportRows, unreadQtyNewRows, type ImportRead } from "../../import-inherit";
import { evaluateLink } from "../diff";
import { resolveRow } from "../apply";
import { computeDiff, mergeScreens, resolveScreens } from "..";
import { row, run, screen, st, TODAY, USD } from "./fixtures";

// ── 실제 스크린샷 두 장의 값 ───────────────────────────────────────
// ① 보유수량·현재가·평균단가·평가손익·수익률  ② 평가금액·매입금액·현재환율·매입환율·거래소(수량·평단 없음)
const S1 = [
  { t: "TSLA", qty: 1410, cur: 349.17, avg: 284.5509 },
  { t: "NVDA", qty: 245, cur: 127.53, avg: 144.8764 },
  { t: "PLTR", qty: 35, cur: 179.83, avg: 161.556 },
  { t: "AVGO", qty: 7, cur: 350.8, avg: 357.8857 },
  { t: "QLD", qty: 32, cur: 69.11, avg: 71.8353 },
  { t: "VST", qty: 12, cur: 125.45, avg: 135.66 },
  { t: "TSLL", qty: 80, cur: 7.91, avg: 10.2642 },
];
const FX: Record<string, number> = { TSLA: 1386.38, NVDA: 1421.99, PLTR: 1341.99, AVGO: 1399.49, QLD: 1339.52, VST: 1383.59, TSLL: 1476.09 };
// 기존 보유(수량·평단·매입환율은 일부러 스크린샷과 다르게)
const existingAll = (broker: string | undefined = "키움증권"): Stock[] =>
  S1.map((r, i) => st(`e${i}`, r.t, "foreign", broker, r.qty - 10, r.avg - 5, { purchaseExchangeRate: 1300 }));

/** ① 장의 행 — 수량·현재가·평단 인식, 매입환율 없음 */
const shot1 = (hint = "키움증권") => screen(0, S1.map((r) => row(r.t, r.qty, r.avg, { currentPrice: r.cur, brokerHint: hint })));
/** ② 장의 행 — 서버가 수량 미인식(quantityMissing)·현재가 0·평단 0(추정)·매입환율만 돌려준 모양(5.257 route 후처리 결과) */
const shot2 = (idx = 1, hint = "") =>
  screen(idx, S1.map((r) => row(r.t, 1, 0, { currentPrice: 0, quantityMissing: true, averagePriceEstimated: true, purchaseFx: FX[r.t], brokerHint: hint })));

const byTicker = (stocks: Stock[], t: string) => stocks.find((s) => s.ticker === t)!;

describe("실제 스크린샷 값으로 고정", () => {
  it("② 단독: 기존 수량·평단 유지 + 매입환율만 반영(TSLA 1,386.38)", () => {
    const e = existingAll();
    const { result, diff } = run(e, [shot2(0, "키움증권")]);
    expect(diff.rows.every((r) => r.status === "change")).toBe(true);
    const t = byTicker(result.stocks, "TSLA");
    expect(t.quantity).toBe(1400);
    expect(t.averagePrice).toBeCloseTo(279.5509, 4);
    expect(t.purchaseExchangeRate).toBe(1386.38);
    expect(t.positionSource).toBeUndefined(); // 수량이 안 바뀌면 출처·맞춘 날 유지
    expect(result.stocks.map((s) => s.purchaseExchangeRate)).toEqual(S1.map((r) => FX[r.t]));
    expect(result.stocks.map((s) => s.quantity)).toEqual(S1.map((r) => r.qty - 10));
  });
  it("① 단독: 기존 동작 그대로 — 수량·평단 갱신, 매입환율은 건드리지 않는다", () => {
    const { result } = run(existingAll(), [shot1()]);
    const t = byTicker(result.stocks, "TSLA");
    expect([t.quantity, t.averagePrice, t.purchaseExchangeRate]).toEqual([1410, 284.5509, 1300]);
  });
  it("①+② 동시: 수량 1,410 · 평단 284.5509 · 매입환율 1,386.38", () => {
    const { result, diff } = run(existingAll(), [shot1(), shot2()]);
    expect(diff.rows).toHaveLength(7); // 같은 종목은 한 행으로 합친다
    const t = byTicker(result.stocks, "TSLA");
    expect([t.quantity, t.averagePrice, t.purchaseExchangeRate]).toEqual([1410, 284.5509, 1386.38]);
    for (const r of S1) expect(byTicker(result.stocks, r.t)).toMatchObject({ quantity: r.qty, averagePrice: r.avg, purchaseExchangeRate: FX[r.t] });
  });
  it("②+① 순서가 바뀌어도 같은 결과", () => {
    const { result } = run(existingAll(), [shot2(0), { ...shot1(), index: 1 }]);
    const t = byTicker(result.stocks, "TSLA");
    expect([t.quantity, t.averagePrice, t.purchaseExchangeRate]).toEqual([1410, 284.5509, 1386.38]);
  });
  it("순차: ① 적용 뒤 ②, ② 적용 뒤 ① 모두 같은 최종 값", () => {
    const a = run(existingAll(), [shot1()]).result.stocks;
    const ab = run(a, [shot2(0, "키움증권")]).result.stocks;
    const b = run(existingAll(), [shot2(0, "키움증권")]).result.stocks;
    const ba = run(b, [shot1()]).result.stocks;
    for (const r of [ab, ba]) {
      const t = byTicker(r, "TSLA");
      expect([t.quantity, t.averagePrice, t.purchaseExchangeRate]).toEqual([1410, 284.5509, 1386.38]);
    }
  });
});

describe("같은 계좌 판정(스키마 변경 없이)", () => {
  it("한 장에서만 증권사가 확정되면 다른 장이 이어받아 합쳐진다(기존 항목 증권사 미지정이라 기존 일치로는 확정 불가)", () => {
    const e = existingAll(""); // 기존 broker 없음 → ②는 힌트·기존으로 확정 불가
    const { resolved, result, diff } = run(e, [shot1("키움증권"), shot2()]);
    expect(resolved[1]).toMatchObject({ broker: "키움증권", brokerSource: "batch" });
    expect(diff.rows.filter((r) => r.status === "needs")).toHaveLength(0);
    const t = byTicker(result.stocks, "TSLA");
    expect([t.quantity, t.averagePrice, t.purchaseExchangeRate, t.broker]).toEqual([1410, 284.5509, 1386.38, "키움증권"]);
  });
  it("두 장 모두 증권사 미확정이어도 같은 종목 보유가 1건이면 기존 보유와의 일치로 합쳐 반영한다(0건 방지)", () => {
    const e = existingAll("");
    const { resolved, result, diff } = run(e, [shot1(""), shot2()]);
    expect(resolved.every((r) => r.broker === undefined)).toBe(true);
    expect(diff.rows).toHaveLength(7);
    expect(diff.rows.every((r) => r.status === "change" && r.linkedBy === "holder")).toBe(true);
    expect(diff.incomplete).toBe(true); // 삭제는 계속 기본 해제
    expect(diff.removes.every((r) => !r.defaultChecked)).toBe(true);
    const t = byTicker(result.stocks, "TSLA");
    expect([t.quantity, t.averagePrice, t.purchaseExchangeRate]).toEqual([1410, 284.5509, 1386.38]);
  });
  it("같은 종목이 여러 계좌에 있어 모호하면 기존 방식대로 증권사를 묻는다(적용 0)", () => {
    const e = [st("a", "TSLA", "foreign", "", 10, 100), st("b", "TSLA", "foreign", "항목 2", 20, 200)];
    const { diff, result } = run(e, [screen(0, [row("TSLA", 1410, 284.5509)]), screen(1, [row("TSLA", 1, 0, { currentPrice: 0, quantityMissing: true, averagePriceEstimated: true, purchaseFx: 1386.38 })])]);
    expect(diff.rows).toHaveLength(1);
    expect(diff.rows[0]).toMatchObject({ status: "needs", reasons: ["brokerUnconfirmed"] });
    expect(result.stocks).toEqual(e);
  });
  it("확정된 증권사가 서로 다른 장이 섞이면 이어받지 않는다", () => {
    const resolved = resolveScreens([shot1("키움증권"), { ...shot1("토스증권"), index: 1 }, { ...shot2(), index: 2 }], existingAll(""), { usdRate: USD });
    expect(resolved[2].broker).toBeUndefined();
  });
  it("증권사가 다르게 확정된 장끼리는 합치지 않는다", () => {
    const e = [st("k", "TSLA", "foreign", "키움증권", 10, 100), st("t", "TSLA", "foreign", "토스증권", 20, 200)];
    const resolved = resolveScreens([screen(0, [row("TSLA", 11, 100, { brokerHint: "키움증권" })]), screen(1, [row("TSLA", 22, 200, { brokerHint: "토스증권" })])], e, { usdRate: USD });
    expect(mergeScreens(resolved)).toHaveLength(2);
  });
});

describe("두 장이 같은 항목을 다르게 읽으면 경고하고 사용자가 고른다", () => {
  const e = [st("a", "TSLA", "foreign", "키움증권", 1400, 280, { purchaseExchangeRate: 1300 })];
  const two = (a: Partial<Parameters<typeof row>[3]>, b: Partial<Parameters<typeof row>[3]>) => [
    screen(0, [row("TSLA", 1410, 284.5509, { brokerHint: "키움증권", ...a })]),
    screen(1, [row("TSLA", 1410, 284.5509, { brokerHint: "키움증권", ...b })]),
  ];
  it("매입환율 충돌: 고르기 전에는 적용 안 됨, 고르면 그 값", () => {
    const screens = two({ purchaseFx: 1386.38 }, { purchaseFx: 1390 });
    const none = run(e, screens);
    expect(none.diff.rows[0]).toMatchObject({ status: "needs", reasons: ["fxConflict"] });
    expect(none.diff.rows[0].item?.fxCandidates).toEqual([1386.38, 1390]);
    const id = none.diff.rows[0].rowId;
    const included = run(e, screens, { sel: () => ({ include: new Set([id]) }) });
    expect(included.result.stocks[0]).toBe(e[0]); // 체크만으로는 조용히 덮지 않는다
    const picked = run(e, screens, { sel: () => ({ include: new Set([id]), fxPick: { [id]: 1390 } }) });
    expect(picked.result.stocks[0]).toMatchObject({ quantity: 1410, purchaseExchangeRate: 1390 });
  });
  it("평단 충돌: 고른 값으로 적용", () => {
    const screens = two({}, { averagePrice: 290 });
    const d = run(e, screens);
    expect(d.diff.rows[0].reasons).toEqual(["avgConflict"]);
    const id = d.diff.rows[0].rowId;
    expect(run(e, screens, { sel: () => ({ include: new Set([id]) }) }).result.stocks[0]).toBe(e[0]);
    expect(run(e, screens, { sel: () => ({ include: new Set([id]), avgPick: { [id]: 290 } }) }).result.stocks[0].averagePrice).toBe(290);
  });
  it("한쪽만 읽은 항목은 충돌이 아니다(읽은 값을 모은다)", () => {
    const { diff, result } = run(e, two({ purchaseFx: 1386.38 }, { purchaseFx: 0 }));
    expect(diff.rows[0].status).toBe("change");
    expect(result.stocks[0].purchaseExchangeRate).toBe(1386.38);
  });
  it("같은 값을 읽으면 충돌 아님(평단 0.1% 이내·환율 반올림 오차)", () => {
    const { diff } = run(e, two({ purchaseFx: 1386.38, averagePrice: 284.5509 }, { purchaseFx: 1386.38, averagePrice: 284.55 }));
    expect(diff.rows[0].reasons).toEqual([]);
  });
  it("수량 충돌은 기존 규칙 그대로(큰 값 기본 + 확인 필요)", () => {
    const { diff } = run(e, two({}, { quantity: 1500 }));
    expect(diff.rows[0].reasons).toEqual(["qtyConflict"]);
  });
});

// ── 항목 조합 매트릭스 ───────────────────────────────────────────────
const combos = Array.from({ length: 8 }, (_, i) => ({ qty: !!(i & 4), avg: !!(i & 2), fx: !!(i & 1) }));
const label = (c: { qty: boolean; avg: boolean; fx: boolean }) => `수량${c.qty ? "O" : "X"} 평단${c.avg ? "O" : "X"} 환율${c.fx ? "O" : "X"}`;
const NEW = { qty: 1410, avg: 284.5509, fx: 1386.38, cur: 349.17 };
const OLD = { qty: 1400, avg: 280, fx: 1300 };

describe("매트릭스 — 경로 1 맞추기", () => {
  const rawRow = (c: (typeof combos)[number]) =>
    row("TSLA", c.qty ? NEW.qty : 1, c.avg ? NEW.avg : 0, {
      currentPrice: c.qty ? NEW.cur : 0,
      quantityMissing: !c.qty,
      averagePriceEstimated: !c.avg,
      purchaseFx: c.fx ? NEW.fx : 0,
      brokerHint: "키움증권",
    });
  describe.each(combos)("$qty/$avg/$fx", (c) => {
    it(`기존 항목 있음 — ${label(c)}: 인식된 항목만 바뀌고 나머지는 기존 값`, () => {
      const e = [st("a", "TSLA", "foreign", "키움증권", OLD.qty, OLD.avg, { purchaseExchangeRate: OLD.fx })];
      const { result, diff } = run(e, [screen(0, [rawRow(c)])]);
      expect(diff.rows[0].reasons).toEqual([]); // 수량 미인식이어도 확인 필요로 막지 않는다
      const s = result.stocks[0];
      expect(s.quantity).toBe(c.qty ? NEW.qty : OLD.qty);
      expect(s.averagePrice).toBe(c.avg ? NEW.avg : OLD.avg);
      expect(s.purchaseExchangeRate).toBe(c.fx ? NEW.fx : OLD.fx);
      expect(s.currentPrice).toBe(e[0].currentPrice); // 현재가·평가금액 같은 파생값은 저장하지 않는다
      expect(diff.rows[0].status).toBe(c.qty || c.avg || c.fx ? "change" : "same");
      expect(s.id).toBe("a");
      expect(s.purchaseDate).toBe(e[0].purchaseDate);
    });
    it(`기존 항목 없음 — ${label(c)}: 수량이 없으면 저장 불가(확인 필요), 있으면 새 종목`, () => {
      const { result, diff } = run([], [screen(0, [rawRow(c)])], { brokers: { 0: "키움증권" } });
      if (!c.qty) {
        expect(diff.rows[0]).toMatchObject({ status: "needs", reasons: ["quantityMissing"] });
        expect(result.stocks).toHaveLength(0);
        // 사용자가 수량을 직접 넣으면 추가
        const r2 = run([], [screen(0, [rawRow(c)])], { brokers: { 0: "키움증권" }, sel: (d) => ({ include: new Set([d.rows[0].rowId]), qty: { [d.rows[0].rowId]: 3 } }) });
        expect(r2.result.stocks[0].quantity).toBe(3);
        expect(r2.result.stocks[0].purchaseExchangeRate).toBe(c.fx ? NEW.fx : USD);
        return;
      }
      const s = result.stocks[0];
      expect(s.quantity).toBe(NEW.qty);
      expect(s.averagePrice).toBe(c.avg ? NEW.avg : NEW.cur); // 평단을 못 읽은 새 종목은 현재가(저장 0 방지)
      expect(s.purchaseExchangeRate).toBe(c.fx ? NEW.fx : USD);
    });
  });
});

describe("매트릭스 — 경로 2 첫 등록(planStockImport)", () => {
  const incoming = (c: (typeof combos)[number]): Stock & ImportRead =>
    ({
      id: "stock_import_1_0",
      category: "foreign",
      name: "테슬라",
      ticker: "TSLA",
      quantity: c.qty ? NEW.qty : 1,
      averagePrice: c.avg ? NEW.avg : c.qty ? NEW.cur : 0,
      currentPrice: c.qty ? NEW.cur : 0,
      currency: "USD",
      purchaseDate: "2026-12-13",
      description: "",
      purchaseExchangeRate: USD, // handleRegister가 새 해외 종목에 넣는 오늘 환율
      broker: "키움증권",
      quantityMissing: !c.qty,
      averagePriceEstimated: !c.avg,
      purchaseFx: c.fx ? NEW.fx : 0,
    }) as Stock & ImportRead;
  describe.each(combos)("$qty/$avg/$fx", (c) => {
    it(`기존 항목 있음 — ${label(c)}`, () => {
      const e = [st("a", "TSLA", "foreign", "키움증권", OLD.qty, OLD.avg, { purchaseExchangeRate: OLD.fx })];
      expect(unreadQtyNewRows(e, [incoming(c)])).toEqual([]);
      const plan = planStockImport(e, [incoming(c)], "merge", "2026-01-01", TODAY);
      const s = plan.items[0];
      expect(plan.inherited).toBe(1);
      expect(s.id).toBe("a");
      expect(s.quantity).toBe(c.qty ? NEW.qty : OLD.qty);
      expect(s.averagePrice).toBe(c.avg ? NEW.avg : OLD.avg);
      expect(s.purchaseExchangeRate).toBe(c.fx ? NEW.fx : OLD.fx);
      expect(s.positionSource).toBe(c.qty ? "manual" : undefined);
    });
    it(`기존 항목 없음 — ${label(c)}: 수량 미인식 새 종목은 등록 불가`, () => {
      expect(unreadQtyNewRows([], [incoming(c)])).toEqual(c.qty ? [] : [0]);
      if (!c.qty) return;
      const s = planStockImport([], [incoming(c)], "merge", "2026-01-01", TODAY).items[0];
      expect(s.quantity).toBe(NEW.qty);
      expect(s.averagePrice).toBe(c.avg ? NEW.avg : NEW.cur);
      expect(s.purchaseExchangeRate).toBe(c.fx ? NEW.fx : USD);
      expect((s as Stock & ImportRead).purchaseFx).toBeUndefined(); // 응답 전용 값은 저장 객체에 남지 않는다
    });
  });
  it("② 단독 반복(버그 3): 기존 TSLA를 수량 1·평단 환산값으로 덮지 않는다", () => {
    const e = [st("a", "TSLA", "foreign", "키움증권", 1410, 284.5509, { purchaseExchangeRate: 1300 })];
    const c = { qty: false, avg: false, fx: true };
    const s = planStockImport(e, [incoming(c)], "reset", "2026-01-01", TODAY).items[0];
    expect([s.quantity, s.averagePrice, s.purchaseExchangeRate]).toEqual([1410, 284.5509, 1386.38]);
  });
  it("엔(JPY) 종목에는 매입환율을 쓰지 않는다", () => {
    const pred = st("j", "7203", "foreign", "키움증권", 10, 100, { currency: "JPY", purchaseExchangeRate: 900 });
    const next = inheritStock(pred, { ...incoming({ qty: true, avg: true, fx: true }), currency: "JPY", ticker: "7203" } as Stock & ImportRead, TODAY);
    expect(next.purchaseExchangeRate).toBe(900);
  });
});

describe("오인식 방지 — ② 형태에서 평단·수량·현재가를 만들지 않는다", () => {
  it("evaluateLink: 수량·평단 미인식은 유지 표시, 매입환율만 변경", () => {
    const e = st("a", "TSLA", "foreign", "키움증권", 1400, 280, { purchaseExchangeRate: 1300 });
    const resolved = resolveScreens([shot2(0, "키움증권")], [e], { usdRate: USD });
    const item = mergeScreens(resolved)[0];
    const ch = evaluateLink(item, e);
    expect(ch).toMatchObject({ qty: null, avg: null, qtyKept: true, avgUnread: true, fx: { before: 1300, after: 1386.38 } });
  });
  it("② 형태의 신규 종목(기존 없음)은 수량·평단 0으로 남고 저장되지 않는다", () => {
    const { result, diff } = run([], [shot2(0, "키움증권")]);
    expect(diff.rows.every((r) => r.status === "needs" && r.reasons.includes("quantityMissing"))).toBe(true);
    expect(result.stocks).toHaveLength(0);
  });
  it("해외 원화 판정(≥5000)이 총액에 오적용되지 않는다 — ② 평가금액 492,329.70은 가격 칸에 없다", () => {
    const resolved = resolveScreens([shot2(0, "키움증권")], existingAll(), { usdRate: USD });
    for (const it of resolved[0].items) {
      expect(it.currentPrice).toBe(0);
      expect(it.averagePrice).toBe(0);
    }
  });
  it("resolveRow: 확인 필요 아닌 연결 행은 수량 입력 없이 적용된다", () => {
    const e = existingAll();
    const resolved = resolveScreens([shot2(0, "키움증권")], e, { usdRate: USD });
    const diff = computeDiff(e, mergeScreens(resolved), resolved);
    expect(resolveRow(diff.rows[0], { include: new Set(), remove: new Set(), pick: {}, qty: {}, ticker: {} }).type).toBe("change");
  });
});

describe("값 확인 — 총액이 평단·수량으로 읽힌 오독을 자동 반영하지 않는다(5.257 후속)", () => {
  const e = [st("a", "TSLA", "foreign", "키움증권", 1400, 280, { purchaseExchangeRate: 1300, currentPrice: 349.17 })];
  const withAvg = (avg: number, extra: Partial<Parameters<typeof row>[3]> = {}) => [screen(0, [row("TSLA", 1410, avg, { brokerHint: "키움증권", currentPrice: 349.17, ...extra })])];
  it.each([401216.8, 492329.7])("② 실제 값 평단 %s → 확인 필요(avgSuspect), 체크 전에는 적용 안 됨", (bad) => {
    const { diff, result } = run(e, withAvg(bad));
    expect(diff.rows[0]).toMatchObject({ status: "needs", reasons: ["avgSuspect"] });
    expect(result.stocks[0]).toBe(e[0]);
  });
  it("값을 확인하고 체크하면 그 값으로 적용(사용자가 확인한 경우만)", () => {
    const { result } = run(e, withAvg(401216.8), { sel: (d) => ({ include: new Set([d.rows[0].rowId]) }) });
    expect(result.stocks[0].averagePrice).toBe(401216.8);
  });
  it("정상값 284.5509는 확인 없이 통과", () => {
    const { diff, result } = run(e, withAvg(284.5509));
    expect(diff.rows[0]).toMatchObject({ status: "change", reasons: [] });
    expect(result.stocks[0].averagePrice).toBe(284.5509);
  });
  it("경계: 기존 평단의 9.9배·0.11배는 통과, 10배·1/10배는 확인 필요", () => {
    expect(run(e, withAvg(279 * 0 + 280 * 9.9, { currentPrice: 280 * 9.9 })).diff.rows[0].reasons).toEqual([]);
    expect(run(e, withAvg(280 * 10, { currentPrice: 280 * 10 })).diff.rows[0].reasons).toEqual(["avgSuspect"]);
    expect(run(e, withAvg(28)).diff.rows[0].reasons).toEqual(["avgSuspect"]);
  });
  it("총액이 수량으로 읽히면 qtySuspect", () => {
    const { diff, result } = run(e, [screen(0, [row("TSLA", 492329.7, 284.5509, { brokerHint: "키움증권", currentPrice: 349.17 })])]);
    expect(diff.rows[0].reasons).toEqual(["qtySuspect"]);
    expect(result.stocks[0]).toBe(e[0]);
  });
  it("평단 미인식(estimated) 값은 검사하지 않는다(어차피 반영 안 됨)", () => {
    expect(run(e, withAvg(401216.8, { averagePriceEstimated: true })).diff.rows[0].reasons).toEqual([]);
  });
  it("첫 등록: 이어받을 기존과 10배 차이면 suspectImportRows, 정상값은 빈 결과", () => {
    const inc = (avg: number, qty = 1410) => ({ id: "n", category: "foreign", name: "테슬라", ticker: "TSLA", quantity: qty, averagePrice: avg, currentPrice: 349.17, currency: "USD", purchaseDate: "2026-12-13", description: "", broker: "키움증권", quantityMissing: false, averagePriceEstimated: false }) as Stock & ImportRead;
    expect([...suspectImportRows(e, [inc(401216.8)]).values()]).toEqual([{ avg: true, qty: false }]);
    expect([...suspectImportRows(e, [inc(492329.7)]).values()]).toEqual([{ avg: true, qty: false }]);
    expect(suspectImportRows(e, [inc(284.5509)]).size).toBe(0);
    expect([...suspectImportRows(e, [inc(284.5509, 492329.7)]).values()]).toEqual([{ avg: false, qty: true }]);
    // 기존 없는 새 종목은 현재가와 비교
    expect([...suspectImportRows([], [inc(401216.8)]).values()]).toEqual([{ avg: true, qty: false }]);
  });
});
