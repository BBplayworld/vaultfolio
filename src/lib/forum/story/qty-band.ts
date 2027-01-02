// 보유 수량 구간(5.280 대표 확정) — 사용자(기기에서 계산)·AI(서버 코드가 뽑은 가상 수량) 공통 함수. 공개되는 것은 구간 코드뿐이고 정확한 수량은 어디에도 남지 않는다.
// 구간: 1~9 / 10~49 / 50~99 / 100~499 / 500~999 / 1,000~1,999 … 9,000~9,999(1,000 단위) / 10,000 이상. 코드 = 구간 하한.
export const QB_CODES = ["1", "10", "50", "100", "500", "1000", "2000", "3000", "4000", "5000", "6000", "7000", "8000", "9000", "10000"] as const;
export type QbCode = (typeof QB_CODES)[number];
export const isQb = (v: unknown): v is QbCode => typeof v === "string" && (QB_CODES as readonly string[]).includes(v);

/** 수량 → 구간 코드. 1주 미만(소수 지분·0)은 구간이 없다 */
export function qbOf(qty: number): QbCode | undefined {
  if (!Number.isFinite(qty)) return undefined;
  const n = Math.floor(qty);
  if (n < 1) return undefined;
  if (n >= 10_000) return "10000";
  if (n >= 1_000) return String(Math.floor(n / 1_000) * 1_000) as QbCode;
  if (n >= 500) return "500";
  if (n >= 100) return "100";
  if (n >= 50) return "50";
  if (n >= 10) return "10";
  return "1";
}
/** 화면 문구 — `10~49주`, `1,000~1,999주`, `10,000주 이상` */
export function qbLabel(code: string): string {
  if (!isQb(code)) return "";
  if (code === "10000") return "10,000주 이상";
  const i = QB_CODES.indexOf(code);
  const lo = Number(code), hi = Number(QB_CODES[i + 1]) - 1;
  return `${lo.toLocaleString("ko-KR")}~${hi.toLocaleString("ko-KR")}주`;
}
