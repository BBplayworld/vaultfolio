// 숫자 입력 거부 판정(5.246 #533) — 소수점·부호·자리수·상한을 조용히 지우지 않고 "변경 전체 거부 + 이유"로 돌려준다.
// NumberInput·잔액 맞추기·상세 주식 일괄 편집·보유 현황 맞추기가 같은 함수를 쓴다(판정 4벌 금지). 순수 함수, 저장·스키마 무관.

export interface GuardOptions {
  allowDecimals: boolean;
  /** 소수 허용 시 최대 자리수(미지정 = 제한 없음) */
  maxDecimals?: number;
  /** 맨 앞 `-` 1개만 허용(연도별 순자산 등) — 기본 불허 */
  allowNegative?: boolean;
  /** 값 상한. 새 값이 상한 초과이고 이전 값보다 클 때만 거부(저장된 큰 값을 줄이는 변경은 허용) */
  max?: number;
}

export type GuardReason = "decimal" | "negative" | "decimals" | "multiDot" | "max";
export type GuardResult = { ok: true; text: string } | { ok: false; reason: GuardReason; n?: number; max?: number };

const toNumber = (t: string): number => {
  const n = parseFloat(t.replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
};

/**
 * raw: 입력창에 방금 들어온 전체 문자열(타이핑·붙여넣기 결과), prevText: 직전 표시 문자열.
 * 숫자·콤마·점·`-` 외 글자(문자·공백·원)는 값을 바꾸지 않는 서식으로 보고 조용히 무시한다.
 */
/** 규칙 위반 종류(상한 제외) — 삭제 방향 입력 판정에 쓴다 */
function violations(text: string, opts: GuardOptions): Set<GuardReason> {
  const v = new Set<GuardReason>();
  const minus = (text.match(/-/g) ?? []).length;
  if (minus > 0 && !(opts.allowNegative && minus === 1 && text[0] === "-")) v.add("negative");
  const dots = (text.match(/\./g) ?? []).length;
  if (dots > 0 && !opts.allowDecimals) v.add("decimal");
  if (dots > 1) v.add("multiDot");
  if (dots === 1 && opts.maxDecimals !== undefined && text.length - text.indexOf(".") - 1 > opts.maxDecimals) v.add("decimals");
  return v;
}

export function guardNumberInput(raw: string, prevText: string, opts: GuardOptions): GuardResult {
  const text = raw.replace(/[^\d,.-]/g, "");
  // 이미 저장된 소수 등 위반 값은 줄이는 방향(더 짧고 새 위반 없음)이면 통과 — 기존 데이터를 지우개로 고칠 수 있어야 한다(C217)
  const prevClean = prevText.replace(/[^\d,.-]/g, "");
  const prevV = violations(prevClean, opts);
  if (prevV.size > 0 && text.length < prevClean.length) {
    const nv = violations(text, opts);
    if ([...nv].every((r) => prevV.has(r))) return { ok: true, text };
  }
  const minus = (text.match(/-/g) ?? []).length;
  if (minus > 0 && !(opts.allowNegative && minus === 1 && text[0] === "-")) return { ok: false, reason: "negative" };
  const dots = (text.match(/\./g) ?? []).length;
  if (dots > 0 && !opts.allowDecimals) return { ok: false, reason: "decimal" };
  if (dots > 1) return { ok: false, reason: "multiDot" };
  if (dots === 1 && opts.maxDecimals !== undefined) {
    const frac = text.slice(text.indexOf(".") + 1);
    if (frac.length > opts.maxDecimals) return { ok: false, reason: "decimals", n: opts.maxDecimals };
  }
  if (opts.max !== undefined) {
    const v = Math.abs(toNumber(text));
    if (v > opts.max && v > Math.abs(toNumber(prevText))) return { ok: false, reason: "max", max: opts.max };
  }
  return { ok: true, text };
}

/** 거부 이유 → 안내 문구. unit은 상한 안내의 단위(주·개·원·달러) */
export function guardMessage(r: { reason: GuardReason; n?: number; max?: number }, unit = ""): string {
  switch (r.reason) {
    case "decimal": return "소수점은 입력할 수 없어요. 정수만 입력해 주세요";
    case "negative": return "음수는 입력할 수 없어요";
    case "decimals": return `소수는 ${r.n}자리까지 입력할 수 있어요`;
    case "multiDot": return "소수점은 한 번만 입력할 수 있어요";
    case "max": return `최대 ${(r.max ?? 0).toLocaleString("ko-KR")}${unit}까지 입력할 수 있어요`;
  }
}

// 상한(5.246 #533) — 현금·대출 maxLength 15자리와 통일. 수량×단가 합계 가드와 함께 부동소수 안전 정수 안에 둔다
export const WON_MAX = 999_999_999_999_999; // 원화 금액
export const QTY_MAX = 999_999_999; // 주식·코인 수량
export const KRW_PRICE_MAX = 999_999_999; // 원화 단가
export const USD_PRICE_MAX = 999_999; // 달러 단가
/** 거래 합계(수량×단가, 원화 환산)가 금액 상한을 넘는가 — 제출 시 검증 */
export const tradeTotalTooLarge = (quantity: number, price: number, rate = 1): boolean => quantity * price * rate > WON_MAX;
