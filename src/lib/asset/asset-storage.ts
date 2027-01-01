"use client";

import { encryptShare, decryptShare } from "@/lib/asset/share-crypto";
import { z } from "zod";
import { kstTodayString } from "@/lib/asset/import-inherit";
import { AssetData, assetDataSchema, physicalAssetSchema, PHYSICAL_ASSET_TYPES, type PhysicalAsset, AssetSnapshots, DailyArchive, DailyAssetSnapshot, MonthlyAssetSnapshot } from "@/types/asset";
import { readDailyArchive, writeDailyArchive, mergeDailyArchives, archiveDailySnapshots, listArchivedDates } from "@/lib/asset/snapshot-archive";
import { markBackedUp } from "@/lib/asset/backup-status";
import { transactionSchema } from "@/types/transaction";
import LZString from "lz-string";
import { STORAGE_KEYS, STORAGE_KEY_PREFIXES } from "@/lib/local-storage";
import { registerMigrationPreserve } from "@/lib/one-time-migrations";
import { getProfitBasis, setProfitBasis, type ProfitBasis } from "@/lib/finance/profit-utils";
import { persistNickname } from "@/hooks/use-nickname";
import { cryptoExchanges } from "@/config/asset-options";
import { pruneMonthlySnapshots } from "@/lib/report/settlement";
import { applyIncomingStockLabels, readStockLabelsForExport } from "@/lib/asset/stock-labels";
import { applyIncomingCashTxTags, readCashTxTagsForExport } from "@/lib/asset/cash-tx-tags";
import {
  attachPending, classifyMainRaw, COLLECTIONS, pendingItemKey, getHeldCount, getHeldIds, mergePending, pendingKeys, pendingTotal, readMain,
  splitAssetObject, stockSchemaLoose, yearKey, type PendingItems,
} from "@/lib/asset/asset-pending";

// 구버전 스크린샷 임포트가 저장한 영문 거래소 값("upbit") → 한글 라벨("업비트") 매핑
// (수동 입력·신규 임포트는 한글 라벨을 저장하므로, 옛 영문 값만 정규화하여 통일)
const CRYPTO_EXCHANGE_VALUE_TO_LABEL: Record<string, string> = Object.fromEntries(
  cryptoExchanges.map((ex) => [ex.value, ex.label])
);
export { STORAGE_KEYS, migrateStorageKeys } from "@/lib/local-storage";
export const DEFAULT_EXCHANGE_RATE = 1380;

const assetDataSchemaLoose = assetDataSchema.omit({ stocks: true }).extend({
  stocks: z.array(stockSchemaLoose).default([]),
  transactions: z.array(transactionSchema).default([]),
});

// ─── 기본 자산 데이터 ───────────────────────────────────────────────────────
const EMPTY_ASSET_DATA: AssetData = {
  realEstate: [],
  stocks: [],
  crypto: [],
  cash: [],
  loans: [],
  yearlyNetAssets: [],
  transactions: [],
  cashTransactions: [],
  loanTransactions: [],
  cryptoTransactions: [],
  lastUpdated: "",
  nickname: "",
};

/** 6개 카테고리(부동산·주식·코인·현금·대출·실물) 중 1건이라도 있으면 true. 배열 존재 전제(실물은 undefined 허용) — 원본 JSON은 정규화 후 호출 */
export function hasAnyAssets(
  d: Pick<AssetData, "realEstate" | "stocks" | "crypto" | "cash" | "loans"> & { physicalAssets?: unknown[] },
  heldCount: number = getHeldCount(),
): boolean {
  // 보류 항목(읽지 못해 원문으로 보관 중인 항목)·전체 읽기 실패도 '자산 있음'으로 본다(G2) — 빈 화면·웰컴·첫 사용자 흐름으로 빠지지 않게
  return d.realEstate.length + d.stocks.length + d.crypto.length + d.cash.length + d.loans.length + (d.physicalAssets?.length ?? 0) + heldCount > 0;
}

// ─── 실물 자산 분리 키(#58) ─────────────────────────────────────────────────
// 실물 배열은 본 키(secretasset_asset_data)에 두지 않고 `secretasset.physical_assets`에 둔다 —
// 구버전이 본 키를 zod strip으로 읽고 다시 저장해도, 동기화 pull의 clearAssetData(secretasset_*)가 돌아도 지워지지 않게 하려는 것.
// 메모리·Context·동기화·백업 payload에서는 getAssetData가 이 키를 assetData.physicalAssets로 합쳐 준다.
// 규칙: physicalAssets === undefined → 분리 키를 **손대지 않는다**(전개 누락·구버전 payload가 실물을 지우지 않는 안전 기본값),
//       [] → 삭제 의도로 [] 기록. 호출부별 개별 처리 없이 saveAssetData/saveAssetDataRaw 두 곳에서만 처리한다.

/** 읽기 정규화 — 항목 단위 완화 파싱(모르는 type→other, 미래 필드 보존). 파싱 실패 항목도 id가 있으면 원본 유지(영구 소실 차단) */
function normalizePhysical(arr: unknown[]): PhysicalAsset[] {
  const out: PhysicalAsset[] = [];
  for (const item of arr) {
    const r = physicalAssetSchema.safeParse(item);
    if (r.success) out.push(r.data);
    else if (item && typeof item === "object" && typeof (item as { id?: unknown }).id === "string") out.push(item as PhysicalAsset);
  }
  return out;
}

/** 분리 키 읽기 — 키가 없거나 배열이 아니면 undefined */
export function readPhysicalAssets(): PhysicalAsset[] | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.physicalAssets);
    if (raw === null) return undefined;
    const v = JSON.parse(raw);
    return Array.isArray(v) ? normalizePhysical(v) : undefined;
  } catch {
    return undefined;
  }
}

/** 분리 키 쓰기(undefined면 무변경). 실패 시 throw — 호출한 저장 함수가 false로 처리 */
function writePhysicalAssets(arr: PhysicalAsset[] | undefined): void {
  if (arr === undefined) return;
  const next = normalizePhysical(arr);
  // C10(#534): 읽기는 모르는 type을 other(기타)로 보여 주되, 쓸 때는 저장소의 원래 type 문자열을 지킨다 —
  // 사용자가 type을 바꾸지 않은 항목(메모리 값이 other)이 신버전이 쓴 type을 잃지 않게 한다. 표시는 현행 그대로.
  const unknownTypes = readUnknownPhysicalTypes();
  const out = unknownTypes.size === 0
    ? next
    : next.map((p) => (p.type === "other" && unknownTypes.has(p.id) ? ({ ...p, type: unknownTypes.get(p.id) } as PhysicalAsset) : p));
  setItemRelievingArchive(STORAGE_KEYS.physicalAssets, JSON.stringify(out));
}

/** 분리 키 원문에서 '이 버전이 모르는 type 문자열'을 가진 항목의 id → type */
function readUnknownPhysicalTypes(): Map<string, string> {
  const out = new Map<string, string>();
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.physicalAssets);
    if (!raw) return out;
    const v = JSON.parse(raw);
    if (!Array.isArray(v)) return out;
    for (const item of v) {
      const o = item as { id?: unknown; type?: unknown } | null;
      if (o && typeof o.id === "string" && typeof o.type === "string" && !(PHYSICAL_ASSET_TYPES as readonly string[]).includes(o.type)) out.set(o.id, o.type);
    }
  } catch { /* 읽을 수 없으면 보존 대상 없음 */ }
  return out;
}

/** 분리 키 명시 삭제 — 모든 데이터 삭제·공유 반영·데모 주입 등 "교체" 의미의 경로 전용 */
export function clearPhysicalAssets(): void {
  if (typeof window === "undefined") return;
  try { localStorage.removeItem(STORAGE_KEYS.physicalAssets); } catch { /* ignore */ }
}

/** 본 키에 새기면 안 되는 필드(physicalAssets)를 떼어낸다 */
function splitPhysical<T extends { physicalAssets?: unknown }>(data: T): { rest: Omit<T, "physicalAssets">; physical: PhysicalAsset[] | undefined } {
  const { physicalAssets, ...rest } = data;
  return { rest, physical: physicalAssets as PhysicalAsset[] | undefined };
}

/** 본 키에 원문 문자열을 쓴다 — getAssetData 안의 하위 호환 이관 전용(원문 전체 재기록이라 보류 항목도 그대로). 읽기 전용 상태에서는 부르지 않는다 */
function setMainKeyRaw(json: string): void {
  setItemRelievingArchive(STORAGE_KEYS.assetData, json);
}

/**
 * 본 키 읽기(#534) — 항목 단위로 나눠 통과한 항목만 돌려준다. 읽지 못한 항목(보류)은 저장소에 원문으로 남고
 * saveAssetData가 쓸 때마다 다시 붙는다. 전체를 읽을 수 없으면(unreadable) 빈 데이터를 돌려주되 저장·동기화는 막힌다(getAssetReadStatus).
 * 반환 타입은 그대로라 호출처는 그대로다.
 */
export function getAssetData(): AssetData {
  if (typeof window === "undefined") return EMPTY_ASSET_DATA;
  try {
    const main = readMain();
    if (main.status === "unreadable") {
      console.error("Failed to load asset data: 읽기 전용(원문 보관 중)", main.reason);
      return EMPTY_ASSET_DATA;
    }
    const valid = main.valid;
    if (seenMain() === null) markMainSeen(); // 이 탭의 첫 읽기 — 이후 저장 때 다른 탭 변경을 알아채는 기준
    let nickname = main.top.nickname;

    // 하위 호환 마이그레이션: 기존 secretasset_nickname 단독 키가 존재하고, nickname이 없거나 비어있는 경우
    const legacyNickname = localStorage.getItem(STORAGE_KEYS.nickname);
    const needNickname = !!legacyNickname && !nickname;

    // 하위 호환 마이그레이션: 구버전 스크린샷 임포트가 저장한 영문 거래소 값 → 한글 라벨 정규화
    const fixExchange = (c: unknown): boolean => {
      const o = c as { exchange?: unknown } | null;
      if (!o || typeof o.exchange !== "string" || !o.exchange) return false;
      const label = CRYPTO_EXCHANGE_VALUE_TO_LABEL[o.exchange];
      return !!label && label !== o.exchange;
    };
    const needExchange = [...(valid.crypto as unknown[]), ...(main.pending.crypto ?? [])].some(fixExchange);

    if (needNickname || needExchange) {
      // 원문 전체를 고쳐 다시 쓴다(보류 항목 포함, 무손실). 키가 없으면(empty) 빈 데이터 골격에 닉네임만 얹는다(종전 동작)
      const parsed: any = main.status === "ok" ? JSON.parse(main.raw) : { ...EMPTY_ASSET_DATA };
      if (needNickname) {
        parsed.nickname = legacyNickname;
        nickname = legacyNickname as string;
      }
      if (needExchange && Array.isArray(parsed.crypto)) {
        for (const c of parsed.crypto) {
          if (fixExchange(c)) c.exchange = CRYPTO_EXCHANGE_VALUE_TO_LABEL[c.exchange];
        }
        for (const c of valid.crypto as { exchange?: string }[]) {
          if (fixExchange(c)) c.exchange = CRYPTO_EXCHANGE_VALUE_TO_LABEL[c.exchange as string];
        }
      }
      try {
        setMainKeyRaw(JSON.stringify(parsed));
        if (needNickname) localStorage.removeItem(STORAGE_KEYS.nickname);
      } catch { /* ignore */ }
    }

    // 본 키에 (구버전·오염으로) physicalAssets가 있어도 분리 키가 정본 — 본 키 값은 무시
    const base = { ...valid, lastUpdated: main.top.lastUpdated, nickname } as unknown as AssetData;
    const physical = readPhysicalAssets();
    return physical === undefined ? base : { ...base, physicalAssets: physical };
  } catch (error) {
    console.error("Failed to load asset data:", error);
    return EMPTY_ASSET_DATA;
  }
}

/** 읽기 상태 — 정상 / 보류 N건 / 전체 읽기 실패(읽기 전용). 안내(S1·S2)와 저장·동기화 차단의 단일 출처 */
/**
 * 보류 항목(이 버전이 읽지 못한 자산)이 있으면 true — 기간 증감·원인 분해·기록 대비 증감은 유효 항목만의 값이라
 * 과거 전체 기록과 비교하면 오귀속이 된다(#534 M2, C209/C210). 증감을 그리는 모든 화면이 이 한 함수로 판정한다.
 */
export function hasHeldItems(): boolean {
  return getAssetReadStatus().pendingCount > 0;
}

/**
 * 구간 시작일(KST YYYY-MM-DD) 뒤에 보관본 복원·백업 파일 불러오기로 저장 상태를 통째로 바꿨는가(5.250, #542, C220).
 * 그 구간의 증감은 '바꾸기 전 기록 → 바꾼 뒤 상태'의 차이라 매수·매도 같은 사용자 행동으로 귀속하면 틀린다 — 홈이 증감·원인 줄을 숨긴다.
 * 판정은 바꾸기 직전에 쌓는 보관 항목(reason restore·import·share)의 시각만 본다. 새 저장 0. 다음 날부터는 바꾼 뒤 기록이 시작점이라 평소대로.
 * 5.251(#548): 공유 받기(share)도 통째 교체라 포함. connect는 스냅숏을 병합(keepLocalSnapshots)하고 같은 금고 재연결에도 붙어 제외한다.
 */
const REPLACE_REASONS: readonly string[] = ["restore", "import", "share"];
/** 복원·불러오기 보관 항목의 KST 날짜(YYYY-MM-DD) 목록 — 순수 */
export function replaceDatesOf(entries: readonly Pick<ArchiveEntry, "at" | "reason">[]): string[] {
  const out: string[] = [];
  for (const e of entries) {
    if (!e.reason || !REPLACE_REASONS.includes(e.reason)) continue;
    const ms = Date.parse(String(e.at));
    if (!Number.isNaN(ms)) out.push(kstTodayString(ms));
  }
  return out;
}
/**
 * 바꾼 날짜가 구간 (from, to] 안에 있는가(5.250, #545) — 순수. from·to는 `YYYY-MM-DD`·`YYYY-MM`·`YYYY` 어느 단위든 되고 그 길이만큼만 비교한다
 * (월 막대 `2026-11`→`2026-12`, 연 막대 `2025`→`2026`). to 없음 = 지금까지. from 당일(같은 달·해)에 바꾼 것은 시작 기록에 이미 반영돼 제외.
 */
export function replacedWithin(dates: readonly string[], from: string, to?: string): boolean {
  return dates.some((d) => d.slice(0, from.length) > from && (to === undefined || d.slice(0, to.length) <= to));
}
export function replacedAfter(entries: readonly Pick<ArchiveEntry, "at" | "reason">[], fromDate: string): boolean {
  return replacedWithin(replaceDatesOf(entries), fromDate);
}
/** 이 기기 보관본에 남아 있는 복원·불러오기 날짜 — 화면은 useReplaceDates로 읽는다(기록이 바뀔 때만 다시 읽음) */
export function getReplaceDates(): string[] {
  return typeof window === "undefined" ? [] : replaceDatesOf(readArchive());
}
export function hasReplacedSince(fromDate: string): boolean {
  return replacedWithin(getReplaceDates(), fromDate);
}

export function getAssetReadStatus(): { status: "ok" | "unreadable"; pendingCount: number } {
  const r = readMain();
  return r.status === "unreadable" ? { status: "unreadable", pendingCount: 0 } : { status: "ok", pendingCount: r.pendingCount };
}

/** 지금 보류 중인 항목 원문(컬렉션별). 전체 읽기 실패·보류 없음이면 빈 객체 */
export function readPendingItems(): PendingItems {
  const r = readMain();
  return r.status === "ok" ? r.pending : {};
}

export { getHeldIds, getHeldCount, isAssetDataUnreadable, getPendingCount } from "@/lib/asset/asset-pending";

// ─── 본 키 쓰기 정본(G1) — 본 키(secretasset_asset_data)의 쓰기는 이 헬퍼 한 곳을 거친다 ──────────
// (getAssetData의 이관 2곳은 원문 전체 재기록, one-time-migrations의 고아 거래 정리는 원문 전체 재기록으로 무손실 — grep 테스트가 호출처 목록을 단정한다)
interface SaveOptions {
  /** pull·가져오기가 들고 온 보류 원문 — 주면 저장소의 현재 보류 대신 이것을 붙인다(clearAssetData가 본 키까지 지운 뒤 저장하므로) */
  pending?: PendingItems;
  /** 교체 의미(공유 반영·가져오기) — 읽기 전용 상태에서도 쓰되 현재 보류를 붙이지 않는다. **보관본 복사(preserveLocalRawBeforeReplace)가 끝난 뒤에만** 쓴다 */
  replace?: boolean;
}

