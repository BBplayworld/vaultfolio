// 보유 현황 맞추기(#91) — 추가·변경·삭제·그대로·확인 필요 분류와 삭제 범위(S1)·삭제 기본 해제(S2). 순수 함수.
// 범위 = 확정된 장에 나온 (증권사 × Stock.category) 조합. 비상장(unlisted)은 범위 밖이라 항상 유지 묶음이다.
import type { Stock } from "@/types/asset";
import { isUnassignedBroker, matchExisting, matchHolder, sameBroker, tickerKey, type LinkKind } from "./match";
import { sameFx, sameQty } from "./merge";
import { isSoldOutQty } from "../sold-out";
import { isSuspectAverage, isSuspectQuantity } from "../value-sanity";
import type { MergedItem, ResolvedScreen } from "./types";

export type RowStatus = "add" | "change" | "remove" | "same" | "needs";
export type NeedsReason =
  | "qtyDecrease" // ②③ 연결인데 수량이 줄었다(S3)
  | "ambiguous" // 후보 2건 이상(④)
  | "otherType" // 고른 유형엔 없고 같은 증권사의 다른 유형(IRP 등)에만 같은 티커가 있다 — 후보 선택 + 새로 추가(5.101)
  | "multiAccount" // ambiguous 중 후보가 같은 증권사·같은 유형(DC·IRP 등 계좌만 다름) — 문구 구분용
  | "qtyConflict" // 두 장 수량이 다르다(K1)
  | "brokerUnconfirmed" // 증권사 미확정 장
  | "quantityMissing" // 수량 미인식(서버 플래그) — 연결 항목은 수량 유지로 통과, 새 항목에만 걸린다(5.257)
  | "avgSuspect" // 읽은 평단이 기존 평단·현재 시세와 10배 이상 차이(총액 오독 의심) — 값 확인(5.257)
  | "qtySuspect" // 읽은 수량이 기존 수량과 10배 이상 차이(총액 오독 의심) — 값 확인(5.257)
  | "avgConflict" // 두 장이 평단을 다르게 읽었다(5.257)
  | "fxConflict" // 두 장이 매입환율을 다르게 읽었다(5.257)
  | "tickerMissing"; // 티커 미인식 신규

/** 평단: 화면 실값은 이 비율을 넘어야 변경, 역산값은 이 비율을 넘을 때만 '기존 값 유지' 표시 */
export const AVG_REAL_TOLERANCE = 0.001;
export const AVG_ESTIMATED_NOTE_TOLERANCE = 0.01;

export interface LinkChange {
  qty: { before: number; after: number } | null;
  avg: { before: number; after: number } | null;
  /** 매입환율(원/달러). 화면에서 읽은 값이 저장값과 다를 때(5.257) */
  fx: { before: number | undefined; after: number } | null;
  /** 화면에서 수량을 못 읽어 기존 수량을 유지한다(사용자 입력이 없을 때) */
  qtyKept: boolean;
  /** 화면에서 평단을 못 읽어 기존 평단을 유지한다 */
  avgUnread: boolean;
  /** 역산 평단이 기존과 1% 넘게 달라 기존 값을 유지했다 */
  avgKept: boolean;
  brokerFill: { from: string | undefined; to: string } | null;
  qtyDecrease: boolean;
}

export interface DiffRow {
  rowId: string;
  status: RowStatus;
  reasons: NeedsReason[];
  item?: MergedItem;
  /** 연결된(또는 삭제 후보인) 기존 항목 */
  stock?: Stock;
  candidates?: Stock[];
  linkedBy?: LinkKind;
  change?: LinkChange;
  scopeKey?: string;
}

export interface ScopeInfo {
  key: string;
  broker: string;
  category: Stock["category"];
  existingCount: number;
  removeCount: number;
  /** 삭제 후보가 기존 종목의 절반 이상 — 이 조합만 기본 체크 해제 */
  half: boolean;
}

export interface RemoveRow extends DiffRow {
  status: "remove";
  stock: Stock;
  /** 기본 삭제 체크 여부 */
  defaultChecked: boolean;
  /** 기본 해제 사유 */
  offReason?: "incomplete" | "half" | "inactive" | "soldOut";
}

export interface DiffResult {
  /** 화면에 있는 종목 행(추가·변경·그대로·확인 필요) — 병합 순서 */
  rows: DiffRow[];
  /** `○○ 화면에 없는 종목` 삭제 후보 */
  removes: RemoveRow[];
  /** 유지 묶음(스크린샷에 없는 증권사·계좌·증권사 미지정·비상장). 기본은 유지 */
  kept: Stock[];
  scopes: ScopeInfo[];
  /** 실패·잘림·한도 미인식 장 또는 증권사 미확정 장이 있다(모든 범위 기본 해제) */
  incomplete: boolean;
}

