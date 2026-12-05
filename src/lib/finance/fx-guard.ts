// 환율 응답·값 검증 (#476) — 비정상 응답이 state·localStorage를 오염시키지 않게 한다

/** 유한한 양수만 유효한 환율로 인정 */
export function isValidFxRate(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v > 0;
}

/** /api/finance?type=exchange 응답이 USD 환율을 담은 정상 응답인지 */
export function isValidExchangeResponse(ok: boolean, data: unknown): data is { USD: number; JPY?: number; updated_at?: string; history?: Record<string, { USD: number; JPY: number }> } {
  if (!ok || !data || typeof data !== "object") return false;
  const d = data as { error?: unknown; USD?: unknown };
  return !d.error && isValidFxRate(d.USD);
}
