// 수익률 범위(5.280 대표 결정) — 기기에서 구간 코드로만 바꾼다. 공개·전송되는 것은 코드뿐이고 수익률 원값·매입가·금액은 남지 않는다.
// 경계값(±5·±30·100)은 0에서 먼 구간. 0 근처는 부호 없는 한 구간(소폭 등락의 방향을 드러내지 않는다).
export const RB_CODES = ["l30", "l5", "z", "p5", "p30", "p100"] as const;
export type RbCode = (typeof RB_CODES)[number];
export const isRb = (v: unknown): v is RbCode => typeof v === "string" && (RB_CODES as readonly string[]).includes(v);

/** 수익률(%) → 구간 코드. 소수 둘째 자리에서 반올림한 뒤 판정한다 */
export function rbOf(rate: number): RbCode | undefined {
  if (!Number.isFinite(rate)) return undefined;
  const r = (Math.sign(rate) * Math.round(Math.abs(rate) * 10 + 1e-9)) / 10;
  if (r <= -30) return "l30";
  if (r <= -5) return "l5";
  if (r < 5) return "z";
  if (r < 30) return "p5";
  return r < 100 ? "p30" : "p100";
}
const LABEL: Record<RbCode, string> = { l30: "손실 30% 이상", l5: "손실 5~30%", z: "수익·손실 5% 안", p5: "수익 5~30%", p30: "수익 30~100%", p100: "수익 100% 이상" };
export const rbLabel = (code: string): string => (isRb(code) ? LABEL[code] : "");