function commitMainKey(
  build: (pending: PendingItems) => Record<string, unknown>,
  physical: PhysicalAsset[] | undefined,
  { pending, replace }: SaveOptions = {},
): void {
  const main = readMain();
  // 전체 읽기 실패 = 읽기 전용: 본 키 원문을 지키려고 쓰기를 거부한다(교체 의미일 때만 예외)
  if (main.status === "unreadable" && !replace) throw new Error("읽기 전용 상태(원문 보관 중)라 저장하지 않았어요");
  const held: PendingItems = pending ?? (replace || main.status !== "ok" ? {} : main.pending);
  const payload = build(held);
  writePhysicalAssets(physical); // 분리 키 먼저 → 본 키 (실패하면 본 키는 그대로)
  setMainKeyRaw(JSON.stringify(pendingTotal(held) > 0 ? attachPending(payload, held) : payload));
  markMainSeen();
}

// ─── 여러 탭(대표 조건 ④) ──────────────────────────────────────────────────
// 탭마다 '이 탭이 마지막으로 본·쓴 본 키 원문'을 기억한다. 낡은 탭이 저장할 때 현재 본 키가 그와 다르면(다른 탭이 pull·편집으로 바꿈)
// ① 현재 원문을 위험 보관에 남기고 ② 항목 단위 3자 병합(기준=이 탭이 본 원문, 내 것=저장하려는 값, 상대=현재 원문)으로 다른 탭의 변경을 살려 쓴다 —
// 병합 없이 덮으면 다른 기기 변경을 되돌린 상태가 공유 버전 키로 이어진 push를 통과해 서버에 퍼질 수 있다. 확인창은 두지 않는다.
let lastSeenMain: string | null = null;
let lastSeenPhysical: string | null = null; // 실물 분리 키 원문도 같이 기억한다(saveAssetData가 함께 쓰는 키는 본 키·실물 키 둘뿐)
let lastSeenStore: Storage | null = null; // 저장소 객체가 바뀌면(테스트의 가짜 저장소 교체) 기억을 버린다
const seenMain = (): string | null => { try { if (lastSeenStore !== localStorage) { lastSeenStore = localStorage; lastSeenMain = null; lastSeenPhysical = null; } } catch { return null; } return lastSeenMain; };
/** 이 탭이 지금 본 키·실물 키 원문을 '본 것'으로 기록(상태를 저장소에서 다시 읽는 지점에서 호출) */
export function markMainSeen(): void {
  try { seenMain(); lastSeenMain = localStorage.getItem(STORAGE_KEYS.assetData); lastSeenPhysical = localStorage.getItem(STORAGE_KEYS.physicalAssets); } catch { /* ignore */ }
}

/** 부모-자식 관계(저장 스키마의 참조 필드). 병합 결과에서 부모가 없어진 자식은 부모를 되살린다(고아 0) */
const PARENT_LINKS: { child: (typeof COLLECTIONS)[number]; field: string; parent: (typeof COLLECTIONS)[number] }[] = [
  { child: "transactions", field: "stockId", parent: "stocks" },
  { child: "cashTransactions", field: "cashId", parent: "cash" },
  { child: "loanTransactions", field: "loanId", parent: "loans" },
  { child: "cryptoTransactions", field: "cryptoId", parent: "crypto" },
  { child: "loans", field: "linkedRealEstateId", parent: "realEstate" },
  { child: "loans", field: "linkedCashId", parent: "cash" },
  { child: "loans", field: "linkedStockId", parent: "stocks" },
];

/** 한 목록의 3자 병합 — 이 탭이 건드리지 않은 항목은 현재(다른 탭) 값, 이 탭의 편집·신규·삭제는 유지, 다른 탭이 더한 항목은 살린다 */
function mergeList(inc: unknown[], base: Map<string, unknown>, cur: Map<string, unknown>, keyOf: (it: unknown) => string | null): unknown[] {
  const seen = new Set<string>();
  const result: unknown[] = [];
  for (const it of inc) {
    const k = keyOf(it);
    if (!k) { result.push(it); continue; }
    seen.add(k);
    const b = base.get(k);
    if (b !== undefined && JSON.stringify(b) === JSON.stringify(it)) {
      const c = cur.get(k); // 이 탭이 건드리지 않음 → 다른 탭의 값(다른 탭이 지웠으면 지운 채로)
      if (c !== undefined) result.push(c);
    } else result.push(it);
  }
  for (const [k, c] of cur) if (!seen.has(k) && !base.has(k)) result.push(c); // 다른 탭이 새로 더한 항목
  return result;
}

/**
 * 낡은 탭 저장 병합 — 본 키(10개 컬렉션 + 닉네임)와 실물 분리 키를 항목 id 기준 3자 병합한다.
 *  - 컬렉션·실물: mergeList. 닉네임: 이 탭이 안 바꿨으면 다른 탭 값.
 *  - 고아 0(데이터 보존 우선): 병합 뒤 부모가 없어진 자식(거래·대출 연결)은 부모 항목을 되살린다(이 탭 값 → 현재 값 → 기준 값 순). 삭제 충돌에서는 삭제보다 보존을 택한다 — 의도한 삭제가 되살아날 수 있어도 직전 원문은 위험 보관에 이미 남아 있다.
 *  - 보류(읽지 못한 항목)는 저장 때 현재 저장소 것이 다시 붙으므로 병합 대상이 아니다(부모 존재 판정에는 포함).
 */
export function mergeOtherTabChanges(
  incoming: Record<string, unknown>, baseRaw: string | null, currentRaw: string | null,
  physical?: { incoming: unknown[] | undefined; baseRaw: string | null; currentRaw: string | null },
): { data: Record<string, unknown>; physical: unknown[] | undefined } {
  const physIn = physical?.incoming;
  let baseS: ReturnType<typeof splitAssetObject> = null, curS: ReturnType<typeof splitAssetObject> = null;
  try { if (baseRaw && currentRaw) { baseS = splitAssetObject(JSON.parse(baseRaw)); curS = splitAssetObject(JSON.parse(currentRaw)); } } catch { /* 병합 불가 — 아래에서 원본 유지 */ }
  const out: Record<string, unknown> = { ...incoming };
  if (baseS && curS) {
    const mapOf = (col: (typeof COLLECTIONS)[number], list: unknown[]) => { const m = new Map<string, unknown>(); for (const it of list) { const k = pendingItemKey(col, it); if (k) m.set(k, it); } return m; };
    const baseMaps = {} as Record<string, Map<string, unknown>>, curMaps = {} as Record<string, Map<string, unknown>>;
    for (const col of COLLECTIONS) {
      baseMaps[col] = mapOf(col, baseS.valid[col] as unknown[]);
      curMaps[col] = mapOf(col, curS.valid[col] as unknown[]);
      const inc = incoming[col];
      if (Array.isArray(inc)) out[col] = mergeList(inc, baseMaps[col], curMaps[col], (it) => pendingItemKey(col, it));
    }
    // 닉네임 — 이 탭이 안 바꿨으면 다른 탭 값
    if (incoming.nickname === baseS.top.nickname && typeof curS.top.nickname === "string") out.nickname = curS.top.nickname;
    // 고아 0 — 부모 되살리기
    const heldKeys = new Set<string>();
    for (const col of COLLECTIONS) for (const it of curS.pending[col] ?? []) { const k = pendingItemKey(col, it); if (k) heldKeys.add(`${col}:${k}`); }
    for (const { child, field, parent } of PARENT_LINKS) {
      const kids = out[child];
      const parents = out[parent];
      if (!Array.isArray(kids) || !Array.isArray(parents)) continue;
      const have = new Set((parents as { id?: unknown }[]).map((p) => String(p.id)));
      for (const kid of kids as Record<string, unknown>[]) {
        const pid = kid[field];
        if (typeof pid !== "string" || !pid || have.has(pid) || heldKeys.has(`${parent}:${pid}`)) continue;
        const found = (mapOf(parent, incoming[parent] as unknown[]).get(pid)) ?? curMaps[parent].get(pid) ?? baseMaps[parent].get(pid);
        if (found !== undefined) { (parents as unknown[]).push(found); have.add(pid); }
      }
    }
  }
  // 실물 분리 키
  let physOut = physIn;
  if (physIn && physical) {
    try {
      const parse = (raw: string | null) => (raw ? (JSON.parse(raw) as unknown) : null);
      const b = parse(physical.baseRaw), c = parse(physical.currentRaw);
      if (Array.isArray(b) && Array.isArray(c)) {
        const m = (list: unknown[]) => { const mm = new Map<string, unknown>(); for (const it of list) { const id = (it as { id?: unknown } | null)?.id; if (typeof id === "string") mm.set(id, it); } return mm; };
        physOut = mergeList(physIn, m(normalizePhysical(b)), m(normalizePhysical(c)), (it) => { const id = (it as { id?: unknown } | null)?.id; return typeof id === "string" ? id : null; });
      }
    } catch { /* 병합 불가 — 이 탭 값 유지(직전 원문은 위험 보관에 있다) */ }
  }
  return { data: out, physical: physOut };
}

export function saveAssetData(data: AssetData, opts: SaveOptions = {}): boolean {
  if (typeof window === "undefined") return false;
  try {
    const { rest, physical } = splitPhysical(data);
    let validated = assetDataSchemaLoose.parse(rest);
    validated.lastUpdated = new Date().toISOString();
    const seen = seenMain();
    let physicalToWrite = physical;
    if (!opts.pending && !opts.replace && seen !== null) {
      const current = localStorage.getItem(STORAGE_KEYS.assetData);
      const currentPhys = localStorage.getItem(STORAGE_KEYS.physicalAssets);
      if ((current && current !== seen) || currentPhys !== lastSeenPhysical) {
        preserveLocalRawBeforeReplace("risk", "tab-merge"); // 실패해도 아래 병합이 다른 탭 변경을 살린다
        const merged = mergeOtherTabChanges(validated as unknown as Record<string, unknown>, seen, current, { incoming: physical, baseRaw: lastSeenPhysical, currentRaw: currentPhys });
        validated = merged.data as unknown as typeof validated;
        physicalToWrite = merged.physical as PhysicalAsset[] | undefined;
      }
    }
    commitMainKey(() => validated, physicalToWrite, opts);
    markMainSeen();
    return true;
  } catch (error) {
    console.error("Failed to save asset data:", error);
    return false;
  }
}

// 스냅샷 수집 정본 — 내보내기·동기화·공유가 모두 이 함수를 쓴다(수집 로직 중복 금지).
// 공유 토큰(packV7)은 daily/monthly의 netAsset·financialAsset만 축약 인코딩하므로
// dailyArchive·v2 enrich는 자동으로 빠진다(URL 길이 제약, 의도된 동작).
export function collectSnapshotsFromStorage(): AssetSnapshots {
  try {
    const rawDaily = localStorage.getItem(STORAGE_KEYS.dailySnapshots);
    const rawMonthly = localStorage.getItem(STORAGE_KEYS.monthlySnapshots);
    const archive = readDailyArchive();
    return {
      daily: rawDaily ? JSON.parse(rawDaily) : [],
      monthly: rawMonthly ? JSON.parse(rawMonthly) : [],
      ...(Object.keys(archive).length > 0 ? { dailyArchive: archive } : {}),
    };
  } catch {
    return { daily: [], monthly: [] };
  }
}

// 내보내기·클라우드 동기화 공용 페이로드 빌더 (assetData + 스냅샷 + 옵션 + 닉네임)
export function buildExportPayload(): Record<string, unknown> {
  // 보류 항목(읽지 못한 항목)의 원문도 함께 싣는다(C3) — 다른 기기·백업 파일에서 최신 버전이 다시 읽을 수 있게 한다
  const assetData = attachPending(getAssetData(), readPendingItems());
  const snapshots = collectSnapshotsFromStorage();
  const hasSnapshots = snapshots.daily.length > 0 || snapshots.monthly.length > 0;
  const profitBasis = getProfitBasis();
  const nickname = assetData.nickname || undefined;
  // 주식 이름표(#239)는 assetData 밖 최상위 필드 — 로컬 키가 없거나 읽지 못하면 필드를 넣지 않는다(받는 쪽은 필드 없음 = 로컬 유지)
  const stockLabels = readStockLabelsForExport();
  // 현금 거래 분류 표시(#329)도 최상위 필드 — 살아 있는 현금 거래와 조인한 값만 싣는다(고아·다른 금고의 옛 표시가 넘어가지 않게). 실을 것이 없으면 필드 없음
  const cashTxTags = readCashTxTagsForExport(assetData.cashTransactions ?? []);
  return { assetData, ...(hasSnapshots ? { snapshots } : {}), profitBasis, ...(nickname ? { nickname } : {}), ...(stockLabels ? { stockLabels } : {}), ...(cashTxTags ? { cashTxTags } : {}) };
}

// 화면(React state)과 저장소(localStorage)가 갈라진 순간의 항목 건수 지문.
// 시세·baseDate·lastUpdated 같은 파생 필드는 정상적으로도 어긋나므로 **건수만** 본다(오탐 방지).
const itemCountFingerprint = (d: AssetData): string => [
  d.realEstate, d.stocks, d.crypto, d.cash, d.loans,
  d.transactions, d.cashTransactions, d.loanTransactions, d.cryptoTransactions, d.physicalAssets,
].map((arr) => arr?.length ?? 0).join(",");

// 백업은 localStorage(getAssetData)를 뜨지만 화면은 React state를 렌더한다 — 둘은 CRUD마다
// setAssetData+saveAssetData 쌍으로 수동 정합되고, 같은 탭 pull은 storage 이벤트를 발화시키지
// 않아 잠시 갈라질 수 있다. 그 순간 백업을 뜨면 최신 기록이 빠진 파일이 만들어지고, 나중에 그
// 파일로 복원하면 그대로 유실된다(2026-08-06 실사례: 08-05 매수 2건이 빠진 백업).
export function isExportDataStale(currentData: AssetData): boolean {
  return itemCountFingerprint(currentData) !== itemCountFingerprint(getAssetData());
}

// currentData(화면 state)를 넘기면 저장소와 어긋날 때 내보내기를 **중단**하고 false를 반환한다.
// 넘기지 않으면 검사 없이 기존 동작 그대로.
export function exportAssetData(currentData?: AssetData): boolean {
  if (readMain().status === "unreadable") return false; // 읽기 전용 — 빈 데이터로 백업 파일이 만들어지면 좋은 백업을 덮어쓴 것처럼 보인다(원문은 downloadLocalRaw)
  if (currentData && isExportDataStale(currentData)) return false;
  const payload = buildExportPayload();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `secretasset-${kstTodayString()}.json`; // 파일명 날짜는 KST(5.214 PNG와 동일)
  a.click();
  URL.revokeObjectURL(url);
  // 백업 시각 기록 — 호출처가 늘어도 자동 반영되도록 함수 내부에서 처리.
  // 한계: click() 이후 사용자가 다운로드를 취소해도 감지할 수 없어 "백업함"으로 남는다.
  markBackedUp();
  return true;
}

// 동기화 병합 기준점의 항목 키 — `yearlyNetAssets`만 id가 없어 year를 키로 쓴다.
// collectAssetIds와 mergeById가 **같은 규칙**을 써야 판별이 성립하므로 여기 단일 출처로 둔다.

// 병합 기준점용 전체 항목 키 수집 — push/pull 성공 시 "지금 서버와 맞춰진 항목"으로 기록된다.
export function collectAssetIds(data: AssetData, extraKeys: Iterable<string> = []): string[] {
  // extraKeys: 보류 항목의 키(getHeldIds) — payload에 실리는 항목은 기준점에도 들어가야 원격 삭제를 구분할 수 있다
  return [
    ...extraKeys,
    ...data.realEstate.map((i) => i.id),
    ...data.stocks.map((i) => i.id),
    ...data.crypto.map((i) => i.id),
    ...data.cash.map((i) => i.id),
    ...data.loans.map((i) => i.id),
    ...data.transactions.map((i) => i.id),
    ...data.cashTransactions.map((i) => i.id),
    ...data.loanTransactions.map((i) => i.id),
    ...data.cryptoTransactions.map((i) => i.id),
    ...(data.physicalAssets ?? []).map((i) => i.id), // 키 없는 payload(구버전 기기)는 로컬 실물 id를 넣지 않는다
    ...data.yearlyNetAssets.map((y) => yearKey(y.year)),
  ];
}

