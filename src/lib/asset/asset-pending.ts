/**
 * asset/asset-pending.ts (#534, 5.247)
 * 저장 데이터 읽기 내성 — 본 키(secretasset_asset_data)를 항목 단위로 나눠 읽는다.
 *  - 통과한 항목 = 유효(앱에 넘김), 실패한 항목 = 보류(pending, 원문 그대로 보관·재부착·동기화로 이동)
 *  - 전체를 읽을 수 없으면(JSON 불량·최상위가 객체 아님·배열 필드가 배열 아님·알 수 없는 모양) = 읽기 전용(unreadable)
 * 원칙: 값 치환(.catch)·zod 스키마 강화 없음. 기존 저장 키 스키마는 그대로, 새 키(secretasset.asset_data_unreadable)만 추가(C218).
 * asset-storage.ts·cash-tx-tags.ts·relink 등이 함께 쓰므로 asset-storage에 의존하지 않는다(순환 방지).
 */

import { z } from "zod";
import {
  cashSchema, cryptoSchema, loanSchema, realEstateSchema, yearlyNetAssetSchema,
} from "@/types/asset";
import { cashTransactionSchema, cryptoTransactionSchema, loanTransactionSchema, transactionSchema } from "@/types/transaction";
import { STORAGE_KEYS } from "@/lib/local-storage";

// 읽기 전용 완화 스키마 — superRefine 없이 ticker 빈 값 허용 (스크린샷 가져오기 경로 대응)
export const stockSchemaLoose = z.object({
  id: z.string(),
  category: z.enum(["domestic", "foreign", "irp", "isa", "pension", "unlisted"]),
  name: z.string(),
  ticker: z.string().optional().default(""),
  quantity: z.number(),
  averagePrice: z.number(),
  currentPrice: z.number(),
  currency: z.enum(["KRW", "USD", "JPY"]).default("KRW"),
  purchaseDate: z.string(),
  description: z.string().optional().default(""),
  baseDate: z.string().optional(),
  purchaseExchangeRate: z.number().optional(),
  broker: z.string().optional(),
  inactiveStatus: z.enum(["delisted", "halted"]).optional(),
  inactiveReason: z.string().optional(),
  inactiveCheckedAt: z.string().optional(),
  positionSource: z.enum(["manual", "computed"]).optional(),
  positionEffectiveDate: z.string().optional(),
});

/** 항목 단위로 나눠 읽는 배열 필드 10종 — 저장 순서(스키마 정의 순서)와 같게 둔다 */
export const COLLECTIONS = [
  "realEstate", "stocks", "crypto", "cash", "loans", "yearlyNetAssets",
  "transactions", "cashTransactions", "loanTransactions", "cryptoTransactions",
] as const;
export type Collection = (typeof COLLECTIONS)[number];

const ELEMENT_SCHEMAS: Record<Collection, z.ZodTypeAny> = {
  realEstate: realEstateSchema,
  stocks: stockSchemaLoose,
  crypto: cryptoSchema,
  cash: cashSchema,
  loans: loanSchema,
  yearlyNetAssets: yearlyNetAssetSchema,
  transactions: transactionSchema,
  cashTransactions: cashTransactionSchema,
  loanTransactions: loanTransactionSchema,
  cryptoTransactions: cryptoTransactionSchema,
};

export type PendingItems = Partial<Record<Collection, unknown[]>>;
export type ValidItems = Record<Collection, unknown[]>;

/** 병합 기준점 키 — asset-storage.collectAssetIds와 같은 규칙(연도별만 year 키) */
export const yearKey = (year: number) => `year:${year}`;

/** 항목의 동기화 키. id(문자열)가 없으면 null(연도별은 year가 숫자일 때 `year:` 키) */
export function pendingItemKey(collection: Collection, item: unknown): string | null {
  if (!item || typeof item !== "object") return null;
  const o = item as Record<string, unknown>;
  if (collection === "yearlyNetAssets") return typeof o.year === "number" ? yearKey(o.year) : null;
  return typeof o.id === "string" ? o.id : null;
}

export type MainRead =
  | { status: "empty"; raw: null | ""; valid: ValidItems; pending: PendingItems; pendingCount: 0; top: { lastUpdated: string; nickname: string } }
  | { status: "ok"; raw: string; valid: ValidItems; pending: PendingItems; pendingCount: number; top: { lastUpdated: string; nickname: string } }
  | { status: "unreadable"; raw: string; reason: string };

