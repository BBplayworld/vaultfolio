import { describe, it, expect } from "vitest";
import { isSundayDateStr, prevDateStr } from "../import-inherit";

// 실행: TZ=America/New_York / TZ=Asia/Seoul 양쪽에서 같은 결과여야 한다 (package script 외 수동 실행)
describe(`요일·전일 판정은 시간대와 무관 (TZ=${process.env.TZ ?? "기본"})`, () => {
  it("KST 월요일 행은 일요일이 아니다", () => {
    expect(isSundayDateStr("2026-12-07")).toBe(false);
  });
  it("일요일만 일요일", () => {
    expect(isSundayDateStr("2026-12-06")).toBe(true);
    expect(isSundayDateStr("2026-12-05")).toBe(false);
  });
  it("토요일 키 = todayStr - 1일 (월·연 경계 포함)", () => {
    expect(prevDateStr("2026-12-06")).toBe("2026-12-05");
    expect(prevDateStr("2026-03-01")).toBe("2026-02-28");
    expect(prevDateStr("2027-01-01")).toBe("2026-12-31");
  });
});
