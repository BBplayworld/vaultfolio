"use client";

/**
 * cloud-sync/sync-client.ts
 * Ed25519 서명 요청으로 push/pull/meta. 암호화는 crypto.ts, 직렬화/복원은 asset-storage 재사용.
 * 모든 요청은 단일 헤더 `x-sync-auth`(base64url{assetId,ts,nonce,sig})로 인증.
 */

import {
  buildExportPayload, applyImportedPayload, collectAssetIds, getAssetData, getHeldIds, isAssetDataUnreadable, pushBlockReason,
  PullWipeConfirmError, PreserveRequiredError,
} from "@/lib/asset/asset-storage";
import {
  encryptPayload, decryptPayload, signMessage, sha256Hex, randomNonce, toBase64, toBase64Url,
  type AssetKeys, type EncryptedBlob,
} from "./crypto";
import { SYNC_AUTH_HEADER, isCloudSyncEnabled } from "./config";
import { getVersion, markSynced, getSyncedIds, setSyncedIds } from "./sync-state";

export { getLastSyncedAt } from "./sync-state";

// 단일 인증 토큰 생성. canonical = [method, assetId, ...extra, ts, nonce]
async function makeAuthToken(
  method: "GET" | "PUT",
  assetId: string,
  privKey: Uint8Array,
  extra: (string | number)[] = []
): Promise<string> {
  const ts = Math.floor(Date.now() / 1000);
  const nonce = randomNonce();
  const canonical = [method, assetId, ...extra, ts, nonce].join("|");
  const sig = await signMessage(canonical, privKey);
  return toBase64Url(new TextEncoder().encode(JSON.stringify({ assetId, ts, nonce, sig })));
}

export type PushResult =
  | { status: "ok"; version: number }
  // 기록 보호 차단(C6) — 전체 읽기 실패(unreadable) 또는 비정상적으로 모두 비어 있음(empty). 서버 요청 0, 동기화 상태는 '일시 중지'
  | { status: "blocked"; reason: "unreadable" | "empty" }
  | { status: "conflict"; remoteVersion: number }
  | { status: "error"; message: string };

export type PullResult =
  | { status: "ok"; version: number; mergedAdditions: boolean }
  | { status: "empty" }
  // 다른 기기에서 자산이 모두 지워진 상태로 왔다(조건 P, S5) — 적용하지 않았다. 사용자가 확인하면 confirmWipe로 다시 부른다
  | { status: "confirm-wipe"; version: number; kind: "empty" | "replaced" }
  // 교체 전 이 기기 원문 보관본을 만들지 못했다(G5, S6) — 원문 파일을 내려받은 뒤 다시 시도
  | { status: "preserve-failed" }
  // 이 기기 저장 데이터를 읽지 못해(읽기 전용) 자동 반영을 막았다
  | { status: "blocked" }
  | { status: "error"; message: string };

// 입구 가드 — 동기화가 꺼진 환경(preview·비상 차단)에서는 UI와 무관하게 /api/sync 요청을 보내지 않는다.
const DISABLED_MESSAGE = "동기화를 사용할 수 없는 환경입니다.";

export async function pushAsset(assetId: string, keys: AssetKeys): Promise<PushResult> {
  if (!isCloudSyncEnabled()) return { status: "error", message: DISABLED_MESSAGE };
  // 기록 보호(C6): 읽기 전용이거나 payload가 비정상적으로 비어 있으면 서버에 아무것도 보내지 않는다
  const blocked = pushBlockReason(getSyncedIds());
  if (blocked) return { status: "blocked", reason: blocked };
  try {
    // 기준점 갱신용으로 같은 시점의 assetData를 함께 잡는다(사이에 await가 없어 payload와 동일 원본). 보류 항목도 payload에 실리므로 기준점에 넣는다.
    const pushedIds = collectAssetIds(getAssetData(), getHeldIds());
    const blob = await encryptPayload(buildExportPayload(), keys.encKey);
    const baseVersion = getVersion();
    const ctHash = await sha256Hex(blob.ciphertext);
    const token = await makeAuthToken("PUT", assetId, keys.privKey, [baseVersion, ctHash]);
    const res = await fetch("/api/sync", {
      method: "PUT",
      headers: { "Content-Type": "application/json", [SYNC_AUTH_HEADER]: token },
      body: JSON.stringify({ iv: blob.iv, ciphertext: blob.ciphertext, baseVersion, pubKey: toBase64(keys.pubKey) }),
    });
    if (res.status === 409) {
      const data = (await res.json()) as { asset?: { version?: number } };
      return { status: "conflict", remoteVersion: data.asset?.version ?? 0 };
    }
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return { status: "error", message: data.error || "백업에 실패했습니다." };
    }
    const data = (await res.json()) as { version: number };
    markSynced(data.version);
    // 방금 올린 항목들이 곧 새 기준점 — 다음 pull에서 "이건 예전에 서버와 맞춰졌던 항목"으로
    // 판정되어, 원격에서 사라졌다면 삭제로 존중된다.
    setSyncedIds(pushedIds);
    return { status: "ok", version: data.version };
  } catch {
    return { status: "error", message: "네트워크 오류가 발생했습니다." };
  }
}

