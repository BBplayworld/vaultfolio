// 스크린샷 첫 등록(#146, 4.77) — 새 종목 매수일 일괄 입력 + `교체`·`초기화 후 등록`의 같은 종목 이어받기(순수).
// 맞추기(apply.ts)와 같은 원칙: 같은 키 기존 항목이 있으면 새 id·오늘 매수일로 다시 만들지 않고 id·매수일·매입 환율·메모를 이어받아
// 거래 기록(stockId·cryptoId)이 끊기지 않게 한다. `holdings-conflict.ts`의 resolveKept는 현금·대출과 공용이라 건드리지 않는다(C1).
import type { Crypto, Stock } from "@/types/asset";
import { keyOfCrypto, keyOfStock, resolveKept, type ConflictMode } from "./holdings-conflict";
import { sameBroker } from "./resync/match";
import { resyncNewPurchaseDate } from "./resync/apply";
import { sameQty } from "./resync/merge";
import { isSuspectAverage, isSuspectQuantity } from "./value-sanity";
import { isRealCalendarDate } from "./trade-date";

/** KST 오늘(YYYY-MM-DD) */
export const kstTodayString = (now: number = Date.now()): string => new Date(now + 9 * 3600 * 1000).toISOString().slice(0, 10);

/** YYYY-MM-DD 문자열의 일요일 여부 — UTC 기준이라 실행 기기 시간대와 무관 */
export const isSundayDateStr = (dateStr: string): boolean => new Date(dateStr).getUTCDay() === 0;

/** YYYY-MM-DD 하루 전 날짜(UTC 달력 계산, 시간대 무관) */
export const prevDateStr = (dateStr: string): string => new Date(new Date(dateStr).getTime() - 86400000).toISOString().slice(0, 10);

/** 새 종목 매수일 입력 기본값 = 올해 1월 1일. 사용자가 고칠 수 있다 */
export const defaultNewPurchaseDate = (today: string = kstTodayString()): string => resyncNewPurchaseDate(today);

/** 자산 매입일·대출일 입력 차단 문구(#492) — 스크린샷 새 날짜 줄(new-date-row)과 같은 문구 */
export const FUTURE_DATE_MESSAGE = "오늘이나 그 이전 날짜를 골라 주세요";

/** 자산 입력 날짜 칸의 상한(KST 오늘). 수정 시 기존 값이 미래면 그 값까지는 유지 허용(기존 데이터 읽기·수정 보존) */
export function maxEntryDate(today: string, original?: string): string {
  return original && original > today ? original : today;
}

/** 상한을 넘는 날짜인지(빈 값·형식 오류는 스키마가 처리) */
export function isBeyondEntryMax(value: string | undefined, today: string, original?: string): boolean {
  return !!value && value > maxEntryDate(today, original);
}

/** 이미 저장된 날짜가 오늘 이후인지(수정 창 날짜 칸 안내용) */
export function isExistingFutureDate(original: string | undefined, today: string): boolean {
  return !!original && original > today;
}

/** 빈 값·형식 오류·달력에 없는 날짜(2026-13-45)·오늘 이후 날짜는 불가(오늘이나 그 이전만) */
export function isValidNewPurchaseDate(v: string, today: string): boolean {
  return isRealCalendarDate(v) && v <= today;
}

interface PairOpts<E, I> {
  keyOfExisting: (e: E) => string;
  /** 키를 만들 수 없는 행(티커 없음)은 null → 이어받지 않는다 */
  keyOfIncoming: (i: I) => string | null;
  brokerOfExisting: (e: E) => string | undefined;
  brokerOfIncoming: (i: I) => string | undefined;
  purchaseDateOf: (e: E) => string;
}

/**
 * 화면 행 index → 이어받는 기존 항목(1:1). 같은 키 기존 항목 중 증권사 같음 → 매수일 이른 것 → 기존 순서로 고른다
 * (맞추기 pickPredecessor와 같은 순서). 충돌 단계 `교체` 판정·입력 줄 신규 건수·저장이 모두 이 함수를 쓴다(C75).
 */
