"use client";

/**
 * 더보기 > 클라우드 동기화 진입점.
 * 상태·동기화 로직은 CloudSyncProvider(useCloudSync)에 위임 — 이 컴포넌트는 UI만.
 *
 * 상태별 UI: none(동기화 시작) / locked(금고 암호로 잠금 해제) / armed(링크·QR·공유 + 백업/불러오기).
 */

import { LAYER_ACTION_DARK, ASSET_THEME } from "@/config/theme";
import { useState, useEffect } from "react";
import { track } from "@/lib/analytics/ga";
import {
  Cloud, CloudUpload, CloudDownload, Loader2, KeyRound, AlertTriangle, RefreshCw, Lock, Copy, QrCode, Share2, Link2, Sparkles, History,
} from "lucide-react";
import { toast } from "sonner";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { useCloudSync } from "@/lib/cloud-sync/cloud-sync-provider";
import { formatSyncedAt } from "@/lib/cloud-sync/format-synced-at";
import { SyncQr } from "./sync-qr";
import { ForgetConfirmDialog } from "./forget-confirm-dialog";
import { SyncSetupAnimation } from "../../pwa/pwa-guide-illustrations";
import { SYNC_MENU_SECURITY_DESC } from "@/config/security-copy";
import { S3_BODY, S3_MENU_STATUS, S3_TITLE } from "@/lib/asset/storage-copy";

