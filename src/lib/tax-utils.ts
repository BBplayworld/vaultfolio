// 세금 안내 개인화 (S-4.23)
// 보유 자산 → 세금 태그 매칭, 해외주식 실현차익 집계, 홈 배너 노출·닫기 상태.
// 외부 API·네트워크 없이 assetData와 정적 상수(config/tax-calendar.ts)만으로 계산한다.

import type { AssetData, Stock } from "@/types/asset";
import type { PositionSnapshot } from "@/types/transaction";
import { computeNewPosition, deriveBaseSnapshot } from "./trade/trade-utils";
import { fillBaseRateForBuy } from "./trade/trade-form";
import { STORAGE_KEYS } from "./local-storage";
import { forwardToBusinessDay } from "./finance/kr-holidays";
import {
  TAX_EVENTS,
  TAX_EVENTS_BY_MONTH,
  FOREIGN_CAPITAL_GAIN_DEDUCTION,
  type TaxEvent,
  type TaxTag,
} from "@/config/tax-calendar";

// ─────────────────────────────────────────────
// 보유 태그 판정
// ─────────────────────────────────────────────

/** 세금 항목에 붙은 태그 → 그렇게 판정한 근거 문구. 홈 배너의 "왜 나에게 뜨는가" 설명에 쓴다. */
export type TaxTagReasons = Map<TaxTag, string>;

/** 해외주식 판정 — category가 foreign이거나 외화 표시 종목 */
export const isForeignStock = (s: Stock): boolean => s.category === "foreign" || s.currency !== "KRW";

const PENSION_CATEGORIES: ReadonlySet<string> = new Set(["irp", "isa", "pension"]);

/**
 * 보유 자산에서 세금 태그와 근거 문구를 산출한다.
 * "common"은 자산과 무관하게 항상 포함되며, 홈 배너 노출 판정에서는 제외된다.
 */
export function resolveTaxTags(assetData: AssetData): TaxTagReasons {
  const reasons: TaxTagReasons = new Map();
  reasons.set("common", "모든 납세자 공통");

  const commercial = assetData.realEstate.filter((r) => r.type === "commercial");
  if (commercial.length > 0) reasons.set("business", `상가·사무실 ${commercial.length}건 보유`);

  if (assetData.realEstate.length > 0) reasons.set("realestate", `부동산 ${assetData.realEstate.length}건 보유`);

  if (assetData.stocks.length > 0) reasons.set("stock", `주식 ${assetData.stocks.length}종목 보유`);

  const domestic = assetData.stocks.filter((s) => !isForeignStock(s));
  if (domestic.length > 0) reasons.set("domestic", `국내주식 ${domestic.length}종목 보유`);

  const foreign = assetData.stocks.filter(isForeignStock);
  if (foreign.length > 0) reasons.set("foreign", `해외주식 ${foreign.length}종목 보유`);

  const pension = assetData.stocks.filter((s) => PENSION_CATEGORIES.has(s.category));
  if (pension.length > 0) reasons.set("pension", `연금·절세계좌 ${pension.length}종목 보유`);

  if (assetData.cash.length > 0) reasons.set("cash", `예적금·현금성 자산 ${assetData.cash.length}건 보유`);

  const mortgage = assetData.loans.filter((l) => l.type === "mortgage-home");
  if (mortgage.length > 0) reasons.set("loan", `담보대출 ${mortgage.length}건 보유`);

  return reasons;
}

// ─────────────────────────────────────────────
// 해외주식 실현차익 (양도소득세 신고 대상 판정)
// ─────────────────────────────────────────────

export interface ForeignRealizedGain {
  gainKrw: number;      // 연간 실현손익 통산액 (KRW)
  sellCount: number;    // 집계에 쓰인 매도 거래 건수
  estimated: boolean;   // 매수 로그·체결 환율 누락으로 폴백이 섞였는지
  excludedCount: number; // 원가를 알 수 없어 합산에서 뺀 매도 건수(D3, #436)
  overDeduction: boolean; // 기본공제(250만원) 초과 여부
}

const krwMul = (cur: string | undefined, rates: { USD: number; JPY: number }): number =>
  cur === "USD" ? rates.USD : cur === "JPY" ? rates.JPY / 100 : 1;

/** 저장 환율(체결·매입 환율, 엔화는 100엔당) → 원통화 1단위당 원화. krwMul과 같은 단위로 맞춘다(#347) */
const perUnitRate = (rate: number, cur: string | undefined): number => (cur === "JPY" ? rate / 100 : rate);