// before(로컬)에만 있는 항목 중 **기준점에 없는 것만** 되살린다.
//  - syncedIds에 없음 = 아직 서버에 올라간 적 없는 신규 추가 → 보존
//  - syncedIds에 있음 = 예전엔 서버에도 있었는데 지금 원격에 없음 = 원격에서 삭제됨 → 존중(제외)
// 기준점 없이 "로컬에 있고 원격에 없으면 무조건 되살림"으로 하면 다른 기기의 삭제가 되살아나
// 다기기 환경에서 삭제가 무력화된다(2026-08 P0).
function mergeById<T extends { id: string }>(before: T[], after: T[], syncedIds: Set<string>): { arr: T[]; changed: boolean } {
  if (before.length === 0) return { arr: after, changed: false };
  const afterIds = new Set(after.map((item) => item.id));
  const missing = before.filter((item) => !afterIds.has(item.id) && !syncedIds.has(item.id));
  return missing.length > 0 ? { arr: [...after, ...missing], changed: true } : { arr: after, changed: false };
}

// 클라우드 pull 직전 로컬(before)에만 있던 **신규** 항목을 원격 데이터(after)에 되살린다.
// 다른 기기가 거의 동시에 push해 내가 막 추가한 자산이 pull로 통째로 덮여 사라지는 것을
// 막는 마지막 방어선(추가 전용 — 같은 항목을 양쪽이 다르게 수정한 충돌은 원격 우선, 범위 밖).
// changed=true면 되살린 항목이 있다는 뜻 — 호출측이 즉시 재-push해 서버에도 반영해야 한다.
export function reconcileAdditiveMerge(before: AssetData, after: AssetData, syncedIds: Set<string>): { data: AssetData; changed: boolean } {
  const realEstate = mergeById(before.realEstate, after.realEstate, syncedIds);
  const stocks = mergeById(before.stocks, after.stocks, syncedIds);
  const crypto = mergeById(before.crypto, after.crypto, syncedIds);
  const cash = mergeById(before.cash, after.cash, syncedIds);
  const loans = mergeById(before.loans, after.loans, syncedIds);
  const transactions = mergeById(before.transactions, after.transactions, syncedIds);
  const cashTransactions = mergeById(before.cashTransactions, after.cashTransactions, syncedIds);
  const loanTransactions = mergeById(before.loanTransactions, after.loanTransactions, syncedIds);
  const cryptoTransactions = mergeById(before.cryptoTransactions, after.cryptoTransactions, syncedIds);
  // 실물: 원격에 키가 없으면(구버전 기기가 push해 클라우드 사본에서 키가 빠짐) 로컬 실물을 실어 changed=true로 돌려준다 —
  // 호출측이 즉시 재-push해 클라우드 사본에 실물을 복구한다(안 그러면 새 기기가 복원할 때 실물이 없다).
  // 원격 `[]`(삭제 의도)는 키가 있으므로 기존 mergeById 규칙을 그대로 탄다. 구버전 기기는 편집할 때만 push하므로 핑퐁은 없다.
  const physical = after.physicalAssets === undefined
    ? ((before.physicalAssets?.length ?? 0) > 0
      ? { arr: before.physicalAssets, changed: true }
      : { arr: undefined, changed: false })
    : mergeById(before.physicalAssets ?? [], after.physicalAssets, syncedIds);

  // yearlyNetAssets는 id가 아니라 year 기준 (기준점 판별도 동일하게 yearKey로)
  let yearlyNetAssets = after.yearlyNetAssets;
  let yearlyChanged = false;
  if (before.yearlyNetAssets.length > 0) {
    const afterYears = new Set(after.yearlyNetAssets.map((y) => y.year));
    const missingYears = before.yearlyNetAssets.filter((y) => !afterYears.has(y.year) && !syncedIds.has(yearKey(y.year)));
    if (missingYears.length > 0) {
      yearlyNetAssets = [...after.yearlyNetAssets, ...missingYears];
      yearlyChanged = true;
    }
  }

  const changed = realEstate.changed || stocks.changed || crypto.changed || cash.changed || loans.changed
    || transactions.changed || cashTransactions.changed || loanTransactions.changed || cryptoTransactions.changed
    || physical.changed || yearlyChanged;
  if (!changed) return { data: after, changed: false };
  return {
    data: {
      ...after,
      realEstate: realEstate.arr, stocks: stocks.arr, crypto: crypto.arr, cash: cash.arr, loans: loans.arr,
      transactions: transactions.arr, cashTransactions: cashTransactions.arr,
      loanTransactions: loanTransactions.arr, cryptoTransactions: cryptoTransactions.arr,
      ...(physical.arr ? { physicalAssets: physical.arr } : {}),
      yearlyNetAssets,
    },
    changed: true,
  };
}

// 파싱된 페이로드를 검증 후 로컬에 복원 (파일 가져오기·클라우드 동기화 공용)
// 검증 실패 시 throw — 기존 데이터는 보존(clearAssetData 전에 검증 완료)
/**
 * @param keepLocalSnapshots 수신 payload에 스냅샷이 없을 때 **로컬 스냅샷을 보존**할지.
 *  - 클라우드 pull(`true`): 스냅샷 없는 기기가 push했다고 해서 내 순자산 이력을 지우면 안 된다.
 *  - 파일 가져오기(`false`): 남의 백업을 얹으면서 내 이력만 남기면 자산과 이력이 뒤섞인다.
 * @param syncedIds 클라우드 pull 한정 — "마지막으로 서버와 맞춰진 항목 키" 기준점. 넘기면 원격이
 *  로컬을 덮어쓰기 직전, 로컬에만 있던 **신규**(기준점에 없는) 항목을 되살린다. 읽기 시점을
 *  clearAssetData 바로 앞으로 최대한 당겨서(중간에 await 없음) 마운트 pull·409 충돌 복구 중
 *  사용자가 막 추가한 자산이 사라지는 창을 최소화한다. 넘기지 않으면(null/undefined) 종전대로
 *  원격이 로컬을 통째로 대체한다 — 파일 가져오기(남의 백업에 내 항목을 섞으면 안 됨)와
 *  connect(다른 금고를 새로 채택)가 이 경로다.
 * @param mergeStockLabels 클라우드 pull 한정 — 주식 이름표(#239)를 교체하지 않고 티커별 `at` 최신 우선으로 병합한다.
 *  반환 `stockLabelsRepush`가 true면 이 기기 쪽이 더 새 값이라 호출측이 다시 push해야 한다.
 *  현금 거래 분류 표시(#329)도 같은 옵션을 따른다(pull = 병합 + `cashTxTagsRepush` 판정, 그 밖 = 합집합만).
 * @returns remoteIds 병합 **전** 원격 payload의 항목 키 — 호출측이 기준점 갱신에 쓴다. 병합으로
 *  살려둔 로컬 신규분은 아직 서버에 없으므로 기준점에 넣으면 안 된다(넣으면 다음 pull이 그걸
 *  "삭제됨"으로 오판해 방금 지켜낸 자산을 스스로 지운다).
 */
/**
 * 동기화 pull 월 스냅샷 병합(qa B) — 수신분으로 통째 교체하면 구버전(올해분만 보존) 기기가 push한 배열이
 * 이 기기의 13개월 보존분을 지운다. 월 키 합집합: 로컬에만 있는 달은 보존, 같은 달은 수신값.
 * 단 같은 달에서 수신값에 원인분해 상세(breakdown)가 없고 로컬에 있으면 로컬을 유지한다 — 상세는 나중에
 * 다시 만들 수 없고(당시 평가액·환율), 구버전·레거시가 보낸 상세 없는 값이 덮으면 결산이 "예측"으로 떨어진다.
 * 그 뒤 13개월 롤링(pruneMonthlySnapshots). 파일 가져오기(백업 복원)는 이 함수를 쓰지 않고 교체한다.
 */
export function mergeMonthlySnapshots(local: unknown[], incoming: unknown[], currentMonth: string): MonthlyAssetSnapshot[] {
  const isSnap = (s: unknown): s is MonthlyAssetSnapshot => !!s && typeof (s as MonthlyAssetSnapshot).month === "string";
  const byMonth = new Map<string, MonthlyAssetSnapshot>();
  for (const s of local) if (isSnap(s)) byMonth.set(s.month, s);
  for (const s of incoming) {
    if (!isSnap(s)) continue;
    const prev = byMonth.get(s.month);
    if (prev?.breakdown && !s.breakdown) continue;
    // 구버전 기기가 쓴 같은 달(breakdown.physical 필드 자체가 없음)이 로컬의 실물 포함 스냅샷을 덮지 않게 한다(#58)
    if ((prev?.breakdown?.physical ?? 0) > 0 && s.breakdown && s.breakdown.physical === undefined) continue;
    byMonth.set(s.month, s);
  }
  const merged = [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month));
  return pruneMonthlySnapshots(merged, currentMonth);
}

/**
 * 동기화 pull 일별 스냅샷 병합(#429) — 수신분으로 통째 교체하면 이력이 짧은 기기가 push한 배열이
 * 이 기기의 30일 보존분을 지운다. 날짜 합집합: 로컬에만 있는 날짜는 보존, 같은 날짜는 수신값.
 * 보관 한도는 저장 경로와 같은 30일 롤링(KST 오늘-30일 미만은 제외) — 제외분은 `expired`로 돌려줘 호출측이 장기 아카이브로 이관한다.
 * 파일 가져오기(백업 복원)는 이 함수를 쓰지 않고 교체한다.
 */
export function mergeDailySnapshots(local: unknown[], incoming: unknown[], nowMs: number = Date.now()): { merged: DailyAssetSnapshot[]; expired: DailyAssetSnapshot[] } {
  const isSnap = (s: unknown): s is DailyAssetSnapshot => !!s && typeof (s as DailyAssetSnapshot).date === "string";
  const byDate = new Map<string, DailyAssetSnapshot>();
  for (const s of local) if (isSnap(s)) byDate.set(s.date, s);
  // 같은 날짜는 수신행이 이기되, 수신행에 없는 상세(grade·breakdown·fx·fxBase·cost)는 로컬 값을 이어 붙인다 —
  // 월 병합의 breakdown 보호와 같은 취지(나중에 다시 만들 수 없고, 구버전·레거시 기기 행은 이 필드가 없다)
  for (const s of incoming) {
    if (!isSnap(s)) continue;
    const prev = byDate.get(s.date);
    const next: DailyAssetSnapshot = { ...s };
    if (prev) for (const k of ["grade", "breakdown", "fx", "fxBase", "cost"] as const) if (next[k] === undefined && prev[k] !== undefined) (next as unknown as Record<string, unknown>)[k] = prev[k];
    byDate.set(s.date, next);
  }
  const cutoff = new Date(nowMs + 9 * 60 * 60 * 1000 - 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
  const all = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  return { merged: all.filter((s) => s.date >= cutoff), expired: all.filter((s) => s.date < cutoff) };
}

/** 원격 payload를 적용하면 이 기기 자산이 전부 사라지는 pull — 자동 반영하지 않고 사용자가 확인한다(조건 P, S5) */
export class PullWipeConfirmError extends Error {
  /** empty = 원격이 비어 있어 이 기기 자산이 하나도 안 남음(S5) / replaced = 원격에 새 항목이 있지만 이 기기의 동기화 항목이 하나도 안 남음(S5b) */
  constructor(readonly kind: "empty" | "replaced" = "empty") { super("다른 기기에서 자산이 모두 지워진 상태로 왔어요"); this.name = "PullWipeConfirmError"; }
}
/** 교체 전에 이 기기 원문을 보관하지 못했다(G5) — 원문 파일을 내려받은 뒤에만 교체할 수 있다(S6) */
export class PreserveRequiredError extends Error {
  constructor() { super("보관본을 만들지 못했어요"); this.name = "PreserveRequiredError"; }
}

// ─── 교체 전 원문 보관(C5·C9·G5, 5.247 qa F1·R1) ───────────────────────────
// 보관 대상 = 본 키 원문 + 실물 분리 키(secretasset.physical_assets) 원문. 둘 다 보관본 없이 사라지는 경로는 0이다.
//  - 롤링 보관 키 `secretasset.asset_data_archive`(새 키): 최근 ARCHIVE_MAX건의 { at, main, physical }. 같은 내용이 연속이면 쌓지 않는다
//  - 용량: 합계 길이가 ARCHIVE_MAX_CHARS를 넘으면 오래된 것부터 버리고(최신 1건은 유지), 쓰기가 QuotaExceeded면 오래된 것을 더 버려 재시도한다
//  - 그래도 못 쓰면 G5: 사용자가 같은 원문을 파일로 내려받았을 때만 교체 허용(downloadLocalRaw — 본 키 파일 + 실물이 있으면 실물 파일)
//  - 본 키만 읽기 실패·보류 상태면 기존 보관본 키(assetDataUnreadable, 본 키 원문)에도 복사한다(최선 노력)
const ARCHIVE_MAX = 3;
const ARCHIVE_MAX_CHARS = 1_500_000;
// 본 키·실물 외에, 교체·삭제 경로(clearAssetData 접두 삭제·스냅샷 덮어쓰기·이름표/분류 표시 교체)로 사라지는 **사용자 기록 키**의 원문(키 이름 → 원문)
// 재생성 가능한 캐시·UI 상태(환율·시세 캐시·마지막 방문일·표시 통화·온보딩 상태 등)는 대상이 아니다 — dev-notes '보관 대상 키 표'
const ARCHIVED_EXTRA_KEYS: readonly string[] = [
  STORAGE_KEYS.dailySnapshots, STORAGE_KEYS.monthlySnapshots, STORAGE_KEYS.dailyArchive,
  STORAGE_KEYS.stockLabels, STORAGE_KEYS.cashTxTags,
  STORAGE_KEYS.profitBasis, STORAGE_KEYS.nickname, STORAGE_KEYS.shareOwnerId,
];
/** 보관 종류 — risk = 확인창·제거·보류·가져오기·공유·마이그레이션처럼 의미 있는 교체(고정 슬롯 최대 ARCHIVE_MAX건), routine = 값만 바뀌는 일상 pull(슬롯 1건, 새 일상 보관이 이전 일상 보관을 대체). kind 없는 구 항목은 risk */
export type ArchiveKind = "risk" | "routine";
/**
 * 보관 이유(5.249, #538) — 선택 필드라 키·v:1·kind는 그대로(C218). 5.245~5.246 코드는 항목 객체를 그대로 보존해 무해하다.
 * 알 수 없는 값(미래 버전)·없는 값은 읽는 쪽이 kind 기준 라벨로 대체한다(archive-preview.archiveReasonLabel).
 */
export type ArchiveReason = "sync-remove" | "sync-confirm" | "sync-edit" | "sync-routine" | "connect" | "import" | "share" | "tab-merge" | "migration" | "restore";
export interface ArchiveEntry { at: string; kind?: ArchiveKind; reason?: string; main: string | null; physical: string | null; extras?: Record<string, string> }
export interface LocalRaw { main: string | null; physical: string | null; extras: Record<string, string> }

export function collectLocalRaw(): LocalRaw {
  const extras: Record<string, string> = {};
  for (const k of ARCHIVED_EXTRA_KEYS) {
    const v = localStorage.getItem(k);
    if (v) extras[k] = v;
  }
  return { main: localStorage.getItem(STORAGE_KEYS.assetData) || null, physical: localStorage.getItem(STORAGE_KEYS.physicalAssets) || null, extras };
}
const hasAnyRaw = (r: LocalRaw) => !!r.main || !!r.physical || Object.keys(r.extras).length > 0;

let rawDownloadedFor: string | null = null; // 사용자가 파일로 내려받은 원문 지문(본 키+실물) — 보관이 안 될 때의 유일한 대안
const rawFingerprint = (r: LocalRaw) => `${r.main ?? ""}\u0000${r.physical ?? ""}\u0000${JSON.stringify(Object.entries(r.extras).sort())}`;

function readArchive(): ArchiveEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.assetDataArchive);
    if (!raw) return [];
    const v = JSON.parse(raw) as { entries?: unknown };
    return Array.isArray(v.entries) ? (v.entries as ArchiveEntry[]).filter((e) => e && typeof e === "object") : [];
  } catch {
    return [];
  }
}

const kindOf = (e: ArchiveEntry): ArchiveKind => (e.kind === "routine" ? "routine" : "risk");
const archiveSize = (list: ArchiveEntry[]) => list.reduce((n, e) => n + (e.main?.length ?? 0) + (e.physical?.length ?? 0) + Object.values(e.extras ?? {}).reduce((m, v) => m + v.length, 0), 0);

