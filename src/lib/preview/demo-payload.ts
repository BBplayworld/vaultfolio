/**
 * preview/demo-payload.ts
 * preview 전용 데모 진입 처리의 순수 함수(#31). 데모 JSON은 여기서 import하지 않는다(동적 import 전용).
 *  - resolvePreviewAction: 환경·쿼리·자산 유무로 할 일을 결정
 *  - materializeDemo: 월 오프셋 날짜 토큰을 오늘 기준 날짜로 바꾼 applyImportedPayload용 payload 생성
 *  - buildDemoRefreshMeta: 기존 secretasset_asset_refresh 형식의 최신화 메타(#32 블록 7용)
 */

export type PreviewAction = "none" | "demo" | "empty" | "choose";

/**
 * @param isPreview isPreviewEnv() 결과. false면 쿼리와 무관하게 항상 "none"(운영·로컬 무동작)
 * @param search location.search (예: "?demo=1")
 * @param hasAssets 현재 로컬 자산이 1건 이상인지
 * @param choiceDismissed 이 페이지 수명 동안 선택 카드를 이미 닫았는지(버튼 선택·?demo=empty 처리 직후)
 */
export function resolvePreviewAction(
  isPreview: boolean,
  search: string,
  hasAssets: boolean,
  choiceDismissed = false,
): PreviewAction {
  if (!isPreview) return "none";
  const demo = new URLSearchParams(search).get("demo");
  if (demo === "1") return "demo";
  if (demo === "empty") return "empty";
  if (!hasAssets && !choiceDismissed) return "choose";
  return "none";
}

const pad = (n: number) => String(n).padStart(2, "0");

// "YYYY-MM-DD" 기준일에서 월 오프셋 이동 → { y, m(1~12) }
function shiftMonth(today: string, offset: number): { y: number; m: number } {
  const [y, m] = today.split("-").map(Number);
  const idx = y * 12 + (m - 1) + offset;
  return { y: Math.floor(idx / 12), m: (idx % 12) + 1 };
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

// 날짜 토큰 → 실제 문자열. 토큰이 아니면 그대로.
//  @M<오프셋>D<일> → YYYY-MM-DD (말일·오늘을 넘지 않게 보정)
//  @M<오프셋>      → YYYY-MM
//  @D<일 오프셋>   → YYYY-MM-DD
//  @PY            → 전년 연도(숫자, walk에서 처리)
//  @NOW            → 기준일 ISO 시각
function resolveToken(value: string, today: string): string {
  if (value === "@NOW") return `${today}T00:00:00.000Z`;
  const md = value.match(/^@M(-?\d+)D(\d+)$/);
  if (md) {
    const offset = Number(md[1]);
    const { y, m } = shiftMonth(today, offset);
    let day = Math.min(Number(md[2]), daysInMonth(y, m));
    if (offset >= 0) day = Math.min(day, Number(today.slice(8, 10)));
    return `${y}-${pad(m)}-${pad(day)}`;
  }
  const mo = value.match(/^@M(-?\d+)$/);
  if (mo) {
    const { y, m } = shiftMonth(today, Number(mo[1]));
    return `${y}-${pad(m)}`;
  }
  const d = value.match(/^@D(-?\d+)$/);
  if (d) {
    const t = new Date(`${today}T00:00:00Z`);
    t.setUTCDate(t.getUTCDate() + Number(d[1]));
    return t.toISOString().slice(0, 10);
  }
  return value;
}

function walk(node: unknown, today: string): unknown {
  // @PY → 기준일의 전년(숫자) — 연도별 순자산 year 필드용(작년 수동 입력값을 가진 운영 사용자 형태, #32 연 탭 원인)
  if (node === "@PY") return Number(today.slice(0, 4)) - 1;
  if (typeof node === "string") return resolveToken(node, today);
  if (Array.isArray(node)) return node.map((v) => walk(v, today));
  if (node && typeof node === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node)) {
      if (k === "_comment") continue;
      out[k] = walk(v, today);
    }
    return out;
  }
  return node;
}

type DemoRow = { date?: unknown; netAsset?: number; financialAsset?: number; breakdown?: Record<string, number>; cost?: Record<string, number> };
type DemoCashTx = { type?: unknown; amount?: unknown; currency?: unknown; date?: unknown; reflected?: unknown };

/**
 * 일별 기록을 '그 날짜까지의 입출금만 반영한 값'으로 맞춘다(5.193 #398 B1, 데모 전용).
 * 데모 JSON의 일별 기록(@D-n)은 지금 상태(모든 거래 반영 뒤)로 적혀 있는데, 이번 달 거래(@M0Dn)는 달력 날짜라
 * 매월 1~7일에는 기록보다 뒤 날짜가 된다. 그러면 원인 분해가 그 입금을 한 번 더 세어 `넣은 돈 +x`·`기록 안 된 변화 −x` 짝이 생긴다.
 * 기록 날짜보다 뒤 날짜인 반영 원화 입출금만큼 그 기록의 현금·순자산·금융자산·총원가를 되돌린다.
 *  - 같은 날짜는 되돌리지 않는다(기록이 그날 거래를 담고 있다 — 엔진의 시작일 당일 보정과 같은 경계)
 *  - 월 기록은 그 달까지의 거래만 담도록 적혀 있어 건드리지 않는다. 주식·코인 거래도 건드리지 않는다(실시간 재기준 배율의 분모가 일별 기록의 주식·코인 평가라서)
 */