/**
 * 당해 연도 해외주식 매도 거래의 실현손익을 KRW로 통산한다.
 *
 * 거래 로그를 날짜순으로 replay하며 종목별 이동평균 원가를 추적하고(기존 computeNewPosition 재사용),
 * 매도 시점의 (체결가 − 평단) × 수량을 KRW로 환산해 누적한다.
 * 환율은 체결 환율 > 매입 환율 > 현재 환율 순으로 폴백하며, 폴백이 쓰이면 estimated=true.
 *
 * 거래 로그 자체가 없으면 null (계산 근거가 없어 안내하지 않는다).
 */
export function computeForeignRealizedGain(
  assetData: AssetData,
  year: number,
  rates: { USD: number; JPY: number },
): ForeignRealizedGain | null {
  // 연금저축·IRP·ISA 계좌 안 매매는 양도세 대상이 아니라 제외(D6, #436)
  const pensionIds = new Set(assetData.stocks.filter((s) => PENSION_CATEGORIES.has(s.category)).map((s) => s.id));
  const foreignIds = new Set(assetData.stocks.filter((s) => isForeignStock(s) && !pensionIds.has(s.id)).map((s) => s.id));
  const stockById = new Map(assetData.stocks.map((s) => [s.id, s]));

  // 해외 종목의 거래만 대상. 매도된 뒤 삭제된 종목은 stocks에 없으므로 거래의 currency로도 판정한다.
  const target = assetData.transactions.filter(
    (t) => !pensionIds.has(t.stockId) && (foreignIds.has(t.stockId) || t.currency !== "KRW"),
  );
  if (target.length === 0) return null;

  const sorted = [...target].sort(
    (a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt),
  );

  const positions = new Map<string, PositionSnapshot>();
  let gainKrw = 0;
  let sellCount = 0;
  let estimated = false;
  let excludedCount = 0;

  const zeroPosition = (stockId: string): PositionSnapshot => ({
    stockId,
    quantity: 0,
    avgPrice: 0,
    avgExchangeRate: 0,
    source: "computed",
    effectiveDate: "",
    lockedByManual: false,
  });

  // D1: 거래 기록 이전 보유분 — 현재 보유에서 반영 거래를 역산해 기록 시작 전 포지션을 시작점으로 쓴다.
  // 앞으로 다시 적용했을 때 현재 수량과 어긋나면(수동 수정 등) 역산을 믿을 수 없어 추정으로 표시한다.
  const basePosition = (stockId: string): PositionSnapshot => {
    const stock = stockById.get(stockId);
    if (!stock) return zeroPosition(stockId);
    const reflectedTx = assetData.transactions.filter((t) => t.stockId === stockId && t.reflected);
    if (reflectedTx.length === 0) return zeroPosition(stockId);
    const current: PositionSnapshot = {
      ...zeroPosition(stockId),
      quantity: stock.quantity,
      avgPrice: stock.averagePrice,
      avgExchangeRate: stock.purchaseExchangeRate ?? 0,
    };
    const base = deriveBaseSnapshot(current, reflectedTx);
    // 검증: base에 반영 거래를 순서대로 다시 적용 → 현재 수량과 같아야 한다
    const ordered = [...reflectedTx].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
    let q = base.quantity;
    for (const t of ordered) q = computeNewPosition({ ...base, quantity: q }, t).quantity;
    // 역산 결과가 음수·비정상이면(기록 뒤 수동 수정 등) 믿을 수 없다
    const sane = [base.quantity, base.avgPrice, base.avgExchangeRate].every((v) => Number.isFinite(v) && v >= 0);
    if (!sane || Math.abs(q - stock.quantity) > 1e-6) {
      estimated = true;
      return zeroPosition(stockId);
    }
    return base;
  };

  for (const sortedTx of sorted) {
    // 체결 환율 0은 예전 폼에서 칸을 지워 저장된 값(사용자 의도 아님) — 읽을 때만 '값 없음'으로 본다(#311, 저장 변경 0)
    const tx = sortedTx.exchangeRate !== undefined && !(sortedTx.exchangeRate > 0) ? { ...sortedTx, exchangeRate: undefined } : sortedTx;
    const cur0 = positions.get(tx.stockId) ?? basePosition(tx.stockId);
    // D2: 환율을 모르는 수량 위에 환율 있는 매수가 오면 0이 평균에 섞여 환율이 희석된다 → 체결 환율로 채우되 추정 표시
    const cur = fillBaseRateForBuy(cur0, tx);
    if (cur !== cur0) estimated = true;

    if (tx.type === "sell" && tx.date.slice(0, 4) === String(year)) {
      const stock = stockById.get(tx.stockId);
      // 매수 로그가 없어 평단을 모르면 현재 보유 평단으로 폴백(추정)
      let costPrice = cur.avgPrice;
      // 환율은 모두 1단위당 원화로 맞춘다 — 저장값(엔화 100엔당)을 그대로 곱하면 100배가 된다(#347)
      let costRate = perUnitRate(cur.avgExchangeRate, tx.currency);
      if (cur.quantity <= 0 || costPrice <= 0) {
        costPrice = stock?.averagePrice ?? 0;
        costRate = perUnitRate(stock?.purchaseExchangeRate ?? 0, tx.currency);
        estimated = true;
      }

      const sellRate = tx.exchangeRate !== undefined ? perUnitRate(tx.exchangeRate, tx.currency) : krwMul(tx.currency, rates);
      if (tx.exchangeRate === undefined) estimated = true;
      // D3: 원가를 알 수 없으면 양도가 전액이 차익이 되므로 합산에서 빼고 건수만 알린다
      if (!(costPrice > 0)) {
        excludedCount += 1;
        estimated = true;
        const skipped = computeNewPosition(cur, tx);
        positions.set(tx.stockId, { ...cur, ...skipped, effectiveDate: tx.date });
        continue;
      }
      if (costRate <= 0) {
        costRate = sellRate;
        estimated = true;
      }

      // 취득가·양도가 각각 해당 시점 환율로 환산 (환차익도 과세 대상에 포함되는 구조와 동일)
      const proceeds = tx.price * tx.quantity * sellRate - (tx.fee ?? 0) * sellRate;
      const cost = costPrice * tx.quantity * costRate;
      gainKrw += proceeds - cost;
      sellCount += 1;
    }

    const preview = computeNewPosition(cur, tx);
    positions.set(tx.stockId, {
      ...cur,
      quantity: preview.quantity,
      avgPrice: preview.avgPrice,
      avgExchangeRate: preview.avgExchangeRate,
      effectiveDate: tx.date,
    });
  }

  if (sellCount === 0 && excludedCount === 0) return null;

  return {
    gainKrw,
    sellCount,
    estimated,
    excludedCount,
    overDeduction: gainKrw > FOREIGN_CAPITAL_GAIN_DEDUCTION,
  };
}