/**
 * 용량·쓰기 실패 때 한 칸 줄인다(보존 정책). 우선순위: ① 이전 일상 보관 ② 가장 오래된 risk(가장 최근 risk 1건은 어떤 경우에도 남긴다).
 * 새로 쓰는 항목(마지막 원소)은 줄이기 대상이 아니다. 더 줄일 수 없으면 null.
 */
function shrinkArchive(list: ArchiveEntry[], protectNewest = true): ArchiveEntry[] | null {
  const lastIdx = protectNewest ? list.length - 1 : -1;
  const oldRoutine = list.findIndex((e, i) => i !== lastIdx && kindOf(e) === "routine");
  if (oldRoutine >= 0) return list.filter((_, i) => i !== oldRoutine);
  const risks = list.map((e, i) => (kindOf(e) === "risk" ? i : -1)).filter((i) => i >= 0);
  if (risks.length > 1) {
    const drop = risks[0] === lastIdx ? risks[1] : risks[0];
    return list.filter((_, i) => i !== drop);
  }
  return null;
}

/** 이전 일상 보관 1건만 뺀다(없으면 null) — risk 보관본은 건드리지 않는다 */
function shrinkRoutineOnly(list: ArchiveEntry[]): ArchiveEntry[] | null {
  const i = list.findIndex((e) => kindOf(e) === "routine");
  return i >= 0 ? list.filter((_, k) => k !== i) : null;
}

/** 새 보관 항목의 at — 기존 항목보다 항상 뒤(같은 ms에 만들어도 at이 겹치지 않는다: 복원·알림이 at으로 항목을 가리킨다) */
function nextArchiveAt(list: ArchiveEntry[]): string {
  const latest = list.reduce((m, e) => (typeof e.at === "string" && e.at > m ? e.at : m), "");
  const now = new Date().toISOString();
  if (now > latest) return now;
  const bumped = new Date(new Date(latest).getTime() + 1);
  return Number.isNaN(bumped.getTime()) ? now : bumped.toISOString();
}

/** risk 슬롯이 ARCHIVE_MAX를 넘으면 가장 오래된 risk부터 뺀다(마지막 원소 보호 옵션) */
function trimRiskSlots(list: ArchiveEntry[], protectLast: boolean): ArchiveEntry[] {
  let next = list;
  let riskCount = next.filter((e) => kindOf(e) === "risk").length;
  while (riskCount > ARCHIVE_MAX) {
    const idx = next.findIndex((e, i) => kindOf(e) === "risk" && !(protectLast && i === next.length - 1));
    if (idx < 0) break;
    next = next.filter((_, i) => i !== idx);
    riskCount--;
  }
  return next;
}

/** 용량: 합계가 상한을 넘으면 줄인다. 새 항목(마지막)과 가장 최근 risk 1건은 항상 유지 */
function fitArchiveSize(list: ArchiveEntry[]): ArchiveEntry[] {
  let next = list;
  while (archiveSize(next) > ARCHIVE_MAX_CHARS) {
    const shrunk = shrinkArchive(next);
    if (!shrunk) break;
    next = shrunk;
  }
  return next;
}

/** 롤링 보관 키에 현재 원문을 더한다. 쓰지 못하면 false, 새로 쌓았으면 "added", 같은 내용이 이미 최신이면 "same" */
function pushArchive(r: LocalRaw, kind: ArchiveKind = "risk", reason?: ArchiveReason): false | "added" | "same" {
  let entries = readArchive();
  const sameExtras = (e: ArchiveEntry) => JSON.stringify(Object.entries(e.extras ?? {}).sort()) === JSON.stringify(Object.entries(r.extras).sort());
  const last = entries[entries.length - 1];
  if (last && last.main === r.main && last.physical === r.physical && sameExtras(last)) {
    if (kind === "risk" && kindOf(last) === "routine") {
      entries = [...entries.slice(0, -1), { ...last, kind: "risk", ...(reason ? { reason } : {}) }]; // 같은 내용이 이제 의미 있는 교체의 보관본 — 고정 슬롯으로 승격(이유는 승격 때만 갱신)
      entries = trimRiskSlots(entries, false); // 승격해도 risk 슬롯 상한 유지
    } else return "same"; // 이미 같은 내용이 최신(이유도 유지)
    return writeArchive(entries) ? "same" : false;
  }
  const added: ArchiveEntry = { at: nextArchiveAt(entries), kind, ...(reason ? { reason } : {}), main: r.main, physical: r.physical, ...(Object.keys(r.extras).length > 0 ? { extras: r.extras } : {}) };
  let next: ArchiveEntry[] = [...entries.filter((e) => kind !== "routine" || kindOf(e) !== "routine"), added]; // 새 일상 보관이 이전 일상 보관을 대체
  // risk는 최대 ARCHIVE_MAX건 — 일상 보관은 risk 슬롯을 차지하지도 밀어내지도 않는다
  next = trimRiskSlots(next, true);
  next = fitArchiveSize(next); // 그래도 못 쓰면 false(→ G5 내려받기 전 교체 0)
  return writeArchive(next) ? "added" : false;
}

/** noEvict: 쓰기가 용량으로 실패해도 risk 보관본은 빼지 않는다(일상 보관만 줄인다) — 보관본 복원의 '더하기·빼기' 쓰기(#556) */
function writeArchive(list: ArchiveEntry[], noEvict = false): boolean {
  let next = list;
  for (;;) {
    try {
      localStorage.setItem(STORAGE_KEYS.assetDataArchive, JSON.stringify({ v: 1, entries: next }));
      return true;
    } catch {
      const shrunk = noEvict ? shrinkRoutineOnly(next) : shrinkArchive(next);
      if (!shrunk) return false;
      next = shrunk;
    }
  }
}

/**
 * 일반 저장(편집·시세·스냅샷)용 setItem — 용량 부족(QuotaExceeded)이면 롤링 보관 키를 오래된 것부터 줄여(마지막엔 비워) 다시 시도한다(#534 의심3).
 * 보관 키 때문에 정상 저장이 실패하지 않게 하려는 것이다. '교체 직전 보관'의 G5 보장은 preserveLocalRawBeforeReplace 시점에만 지킨다
 * (그 보장이 필요한 교체는 보관 성공 또는 내려받기 뒤에만 진행되므로, 이후 일반 저장이 보관을 줄여도 교체 전 원문 유실은 아니다).
 */
export function setItemRelievingArchive(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
    return;
  } catch (error) {
    if (key === STORAGE_KEYS.assetDataArchive) throw error;
    let entries = readArchive();
    // 줄이는 순서는 보관 정책과 같다 — 이전 일상 보관 → 오래된 위험 보관, 가장 최근 위험 보관 1건은 마지막까지 유지. 그래도 안 되면 보관 키를 비운다(정상 저장 우선, spec)
    // 단 교체 작업 중(#551)에는 그 작업이 만든 교체 직전 보관본을 빼지도, 보관 키를 비우지도 않는다 — reliefStep 참조
    for (;;) {
      const shrunk = reliefStep(entries);
      if (shrunk === null) break;
      try {
        if (shrunk.length === 0) localStorage.removeItem(STORAGE_KEYS.assetDataArchive);
        else localStorage.setItem(STORAGE_KEYS.assetDataArchive, JSON.stringify({ v: 1, entries: shrunk }));
      } catch { /* 줄이기 실패 — 다음 단계로 */ }
      try {
        localStorage.setItem(key, value);
        return;
      } catch { /* 더 줄인다 */ }
      entries = shrunk;
    }
    throw error;
  }
}

// 교체 작업(pull·가져오기·보관본 복원)이 진행되는 동기 구간 동안, 그 작업이 만든 교체 직전 risk 보관본의 at(#551, C219).
// 이 보관본은 교체로 사라지는 항목의 유일한 사본이라, 같은 작업의 쓰기가 용량을 비우려고 지우면 안 된다. 구간 밖에서는 null(현행 '정상 저장 우선').
let protectedArchiveAt: string | null = null;
// 보관본 복원의 2단계 교환(#556) 동안 보호할 보관본 at 집합 — 고른 보관본·방금 더한 '지금 상태'·그 시점의 모든 risk 보관본. 이 구간의 쓰기는 일상 보관만 줄일 수 있다
let protectedArchiveSet: string[] | null = null;

/** 용량 부족 때 보관을 한 칸 줄인 목록. 다 비웠으면 [], 더 줄일 수 없으면 null */
function reliefStep(entries: ArchiveEntry[]): ArchiveEntry[] | null {
  if (entries.length === 0) return null;
  if (protectedArchiveSet !== null) {
    const set = protectedArchiveSet;
    const dropSet = entries.find((e) => !set.includes(e.at) && kindOf(e) === "routine") ?? entries.find((e) => !set.includes(e.at));
    return dropSet ? entries.filter((e) => e !== dropSet) : null;
  }
  const keep = protectedArchiveAt === null ? undefined : entries.find((e) => e.at === protectedArchiveAt);
  if (!keep) return shrinkArchive(entries, false) ?? [];
  // 보호 중 — 보호 항목을 뺀 나머지에서만: 이전 일상 보관 → 오래된 위험 보관 순. 나머지가 없으면 더 줄이지 않는다
  const drop = entries.find((e) => e !== keep && kindOf(e) === "routine") ?? entries.find((e) => e !== keep);
  return drop ? entries.filter((e) => e !== drop) : null;
}

/** 방금 만든 교체 직전 보관본의 at — 최신 항목이 raw와 같은 원문이고 risk일 때만(일상 보관은 고유 데이터가 없어 보호하지 않는다). 없으면 null */
function replaceArchiveAtFor(raw: LocalRaw): string | null {
  const list = readArchive();
  const last = list[list.length - 1];
  return last && kindOf(last) === "risk" && last.main === raw.main && last.physical === raw.physical ? last.at : null;
}

/** 교체 전 원문으로 되돌린다(pull·가져오기 실패 종료용, #551) — 본 키·실물·사용자 기록 키. 원문에 없던 키는 지운다 */
function revertToRaw(raw: LocalRaw): void {
  const put = (k: string, v: string | null | undefined) => {
    try { if (v) setItemRelievingArchive(k, v); else localStorage.removeItem(k); } catch { /* 되돌리기도 실패하면 보관본(롤링 보관 키)이 남아 있다 */ }
  };
  for (const k of ARCHIVED_EXTRA_KEYS) put(k, raw.extras[k]);
  put(STORAGE_KEYS.physicalAssets, raw.physical);
  put(STORAGE_KEYS.assetData, raw.main);
  markMainSeen();
}

/** 보관된 원문(최근 → 과거 순) — 복원 화면·테스트용 */
export function readArchivedRaw(): ArchiveEntry[] {
  // 표시용 — at(ISO) 최신순으로 정렬(저장 순서는 불변)
  return readArchive().reverse().sort((a, b) => { const x = String(a.at), y = String(b.at); return x < y ? 1 : x > y ? -1 : 0; });
}

// ─── 보관 알림(5.249, #538 §8) ──────────────────────────────────────────────
// 조용히 보관된 순간(pull 제거·다른 창 병합·마이그레이션·연결)에만 알린다 — 일상 pull·S5 확정·#84 토스트 경로는 제외.
// 같은 실행에서 같은 reason은 1회. 리스너가 등록되기 전(앱 시작 직후 마이그레이션)에 생긴 알림은 큐에 담았다가 등록 시 방출한다.
const NOTIFY_REASONS: readonly ArchiveReason[] = ["sync-remove", "tab-merge", "migration", "connect"];
export interface ArchiveSavedEvent { reason: ArchiveReason }
let archiveListener: ((e: ArchiveSavedEvent) => void) | null = null;
let archiveEventQueue: ArchiveSavedEvent[] = [];
const archiveNotified = new Set<ArchiveReason>();

let archiveNoticeMuted = false;
/** 자산과 무관해 보이는 저장(이야기 댓글의 닉네임 저장)에서 보관 알림만 끈다 — 보관 자체는 그대로 */
export function withoutArchiveNotice<T>(fn: () => T): T {
  archiveNoticeMuted = true;
  try { return fn(); } finally { archiveNoticeMuted = false; }
}

function emitArchiveSaved(reason: ArchiveReason): void {
  if (archiveNoticeMuted || !NOTIFY_REASONS.includes(reason) || archiveNotified.has(reason)) return;
  archiveNotified.add(reason);
  const e: ArchiveSavedEvent = { reason };
  if (archiveListener) archiveListener(e);
  else archiveEventQueue.push(e);
}

/** 보관 알림 구독(단일 구독자) — 등록 전에 쌓인 알림을 즉시 방출하고, 해제 함수를 돌려준다 */
export function onArchiveSaved(fn: (e: ArchiveSavedEvent) => void): () => void {
  archiveListener = fn;
  const queued = archiveEventQueue;
  archiveEventQueue = [];
  for (const e of queued) fn(e);
  return () => { if (archiveListener === fn) archiveListener = null; };
}

/**
 * 이번 교체로 가장 오래된 risk 보관본이 밀려나는가 — 밀리면 그 보관 시각(at), 아니면 null(5.249 교환 규칙, 확인창 조건).
 * removeAt: 복원으로 목록에서 빠질 보관본의 at(없으면 가져오기 — 현재 상태가 risk 1칸을 더 쓴다). 현재 저장 상태가 비어 있으면 더할 것이 없어 null.
 */
export function getArchiveEvictionAt(removeAt?: string): string | null {
  try {
    const raw = collectLocalRaw();
    if (!hasAnyRaw(raw)) return null;
    const list = readArchive().filter((e) => e.at !== removeAt);
    // 5.271 #605: 슬롯 수(ARCHIVE_MAX)뿐 아니라 합계 150만 자(ARCHIVE_MAX_CHARS) 초과로 밀리는 경우도 같은 규칙으로 판정 — 실제 정리(fitArchiveSize·trimRiskSlots)와 같은 함수를 쓴다
    const incoming: ArchiveEntry = { at: nextArchiveAt(list), kind: "risk", main: raw.main, physical: raw.physical, ...(Object.keys(raw.extras).length > 0 ? { extras: raw.extras } : {}) };
    const after = trimRiskSlots(fitArchiveSize([...list, incoming]), true);
    const kept = new Set(after.map((e) => e.at));
    const evicted = list.find((e) => kindOf(e) === "risk" && !kept.has(e.at));
    return evicted ? evicted.at : null;
  } catch {
    return null;
  }
}

export type RestoreFailure = "not-found" | "unreadable" | "preserve-failed" | "write-failed";
export type RestoreResult = { ok: true; backupAt: string | null } | { ok: false; reason: RestoreFailure };

/** 보관본 원문이 읽히는가 — 복원 가능 여부(본 키가 JSON 객체이고 알 수 있는 모양) */
export function isArchiveEntryReadable(e: ArchiveEntry): boolean {
  if (e.main === null) return false;
  const r = classifyMainRaw(e.main);
  return r.status === "ok";
}

/**
 * 보관본(at)으로 바꾼다(5.249, #538, 5.270 #556: 더하기 → 검증 → 빼기 2단계). 본 키는 setMainKeyRaw 한 곳으로 원문 그대로 쓴다.
 * 순서: ① 더하기 — 지금 상태(reason restore, risk)를 목록에 **더하기만** 한다(고른 보관본·기존 risk는 그대로, 임시 최대 4칸, 슬롯·용량 정리 없음).
 * 못 쓰면(내려받기도 안 했으면) 아무 키도 건드리지 않고 preserve-failed(S6). ② 실물 ③ 본 키 ④ 이름표·분류 표시·종가 기준·닉네임(보관본에 없으면 삭제, share_owner_id 제외)
 * ⑤ 스냅샷 3종은 병합(같은 날짜는 보관본, 보관본 이후 날짜는 현재 유지). ⑥ 검증(`restoredAsExpected`) 뒤에만 빼기 — 쓰기 직전에 다시 읽은 목록에서 고른 보관본만 빼고 3칸·용량에 맞춘다.
 * 빼기 쓰기가 실패해도 복원은 성공(4칸이 남을 뿐 손실 0, 다음 pushArchive가 정리). 쓰기 중 실패하면 지금 상태 원문을 되돌려 놓고 방금 더한 항목만 목록에서 뺀다(최선 노력).
 */
