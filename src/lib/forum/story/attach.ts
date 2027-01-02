// 구성 첨부(5.280 spec 3절) — 5% 구간화(기기)와 strict 검증(서버). 금액·수량·원래 비율은 이 모듈 밖으로 나가지 않는다.
import { isRb } from "./return-band";
import { isQb } from "./qty-band";
import { SECTOR_ENUM } from "@/lib/xray/classification-store";
import { KR_CODES, KR_CODE_TO_NAME } from "@/lib/finance/kr-master";
import { US_TICKERS, US_TICKER_TO_NAME } from "@/lib/finance/us-master";
import { bucketize5, clipName } from "./bucket";
import { DISPLAY_ALIAS, STOCK_META } from "./portfolio";
import type { Attach, FeedAttach } from "./types";
export { bucketize5 };

export const SECTOR_KEYS: readonly string[] = SECTOR_ENUM.filter((s) => s !== "기타");

const bad = (): never => { throw new Error("attach"); };
const isPct5 = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 100 && n % 5 === 0;

export const isSupportedTicker = (t: string): boolean => KR_CODES.has(t) || US_TICKERS.has(t);
export function tickerName(t: string): string {
  return clipName(KR_CODE_TO_NAME[t] ?? US_TICKER_TO_NAME[t] ?? t);
}

/** strict 검증 — 미지 키·number 위반(pct5 외)·합 ≠ 100·분야 1버킷은 throw */
export function parseAttach(raw: unknown): Attach {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return bad();
  const o = raw as Record<string, unknown>;
  if (o.kind === "sector") {
    if (Object.keys(o).some((k) => !["kind", "buckets", "otherPct5"].includes(k))) return bad();
    if (!Array.isArray(o.buckets) || o.buckets.length < 2 || o.buckets.length > 3 || !isPct5(o.otherPct5)) return bad(); // 1버킷은 차단
    const seen = new Set<string>();
    const buckets = o.buckets.map((b) => {
      if (!b || typeof b !== "object" || Object.keys(b).some((k) => k !== "key" && k !== "pct5")) return bad();
      const { key, pct5 } = b as { key: unknown; pct5: unknown };
      if (typeof key !== "string" || !SECTOR_KEYS.includes(key) || seen.has(key) || !isPct5(pct5) || pct5 < 5) return bad();
      seen.add(key);
      return { key, pct5 };
    });
    if (buckets.reduce((s, b) => s + b.pct5, 0) + (o.otherPct5 as number) !== 100) return bad();
    return { kind: "sector", buckets, otherPct5: o.otherPct5 as number };
  }
  if (o.kind === "holdings") {
    if (Object.keys(o).some((k) => !["kind", "items", "otherPct5"].includes(k))) return bad();
    if (!Array.isArray(o.items) || o.items.length < 1 || o.items.length > 5) return bad();
    const seen = new Set<string>();
    const items = o.items.map((it) => {
      if (!it || typeof it !== "object" || Object.keys(it).some((k) => k !== "ticker" && k !== "pct5" && k !== "qb" && k !== "rb")) return bad();
      const { ticker, pct5, qb, rb } = it as { ticker: unknown; pct5?: unknown; qb?: unknown; rb?: unknown };
      if (rb !== undefined && !isRb(rb)) return bad(); // 수익률도 구간 코드만
      if (qb !== undefined && !isQb(qb)) return bad(); // 구간 코드 enum만 — 정확한 수량·가격 필드는 없다
      if (typeof ticker !== "string" || !isSupportedTicker(ticker) || seen.has(ticker)) return bad();
      seen.add(ticker);
      if (pct5 !== undefined && (!isPct5(pct5) || pct5 < 5)) return bad();
      return { ticker, ...(pct5 !== undefined ? { pct5 } : {}), ...(qb !== undefined ? { qb } : {}), ...(rb !== undefined ? { rb } : {}) };
    });
    const withPct = items.filter((i) => i.pct5 !== undefined).length;
    if (withPct !== 0 && withPct !== items.length) return bad();
    if (withPct === 0) {
      if (o.otherPct5 !== undefined) return bad();
      return { kind: "holdings", items };
    }
    if (!isPct5(o.otherPct5)) return bad();
    if (items.reduce((s, i) => s + (i.pct5 ?? 0), 0) + (o.otherPct5 as number) !== 100) return bad();
    return { kind: "holdings", items, otherPct5: o.otherPct5 as number };
  }
  return bad();
}

/** 응답 투영 — 종목 이름은 master에서 붙이고(24자 말줄임, 저장 0) */
/** 가나다순 — 한글로 시작하는 이름을 먼저(코드포인트 = 가나다), 영문 시작 이름은 그 뒤에 알파벳순(대소문자 무시) */
export function koSort(a: string, b: string): number {
  const ha = /^[가-힣]/.test(a), hb = /^[가-힣]/.test(b);
  if (ha !== hb) return ha ? -1 : 1;
  if (ha) return a < b ? -1 : a > b ? 1 : 0;
  const x = a.toLowerCase(), y = b.toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
}

/** AI 글 투영 — ETF는 성격명(운용사명 0), 항목은 이름 가나다순(큰 비중 = 추천 오독 방지) */
export function projectAiAttach(a: Attach | undefined): FeedAttach | undefined {
  const p = projectAttach(a);
  if (p?.kind === "sector") return { ...p, buckets: [...p.buckets].sort((x, y) => koSort(x.key, y.key)) };
  if (!p || p.kind !== "holdings") return p;
  return { ...p, items: p.items.map((i) => ({ ...i, name: DISPLAY_ALIAS[i.ticker] ?? i.name, ...(STOCK_META[i.ticker] ? { sector: STOCK_META[i.ticker].sector, why: STOCK_META[i.ticker].why } : {}) })).sort((x, y) => koSort(x.name, y.name)) };
}

export function projectAttach(a: Attach | undefined): FeedAttach | undefined {
  if (!a) return undefined;
  if (a.kind === "sector") return a;
  return { kind: "holdings", items: a.items.map((i) => ({ ticker: i.ticker, name: tickerName(i.ticker), ...(i.pct5 !== undefined ? { pct5: i.pct5 } : {}), ...(i.qb ? { qb: i.qb } : {}), ...(isRb(i.rb) ? { rb: i.rb } : {}) })), ...(a.otherPct5 !== undefined ? { otherPct5: a.otherPct5 } : {}) };
}