// ─────────────────────────────────────────────
// 연말 절세 시뮬레이션 (S-4.31)
// ─────────────────────────────────────────────
// "지금 팔면 세금이 얼마인가"는 미래 시점 가정이라 computeForeignRealizedGain처럼
// 거래로그를 replay할 필요가 없다 — Stock.averagePrice가 곧 현재 보유분의 취득원가다.

export const FOREIGN_CAPITAL_GAIN_TAX_RATE = 0.22;

/** 250만원 공제 적용 후 세액. 두 계산(후보 목록·선택 시뮬레이션)이 공유하는 단일 세액 공식 */
function computeForeignTax(gainKrw: number): { taxableKrw: number; taxKrw: number } {
  const taxableKrw = Math.max(gainKrw - FOREIGN_CAPITAL_GAIN_DEDUCTION, 0);
  return { taxableKrw, taxKrw: taxableKrw * FOREIGN_CAPITAL_GAIN_TAX_RATE };
}

/** 연말 양도세 시뮬레이션 대상 종목 판정 (해외·거래 가능·수량 > 0) */
export function isTaxSimCandidate(s: Stock): boolean {
  return isForeignStock(s) && !PENSION_CATEGORIES.has(s.category) && s.inactiveStatus !== "delisted" && s.inactiveStatus !== "halted" && s.quantity > 0;
}

/**
 * 보유 해외주식을 증권사(broker)와 무관하게 티커 기준으로 종합한다.
 * 동일 종목을 증권사별로 나눠 세금을 계산하는 것은 실제 세법과 맞지 않다(양도소득세는
 * 종목 단위로 손익을 합산해 신고) — `asset-detail-tabs.tsx`의 `groupStocksByTicker`/
 * `mergeStockGroup`(상세 > 주식 탭 "전체" 카테고리 병합)과 동일한 방식이나, lib 계층이
 * 컴포넌트 파일을 참조하지 않도록 이 파일 안에 동형 로직을 둔다.
 */