export function restoreArchivedEntry(at: string): RestoreResult {
  if (typeof window === "undefined") return { ok: false, reason: "not-found" };
  const list = readArchive();
  const entry = list.find((e) => e.at === at);
  if (!entry) return { ok: false, reason: "not-found" };
  if (!isArchiveEntryReadable(entry)) return { ok: false, reason: "unreadable" };

  const raw = collectLocalRaw();
  const hasCurrent = hasAnyRaw(raw);
  const backup: ArchiveEntry | null = hasCurrent
    ? { at: nextArchiveAt(list), kind: "risk", reason: "restore", main: raw.main, physical: raw.physical, ...(Object.keys(raw.extras).length > 0 ? { extras: raw.extras } : {}) }
    : null;
  let added = false; // 더하기 쓰기가 성공했는가(실패했지만 내려받기를 마친 경우 false)
  if (backup) {
    added = writeArchive([...list, backup], true);
    if (!added && rawDownloadedFor !== rawFingerprint(raw)) return { ok: false, reason: "preserve-failed" };
  }

  protectedArchiveAt = backup?.at ?? null; // 방금 더한 '지금 상태' 보관본은 이 복원의 쓰기가 줄이지 않는다(#551)
  // 교환 중에는 고른 보관본·방금 더한 것·그 시점의 모든 risk 보관본을 용량 압박(setItemRelievingArchive)으로도 줄이지 않는다(#556)
  protectedArchiveSet = [...list.filter((e) => kindOf(e) === "risk").map((e) => e.at), entry.at, ...(backup ? [backup.at] : [])];
  try {
    // 실물: 분리 키 먼저 → 본 키(실패하면 본 키는 그대로인 순서 유지)
    if (entry.physical) setItemRelievingArchive(STORAGE_KEYS.physicalAssets, entry.physical);
    else localStorage.removeItem(STORAGE_KEYS.physicalAssets);
    setMainKeyRaw(entry.main as string);
    const extras = entry.extras ?? {};
    const snapshotKeys = new Set<string>([STORAGE_KEYS.dailySnapshots, STORAGE_KEYS.monthlySnapshots, STORAGE_KEYS.dailyArchive]);
    for (const k of ARCHIVED_EXTRA_KEYS) {
      if (k === STORAGE_KEYS.shareOwnerId || snapshotKeys.has(k)) continue; // share_owner_id는 현재 값 유지(이미 공유한 링크의 소유 판정 보호)
      if (extras[k] !== undefined) setItemRelievingArchive(k, extras[k]);
      else localStorage.removeItem(k);
    }
    restoreSnapshots(raw, extras);
    // 복원 결과를 확인한 뒤에만 성공으로 끝낸다 — 어긋나면 아래에서 원래 상태로 되돌리고 방금 더한 항목만 뺀다(#551)
    if (!restoredAsExpected(entry, raw)) throw new Error("복원 결과가 보관본과 달라요");
    markMainSeen();
  } catch {
    let reverted = false;
    try {
      if (raw.physical) localStorage.setItem(STORAGE_KEYS.physicalAssets, raw.physical); else localStorage.removeItem(STORAGE_KEYS.physicalAssets);
      if (raw.main) setMainKeyRaw(raw.main);
      for (const k of ARCHIVED_EXTRA_KEYS) { if (raw.extras[k] !== undefined) localStorage.setItem(k, raw.extras[k]); else if (k !== STORAGE_KEYS.shareOwnerId) localStorage.removeItem(k); }
      reverted = true;
    } catch { /* 되돌리기도 실패하면 보관 목록에 지금 상태가 남아 있다 */ }
    // 되돌렸으면 방금 더한 항목만 뺀다(쓰기 직전에 다시 읽은 목록 기준 — 그사이 다른 쓰기가 더한 항목 보존). 되돌리지 못했으면 둘 다 남긴다(#551)
    if (reverted && backup && added) {
      try { writeArchive(readArchive().filter((e) => e.at !== backup.at), true); } catch { /* 최선 노력 — 실패하면 항목이 하나 더 남을 뿐 손실 0 */ }
    }
    protectedArchiveAt = null;
    protectedArchiveSet = null;
    return { ok: false, reason: "write-failed" };
  }
  // ⑥ 빼기 — 검증이 끝난 뒤에만. 쓰기 직전에 다시 읽은 목록에서 고른 보관본만 빼고 3칸·용량에 맞춘다. 실패해도 복원은 성공(다음 pushArchive가 정리)
  protectedArchiveAt = null;
  protectedArchiveSet = null;
  try {
    if (!backup || added) {
      const cur = readArchive().filter((e) => e.at !== entry.at);
      writeArchive(trimRiskSlots(fitArchiveSize(cur), true), true);
    }
  } catch { /* 4칸이 남을 뿐 손실 0 */ }
  return { ok: true, backupAt: backup?.at ?? null };
}

/** 복원 결과 확인 — 본 키·실물이 보관본 원문과 같고, 보관본·복원 전의 일별 행이 모두 일별 또는 장기 아카이브에 있다 */
function restoredAsExpected(entry: ArchiveEntry, before: LocalRaw): boolean {
  if (localStorage.getItem(STORAGE_KEYS.assetData) !== entry.main) return false;
  if ((localStorage.getItem(STORAGE_KEYS.physicalAssets) || null) !== (entry.physical || null)) return false;
  const archivedDaily = entry.extras?.[STORAGE_KEYS.dailySnapshots];
  if (!archivedDaily) return true; // 보관본에 일별이 없으면 스냅샷은 손대지 않았다
  const datesOf = (v: string | null | undefined): string[] => {
    if (!v) return [];
    try { const p = JSON.parse(v); return Array.isArray(p) ? p.map((s) => (s as { date?: unknown } | null)?.date).filter((d): d is string => typeof d === "string") : []; } catch { return []; }
  };
  const norm = (d: string) => `${d.substring(0, 7)}-${String(parseInt(d.substring(8), 10)).padStart(2, "0")}`; // 아카이브 날짜 표기와 같은 꼴
  const present = new Set([...datesOf(localStorage.getItem(STORAGE_KEYS.dailySnapshots)).map(norm), ...listArchivedDates()]);
  for (const d of [...datesOf(archivedDaily), ...datesOf(before.extras[STORAGE_KEYS.dailySnapshots])]) {
    // 이관 규칙상 아카이브에 넣지 않는 행(일요일·날짜 꼴이 아닌 행)은 대상이 아니다
    if (new Date(`${d}T00:00:00Z`).getUTCDay() === 0 || !Number.isFinite(parseInt(d.substring(8), 10))) continue;
    if (!present.has(norm(d))) return false;
  }
  return true;
}

/** 스냅샷 3종 병합 복원 — 같은 날짜·달은 보관본 값, 보관본에 없는 날짜·달은 현재 값을 유지한다(손실 행 0) */
function restoreSnapshots(current: LocalRaw, archived: Record<string, string>): void {
  const parseArr = (v: string | null | undefined): unknown[] => {
    if (!v) return [];
    try { const p = JSON.parse(v); return Array.isArray(p) ? p : []; } catch { return []; }
  };
  if (archived[STORAGE_KEYS.dailySnapshots]) {
    const { merged, expired } = mergeDailySnapshots(parseArr(current.extras[STORAGE_KEYS.dailySnapshots]), parseArr(archived[STORAGE_KEYS.dailySnapshots]));
    localStorage.setItem(STORAGE_KEYS.dailySnapshots, JSON.stringify(merged));
    // 이관 쓰기 실패는 삼키지 않는다 — 호출부(restoreArchivedEntry)가 원래 상태로 되돌리고 write-failed로 끝낸다(#551)
    if (!archiveDailySnapshots(expired, setItemRelievingArchive)) throw new Error("장기 아카이브 쓰기 실패");
  }
  if (archived[STORAGE_KEYS.monthlySnapshots]) {
    const currentMonth = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 7);
    localStorage.setItem(STORAGE_KEYS.monthlySnapshots, JSON.stringify(mergeMonthlySnapshots(parseArr(current.extras[STORAGE_KEYS.monthlySnapshots]), parseArr(archived[STORAGE_KEYS.monthlySnapshots]), currentMonth)));
  }
  if (archived[STORAGE_KEYS.dailyArchive]) {
    let base: DailyArchive = {};
    try { const p = JSON.parse(archived[STORAGE_KEYS.dailyArchive]); if (p && typeof p === "object") base = p; } catch { /* 손상분 무시 */ }
    // 병합 상대는 복원 전 원문이 아니라 지금 저장된 아카이브 — 위에서 방금 옮긴 30일 밖 행을 덮어쓰지 않는다(#553)
    const merged = mergeDailyArchives(base, readDailyArchive()); // base(보관본) 우선
    if (Object.keys(merged).length > 0 && !writeDailyArchive(merged, setItemRelievingArchive)) throw new Error("장기 아카이브 쓰기 실패");
  }
}

/** 보관본 원문 내려받기 — downloadLocalRaw와 같은 3종 형식(본 키·실물·나머지 기록 키), 파일명에 보관 시각(KST). 저장 상태는 바꾸지 않는다 */
export function downloadArchivedRaw(at: string): boolean {
  try {
    const e = readArchive().find((x) => x.at === at);
    if (!e) return false;
    const save = (text: string, name: string) => {
      const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
    };
    const stamp = kstDateTimeStamp(e.at);
    if (e.main) save(e.main, `secretasset-archive-${stamp}.json`);
    if (e.physical) save(e.physical, `secretasset-archive-physical-${stamp}.json`);
    if (e.extras && Object.keys(e.extras).length > 0) save(JSON.stringify(e.extras), `secretasset-archive-records-${stamp}.json`);
    return true;
  } catch {
    return false;
  }
}

/** ISO 시각 → KST `YYYY-MM-DD-HHmm` (파일명용) */
function kstDateTimeStamp(iso: string): string {
  const t = new Date(new Date(iso).getTime() + 9 * 60 * 60 * 1000);
  if (Number.isNaN(t.getTime())) return "unknown";
  const k = t.toISOString();
  return `${k.slice(0, 10)}-${k.slice(11, 13)}${k.slice(14, 16)}`;
}

/**
 * 교체(가져오기·공유 반영·pull 비움 확인·pull 제거) 직전에 본 키·실물 원문을 보관한다. 둘 다 없으면 보관할 것이 없어 true.
 * 보관에 실패하면(QuotaExceeded 등) 사용자가 같은 원문을 파일로 내려받았을 때만 true — 보존본 없이 교체하는 경로는 0이다.
 */
export function preserveLocalRawBeforeReplace(kind: ArchiveKind = "risk", reason?: ArchiveReason): boolean {
  try {
    const raw = collectLocalRaw();
    if (!hasAnyRaw(raw)) return true;
    const main = raw.main;
    if (main && localNeedsPreserve()) {
      try {
        if (localStorage.getItem(STORAGE_KEYS.assetDataUnreadable) !== main) localStorage.setItem(STORAGE_KEYS.assetDataUnreadable, main);
      } catch { /* 최선 노력 — 롤링 보관 또는 내려받기가 정본 */ }
    }
    const pushed = pushArchive(raw, kind, reason);
    if (pushed) {
      if (pushed === "added" && kind === "risk" && reason) emitArchiveSaved(reason);
      return true;
    }
    return rawDownloadedFor === rawFingerprint(raw);
  } catch {
    return false;
  }
}

registerMigrationPreserve(() => preserveLocalRawBeforeReplace("risk", "migration"));

/** 교체 전에 보관이 필요한 상태인가 — 전체 읽기 실패이거나 보류 항목이 있을 때 */
export function localNeedsPreserve(): boolean {
  const r = readMain();
  return r.status === "unreadable" || (r.status === "ok" && r.pendingCount > 0);
}

/** 원문 파일 내려받기 — 본 키 원문(손상 JSON이어도 그대로), 있으면 실물 원문, 있으면 나머지 사용자 기록 키(키 이름 → 원문 JSON 1파일). 성공하면 이 원문의 교체를 허용한다 */
export function downloadLocalRaw(): boolean {
  try {
    const raw = collectLocalRaw();
    if (!hasAnyRaw(raw)) return true;
    const save = (text: string, name: string) => {
      const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
    };
    const day = kstTodayString();
    if (raw.main) save(raw.main, `secretasset-raw-${day}.json`);
    if (raw.physical) save(raw.physical, `secretasset-raw-physical-${day}.json`);
    if (Object.keys(raw.extras).length > 0) save(JSON.stringify(raw.extras), `secretasset-raw-records-${day}.json`);
    rawDownloadedFor = rawFingerprint(raw);
    return true;
  } catch {
    return false;
  }
}

/**
 * 스냅샷·올해 자동 기록 쓰기 보호(C8, G3) — 보류가 1건 이상이거나 전체 읽기 실패이면 true.
 * 보류 항목은 계산에서 빠지므로 그 상태의 순자산을 일별·월별·연도별 기록에 새기면 부분 합계가 과거에 남고 동기화로 퍼진다.
 */
export function shouldSkipSnapshotWrites(): boolean {
  const r = readMain();
  return r.status === "unreadable" || (r.status === "ok" && r.pendingCount > 0);
}

/** "모든 데이터 삭제"·자산을 모두 직접 지운 편집 — 이번 실행에서는 비어 있는 payload의 push를 허용한다(차단 (b)의 예외) */
let emptyPushAllowed = false;
export function allowEmptyPush(): void { emptyPushAllowed = true; }
/** 테스트 전용 */
export function __resetStorageGuardsForTest(): void { emptyPushAllowed = false; rawDownloadedFor = null; protectedArchiveAt = null; protectedArchiveSet = null; archiveNotified.clear(); archiveEventQueue = []; archiveListener = null; }

/** "모든 데이터 삭제"에서 보관본 키(본 키 복사·롤링 보관)를 함께 지운다(이 키들은 clearAssetData의 접두 삭제 밖) */
export function clearAssetDataUnreadableCopy(): void {
  try { localStorage.removeItem(STORAGE_KEYS.assetDataUnreadable); localStorage.removeItem(STORAGE_KEYS.assetDataArchive); } catch { /* ignore */ }
  rawDownloadedFor = null;
}

/**
 * push 차단 판정(C6, 런타임 가드 — 서버 무변경). 차단 사유 또는 null.
 *  (a) 전체 읽기 실패  (b) 유효+보류 키가 0인데 기준점(syncedIds)이 비어 있지 않고 이번 실행에 의도된 비움이 없음
 */
export function pushBlockReason(syncedIds: ReadonlySet<string> | null): "unreadable" | "empty" | null {
  const main = readMain();
  if (main.status === "unreadable") return "unreadable";
  if (emptyPushAllowed) return null;
  if (syncedIds && syncedIds.size > 0) {
    const ids = collectAssetIds(getAssetData(), pendingKeys(main.status === "ok" ? main.pending : {}));
    const idLessPending = main.status === "ok" ? pendingTotal(main.pending) : 0;
    if (ids.length === 0 && idLessPending === 0) return "empty";
  }
  return null;
}

type ApplyImportedOptions = Parameters<typeof applyImportedPayloadUnguarded>[1];
export function applyImportedPayload(parsed: unknown, opts?: ApplyImportedOptions): ReturnType<typeof applyImportedPayloadUnguarded> {
  try {
    return applyImportedPayloadUnguarded(parsed, opts);
  } finally {
    protectedArchiveAt = null; // 교체 구간이 끝나면(성공·실패 모두) 보관본 보호를 푼다(#551)
  }
}

