// 보유 현황 맞추기(#91) — 적용(순수). 거래 배열은 건드리지 않고 stocks만 새로 만든다(거래·대출 정리·재지정은 transfer.ts planResyncSave).
// 연결 항목은 기존 객체에서 수량·평단(화면 실값)·증권사 채움만 바꾸고 id·매수일·매입 환율·메모·비활성 필드를 승계한다(S4·S5).
// #139: 매칭에 실패해 '추가'가 된 행이 이번에 지우는 같은 종목(티커·시장 같음)을 이어받는다 — 새 id·오늘 매수일로
// 다시 만들면 거래 기록(stockId)이 끊기고 매수일 이전 배당이 빠졌다. 정말 새 종목의 매수일은 올해 1월 1일(대표 결정 11-10).
import type { Stock } from "@/types/asset";
import { evaluateLink, type DiffResult, type DiffRow, type LinkChange } from "./diff";
import { sameBroker, tickerKey } from "./match";
import type { ResyncOptions } from "./types";
import { checkedTransfers } from "./transfer";

export interface ResyncSelection {
  /** 확인 필요 행 중 `이 항목도 맞추기`를 체크한 rowId */
  include: Set<string>;
  /** 삭제할 기존 항목 id (기본값은 defaultRemoveIds, 유지 묶음에서 체크하면 추가) */
  remove: Set<string>;
  /** 후보가 여럿인 행에서 고른 기존 항목 id */
  pick: Record<string, string>;
  /** 확인 필요 칸에서 사용자가 입력한 수량 */
  qty: Record<string, number>;
  /** 티커 미인식 신규 행의 입력 티커 */
  ticker: Record<string, string>;
  /** 두 장이 평단을 다르게 읽은 행에서 사용자가 고른 평단(rowId → 값, 5.257). 없으면 그 행은 적용하지 않는다 */
  avgPick?: Record<string, number>;
  /** 두 장이 매입환율을 다르게 읽은 행에서 사용자가 고른 환율(rowId → 값, 5.257) */
  fxPick?: Record<string, number>;
  /** 신규 해외 종목 매입 환율(없으면 오늘 환율) */
  fx?: number;
  /** 행별 매입 환율(5.208, 메모리 전용). 새 행은 일괄(fx)보다 우선, 기존 해외 행은 이 값이 있고 저장값과 다를 때만 환율을 바꾼다 */
  fxRow?: Record<string, number>;
  /** 새 종목 매수일 일괄 입력(#146, 메모리 상태). 없으면 올해 1월 1일 */
  purchaseDate?: string;
  /** 증권사 이관 카드(#310)에서 '옮김'으로 체크한 옛 종목(A) id. 없거나 비면 v5.152와 같다 */
  transfer?: Set<string>;
}

/** otherType 행의 후보 선택에서 '새 항목으로 추가'를 고른 값(고른 유형으로 새로 추가, 기존 다른 유형 항목은 그대로) */
export const PICK_NEW = "__new__";

export type RowAction =
  | { type: "skip" }
  | { type: "same"; stock: Stock }
  | { type: "change"; stock: Stock; change: LinkChange; fx?: number }
  | { type: "add"; qty: number; ticker: string; avg?: number; fx?: number };

/** 기존 해외 행에 사용자가 넣은 행별 매입 환율(>0, 저장값과 다를 때만). 아니면 undefined */
function fxEdit(rowId: string, stock: Stock, sel: ResyncSelection): number | undefined {
  const v = sel.fxRow?.[rowId];
  return v !== undefined && v > 0 && stock.category === "foreign" && v !== stock.purchaseExchangeRate ? v : undefined;
}

