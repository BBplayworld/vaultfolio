// 5.234 B — '마지막 동기화' 표기: 날짜 없이 시각만 나와 3일 전 값이 오늘처럼 보이던 문제. KST 달력일 차이로 판정한다.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formatSyncedAt } from "../format-synced-at";

const kst = (s: string) => new Date(`${s}+09:00`).getTime();

describe("formatSyncedAt", () => {
  const now = kst("2026-12-05T10:00:00");
  it("같은 KST 달력일 → 오늘 HH:mm(초 없음, 24시간제)", () => {
    expect(formatSyncedAt("2026-12-05T15:12:34+09:00", kst("2026-12-05T20:00:00"))).toBe("오늘 15:12");
    expect(formatSyncedAt("2026-12-05T03:05:59+09:00", now)).toBe("오늘 03:05");
  });
  it("전날 → 어제 HH:mm", () => {
    expect(formatSyncedAt("2026-12-04T15:12:00+09:00", now)).toBe("어제 15:12");
  });
  it("3일 전 → M/D HH:mm (오늘처럼 보이지 않는다)", () => {
    expect(formatSyncedAt("2026-12-02T15:12:00+09:00", now)).toBe("12/2 15:12");
  });
  it("KST 자정 경계: 23:59 → 00:01은 24시간 미만이어도 어제", () => {
    const at = "2026-12-04T23:59:00+09:00";
    expect(formatSyncedAt(at, kst("2026-12-05T00:01:00"))).toBe("어제 23:59");
    expect(formatSyncedAt(at, kst("2026-12-04T23:59:30"))).toBe("오늘 23:59");
  });
  it("UTC ISO(저장 형식)도 KST 날짜로 판정 — UTC 15:00 = KST 다음날 00:00", () => {
    expect(formatSyncedAt("2026-12-04T15:00:00.000Z", kst("2026-12-05T09:00:00"))).toBe("오늘 00:00");
  });
  it("해가 다르면 연도를 붙인다", () => {
    expect(formatSyncedAt("2025-12-03T15:12:00+09:00", now)).toBe("2025/12/3 15:12");
  });
  it("값이 없거나 잘못되면 -", () => {
    expect(formatSyncedAt(null, now)).toBe("-");
    expect(formatSyncedAt("", now)).toBe("-");
    expect(formatSyncedAt("nope", now)).toBe("-");
  });
});

describe("동기화 창 연결", () => {
  it("마지막 동기화 표시는 formatSyncedAt을 쓰고 시각 전용 toLocaleTimeString을 쓰지 않는다", () => {
    const src = readFileSync("src/app/(main)/_components/functions/cloud-sync/cloud-sync-menu-entry.tsx", "utf8");
    expect(src).toContain("formatSyncedAt(cs.lastSyncedAt)");
    expect(src).not.toContain("toLocaleTimeString");
  });
});