export function pairImportPredecessors<E, I>(existing: E[], incoming: I[], o: PairOpts<E, I>): Map<number, E> {
  const out = new Map<number, E>();
  const taken = new Set<number>();
  incoming.forEach((inc, idx) => {
    const key = o.keyOfIncoming(inc);
    if (!key) return;
    const broker = o.brokerOfIncoming(inc);
    const rank = (e: E) => (broker && sameBroker(o.brokerOfExisting(e), broker) ? 0 : 1);
    const best = existing
      .map((e, i) => ({ e, i }))
      .filter(({ e, i }) => !taken.has(i) && o.keyOfExisting(e) === key)
      .sort(
        (a, b) =>
          rank(a.e) - rank(b.e) ||
          (o.purchaseDateOf(a.e) || "9999").localeCompare(o.purchaseDateOf(b.e) || "9999") ||
          a.i - b.i,
      )[0];
    if (!best) return;
    taken.add(best.i);
    out.set(idx, best.e);
  });
  return out;
}

const stockOpts = (tickerOf: (s: Stock) => string): PairOpts<Stock, Stock> => ({
  keyOfExisting: keyOfStock,
  keyOfIncoming: (s) => (tickerOf(s) ? keyOfStock({ ticker: tickerOf(s), category: s.category }) : null),
  brokerOfExisting: (s) => s.broker,
  brokerOfIncoming: (s) => s.broker,
  purchaseDateOf: (s) => s.purchaseDate,
});

const cryptoOpts: PairOpts<Crypto, Crypto> = {
  keyOfExisting: keyOfCrypto,
  keyOfIncoming: (c) => (c.symbol ? keyOfCrypto(c) : null),
  brokerOfExisting: (c) => c.exchange,
  brokerOfIncoming: (c) => c.exchange,
  purchaseDateOf: (c) => c.purchaseDate,
};

/** 주식 이어받기 짝. incoming의 ticker는 최종 티커(입력값 반영)여야 한다 */
export const pairStockImport = (existing: Stock[], incoming: Stock[]) => pairImportPredecessors(existing, incoming, stockOpts((s) => s.ticker ?? ""));
export const pairCryptoImport = (existing: Crypto[], incoming: Crypto[]) => pairImportPredecessors(existing, incoming, cryptoOpts);

/** 입력 줄·보조 줄 N = 선택 행 − 이어받는 행(C4) */
export const freshImportCount = (incoming: unknown[], pairs: Map<number, unknown>): number => incoming.length - pairs.size;

/** 수량이 바뀔 때만 출처 manual·맞춘 날 오늘(5.168 R3, apply.ts 이어받기와 같은 sameQty 판정). 같으면 기존 positionSource·positionEffectiveDate 그대로 */
const inheritPosition = (predQty: number, nextQty: number, today: string) =>
  !sameQty(predQty, nextQty) ? { positionSource: "manual" as const, positionEffectiveDate: today } : {};

/** 파싱 응답에서 온 첫 등록 행이 달고 있는 '화면에서 읽었는가' 플래그(5.257). 없으면 읽은 것으로 본다 */
export interface ImportRead {
  /** 수량을 화면에서 못 읽음(서버가 1로 채움) */
  quantityMissing?: boolean;
  /** 평단을 화면에서 못 읽음(역산·0) */
  averagePriceEstimated?: boolean;
  /** 화면에서 읽은 매입환율(원/달러, 해외만). 못 읽었으면 0·없음 */
  purchaseFx?: number;
}

/** 화면에서 인식된 항목만 반영하고 못 읽은 항목은 기존 값을 둔다(5.257). 수량·평단·매입환율 각각 독립 */
export function importReadOf(item: Stock & ImportRead) {
  return {
    qty: !item.quantityMissing,
    avg: !item.averagePriceEstimated && item.averagePrice > 0,
    fx: (item.purchaseFx ?? 0) > 0 && item.category === "foreign" && item.currency !== "JPY",
  };
}

/**
 * 이어받은 주식 = 기존 + 화면에서 읽은 수량·평단·매입환율·증권사·계좌만(apply.ts 맞추기 이어받기와 같은 필드 규칙, C2).
 * 못 읽은 수량·평단은 기존 값 유지. id·매수일·메모 유지, 매입환율은 읽었을 때만 덮어쓴다(5.257)
 */
export function inheritStock(pred: Stock, item: Stock & ImportRead, today: string): Stock {
  const read = importReadOf(item);
  const quantity = read.qty ? item.quantity : pred.quantity;
  return {
    ...pred,
    category: item.category,
    quantity,
    averagePrice: read.avg ? item.averagePrice : pred.averagePrice,
    ...(read.fx ? { purchaseExchangeRate: item.purchaseFx } : {}),
    ...(item.broker ? { broker: item.broker } : {}),
    ...inheritPosition(pred.quantity, quantity, today),
  };
}