function groupForeignStocksByTicker(
  assetData: AssetData,
  rates: { USD: number; JPY: number },
): { stock: Stock; partialRate: boolean }[] {
  const groups = new Map<string, Stock[]>();
  for (const s of assetData.stocks) {
    if (!isTaxSimCandidate(s)) continue;
    const key = s.ticker ? `t:${s.ticker}` : s.id;
    const arr = groups.get(key);
    if (arr) arr.push(s);
    else groups.set(key, [s]);
  }
  return Array.from(groups.entries()).map(([key, items]) => {
    if (items.length === 1) return { stock: items[0], partialRate: false };
    const totalQty = items.reduce((sum, it) => sum + it.quantity, 0);
    const averagePrice = totalQty > 0
      ? items.reduce((sum, it) => sum + it.averagePrice * it.quantity, 0) / totalQty
      : items[0].averagePrice;
    // 매입환율: 매입원금(수량×평단) 가중 평균, 유효 환율(>0)만 대상 — mergeStockGroup과 동일 규칙
    const hasRate = (it: Stock) => !!it.purchaseExchangeRate && it.purchaseExchangeRate > 0;
    const rateItems = items.filter(hasRate);
    const rateWeight = rateItems.reduce((sum, it) => sum + it.averagePrice * it.quantity, 0);
    let purchaseExchangeRate = rateWeight > 0
      ? rateItems.reduce((sum, it) => sum + it.purchaseExchangeRate! * it.averagePrice * it.quantity, 0) / rateWeight
      : items[0].purchaseExchangeRate;
    // 있음·없음이 섞인 USD·JPY 그룹: 미입력 항목은 지금 환율(저장 단위)로 — 항목 원가 합 ÷ 원통화 원가 합(mergeStockGroup rates 분기와 같음, #348)
    const cur = items[0].currency;
    const current = cur === "JPY" ? rates.JPY : cur === "USD" ? rates.USD : 0;
    const partialRate = current > 0 && rateItems.length > 0 && rateItems.length < items.length;
    const weight = items.reduce((sum, it) => sum + it.averagePrice * it.quantity, 0);
    if (partialRate && weight > 0) {
      purchaseExchangeRate = items.reduce((sum, it) => sum + (hasRate(it) ? it.purchaseExchangeRate! : current) * it.averagePrice * it.quantity, 0) / weight;
    }
    return { stock: { ...items[0], id: key, quantity: totalQty, averagePrice, purchaseExchangeRate, broker: undefined }, partialRate };
  });
}

/** 종목 1개를 "지금 전량 매도"한다고 가정했을 때 손익(KRW). 원가는 averagePrice(현재 평단) 그대로 사용 */
function computeStockUnrealizedGainKrw(
  stock: Stock,
  rates: { USD: number; JPY: number },
): { gainKrw: number; estimated: boolean } {
  const sellRate = krwMul(stock.currency, rates);
  // 매입 환율 저장값(엔화 100엔당)을 1단위당으로 — sellRate와 같은 단위(#347)
  let costRate = stock.purchaseExchangeRate !== undefined ? perUnitRate(stock.purchaseExchangeRate, stock.currency) : undefined;
  let estimated = false;
  if (costRate === undefined || costRate <= 0) {
    costRate = sellRate;
    estimated = true;
  }
  const proceeds = stock.currentPrice * stock.quantity * sellRate;
  const cost = stock.averagePrice * stock.quantity * costRate;
  return { gainKrw: proceeds - cost, estimated };
}

export interface TaxSimCandidate {
  stockId: string;
  name: string;
  quantity: number;           // 보유수량("전량" 프리셋 값)
  gainPerShareKrw: number;    // 주당 손익(KRW) — 부분 수량 시뮬레이션에 선형 사용
  unrealizedGainKrw: number;  // quantity * gainPerShareKrw (전량 기준 참고값, +이익/-손실)
  estimated: boolean;         // 매입 환율 폴백 여부
  rateFallback: boolean;      // 매입 환율을 지금 환율로 대신 쓴 종목(환율 줄 문구용, 5.212)
  rebuyQuantity: number;      // 이익 종목 한정 — 잔여 공제 한도를 채우는 수량(0=해당 없음/손실 종목)
}

