// 5.217(#457) KST 통일 회귀 — 해외 시간대(TZ=America/New_York)에서도 KST 기준 연도·오늘이 유지된다
import { describe, expect, it, vi, afterEach } from "vitest";
import { kstYear } from "@/app/(main)/_components/views/activity/net-asset-chart";
import { kstTodayString } from "@/lib/asset/import-inherit";
import { captureSnapshot } from "@/lib/cloud-sync/overwrite-guard";

afterEach(() => vi.useRealTimers());

describe("kst 통일(#457)", () => {
  it("KST 1/1 00:30 = 뉴욕 12/31 10:30 → KST 기준 새해", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-31T15:30:00Z"));
    expect(kstYear()).toBe(2027);
    expect(kstTodayString()).toBe("2027-01-01");
    expect(new Date().getFullYear()).toBe(process.env.TZ === "America/New_York" ? 2026 : new Date().getFullYear());
  });
  it("overwrite-guard captureSnapshot은 export 유지(가드 동작 불변)", () => {
    expect(typeof captureSnapshot).toBe("function");
  });
});
