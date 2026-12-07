"use client";

/**
 * cloud-sync/cloud-sync-provider.tsx
 * 공개 E2EE 동기화 컨트롤러 — 항상 마운트, 양방향 자동 동기화 + 링크 진입 감지.
 *
 *  상태: none(금고 미설정) / locked(assetId 있으나 이번 세션 미무장) / armed(키 메모리 보유→자동 동기화)
 *  - 기억된 기기: 로드 시 rememberedMaster unwrap→자동 armed→폴링·자동동기화 즉시 시작.
 *  - 송신: 자산·프로필(닉네임) 변경 → 2.5s 디바운스 push(무음). 수신: 30s 폴링 + 포커스 → 원격 최신이면 자동 pull.
 *  - #sync= (신규, 구 #asset=) 링크 진입 → pendingConnectAssetId(연결 모달 트리거).
 *  - 금고암호는 메모리(ref)에만. remember ON이면 masterBits만 기기키로 암호화 보관.
 */

import { createContext, useContext, useEffect, useRef, useState, useCallback, type ReactNode } from "react";
import { toast } from "sonner";
import { hasActionToast } from "@/lib/toast-ids";

import { useAssetData, ASSET_USER_EDIT_EVENT } from "@/contexts/asset-data-context";
import { isPwaLocked, PWA_UNLOCKED_EVENT } from "@/lib/pwa/app-lock";
import { NICKNAME_EVENT } from "@/hooks/use-nickname";
import { getAssetData, isAssetDataUnreadable } from "@/lib/asset/asset-storage";
import { persistNickname } from "@/hooks/use-nickname";
import { track } from "@/lib/analytics/ga";
import { usePreserveFailedStore } from "@/stores/preserve-failed-store";
import { WipeConfirmDialog } from "@/app/(main)/_components/functions/cloud-sync/wipe-confirm-dialog";
import {
  applyRevert, beginPull, beginPush, captureSnapshot, commitPull, commitPush, getBaseline, getEntries,
  ensureBaseline, refreshEntries, resetOverwriteGuard, setBaseline, setEntries, type OverwriteEntry,
} from "./overwrite-guard";
import { skipAllTutorialSteps } from "@/lib/local-storage";
import { isInAppGateActive } from "@/lib/pwa/detect-browser";
import { isBackgroundWorkBlocked } from "@/lib/pwa/background-gate";
import { tutorialStore } from "@/stores/tutorial/tutorial-store";
import { isCloudSyncEnabled, SYNC_HASH_PARAM } from "./config";
import { deriveKeys, deriveKeysFromMaster, generateAssetId, type AssetKeys } from "./crypto";
import { pushAsset, pullAsset, fetchRemoteVersion, type PushResult, type PullResult } from "./sync-client";
import {
  getAssetId, setAssetId, getVersion, getLastSyncedAt,
  saveRememberedMaster, loadRememberedMaster, forgetRemembered, clearSyncState,
} from "./sync-state";

const AUTO_PUSH_DEBOUNCE_MS = 2500;
// 사용자 편집 직후 자동 pull을 보류하는 상한 — 디바운스 push가 끝날 시간만 확보한다.
const USER_EDIT_PULL_HOLD_MS = AUTO_PUSH_DEBOUNCE_MS * 4;
const POLL_INTERVAL_MS = 60000;

// 자동 push 트리거는 **사용자 편집 신호만** 본다 — 자산 CRUD(ASSET_USER_EDIT_EVENT)·닉네임 변경(NICKNAME_EVENT).
// 시세·스냅샷(30일 롤링 절단·아카이브 이관 포함)·부동산 추정치 같은 파생 변경은 push하지 않는다.
// 과거엔 "파생 필드를 뺀 payload 비교"도 트리거였는데, 제외 목록에 없는 파생 변화(예: 날짜가 바뀐 기기의
// daily 롤링 절단)가 생길 때마다 조회만 한 기기가 push해 편집 기기에 "다른 기기의 변경" 토스트가 뜨는
// 재발이 반복돼 비교 트리거 자체를 제거했다(2026-10). 파생값은 다음 사용자 편집 push에 함께 실린다.

type SyncStatus = "none" | "locked" | "armed";
interface ActionResult { ok: boolean; message?: string; link?: string }