const emptyValid = (): ValidItems => Object.fromEntries(COLLECTIONS.map((c) => [c, []])) as unknown as ValidItems;

const KNOWN_TOP_KEYS = new Set<string>([...COLLECTIONS, "lastUpdated", "nickname", "physicalAssets"]);

/**
 * 객체(본 키 파싱 결과 또는 수신 payload의 assetData)를 항목 단위로 나눈다.
 * 객체가 아니거나 배열 필드가 배열이 아니면 null(= 읽을 수 없음). 호출측이 읽기 전용·가져오기 거부로 처리한다.
 */
export function splitAssetObject(obj: unknown): { valid: ValidItems; pending: PendingItems; pendingCount: number; top: { lastUpdated: string; nickname: string } } | null {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
  const o = obj as Record<string, unknown>;
  const valid = emptyValid();
  const pending: PendingItems = {};
  let pendingCount = 0;
  for (const col of COLLECTIONS) {
    const arr = o[col];
    if (arr === undefined) continue;
    if (!Array.isArray(arr)) return null;
    for (const item of arr) {
      const r = ELEMENT_SCHEMAS[col].safeParse(item);
      if (r.success) valid[col].push(r.data);
      else {
        (pending[col] ??= []).push(item);
        pendingCount++;
      }
    }
  }
  const top = {
    lastUpdated: typeof o.lastUpdated === "string" ? o.lastUpdated : "",
    nickname: typeof o.nickname === "string" ? o.nickname : "",
  };
  return { valid, pending, pendingCount, top };
}

/** 본 키 원문 → 상태. 순수 함수(저장소 접근 없음) */
export function classifyMainRaw(raw: string | null): MainRead {
  if (!raw) {
    return { status: "empty", raw: raw as null | "", valid: emptyValid(), pending: {}, pendingCount: 0, top: { lastUpdated: "", nickname: "" } };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { status: "unreadable", raw, reason: "json" };
  }
  const split = splitAssetObject(parsed);
  if (!split) return { status: "unreadable", raw, reason: "shape" };
  // 알 수 없는 모양(미래 포맷이 본 키를 감싼 경우 등) — 비어 있는 객체가 아닌데 아는 키가 하나도 없으면 읽을 수 없다고 본다
  const keys = Object.keys(parsed as Record<string, unknown>);
  if (keys.length > 0 && !keys.some((k) => KNOWN_TOP_KEYS.has(k))) return { status: "unreadable", raw, reason: "unknown-shape" };
  return { status: "ok", raw, valid: split.valid, pending: split.pending, pendingCount: split.pendingCount, top: split.top };
}

// ─── 읽기 전용 상태의 보관본(C5) ────────────────────────────────────────────
// 점 접두 — clearAssetData(secretasset_ 삭제)에 걸리지 않고 구버전 롤백에도 남는다(실물 분리 키 선례). "모든 데이터 삭제"에서만 지운다.

/** 읽기 전용 진입 시 원문을 1회 복사한다(이미 보관본이 있으면 건드리지 않는다). 실패하면 false */
function copyUnreadableOnce(raw: string): boolean {
  try {
    if (localStorage.getItem(STORAGE_KEYS.assetDataUnreadable) !== null) return true;
    localStorage.setItem(STORAGE_KEYS.assetDataUnreadable, raw);
    return true;
  } catch {
    return false;
  }
}

/** 현재 저장소의 본 키를 읽어 상태를 돌려준다. 읽기 전용이면 보관본을 1회 만든다 */
export function readMain(): MainRead {
  if (typeof window === "undefined") return classifyMainRaw(null);
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEYS.assetData);
  } catch {
    return classifyMainRaw(null);
  }
  const r = classifyMainRaw(raw);
  if (r.status === "unreadable") copyUnreadableOnce(r.raw);
  return r;
}

/** 전체 읽기 실패 상태인가(저장·push·자동 pull 차단 기준) */
export function isAssetDataUnreadable(): boolean {
  return readMain().status === "unreadable";
}

/** 보류 항목 건수(전체 실패는 0 — 별도 상태) */
export function getPendingCount(): number {
  const r = readMain();
  return r.status === "ok" ? r.pendingCount : 0;
}