/** 행 1개를 선택 상태에 맞춰 최종 동작으로 푼다. 확인 필요 행은 포함 체크 + 필요한 입력이 있어야만 적용된다 */
export function resolveRow(row: DiffRow, sel: ResyncSelection): RowAction {
  const item = row.item;
  if (!item || row.status === "remove") return { type: "skip" };
  const avgPick = sel.avgPick?.[row.rowId] ?? 0;
  const fxPick = sel.fxPick?.[row.rowId] ?? 0;

  if (row.status === "needs") {
    if (!sel.include.has(row.rowId)) return { type: "skip" };
    if (row.reasons.includes("brokerUnconfirmed")) return { type: "skip" };
    // 두 장이 다르게 읽은 평단·환율은 사용자가 고를 때까지 적용하지 않는다(조용히 덮지 않는다, 5.257)
    if (row.reasons.includes("avgConflict") && !(avgPick > 0)) return { type: "skip" };
    if (row.reasons.includes("fxConflict") && !(fxPick > 0)) return { type: "skip" };
  }
  const qtyInput = sel.qty[row.rowId];
  const needQty = row.status === "needs" && row.reasons.includes("quantityMissing");

  let stock = row.stock;
  if (row.reasons.includes("ambiguous")) {
    if (row.reasons.includes("otherType") && sel.pick[row.rowId] === PICK_NEW) {
      const t = item.ticker.trim();
      if (!t || (needQty && !(qtyInput > 0))) return { type: "skip" };
      return { type: "add", qty: (sel.qty[row.rowId] > 0 ? sel.qty[row.rowId] : undefined) ?? item.quantity, ticker: t, ...(avgPick > 0 ? { avg: avgPick } : {}), ...(fxPick > 0 ? { fx: fxPick } : {}) };
    }
    stock = row.candidates?.find((c) => c.id === sel.pick[row.rowId]);
    if (!stock) return { type: "skip" };
  }
  const qtyOverride = sel.qty[row.rowId] > 0 ? sel.qty[row.rowId] : undefined;

  if (stock) {
    // 후보를 골라 기존 항목에 연결하면 수량 미인식은 기존 수량 유지(수량 입력 불필요)
    const change = evaluateLink(item, stock, row.status === "needs" ? qtyOverride : undefined, { avg: avgPick || undefined, fx: fxPick || undefined });
    const fx = fxEdit(row.rowId, stock, sel);
    return change.qty || change.avg || change.fx || change.brokerFill || fx ? { type: "change", stock, change, ...(fx ? { fx } : {}) } : { type: "same", stock };
  }
  if (needQty && !(qtyInput > 0)) return { type: "skip" };
  const ticker = (row.reasons.includes("tickerMissing") ? sel.ticker[row.rowId] : item.ticker)?.trim() ?? "";
  if (!ticker) return { type: "skip" };
  return { type: "add", qty: (row.status === "needs" ? qtyOverride : undefined) ?? item.quantity, ticker, ...(avgPick > 0 ? { avg: avgPick } : {}), ...(fxPick > 0 ? { fx: fxPick } : {}) };
}

export interface ResyncCounts {
  add: number;
  change: number;
  remove: number;
  same: number;
  /** 맞추지 않고 그대로 두는 확인 필요 */
  needs: number;
}

/** 미리보기 요약 1줄 건수. 변경 0(add+change+remove=0)이면 적용 버튼 비활성 */
export function summarize(diff: DiffResult, sel: ResyncSelection, existing?: Stock[]): ResyncCounts {
  const c: ResyncCounts = { add: 0, change: 0, remove: 0, same: 0, needs: 0 };
  // 같은 종목 이어받기(#144): 적용 결과는 '변경 1'이므로 '추가+삭제'가 아니라 변경으로 센다
  const inherits = inheritedPreds(diff, sel, existing);
  for (const row of diff.rows) {
    const a = resolveRow(row, sel);
    if (a.type === "add" && inherits.has(row.rowId)) c.change += 1;
    else if (a.type === "add") c.add += 1;
    else if (a.type === "change") c.change += 1;
    else if (a.type === "same") c.same += 1;
    else if (row.status === "needs") c.needs += 1;
  }
  // 이관 체크(#310): 체크 1건 = 변경 1(삭제로 세지 않음). 이어받기 쪽은 위에서 추가 행이 이미 변경으로 세졌다
  const transfers = checkedTransfers(diff, sel);
  c.change += transfers.filter((t) => t.path === "merge").length;
  const notRemoved = new Set([...[...inherits.values()].map((s) => s.id), ...transfers.map((t) => t.from.id)]);
  c.remove = [...removableIds(diff, sel)].filter((id) => !notRemoved.has(id)).length;
  return c;
}

/** 실제로 지울 id: 삭제 후보·유지 묶음에 있는 것만 인정하고, 이번에 연결·갱신된 항목은 지우지 않는다 */
export function removableIds(diff: DiffResult, sel: ResyncSelection): Set<string> {
  const allowed = new Set([...diff.removes.map((r) => r.stock.id), ...diff.kept.map((s) => s.id)]);
  return new Set([...sel.remove].filter((id) => allowed.has(id)));
}

