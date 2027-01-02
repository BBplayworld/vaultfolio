"use client";

import { clearForumIdentity } from "@/lib/forum/story/identity";
import { useEffect, useState, useRef } from "react";
import { track, trackThemeMode } from "@/lib/analytics/ga";
import { Moon, RefreshCw, Trash2, ShieldCheck } from "lucide-react";
import { APP_CONFIG } from "@/config/app";
import { persistThemeModeCookie, updateThemeMode } from "@/lib/theme-utils";
import { usePreferencesStore } from "@/stores/preferences/preferences-provider";
import { toast } from "sonner";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { allowEmptyPush, clearAssetData, clearAssetDataUnreadableCopy, clearPhysicalAssets, clearUserCaches, STORAGE_KEYS } from "@/lib/asset/asset-storage";
import { clearStockLabels } from "@/lib/asset/stock-labels";
import { clearCashTxTags } from "@/lib/asset/cash-tx-tags";
import { clearBackupStatus, readLastBackupAt } from "@/lib/asset/backup-status";
import { clearAllBackupHint } from "@/lib/delete-confirm";
import { clearAssetRefreshStatus } from "@/lib/asset/asset-refresh-status";
import { APP_VERSION } from "@/config/app-version";
import { InlineSelector } from "../layout/ui/inline-selector";
import { InfoHint } from "../layout/ui/info-hint";
import { useProfitBasisStore } from "@/stores/profit-basis-store";
import { PROFIT_BASIS_COPY, type ProfitBasis } from "@/lib/finance/profit-utils";
import { useAssetData } from "@/contexts/asset-data-context";
import { useCloudSync } from "@/lib/cloud-sync/cloud-sync-provider";
import { MENU_COLUMN, MENU_ROW, MENU_ROW_DESTRUCTIVE, MENU_SECTION_LABEL, MENU_ICON, MENU_LABEL, MENU_DESC, menuBadge } from "./menu-styles";
import { PIN_CONFIRM_DESC, PIN_MISMATCH_MESSAGE, resolvePinConfirm } from "@/lib/pwa/pin-confirm";
import { isPwaAuthEnabled, setPwaAuthPin, disablePwaAuth, verifyPwaAuthPin, APP_LOCK_ENABLE_DESC } from "@/lib/pwa/app-lock";
import { hasAnyAssets } from "@/lib/asset/asset-storage";
import { NotifySection } from "./notify-section";
import { unsubscribePush } from "@/lib/push/client";
import { clearPushPrefs, readPushPrefs } from "@/lib/push/prefs";
import { isTrialMode } from "@/lib/trial/trial-mode";

