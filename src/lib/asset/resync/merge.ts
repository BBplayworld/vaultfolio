// 보유 현황 맞추기(#91) — 장별 인식 결과를 증권사·계좌가 정해진 장으로 만들고, 장 사이 중복을 종목 단위로 합친다. 순수 함수.
import type { Stock } from "@/types/asset";
import { confirmScreenBroker, inferScreenAccount, nameKey, sameBroker, tickerKey } from "./match";
import type { BrokerSource, MergedItem, RawScreen, RawScreenItem, ResolvedScreen, ScreenItem } from "./types";

const round4 = (n: number) => Math.round(n * 10000) / 10000;
export const sameQty = (a: number, b: number) => Math.abs(a - b) < 1e-6;
/** 화면 평단 비교 허용 오차(상대 0.1%) — diff.ts AVG_REAL_TOLERANCE와 같은 값 */
export const sameAvg = (a: number, b: number) => Math.abs(a - b) <= Math.max(a, b) * 0.001;
/** 매입환율 비교(소수 둘째 자리 반올림 오차 허용) */
export const sameFx = (a: number, b: number | undefined) => b !== undefined && Math.abs(a - b) < 0.005;

export interface ResolveOptions {
  usdRate: number;
  /** 사용자가 장마다 고른 증권사(장 번호 → 값). 자동 확정보다 우선 */
  brokerOverrides?: Record<number, string>;
  /** 사용자가 바꾼 국내 계좌(장 번호 → category) */
  accountOverrides?: Record<number, Stock["category"]>;
  /** 화면 글자 → 증권사(코인은 거래소) 목록명. 기본은 증권사 목록 */
  matchHint?: (hint: string) => string | undefined;
}

function toScreenItem(it: RawScreenItem, screenIndex: number, row: number, account: Stock["category"], usdRate: number): ScreenItem {
  const foreign = it.section === "해외" || it.category === "foreign";
  const category: Stock["category"] = foreign ? "foreign" : account;
  let currentPrice = it.currentPrice;
  let averagePrice = it.averagePrice;
  // 해외 종목을 원화로 읽은 화면은 현행 등록과 같은 규칙으로 환율로 나눈다(KRW로 본 해외 ÷ 환율)
  if (foreign && it.originalCurrency !== "USD" && it.originalCurrency !== "JPY" && usdRate > 0) {
    currentPrice = round4(currentPrice / usdRate);
    averagePrice = round4(averagePrice / usdRate);
  }
  return {
    screenIndex,
    row,
    name: it.name,
    ticker: (it.ticker ?? "").trim(),
    category,
    quantity: it.quantity,
    averagePrice,
    currentPrice,
    // 엔 화면 새 종목은 JPY로 둔다(엔 가격을 USD로 저장하면 원화 평가가 부풀음, 5.208)
    currency: foreign ? (it.originalCurrency === "JPY" ? "JPY" : "USD") : "KRW",
    quantityMissing: !!it.quantityMissing,
    averagePriceEstimated: !!it.averagePriceEstimated,
    purchaseFx: foreign && (it.purchaseFx ?? 0) > 0 ? it.purchaseFx! : 0,
  };
}

/** 장마다 증권사(①②/사용자 선택)와 계좌를 정한다. 성공하지 못한 장은 items가 비어 있다 */
export function resolveScreens(screens: RawScreen[], existing: Stock[], opts: ResolveOptions): ResolvedScreen[] {
  const picked = screens.map((s) => {
    const ok = s.status === "ok";
    const override = opts.brokerOverrides?.[s.index];
    const auto = ok && !override ? confirmScreenBroker(s.items, existing, opts.matchHint) : null;
    return { s, ok, broker: override || auto?.broker || undefined, source: (override ? "user" : auto?.source) as BrokerSource | undefined };
  });
  // 같은 업로드 묶음: 한 장에서만 증권사가 확정돼도 못 정한 장이 이어받는다(5.257). 확정된 증권사가 서로 다르면 이어받지 않는다
  const confirmed = picked.filter((p) => p.ok && p.broker !== undefined).map((p) => p.broker!);
  const shared = confirmed.length > 0 && confirmed.every((b) => sameBroker(b, confirmed[0])) ? confirmed[0] : undefined;
  return picked.map(({ s, ok, broker: b0, source }) => {
    const inherit = ok && b0 === undefined && shared !== undefined;
    const broker = inherit ? shared : b0;
    const account = opts.accountOverrides?.[s.index] ?? inferScreenAccount(ok ? s.items : [], existing, broker);
    return {
      index: s.index,
      status: s.status,
      broker,
      brokerSource: inherit ? ("batch" as const) : source,
      account,
      items: ok ? s.items.map((it, row) => toScreenItem(it, s.index, row, account, opts.usdRate)) : [],
    };
  });
}