export interface YearEndTaxSimulation {
  baselineGainKrw: number;        // 당해 실현손익 합계. 거래 없으면 0
  baselineEstimated: boolean;
  excludedCount: number;          // 원가 불명으로 뺀 매도 건수(#436)
  remainingDeductionKrw: number;  // 250만원 - max(baselineGainKrw,0), 0 미만 없음
  candidates: TaxSimCandidate[];  // 보유 해외주식 전체(비활성 제외). 손실 큰 순 → 이익 큰 순
}

/**
 * 이익 종목을 잔여 공제 한도까지 팔면 몇 주까지 비과세인지 계산한다.
 * baseGainKrw(그 종목을 제외한 나머지 손익 합계)는 음수일 수 있다 — 손실이 크면 그만큼
 * 한도가 250만원보다 커지는 것이 정상적인 손익통산이라 여기서 0으로 클램프하지 않는다.
 */
export function computeRebuyQuantity(gainPerShareKrw: number, quantity: number, baseGainKrw: number): number {
  if (gainPerShareKrw <= 0) return 0;
  const room = Math.max(FOREIGN_CAPITAL_GAIN_DEDUCTION - baseGainKrw, 0);
  return Math.max(0, Math.min(quantity, Math.floor(room / gainPerShareKrw)));
}

/**
 * 연말 절세 시뮬레이션의 기준 데이터(S-4.31). 당해 거래 로그가 없어도(=baseline 0)
 * 보유 해외주식이 있으면 항상 candidates를 반환한다 — 1차 구현의 null 게이팅 버그 수정.
 */
export function getYearEndTaxSimulation(
  assetData: AssetData,
  year: number,
  rates: { USD: number; JPY: number },
): YearEndTaxSimulation {
  const realized = computeForeignRealizedGain(assetData, year, rates);
  const baselineGainKrw = realized?.gainKrw ?? 0;
  const baselineEstimated = realized?.estimated ?? false;
  // 클램프 없이 그대로 뺀다 — baseline이 순손실(음수)이면 한도가 250만원보다 커지는 게 맞다
  const remainingDeductionKrw = Math.max(FOREIGN_CAPITAL_GAIN_DEDUCTION - baselineGainKrw, 0);

  const candidates: TaxSimCandidate[] = groupForeignStocksByTicker(assetData, rates)
    .map(({ stock: s, partialRate }) => {
      const { gainKrw, estimated: rateEstimated } = computeStockUnrealizedGainKrw(s, rates);
      const rateFallback = rateEstimated || partialRate; // 일부가 지금 환율이면 추정
            const gainPerShareKrw = gainKrw / s.quantity;
      // 선택 없음(체크박스 0개) 기준 초기값 — 실제 UI는 다른 선택 종목을 반영해 매 선택마다 다시 계산한다
      const rebuyQuantity = computeRebuyQuantity(gainPerShareKrw, s.quantity, baselineGainKrw);
      return {
        stockId: s.id, name: s.name, quantity: s.quantity,
        gainPerShareKrw, unrealizedGainKrw: gainKrw, estimated: rateFallback, rateFallback, rebuyQuantity,
      };
    })
    .sort((a, b) => a.unrealizedGainKrw - b.unrealizedGainKrw); // 손실(작을수록 음수 큼) 먼저, 이익은 뒤로

  return { baselineGainKrw, baselineEstimated, excludedCount: realized?.excludedCount ?? 0, remainingDeductionKrw, candidates };
}

export interface SelectedSaleInput {
  stockId: string;
  quantity: number; // ≤ 보유수량
}

export interface SelectedSaleSimulation {
  combinedGainKrw: number;
  taxKrw: number;
  baselineTaxKrw: number;
  savingsKrw: number;   // baselineTaxKrw - taxKrw (양수=절감, 음수=오히려 증가)
  estimated: boolean;
}

/**
 * 체크된 종목들을 지정 수량만큼 지금 매도한다고 가정한 합산 시뮬레이션(S-4.31).
 * 부분 수량은 종목 손익을 수량 비례로 선형 계산한다(참고용 추정치).
 */
