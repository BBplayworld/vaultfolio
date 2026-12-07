// 5.246 #533 P1-b — 전량 매도 후 재매수 종목의 거래 삭제(롤백)가 평단을 조용히 틀리게 만들던 결함
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { applyRollbackAvgInput, needsRollbackAvgInput, rollbackStockTrade } from "../trade/trade-form";
import { recomputeFromLog, rollbackTransaction, type PositionLike } from "../trade/trade-utils";

const tx = (id: string, type: "buy" | "sell", quantity: number, price: number, date: string) =>
  ({ id, type, quantity, price, date, reflected: true, createdAt: `${date}T00:00:00Z` });
const base: PositionLike = { quantity: 10, avgPrice: 100, avgExchangeRate: 0, source: "manual", effectiveDate: "2025-12-31", lockedByManual: false };
// 기준 10주@100 → 매수 10@200 → 전량 매도 20(평단 0) → 매수 5@300
const log = [tx("b1", "buy", 10, 200, "2026-01-02"), tx("s1", "sell", 20, 250, "2026-01-03"), tx("b2", "buy", 5, 300, "2026-01-04")];
const current = recomputeFromLog(base, log);

describe("전량 매도 후 재매수 종목의 거래 삭제", () => {
  it("현재 포지션은 5주@300", () => {
    expect(current.quantity).toBe(5);
    expect(current.avgPrice).toBe(300);
  });
  it("전량 매도 기록 삭제 → 평단 미상으로 처리(기존 #354 확인창으로)", () => {
    const r = rollbackStockTrade(current, log, "s1");
    expect(r.quantity).toBe(25);
    expect(needsRollbackAvgInput(r)).toBe(true); // 이전: 평단 60(오답)이 그대로 통과
    // 확인창에서 평단 180을 입력하면 그 값으로 저장
    expect(applyRollbackAvgInput(r, 180)?.avgPrice).toBe(180);
  });
  it("전량 매도가 없는 정상 삭제는 그대로(평단 계산 유지)", () => {
    const l2 = [tx("b1", "buy", 10, 200, "2026-01-02"), tx("b2", "buy", 10, 300, "2026-01-04")];
    const cur = recomputeFromLog(base, l2);
    const r = rollbackStockTrade(cur, l2, "b2");
    expect(r.quantity).toBe(20);
    expect(r.avgPrice).toBeCloseTo(150, 6);
    expect(needsRollbackAvgInput(r)).toBe(false);
  });
  it("코인 롤백도 같은 판정 — 전량 매도 삭제는 평단 미상(A)", () => {
    const r = rollbackTransaction(current, log, "s1");
    expect(r.quantity).toBe(25);
    expect(needsRollbackAvgInput(r)).toBe(true);
  });
  it("전량 매도 이전의 앞선 매수 삭제는 평단이 확정이라 입력 요구 없음(C)", () => {
    const r = rollbackStockTrade(current, log, "b1");
    expect(r.avgPrice).toBe(300);
    expect(needsRollbackAvgInput(r)).toBe(false);
    const c = rollbackTransaction(current, log, "b1");
    expect(c.avgPrice).toBe(300);
    expect(needsRollbackAvgInput(c)).toBe(false);
  });
  it("마지막 매수 삭제도 정상(평단 입력 없음)", () => {
    const r = rollbackStockTrade(current, log, "b2");
    expect(r.quantity).toBe(0); // 남는 거래가 전량 매도로 끝나 보유 0 — 평단 입력 불필요
    expect(needsRollbackAvgInput(r)).toBe(false);
  });
  it("코인 삭제 화면이 평단 입력 확인창을 쓴다", () => {
    const v = readFileSync(path.join(process.cwd(), "src/app/(main)/_components/views/detail/crypto-tx/crypto-tx-view.tsx"), "utf8");
    expect(v).toContain("needsRollbackAvgInput(deleteTarget.preview)");
    expect(v).toContain("applyRollbackAvgInput(");
    expect(v).toContain('data-testid="rollback-avg-input"');
  });
});