function applyImportedPayloadUnguarded(
  parsed: unknown,
  { keepLocalSnapshots = false, syncedIds, mergeStockLabels = false, confirmWipe = false, riskArchive = false, reason }: { keepLocalSnapshots?: boolean; syncedIds?: Set<string> | null; mergeStockLabels?: boolean; confirmWipe?: boolean; riskArchive?: boolean; reason?: ArchiveReason } = {},
): { assetData: AssetData; snapshotRestored: boolean; mergedAdditions: boolean; remoteIds: string[]; physicalKept: boolean; stockLabelsRepush: boolean; cashTxTagsRepush: boolean } {
  const p = (parsed ?? {}) as Record<string, unknown>;
  // 1단계: 메모리에서 파싱·검증 완료 (실패 시 기존 데이터 유지)
  // 항목 단위로 나눈다(C1) — 이 버전이 읽지 못하는 항목은 거부하지 않고 원문(보류)으로 들고 간다. 객체가 아니거나 배열 필드가 배열이 아니면 거부(throw)
  const rawAsset = (p.assetData ?? p) as unknown;
  const split = splitAssetObject(rawAsset);
  if (!split) throw new Error("자산 데이터 형식이 올바르지 않아요");
  const incomingPhysical = (rawAsset as { physicalAssets?: unknown }).physicalAssets;
  if (incomingPhysical !== undefined && !Array.isArray(incomingPhysical)) throw new Error("자산 데이터 형식이 올바르지 않아요");
  let validated: AssetData = {
    ...(split.valid as unknown as Omit<AssetData, "lastUpdated" | "nickname" | "physicalAssets">),
    ...(incomingPhysical !== undefined ? { physicalAssets: normalizePhysical(incomingPhysical) } : {}),
    lastUpdated: split.top.lastUpdated,
    nickname: split.top.nickname,
  };
  let pendingToKeep: PendingItems = split.pending;
  const remoteIds = collectAssetIds(validated, pendingKeys(split.pending)); // 병합 전에 캡처 — 기준점 갱신용
  let mergedAdditions = false;
  const localMain = readMain(); // clearAssetData 전에 이 기기의 보류 원문을 확보한다
  if (syncedIds) {
    // clearAssetData 직전(아래)까지 다른 await가 없어, 이 읽기와 실제 덮어쓰기 사이의 창이
    // 최소화된다 — 그 사이 사용자가 저장한 편집만 여전히 놓칠 수 있다(범위 밖, 드문 경합).
    const reconciled = reconcileAdditiveMerge(getAssetData(), validated, syncedIds);
    validated = reconciled.data;
    mergedAdditions = reconciled.changed;
    if (localMain.status === "ok" && localMain.pendingCount > 0) {
      const remoteValidKeys = new Set(collectAssetIds({ ...validated, physicalAssets: undefined }));
      const mergedPending = mergePending(localMain.pending, split.pending, remoteValidKeys, syncedIds);
      pendingToKeep = mergedPending.pending;
      if (mergedPending.kept > 0) mergedAdditions = true;
    }
    // 조건 P(C7·M1): 이 기기의 동기화 항목(기준점에 있던 항목)이 병합 뒤 하나도 안 남으면 자동 반영하지 않고 확인을 받는다.
    // 원격에 새 항목이 있어도, 실물이 그대로 남아도(원격 payload에 실물 키가 없어 로컬 유지) 판정은 같다.
    if (!confirmWipe && syncedIds.size > 0) {
      const physicalAfter = validated.physicalAssets ?? readPhysicalAssets() ?? [];
      const remaining = collectAssetIds({ ...validated, physicalAssets: physicalAfter }).length + pendingTotal(pendingToKeep);
      const localHad = collectAssetIds(getAssetData(), getHeldIds()).length > 0 || (localMain.status === "ok" && pendingTotal(localMain.pending) > 0) || localMain.status === "unreadable";
      if (localHad && remaining === 0) throw new PullWipeConfirmError("empty");
      const afterKeys = new Set([...collectAssetIds({ ...validated, physicalAssets: undefined }), ...pendingKeys(pendingToKeep)]);
      const syncedLocal = [...collectAssetIds({ ...getAssetData(), physicalAssets: undefined }, getHeldIds())].filter((k) => syncedIds.has(k));
      if (syncedLocal.length > 0 && syncedLocal.every((k) => !afterKeys.has(k))) throw new PullWipeConfirmError("replaced");
    }
  }
  // 교체 전 보관(C9·G5·R1): 가져오기·공유 같은 교체, 비움 확인을 받은 pull, 그리고 pull이 이 기기 항목을 1건이라도 제거하는 경우
  // (조용한 반영이어도) 본 키·실물 원문을 롤링 보관본에 남긴 뒤에만 진행한다. 보관·내려받기 모두 안 되면 교체하지 않는다.
  let willRemove = false;
  if (syncedIds && !confirmWipe) {
    const finalKeys = new Set([
      ...collectAssetIds({ ...validated, physicalAssets: validated.physicalAssets ?? readPhysicalAssets() ?? [] }),
      ...pendingKeys(pendingToKeep),
    ]);
    willRemove = collectAssetIds(getAssetData(), getHeldIds()).some((k) => !finalKeys.has(k));
  }
  // 로컬 데이터를 바꾸는 **모든** 외부 덮어쓰기는 직전 원문을 보관한다(대표 지시 2026-12-07). 값만 바뀌는 일상 pull도 포함 — 일상 보관은 별도 1칸이라 위험 이벤트 보관본을 밀어내지 않는다
  // 보관 이유(5.249): 가져오기는 호출처가 reason을 넘기고(import), 그 밖의 !syncedIds는 동기화 연결(connect), pull은 아래 우선순위로 파생한다
  const needsPreserve = localNeedsPreserve();
  const archiveReason: ArchiveReason = !syncedIds ? (reason ?? "connect")
    : (confirmWipe || needsPreserve) ? "sync-confirm"
    : willRemove ? "sync-remove"
    : riskArchive ? "sync-edit"
    : "sync-routine";
  const riskyReplace = !syncedIds || confirmWipe || willRemove || riskArchive || needsPreserve;
  if (!preserveLocalRawBeforeReplace(riskyReplace ? "risk" : "routine", archiveReason)) throw new PreserveRequiredError();

  // 2단계: snapshots도 메모리에서 추출
  let dailySnapshot: unknown[] | null = null;
  let monthlySnapshot: unknown[] | null = null;
  let incomingArchive: DailyArchive | null = null;
  if (p.snapshots) {
    const { daily, monthly, dailyArchive } = p.snapshots as AssetSnapshots;
    if (Array.isArray(daily)) dailySnapshot = daily;
    if (Array.isArray(monthly)) monthlySnapshot = monthly;
    if (dailyArchive && typeof dailyArchive === "object") incomingArchive = dailyArchive;
  }
  // 장기 아카이브는 merge 복원(로컬 ∪ 수신) — 구버전 payload가 아카이브 없이 와도 로컬 유실 방지
  const localArchive = readDailyArchive();
  // 일별·월별도 같은 취지로 로컬분을 미리 읽어둔다(pull 한정). buildExportPayload는 스냅샷이 비면
  // 키 자체를 넣지 않으므로(스냅샷 없는 새 기기가 push한 경우), 아래 clearAssetData가 지운 뒤
  // 복원이 스킵되면 받는 쪽 스냅샷이 통째로 사라진다 — "없으면 유지"가 되도록 폴백을 준비한다.
  const localDaily = keepLocalSnapshots ? localStorage.getItem(STORAGE_KEYS.dailySnapshots) : null;
  const localMonthly = keepLocalSnapshots ? localStorage.getItem(STORAGE_KEYS.monthlySnapshots) : null;

  // 3단계: 모든 검증 통과 → 기존 데이터 전체 삭제 (동기 완료)
  const rawBeforeClear = collectLocalRaw();
  // 이 교체가 방금 만든 교체 직전 risk 보관본은 아래 쓰기들이 용량을 비우려고 지우지 않는다(#551, C219). 일상 보관·이전 보관본은 줄여 쓴다
  // 보호 표지는 바깥 applyImportedPayload의 finally가 푼다
  protectedArchiveAt = riskyReplace ? replaceArchiveAtFor(rawBeforeClear) : null;
  clearAssetData();

  // 4단계: 새 데이터 저장 — 수신 보류 원문(+pull이면 병합된 로컬 보류)을 clear 전에 들고 있다가 저장 때 다시 붙인다
  // 저장이 실패하면(용량 등) 지운 로컬 원문을 되돌려 놓고 중단한다 — clear 뒤 저장 실패로 로컬이 비는 경로 0(동기화 중단·부분 쓰기 진단 ②)
  // 스냅샷 쓰기 실패도 같다(#551) — 일부만 쓰인 채 ok로 끝내지 않는다. 호출부는 기존 실패 표시(pull 실패·가져오기 실패)를 그대로 쓴다
  const failReplace = (): never => {
    revertToRaw(rawBeforeClear);
    throw new Error("저장 공간이 부족해 반영하지 못했어요");
  };
  if (!saveAssetData(validated, { pending: pendingToKeep })) failReplace();
  // 종가 기준 옵션 복원 (clearAssetData 이후이므로 여기서 기록)
  if (p.profitBasis === "kstAccessDay" || p.profitBasis === "sameBusinessDay") {
    setProfitBasis(p.profitBasis as ProfitBasis);
  }
  // 프로필(닉네임) 복원 — clearAssetData가 secretasset_ 키를 모두 지우므로 이후 기록
  if (typeof p.nickname === "string") {
    persistNickname(p.nickname);
    validated.nickname = p.nickname;
  }
  let snapshotRestored = false;
  let expiredDaily: DailyAssetSnapshot[] = [];
  // 쓸 값을 먼저 만든다(계산 실패는 현행대로 그 종류만 건너뜀) → 일별·월별·아카이브를 각각 쓴다.
  // 용량 부족이면 보관을 줄여 다시 쓰고(setItemRelievingArchive), 그래도 못 쓰면 교체 전 원문으로 되돌린 뒤 실패로 끝낸다(#551)
  let dailyJson: string | null = null;
  let monthlyJson: string | null = null;
  try {
    // 수신분이 있으면 교체, 없으면(빈 배열 포함) 로컬분을 되돌려 쓴다.
    // `[]`도 truthy이므로 반드시 length로 판정해야 폴백이 우회되지 않는다.
    if (dailySnapshot?.length && localDaily) {
      // pull: 일 단위 병합(로컬 전용 날짜 보존, #429) — keepLocalSnapshots일 때만 localDaily가 있다
      let localParsed: unknown[] = [];
      try { const v = JSON.parse(localDaily); if (Array.isArray(v)) localParsed = v; } catch { /* 손상분은 무시 */ }
      const { merged, expired } = mergeDailySnapshots(localParsed, dailySnapshot);
      dailyJson = JSON.stringify(merged);
      expiredDaily = expired;
    } else if (dailySnapshot?.length) dailyJson = JSON.stringify(dailySnapshot);
    else if (localDaily) dailyJson = localDaily;
  } catch { /* 일별 계산 실패는 무시 */ }
  try {
    if (monthlySnapshot?.length && localMonthly) {
      // pull: 월 단위 병합(로컬 전용 달 보존) — keepLocalSnapshots일 때만 localMonthly가 있다
      let localParsed: unknown[] = [];
      try { const v = JSON.parse(localMonthly); if (Array.isArray(v)) localParsed = v; } catch { /* 손상분은 무시 */ }
      const currentMonth = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 7);
      monthlyJson = JSON.stringify(mergeMonthlySnapshots(localParsed, monthlySnapshot, currentMonth));
    } else if (monthlySnapshot?.length) monthlyJson = JSON.stringify(monthlySnapshot);
    else if (localMonthly) monthlyJson = localMonthly;
  } catch { /* 월별 계산 실패는 무시 */ }
  const writeRecord = (key: string, json: string | null): boolean => {
    if (json === null) return true;
    try { setItemRelievingArchive(key, json); return true; } catch { return false; }
  };
  if (!writeRecord(STORAGE_KEYS.dailySnapshots, dailyJson)) failReplace();
  if (!writeRecord(STORAGE_KEYS.monthlySnapshots, monthlyJson)) failReplace();
  snapshotRestored = !!(dailySnapshot?.length || monthlySnapshot?.length);
  // 장기 아카이브 복원 — clearAssetData가 지운 로컬분과 수신분 merge
  const mergedArchive = mergeDailyArchives(localArchive, incomingArchive ?? {});
  if (Object.keys(mergedArchive).length > 0 && !writeDailyArchive(mergedArchive, setItemRelievingArchive)) failReplace();
  // 병합 보관 한도에서 밀려난 일별 행은 저장 경로와 같이 장기 아카이브로 이관(idempotent) — 지금 저장된 아카이브에 더한다(C226)
  if (!archiveDailySnapshots(expiredDaily, setItemRelievingArchive)) failReplace();

  // 수신 payload에 실물 키가 없는데(구 백업·구버전 기기) 로컬 실물이 남아 있으면 true — 가져오기 UI가 토스트 1줄을 띄운다
  const physicalKept = validated.physicalAssets === undefined && (readPhysicalAssets()?.length ?? 0) > 0;
  // 반환 assetData(화면 state 갱신용)도 저장소와 같게 — 키 없음=로컬 유지이므로 로컬 실물을 합쳐 돌려준다
  if (validated.physicalAssets === undefined) {
    const kept = readPhysicalAssets();
    if (kept) validated = { ...validated, physicalAssets: kept };
  }
  // 주식 이름표(#239) — payload 최상위 `stockLabels`. 필드가 없으면 쓰기 호출을 하지 않아 로컬 값을 손대지 않는다.
  // 파일 가져오기·데모 주입은 교체, 동기화 pull(mergeStockLabels)만 티커별 병합. 실패해도 자산 복원은 막지 않는다.
  let stockLabelsRepush = false;
  try {
    stockLabelsRepush = applyIncomingStockLabels(p.stockLabels, { merge: mergeStockLabels }).repush;
  } catch {
    // 이름표 반영 실패는 무시(자산은 이미 복원됨)
  }
  // 현금 거래 분류 표시(#329) — payload 최상위 `cashTxTags`. saveAssetData 뒤라 조인 기준이 방금 저장한 거래다.
  // 필드 없음 = 로컬 유지, 있으면 id 합집합. 동기화 pull(mergeStockLabels)에서만 재-push를 판정한다. 실패해도 자산 복원은 막지 않는다.
  let cashTxTagsRepush = false;
  try {
    cashTxTagsRepush = applyIncomingCashTxTags(p.cashTxTags, { merge: mergeStockLabels, live: validated.cashTransactions ?? [] }).repush;
  } catch {
    // 표시 반영 실패는 무시(자산은 이미 복원됨)
  }
  return { assetData: validated, snapshotRestored, mergedAdditions, remoteIds, physicalKept, stockLabelsRepush, cashTxTagsRepush };
}

export function importAssetData(file: File): Promise<{ assetData: AssetData; snapshotRestored: boolean; physicalKept: boolean }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const parsed = JSON.parse(e.target?.result as string);
        resolve(applyImportedPayload(parsed, { reason: "import" }));
      } catch (error) {
        reject(error);
      }
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

/** 백업 파일을 읽어 JSON으로 파싱만 한다(5.249 미리보기용 — 저장소 쓰기 0). 형식이 틀리면 reject */
export function readImportFile(file: File): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try { resolve(JSON.parse(e.target?.result as string)); } catch (error) { reject(error); }
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

// 스크린샷 가져오기 전용: stockSchema superRefine(ticker 필수) 우회 저장
export function saveAssetDataRaw(data: AssetData): boolean {
  if (typeof window === "undefined") return false;
  try {
    const { rest, physical } = splitPhysical(data);
    const payload = { ...rest, lastUpdated: new Date().toISOString() };
    commitMainKey(() => payload, physical); // 보류 재부착은 saveAssetData와 같은 헬퍼(누락 시 보류 소실)
    return true;
  } catch {
    return false;
  }
}

export function clearAssetData(): boolean {
  if (typeof window === "undefined") return false;
  try {
    // 동기화/초기화 시 보존해야 하는 중요 기기 메타데이터 키 목록
    const keepKeys: string[] = [
      STORAGE_KEYS.tutorialStatus,
      STORAGE_KEYS.syncState,
      STORAGE_KEYS.geminiUsage,
      STORAGE_KEYS.collapsibleUsed,
      STORAGE_KEYS.financeApiErrorCount,
      // 백업 메타(마지막 백업 시각·넛지 노출일)는 기기 메타데이터 — 가져오기(applyImportedPayload)가 이 함수를
      // 거치므로 보존하지 않으면 백업 파일을 복원할 때마다 "백업한 적 없음"으로 잘못 판정된다.
      // ("모든 데이터 삭제"는 사용자의 명시적 의도이므로 호출처에서 별도로 지운다)
      STORAGE_KEYS.backup,
      // 세금 안내 배너 닫기 상태도 기기 로컬 메타 — 보존하지 않으면 복원·동기화 pull 때마다 닫은 배너가 되살아난다
      STORAGE_KEYS.taxNotice,
      // 자산 최신화 상태(카테고리별 마지막 갱신일)도 기기 로컬 메타 — backup과 동일 근거로 보존하지
      // 않으면 백업 복원·동기화 pull 때마다 "최신화한 적 없음"으로 되돌아가 넛지가 부당하게 재노출된다
      STORAGE_KEYS.assetRefresh,
      // GA 1회성 플래그(S-4.28)도 기기 로컬 메타 — 보존하지 않으면 백업 복원·동기화 pull·재입력 때마다
      // first_asset_saved가 중복 발생해 활성화 전환 지표가 부풀려진다
      STORAGE_KEYS.gaFlags,
      // 기능 팁 해제·방문 기록(`secretasset_feature_usage`)도 기기 로컬 메타(#147 A3) — 보존하지 않으면 동기화 pull·백업 복원마다
      // '그대로 두기'(relink-offer)·기능 추천 팁 해제가 풀려 되살아난다. "모든 데이터 삭제"는 settings-page에서 명시 삭제한다
      STORAGE_KEYS.featureUsage,
    ];

    const keysToRemove = Object.keys(localStorage).filter((k) => {
      if (!k.startsWith("secretasset_")) return false;
      if (keepKeys.includes(k)) return false;
      // 공지 열람 단일 키 보존 (secretasset_notice_seen — 가져오기 후 공지 재노출 방지)
      if (k.startsWith("secretasset_notice_seen")) return false;
      // 앱잠금 비밀번호 해시/활성화 키 보존 (동기화 pull이 잠금 인증을 지우지 않도록)
      if (k.startsWith("secretasset_pwa_auth")) return false;
      return true;
    });

    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }
    return true;
  } catch (error) {
    return false;
  }
}