/**
 * resolveScreens + 증권사 기본값(#319). defaultBroker는 증권사를 자동·직접 확정하지 못한 장(broker 없음)의 선택 칸 기본값으로만 쓴다.
 * 이미 확정된 장은 그대로(다른 증권사 화면에서 엉뚱한 종목이 삭제 후보가 되지 않게). 사용자가 고른 값(brokerOverrides)이 항상 우선
 */
export function resolveScreensWithDefaultBroker(screens: RawScreen[], existing: Stock[], opts: ResolveOptions, defaultBroker?: string): ResolvedScreen[] {
  const res = resolveScreens(screens, existing, opts);
  if (!defaultBroker) return res;
  const extra: Record<number, string> = {};
  for (const r of res) if (r.status === "ok" && r.broker === undefined) extra[r.index] = defaultBroker;
  if (Object.keys(extra).length === 0) return res;
  return resolveScreens(screens, existing, { ...opts, brokerOverrides: { ...extra, ...opts.brokerOverrides } });
}

const keyOf = (i: { ticker: string; name: string; category: Stock["category"] }) =>
  `${tickerKey(i.ticker) || `name:${nameKey(i.name)}`}|${i.category}`;

/**
 * 장 사이 같은 종목을 1건으로 합친다. 서로 다른 장에 걸친 같은 키(티커 또는 정규화 종목명+category+증권사)만 겹침으로 본다.
 * 같은 장 안 중복 행은 실제 분리 행(`항목 N`)이라 합치지 않는다. 증권사가 확정된 장과 미확정 장은 합치지 않고, 둘 다 미확정인 장끼리는 합친다(5.257).
 * 항목(수량·평단·매입환율)별로 인식된 값만 모으고, 둘 다 읽었는데 다르면 후보 값을 남긴다.
 * 수량이 다르면 값 후보 2개를 남기고 큰 값을 기본으로 둔다(K1).
 */
export function mergeScreens(screens: ResolvedScreen[]): MergedItem[] {
  const out: MergedItem[] = [];
  for (const s of screens) {
    for (const it of s.items) {
      // 증권사가 확정된 장끼리, 또는 둘 다 못 정한 장끼리(5.257)만 합친다. 확정 장과 미확정 장은 합치지 않는다
      const peer = out.find(
        (m) =>
          !m.screens.includes(s.index) &&
          keyOf(m) === keyOf(it) &&
          (s.broker !== undefined ? m.broker !== undefined && sameBroker(m.broker, s.broker) : m.broker === undefined),
      );
      if (!peer) {
        out.push({ ...it, screens: [s.index], broker: s.broker, seq: out.length });
        continue;
      }
      peer.screens.push(s.index);
      // 항목별로 인식된 값만 모은다. 둘 다 인식했는데 다르면 후보로 남겨 사용자가 고른다
      if (peer.quantityMissing && !it.quantityMissing) {
        peer.quantity = it.quantity;
        peer.quantityMissing = false;
      } else if (!it.quantityMissing && !peer.quantityMissing && !sameQty(peer.quantity, it.quantity)) {
        const set = new Set([...(peer.quantityCandidates ?? [peer.quantity]), it.quantity]);
        peer.quantityCandidates = [...set].sort((a, b) => a - b);
        peer.quantity = peer.quantityCandidates[peer.quantityCandidates.length - 1];
      }
      // 평단: 화면 실값이 있는 쪽. 둘 다 실값인데 다르면 후보
      if (peer.averagePriceEstimated && !it.averagePriceEstimated) {
        peer.averagePrice = it.averagePrice;
        peer.averagePriceEstimated = false;
      } else if (!peer.averagePriceEstimated && !it.averagePriceEstimated && !sameAvg(peer.averagePrice, it.averagePrice)) {
        const set = new Set([...(peer.averageCandidates ?? [peer.averagePrice]), it.averagePrice]);
        peer.averageCandidates = [...set].sort((a, b) => a - b);
      }
      // 현재가: 읽힌 쪽(없으면 0)
      if (!(peer.currentPrice > 0) && it.currentPrice > 0) peer.currentPrice = it.currentPrice;
      // 매입환율: 읽힌 쪽. 둘 다 읽었는데 다르면 후보
      if (!(peer.purchaseFx > 0) && it.purchaseFx > 0) {
        peer.purchaseFx = it.purchaseFx;
      } else if (peer.purchaseFx > 0 && it.purchaseFx > 0 && !sameFx(peer.purchaseFx, it.purchaseFx)) {
        const set = new Set([...(peer.fxCandidates ?? [peer.purchaseFx]), it.purchaseFx]);
        peer.fxCandidates = [...set].sort((a, b) => a - b);
      }
      if (!peer.ticker && it.ticker) peer.ticker = it.ticker;
    }
  }
  return out;
}