interface CloudSyncContextValue {
  enabled: boolean;
  status: SyncStatus;
  assetId: string | null;
  syncLink: string | null;
  syncing: boolean;
  /** 기록 보호로 동기화를 잠시 멈춘 이유(#534 C6) — null이면 정상. 동기화 메뉴 '일시 중지'·S3 띠 기준 */
  pausedReason: "unreadable" | "empty" | null;
  lastSyncedAt: string | null;
  pendingConnectAssetId: string | null;
  showConnectDialog: boolean;
  setShowConnectDialog: (show: boolean) => void;
  enableSync: (passphrase: string, remember: boolean) => Promise<ActionResult>;
  unlock: (passphrase: string, remember: boolean) => Promise<ActionResult>;
  connect: (assetId: string, passphrase: string, remember: boolean) => Promise<ActionResult>;
  clearPendingConnect: () => void;
  pushNow: () => Promise<PushResult>;
  pullNow: () => Promise<PullResult>;
  forget: () => void;
  /** 동기화로 덮인 내 변경 목록(이 앱 실행 동안만 보관, #84) */
  overwriteEntries: OverwriteEntry[];
  showOverwriteList: boolean;
  setShowOverwriteList: (show: boolean) => void;
  /** 목록 재계산(R1) — 뺀 건수와 남은 건수를 반환 */
  refreshOverwrites: () => { dropped: number; count: number };
  /** 목록 항목만 내 값으로 되돌린다(사용자 편집과 같은 저장 경로 + 일반 push) */
  revertOverwrites: () => number;
  dismissOverwrites: () => void;
}

const CloudSyncContext = createContext<CloudSyncContextValue | null>(null);

export function useCloudSync(): CloudSyncContextValue {
  const ctx = useContext(CloudSyncContext);
  if (!ctx) throw new Error("useCloudSync must be used within CloudSyncProvider");
  return ctx;
}

function buildLink(assetId: string): string {
  if (typeof window === "undefined") return "";
  const isDark = document.documentElement.classList.contains("dark");
  const themeParam = isDark ? "dark" : "light";
  return `${window.location.origin}${window.location.pathname}#${SYNC_HASH_PARAM}=${assetId}&theme=${themeParam}`;
}