// 캐시 프리픽스 일괄 삭제 (사용자 데이터는 보존)
// 신규 캐시 종류 추가 시 STORAGE_KEY_PREFIXES에 등록하고 여기에 분기 추가
export function clearUserCaches(): number {
  if (typeof window === "undefined") return 0;
  let count = 0;
  // profit 관련 prefix 키 일괄 제거
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(STORAGE_KEY_PREFIXES.profit)) {
      localStorage.removeItem(key);
      count++;
    }
  }
  // 환율 관련 캐시 전체 제거
  const exchangeKeys: string[] = [
    STORAGE_KEYS.exchangeRate,
    STORAGE_KEYS.exchangeSyncDate,
    STORAGE_KEYS.exchangeHistory,
  ];
  for (const key of exchangeKeys) {
    if (localStorage.getItem(key) !== null) {
      localStorage.removeItem(key);
      count++;
    }
  }
  return count;
}

// ─── 공유 토큰 시스템 V7.1 (PIN Support) ──────────────────────────────────

const PIVOT_DATE = Date.UTC(2020, 0, 1); // 2020-01-01 UTC 기준

/**
 * [V7.1 수정 사항]
 * 1. 4자리 PIN 인증 지원: PIN 입력 시 데이터를 XOR 암호화하여 보호
 * 2. PIN 검증 기능: 복호화 후 "OK|" 접두사를 확인하여 비밀번호 일치 여부 판단
 */

const DICT = {
  // officetel·villa는 끝에 가법 추가 — 기존 인덱스(0~4) 불변으로 구 토큰 파싱 호환 (R3)
  re: ["apartment", "house", "land", "commercial", "other", "officetel", "villa"],
  st: ["domestic", "foreign", "irp", "isa", "pension", "unlisted"],
  lo: ["credit", "minus", "mortgage-home", "mortgage-stock", "mortgage-insurance", "mortgage-deposit", "mortgage-other"],
  ca: ["bank", "cash", "deposit", "savings", "cma"],
  cu: ["KRW", "USD", "JPY"],
  ins: [
    // 1금융권 (시중은행) - financialInstitutions
    "KB국민은행", "신한은행", "우리은행", "하나은행", "NH농협은행", "IBK기업은행", "KDB산업은행", "SC제일은행", "한국씨티은행",
    // 인터넷전문은행
    "카카오뱅크", "토스뱅크", "케이뱅크",
    // 지방은행
    "부산은행", "경남은행", "대구은행", "광주은행", "전북은행", "제주은행", "iM뱅크",
    // 2금융권
    "새마을금고", "신협", "수협", "우체국", "저축은행", "삼성생명", "한화생명", "교보생명",
    // 기타
    "기타",
    // 대형 증권사 - securitiesFirms
    "미래에셋증권", "삼성증권", "한국투자증권", "NH투자증권", "KB증권", "메리츠증권", "신한투자증권", "하나증권", "대신증권", "교보증권",
    // 온라인/기타 증권사
    "키움증권", "유안타증권", "이베스트투자증권", "카카오페이증권", "토스증권",
    // 암호화폐 거래소
    "Upbit", "Bithumb", "Binance", "Coinone", "Korbit", "Bybit", "OKX", "Coinbase", "Kraken", "MEXC", "Gate.io", "Bitget", "KuCoin"
  ]
} as const;

// lz-string URI safe alphabet: 64+1 characters
const URI_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-$";

const cryptWithPin = (str: string, pin: string, decrypt = false) => {
  if (!pin || pin.length !== 4) return str;
  const pinNumbers = pin.split("").map(Number);
  const len = URI_ALPHABET.length;
  return str.split("").map((c, i) => {
    const idx = URI_ALPHABET.indexOf(c);
    if (idx === -1) return c; // Alphabet 외의 문자는 그대로 유지
    const shift = pinNumbers[i % pinNumbers.length];
    const newIdx = decrypt
      ? (idx - shift + len) % len
      : (idx + shift) % len;
    return URI_ALPHABET[newIdx];
  }).join("");
};

// Zero-Knowledge용 가변 길이 문자열 암호화 (PIN + LocalKey)
const cryptWithKey = (str: string, key: string, decrypt = false) => {
  if (!key) return str;
  const len = URI_ALPHABET.length;
  return str.split("").map((c, i) => {
    const idx = URI_ALPHABET.indexOf(c);
    if (idx === -1) return c;
    const shift = key.charCodeAt(i % key.length);
    const newIdx = decrypt
      ? (idx - shift + len * 256) % len
      : (idx + shift) % len;
    return URI_ALPHABET[newIdx];
  }).join("");
};

// 숫자 패턴 압축 (V7.1 개량형: 소수점 정밀도 유지 및 0 처리)
const pNum = (n: any) => {
  if (typeof n !== "number") return "";
  if (n === 0) return "0";

  if (Number.isInteger(n)) {
    if (n % 1000000 === 0) return (n / 1000000).toString(36) + "M";
    if (n % 1000 === 0) return (n / 1000).toString(36) + "K";
    return n.toString(36);
  }

  // 소수점 압축 (최대 12자리 보존)
  const floatStr = n.toFixed(12).replace(/\.?0+$/, "");
  const dotIdx = floatStr.indexOf(".");
  if (dotIdx > -1) {
    const decimals = floatStr.length - dotIdx - 1;
    const scaled = Math.round(n * Math.pow(10, decimals));
    // decimals(Base36 0-c) + scaled(Base36)
    return "_" + decimals.toString(36) + scaled.toString(36);
  }
  return n.toString(36);
};

const uNum = (v: any) => {
  if (!v) return 0;
  if (v === "0") return 0;
  if (typeof v === "string") {
    if (v.startsWith("_")) {
      const decimals = parseInt(v[1], 36);
      const scaled = parseInt(v.substring(2), 36);
      if (isNaN(decimals) || isNaN(scaled)) return 0;
      return scaled / Math.pow(10, decimals);
    }
    if (v.startsWith("F")) return parseFloat(v.substring(1)); // V6 하위 호환용
    if (v.endsWith("M")) return parseInt(v.slice(0, -1), 36) * 1000000;
    if (v.endsWith("K")) return parseInt(v.slice(0, -1), 36) * 1000;
    const p = parseInt(v, 36);
    return isNaN(p) ? 0 : p;
  }
  return typeof v === "number" ? v : 0;
};

// 날짜 패턴 압축 (경과일수)
const pDate = (d?: string) => {
  if (!d) return "";
  const [y, m, day] = d.split('-').map(Number);
  const utcMs = Date.UTC(y, m - 1, day);
  const days = Math.round((utcMs - PIVOT_DATE) / 86400000);
  return days.toString(36);
};