export const changeCount = (counts: ResyncCounts) => counts.add + counts.change + counts.remove;

/** 적용된 이관 1건(#310). inherit는 toId = fromId(거래 재작성 0), merge는 toId = B.id(거래·대출 연결 A→B) */
export interface AppliedTransfer {
  fromId: string;
  toId: string;
  path: "inherit" | "merge";
}

export interface ApplyResult {
  stocks: Stock[];
  counts: ResyncCounts;
  addedIds: string[];
  transfers: AppliedTransfer[];
}

/** 맞추기로 새로 추가되는 종목의 매수일 기본값 = 그해 1월 1일(today는 KST YYYY-MM-DD). 올해 배당이 빠지지 않게 하고 상세에서 고칠 수 있다(#139) */
export const resyncNewPurchaseDate = (today: string): string => `${today.slice(0, 4)}-01-01`;

/**
 * 결산 예측 구간(시작 스냅샷에 원가 없음)의 신규 투입 추정일(#139 qa D1).
 * 맞추기로 새로 만든 항목(id `stock_import_<ms>_N`/`crypto_import_<ms>_N`)이 매수일 기본값(만든 해 1월 1일)을 그대로 갖고 있으면
 * 실제로 자산에 들어온 날 = 만든 날(KST)로 본다 — 1월 1일을 쓰면 지난 1월 결산에 없던 매수가 소급되고 이번 달 매수가 시세로 읽힌다.
 * 직접 등록 신규 종목(id `stock_<ms>`, #142 4.75: 기본값 올해 1월 1일)도 같은 원칙. 그 밖(사용자가 매수일을 고친 항목·이어받은 기존 항목)은 purchaseDate 그대로. 상세 매수일·배당은 이 함수를 쓰지 않는다.
 */
export function resyncInflowDate(s: { id: string; purchaseDate: string }): string {
  // 직접 등록 id는 `stock_<ms>`로 끝이 고정 — 종목 나누기 새 행(`stock_<ms>_<N>`, 기준 종목 매수일 복사)은 제외(#142 qa D2)
  const m = /^(?:(?:stock|crypto)_import_(\d{10,})(?:_|$)|stock_(\d{10,})$)/.exec(s.id);
  if (!m) return s.purchaseDate;
  const created = new Date(Number(m[1] ?? m[2]) + 9 * 3600 * 1000).toISOString().slice(0, 10);
  return s.purchaseDate === resyncNewPurchaseDate(created) && s.purchaseDate < created ? created : s.purchaseDate;
}

const isForeignMarket = (c: Stock["category"]) => c === "foreign";

/**
 * 추가 행이 이어받을 기존 항목 — 이번에 지우는 항목 중 티커·시장(해외/국내 계열)이 같은 것.
 * 고르는 순서: 증권사 같음 → 계좌(category) 같음 → 매수일 이른 것 → 기존 순서. 이미 이어받은 항목은 제외
 */
function pickPredecessor(item: NonNullable<DiffRow["item"]>, ticker: string, pool: Stock[], taken: Set<string>): Stock | undefined {
  const tk = tickerKey(ticker);
  if (!tk) return undefined;
  const cands = pool.filter(
    (e) => !taken.has(e.id) && e.category !== "unlisted" && tickerKey(e.ticker) === tk && isForeignMarket(e.category) === isForeignMarket(item.category),
  );
  const rank = (e: Stock) => (item.broker && sameBroker(e.broker, item.broker) ? 0 : 2) + (e.category === item.category ? 0 : 1);
  return cands
    .map((e, i) => ({ e, i }))
    .sort((a, b) => rank(a.e) - rank(b.e) || (a.e.purchaseDate || "9999").localeCompare(b.e.purchaseDate || "9999") || a.i - b.i)[0]?.e;
}

/**
 * 추가 행 rowId → 이어받는 기존 항목. applyResync와 summarize·미리보기가 같은 판정을 쓴다.
 * existing이 없으면 diff의 삭제 후보·유지 묶음 순서로 대신한다(동률 순서만 다를 수 있어 적용 쪽은 existing을 넘긴다)
 */
