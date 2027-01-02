// 구성 첨부 어댑터(5.280, spec 3절) — 기기 안에서 내 주식 데이터 → 금액 없는 구간값(`Attach`). 자산 데이터를 읽는 유일한 이야기 모듈이며 네트워크 import 0.
// 전송 모듈(client·request·service)은 이 모듈을 import하지 않고 `Attach` 타입 값만 받는다. 원래 비율은 이 함수 안에서만 쓰이고 반환값에 없다.
import { buildStockGroupHead, groupStocksByRowTicker } from "@/lib/finance/stock-page";
import type { Stock } from "@/types/asset";
import type { ExchangeRates } from "@/lib/finance/finance-service";
import { computeBreakdown } from "@/lib/xray/stock-xray";
import { bucketize5 } from "./bucket";
import { qbOf } from "./qty-band";
import { rbOf } from "./return-band";
import type { Attach } from "./types";

/** 데이터 출처 — '이 기기의 현재 내 데이터'만 구성을 붙일 수 있다(공유받은 포트폴리오·체험·데모·보관 기록은 throw) */
export type DataSource = "mine" | "shared" | "trial" | "demo" | "archive";
export class NotMineError extends Error {
  constructor() { super("not-mine"); }
}
const assertMine = (s: DataSource): void => { if (s !== "mine") throw new NotMineError(); };

const KR_RE = /^[0-9A-Z]{6}$/;
const US_RE = /^[A-Z][A-Z.-]{0,5}$/;
const isDomestic = (s: Stock) => s.category === "domestic" || s.category === "isa" || s.category === "irp" || s.category === "pension";
/** 지원 종목 = 국내 6자리 코드, 해외는 미국 달러 티커(master 대조는 서버) */
export const isSupportedStock = (s: Stock): boolean => {
  const t = (s.ticker ?? "").toUpperCase();
  if (!t || s.inactiveStatus === "delisted") return false;
  return isDomestic(s) ? KR_RE.test(t) : s.category === "foreign" && (s.currency ?? "USD") === "USD" && US_RE.test(t);
};

export interface HoldingChoice { ticker: string; name: string }
/** 고를 수 있는 종목(증권사별 분리 항목은 ticker로 합친다), 평가액 큰 순 */
export function supportedHoldings(input: { source: DataSource; stocks: Stock[]; rates?: ExchangeRates }): HoldingChoice[] {
  assertMine(input.source);
  const r = computeBreakdown("currency", input.stocks.filter(isSupportedStock), input.rates);
  const by = new Map<string, { name: string; v: number }>();
  for (const it of r.items) for (const c of it.contributions) by.set(c.ticker, { name: c.name, v: (by.get(c.ticker)?.v ?? 0) + c.value });
  return [...by.entries()].sort((a, b) => b[1].v - a[1].v).map(([ticker, x]) => ({ ticker, name: x.name }));
}
/** `종목·비중`은 지원 종목이 3개 이상일 때만 */
export const canAttachHoldings = (input: { source: DataSource; stocks: Stock[]; rates?: ExchangeRates }): boolean => supportedHoldings(input).length >= 1;

export type ComposeResult = { ok: true; attach: Attach; names?: Record<string, string> } | { ok: false; reason: "single" | "empty" };

/** 분야 모양 — 핵심 분야 축의 상위 3 + 그 외. 한 분야뿐이면 막는다 */
export function composeSector(input: { source: DataSource; stocks: Stock[]; rates?: ExchangeRates }): ComposeResult {
  assertMine(input.source);
  const r = computeBreakdown("theme", input.stocks, input.rates);
  const items = r.items.filter((i) => i.key !== "unclassified" && i.key !== "기타");
  if (items.length === 0 || r.total <= 0) return { ok: false, reason: "empty" };
  const b = bucketize5(items.map((i) => ({ key: i.key, ratio: i.ratio })));
  if (b.buckets.length < 2) return { ok: false, reason: "single" };
  return { ok: true, attach: { kind: "sector", buckets: b.buckets, otherPct5: b.otherPct5 } };
}