const scopeKeyOf = (broker: string, category: Stock["category"]) => `${broker.replace(/\s/g, "")}|${category}`;

/** 사용자가 충돌 후보 중에서 고른 값(5.257) */
export interface LinkPick {
  avg?: number;
  fx?: number;
}

/**
 * 연결된 기존 항목과 화면 값을 비교한다(수량·평단·매입환율·증권사 채움). 화면에서 인식된 항목만 바꾸고 인식 못 한 항목은 기존 값을 둔다(5.257).
 * qtyOverride는 확인 필요 칸에서 사용자가 정한 수량, pick은 두 장이 다르게 읽은 평단·환율 중 사용자가 고른 값
 */
export function evaluateLink(item: MergedItem, stock: Stock, qtyOverride?: number, pick?: LinkPick): LinkChange {
  const useQty = qtyOverride ?? (item.quantityMissing ? undefined : item.quantity);
  const qty = useQty !== undefined && !sameQty(useQty, stock.quantity) ? { before: stock.quantity, after: useQty } : null;
  let avg: LinkChange["avg"] = null;
  let avgKept = false;
  const avgVal = pick?.avg ?? (item.averagePriceEstimated ? 0 : item.averagePrice);
  if (avgVal > 0 && stock.averagePrice > 0) {
    const rel = Math.abs(avgVal - stock.averagePrice) / stock.averagePrice;
    if (rel > AVG_REAL_TOLERANCE) avg = { before: stock.averagePrice, after: avgVal };
  } else if (avgVal > 0) {
    avg = { before: stock.averagePrice, after: avgVal };
  } else if (item.averagePrice > 0 && stock.averagePrice > 0) {
    // 평단을 화면에서 못 읽어 역산한 값: 기존과 1% 넘게 다르면 '기존 값 유지' 표시만
    if (Math.abs(item.averagePrice - stock.averagePrice) / stock.averagePrice > AVG_ESTIMATED_NOTE_TOLERANCE) avgKept = true;
  }
  // 매입환율: 해외(원/달러) 항목에만. 엔 종목은 단위가 달라 건드리지 않는다
  const fxVal = pick?.fx ?? item.purchaseFx;
  const fx: LinkChange["fx"] =
    fxVal > 0 && stock.category === "foreign" && stock.currency !== "JPY" && !sameFx(fxVal, stock.purchaseExchangeRate)
      ? { before: stock.purchaseExchangeRate, after: fxVal }
      : null;
  const brokerFill = item.broker && isUnassignedBroker(stock.broker) ? { from: stock.broker || undefined, to: item.broker } : null;
  return {
    qty,
    avg,
    fx,
    qtyKept: item.quantityMissing && qtyOverride === undefined,
    avgUnread: avgVal <= 0,
    avgKept,
    brokerFill,
    qtyDecrease: !!qty && qty.after < qty.before,
  };
}