export function SettingsPage({ focus }: { focus?: "notify" }) {
  const { refreshData, assetData } = useAssetData();
  const cs = useCloudSync();
  const themeMode = usePreferencesStore((s) => s.themeMode);
  const setThemeMode = usePreferencesStore((s) => s.setThemeMode);

  const hasAssets =
    hasAnyAssets(assetData);

  const [showClearDialog, setShowClearDialog] = useState(false);
  const [showAuthDialog, setShowAuthDialog] = useState(false);
  const [authMode, setAuthMode] = useState<"enable" | "disable">("enable");
  const [authPin, setAuthPin] = useState("");
  const [firstPin, setFirstPin] = useState<string | null>(null); // 설정 시 첫 입력(확인 단계 진입 후 값)
  const [pwaAuthEnabled, setPwaAuthEnabled] = useState(false);

  const [mounted, setMounted] = useState(false);
  const otpRef = useRef<HTMLInputElement>(null);

  // 홈 알림 팁에서 온 경우(5.115) — 알림 구역으로 1회 스크롤(reduced-motion이면 즉시). 구역이 없으면(unsupported·체험) 생략
  const focusedRef = useRef(false);
  useEffect(() => {
    // mounted 전에는 본문이 null이라 요소가 없다 — 찾아서 스크롤한 뒤에만 1회 소비로 처리
    if (focus !== "notify" || focusedRef.current || !mounted) return;
    const el = document.getElementById("settings-section-notify");
    if (!el) return;
    focusedRef.current = true;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [focus, mounted]);

  // GA 수집 제외 숨김 트리거: '화면' 라벨 7회 연속 탭 → ga-optout 토글 (본인 전용)
  const gaTapRef = useRef({ count: 0, timer: 0 });
  const handleGaOptoutTap = () => {
    // 체험 중에는 무시 — 메모리 ga-optout으로 체험 GA 차단(ga-disable)을 덮어쓰지 않게
    if (isTrialMode()) return;
    const s = gaTapRef.current;
    window.clearTimeout(s.timer);
    s.count += 1;
    s.timer = window.setTimeout(() => (s.count = 0), 3000);
    if (s.count < 7) return;
    s.count = 0;
    const on = localStorage.getItem("ga-optout") === "1";
    if (on) {
      localStorage.removeItem("ga-optout");
      window[`ga-disable-${APP_CONFIG.gaId}`] = false;
      toast.success("GA 수집 제외 OFF");
    } else {
      localStorage.setItem("ga-optout", "1");
      window[`ga-disable-${APP_CONFIG.gaId}`] = true;
      toast.success("GA 수집 제외 ON");
    }
  };

  useEffect(() => {
    if (showAuthDialog) {
      setTimeout(() => otpRef.current?.focus(), 150);
    }
  }, [showAuthDialog]);

  useEffect(() => {
    setMounted(true);
    setPwaAuthEnabled(isPwaAuthEnabled());
  }, []);

  const handleToggleTheme = () => {
    const next = themeMode === "dark" ? "light" : "dark";
    updateThemeMode(next);
    setThemeMode(next);
    persistThemeModeCookie(next);
    track("feature_use", { category: "theme", method: "toggle" });
    trackThemeMode(next);
  };

  const handleClearCache = () => {
    const count = clearUserCaches();
    refreshData();
    toast.success(`캐시 ${count}개를 초기화했습니다.`);
    track("data_action", { method: "clear_cache", source: "settings", result: "success" });
  };

  // 종가 기준 — 성과 탭에만 있던 설정값을 설정 화면에서도 바꿀 수 있게 노출
  const profitBasis = useProfitBasisStore((s) => s.basis);
  const profitBasisHydrated = useProfitBasisStore((s) => s.hydrated);
  const setProfitBasis = useProfitBasisStore((s) => s.setBasis);
  const hydrateProfitBasis = useProfitBasisStore((s) => s.hydrate);
  useEffect(() => { hydrateProfitBasis(); }, [hydrateProfitBasis]);

  const handleClear = async () => {
    // 알림(#179): 서버 구독 삭제 → 기기 구독 해제 → 로컬 설정 키 삭제. 체험 모드는 서버 구독이 없으므로 로컬만
    // prefs.on이 아니라 실제 기기 구독 유무로 판단 — 체험이 아니면 항상 서버 DELETE + 기기 구독 해제(구독 없으면 로컬 키만 삭제)
    if (!isTrialMode()) await unsubscribePush(false);
    else clearPushPrefs();
    // 동기화 연결을 먼저 해제(forget) → 빈 자산이 클라우드로 자동 push되어 백업이
    // 덮어써지는 것을 차단한다. 클라우드 금고 자체는 보존(다른 기기·재연결로 복구 가능).
    cs.forget();
    allowEmptyPush(); // 사용자의 명시적 전체 삭제 — 이번 실행의 비어 있는 payload는 push 차단 대상이 아니다(#534)
    const success = clearAssetData();
    clearAssetDataUnreadableCopy(); // 읽기 실패 원문 보관본(#534)은 접두 삭제 밖이라 전체 삭제에서만 함께 지운다
    clearPhysicalAssets(); // 분리 키(secretasset. 접두)는 clearAssetData에 걸리지 않으므로 명시 삭제
    clearStockLabels(); // 주식 이름표(#239)도 분리 키 — 전체 삭제에서만 함께 지운다
    clearCashTxTags(); // 현금 거래 분류 표시(#329)도 분리 키 — 전체 삭제에서 함께 지운다
    clearForumIdentity(); // 종목 이야기 익명 식별 키(5.279)도 분리 키 — 전체 삭제에서만 지운다(이전 글 삭제 권한은 사라진다)
    // clearAssetData는 백업 시각을 보존하지만(가져오기 경로 보호), 전체 삭제는 사용자의
    // 명시적 의도이므로 여기서만 함께 지운다 — 남은 데이터가 없으니 "백업함" 상태도 무의미.
    clearBackupStatus();
    // 자산 최신화 이력도 동일 이유로 함께 제거 — 남은 자산이 없으니 "최신화함" 상태도 무의미
    clearAssetRefreshStatus();
    // 기능 팁 해제 기록은 clearAssetData가 보존하므로(#147 A3) 전체 삭제에서만 함께 지운다
    try { localStorage.removeItem(STORAGE_KEYS.featureUsage); } catch { /* 무시 */ }
    // 이야기 진입 표식(5.280)은 접두 삭제·가져오기·동기화에 걸리지 않는 UI 표식(값 "1") — 전체 삭제에서만 지워 처음 상태로 돌린다
    try { localStorage.removeItem(STORAGE_KEYS.storyPromoSeen); localStorage.removeItem(STORAGE_KEYS.storyVisited); } catch { /* 무시 */ }
    if (success) {
      refreshData();
      toast.success("모든 자산 데이터가 삭제되었습니다.");
    } else {
      toast.error("데이터 삭제에 실패했습니다.");
    }
    track("data_action", { method: "clear_all", source: "settings", result: success ? "success" : "fail" });
    setShowClearDialog(false);
  };

  const handleToggleAuth = () => {
    setAuthPin("");
    setFirstPin(null);
    setAuthMode(pwaAuthEnabled ? "disable" : "enable");
    setShowAuthDialog(true);
  };

  const handleAuthSubmit = async () => {
    if (authPin.length !== 4) {
      toast.error("PIN 4자리를 입력해주세요.");
      return;
    }
    if (authMode === "enable") {
      const step = resolvePinConfirm(firstPin, authPin);
      if (step.kind === "ask-again") {
        setFirstPin(step.first);
        setAuthPin("");
        setTimeout(() => otpRef.current?.focus(), 100);
        return;
      }
      if (step.kind === "mismatch") {
        toast.error(PIN_MISMATCH_MESSAGE);
        track("app_lock", { method: "enable", result: "pin_mismatch" });
        setFirstPin(null);
        setAuthPin("");
        setTimeout(() => otpRef.current?.focus(), 100);
        return;
      }
      await setPwaAuthPin(authPin);
      setPwaAuthEnabled(true);
      toast.success("앱 잠금이 활성화되었습니다.");
      track("app_lock", { method: "enable", result: "success" });
      setShowAuthDialog(false);
    } else {
      const ok = await verifyPwaAuthPin(authPin);
      if (!ok) {
        toast.error("PIN이 일치하지 않습니다.");
        track("app_lock", { method: "disable", result: "pin_mismatch" });
        setAuthPin("");
        setTimeout(() => otpRef.current?.focus(), 100);
        return;
      }
      disablePwaAuth();
      setPwaAuthEnabled(false);
      toast.success("앱 잠금이 해제되었습니다.");
      track("app_lock", { method: "disable", result: "success" });
      setShowAuthDialog(false);
    }
  };

  if (!mounted) return null;

  return (
    <>
      <div className={MENU_COLUMN}>
        <section data-testid="settings-section-security">
          <p className={MENU_SECTION_LABEL}>보안</p>
          <div className="flex flex-col gap-2">
            <button type="button" className={MENU_ROW} aria-pressed={pwaAuthEnabled} onClick={handleToggleAuth}>
              <ShieldCheck className={MENU_ICON} />
              <div className="flex-1 min-w-0">
                <span className={MENU_LABEL}>앱 잠금 설정 (App Lock)</span>
                <p className={MENU_DESC}>앱 실행 시 4자리 PIN 잠금</p>
              </div>
              <span className={menuBadge(pwaAuthEnabled)}>
                {pwaAuthEnabled ? "ON" : "OFF"}
              </span>
            </button>
          </div>
        </section>

        <section data-testid="settings-section-screen">
          <p className={MENU_SECTION_LABEL} onClick={handleGaOptoutTap}>화면</p>
          <div className="flex flex-col gap-2">
            <button type="button" data-testid="settings-row-theme" className={MENU_ROW} aria-pressed={themeMode === "dark"} onClick={handleToggleTheme}>
              <Moon className={MENU_ICON} />
              <span className={`${MENU_LABEL} flex-1`}>다크 모드</span>
              <span data-testid="settings-theme-badge" className={menuBadge(themeMode === "dark")}>
                {themeMode === "dark" ? "ON" : "OFF"}
              </span>
            </button>
          </div>
        </section>

        <section data-testid="settings-section-display">
          <p className={MENU_SECTION_LABEL}>표시</p>
          <div className="px-4 py-3 rounded-xl bg-card shadow-xs space-y-2">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-medium">{PROFIT_BASIS_COPY.name}</span>
              <InfoHint summary={PROFIT_BASIS_COPY.summary}>
                {PROFIT_BASIS_COPY.notes.map((n) => (
                  <p key={n.text} className={n.label ? "break-keep" : "text-muted-foreground break-keep"}>
                    {n.label && <span className="font-semibold text-foreground">{n.label} — </span>}
                    {n.text}
                  </p>
                ))}
              </InfoHint>
            </div>
            {/* hydrate 전에는 기본값이 렌더돼 실제 설정과 어긋나므로 확정 후 노출 */}
            <div data-testid="settings-profit-basis-selector">
              {profitBasisHydrated && (
                <InlineSelector
                  value={profitBasis}
                  onChange={(v) => {
                    if (v === profitBasis) return;
                    setProfitBasis(v as ProfitBasis);
                    track("feature_use", { category: "profit_basis_settings" });
                  }}
                  options={PROFIT_BASIS_COPY.options}
                  fullWidth
                  tight
                  className="relative z-10 w-full"
                  ariaLabel={PROFIT_BASIS_COPY.name}
                />
              )}
            </div>
          </div>
        </section>

        <NotifySection />

        <section data-testid="settings-section-data">
          <p className={MENU_SECTION_LABEL}>데이터</p>
          <div className="flex flex-col gap-2">
            <button type="button" data-testid="settings-row-clear-cache" className={MENU_ROW} onClick={handleClearCache} disabled={!hasAssets}>
              <RefreshCw className={MENU_ICON} />
              <div className="flex-1 min-w-0">
                <span className={MENU_LABEL}>캐시 초기화</span>
                <p className={MENU_DESC}>수익·환율 캐시 재설정</p>
              </div>
            </button>
            <button type="button" data-testid="settings-row-delete-all" className={MENU_ROW_DESTRUCTIVE} onClick={() => setShowClearDialog(true)} disabled={!hasAssets}>
              <Trash2 className="size-5 shrink-0" />
              <span className="text-base font-medium">모든 데이터 삭제</span>
            </button>
          </div>
        </section>

        <section data-testid="settings-section-version">
          <p className={MENU_SECTION_LABEL}>버전</p>
          <div className="px-4 py-3 rounded-xl bg-card shadow-xs">
            <p className="text-sm text-muted-foreground tabular-nums">v{APP_VERSION}</p>
          </div>
        </section>
      </div>

      <AlertDialog open={showClearDialog} onOpenChange={setShowClearDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>정말 모든 데이터를 삭제하시겠습니까?</AlertDialogTitle>
            <AlertDialogDescription>
              이 작업은 되돌릴 수 없습니다. 모든 자산 데이터가 영구적으로 삭제됩니다.{" "}
              {showClearDialog && clearAllBackupHint({ lastBackupAt: readLastBackupAt(), synced: cs.status !== "none" })}
              {cs.status !== "none" && " 기기 동기화 연결도 끊어집니다. 동기화 데이터는 보존되어 재연결 시 복구할 수 있습니다."}
              {showClearDialog && !isTrialMode() && readPushPrefs().on && " 알림도 꺼집니다."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <AlertDialogAction onClick={handleClear} className={buttonVariants({ variant: "destructive", size: "lg" })}>
              삭제
            </AlertDialogAction>
            <AlertDialogCancel className="h-10 px-6">취소</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={showAuthDialog} onOpenChange={setShowAuthDialog}>
        <DialogContent className="sm:max-w-md touch-pan-y">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="size-5 text-primary" />
              {authMode === "enable" ? "앱 잠금 설정 (App Lock)" : "앱 잠금 해제"}
            </DialogTitle>
            <DialogDescription>
              {authMode === "enable"
                ? (firstPin !== null ? PIN_CONFIRM_DESC : APP_LOCK_ENABLE_DESC)
                : "현재 PIN을 입력하여 앱 잠금을 해제합니다."}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col items-center justify-center space-y-4 py-4">
            <div className="flex flex-col items-center gap-3 space-y-2">
              <Label className="text-sm font-medium">
                {authMode === "enable" && firstPin !== null ? "PIN 한 번 더 입력" : "PIN (4자리)"}
              </Label>
              <InputOTP ref={otpRef} maxLength={4} value={authPin} onChange={setAuthPin}>
                <InputOTPGroup>
                  <InputOTPSlot index={0} />
                  <InputOTPSlot index={1} />
                  <InputOTPSlot index={2} />
                  <InputOTPSlot index={3} />
                </InputOTPGroup>
              </InputOTP>
            </div>
          </div>

          <DialogFooter className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button
              variant="brand"
              size="lg"
              onClick={handleAuthSubmit}
              disabled={authPin.length !== 4}
              type="button"
            >
              {authMode === "enable" ? (firstPin === null ? "다음" : "설정 완료") : "앱 잠금 해제"}
            </Button>
            <Button variant="secondary" size="lg" onClick={() => setShowAuthDialog(false)}>
              취소
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