/** '존재' 판정용 보류 건수 — 전체 실패도 1로 본다(hasAnyAssets·공유 확인·고아 판정이 빈 데이터로 오판하지 않게) */
export function getHeldCount(): number {
  const r = readMain();
  if (r.status === "unreadable") return 1;
  return r.status === "ok" ? r.pendingCount : 0;
}

/** 보류 항목의 동기화 키(id 또는 `year:`) — collection을 주면 그 배열만. id 없는 원문은 제외 */
export function getHeldIds(collection?: Collection): Set<string> {
  const out = new Set<string>();
  const r = readMain();
  if (r.status !== "ok") return out;
  for (const col of COLLECTIONS) {
    if (collection && col !== collection) continue;
    for (const item of r.pending[col] ?? []) {
      const k = pendingItemKey(col, item);
      if (k) out.add(k);
    }
  }
  return out;
}

/** PendingItems에서 id가 있는 항목의 동기화 키 목록 */
export function pendingKeys(pending: PendingItems): string[] {
  const out: string[] = [];
  for (const col of COLLECTIONS) for (const item of pending[col] ?? []) {
    const k = pendingItemKey(col, item);
    if (k) out.push(k);
  }
  return out;
}

export function pendingTotal(pending: PendingItems): number {
  return COLLECTIONS.reduce((n, c) => n + (pending[c]?.length ?? 0), 0);
}

/**
 * 유효 항목 배열 뒤에 보류 원문을 그대로 붙인다(C2). 유효 항목과 키가 겹치면 유효 우선(보류 쪽 제외).
 * 순서가 바뀌는 것(보류가 끝으로 감)은 손실이 아니다. 반환은 컬렉션별 새 배열(입력 불변).
 */
export function attachPending<T extends Record<string, unknown>>(data: T, pending: PendingItems): T {
  const out: Record<string, unknown> = { ...data };
  for (const col of COLLECTIONS) {
    const extra = pending[col];
    if (!extra || extra.length === 0) continue;
    const base = Array.isArray(data[col]) ? (data[col] as unknown[]) : [];
    const have = new Set<string>();
    for (const item of base) {
      const k = pendingItemKey(col, item);
      if (k) have.add(k);
    }
    const add = extra.filter((item) => {
      const k = pendingItemKey(col, item);
      return k === null || !have.has(k);
    });
    out[col] = [...base, ...add];
  }
  return out as T;
}

/**
 * pull 병합 — 수신 보류(remote)와 이 기기의 보류(local)를 합친다(C3).
 *  - 키 있음: 수신(유효·보류)에 있으면 수신 우선, 없고 기준점에도 있으면 원격에서 삭제된 것이라 제외, 기준점에도 없으면 이 기기 신규라 유지
 *  - 키 없음(id 없는 원문): 원격 원문과 JSON 문자열이 같은 것이 없으면 로컬 것을 유지
 * kept = 로컬에서 되살린 건수(호출측이 재-push 판단에 쓴다)
 */
export function mergePending(
  local: PendingItems,
  remote: PendingItems,
  remoteValidKeys: ReadonlySet<string>,
  syncedIds: ReadonlySet<string>,
): { pending: PendingItems; kept: number } {
  const out: PendingItems = {};
  let kept = 0;
  for (const col of COLLECTIONS) {
    const r = remote[col] ?? [];
    const l = local[col] ?? [];
    const remoteKeys = new Set<string>(remoteValidKeys);
    const remoteRaw = new Set<string>();
    for (const item of r) {
      const k = pendingItemKey(col, item);
      if (k) remoteKeys.add(k); else remoteRaw.add(safeStringify(item));
    }
    const merged = [...r];
    for (const item of l) {
      const k = pendingItemKey(col, item);
      if (k === null) {
        if (!remoteRaw.has(safeStringify(item))) { merged.push(item); kept++; }
      } else if (!remoteKeys.has(k) && !syncedIds.has(k)) {
        merged.push(item);
        kept++;
      }
    }
    if (merged.length > 0) out[col] = merged;
  }
  return { pending: out, kept };
}

function safeStringify(v: unknown): string {
  try { return JSON.stringify(v) ?? ""; } catch { return ""; }
}