export function inheritCrypto(pred: Crypto, item: Crypto, today: string): Crypto {
  return {
    ...pred,
    quantity: item.quantity,
    averagePrice: item.averagePrice,
    ...(item.exchange ? { exchange: item.exchange } : {}),
    ...inheritPosition(pred.quantity, item.quantity, today),
  };
}

export interface ImportPlan<T> {
  /** 저장할 전체 목록 */
  items: T[];
  /** 이어받은 건수 */
  inherited: number;
  /** 새로 만든 건수(매수일 = 입력값) */
  fresh: number;
}

/**
 * 첫 등록 주식 저장 목록. merge = 이번 키와 겹치지 않는 기존 유지, reset = 기존 전부 제거 — 어느 쪽이든 짝지어진 기존은 이어받는다(C3).
 * 짝 없는 신규만 purchaseDate = 입력값. 새 id는 서버가 준 `stock_import_<ms>_N` 그대로(재생성 금지, D3)
 */
export function planStockImport(existing: Stock[], incoming: Stock[], mode: ConflictMode, purchaseDate: string, today: string): ImportPlan<Stock> {
  const pairs = pairStockImport(existing, incoming);
  const kept = resolveKept(existing, new Set(incoming.map(keyOfStock)), mode, keyOfStock);
  const items = incoming.map((s, i) => {
    const pred = pairs.get(i);
    if (pred) return inheritStock(pred, s, today);
    // 새 종목: 화면에서 읽은 매입환율이 있으면 오늘 환율 대신 쓴다. 응답 전용 값(purchaseFx)은 저장 객체에 남기지 않는다
    const { purchaseFx, ...rest } = s as Stock & ImportRead;
    return { ...rest, purchaseDate, ...(importReadOf(s as Stock & ImportRead).fx ? { purchaseExchangeRate: purchaseFx } : {}) };
  });
  return { items: [...kept, ...items], inherited: pairs.size, fresh: incoming.length - pairs.size };
}

/**
 * 등록할 수 없는 행 index(5.257): 수량을 화면에서 못 읽었는데 이어받을 기존 항목도 없는 새 종목.
 * 기존 항목과 짝지어지면 수량은 기존 값을 유지하므로 막지 않는다
 */
export function unreadQtyNewRows(existing: Stock[], incoming: (Stock & ImportRead)[]): number[] {
  const pairs = pairStockImport(existing, incoming);
  return incoming.flatMap((s, i) => (s.quantityMissing && !pairs.has(i) ? [i] : []));
}

/**
 * 값 확인이 필요한 행(5.257): 읽은 평단·수량이 기존 항목(이어받을 때)·현재가와 10배 이상 차이(총액 오독 의심).
 * 반환 = incoming index → 어느 값이 의심인지. 사용자가 확인하기 전에는 등록하지 않는다
 */
export function suspectImportRows(existing: Stock[], incoming: (Stock & ImportRead)[]): Map<number, { avg: boolean; qty: boolean }> {
  const pairs = pairStockImport(existing, incoming);
  const out = new Map<number, { avg: boolean; qty: boolean }>();
  incoming.forEach((s, i) => {
    const read = importReadOf(s);
    const pred = pairs.get(i);
    const avg = read.avg && isSuspectAverage(s.averagePrice, pred ? [pred.averagePrice, pred.currentPrice] : [s.currentPrice]);
    const qty = !!pred && read.qty && isSuspectQuantity(s.quantity, pred.quantity);
    if (avg || qty) out.set(i, { avg, qty });
  });
  return out;
}

/** 첫 등록 코인 저장 목록(규칙 동일). 새 id는 호출부가 만든 `crypto_import_<ms>_N` */
export function planCryptoImport(existing: Crypto[], incoming: Crypto[], mode: ConflictMode, purchaseDate: string, today: string): ImportPlan<Crypto> {
  const pairs = pairCryptoImport(existing, incoming);
  const kept = resolveKept(existing, new Set(incoming.map(keyOfCrypto)), mode, keyOfCrypto);
  const items = incoming.map((c, i) => {
    const pred = pairs.get(i);
    return pred ? inheritCrypto(pred, c, today) : { ...c, purchaseDate };
  });
  return { items: [...kept, ...items], inherited: pairs.size, fresh: incoming.length - pairs.size };
}