export function simulateSelectedForeignSale(
  assetData: AssetData,
  selections: readonly SelectedSaleInput[],
  year: number,
  rates: { USD: number; JPY: number },
): SelectedSaleSimulation {
  const realized = computeForeignRealizedGain(assetData, year, rates);
  const baselineGainKrw = realized?.gainKrw ?? 0;
  let estimated = realized?.estimated ?? false;

  const groups = new Map(groupForeignStocksByTicker(assetData, rates).map((g) => [g.stock.id, g]));
  let selectedGainKrw = 0;
  for (const sel of selections) {
    const group = groups.get(sel.stockId);
    if (!group || sel.quantity <= 0) continue;
    const stock = group.stock;
    const { gainKrw, estimated: stockEstimated } = computeStockUnrealizedGainKrw(stock, rates);
    if (stockEstimated || group.partialRate) estimated = true;
    selectedGainKrw += (gainKrw / stock.quantity) * sel.quantity;
  }

  const combinedGainKrw = baselineGainKrw + selectedGainKrw;
  const baselineTaxKrw = computeForeignTax(baselineGainKrw).taxKrw;
  const taxKrw = computeForeignTax(combinedGainKrw).taxKrw;

  return { combinedGainKrw, taxKrw, baselineTaxKrw, savingsKrw: baselineTaxKrw - taxKrw, estimated };
}

// ─────────────────────────────────────────────
// 항목 조회
// ─────────────────────────────────────────────

export function getEventsForMonth(month: number): readonly TaxEvent[] {
  return TAX_EVENTS_BY_MONTH[month] ?? [];
}

export interface TaxEventMatch {
  event: TaxEvent;
  reasons: string[]; // 매칭 근거 문구 (예: ["상가·사무실 1건 보유"])
}

/** KST 기준 오늘 (YYYY-MM-DD) */
function todayKst(): string {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().split("T")[0];
}

/** 해외주식 연말 세금 시즌 여부 (KST 11/1~12/31). 시각 주입 가능 */
export function isForeignTaxSeason(today: string = todayKst()): boolean {
  const md = today.slice(5, 10);
  return md >= "11-01" && md <= "12-31";
}

/** KST 기준 이번 달 (YYYY-MM) */
function currentMonthKst(): string {
  return todayKst().slice(0, 7);
}

/**
 * dueLabel의 마지막 "M/D"를 마감일(YYYY-MM-DD)로 해석. 날짜가 없는 라벨("2월 급여"·"시행 예정")은 null(월 전체 유효)
 * 예: "~10/25" → 10-25, "12/1~12/15" → 12-15
 */
function dueEndDate(event: TaxEvent, year: string): string | null {
  const matches = [...event.dueLabel.matchAll(/(\d{1,2})\/(\d{1,2})/g)];
  const last = matches[matches.length - 1];
  if (!last) return null;
  return `${year}-${last[1].padStart(2, "0")}-${last[2].padStart(2, "0")}`;
}

/**
 * 표시용 마감일 보정 대상(#582 S2) — 신고·납부 기한만. 연금 납입(12/31 금융기관 기한)·기준일·급여 반영·간소화 자료·시행 예정은 제외.
 * 임박·정렬 판정(dueEndDate)은 법정 날짜 그대로 두고 화면·알림에 보이는 날짜만 보정한다.
 */
export const TAX_DUE_DISPLAY_IDS: ReadonlySet<string> = new Set([
  "vat-2h-final", "biz-status-report", "stock-major-2h-prelim", "corporate-tax", "vat-1h-prelim-notice",
  "income-tax-final", "capital-gains-final", "vat-1h-final", "property-tax-1st", "resident-tax-business",
  "stock-major-1h-prelim", "property-tax-2nd", "vat-2h-prelim-notice", "income-tax-interim", "comprehensive-property-tax",
]);

/**
 * 법정 마감일(YYYY-MM-DD)이 토·일·휴장일이면 다음 영업일. 한계: KR_HOLIDAYS는 법정 공휴일이 아니라 KRX 휴장일(제헌절 7/17·근로자의 날 5/1·연말 12/31 포함)이다 —
 * 2026~2030년 대상 15개 기한은 이 날짜와 겹치지 않아 결과가 맞고, 테스트로 고정한다. 휴장일 표가 없는 해(2031~)는 주말만 보정된다.
 */
export function adjustTaxDueDate(ymd: string): string {
  return forwardToBusinessDay(new Date(`${ymd}T00:00:00Z`)).toISOString().slice(0, 10);
}

