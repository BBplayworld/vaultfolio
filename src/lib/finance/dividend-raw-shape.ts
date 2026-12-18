/**
 * finance/dividend-raw-shape.ts — 국내 배당 KIS 응답 형태 기록(#382, 원인 확정용, preview 전용·임시).
 * 새 KIS 호출 0: 라우트가 이미 받은 응답(kisRawLog)만 요약한다. 비밀값(토큰·키)은 응답 객체에 없다.
 * 운영(VERCEL_ENV=production)에서는 항상 꺼진다. 원인 확정·수정 뒤 이 파일과 라우트 분기를 제거한다.
 */
export function isRawShapeEnabled(vercelEnv: string | undefined, nodeEnv: string | undefined, param: string | null): boolean {
  if (param !== "1") return false;
  if (vercelEnv === "production") return false;
  return vercelEnv === "preview" || nodeEnv === "development";
}

type Row = Record<string, unknown>;

/** 응답 한 건 요약: 결과 코드·메시지, output1 건수, 행의 키 목록, 날짜·금액 관련 필드와 지급일 빈 행 수 */
export function summarizeKisDividendRaw(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(raw)) {
    const d = v as { http_status?: unknown; rt_cd?: unknown; msg_cd?: unknown; msg1?: unknown; output1?: unknown };
    const rows = Array.isArray(d?.output1) ? (d.output1 as Row[]) : [];
    out[key] = {
      httpStatus: d?.http_status,
      rt_cd: d?.rt_cd,
      msg_cd: d?.msg_cd,
      rowCount: rows.length,
      fieldKeys: rows[0] ? Object.keys(rows[0]) : [],
      emptyPayDateRows: rows.filter((r) => !String(r.divi_pay_dt ?? "").trim()).length,
      rows: rows.map((r) => ({ ...r })),
    };
  }
  return out;
}