export function computeDiff(existing: Stock[], items: MergedItem[], screens: ResolvedScreen[]): DiffResult {
  const incomplete = screens.some((s) => s.status !== "ok" || s.broker === undefined);
  const used = new Set<string>();
  const rows: DiffRow[] = [];
  const touchedScopes = new Map<string, { broker: string; category: Stock["category"] }>();
  const protectedIds = new Set<string>();

  const sameKeyRows = (it: MergedItem) =>
    items.filter(
      (o) =>
        o.broker !== undefined &&
        it.broker !== undefined &&
        o.category === it.category &&
        sameBroker(o.broker, it.broker) &&
        (tickerKey(o.ticker) ? tickerKey(o.ticker) === tickerKey(it.ticker) : !tickerKey(it.ticker) && o.name === it.name),
    ).length;

  for (const item of items) {
    const rowId = `i${item.seq}`;
    // 증권사를 못 정한 항목은 기존 보유 종목 1건과만 일치할 때 연결한다(같은 종목이 여러 곳이면 기존처럼 증권사를 묻는다, 5.257)
    const m =
      item.broker === undefined
        ? matchHolder({ ticker: item.ticker, name: item.name, category: item.category }, existing, used)
        : matchExisting(
            { ticker: item.ticker, name: item.name, category: item.category, broker: item.broker },
            existing,
            used,
            Math.max(1, sameKeyRows(item)),
          );
    if (item.broker === undefined && m.kind !== "linked") {
      rows.push({ rowId, status: "needs", reasons: ["brokerUnconfirmed"], item });
      continue;
    }
    const reasons: NeedsReason[] = [];
    // 수량 미인식은 기존 항목에 연결되면 수량 유지로 통과한다. 새로 추가하거나 후보를 골라야 하는 행에서만 입력을 받는다
    if (item.quantityMissing && m.kind !== "linked") reasons.push("quantityMissing");
    if (item.quantityCandidates) reasons.push("qtyConflict");
    if (item.averageCandidates) reasons.push("avgConflict");
    if (item.fxCandidates) reasons.push("fxConflict");
    // 값 확인(5.257): 읽은 평단·수량이 기존 값·현재 시세와 비정상 배수면 자동 반영하지 않고 확인 필요로 둔다
    const avgRead = item.averagePriceEstimated ? 0 : item.averagePrice;
    const linkedStock = m.kind === "linked" ? m.stock : undefined;
    if (avgRead > 0 && isSuspectAverage(avgRead, linkedStock ? [linkedStock.averagePrice, linkedStock.currentPrice] : m.kind === "none" ? [item.currentPrice] : [])) reasons.push("avgSuspect");
    if (linkedStock && !item.quantityMissing && isSuspectQuantity(item.quantity, linkedStock.quantity)) reasons.push("qtySuspect");
    const scope = (category: Stock["category"]) => {
      if (item.broker !== undefined) touchedScopes.set(scopeKeyOf(item.broker, category), { broker: item.broker, category });
    };

    if (m.kind === "ambiguous") {
      m.candidates.forEach((c) => protectedIds.add(c.id));
      scope(item.category);
      // 후보 전부 같은 증권사·같은 계좌 유형이면 계좌만 다른 경우(저장 데이터로는 구분 불가)
      const inType = m.candidates.filter((c) => c.category === item.category);
      const multiAccount = !m.crossType && inType.length > 1 && inType.every((c) => sameBroker(c.broker, inType[0].broker));
      rows.push({ rowId, status: "needs", reasons: ["ambiguous", ...(m.crossType ? ["otherType" as const] : []), ...(multiAccount ? ["multiAccount" as const] : []), ...reasons], item, candidates: m.candidates });
      continue;
    }
    if (m.kind === "linked") {
      used.add(m.stock.id);
      protectedIds.add(m.stock.id);
      scope(item.category);
      scope(m.stock.category);
      const change = evaluateLink(item, m.stock);
      if ((m.linkedBy === "unassigned" || m.linkedBy === "name" || m.linkedBy === "holder") && change.qtyDecrease) reasons.push("qtyDecrease");
      const changed = !!(change.qty || change.avg || change.fx || change.brokerFill);
      rows.push({
        rowId,
        status: reasons.length > 0 ? "needs" : changed ? "change" : "same",
        reasons,
        item,
        stock: m.stock,
        linkedBy: m.linkedBy,
        change,
      });
      continue;
    }
    scope(item.category);
    if (!tickerKey(item.ticker)) reasons.push("tickerMissing");
    rows.push({ rowId, status: reasons.length > 0 ? "needs" : "add", reasons, item });
  }

  // 삭제 범위: 확정된 장에 나온 조합 안에서 어느 장에도 없는 기존 항목
  const scopes: ScopeInfo[] = [...touchedScopes.entries()].map(([key, s]) => {
    const inScope = existing.filter((e) => e.category === s.category && e.category !== "unlisted" && sameBroker(e.broker, s.broker));
    const removeCount = inScope.filter((e) => !protectedIds.has(e.id)).length;
    return { key, broker: s.broker, category: s.category, existingCount: inScope.length, removeCount, half: removeCount * 2 >= inScope.length };
  });

  const removes: RemoveRow[] = [];
  const kept: Stock[] = [];
  for (const e of existing) {
    if (protectedIds.has(e.id)) continue;
    const scope = e.category === "unlisted" ? undefined : scopes.find((s) => s.category === e.category && sameBroker(e.broker, s.broker));
    if (!scope) {
      kept.push(e);
      continue;
    }
    const offReason: RemoveRow["offReason"] = incomplete ? "incomplete" : scope.half ? "half" : e.inactiveStatus ? "inactive" : isSoldOutQty(e.quantity) ? "soldOut" : undefined;
    removes.push({
      rowId: `rm:${e.id}`,
      status: "remove",
      reasons: [],
      stock: e,
      scopeKey: scope.key,
      defaultChecked: !offReason,
      offReason,
    });
  }

  return { rows, removes, kept, scopes, incomplete };
}

/** 기본 삭제 체크 id (S2 반영). 유지 묶음은 기본 비어 있다 */
export const defaultRemoveIds = (diff: DiffResult): Set<string> => new Set(diff.removes.filter((r) => r.defaultChecked).map((r) => r.stock.id));
