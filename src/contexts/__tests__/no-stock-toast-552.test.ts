// #552(5.253) 티커 있는 주식이 없는 기기에는 '시세가 이미 최신이에요' 알림을 띄우지 않는다 — 시세 받기 절차(epoch·실패 목록 초기화)는 그대로
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { shouldNotifyStockUpToDate } from "@/contexts/asset-data-context";
import type { AssetData, Stock } from "@/types/asset";

const base = (stocks: Partial<Stock>[]): AssetData => ({
  realEstate: [], stocks, crypto: [],
  cash: [{ id: "c1", type: "bank", name: "계좌", balance: 1_000_000, currency: "KRW" }],
  loans: [], yearlyNetAssets: [], transactions: [], cashTransactions: [], loanTransactions: [], cryptoTransactions: [],
  lastUpdated: "2026-12-08T00:00:00.000Z", nickname: "",
} as unknown as AssetData);
const listed = { id: "s1", category: "domestic", name: "A", ticker: "005930", quantity: 1, averagePrice: 1, currentPrice: 1, currency: "KRW" } as Partial<Stock>;
const unlisted = { id: "s2", category: "unlisted", name: "비상장", ticker: "", quantity: 1, averagePrice: 1, currentPrice: 1, currency: "KRW" } as Partial<Stock>;

describe("#552 시세 최신 알림 조건", () => {
  it("현금만 있는 데이터(첫 저장 직후 포함): 알림 0", () => {
    expect(shouldNotifyStockUpToDate(base([]), false)).toBe(false);
  });
  it("티커 없는 비상장 주식만: 알림 0(받을 시세 없음)", () => {
    expect(shouldNotifyStockUpToDate(base([unlisted]), false)).toBe(false);
  });
  it("티커 있는 주식 보유: 현행대로 알림", () => {
    expect(shouldNotifyStockUpToDate(base([listed]), false)).toBe(true);
    expect(shouldNotifyStockUpToDate(base([unlisted, listed]), false)).toBe(true);
  });
  it("silent(복귀 재조회·복원 직후)는 현행대로 알림 0", () => {
    expect(shouldNotifyStockUpToDate(base([listed]), true)).toBe(false);
  });
});

describe("#552 syncTodayStockPrices 원문 — 알림만 빼고 절차는 그대로", () => {
  const src = readFileSync(path.resolve(__dirname, "../asset-data-context.tsx"), "utf8");
  const body = src.slice(src.indexOf("const syncTodayStockPrices = useCallback"), src.indexOf("// 부분 실패 집계(#309)"));
  it("'이미 최신' 알림 두 곳(시장 캐시 있음·없음) 모두 같은 조건을 쓴다", () => {
    expect(body.match(/if \(shouldNotifyStockUpToDate\(data, silent\)\) notify\.info\(MSG\.STOCK_UP_TO_DATE, STOCK_TOAST_ID\);/g)?.length).toBe(2);
    expect(body.match(/notify\.info\(MSG\.STOCK_UP_TO_DATE/g)?.length).toBe(2); // 조건 없는 호출 0
  });
  it("실패 목록 초기화는 알림 조건과 무관하게 두 곳 모두 유지", () => {
    expect(body.match(/usePriceSyncStatusStore\.getState\(\)\.setFailedTickers\(\[\]\);\s*\n\s*if \(shouldNotifyStockUpToDate/g)?.length).toBe(2);
  });
  it("함수 진입부의 epoch 발급·취소·스냅숏 차단 해제는 주식 유무와 무관하게 실행된다(조기 반환 추가 0)", () => {
    const head = body.slice(0, body.indexOf("const slotDomestic"));
    expect(head).toContain("saveSnapshotsBlockedRef.current = false;");
    expect(head).toContain("++stockSyncEpochRef.current");
    expect(head).not.toMatch(/\breturn data\b/);
  });
});