export function inheritedPreds(diff: DiffResult, sel: ResyncSelection, existing?: Stock[]): Map<string, Stock> {
  const out = new Map<string, Stock>();
  const ids = removableIds(diff, sel);
  for (const row of diff.rows) {
    const a = resolveRow(row, sel);
    if (a.type === "change") ids.delete(a.stock.id);
  }
  const pool = existing ?? [...diff.removes.map((r) => r.stock), ...diff.kept];
  const removing = pool.filter((e) => ids.has(e.id));
  const taken = new Set<string>();
  // 이관 카드로 체크한 쌍(#310)은 순위로 고르지 않고 A로 고정한다 — 다른 장에서 같은 티커를 함께 지워도 엉뚱한 종목을 잇지 않게
  for (const t of checkedTransfers(diff, sel)) {
    taken.add(t.from.id);
    const r = diff.rows.find((x) => x.rowId === t.rowId);
    if (t.path === "inherit" && r && resolveRow(r, sel).type === "add") out.set(t.rowId, t.from);
  }
  for (const row of diff.rows) {
    if (out.has(row.rowId)) continue;
    const a = resolveRow(row, sel);
    if (a.type !== "add") continue;
    const pred = pickPredecessor(row.item!, a.ticker, removing, taken);
    if (!pred) continue;
    taken.add(pred.id);
    out.set(row.rowId, pred);
  }
  return out;
}

/**
 * 이번 적용으로 거래 기록이 정리되는 종목이 있는가(#310 미리보기 고지). 실제로 지워지는 id(이어받기·이관 A 제외) 중
 * planDeleteStocks가 거래를 남기는 평가액 0(수량·시세 0, 상장폐지)이 아닌 것이 1개 이상
 */
export function clearsTradeRecords(existing: Stock[], diff: DiffResult, sel: ResyncSelection): boolean {
  const ids = removableIds(diff, sel);
  for (const s of inheritedPreds(diff, sel, existing).values()) ids.delete(s.id);
  for (const t of checkedTransfers(diff, sel)) ids.delete(t.from.id);
  return existing.some((s) => ids.has(s.id) && s.inactiveStatus !== "delisted" && s.quantity * s.currentPrice > 0);
}

/** 삭제 후보·유지 묶음 행의 상태 라벨. 체크됐지만 같은 종목 이어받기로 쓰이면 지워지지 않으므로 '변경'(#144) */
export function removeRowLabel(checked: boolean, inherited: boolean): "삭제" | "변경" | "유지" {
  return !checked ? "유지" : inherited ? "변경" : "삭제";
}

