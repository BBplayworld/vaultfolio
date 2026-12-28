// 5.276 하단 © 연도 — 기기 시간대가 아니라 KST 기준
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CopyrightFooter } from "../copyright-footer";

afterEach(() => vi.useRealTimers());
const year = () => renderToStaticMarkup(<CopyrightFooter />).replace(/<[^>]+>/g, "").match(/© (\d{4})/)![1];

describe("CopyrightFooter 연도 = KST", () => {
  it("UTC 12/31 16:00 = KST 1/1 01:00 → 다음 해(기기가 UTC-8이어도 로컬 연도를 쓰지 않는다)", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-31T16:00:00Z"));
    expect(year()).toBe("2027");
  });
  it("UTC 12/31 14:59 = KST 12/31 23:59 → 올해", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-31T14:59:00Z"));
    expect(year()).toBe("2026");
  });
});