/**
 * @param merge 로컬의 **아직 안 올라간 신규 항목**을 원격 데이터에 되살릴지(기본 true).
 *  `false`는 connect(다른 금고를 새로 채택) 전용 — 로컬 잔여 자산을 남의 금고에 섞으면 안 된다.
 *  기준점(syncedIds)이 없으면(구버전·첫 동기화) merge 값과 무관하게 원격이 그대로 대체한다.
 */
export async function pullAsset(assetId: string, keys: AssetKeys, { merge = true, confirmWipe = false, riskArchive = false }: { merge?: boolean; confirmWipe?: boolean; riskArchive?: boolean } = {}): Promise<PullResult> {
  if (!isCloudSyncEnabled()) return { status: "error", message: DISABLED_MESSAGE };
  // 이 기기 본 키를 읽지 못하는 동안은 pull도 막는다(C5) — 교체는 보관본을 만든 사용자 선택(백업 파일 가져오기)으로만
  if (isAssetDataUnreadable()) return { status: "blocked" };
  try {
    // clearAssetData 전에 미리 읽어둔다(keepKeys로 보존되지만 순서 의존을 만들지 않는다)
    const syncedIds = merge ? getSyncedIds() : null;
    const token = await makeAuthToken("GET", assetId, keys.privKey);
    const res = await fetch("/api/sync", { method: "GET", headers: { [SYNC_AUTH_HEADER]: token } });
    if (res.status === 404) return { status: "empty" };
    if (res.status === 401) return { status: "error", message: "금고 암호가 올바르지 않습니다." };
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return { status: "error", message: data.error || "불러오기에 실패했습니다." };
    }
    const data = (await res.json()) as { asset: EncryptedBlob & { version: number } };
    let payload: unknown;
    try {
      payload = await decryptPayload({ iv: data.asset.iv, ciphertext: data.asset.ciphertext }, keys.encKey);
    } catch {
      return { status: "error", message: "복호화 실패 — 금고 암호가 올바르지 않습니다." };
    }
    // 검증 실패 시 throw → 기존 데이터 보존.
    // keepLocalSnapshots: 스냅샷 없는 기기가 push했다고 해서 이 기기의 순자산 이력을 지우지 않는다.
    // syncedIds: 다른 기기가 거의 동시에 push해 이 기기가 막 추가한 자산이 pull로 사라지는 것을
    // 막되, 기준점에 있던 항목이 원격에서 사라졌으면 "원격에서 삭제됨"으로 존중한다.
    // cashTxTagsRepush: 현금 거래 분류 표시(#329) — 수신에 필드가 없거나(구버전 기기 push) 이 기기에만 있는 표시가 있으면 다시 올린다.
    // mergeStockLabels: 주식 이름표(#239)는 티커별 병합 — 이 기기 쪽이 더 새 값이면(stockLabelsRepush) 아래에서 재-push 표시에 합친다.
    let applied: ReturnType<typeof applyImportedPayload>;
    try {
      applied = applyImportedPayload(payload, { keepLocalSnapshots: true, syncedIds, mergeStockLabels: true, confirmWipe, riskArchive });
    } catch (e) {
      if (e instanceof PullWipeConfirmError) return { status: "confirm-wipe", version: data.asset.version, kind: e.kind };
      if (e instanceof PreserveRequiredError) return { status: "preserve-failed" };
      throw e;
    }
    const { mergedAdditions, remoteIds, stockLabelsRepush, cashTxTagsRepush } = applied;
    markSynced(data.asset.version);
    // 기준점은 **병합 전 원격 id**로 갱신 — 병합으로 살려둔 로컬 신규분은 아직 서버에 없으므로
    // 여기 포함시키면 다음 pull이 그걸 "삭제됨"으로 오판해 방금 지켜낸 자산을 스스로 지운다.
    setSyncedIds(remoteIds);
    return { status: "ok", version: data.asset.version, mergedAdditions: mergedAdditions || stockLabelsRepush || cashTxTagsRepush };
  } catch {
    return { status: "error", message: "복원에 실패했습니다." };
  }
}

// 폴링용 버전 조회. 미존재/오류 → null.
export async function fetchRemoteVersion(assetId: string, keys: AssetKeys): Promise<number | null> {
  if (!isCloudSyncEnabled()) return null;
  try {
    const token = await makeAuthToken("GET", assetId, keys.privKey);
    const res = await fetch("/api/sync?meta=1", { method: "GET", headers: { [SYNC_AUTH_HEADER]: token } });
    if (!res.ok) return null;
    const data = (await res.json()) as { version?: number };
    return typeof data.version === "number" ? data.version : null;
  } catch {
    return null;
  }
}