/**
 * 표시용 마감 연도 — 일정 월이 오늘 월보다 앞이면 다음 해 일정이다(12월에 보이는 1월 부가세 신고 등). nearestTaxMessage의 해 넘김 규칙과 같다.
 * 홈 팁·상세 허브처럼 '다가오는 일정'을 보여 주는 곳이 쓴다. 세금 화면은 올해 달력 12개월을 그대로 보여 주므로 올해(today 연도)를 쓴다.
 */
export function taxDisplayYear(eventMonth: number, today: string): string {
  const y = Number(today.slice(0, 4));
  return String(eventMonth < Number(today.slice(5, 7)) ? y + 1 : y);
}

/** 표시용 마감 라벨 — 대상이면 라벨의 마지막 "M/D"만 보정한 날짜로 바꾼다("~2/28" → "~3/2", "12/1~12/15" → "12/1~12/16"). 대상이 아니거나 날짜가 없으면 원문 */
export function taxDueDisplay(event: Pick<TaxEvent, "id" | "dueLabel">, year: string | number): string {
  if (!TAX_DUE_DISPLAY_IDS.has(event.id)) return event.dueLabel;
  const matches = [...event.dueLabel.matchAll(/(\d{1,2})\/(\d{1,2})/g)];
  const last = matches[matches.length - 1];
  if (!last || last.index === undefined) return event.dueLabel;
  const adj = adjustTaxDueDate(`${year}-${last[1].padStart(2, "0")}-${last[2].padStart(2, "0")}`);
  return `${event.dueLabel.slice(0, last.index)}${Number(adj.slice(5, 7))}/${Number(adj.slice(8, 10))}${event.dueLabel.slice(last.index + last[0].length)}`;
}

/** 알림 본문용 — 항목 id의 해당 연도 보정 마감일(YYYY-MM-DD). 모르는 id·날짜 없는 라벨은 null */
export function taxDueDateById(id: string, year: string | number): string | null {
  const ev = TAX_EVENTS.find((e) => e.id === id);
  if (!ev) return null;
  const matches = [...ev.dueLabel.matchAll(/(\d{1,2})\/(\d{1,2})/g)];
  const last = matches[matches.length - 1];
  if (!last) return null;
  const ymd = `${year}-${last[1].padStart(2, "0")}-${last[2].padStart(2, "0")}`;
  return TAX_DUE_DISPLAY_IDS.has(id) ? adjustTaxDueDate(ymd) : ymd;
}

/**
 * 세금 화면 '이번 달' 정렬(4.92) — 마감일이 지난 항목을 아래로(안정 정렬, 다른 달은 그대로).
 * 판정은 getAssetDrivenHighlights와 같은 dueEndDate(마감일 없는 월 전체 일정은 지남 아님)
 */
export function sortPastDueLast<T extends TaxEvent>(events: readonly T[], month: number, today: string = todayKst()): T[] {
  if (month !== Number(today.slice(5, 7))) return [...events];
  const isPast = (e: T) => {
    const due = dueEndDate(e, today.slice(0, 4));
    return !!due && today > due;
  };
  return [...events.filter((e) => !isPast(e)), ...events.filter(isPast)];
}

/**
 * 홈 팁 "임박 세금"(#4.36) — 이번 달 일정이고 마감일이 오늘~오늘+6일(KST, 오늘 포함 7일 안)인지.
 * 마감일 없는 월 전체 일정·다음 달 일정·마감 지난 일정·판정 기준일(baseDate)은 false
 */
export function isImminentTaxMatch(match: TaxEventMatch, today: string = todayKst()): boolean {
  if (match.event.baseDate) return false; // 판정 기준일(대주주)은 마감이 아니라 결산 팁을 가리지 않는다(5.205)
  if (match.event.month !== Number(today.slice(5, 7))) return false;
  const due = dueEndDate(match.event, today.slice(0, 4));
  if (!due) return false;
  const days = Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  return days >= 0 && days <= 6;
}

/**
 * 홈 배너용 — 이번 달·다음 달 중 **내 자산에서 파생된** 일정만.
 * 전 국민 공통(common) 태그로만 걸리는 항목은 제외한다(자산과 무관하므로 홈에 띄우지 않는다).
 * 이번 달 일정이 항상 먼저(같은 달 안에서는 high 우선)이며, 이번 달 중 마감일이 지난 항목은 제외한다.
 */
