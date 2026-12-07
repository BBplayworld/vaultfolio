/**
 * asset/archive-preview.ts (5.249, #538) — 복원 미리보기 순수 함수. 저장소·React 접근 0.
 * 파일·보관본 두 출처가 같은 비교(지금 → 그 상태)를 쓴다. '값이 달라요'는 사용자 입력 필드만 본다 —
 * 판정 규칙은 overwrite-guard(자동 갱신 필드 제외)를 그대로 재사용한다(중복 구현 금지).
 */
import type { AssetData } from "@/types/asset";
import { classifyMainRaw, splitAssetObject } from "@/lib/asset/asset-pending";
import { diffFields, labelOf, same, type OverwriteColl } from "@/lib/cloud-sync/overwrite-guard";
import { STORAGE_KEYS } from "@/lib/local-storage";
import type { ArchiveEntry } from "@/lib/asset/asset-storage";

// ─── 이유 라벨 · 시각 표기 ─────────────────────────────────────────────────
export const ARCHIVE_REASON_LABEL: Record<string, string> = {
  "sync-remove": "동기화로 바뀌기 전",
  "sync-confirm": "동기화로 바뀌기 전",
  "sync-edit": "동기화로 바뀌기 전",
  "sync-routine": "동기화로 바뀌기 전",
  connect: "동기화로 바뀌기 전",
  import: "백업 파일 불러오기 전",
  share: "공유 링크 반영 전",
  "tab-merge": "다른 창과 합치기 전",
  migration: "앱 업데이트 전",
  restore: "복원하기 전",
};
const LEGACY_RISK_LABEL = "이전 버전에서 보관";
const ROUTINE_LABEL = "동기화로 바뀌기 전";

/** 보관 이유 라벨 — 알 수 없는 reason(미래 버전)·reason 없음은 kind 기준으로 대체한다(라벨이 비지 않는다) */
export function archiveReasonLabel(e: Pick<ArchiveEntry, "kind" | "reason">): string {
  if (typeof e.reason === "string" && Object.hasOwn(ARCHIVE_REASON_LABEL, e.reason)) return ARCHIVE_REASON_LABEL[e.reason];
  return e.kind === "routine" ? ROUTINE_LABEL : LEGACY_RISK_LABEL;
}

const kstParts = (iso: string) => {
  const t = new Date(new Date(iso).getTime() + 9 * 60 * 60 * 1000);
  if (Number.isNaN(t.getTime())) return null;
  return { m: t.getUTCMonth() + 1, d: t.getUTCDate(), hh: String(t.getUTCHours()).padStart(2, "0"), mm: String(t.getUTCMinutes()).padStart(2, "0") };
};

/** "12월 7일 17:09" (KST) */
export function formatArchiveTime(iso: string): string {
  const p = kstParts(iso);
  return p ? `${p.m}월 ${p.d}일 ${p.hh}:${p.mm}` : "시각 알 수 없음";
}

/** "12월 7일" (KST) */
export function formatArchiveDay(iso: string): string {
  const p = kstParts(iso);
  return p ? `${p.m}월 ${p.d}일` : "";
}