function alignDailyToCashTx(out: Record<string, unknown>): void {
  const snaps = out.snapshots as { daily?: DemoRow[] } | undefined;
  const txs = (out.assetData as { cashTransactions?: DemoCashTx[] } | undefined)?.cashTransactions;
  if (!Array.isArray(snaps?.daily) || !Array.isArray(txs)) return;
  snaps.daily = snaps.daily.map((row) => {
    const date = row?.date;
    if (typeof date !== "string") return row;
    let later = 0;
    for (const t of txs) {
      if (t.reflected !== true || (t.currency ?? "KRW") !== "KRW" || typeof t.date !== "string" || t.date <= date || typeof t.amount !== "number") continue;
      later += t.type === "deposit" ? t.amount : t.type === "withdrawal" ? -t.amount : 0;
    }
    if (later === 0) return row;
    const next: DemoRow = { ...row };
    if (typeof row.netAsset === "number") next.netAsset = row.netAsset - later;
    if (typeof row.financialAsset === "number") next.financialAsset = row.financialAsset - later;
    if (row.breakdown) next.breakdown = { ...row.breakdown, cash: row.breakdown.cash - later };
    if (row.cost) next.cost = { ...row.cost, total: row.cost.total - later };
    return next;
  });
}

type DemoYear = { year?: unknown; netAsset?: number; note?: string };

/**
 * 작년 말 값을 월 기록과 잇는다(5.193 #398 B2, 데모 전용).
 * 데모 JSON의 작년 말 값(@PY)은 '월 기록이 모두 올해인' 기준일(4~12월)에 맞춰 적혀 있다. 기준일이 1~3월이면 월 기록이 작년 12월에 걸쳐
 * 연 체인의 시작은 그 12월 기록인데 Hero의 시작은 @PY 값이라 둘이 어긋난다(1/11 기록 안 된 변화 75%, 1/1~1/10 `11/28 이후 결산`).
 * 작년 12월 월 기록이 있으면: 작년 말 값 = 그 기록의 순자산, 원래 값은 재작년 말 항목으로 옮긴다(그 해 결산의 시작).
 * 재작년 항목이 이미 있거나 작년 항목이 없으면 그대로 둔다. 작년 항목이 목록 맨 앞인 순서는 유지한다.
 */
function linkPrevYearEnd(out: Record<string, unknown>, today: string): void {
  const ad = out.assetData as { yearlyNetAssets?: DemoYear[] } | undefined;
  const monthly = (out.snapshots as { monthly?: { month?: unknown; netAsset?: number }[] } | undefined)?.monthly;
  const list = ad?.yearlyNetAssets;
  if (!ad || !Array.isArray(list) || !Array.isArray(monthly)) return;
  const py = Number(today.slice(0, 4)) - 1;
  const dec = monthly.find((m) => m?.month === `${py}-12`);
  const idx = list.findIndex((y) => y?.year === py);
  if (typeof dec?.netAsset !== "number" || idx < 0 || list.some((y) => y?.year === py - 1)) return;
  const authored = list[idx];
  ad.yearlyNetAssets = [
    ...list.slice(0, idx),
    { ...authored, netAsset: dec.netAsset },
    ...list.slice(idx + 1),
    { ...authored, year: py - 1 },
  ];
}

/** 데모 원본(JSON)의 날짜 토큰을 기준일(YYYY-MM-DD, KST) 기준으로 변환한 새 객체. 원본은 변경하지 않는다. */
export function materializeDemo(raw: unknown, today: string): Record<string, unknown> {
  const out = walk(raw, today) as Record<string, unknown>;
  alignDailyToCashTx(out);
  linkPrevYearEnd(out, today);
  return out;
}

/** KST 오늘 날짜(YYYY-MM-DD) — 앱 전반과 같은 기준 */
export function kstToday(now: number = Date.now()): string {
  return new Date(now + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 데모 주입 직후 기록할 최신화 메타(기존 키·형식, 새 키 없음).
 * 현금·대출은 40일 전(오래됨), 주식·코인은 2일 전(최근) — #32 블록 7 점검용.
 * brokers.stock(#366): 증권사별 맞춘 날 세 표기 확인용 — 데모증권 국내·해외 2일 전(`M/D 맞춤`), 연금저축 작년 12/3(`YYYY.M.D 맞춤`), ISA 기록 없음(`N종목`만).
 * count는 데모 JSON의 계좌별 항목 수(데모증권 국내 2·해외 2, 연금저축 1)와 같아야 날짜가 보인다.
 */
export function buildDemoRefreshMeta(now: number = Date.now()): {
  categories: Record<"stock" | "crypto" | "cash" | "loan", string>;
  brokers: { stock: { broker: string; category: "domestic" | "foreign" | "pension"; date: string; count: number }[] };
} {
  const ago = (days: number) => new Date(now - days * DAY_MS).toISOString();
  const recent = kstToday(now - 2 * DAY_MS);
  const lastYear = `${Number(kstToday(now).slice(0, 4)) - 1}-12-03`;
  return {
    categories: { stock: ago(2), crypto: ago(2), cash: ago(40), loan: ago(40) },
    brokers: {
      stock: [
        { broker: "데모증권", category: "domestic", date: recent, count: 2 },
        { broker: "데모증권", category: "foreign", date: recent, count: 2 },
        { broker: "연금저축", category: "pension", date: lastYear, count: 1 },
      ],
    },
  };
}
