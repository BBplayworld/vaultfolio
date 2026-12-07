// 5.246 #533 P2-3·P3 — 숫자 입력 무음 삭제 대신 거부+안내(guardNumberInput)
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { guardMessage, guardNumberInput, tradeTotalTooLarge } from "../number-input-guard";

const INT = { allowDecimals: false, allowNegative: false } as const;
const ok = (raw: string, prev = "", o: Parameters<typeof guardNumberInput>[2] = INT) => {
  const r = guardNumberInput(raw, prev, o);
  if (!r.ok) throw new Error(`rejected ${r.reason}`);
  return r.text;
};
const bad = (raw: string, prev = "", o: Parameters<typeof guardNumberInput>[2] = INT) => {
  const r = guardNumberInput(raw, prev, o);
  return r.ok ? null : r;
};

describe("정수 칸(원화·국내 수량)", () => {
  it("정상 입력·콤마는 통과", () => {
    expect(ok("1234")).toBe("1234");
    expect(ok("1,234")).toBe("1,234");
    expect(ok("")).toBe("");
  });
  it.each(["1234.5", "0.5", "1,234.5", ".", "12."])("소수점 %s 거부(R1)", (raw) => {
    expect(bad(raw)?.reason).toBe("decimal");
  });
  it.each(["-5", "5-", "-"])("부호 %s 거부(R2)", (raw) => {
    expect(bad(raw)?.reason).toBe("negative");
  });
  it("문자·공백·원은 조용히 무시", () => {
    expect(ok("1 234원")).toBe("1234");
    expect(ok("abc")).toBe("");
  });
});

describe("기존 소수 값 줄이기(C217 — 삭제 방향은 통과)", () => {
  it("직전 값에 이미 소수점이 있으면 Backspace로 줄일 수 있다", () => {
    expect(ok("12.", "12.5")).toBe("12.");
    expect(ok("12", "12.")).toBe("12");
    expect(ok("1,234.", "1,234.5")).toBe("1,234.");
  });
  it("위반을 새로 늘리는 입력은 여전히 거부", () => {
    expect(bad("12.55", "12.5")?.reason).toBe("decimal");
    expect(bad("1.5", "12")?.reason).toBe("decimal");
    expect(bad("-12", "12")?.reason).toBe("negative");
  });
  it("음수·소수 자리 초과 기존 값도 같은 규칙", () => {
    expect(ok("-5", "-55")).toBe("-5");
    expect(ok("1.234", "1.2345", { allowDecimals: true, maxDecimals: 2 })).toBe("1.234");
  });
});

describe("소수 칸", () => {
  const D2 = { allowDecimals: true, maxDecimals: 2, allowNegative: false } as const;
  it("정상", () => {
    expect(ok("1234.56", "", D2)).toBe("1234.56");
    expect(ok("12.", "", D2)).toBe("12.");
  });
  it("자리 초과 거부(R3)·점 2개 거부(R4)·음수 거부(R2)", () => {
    expect(bad("1234.567", "", D2)).toMatchObject({ reason: "decimals", n: 2 });
    expect(bad("1.2.3", "", D2)?.reason).toBe("multiDot");
    expect(bad("-1.5", "", D2)?.reason).toBe("negative");
  });
});

describe("allowNegative(연도별 순자산)", () => {
  const NEG = { allowDecimals: false, allowNegative: true } as const;
  it("맨 앞 - 1개만", () => {
    expect(ok("-300", "", NEG)).toBe("-300");
    expect(ok("-", "", NEG)).toBe("-");
    expect(bad("3-00", "", NEG)?.reason).toBe("negative");
    expect(bad("--3", "", NEG)?.reason).toBe("negative");
  });
});

describe("상한(R5)", () => {
  const MAX = { allowDecimals: false, allowNegative: false, max: 999_999_999 } as const;
  it("경계값 통과·초과 거부", () => {
    expect(ok("999,999,999", "", MAX)).toBe("999,999,999");
    expect(bad("1,000,000,000", "999,999,999", MAX)?.reason).toBe("max");
    expect(bad("99999999999", "", MAX)).toMatchObject({ reason: "max", max: 999_999_999 });
  });
  it("이미 상한을 넘은 저장값은 줄이는 변경 허용, 늘리는 변경만 거부", () => {
    expect(ok("1,000,000,000", "1,000,000,001", MAX)).toBe("1,000,000,000");
    expect(bad("1,000,000,002", "1,000,000,001", MAX)?.reason).toBe("max");
  });
});

describe("문구", () => {
  it("규칙별 안내 문구", () => {
    expect(guardMessage({ reason: "decimal" })).toBe("소수점은 입력할 수 없어요. 정수만 입력해 주세요");
    expect(guardMessage({ reason: "negative" })).toBe("음수는 입력할 수 없어요");
    expect(guardMessage({ reason: "decimals", n: 2 })).toBe("소수는 2자리까지 입력할 수 있어요");
    expect(guardMessage({ reason: "multiDot" })).toBe("소수점은 한 번만 입력할 수 있어요");
    expect(guardMessage({ reason: "max", max: 999_999_999 }, "주")).toBe("최대 999,999,999주까지 입력할 수 있어요");
  });
});

describe("배선(정적) — 4경로가 같은 판정 함수를 쓰고 스키마는 변경 0", () => {
  const rd = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");
  const C = "src/app/(main)/_components/";
  it("NumberInput·잔액·상세 편집·보유 현황 모두 guardNumberInput(useGuardHints) 사용, 무음 정리 제거", () => {
    expect(rd("src/components/ui/number-input.tsx")).toContain("guardNumberInput(inputValue, displayValue");
    expect(rd(C + "forms/asset-update/balance-resync-dialog.tsx")).toContain("guardHints.guard(");
    expect(rd(C + "views/detail/tabs/stock-tab.tsx")).toContain("editHints.guard(");
    const h = rd(C + "forms/asset-update/screenshot/holdings-resync-dialog.tsx");
    expect(h).toContain("fxHints.guard(");
    expect(h).toContain("qtyHints.guard(");
    expect(h).not.toMatch(/replace\(\/\[\^0-9\.\]\/g, ""\)/);
    expect(rd(C + "views/detail/tabs/stock-tab.tsx")).not.toContain('raw.replace(/[^0-9]/g, "")');
  });
  it("max·unit 전달 위치(표 4절)", () => {
    expect(rd(C + "forms/trade/trade-input.tsx")).toMatch(/max=\{QTY_MAX\}\s+unit="주"/);
    expect(rd(C + "forms/asset-update/input/crypto-tx-input.tsx")).toContain('max={QTY_MAX} unit="개"');
    expect(rd(C + "forms/asset-update/input/cash-tx-input.tsx")).toContain("max={WON_MAX}");
    expect(rd(C + "forms/asset-update/input/loan-tx-input.tsx")).toContain('max={WON_MAX} unit="원"');
    expect(rd(C + "forms/trade/guards/delete-rollback-dialog.tsx")).toContain("USD_PRICE_MAX");
    expect(rd(C + "forms/trade/trade-input.tsx")).toContain("tradeTotalTooLarge(");
  });
  it("순자산 폼만 allowNegative", () => {
    expect(rd(C + "views/activity/net-asset-chart.tsx")).toContain("allowNegative");
  });
  it("합계 가드", () => {
    expect(tradeTotalTooLarge(999_999_999, 999_999_999)).toBe(true);
    expect(tradeTotalTooLarge(100, 70_000)).toBe(false);
    expect(tradeTotalTooLarge(1000, 1_000_000, 1)).toBe(false);
  });
});