function validatePassphrase(passphrase: string): { ok: boolean; message?: string } {
  if (!passphrase) {
    return { ok: false, message: "금고 암호를 입력해주세요." };
  }
  if (passphrase.length < 8) {
    return { ok: false, message: "금고 암호는 최소 8자리 이상이어야 합니다." };
  }
  if (passphrase.length > 50) {
    return { ok: false, message: "금고 암호는 최대 50자리 이하이어야 합니다." };
  }

  // 소문자, 숫자, 특수문자 필수 포함 검사
  const hasLowercase = /[a-z]/.test(passphrase);
  const hasNumber = /[0-9]/.test(passphrase);
  const hasSpecial = /[^A-Za-z0-9]/.test(passphrase);

  if (!hasLowercase || !hasNumber || !hasSpecial) {
    return {
      ok: false,
      message: "금고 암호는 영문 소문자, 숫자, 특수문자를 각각 최소 1자 이상 포함해야 합니다."
    };
  }

  return { ok: true };
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CloudSyncMenuEntry({ open, onOpenChange }: Props) {
  const cs = useCloudSync();
  const [passphrase, setPassphrase] = useState("");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [confirmPull, setConfirmPull] = useState(false);
  const [confirmForget, setConfirmForget] = useState(false); // '이 기기 연결 끊기' 확인(5.220)

  useEffect(() => {
    if (open) {
      setPassphrase("");
      setRemember(true);
      setBusy(false);
      setShowQr(false);
      setConfirmPull(false);
      setConfirmForget(false);
    }
  }, [open]);

  if (!cs.enabled) return null;

  const resetLocal = () => { setPassphrase(""); setConfirmPull(false); setShowQr(false); };

  const doEnable = async () => {
    const valPass = validatePassphrase(passphrase);
    if (!valPass.ok) {
      toast.error(valPass.message);
      return;
    }
    setBusy(true);
    const r = await cs.enableSync(passphrase, remember);
    setBusy(false);
    track("sync_action", { method: "enable", result: r.ok ? "success" : "error" });
    if (r.ok) { toast.success("기기 동기화가 켜졌습니다."); setPassphrase(""); }
    else toast.error(r.message || "동기화 시작에 실패했습니다.");
  };

  const doUnlock = async () => {
    if (!passphrase) { toast.error("금고 암호를 입력하세요."); return; }
    setBusy(true);
    const r = await cs.unlock(passphrase, remember);
    setBusy(false);
    if (r.ok) { toast.success("잠금 해제 — 자동 동기화 시작."); setPassphrase(""); }
    else toast.error(r.message || "잠금 해제에 실패했습니다.");
  };

  const doPull = async () => {
    setConfirmPull(false);
    const r = await cs.pullNow();
    track("sync_action", { method: "pull", result: r.status === "ok" ? "success" : r.status === "empty" ? "empty" : "error" });
    if (r.status === "ok") toast.success("클라우드에서 불러왔습니다.");
    else if (r.status === "empty") toast.info("클라우드에 저장된 금고가 없습니다.");
    else if (r.status === "blocked") toast.info(S3_TITLE); // 읽기 전용 — 자세한 안내는 S3·S2
    else if (r.status === "error") toast.error(r.message);
    // confirm-wipe(S5)·preserve-failed(S6)는 각 확인창이 안내한다
  };

  const doForget = () => {
    setConfirmForget(false);
    cs.forget();
    toast.success("이 기기의 연결을 끊었어요.");
  };

  const shareLink = async () => {
    const link = cs.syncLink;
    if (!link) return;
    if (typeof navigator !== "undefined" && navigator.share) {
      try { await navigator.share({ title: "시크릿에셋 동기화", url: link }); return; } catch { /* 취소/미지원 → 복사 폴백 */ }
    }
    try { await navigator.clipboard.writeText(link); toast.success("링크가 복사되었습니다."); }
    catch { toast.error("복사에 실패했습니다."); }
  };

  const copyLink = async () => {
    if (!cs.syncLink) return;
    try { await navigator.clipboard.writeText(cs.syncLink); toast.success("링크가 복사되었습니다."); }
    catch { toast.error("복사에 실패했습니다."); }
  };

  const copySyncCode = async () => {
    if (!cs.assetId) return;
    try {
      await navigator.clipboard.writeText(`sync:${cs.assetId}`);
      toast.success("동기화 코드가 복사되었습니다.");
    } catch {
      toast.error("복사에 실패했습니다.");
    }
  };

  return (
    <>
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) resetLocal(); }}>
      <DialogContent className="sm:max-w-md max-h-[85vh] overflow-y-auto touch-pan-y">
        <DialogHeader className="text-left">
          <DialogTitle className="flex items-center gap-2">
            <Cloud className="size-5 text-primary" /> 기기 동기화
          </DialogTitle>
          <DialogDescription className="text-left">
            새 기기로 자산을 암호화해 옮기고(공유), 실시간으로 데이터를 일치시킵니다(지속 자동 동기화). {SYNC_MENU_SECURITY_DESC}
          </DialogDescription>
        </DialogHeader>


        {/* none: 동기화 시작 — 입력란·시작 버튼을 첫 화면에, 설명·4컷은 아래(5.220 ⓕ) */}
        {cs.status === "none" && (
          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label className="text-sm flex items-center gap-1.5"><KeyRound className="size-3.5 text-primary" /> 금고 암호</Label>
              <Input
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="8~50자, 영문·숫자·특수문자"
                onKeyDown={(e) => { if (e.key === "Enter") doEnable(); }}
              />
              <p className="text-sm text-muted-foreground">
                설정 조건: <span className="text-foreground font-semibold">8~50자, 영문 소문자 + 숫자 + 특수문자 필수 포함</span>
              </p>
              <p className="text-sm text-muted-foreground">저장·전송되지 않습니다. <span className="text-foreground">잊으면 복구할 수 없으니</span> 꼭 기억하세요.</p>
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <Checkbox checked={remember} onCheckedChange={(v) => setRemember(!!v)} />
              <span className="text-sm">이 기기 기억하기 <span className="text-muted-foreground">(공용 PC면 해제)</span></span>
            </label>
            <Button variant="brand" size="lg" className="w-full" onClick={doEnable} disabled={busy || !passphrase}>
              {busy ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Cloud className="mr-2 size-4" />} 동기화 시작
            </Button>

            <div className="border-t border-border dark:border-border/50 pt-3 mt-3 flex flex-col gap-2">
              <p className="text-sm text-muted-foreground text-center">다른 기기에서 이미 기기 동기화를 사용 중이신가요?</p>
              <Button
                variant="outline"
                size="lg"
                className="w-full text-sm gap-1.5"
                onClick={() => {
                  onOpenChange(false);
                  cs.setShowConnectDialog(true);
                }}
              >
                <Link2 className="size-3.5" /> 기존 기기 동기화 연결
              </Button>
            </div>

            {/* 가치 인지 안내 */}
            <div className="rounded-lg bg-primary/5 px-3 py-2.5 space-y-1">
              <p className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                <Sparkles className="size-3.5 text-primary" /> 언제 어디서나 안전하게 기록을 이어가세요
              </p>
            </div>
            {/* 설정 흐름 4컷 — 공지에서 옮겨온 공용 애니메이션(설정 화면이 실제 사용 시점) */}
            <div className="rounded-lg bg-muted/40 p-3">
              <p className="font-semibold text-foreground text-sm mb-2">💡 기기 동기화 설정 방법</p>
              <SyncSetupAnimation />
            </div>
          </div>
        )}

        {/* locked: 잠금 해제 */}
        {cs.status === "locked" && (
          <div className="space-y-3 py-1">
            <div className={`rounded-md bg-amber-500/10 px-3 py-2 text-sm ${ASSET_THEME.warningText}`}>
              이 기기는 금고에 연결돼 있어요. 금고 암호로 잠금을 해제하면 동기화가 재개됩니다.
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm flex items-center gap-1.5"><KeyRound className="size-3.5 text-primary" /> 금고 암호</Label>
              <Input
                className="h-10"
                type="password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)}
                placeholder="금고 암호"
                onKeyDown={(e) => { if (e.key === "Enter") doUnlock(); }}
              />
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <Checkbox checked={remember} onCheckedChange={(v) => setRemember(!!v)} />
              <span className="text-sm">이 기기 기억하기</span>
            </label>
            <Button variant="brand" size="lg" className="w-full" onClick={doUnlock} disabled={busy || !passphrase}>
              {busy ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Lock className="mr-2 size-4" />} 잠금 해제
            </Button>
            <Button variant="ghost" size="sm" className="h-auto min-h-10 w-full whitespace-normal py-2 text-balance break-keep text-sm text-muted-foreground" onClick={() => setConfirmForget(true)}>
              이 기기 연결 끊기(다른 금고로 새로 시작)
            </Button>
          </div>
        )}

        {/* armed: 링크/QR/공유 + 동기화 */}
        {cs.status === "armed" && (
          <div className="space-y-4 py-1">
            <div className="rounded-md bg-primary/5 px-3 py-2 text-sm flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-foreground font-medium">
                <RefreshCw className={`size-3.5 text-primary ${cs.syncing ? "animate-spin" : ""}`} />
                {cs.pausedReason ? S3_MENU_STATUS : `자동 동기화 켜짐${cs.syncing ? " · 동기화 중…" : ""}`}
              </span>
              <span className="text-muted-foreground tabular-nums whitespace-nowrap shrink-0 ml-2">{formatSyncedAt(cs.lastSyncedAt)}</span>
            </div>

            {/* 기록 보호로 멈춘 이유(#534 S3) — 일시 중지일 때만 */}
            {cs.pausedReason && (
              <p data-testid="sync-paused-note" className="text-sm text-muted-foreground break-keep text-pretty">{S3_BODY}</p>
            )}

            {/* 덮임 안내(#84) — 덮인 내 변경이 1건 이상일 때만. 라이브 영역은 항상 마운트 */}
            <div aria-live="polite">
              {cs.overwriteEntries.length > 0 && (
                <div data-testid="sync-overwrite-card" className={`rounded-lg bg-card ${LAYER_ACTION_DARK} shadow-xs p-3 space-y-2 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1 duration-200`}>
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                    <History aria-hidden className="size-3.5 shrink-0 text-primary" /> <span>바뀐 내 변경 <span className="tabular-nums">{cs.overwriteEntries.length}</span>건</span>
                  </p>
                  <p className="text-sm text-muted-foreground leading-relaxed text-pretty break-keep">앱을 닫기 전까지 되돌릴 수 있어요.</p>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="min-h-10 w-full sm:ml-auto sm:flex sm:w-auto"
                    data-testid="sync-overwrite-open"
                    onClick={() => { onOpenChange(false); cs.setShowOverwriteList(true); }}
                  >
                    확인하기
                  </Button>
                </div>
              )}
            </div>

            {/* 카드 1: 다른 기기 동기화 링크 */}
            <div className={`rounded-lg bg-card/50 ${LAYER_ACTION_DARK} shadow-xs p-3 space-y-2.5`}>
              <Label className="text-sm font-semibold flex items-center gap-1.5 text-foreground">
                <Link2 className="size-3.5 text-primary" /> 다른 기기 동기화 링크
              </Label>
              <p className="text-sm text-muted-foreground leading-relaxed">
                이 링크를 다른 기기에서 열어 연동하거나, <strong>기기 분실 및 로컬 데이터 초기화 시 복구용</strong>으로 백업해 두세요. 금고 암호와 이 링크가 모두 있어야 복구가 가능합니다.
              </p>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" className="flex-1 text-sm" data-testid="sync-link-copy" onClick={copyLink}>
                  <Copy className="mr-1 size-3" /> 복사
                </Button>
                <Button variant="secondary" size="sm" className="flex-1 text-sm" data-testid="sync-link-qr" onClick={() => setShowQr((v) => !v)}>
                  <QrCode className="mr-1 size-3" /> QR 코드
                </Button>
                <Button variant="secondary" size="sm" className="flex-1 text-sm" data-testid="sync-link-share" onClick={shareLink}>
                  <Share2 className="mr-1 size-3" /> 공유
                </Button>
              </div>
              {showQr && cs.syncLink && (
                <div className="flex flex-col items-center gap-1.5 pt-2 border-t border-border dark:border-border/50">
                  <SyncQr value={cs.syncLink} />
                  <p className="text-sm text-muted-foreground">다른 기기 카메라로 스캔</p>
                </div>
              )}
            </div>

            {/* 카드 2: 동기화 코드 (Sync Code) */}
            <div className={`rounded-lg bg-card/50 ${LAYER_ACTION_DARK} shadow-xs p-3 space-y-2.5`}>
              <Label className="text-sm font-semibold flex items-center gap-1.5 text-foreground">
                <KeyRound className="size-3.5 text-primary" /> 동기화 코드
              </Label>
              <p className="text-sm text-muted-foreground leading-relaxed text-pretty break-keep">
                다른 기기나 홈 화면에 추가한 앱에서 처음 연결할 때(또는 초기화 후) 이 코드와 금고 암호를 넣으면 자산을 가져와 동기화를 이어 가요.
              </p>
              <div className="flex gap-1.5 items-center">
                <Input
                  readOnly
                  value={`sync:${cs.assetId}`}
                  className="font-mono text-sm text-center select-all bg-muted/40 h-8 flex-1"
                />
                <Button variant="secondary" size="sm" className={`relative shrink-0 h-8 w-8 p-0 after:absolute after:-inset-1 after:content-['']`} aria-label="동기화 코드 복사" onClick={copySyncCode}>
                  <Copy className="size-3.5" />
                </Button>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2 border-t border-border dark:border-border/50">
              <Button variant="brand" onClick={async () => {
                const r = await cs.pushNow();
                track("sync_action", { method: "push", result: r.status === "ok" ? "success" : r.status === "conflict" ? "conflict" : "error" });
              }} disabled={cs.syncing}>
                {cs.syncing ? <Loader2 className="mr-2 size-4 animate-spin" /> : <CloudUpload className="mr-2 size-4" />} 지금 동기화
              </Button>
              {!confirmPull ? (
                <Button variant="secondary" onClick={() => setConfirmPull(true)} disabled={cs.syncing}>
                  <CloudDownload className="mr-2 size-4" /> 기기 데이터 가져오기
                </Button>
              ) : (
                <div className="rounded-md bg-amber-500/10 p-3 space-y-2">
                  <p className={`text-sm ${ASSET_THEME.warningText} flex items-center gap-1`}>
                    <AlertTriangle className="size-3.5" /> 이 기기의 현재 자산을 클라우드 데이터로 덮어씁니다.
                  </p>
                  <div className="flex gap-2">
                    <Button className="flex-1 bg-destructive text-destructive-foreground hover:bg-destructive/90 border-none text-sm" onClick={doPull} disabled={cs.syncing}>
                      {cs.syncing ? <Loader2 className="mr-2 size-4 animate-spin" /> : null} 덮어쓰기
                    </Button>
                    <Button variant="secondary" className="flex-1 text-sm" onClick={() => setConfirmPull(false)} disabled={cs.syncing}>취소</Button>
                  </div>
                </div>
              )}
              <Button variant="ghost" size="sm" className="text-sm text-muted-foreground" onClick={() => setConfirmForget(true)}>
                <Lock className="mr-1.5 size-3.5" /> 이 기기 연결 끊기
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
    <ForgetConfirmDialog open={confirmForget && open} onOpenChange={setConfirmForget} onConfirm={doForget} />
    </>
  );
}