const uDate = (v?: string) => {
  if (!v) return "";
  const ms = PIVOT_DATE + parseInt(v, 36) * 86400000;
  const d = new Date(ms);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

// 월 패턴 압축 ("YYYY-MM" ↔ 2020-01 기준 경과 월수 base36)
const pMonth = (m: string) => {
  if (!m) return "";
  const [y, mo] = m.split("-").map(Number);
  return ((y - 2020) * 12 + (mo - 1)).toString(36);
};
const uMonth = (v: string) => {
  if (!v) return "";
  const total = parseInt(v, 36);
  const year = 2020 + Math.floor(total / 12);
  const month = String((total % 12) + 1).padStart(2, "0");
  return `${year}-${month}`;
};

// 스냅샷 직렬화: daily섹션;monthly섹션 (packV7의 ^ 구분자와 충돌 방지)
const packSnapshots = (s: AssetSnapshots): string => {
  const daily = s.daily
    .map(d => `${pDate(d.date)}|${pNum(d.netAsset)}|${pNum(d.financialAsset)}`)
    .join("~");
  const monthly = s.monthly
    .map(m => `${pMonth(m.month)}|${pNum(m.netAsset)}|${pNum(m.financialAsset)}`)
    .join("~");
  return `${daily};${monthly}`;
};

const unpackSnapshots = (raw: string): AssetSnapshots => {
  // 구 버전 호환: ^ 구분자로 저장된 토큰도 처리
  const sep = raw.includes(";") ? ";" : "^";
  const [dailyRaw, monthlyRaw] = raw.split(sep);
  const daily: DailyAssetSnapshot[] = (dailyRaw ? dailyRaw.split("~") : [])
    .filter(Boolean)
    .map(r => { const f = r.split("|"); return { date: uDate(f[0]), netAsset: uNum(f[1]), financialAsset: uNum(f[2]) }; });
  const monthly: MonthlyAssetSnapshot[] = (monthlyRaw ? monthlyRaw.split("~") : [])
    .filter(Boolean)
    .map(r => { const f = r.split("|"); return { month: uMonth(f[0]), netAsset: uNum(f[1]), financialAsset: uNum(f[2]) }; });
  return { daily, monthly };
};

// 텍스트 정제
const sTxt = (s?: string) => {
  if (!s) return "";
  const clean = s.replace(/\|/g, " ").replace(/~/g, " ").replace(/\^/g, " ");
  const idx = DICT.ins.findIndex(v => clean.includes(v));
  return idx > -1 ? `#${idx}` : clean;
};
const uTxt = (s?: any) => {
  if (typeof s === "string" && s.startsWith("#")) return DICT.ins[parseInt(s.substring(1))] || s;
  return s || "";
};

function packV7(data: AssetData, rates?: { USD: number; JPY: number }, snapshots?: AssetSnapshots, profitBasis?: ProfitBasis, nickname?: string): string {
  const row = (arr: any[]) => {
    while (arr.length > 0 && (arr[arr.length - 1] === "" || arr[arr.length - 1] === 0 || arr[arr.length - 1] === undefined || arr[arr.length - 1] === null)) arr.pop();
    return arr.join("|");
  };
  const section = (items: any[]) => items.map(i => row(i)).join("~");

  const parts = [
    // f[8]~f[13]: 실거래가 연동 검색 키 (S-4.21) — 섹션 끝에 덧붙여 구버전 토큰과 하위호환.
    // marketEstimate*는 파생값이라 미포함(이관 후 접속 시 자동 갱신이 다시 채운다).
    section(data.realEstate.map(i => [DICT.re.indexOf(i.type), sTxt(i.name), sTxt(i.address), pNum(i.purchasePrice), pNum(i.currentValue), pDate(i.purchaseDate), pNum(i.tenantDeposit), sTxt(i.description), sTxt(i.regionCode), sTxt(i.legalDong), sTxt(i.complexName), sTxt(i.addressDetail ?? [i.dongName, i.hoName].filter(Boolean).join(" ")), pNum(i.exclusiveArea), i.areaUnitPreference === "pyeong" ? "p" : ""])),
    section(data.stocks.map(i => [DICT.st.indexOf(i.category), sTxt(i.name), i.name === i.ticker ? "*" : sTxt(i.ticker), pNum(i.quantity), pNum(i.averagePrice), pNum(i.currentPrice), DICT.cu.indexOf(i.currency || "KRW"), pDate(i.purchaseDate), sTxt(i.description), pNum(i.purchaseExchangeRate ?? 0), sTxt(i.broker), i.inactiveStatus === "delisted" ? "d" : i.inactiveStatus === "halted" ? "h" : ""])),
    section(data.crypto.map(i => [sTxt(i.name), i.name === i.symbol ? "*" : sTxt(i.symbol), pNum(i.quantity), pNum(i.averagePrice), pNum(i.currentPrice), pDate(i.purchaseDate), sTxt(i.exchange), sTxt(i.description)])),
    section(data.cash?.map(i => [DICT.ca.indexOf(i.type), sTxt(i.name), pNum(i.balance), DICT.cu.indexOf(i.currency || "KRW"), sTxt(i.institution), sTxt(i.description)]) || []),
    section(data.loans?.map(i => {
      const reIdx = i.linkedRealEstateId ? data.realEstate.findIndex(r => r.id === i.linkedRealEstateId) : -1;
      const stIdx = i.linkedStockId ? data.stocks.findIndex(s => s.id === i.linkedStockId) : -1;
      const caIdx = i.linkedCashId ? data.cash?.findIndex(c => c.id === i.linkedCashId) ?? -1 : -1;
      return [DICT.lo.indexOf(i.type as any), sTxt(i.name), pNum(i.balance), Math.round((i.interestRate || 0) * 1000), pDate(i.startDate), pDate(i.endDate), sTxt(i.institution), sTxt(i.description), reIdx >= 0 ? `r${reIdx}` : "", caIdx >= 0 ? `c${caIdx}` : "", stIdx >= 0 ? `s${stIdx}` : ""];
    }) || []),
    section(data.yearlyNetAssets.map(i => [i.year, pNum(i.netAsset), sTxt(i.note)])),
    pDate(data.lastUpdated.split('T')[0]),
    rates ? `${pNum(rates.USD)}|${pNum(rates.JPY)}` : "",
    snapshots ? packSnapshots(snapshots) : "",
    // parts[9]: 종가 기준 옵션 ("k"=kstAccessDay, 그 외/빈값=기본 sameBusinessDay)
    profitBasis === "kstAccessDay" ? "k" : "",
    // parts[10]: 거래 내역
    section(data.transactions?.map(t => {
      const stIdx = data.stocks.findIndex(s => s.id === t.stockId);
      return [
        t.type === "buy" ? "b" : "s",
        sTxt(t.stockName),
        sTxt(t.ticker),
        pNum(t.quantity),
        pNum(t.price),
        DICT.cu.indexOf(t.currency || "KRW"),
        pDate(t.date),
        pNum(t.exchangeRate ?? 0),
        pNum(t.fee ?? 0),
        t.reflected ? "1" : "0",
        sTxt(t.memo),
        stIdx >= 0 ? stIdx.toString() : t.stockId,
      ];
    }) || []),
    // parts[11]: 프로필 닉네임
    sTxt(nickname || ""),
    // parts[12]: 현금 입출금 내역 (S-4.22) — 꼬리 추가라 구버전 토큰과 하위호환. caIdx로 부모 계좌 참조.
    section(data.cashTransactions?.map(t => {
      const caIdx = data.cash?.findIndex(c => c.id === t.cashId) ?? -1;
      return [
        t.type === "deposit" ? "d" : "w",
        pNum(t.amount),
        DICT.cu.indexOf(t.currency || "KRW"),
        pDate(t.date),
        t.recurring ? "1" : "0",
        t.reflected ? "1" : "0",
        sTxt(t.memo),
        caIdx >= 0 ? caIdx.toString() : t.cashId,
      ];
    }) || []),
    // parts[13]: 대출 상환/추가대출 내역 (S-4.24) — 꼬리 추가라 구버전 토큰과 하위호환. loanIdx로 부모 대출 참조.
    // 통화 필드 없음(대출은 항상 KRW) — cashTransactions보다 필드 1개 적다.
    section(data.loanTransactions?.map(t => {
      const loanIdx = data.loans?.findIndex(l => l.id === t.loanId) ?? -1;
      return [
        t.type === "repay" ? "p" : "b",
        pNum(t.amount),
        pDate(t.date),
        t.reflected ? "1" : "0",
        sTxt(t.memo),
        loanIdx >= 0 ? loanIdx.toString() : t.loanId,
      ];
    }) || []),
    // parts[14]: 암호화폐 매수/매도 내역 (S-4.25) — 꼬리 추가라 구버전 토큰과 하위호환. crIdx로 부모 코인 참조.
    // 통화 필드 없음(코인은 항상 KRW) — transactions(주식)보다 필드 3개 적다(currency·exchangeRate·fee 없음).
    section(data.cryptoTransactions?.map(t => {
      const crIdx = data.crypto.findIndex(c => c.id === t.cryptoId);
      return [
        t.type === "buy" ? "b" : "s",
        pNum(t.quantity),
        pNum(t.price),
        pDate(t.date),
        t.reflected ? "1" : "0",
        sTxt(t.memo),
        crIdx >= 0 ? crIdx.toString() : t.cryptoId,
      ];
    }) || []),
  ];

  return parts.join("^");
}

function unpackV7(raw: string): { data: any, rates?: { USD: number, JPY: number }, snapshots?: AssetSnapshots, profitBasis?: ProfitBasis, nickname?: string } {
  const parts = raw.split("^");
  const gid = () => Math.random().toString(36).substring(2, 11);
  const getIdx = (idx: any, list: readonly string[]) => list[parseInt(idx)] || list[0];

  const section = (idx: number) => (parts[idx] ? parts[idx].split("~") : []).filter(r => r !== "");
  const fields = (r: string) => r.split("|");

  // 각 섹션을 먼저 ID 배열과 함께 생성하여 loans에서 인덱스로 역참조
  const reIds: string[] = [];
  const stIds: string[] = [];
  const caIds: string[] = [];
  const loIds: string[] = [];
  const crIds: string[] = [];

  const realEstate = section(0).map(r => {
    const f = fields(r);
    const name = uTxt(f[1]) || "무명";
    const id = gid();
    reIds.push(id);
    // 실거래가 연동 검색 키 — 빈 값이 ""/0으로 저장되면 자동 갱신 판정을 흐리므로 있을 때만 넣는다
    const regionCode = uTxt(f[8]);
    const legalDong = uTxt(f[9]);
    const complexName = uTxt(f[10]);
    const addressDetail = uTxt(f[11]);
    const exclusiveArea = uNum(f[12]);
    return {
      id, type: getIdx(f[0], DICT.re), name, address: uTxt(f[2]), purchasePrice: uNum(f[3]), currentValue: uNum(f[4]),
      purchaseDate: uDate(f[5]), tenantDeposit: uNum(f[6]), description: uTxt(f[7]),
      ...(regionCode ? { regionCode } : {}),
      ...(legalDong ? { legalDong } : {}),
      ...(complexName ? { complexName } : {}),
      ...(addressDetail ? { addressDetail } : {}),
      ...(exclusiveArea > 0 ? { exclusiveArea } : {}),
      ...(f[13] === "p" ? { areaUnitPreference: "pyeong" as const } : {}),
    };
  });
  const stocks = section(1).map(r => {
    const f = fields(r);
    const name = uTxt(f[1]) || "무명";
    const id = gid();
    stIds.push(id);
    const purchaseExchangeRate = uNum(f[9]);
    const broker = uTxt(f[10]);
    const inactiveCode = uTxt(f[11]);
    const inactiveStatus = inactiveCode === "d" ? "delisted" : inactiveCode === "h" ? "halted" : undefined;
    return { id, category: getIdx(f[0], DICT.st), name, ticker: f[2] === "*" ? name : (uTxt(f[2]) || ""), quantity: uNum(f[3]), averagePrice: uNum(f[4]), currentPrice: uNum(f[5]), currency: getIdx(f[6], DICT.cu), purchaseDate: uDate(f[7]), description: uTxt(f[8]), ...(purchaseExchangeRate > 0 ? { purchaseExchangeRate } : {}), ...(broker ? { broker } : {}), ...(inactiveStatus ? { inactiveStatus } : {}) };
  });
  const crypto = section(2).map(r => {
    const f = fields(r);
    const name = uTxt(f[0]) || "무명";
    const id = gid();
    crIds.push(id);
    return { id, name, symbol: f[1] === "*" ? name : (uTxt(f[1]) || "SYMBOL"), quantity: uNum(f[2]), averagePrice: uNum(f[3]), currentPrice: uNum(f[4]), purchaseDate: uDate(f[5]), exchange: uTxt(f[6]), description: uTxt(f[7]) };
  });
  const cash = section(3).map(r => {
    const f = fields(r);
    const id = gid();
    caIds.push(id);
    return { id, type: getIdx(f[0], DICT.ca), name: uTxt(f[1]) || "무명", balance: uNum(f[2]), currency: getIdx(f[3], DICT.cu), institution: uTxt(f[4]), description: uTxt(f[5]) };
  });
  const loans = section(4).map(r => {
    const f = fields(r);
    const reIdx = f[8]?.startsWith("r") ? parseInt(f[8].substring(1)) : -1;
    const caIdx = f[9]?.startsWith("c") ? parseInt(f[9].substring(1)) : -1;
    const stIdx = f[10]?.startsWith("s") ? parseInt(f[10].substring(1)) : -1;
    const id = gid();
    loIds.push(id);
    return {
      id,
      type: getIdx(f[0], DICT.lo),
      name: uTxt(f[1]) || "무명",
      balance: uNum(f[2]),
      interestRate: (parseInt(f[3]) || 0) / 1000,
      startDate: uDate(f[4]),
      endDate: uDate(f[5]),
      institution: uTxt(f[6]),
      description: uTxt(f[7]),
      ...(reIdx >= 0 && reIds[reIdx] ? { linkedRealEstateId: reIds[reIdx] } : {}),
      ...(caIdx >= 0 && caIds[caIdx] ? { linkedCashId: caIds[caIdx] } : {}),
      ...(stIdx >= 0 && stIds[stIdx] ? { linkedStockId: stIds[stIdx] } : {}),
    };
  });

  const transactions = section(10).map(r => {
    const f = fields(r);
    const reflected = f[9] === "1";
    const rawStockId = f[11] || "";
    const isIndex = /^\d+$/.test(rawStockId);
    const stIdx = isIndex ? parseInt(rawStockId, 10) : -1;
    let stockId = (stIdx >= 0 && stIdx < stIds.length) ? stIds[stIdx] : "";

    if (!stockId && rawStockId) {
      // Backward compatibility: match legacy raw stock IDs using ticker or name
      const ticker = uTxt(f[2]) || "";
      const stockName = uTxt(f[1]) || "";
      const matched = stocks.find(s => 
        (ticker && s.ticker === ticker) || 
        (stockName && s.name === stockName)
      );
      stockId = matched ? matched.id : rawStockId;
    }

    return {
      id: `tx_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      type: f[0] === "b" ? "buy" as const : "sell" as const,
      stockName: uTxt(f[1]) || "",
      ticker: uTxt(f[2]) || "",
      quantity: uNum(f[3]),
      price: uNum(f[4]),
      currency: getIdx(f[5], DICT.cu),
      date: uDate(f[6]),
      exchangeRate: uNum(f[7]) || undefined,
      fee: uNum(f[8]) || undefined,
      reflected,
      memo: uTxt(f[10]) || undefined,
      stockId,
      createdAt: new Date().toISOString(),
    };
  });

  // 현금 입출금 내역 (S-4.22) — caIdx로 부모 계좌 재연결. 계좌 못 찾으면 제외.
  const cashTransactions = section(12).map(r => {
    const f = fields(r);
    const rawCa = f[7] || "";
    const isIdx = /^\d+$/.test(rawCa);
    const caIdx = isIdx ? parseInt(rawCa, 10) : -1;
    const cashId = (caIdx >= 0 && caIdx < caIds.length) ? caIds[caIdx] : (isIdx ? "" : rawCa);
    return {
      id: `ctx_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      cashId,
      type: f[0] === "d" ? "deposit" as const : "withdrawal" as const,
      amount: uNum(f[1]),
      currency: getIdx(f[2], DICT.cu),
      date: uDate(f[3]),
      ...(f[4] === "1" ? { recurring: true } : {}),
      reflected: f[5] === "1",
      memo: uTxt(f[6]) || undefined,
      createdAt: new Date().toISOString(),
    };
  }).filter(t => t.cashId);

  // 대출 상환/추가대출 내역 (S-4.24) — loIdx로 부모 대출 재연결. 대출 못 찾으면 제외.
  const loanTransactions = section(13).map(r => {
    const f = fields(r);
    const rawLo = f[5] || "";
    const isIdx = /^\d+$/.test(rawLo);
    const loIdx = isIdx ? parseInt(rawLo, 10) : -1;
    const loanId = (loIdx >= 0 && loIdx < loIds.length) ? loIds[loIdx] : (isIdx ? "" : rawLo);
    return {
      id: `ltx_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      loanId,
      type: f[0] === "p" ? "repay" as const : "borrow" as const,
      amount: uNum(f[1]),
      date: uDate(f[2]),
      reflected: f[3] === "1",
      memo: uTxt(f[4]) || undefined,
      createdAt: new Date().toISOString(),
    };
  }).filter(t => t.loanId);

  // 암호화폐 매수/매도 내역 (S-4.25) — crIdx로 부모 코인 재연결. 코인 못 찾으면 제외.
  const cryptoTransactions = section(14).map(r => {
    const f = fields(r);
    const rawCr = f[6] || "";
    const isIdx = /^\d+$/.test(rawCr);
    const crIdx = isIdx ? parseInt(rawCr, 10) : -1;
    const cryptoId = (crIdx >= 0 && crIdx < crIds.length) ? crIds[crIdx] : (isIdx ? "" : rawCr);
    const coin = crypto.find(c => c.id === cryptoId);
    return {
      id: `crtx_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      cryptoId,
      symbol: coin?.symbol || "",
      name: coin?.name || "",
      type: f[0] === "b" ? "buy" as const : "sell" as const,
      quantity: uNum(f[1]),
      price: uNum(f[2]),
      date: uDate(f[3]),
      reflected: f[4] === "1",
      memo: uTxt(f[5]) || undefined,
      createdAt: new Date().toISOString(),
    };
  }).filter(t => t.cryptoId);

  const data = {
    realEstate,
    stocks,
    crypto,
    cash,
    loans,
    yearlyNetAssets: section(5).map(r => {
      const f = fields(r);
      return { year: parseInt(f[0]) || new Date().getFullYear(), netAsset: uNum(f[1]), note: uTxt(f[2]) };
    }),
    transactions,
    cashTransactions,
    loanTransactions,
    cryptoTransactions,
    lastUpdated: new Date().toISOString(),
    nickname: parts[11] ? uTxt(parts[11]) || "" : "",
  };

  let rates;
  if (parts[7]) {
    const r = parts[7].split("|");
    rates = { USD: uNum(r[0]), JPY: uNum(r[1]) };
  }

  let snapshots: AssetSnapshots | undefined;
  if (parts[8]) {
    snapshots = unpackSnapshots(parts[8]);
  }

  // parts[9]: 종가 기준 옵션 (없으면 기본 sameBusinessDay)
  const profitBasis: ProfitBasis | undefined = parts[9] === "k" ? "kstAccessDay" : undefined;

  // parts[11]: 프로필 닉네임 (구버전 토큰엔 없음)
  const nickname = parts[11] ? uTxt(parts[11]) || undefined : undefined;

  return { data, rates, snapshots, profitBasis, nickname };
}

export async function generateShareToken(data: AssetData, rates?: { USD: number; JPY: number }, pin?: string, localKey?: string, snapshots?: AssetSnapshots, profitBasis?: ProfitBasis, nickname?: string): Promise<string> {
  try {
    const packed = packV7(data, rates, snapshots, profitBasis, nickname);

    if (pin && pin.length === 4) {
      if (localKey) {
        // v73A: AES-256-GCM + PBKDF2(PIN, URL키‖salt) — 압축 후 암호화 (share-crypto)
        return await encryptShare(packed, pin, localKey);
      }
      // V7.1: 압축된 결과물에 PIN 기반 시프팅 적용
      return "v71P" + cryptWithPin(LZString.compressToEncodedURIComponent("OK|" + packed), pin);
    }
    return "v71N" + LZString.compressToEncodedURIComponent("OK|" + packed);
  } catch (error) {
    return "";
  }
}

export type ParseResult = { data: AssetData, rates?: { USD: number, JPY: number }, snapshots?: AssetSnapshots, profitBasis?: ProfitBasis, nickname?: string } | { pinRequired: true } | null;

export async function parseShareToken(token: string, pin?: string, localKey?: string): Promise<ParseResult> {
  if (!token) return null;
  try {
    // 최신 Zero-Knowledge 버전 (v73A: AES-GCM)
    if (token.startsWith("v73A")) {
      if (!localKey) return null;
      if (!pin) return { pinRequired: true };
      const packed = await decryptShare(token, pin, localKey);
      if (!packed) return null; // PIN/Key 틀림·변조 (GCM 인증 실패)
      const result = unpackV7(packed);
      if (result.nickname !== undefined && result.data) {
        result.data.nickname = result.nickname;
      }
      return {
        data: assetDataSchema.parse(result.data),
        rates: result.rates,
        snapshots: result.snapshots,
        profitBasis: result.profitBasis,
        nickname: result.nickname,
      };
    }

    // 구 Zero-Knowledge 버전 (v72Z, 읽기 전용 하위호환 — 문자 시프트 방식)
    if (token.startsWith("v72Z")) {
      if (!localKey) return null; // localKey가 없으면 인증키가 누락된 잘못된 접근이므로 즉시 실패
      if (!pin) return { pinRequired: true };

      const fullKey = pin + localKey;
      const compressed = cryptWithKey(token.substring(4), fullKey, true);

      const dsv = LZString.decompressFromEncodedURIComponent(compressed);
      if (!dsv || !dsv.startsWith("OK|")) return null; // PIN/Key 틀림 또는 데이터 손상

      const result = unpackV7(dsv.substring(3));
      if (result.nickname !== undefined && result.data) {
        result.data.nickname = result.nickname;
      }
      return {
        data: assetDataSchema.parse(result.data),
        rates: result.rates,
        snapshots: result.snapshots,
        profitBasis: result.profitBasis,
        nickname: result.nickname,
      };
    }

    // 최신 버전 (v71P, v71N) 처리 (압축 결과에 시프팅 적용)
    if (token.startsWith("v71")) {
      const type = token[3]; // N or P
      let compressed = token.substring(4);

      if (type === "P") {
        if (!pin) return { pinRequired: true };
        compressed = cryptWithPin(compressed, pin, true);
      }

      const dsv = LZString.decompressFromEncodedURIComponent(compressed);
      if (!dsv || !dsv.startsWith("OK|")) return null; // PIN 틀림 또는 데이터 손상

      const result = unpackV7(dsv.substring(3));
      if (result.nickname !== undefined && result.data) {
        result.data.nickname = result.nickname;
      }
      return {
        data: assetDataSchema.parse(result.data),
        rates: result.rates,
        snapshots: result.snapshots,
        profitBasis: result.profitBasis,
        nickname: result.nickname,
      };
    }

    // 하위 호환성 (V7.1:N:, V7.1:P:, V7.0)
    const decompressed = LZString.decompressFromEncodedURIComponent(token);

    if (decompressed && decompressed.startsWith("vlt-fl-v7.1:")) {
      const parts = decompressed.split(":");
      const flag = parts[2];
      let dsv = parts.slice(3).join(":");
      if (flag === "P") {
        if (!pin) return { pinRequired: true };
        const decrypted = xor(dsv, pin);
        if (!decrypted.startsWith("OK|")) return null;
        dsv = decrypted.substring(3);
      }
      const result = unpackV7(dsv);
      if (result.nickname !== undefined && result.data) {
        result.data.nickname = result.nickname;
      }
      return { data: assetDataSchema.parse(result.data), rates: result.rates, snapshots: result.snapshots };
    }

    if (decompressed && decompressed.startsWith("vlt-fl-v7.0:")) {
      const dsv = decompressed.substring("vlt-fl-v7.0:".length);
      const result = unpackV7(dsv);
      if (result.nickname !== undefined && result.data) {
        result.data.nickname = result.nickname;
      }
      return { data: assetDataSchema.parse(result.data), rates: result.rates, snapshots: result.snapshots };
    }

    // V6.x 하위 호환 (Base64 + XOR)
    const fromSafe = (s: string) => s.replace(/\./g, '+').replace(/_/g, '/');
    const SHARED_KEY_V6 = "vlt-fl-v6.2";
    const raw = LZString.decompressFromBase64(fromSafe(token));
    if (raw) {
      const deob = raw.split("").map((char, i) =>
        String.fromCharCode(char.charCodeAt(0) ^ SHARED_KEY_V6.charCodeAt(i % SHARED_KEY_V6.length))
      ).join("");
      const result = unpackV7(deob);
      if (result.nickname !== undefined && result.data) {
        result.data.nickname = result.nickname;
      }
      return { data: assetDataSchema.parse(result.data), rates: result.rates, snapshots: result.snapshots };
    }

    return null;
  } catch (error) {
    console.error("Token parsing error:", error);
    return null;
  }
}

const xor = (str: string, key: string) => {
  return str.split("").map((c, i) => String.fromCharCode(c.charCodeAt(0) ^ key.charCodeAt(i % key.length))).join("");
};

