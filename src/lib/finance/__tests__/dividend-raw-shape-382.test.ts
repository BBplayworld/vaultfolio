// #382 원인 확정용 preview 전용 기록 — 운영에서는 항상 꺼짐, 새 KIS 호출 0, 응답 요약만
import { describe, expect, it } from "vitest";
import { isRawShapeEnabled, summarizeKisDividendRaw } from "../dividend-raw-shape";

describe("isRawShapeEnabled", () => {
  it("preview에서 ?rawshape=1일 때만 켜진다", () => {
    expect(isRawShapeEnabled("preview", "production", "1")).toBe(true);
    expect(isRawShapeEnabled("preview", "production", null)).toBe(false);
    expect(isRawShapeEnabled("preview", "production", "0")).toBe(false);
  });
  it("운영(production)은 파라미터가 있어도 꺼짐", () => {
    expect(isRawShapeEnabled("production", "production", "1")).toBe(false);
  });
  it("로컬 개발(development)은 켜짐, VERCEL_ENV 없는 비개발은 꺼짐", () => {
    expect(isRawShapeEnabled(undefined, "development", "1")).toBe(true);
    expect(isRawShapeEnabled(undefined, "production", "1")).toBe(false);
  });
});

describe("summarizeKisDividendRaw", () => {
  it("행 키·건수·지급일 빈 행 수와 원본 행을 요약한다", () => {
    const s = summarizeKisDividendRaw({
      domestic_20260101_20261231: { rt_cd: "0", msg_cd: "MCA00000", output1: [{ record_date: "20260331", divi_pay_dt: "20260416", per_sto_divi_amt: "361" }, { record_date: "20261231", divi_pay_dt: "", per_sto_divi_amt: "361" }] },
      domestic_20250101_20251231: { http_status: 500 },
      domestic_20240101_20241231: { rt_cd: "1", msg_cd: "EGW00123", output1: [] },
    }) as Record<string, Record<string, unknown>>;
    const a = s.domestic_20260101_20261231;
    expect(a.rowCount).toBe(2);
    expect(a.emptyPayDateRows).toBe(1);
    expect(a.fieldKeys).toEqual(["record_date", "divi_pay_dt", "per_sto_divi_amt"]);
    expect(s.domestic_20250101_20251231.httpStatus).toBe(500);
    expect(s.domestic_20240101_20241231.rt_cd).toBe("1");
  });
});