export function getAssetDrivenHighlights(
  assetData: AssetData,
  today: string = todayKst(),
  limit = 3,
): TaxEventMatch[] {
  const tags = resolveTaxTags(assetData);
  const thisMonth = Number(today.slice(5, 7));
  const nextMonth = (thisMonth % 12) + 1;

  const collect = (month: number): TaxEventMatch[] =>
    getEventsForMonth(month)
      .map((event) => {
        // common을 제외한 교집합만 인정
        const matched = event.tags.filter((t) => t !== "common" && tags.has(t));
        return { event, reasons: matched.map((t) => tags.get(t) as string) };
      })
      .filter((m) => m.reasons.length > 0)
      // 이번 달 항목 중 마감일이 지난 것은 제외(다음 달 항목은 아직 도래 전)
      .filter((m) => {
        if (month !== thisMonth) return true;
        const due = dueEndDate(m.event, today.slice(0, 4));
        return !due || today <= due;
      });

  // 이번 달 우선 → 같은 달 안에서 high 우선
  const rank = (m: TaxEventMatch, month: number) =>
    (month === thisMonth ? 0 : 1) * 10 + (m.event.severity === "high" ? 0 : 1);

  return [
    ...collect(thisMonth).map((m) => ({ m, month: thisMonth })),
    ...collect(nextMonth).map((m) => ({ m, month: nextMonth })),
  ]
    .sort((a, b) => rank(a.m, a.month) - rank(b.m, b.month))
    .slice(0, limit)
    .map(({ m }) => m);
}

// ─────────────────────────────────────────────
// 홈 배너 닫기 상태 (월 단위 재노출)
// ─────────────────────────────────────────────
// backup-status.ts와 동일한 "단일 키 + 객체 값" 패턴. 기기 로컬 메타라 동기화 payload에 넣지 않는다.

interface TaxNoticeMeta {
  dismissedMonth?: string; // "YYYY-MM" (KST)
}

function readTaxNoticeMeta(): TaxNoticeMeta {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.taxNotice);
    return raw ? (JSON.parse(raw) as TaxNoticeMeta) : {};
  } catch {
    return {};
  }
}

/** 이번 달에 닫았는지 */
export function isTaxNoticeDismissed(): boolean {
  return readTaxNoticeMeta().dismissedMonth === currentMonthKst();
}

/** 이번 달 동안 미노출로 기록 — 달이 바뀌면 자동으로 다시 노출된다 */
export function markTaxNoticeDismissed(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEYS.taxNotice, JSON.stringify({ dismissedMonth: currentMonthKst() }));
  } catch { /* ignore */ }
}

/** 상세 허브 세금 행 보조줄(#4.89) — 내 자산 파생 일정 1건. 없으면 null(기본 문구). 홈 팁 닫기와 무관 */
export function taxEntryLine(assetData: AssetData, today: string = todayKst()): { dueLabel: string; title: string; imminent: boolean } | null {
  const m = getAssetDrivenHighlights(assetData, today, 1)[0];
  return m ? { dueLabel: taxDueDisplay(m.event, taxDisplayYear(m.event.month, today)), title: m.event.title, imminent: isImminentTaxMatch(m, today) } : null;
}

/** 시즌 시뮬 진입 시 보조줄용 — 내 자산 파생 일정 중 임박(0~6일, 판정 기준일 제외)한 첫 건. 없으면 null(5.211) */
export function taxEntryImminentLine(assetData: AssetData, today: string = todayKst()): { dueLabel: string; title: string } | null {
  const m = getAssetDrivenHighlights(assetData, today, 10).find((x) => isImminentTaxMatch(x, today));
  return m ? { dueLabel: taxDueDisplay(m.event, taxDisplayYear(m.event.month, today)), title: m.event.title } : null;
}

export type TaxEntryTarget = "simulator" | "schedule";

/**
 * 상세 허브 세금 행 진입 규칙(#436 진입 A, 5.211 개정) — 제목이 곧 도착지.
 * 시즌(11/1~12/31)이고 시뮬 후보가 1건 이상이면 시뮬레이션(임박 일정이 있어도 시뮬, 일정은 보조줄 안내) / 그 밖은 일정.
 */
export function taxEntryTarget(assetData: AssetData, today: string = todayKst()): TaxEntryTarget {
  if (!isForeignTaxSeason(today)) return "schedule";
  return assetData.stocks.some(isTaxSimCandidate) ? "simulator" : "schedule";
}

// 테스트·뷰에서 공용으로 쓰는 날짜 헬퍼
export { todayKst, currentMonthKst };