/** 종목·비중 — 사용자가 고른 1~5개. 비중 보이기가 꺼져 있으면 종목 코드만(pct5 필드 0), 켜면 전체 주식 대비 5% 구간 + 그 외. 순서는 무작위로 섞는다 */
export function composeHoldings(input: { source: DataSource; stocks: Stock[]; rates?: ExchangeRates }, chosen: string[], showPct: boolean, shuffle: (a: string[]) => string[] = defaultShuffle, showQty = false, showRb = false): ComposeResult {
  assertMine(input.source);
  const supported = new Set(supportedHoldings(input).map((h) => h.ticker));
  const picks = [...new Set(chosen)].filter((t) => supported.has(t));
  if (picks.length < 1 || picks.length > 5) return { ok: false, reason: "empty" };
  const names: Record<string, string> = {};
  for (const h of supportedHoldings(input)) if (picks.includes(h.ticker)) names[h.ticker] = h.name;
  // 보유 수량 구간 — 글마다 동의한 경우만. 같은 종목(증권사별 분리 항목)은 합산한 뒤 구간 코드로만 바꾼다(정확한 수량은 반환값에 없다)
  const qtyOf = new Map<string, number>();
  if (showQty) for (const s of input.stocks) { const t = (s.ticker ?? "").toUpperCase(); if (t) qtyOf.set(t, (qtyOf.get(t) ?? 0) + (Number(s.quantity) || 0)); }
  // 수익률 구간 — 글마다 동의한 경우만. 상세·주식 행과 같은 계산(증권사별 항목 합산), 매입가·현재가가 없거나 1주 미만이면 생략
  const rbOfTicker = (ticker: string): string | undefined => {
    const group = showRb && input.rates ? groupStocksByRowTicker(input.stocks, ticker) : [];
    if (!group.length) return undefined;
    const head = buildStockGroupHead(group, input.rates!, "KRW");
    return head.quantity >= 1 && head.merged.averagePrice > 0 && head.merged.currentPrice > 0 ? rbOf(head.profitRate) : undefined;
  };
  const qbItem = (ticker: string) => { const b = showQty ? qbOf(qtyOf.get(ticker) ?? 0) : undefined; const r = rbOfTicker(ticker); return { ...(b ? { qb: b } : {}), ...(r ? { rb: r } : {}) }; };
  if (!showPct) return { ok: true, attach: { kind: "holdings", items: shuffle(picks).map((ticker) => ({ ticker, ...qbItem(ticker) })) }, names };
  const r = computeBreakdown("currency", input.stocks, input.rates); // 전체 주식 대비 비율(지원 밖 종목은 그 외로)
  const val = new Map<string, number>();
  for (const it of r.items) for (const c of it.contributions) val.set(c.ticker, (val.get(c.ticker) ?? 0) + c.value);
  const total = r.total || 1;
  const rest = Math.max(0, total - picks.reduce((s, t) => s + (val.get(t) ?? 0), 0));
  const b = bucketize5([...picks.map((t) => ({ key: t, ratio: (val.get(t) ?? 0) / total })), { key: "~other", ratio: rest / total }], picks.length + 1); // 고른 종목 수 + 그 외 — 5개 선택 시 한 종목이 '그 외'로 합쳐져 0이 되는 것을 막는다
  const pct = new Map(b.buckets.map((x) => [x.key, x.pct5]));
  const other = (pct.get("~other") ?? 0) + b.otherPct5;
  const items = shuffle(picks).map((ticker) => ({ ticker, pct5: pct.get(ticker) ?? 0, ...qbItem(ticker) }));
  if (items.some((i) => i.pct5 === 0)) return { ok: true, attach: { kind: "holdings", items: shuffle(picks).map((ticker) => ({ ticker, ...qbItem(ticker) })) }, names }; // 2.5% 미만 종목이 있으면 비중은 보이지 않는다
  return { ok: true, attach: { kind: "holdings", items, otherPct5: other }, names };
}
function defaultShuffle(a: string[]): string[] {
  const x = [...a];
  const r = crypto.getRandomValues(new Uint32Array(x.length));
  for (let i = x.length - 1; i > 0; i--) { const j = r[i] % (i + 1); [x[i], x[j]] = [x[j], x[i]]; }
  return x;
}