export function CloudSyncProvider({ children }: { children: ReactNode }) {
  const enabled = isCloudSyncEnabled();
  const { assetData, initAndSync, saveData } = useAssetData();

  const keysRef = useRef<AssetKeys | null>(null);
  const assetIdRef = useRef<string | null>(null);
  const rememberRef = useRef(true);
  const busyRef = useRef(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 사용자 명시 편집 대기 플래그 — push 성공 시에만 해제(실패·중단 시 다음 tick에 재시도)
  const userEditRef = useRef(false);
  // 마지막 사용자 편집 시각 — pull 보류의 **시간 상한**용. userEditRef만으로 보류하면
  // push 실패 시 플래그가 안 풀려 타 기기 변경이 영영 들어오지 않는다.
  const userEditAtRef = useRef(0);
  const autoPullRef = useRef<(opts?: { force?: boolean }) => Promise<PullResult | null>>(async () => null);
  // runPull이 병합분 재-push를 호출할 때 쓰는 우회 참조 — runPush의 conflict 분기가 다시 pull을
  // 부르므로 직접 의존시키면 순환이 된다(autoPullRef와 같은 패턴).
  const runPushRef = useRef<(silent: boolean) => Promise<PushResult>>(async () => ({ status: "error", message: "" }));

  const [status, setStatus] = useState<SyncStatus>("none");
  const [assetIdState, setAssetIdState] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [pendingConnectAssetId, setPendingConnectAssetId] = useState<string | null>(null);
  const [showConnectDialog, setShowConnectDialog] = useState(false);
  // 기록 보호 일시 중지(#534 C6) / 다른 기기가 전부 비운 pull 확인(조건 P, S5)
  const [pausedReason, setPausedReason] = useState<"unreadable" | "empty" | null>(null);
  const [wipePrompt, setWipePrompt] = useState(false);
  const [wipeKind, setWipeKind] = useState<"empty" | "replaced">("empty");
  const declinedWipeVersionRef = useRef<number | null>(null); // 이번 실행에서 '이 기기 자산 유지'를 고른 원격 버전 — 같은 버전으로 확인창을 반복하지 않는다(판정은 매번 한다)
  const wipeVersionRef = useRef<number | null>(null);
  // 사용자 편집 신호마다 증가 → 자동 push 효과 재실행 (닉네임은 assetData state를 바꾸지 않으므로 tick 필수)
  const [changeTick, setChangeTick] = useState(0);
  // 덮임 알림(#84) — 목록 정본은 overwrite-guard(메모리), 여기는 렌더용 미러
  const [overwriteEntries, setOverwriteEntries] = useState<OverwriteEntry[]>([]);
  const [showOverwriteList, setShowOverwriteList] = useState(false);
  const overwriteNoticeTrackedRef = useRef(false); // 덮임 알림 GA는 실행당 1회
  const lastPullOverwroteRef = useRef(false); // 직전 pull이 덮임 토스트를 띄웠는지(기존 토스트 대체 판단)

  // 사용자 명시 편집(자산 CRUD·닉네임) → push 대기 플래그 + tick 증가
  useEffect(() => {
    const mark = () => { userEditRef.current = true; userEditAtRef.current = Date.now(); setChangeTick(t => t + 1); };
    window.addEventListener(ASSET_USER_EDIT_EVENT, mark);
    window.addEventListener(NICKNAME_EVENT, mark);
    return () => {
      window.removeEventListener(ASSET_USER_EDIT_EVENT, mark);
      window.removeEventListener(NICKNAME_EVENT, mark);
    };
  }, []);

  // 무장 직후 공통 처리 — 상태 반영 + 동기화 자격(assetId·remember) 영속
  const arm = useCallback(async (assetId: string, keys: AssetKeys, remember: boolean) => {
    keysRef.current = keys;
    assetIdRef.current = assetId;
    rememberRef.current = remember;
    setAssetId(assetId);
    if (remember) await saveRememberedMaster(keys.masterBits);
    else forgetRemembered();
    setAssetIdState(assetId);
    setStatus("armed");
    setLastSyncedAt(getLastSyncedAt());
    // 기준이 없으면 지금 상태를 기준으로(이후 이 실행에서 바꾼 것만 내 변경) — 연결 직후 pull은 감지 대상이 아니다
    if (!getBaseline()) setBaseline(captureSnapshot(getAssetData()));
  }, []);

  // 마운트: 기억된 기기면 자동 무장, 아니면 locked/none.
  // 원격이 로컬보다 최신이면 pull을 먼저 마친 뒤에만 armed로 전환한다 — armed가 되는 순간
  // 자동 push 디바운스 effect도 함께 무장되므로, pull 없이 먼저 armed가 되면 오래된 로컬(stale)
  // 데이터를 baseline으로 그대로 push해 서버의 최신 데이터를 덮어쓸 수 있었다(오랜만에 켠 기기가
  // 최신 데이터를 지우는 P0 회귀, 2026-08 — PC·PWA로 최신화된 계정을 오래된 모바일 브라우저로
  // 열면 그 즉시 stale push가 나갈 수 있었다). autoPullRef는 render 본문에서 매번 최신 함수로
  // 동기화되므로(아래) 선언 순서와 무관하게 이 시점에도 이미 사용 가능하다.
  useEffect(() => {
    if (!enabled) return;
    const aid = getAssetId();
    setAssetIdState(aid);
    setLastSyncedAt(getLastSyncedAt());
    let cancelled = false;
    void (async () => {
      const master = await loadRememberedMaster();
      if (cancelled) return;
      // 인앱 게이트 활성 시 armed 진입 차단 → 자동 pull/폴링/push(status==="armed" 의존) 전면 정지.
      // assetId/lastSyncedAt은 위에서 이미 세팅되어 syncLink 생성은 유지됨.
      if (master && aid && !isInAppGateActive()) {
        const keys = await deriveKeysFromMaster(master);
        if (cancelled) return;
        keysRef.current = keys;
        assetIdRef.current = aid;
        rememberRef.current = true;
        // force:true로 편집-보류 가드를 우회 — 아직 armed 전이라 사용자 편집이 있을 수 없다.
        await autoPullRef.current({ force: true });
        if (cancelled) return;
        // 원격이 더 새롭지 않아 pull이 없었던 경우에도 기준을 잡아 둔다(이후 편집만 내 변경으로 본다)
        if (!getBaseline()) setBaseline(captureSnapshot(getAssetData()));
        setStatus("armed");
      } else {
        setStatus(aid ? "locked" : "none");
      }
    })();
    return () => { cancelled = true; };
  }, [enabled]);

  // #sync= 링크 진입 감지 → 연결 모달 트리거 (구 #asset= 호환)
  useEffect(() => {
    if (!enabled) return;
    const detect = () => {
      // 게이트(인앱 브라우저·앱 잠금) 뒤에서 연결 모달이 열리지 않게 차단.
      // 잠금화면(z=10200)보다 아래(z=10002)라 보이지 않는 채로 열리면 Radix focus trap이
      // 잠금화면 입력의 포커스를 강탈한다. 해제 시 아래 리스너가 다시 감지한다.
      if (isBackgroundWorkBlocked()) return;
      const hashParams = new URLSearchParams(window.location.hash.substring(1));
      const aid = hashParams.get(SYNC_HASH_PARAM) ?? hashParams.get("asset");
      if (aid && aid !== getAssetId()) {
        setPendingConnectAssetId(aid);
        setShowConnectDialog(true);
      }
      // 해시 제거는 연결 모달이 닫힐 때 clearPendingConnect에서 수행.
      // (다이얼로그가 열리는 틱에 Next 패치 replaceState를 호출하면 Radix가 즉시 닫히는 버그 → 제거 시점 분리)
    };
    detect();
    window.addEventListener("hashchange", detect);
    window.addEventListener(PWA_UNLOCKED_EVENT, detect);
    return () => {
      window.removeEventListener("hashchange", detect);
      window.removeEventListener(PWA_UNLOCKED_EVENT, detect);
    };
  }, [enabled]);

  const runPushAfterRestoreFix = useCallback(() => {
    // pull의 applyImportedPayload(clearAssetData)가 secretasset_sync를 지움 → 자격 재기록
    const aid = assetIdRef.current;
    if (!aid) return;
    setAssetId(aid);
    if (rememberRef.current && keysRef.current) void saveRememberedMaster(keysRef.current.masterBits);
  }, []);

  const runPush = useCallback(async (silent: boolean): Promise<PushResult> => {
    const keys = keysRef.current, aid = assetIdRef.current;
    if (!keys || !aid) return { status: "error", message: "잠금 해제가 필요합니다." };
    if (busyRef.current) return { status: "error", message: "동기화 중입니다." };
    busyRef.current = true; setSyncing(true);
    const pushedSnap = beginPush(getAssetData()); // pushAsset이 payload를 만드는 시점과 같은 동기 구간의 사본
    const r = await pushAsset(aid, keys);
    busyRef.current = false; setSyncing(false);
    if (r.status === "blocked") {
      // 기록 보호(C6) — 서버 요청 없이 멈췄다. 동기화는 '일시 중지'로 두고 S3 띠가 안내한다(토스트 중복 없음)
      setPausedReason(r.reason);
      return r;
    }
    if (r.status === "ok") {
      setPausedReason(null);
      commitPush(pushedSnap);
      userEditRef.current = false;
      setLastSyncedAt(getLastSyncedAt());
      // lastBackupAt은 건드리지 않는다 — "데이터 백업(파일 내보내기)"만의 사실이다.
      // 자동 push가 이 값을 갱신하면 사용자가 백업한 적 없는 날도 "마지막 백업: 오늘"로 보인다.
      // 넛지 오탐은 shouldShowBackupNudge가 syncArmed로 이미 차단하므로 여기서 기록할 필요가 없다.
      if (!silent) toast.success("클라우드에 백업했습니다.");
    } else if (r.status === "conflict") {
      // conflict는 push 성공이 아니라 userEditAt이 남아 있다 → force로 편집 보류 가드를 넘긴다.
      // 넘기지 않으면 push→conflict→pull차단이 반복되며 영구히 수렴하지 않는다.
      // await + 실패 시 짧은 재시도 — fire-and-forget이면 실패(네트워크 등)가 다음 60초 폴링까지
      // 방치돼, 그 사이 로컬이 여전히 stale인 채로 남을 수 있었다(2026-08 P0 보강).
      const recovered = await autoPullRef.current({ force: true });
      if (!recovered || recovered.status !== "ok") {
        setTimeout(() => { void autoPullRef.current({ force: true }); }, 3000);
      }
      // pull이 끝난 뒤에만 안내한다 — 덮임 토스트가 떴으면 그것 하나만(동시 2개 금지)
      if (!silent && !lastPullOverwroteRef.current) toast.info("클라우드가 더 최신이라 최신 데이터를 반영합니다.");
    } else if (!silent) {
      toast.error(r.message);
    }
    return r;
  }, []);

  const showOverwriteToast = useCallback((count: number) => {
    // 고정 id — 재발생 시 쌓이지 않고 건수만 갱신
    toast.info("다른 기기 변경을 반영했어요", {
      id: "sync-overwrite",
      testId: "sync-overwrite-toast",
      description: `이 기기에서 고친 ${count}건이 바뀌었어요. 앱을 닫기 전까지 되돌릴 수 있어요.`,
      duration: 12000,
      closeButton: true,
      action: { label: "확인하기", onClick: () => setShowOverwriteList(true) },
      actionButtonStyle: { background: "var(--brand)", color: "#fff" },
      // OS 라이트 + 앱 다크처럼 sonner 테마와 앱 테마가 어긋나도 4.5:1이 되게 설명·닫기 버튼 색을 앱 토큰(토스트 배경 popover과 짝)으로 지정
      classNames: {
        description: "!text-sm !text-muted-foreground text-pretty break-keep",
        actionButton: "!h-10 !px-3 !text-sm",
        closeButton: "!bg-popover !text-popover-foreground !border-border after:absolute after:-inset-2.5",
      },
    });
    if (!overwriteNoticeTrackedRef.current) {
      overwriteNoticeTrackedRef.current = true;
      track("feature_use", { category: "sync_overwrite_notice" });
    }
  }, []);

  const runPull = useCallback(async (auto: boolean, forceRisk = false): Promise<PullResult> => {
    const keys = keysRef.current, aid = assetIdRef.current;
    if (!keys || !aid) return { status: "error", message: "잠금 해제가 필요합니다." };
    if (busyRef.current) return { status: "error", message: "동기화 중입니다." };
    busyRef.current = true; setSyncing(true);
    lastPullOverwroteRef.current = false;
    ensureBaseline(getAssetData()); // 기준이 없으면 지금 상태로 확보 — 오프라인 시작·첫 pull 실패 뒤에도 #84 덮임 감지가 꺼지지 않게
    const beforeSnap = beginPull(getAssetData(), auto);
    // 대기 중인 내 편집이 있거나 409 뒤 강제 pull이면 일상 보관이 아니라 고정 슬롯(risk)에 남긴다 — 다음 pull에 밀려 편집 원문이 사라지지 않게
    const r = await pullAsset(aid, keys, { riskArchive: forceRisk || userEditRef.current });
    busyRef.current = false; setSyncing(false);
    if (r.status === "blocked") { setPausedReason("unreadable"); return r; } // 이 기기 본 키를 읽지 못해 자동 반영을 막았다(C5)
    if (r.status === "confirm-wipe") {
      // 조건 P(C7): 원격이 이 기기 자산을 전부 지우는 상태 — 적용하지 않고 확인을 받는다(S5). 이미 유지를 고른 버전이면 묻지 않는다
      if (declinedWipeVersionRef.current !== r.version) { wipeVersionRef.current = r.version; setWipeKind(r.kind); setWipePrompt(true); }
      return r;
    }
    if (r.status === "preserve-failed") { if (auto) usePreserveFailedStore.getState().showOnceForSync(); else usePreserveFailedStore.getState().show(); return r; }
    if (r.status === "ok") {
      usePreserveFailedStore.getState().resetSyncShown();
      runPushAfterRestoreFix();
      // pull이 로컬을 덮어썼으므로 대기 중이던 사용자 편집도 더는 존재하지 않는다(즉시 되-push 방지)
      userEditRef.current = false;
      setLastSyncedAt(getLastSyncedAt());
      const overwrite = commitPull(beforeSnap, getAssetData());
      setOverwriteEntries(getEntries());
      if (overwrite.added > 0) {
        lastPullOverwroteRef.current = true;
        showOverwriteToast(overwrite.total);
      } else if (auto) {
        toast.info("다른 기기의 변경을 반영했습니다.");
      }
      // 덮임 [확인하기]·보관 [보기] 토스트가 떠 있으면 시세 결과 토스트로 덮지 않는다(#546). 없으면 종전대로 표시
      void initAndSync(getAssetData(), { silent: hasActionToast() });
      // 원격에 없던 로컬 항목을 되살렸으면 그 병합 결과를 서버에도 즉시 올린다 — 올리지 않으면
      // 이 기기에만 남아 다음 pull 때 또 사라진다(추가 전용 병합의 반쪽만 적용되는 상태 방지).
      // busyRef가 이미 해제된 뒤라 재진입 가능하고, baseVersion도 방금 pull로 최신이라 통과한다.
      if (r.mergedAdditions) void runPushRef.current(true);
    }
    return r;
  }, [initAndSync, runPushAfterRestoreFix, showOverwriteToast]);

  // 사용자 편집(자산·닉네임) → 무장 시 디바운스 push
  useEffect(() => {
    if (!enabled || status !== "armed") return;
    if (isPwaLocked()) return; // 앱잠금 화면 뒤에서 자동 push 금지(pull 가드와 대칭)
    // 사용자 편집 신호가 있을 때만 push — 파생 변경(시세·스냅샷 등)은 트리거가 아니다
    if (!userEditRef.current) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => { void runPush(true); }, AUTO_PUSH_DEBOUNCE_MS);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [assetData, changeTick, status, enabled, runPush]);

  // 원격 최신이면 자동 pull. force=true는 409 충돌 화해 전용 —
  // 그 경로는 서버가 push를 거부한 상태라 pull 말고는 수렴할 방법이 없다.
  const autoPullIfNewer = useCallback(async ({ force = false } = {}): Promise<PullResult | null> => {
    const keys = keysRef.current, aid = assetIdRef.current;
    if (!keys || !aid || busyRef.current) return null;
    if (isAssetDataUnreadable()) { setPausedReason("unreadable"); return null; } // 읽기 전용(#534 C5) — 자동 pull 금지
    if (isPwaLocked()) return null; // 앱잠금 해제 전에는 pull 금지(clearAssetData가 잠금 인증 삭제·잠금화면 우회 방지)
    // 디바운스 대기 중인 사용자 편집이 있으면 pull을 보류한다 — pull은 로컬을 통째로 덮어쓰면서
    // userEditRef까지 지우므로, 방금 한 편집이 push되지도 복구되지도 않고 소실된다.
    // **시간 상한 필수**: push가 실패하면(오프라인·busy·conflict) 플래그가 안 풀리는데,
    // 무기한 보류하면 타 기기 변경이 영영 들어오지 않는다. 디바운스 완료에 필요한 시간만 보호한다.
    if (!force && Date.now() - userEditAtRef.current < USER_EDIT_PULL_HOLD_MS) return null;
    const remote = await fetchRemoteVersion(aid, keys);
    if (remote == null || remote <= getVersion()) return null;
    return await runPull(true, force);
  }, [runPull]);

  // 렌더링 시마다 최신 함수 직접 동기화 (useEffect 레이스 컨디션 차단) — Promise<PullResult|null> 반환:
  // 마운트 effect·409 충돌 복구가 pull 완료(성공 여부)를 await할 수 있어야 한다(2026-08 P0).
  autoPullRef.current = (opts) => autoPullIfNewer(opts);
  runPushRef.current = (silent) => runPush(silent);

  // 무장 동안 폴링 + 포커스 (인터벌은 status 기준 1회 설정)
  useEffect(() => {
    if (!enabled || status !== "armed") return;
    const tick = () => { if (document.visibilityState === "visible") void autoPullRef.current(); };
    const onUnlocked = () => void autoPullRef.current(); // 앱잠금 해제 직후 즉시 pull
    // 온라인 복귀 시 반드시 pull을 먼저 시도한다 — 없으면 오프라인 중 쌓인 디바운스 push가
    // 다음 폴링(최대 60초)보다 먼저 나가버려, 오프라인 동안 다른 기기가 올린 변경을 모르는 채로
    // 충돌 경로에 들어간다. force로 편집 보류 가드도 넘긴다(마운트 pull-first와 같은 취지).
    const onOnline = () => void autoPullRef.current({ force: true });
    const id = setInterval(tick, POLL_INTERVAL_MS);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener(PWA_UNLOCKED_EVENT, onUnlocked);
    window.addEventListener("online", onOnline);
    void autoPullRef.current();
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener(PWA_UNLOCKED_EVENT, onUnlocked);
      window.removeEventListener("online", onOnline);
    };
  }, [enabled, status]);

  // ── 액션 ──
  const enableSync = useCallback(async (passphrase: string, remember: boolean): Promise<ActionResult> => {
    if (!passphrase) return { ok: false, message: "금고 암호를 입력하세요." };
    const aid = generateAssetId();
    clearSyncState();            // 이전 금고 흔적 제거(버전·기억 초기화)
    resetOverwriteGuard();
    setOverwriteEntries([]);
    setAssetId(aid);
    assetIdRef.current = aid;
    const keys = await deriveKeys(passphrase, aid);
    keysRef.current = keys;
    const r = await pushAsset(aid, keys); // 신규 금고 생성(TOFU)
    if (r.status !== "ok") return { ok: false, message: r.status === "error" ? r.message : r.status === "blocked" ? "저장된 자산을 읽지 못해 동기화를 시작하지 않았어요. 앱을 새로고침해 주세요." : "생성 실패" };
    await arm(aid, keys, remember);
    return { ok: true, link: buildLink(aid) };
  }, [arm]);

  // merge=false는 connect(다른 금고를 새로 채택) 전용 — 이 기기에 남아 있던 로컬 자산을 남의
  // 금고에 섞어 올리면 안 된다(F-CLOUD-SYNC S2 "자산 동일"). unlock은 같은 금고라 병합이 옳다.
  const armWithPull = useCallback(async (aid: string, passphrase: string, remember: boolean, merge: boolean): Promise<ActionResult> => {
    const keys = await deriveKeys(passphrase, aid);
    keysRef.current = keys;
    assetIdRef.current = aid;
    // 연결 직후 pull은 사용자가 덮어쓰기를 확인한 경로 — 감지하지 않고 기준·목록을 비운다
    resetOverwriteGuard();
    setOverwriteEntries([]);
    const r = await pullAsset(aid, keys, { merge });
    if (r.status === "error") { keysRef.current = null; return { ok: false, message: r.message }; }
    if (r.status === "empty") { keysRef.current = null; return { ok: false, message: "클라우드에 금고가 없습니다." }; }
    if (r.status === "blocked") { keysRef.current = null; return { ok: false, message: "저장된 자산을 읽지 못해 동기화를 시작하지 않았어요. 앱을 새로고침해 주세요." }; }
    if (r.status === "preserve-failed") {
      keysRef.current = null;
      usePreserveFailedStore.getState().show();
      return { ok: false, message: "이 기기 자산의 보관본을 만들지 못했어요. 데이터를 내려받은 뒤 다시 시도해 주세요." };
    }
    if (r.status === "confirm-wipe") {
      // 같은 금고에 다시 잠금 해제했는데 원격이 비어 있다 — 적용은 하지 않고 무장만 한다. 확인창(S5)에서 사용자가 정한다
      wipeVersionRef.current = r.version;
      setWipeKind(r.kind);
      setWipePrompt(true);
    }
    await arm(aid, keys, remember);
    setBaseline(captureSnapshot(getAssetData())); // 방금 pull한 상태가 새 기준(이전 기준이 남아 있으면 오탐)
    if (r.status !== "ok") return { ok: true }; // confirm-wipe — 적용 없이 무장만(초기 동기화·튜토리얼 건너뛰기 없음)
    // 외부 데이터로 연동된 기기는 튜토리얼 전체 스킵 (공유 경로 applySharedData와 동일)
    skipAllTutorialSteps();
    tutorialStore.getState().initTutorial();
    void initAndSync(getAssetData(), { silent: hasActionToast() }); // 연결 보관 [보기] 토스트가 떠 있으면 시세 결과 토스트로 덮지 않는다(#546)
    return { ok: true };
  }, [arm, initAndSync]);

  const unlock = useCallback((passphrase: string, remember: boolean) => {
    const aid = getAssetId();
    if (!aid) return Promise.resolve({ ok: false, message: "연결된 금고가 없습니다." });
    return armWithPull(aid, passphrase, remember, true); // 같은 금고 — 잠금 중 추가분 보존
  }, [armWithPull]);

  const connect = useCallback((aid: string, passphrase: string, remember: boolean) => {
    return armWithPull(aid, passphrase, remember, false); // 새 금고 채택 — 원격으로 완전 대체
  }, [armWithPull]);

  const clearPendingConnect = useCallback(() => {
    setPendingConnectAssetId(null);
    setShowConnectDialog(false);
    // 해시 제거(재트리거 방지) - 신구 해시파라미터 모두 정합
    if (typeof window !== "undefined" && (
      window.location.hash.includes(`${SYNC_HASH_PARAM}=`) ||
      window.location.hash.includes("asset=") ||
      window.location.hash.includes("vault=")
    )) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }, []);

  const forget = useCallback(() => {
    keysRef.current = null;
    assetIdRef.current = null;
    clearSyncState();
    resetOverwriteGuard();
    setOverwriteEntries([]);
    setShowOverwriteList(false);
    setAssetIdState(null);
    setStatus("none");
    setLastSyncedAt(null);
  }, []);

  // ── 덮임 되돌리기(#84) ──
  const refreshOverwrites = useCallback(() => {
    const plan = refreshEntries(getAssetData());
    setOverwriteEntries(getEntries());
    return { dropped: plan.dropped, count: plan.valid.length };
  }, []);

  const revertOverwrites = useCallback((): number => {
    const plan = refreshEntries(getAssetData());
    const entries = plan.valid;
    if (entries.length === 0) { setOverwriteEntries([]); return 0; }
    const current = getAssetData();
    const next = applyRevert(current, entries);
    // 사용자 편집과 같은 경로: saveData(저장 + notifyAssetUserEdit) → 일반 디바운스 push
    saveData(next);
    if (next.nickname !== current.nickname) persistNickname(next.nickname ?? "");
    setEntries([]);
    setOverwriteEntries([]);
    setShowOverwriteList(false);
    return entries.length;
  }, [saveData]);

  const dismissOverwrites = useCallback(() => {
    setEntries([]);
    setOverwriteEntries([]);
    setShowOverwriteList(false);
  }, []);

  const pushNow = useCallback(() => runPush(false), [runPush]);
  const pullNow = useCallback(() => runPull(false), [runPull]);

  return (
    <CloudSyncContext.Provider
      value={{
        enabled, status, assetId: assetIdState, syncLink: assetIdState ? buildLink(assetIdState) : null,
        syncing, pausedReason, lastSyncedAt, pendingConnectAssetId,
        showConnectDialog, setShowConnectDialog,
        enableSync, unlock, connect, clearPendingConnect, pushNow, pullNow, forget,
        overwriteEntries, showOverwriteList, setShowOverwriteList, refreshOverwrites, revertOverwrites, dismissOverwrites,
      }}
    >
      {children}
      {/* S5(조건 P) — 다른 기기에서 자산이 모두 비어 왔을 때 확인. 유지가 안전한 기본값 */}
      <WipeConfirmDialog
        open={wipePrompt}
        kind={wipeKind}
        onKeep={() => { declinedWipeVersionRef.current = wipeVersionRef.current; setWipePrompt(false); }}
        onApply={() => {
          setWipePrompt(false);
          void (async () => {
            // 보관본 복사는 pullAsset→applyImportedPayload가 교체 직전에 한다. 실패하면 preserve-failed → S6
            const keys = keysRef.current, aid = assetIdRef.current;
            if (!keys || !aid || busyRef.current) return;
            busyRef.current = true; setSyncing(true);
            const r = await pullAsset(aid, keys, { confirmWipe: true });
            busyRef.current = false; setSyncing(false);
            if (r.status === "ok") {
              runPushAfterRestoreFix();
              void initAndSync(getAssetData());
              userEditRef.current = false;
              setLastSyncedAt(getLastSyncedAt());
              toast.info("다른 기기의 변경을 반영했습니다.");
            } else if (r.status === "preserve-failed") {
              usePreserveFailedStore.getState().show(() => setWipePrompt(true));
            }
          })();
        }}
      />
    </CloudSyncContext.Provider>
  );
}
