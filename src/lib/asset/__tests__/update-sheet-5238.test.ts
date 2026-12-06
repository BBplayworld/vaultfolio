// 5.238 2단계 — 자산 업데이트 첫 화면 행 순서·맞춘 날 상태·환율 줄(순수 계산)
import { describe, expect, it } from "vitest";
import { UPDATE_ROW_ORDER, buildUpdateRows, fxLine, missingAddTypes, refreshStatus } from "../update-sheet";

const DAY = 24 * 60 * 60 * 1000;
// 2026-12-06 12:00 KST
const NOW = Date.parse("2026-12-06T03:00:00Z");
const iso = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();
const all = { stock: 2, crypto: 1, cash: 3, loan: 1, realEstate: 2, physical: 1 };

describe("행 순서 고정", () => {
  it("주식·코인·현금·대출·부동산·실물, 보유분만", () => {
    expect(UPDATE_ROW_ORDER).toEqual(["stock", "crypto", "cash", "loan", "realEstate", "physical"]);
    expect(buildUpdateRows(all, () => null, NOW).map((r) => r.type)).toEqual(UPDATE_ROW_ORDER);
    expect(buildUpdateRows({ ...all, crypto: 0, realEstate: 0 }, () => null, NOW).map((r) => r.type)).toEqual(["stock", "cash", "loan", "physical"]);
    expect(buildUpdateRows({ stock: 0, crypto: 0, cash: 0, loan: 0, realEstate: 0, physical: 0 }, () => null, NOW)).toEqual([]);
  });
  it("맞춘 날이 달라도 순서는 변하지 않는다(오래된 순 정렬 없음)", () => {
    const meta: Record<string, string> = { stock: iso(100), crypto: iso(0), cash: iso(5), loan: iso(60) };
    const a = buildUpdateRows(all, (c) => meta[c] ?? null, NOW).map((r) => r.type);
    const b = buildUpdateRows(all, () => iso(1), NOW).map((r) => r.type);
    expect(a).toEqual(b);
  });
});

describe("맞춘 날 상태", () => {
  it("오늘 맞춤 / N일 전 맞춤 / 맞춘 기록 없음", () => {
    expect(refreshStatus(iso(0), NOW)).toMatchObject({ kind: "today", label: "오늘 맞춤", stale: false });
    expect(refreshStatus(iso(3), NOW)).toMatchObject({ kind: "days", days: 3, label: "3일 전 맞춤", stale: false });
    expect(refreshStatus(null, NOW)).toMatchObject({ kind: "none", label: "맞춘 기록 없음", stale: true });
    expect(refreshStatus("깨진 값", NOW).kind).toBe("none");
  });
  it("30일 이상만 오래됨(29일은 아님), 어제 밤은 1일 전", () => {
    expect(refreshStatus(iso(29), NOW).stale).toBe(false);
    expect(refreshStatus(iso(30), NOW)).toMatchObject({ stale: true, label: "30일 전 맞춤" });
    expect(refreshStatus("2026-12-05T14:00:00Z", NOW)).toMatchObject({ kind: "days", days: 1 });
  });
  it("부동산·실물은 날짜 없이 평가액 고치기, 오래됨 없음", () => {
    const r = buildUpdateRows(all, () => null, NOW);
    for (const t of ["realEstate", "physical"]) {
      const row = r.find((x) => x.type === t)!;
      expect(row.sub).toBe("평가액 고치기");
      expect(row.stale).toBe(false);
      expect(row.status).toBeNull();
    }
  });
});

describe("새로 추가·환율 줄", () => {
  it("미보유 자산군만 같은 순서로", () => {
    expect(missingAddTypes({ stock: 1, crypto: 0, cash: 0, loan: 1, realEstate: 0, physical: 1 })).toEqual(["crypto", "cash", "realEstate"]);
    expect(missingAddTypes(all)).toEqual([]);
  });
  it("환율 1줄: USD·JPY(100¥)·기준일 MM/DD, 금액 없음", () => {
    expect(fxLine({ USD: 1372, JPY: 912 }, "2026-12-06")).toBe("적용 환율 · USD 1,372원 · JPY(100¥) 912원 · 12/06 기준");
    expect(fxLine({ USD: 1372, JPY: 912 }, undefined)).toBe("적용 환율 · USD 1,372원 · JPY(100¥) 912원");
  });
});