export function applyResync(
  existing: Stock[],
  diff: DiffResult,
  sel: ResyncSelection,
  opts: ResyncOptions & { now: number },
): ApplyResult {
  const updated = new Map<string, Stock>();
  const added: Stock[] = [];
  const adds: { a: Extract<RowAction, { type: "add" }>; item: NonNullable<DiffRow["item"]>; rowId: string }[] = [];

  diff.rows.forEach((row) => {
    const a = resolveRow(row, sel);
    const item = row.item!;
    if (a.type === "change") {
      const next: Stock = { ...a.stock };
      if (a.change.qty) next.quantity = a.change.qty.after;
      if (a.change.avg) next.averagePrice = a.change.avg.after;
      if (a.change.brokerFill) next.broker = a.change.brokerFill.to;
      // 매입환율: 사용자가 행별로 입력한 값 > 화면에서 읽은 값(5.257)
      const fxNext = a.fx ?? a.change.fx?.after;
      if (fxNext) next.purchaseExchangeRate = fxNext;
      // 수량을 덮어쓸 때만 출처·맞춘 날 갱신. 평단·증권사만 바뀌면 둘 다 그대로(R3: 과거 배당 지급 수량 보존)
      if (a.change.qty) {
        next.positionSource = "manual";
        next.positionEffectiveDate = opts.today;
      }
      updated.set(a.stock.id, next);
    } else if (a.type === "add") {
      adds.push({ a, item, rowId: row.rowId });
    }
  });

  const removeIds = removableIds(diff, sel);
  for (const id of updated.keys()) removeIds.delete(id);
  const inherits = inheritedPreds(diff, sel, existing);
  const transfers: AppliedTransfer[] = [];

  // 이관 합치기(#310): A를 지우고 B가 남는다. 수량·평단은 화면 값(위 change), 매수일만 둘 중 이른 날
  for (const t of checkedTransfers(diff, sel)) {
    if (t.path === "inherit") {
      // 이어받기: 아래 추가 행 처리에서 A가 id·매수일을 승계하고 증권사·계좌만 화면 값으로 바뀐다(거래 재작성 0)
      if (inherits.get(t.rowId)?.id === t.from.id) transfers.push({ fromId: t.from.id, toId: t.from.id, path: "inherit" });
      continue;
    }
    if (!t.to || t.to.id === t.from.id) continue;
    removeIds.add(t.from.id);
    const b = updated.get(t.to.id) ?? t.to;
    const pd = earlierDate(t.from.purchaseDate, b.purchaseDate);
    if (pd !== b.purchaseDate) updated.set(b.id, { ...b, purchaseDate: pd });
    transfers.push({ fromId: t.from.id, toId: t.to.id, path: "merge" });
  }

  adds.forEach(({ a, item, rowId }) => {
    // 같은 종목을 지우고 다시 추가하는 경우 → 기존 기록 승계(id·매수일·매입 환율·메모·비활성 필드), 수량·평단·증권사·계좌만 화면 값
    const pred = inherits.get(rowId);
    if (pred) {
      removeIds.delete(pred.id);
      const change = evaluateLink(item, pred, item.quantityMissing && !(a.qty > 0 && a.qty !== item.quantity) ? undefined : a.qty, { avg: a.avg, fx: a.fx });
      const next: Stock = { ...pred, category: item.category };
      // 수량이 바뀔 때만 출처·맞춘 날 갱신(R3). 수량 같으면 승계 값 유지
      if (change.qty) {
        next.quantity = change.qty.after;
        next.positionSource = "manual";
        next.positionEffectiveDate = opts.today;
      }
      if (change.avg) next.averagePrice = change.avg.after;
      if (item.broker) next.broker = item.broker;
      const rowFx = sel.fxRow?.[rowId];
      if (rowFx !== undefined && rowFx > 0 && pred.category === "foreign") next.purchaseExchangeRate = rowFx;
      else if (change.fx) next.purchaseExchangeRate = change.fx.after;
      updated.set(pred.id, next);
      return;
    }
    const foreign = item.category === "foreign";
    // 새 해외 행 환율: 행별 입력 > (USD) 일괄 칸 > 오늘 환율. JPY는 100엔당 원화, 일괄 USD 값을 쓰지 않는다(5.208)
    const rowFx = sel.fxRow?.[rowId];
    // 화면에서 읽은 매입환율(고른 값 포함)은 USD 새 종목에만 쓴다 — 행별 입력 다음 우선(5.257)
    const readFx = item.currency === "JPY" ? 0 : a.fx ?? item.purchaseFx;
    const rate =
      rowFx !== undefined && rowFx > 0 ? rowFx : item.currency === "JPY" ? opts.jpyRate : readFx > 0 ? readFx : sel.fx && sel.fx > 0 ? sel.fx : opts.usdRate;
    // 평단을 못 읽은 새 종목은 현재가를 평단으로 둔다(저장 값이 0이 되지 않게, 서버가 역산하지 않는 5.257 이후에도 이전 등록과 같은 값)
    const avgNew = a.avg ?? (item.averagePrice > 0 ? item.averagePrice : item.currentPrice);
    const s: Stock = {
      id: `stock_import_${opts.now}_${added.length}`,
      category: item.category,
      name: item.name,
      ticker: a.ticker,
      quantity: a.qty,
      averagePrice: avgNew,
      currentPrice: item.currentPrice > 0 ? item.currentPrice : avgNew,
      currency: item.currency,
      purchaseDate: sel.purchaseDate || resyncNewPurchaseDate(opts.today),
      description: "",
      ...(item.broker ? { broker: item.broker } : {}),
      ...(foreign && rate ? { purchaseExchangeRate: rate } : {}),
      positionSource: "manual",
      positionEffectiveDate: opts.today,
    };
    added.push(s);
  });

  const stocks = [...existing.filter((e) => !removeIds.has(e.id)).map((e) => updated.get(e.id) ?? e), ...added];
  return { stocks, counts: summarize(diff, sel, existing), addedIds: added.map((s) => s.id), transfers };
}

/** 두 매수일 중 이른 날(빈 값은 무시) */
function earlierDate(a: string | undefined, b: string | undefined): string {
  if (!a) return b ?? "";
  if (!b) return a;
  return a < b ? a : b;
}