/** 상대 시각 — 방금 전 / n분 전 / n시간 전 / n일 전 */
export function formatRelativeTime(iso: string, nowMs: number = Date.now()): string {
  const diff = nowMs - new Date(iso).getTime();
  if (!Number.isFinite(diff)) return "";
  const min = Math.floor(diff / 60000);
  if (min < 1) return "방금 전";
  if (min < 60) return `${min}분 전`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.floor(h / 24)}일 전`;
}

// ─── 비교 대상(한쪽) ───────────────────────────────────────────────────────
type ItemColl = "realEstate" | "stocks" | "crypto" | "cash" | "physicalAssets" | "loans";
type TxColl = "transactions" | "cryptoTransactions" | "cashTransactions" | "loanTransactions";
type Rec = Record<string, unknown>;

/** 종류 표시 순서(자세히의 합계 표·묶음 목록 공용) */
export const ITEM_COLLS: readonly { coll: ItemColl; label: string }[] = [
  { coll: "realEstate", label: "부동산" },
  { coll: "stocks", label: "주식" },
  { coll: "crypto", label: "코인" },
  { coll: "cash", label: "현금" },
  { coll: "physicalAssets", label: "실물" },
  { coll: "loans", label: "대출" },
];
const TX_COLLS: readonly { coll: TxColl; label: string }[] = [
  { coll: "transactions", label: "주식 거래" },
  { coll: "cryptoTransactions", label: "코인 거래" },
  { coll: "cashTransactions", label: "현금 거래" },
  { coll: "loanTransactions", label: "대출 거래" },
];

export interface PreviewSide {
  /** 읽힌 항목 — 컬렉션별 배열(없으면 빈 배열) */
  items: Record<ItemColl | TxColl, Rec[]>;
  /** 읽지 못한 항목(보류) 건수 — 바꿔도 원문 그대로 보존된다 */
  heldCount: number;
  /** 이름표·분류 표시 원문 합본. null = 이 출처는 이 값을 건드리지 않음(비교 제외) */
  labels: string | null;
  /** 일별·월별 기록 행. null = 건드리지 않음 */
  daily: Rec[] | null;
  monthly: Rec[] | null;
}

const emptyItems = (): PreviewSide["items"] => ({
  realEstate: [], stocks: [], crypto: [], cash: [], physicalAssets: [], loans: [],
  transactions: [], cryptoTransactions: [], cashTransactions: [], loanTransactions: [],
});

const parseJsonArray = (raw: string | null | undefined): Rec[] => {
  if (!raw) return [];
  try { const v = JSON.parse(raw); return Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as Rec[]) : []; } catch { return []; }
};

const labelsOf = (extras: Record<string, string> | undefined) => `${extras?.[STORAGE_KEYS.stockLabels] ?? ""}\u0000${extras?.[STORAGE_KEYS.cashTxTags] ?? ""}`;

function fillItems(items: PreviewSide["items"], valid: Record<string, unknown[]>): void {
  for (const k of Object.keys(items) as (ItemColl | TxColl)[]) {
    if (k === "physicalAssets") continue;
    items[k] = (valid[k] ?? []) as Rec[];
  }
}

/** 보관본 → 비교 대상. 본 키 원문을 읽을 수 없으면 null */
export function previewSideFromArchive(e: ArchiveEntry): PreviewSide | null {
  if (e.main === null) return null;
  const r = classifyMainRaw(e.main);
  if (r.status !== "ok") return null;
  const items = emptyItems();
  fillItems(items, r.valid as unknown as Record<string, unknown[]>);
  items.physicalAssets = parseJsonArray(e.physical);
  return {
    items,
    heldCount: r.pendingCount,
    labels: labelsOf(e.extras),
    daily: parseJsonArray(e.extras?.[STORAGE_KEYS.dailySnapshots]),
    monthly: parseJsonArray(e.extras?.[STORAGE_KEYS.monthlySnapshots]),
  };
}

/**
 * 백업 파일 payload → 비교 대상. 형식이 틀리면 null.
 * 파일에 실물 키가 없으면(구 백업) 가져오기가 지금 실물을 유지하므로 currentPhysical을 그대로 쓴다.
 */
export function previewSideFromPayload(parsed: unknown, currentPhysical: Rec[]): PreviewSide | null {
  const p = (parsed ?? {}) as Rec;
  const raw = (p.assetData ?? p) as unknown;
  const split = splitAssetObject(raw);
  if (!split) return null;
  const phys = (raw as { physicalAssets?: unknown }).physicalAssets;
  if (phys !== undefined && !Array.isArray(phys)) return null;
  const items = emptyItems();
  fillItems(items, split.valid as unknown as Record<string, unknown[]>);
  items.physicalAssets = Array.isArray(phys) ? (phys.filter((x) => x && typeof x === "object") as Rec[]) : currentPhysical;
  const snaps = p.snapshots as { daily?: unknown; monthly?: unknown } | undefined;
  return {
    items,
    heldCount: split.pendingCount,
    labels: null, // 파일의 이름표·분류 표시는 내보내기 형식이라 저장 형식과 직접 비교하지 않는다
    daily: Array.isArray(snaps?.daily) ? (snaps.daily as Rec[]) : null,
    monthly: Array.isArray(snaps?.monthly) ? (snaps.monthly as Rec[]) : null,
  };
}

/** 지금 상태 → 비교 대상. extras = 저장소 기록 키 원문(collectLocalRaw().extras) */
export function previewSideFromCurrent(data: AssetData, heldCount: number, extras: Record<string, string>): PreviewSide {
  const items = emptyItems();
  for (const k of Object.keys(items) as (ItemColl | TxColl)[]) items[k] = ((data as unknown as Record<string, unknown[] | undefined>)[k] ?? []) as Rec[];
  return {
    items,
    heldCount,
    labels: labelsOf(extras),
    daily: parseJsonArray(extras[STORAGE_KEYS.dailySnapshots]),
    monthly: parseJsonArray(extras[STORAGE_KEYS.monthlySnapshots]),
  };
}

// ─── 비교 ──────────────────────────────────────────────────────────────────
export interface PreviewChange { field: string; label: string; from: string; to: string }
export interface PreviewItem {
  key: string;
  coll: ItemColl;
  collLabel: string;
  status: "removed" | "added" | "changed";
  name: string;
  /** 원화 환산 입력값 금액 — removed는 지금 값, added는 그 상태 값(changed는 0) */
  amount: number;
  changes: PreviewChange[];
}
export interface KindTotal { coll: ItemColl; label: string; now: number; then: number }
export interface KindGroup { coll: ItemColl; label: string; items: PreviewItem[]; sameCount: number }
export interface TxLine { coll: TxColl; label: string; now: number; then: number }

export interface RestorePreview {
  netNow: number;
  netThen: number;
  hasForeign: boolean;
  counts: { removed: number; added: number; changed: number };
  /** 사라짐 → 생김 → 값 다름 순(종류 구분 없음) */
  items: PreviewItem[];
  groups: KindGroup[];
  kindTotals: KindTotal[];
  txLines: TxLine[];
  /** 이름표·분류 표시·일별 기록이 다름 */
  sideChanged: boolean;
  heldThen: number;
  /** 지금과 같음(바꿀 것이 없음) */
  isSame: boolean;
}

export interface PreviewContext {
  rates: { USD: number; JPY: number };
  /** 순자산 계산 — computeNetAsset(...).netAsset 주입(이 파일은 React·컨텍스트에 의존하지 않는다) */
  netOf: (data: AssetData) => number;
}

const mulOf = (currency: unknown, rates: PreviewContext["rates"]) => (currency === "USD" ? rates.USD : currency === "JPY" ? rates.JPY / 100 : 1);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** 사용자 입력값 기준 금액(원화 환산) — 시세가 들어가지 않는다. 주식·코인은 매입금액(수량×매입가) */
export function inputAmount(coll: ItemColl, v: Rec, rates: PreviewContext["rates"]): number {
  switch (coll) {
    case "stocks": return num(v.quantity) * num(v.averagePrice) * mulOf(v.currency, rates);
    case "crypto": return num(v.quantity) * num(v.averagePrice);
    case "cash": return num(v.balance) * mulOf(v.currency, rates);
    case "loans": return num(v.balance);
    case "realEstate": case "physicalAssets": return num(v.currentValue);
  }
}

const FIELD_LABEL: Record<string, string> = {
  quantity: "수량", averagePrice: "매입가", purchasePrice: "매입가", purchaseDate: "매입일", currentValue: "평가액", balance: "잔액",
  name: "이름", type: "종류", category: "분류", ticker: "티커", currency: "통화", interestRate: "금리", startDate: "대출일", endDate: "만기일",
  tenantDeposit: "보증금", description: "메모", institution: "금융기관", broker: "증권사", address: "주소", exchange: "거래소", symbol: "심볼",
};
const fmtValue = (v: unknown): string => {
  if (v === undefined || v === null || v === "") return "없음";
  if (typeof v === "number") return v.toLocaleString("ko-KR");
  if (typeof v === "string") return v;
  if (typeof v === "boolean") return v ? "예" : "아니요";
  return JSON.stringify(v);
};

const idOf = (v: Rec) => String(v.id);
const rowKey = (v: Rec, k: string) => (typeof v[k] === "string" ? (v[k] as string) : "");

/** 그 상태의 행 중 지금과 다른(없거나 값이 다른) 행이 있는가 — 복원이 일별·월별 기록을 바꾸는지 판정 */
function rowsDiffer(now: Rec[] | null, then: Rec[] | null, key: string): boolean {
  if (!then || then.length === 0) return false;
  const byKey = new Map((now ?? []).map((r) => [rowKey(r, key), JSON.stringify(r)]));
  return then.some((r) => byKey.get(rowKey(r, key)) !== JSON.stringify(r));
}

/** 지금 → 그 상태 비교. 순수 함수 */
export function buildRestorePreview(now: PreviewSide, then: PreviewSide, ctx: PreviewContext): RestorePreview {
  const items: PreviewItem[] = [];
  const groups: KindGroup[] = [];
  const kindTotals: KindTotal[] = [];
  let hasForeign = false;
  for (const { coll, label } of ITEM_COLLS) {
    const a = now.items[coll];
    const b = then.items[coll];
    const bMap = new Map(b.map((v) => [idOf(v), v]));
    const aMap = new Map(a.map((v) => [idOf(v), v]));
    const groupItems: PreviewItem[] = [];
    let sameCount = 0;
    for (const v of a) {
      const other = bMap.get(idOf(v));
      const name = labelOf(coll as OverwriteColl, v);
      if (!other) { groupItems.push({ key: `${coll}:${idOf(v)}`, coll, collLabel: label, status: "removed", name, amount: inputAmount(coll, v, ctx.rates), changes: [] }); continue; }
      if (same(v, other, coll as OverwriteColl)) { sameCount++; continue; }
      const changes = diffFields(v, other, coll as OverwriteColl).map((field) => ({ field, label: FIELD_LABEL[field] ?? "내용", from: fmtValue(v[field]), to: fmtValue(other[field]) }));
      groupItems.push({ key: `${coll}:${idOf(v)}`, coll, collLabel: label, status: "changed", name: labelOf(coll as OverwriteColl, other), amount: 0, changes });
    }
    for (const v of b) {
      if (!aMap.has(idOf(v))) groupItems.push({ key: `${coll}:${idOf(v)}`, coll, collLabel: label, status: "added", name: labelOf(coll as OverwriteColl, v), amount: inputAmount(coll, v, ctx.rates), changes: [] });
    }
    // 시세·환율만 다른 항목은 same()이 제외하므로 changes가 빈 changed는 나오지 않는다
    items.push(...groupItems);
    const sum = (arr: Rec[]) => arr.reduce((s, v) => s + inputAmount(coll, v, ctx.rates), 0);
    const nowSum = sum(a);
    const thenSum = sum(b);
    if (nowSum !== 0 || thenSum !== 0 || a.length > 0 || b.length > 0) kindTotals.push({ coll, label, now: nowSum, then: thenSum });
    if (groupItems.length > 0 || sameCount > 0) groups.push({ coll, label, items: groupItems, sameCount });
    if (coll === "stocks" || coll === "cash") hasForeign = hasForeign || [...a, ...b].some((v) => v.currency === "USD" || v.currency === "JPY");
  }
  const order = { removed: 0, added: 1, changed: 2 } as const;
  const sorted = items.slice().sort((x, y) => order[x.status] - order[y.status]); // 안정 정렬 — 같은 상태 안에서는 종류·입력 순서 유지
  const counts = {
    removed: sorted.filter((i) => i.status === "removed").length,
    added: sorted.filter((i) => i.status === "added").length,
    changed: sorted.filter((i) => i.status === "changed").length,
  };
  const txLines: TxLine[] = TX_COLLS
    .map(({ coll, label }) => ({ coll, label, now: now.items[coll].length, then: then.items[coll].length }))
    .filter((t) => t.now !== t.then);
  const labelsDiffer = then.labels !== null && now.labels !== null && then.labels !== now.labels;
  const sideChanged = labelsDiffer || rowsDiffer(now.daily, then.daily, "date") || rowsDiffer(now.monthly, then.monthly, "month");
  const toData = (s: PreviewSide) => ({ ...s.items, yearlyNetAssets: [], lastUpdated: "", nickname: "" }) as unknown as AssetData;
  return {
    netNow: ctx.netOf(toData(now)),
    netThen: ctx.netOf(toData(then)),
    hasForeign,
    counts,
    items: sorted,
    groups,
    kindTotals,
    txLines,
    sideChanged,
    heldThen: then.heldCount,
    isSame: counts.removed + counts.added + counts.changed === 0 && txLines.length === 0 && !sideChanged,
  };
}

/** 1단계 카드 접근성·요약 문구용 — 0인 칩은 뺀다 */
export function summaryChips(p: Pick<RestorePreview, "counts" | "isSame">): { id: "removed" | "added" | "changed"; label: string; n: number }[] {
  const out: { id: "removed" | "added" | "changed"; label: string; n: number }[] = [];
  if (p.counts.removed > 0) out.push({ id: "removed", label: "사라져요", n: p.counts.removed });
  if (p.counts.added > 0) out.push({ id: "added", label: "생겨요", n: p.counts.added });
  if (p.counts.changed > 0) out.push({ id: "changed", label: "값이 달라요", n: p.counts.changed });
  return out;
}

/** 보관본의 자산 건수 — 읽힌 항목 합계(거래·연도별 제외) */
export function archiveAssetCount(side: PreviewSide): number {
  return ITEM_COLLS.reduce((n, { coll }) => n + side.items[coll].length, 0);
}
