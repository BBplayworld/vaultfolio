// 5.221 B4 — 거래 입력 날짜 하한이 KST 오늘 기준인가(TZ=Asia/Seoul 01:00 = UTC 전날 16:00에서 하루 이르지 않음).
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { retentionMinDate, TRANSACTION_RETENTION_YEARS } from "@/lib/trade/trade-utils";
import { todayKst } from "@/lib/tax-utils";

afterEach(() => vi.useRealTimers());

describe("retentionMinDate", () => {
  it("KST 오늘 − 보존 기간(3년)", () => {
    expect(retentionMinDate("2026-12-05")).toBe("2023-12-05");
    expect(retentionMinDate("2026-01-01", 5)).toBe("2021-01-01");
  });
  it("KST 01:00(UTC 전날 16:00)에도 하한이 KST 오늘−N년이다", () => {
    // 2026-12-05 01:00 KST = 2026-12-04 16:00 UTC
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-04T16:00:00Z"));
    expect(todayKst()).toBe("2026-12-05");
    expect(retentionMinDate(todayKst())).toBe(`${2026 - TRANSACTION_RETENTION_YEARS}-12-05`);
  });
  it.runIf(process.env.TZ === "Asia/Seoul")("TZ=Asia/Seoul: 이전 구현(UTC 날짜)은 하루 이른 12-04였다", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-04T16:00:00Z"));
    const old = new Date();
    old.setFullYear(old.getFullYear() - TRANSACTION_RETENTION_YEARS);
    expect(old.toISOString().split("T")[0]).toBe("2023-12-04");
  });
  it("crypto-tx-input 하한이 retentionMinDate(KST 오늘)로 통일됐다(인라인 setFullYear 제거)", () => {
    const src = readFileSync(
      "src/app/(main)/_components/forms/asset-update/input/crypto-tx-input.tsx",
      "utf8",
    );
    expect(src).toContain("retentionMinDate(todayStr)");
    expect(src).not.toContain("setFullYear");
  });
  it("윤일 2/29는 기존 setFullYear와 같이 3/1로 넘어간다", () => {
    expect(retentionMinDate("2028-02-29", 1)).toBe("2027-03-01");
  });
});
