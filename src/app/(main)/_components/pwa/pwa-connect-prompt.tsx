"use client";

import { useState, useEffect, useRef } from "react";
import { Link2, Loader2, ClipboardPaste, Download } from "lucide-react";
import { toast } from "sonner";

import { usePWAInstall } from "@/hooks/use-pwa-install";
import { useAssetData } from "@/contexts/asset-data-context";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Z_LAYER } from "@/config/theme";
import { SYNC_HASH_PARAM } from "@/lib/cloud-sync/config";
import { INSTALL_COPY } from "./install-steps";
import { hasAnyAssets } from "@/lib/asset/asset-storage";
import { detectBrowserEnv, type GuidePlatform } from "@/lib/pwa/detect-browser";
import { classifyPastedCode, nextManualOpen, shouldShowConnectPrompt } from "@/lib/pwa/connect-prompt-policy";
import { track } from "@/lib/analytics/ga";

const DISMISS_KEY = "secretasset_pwa_connect_dismissed";

/**
 * PWA 첫 실행 연결 화면 — standalone + 자산 없음일 때만 표시.
 * iOS는 홈 화면 추가 시 URL 해시가 제거되므로, 웹에서 자동 복사한 코드를 붙여넣어 연동한다.
 *  - sync:<assetId>  → 동기화 코드. #sync= 해시 설정 → CloudSyncConnectDialog(금고 암호)로 pull.
 *  - share:KEY_LOCALKEY (구 s:) → 복원 코드(일회성 공유 토큰). importSharedByCode → PIN 프롬프트(Provider 내부).
 * 레이어: Z_LAYER.floating — 다이얼로그·잠금 화면보다 아래 (config/theme.ts 레이어 스케일 참조).
 */
export function PwaConnectPrompt() {
  const { isStandalone } = usePWAInstall();
  const { assetData, importSharedByCode, isSharePending } = useAssetData();
  const [code, setCode] = useState("");
  const [mounted, setMounted] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [platform, setPlatform] = useState<GuidePlatform | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const viewTracked = useRef(false);

  useEffect(() => {
    setMounted(true);
    setPlatform(detectBrowserEnv().platform);
    try { setDismissed(sessionStorage.getItem(DISMISS_KEY) === "true"); } catch { /* 무시 */ }
  }, []);

  const hasAssets =
    hasAnyAssets(assetData);

  const show = shouldShowConnectPrompt({ mounted, isStandalone, hasAssets, dismissed, platform });

  // 첫 화면 노출 1회(기기 수로 집계, 같은 마운트 중 재전송 방지) — 기존 feature_use category
  useEffect(() => {
    if (!show || viewTracked.current) return;
    viewTracked.current = true;
    track("feature_use", { category: "pwa_first_view" });
  }, [show]);

  if (!show) return null;

  // 붙여넣기: 형식이 맞으면 바로 가져오기, 실패(권한 거부·빈 값·형식 아님)면 입력칸을 펼친다
  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      const kind = classifyPastedCode(text);
      if (kind === "empty") {
        toast.error("클립보드가 비어 있습니다. 코드를 직접 입력해주세요.");
        setManualOpen((o) => nextManualOpen(o, kind));
        return;
      }
      setCode(text.trim());
      toast.success("코드를 붙여넣었습니다.");
      if (kind === "invalid") setManualOpen((o) => nextManualOpen(o, kind));
      else await handleImport(text);
    } catch {
      toast.error("붙여넣기 권한이 없습니다. 코드를 직접 입력해주세요.");
      setManualOpen((o) => nextManualOpen(o, "denied"));
    }
  };

  const handleImport = async (source?: string) => {
    const trimmed = (source ?? code).trim();
    if (!trimmed) { toast.error("코드를 입력해주세요."); return; }
    // 동기화 코드(sync:) → #sync= 해시 설정 → CloudSyncProvider가 감지해 금고 암호 모달 표시
    if (trimmed.startsWith("sync:")) {
      const assetId = trimmed.slice(5);
      if (!assetId) { toast.error("동기화 코드가 올바르지 않습니다."); return; }
      handleSkip(); // 본 화면 dismiss → 금고 암호 모달 노출
      window.location.hash = `${SYNC_HASH_PARAM}=${assetId}`;
      return;
    }
    // 복원 코드(s:) → 가져오기. PIN 필요 시 Provider의 PIN 프롬프트가 자동 표시됨
    await importSharedByCode(trimmed);
  };

  const handleStartEmpty = () => {
    track("feature_use", { category: "pwa_first_start" });
    handleSkip();
  };

  const handleSkip = () => {
    try { sessionStorage.setItem(DISMISS_KEY, "true"); } catch { /* 무시 */ }
    setDismissed(true);
  };

  return (
    <div data-testid="pwa-connect-prompt" className="fixed inset-0 overflow-y-auto bg-background flex flex-col items-center px-6 py-6" style={{ zIndex: Z_LAYER.floating }}>
      {/* my-auto: 짧은 화면에서도 위가 잘리지 않고, 긴 화면은 세로 중앙 */}
      <div className="my-auto flex w-full flex-col items-center gap-6">
      <div className="flex flex-col items-center gap-3 text-center">
        <Link2 aria-hidden className="size-8 text-foreground" />
        <h1 className="text-lg font-bold">웹에서 쓰던 자산이 있나요?</h1>
        <p className="text-sm text-muted-foreground leading-relaxed max-w-xs text-pretty break-keep">
          {code.trim().startsWith("sync:") ? INSTALL_COPY.launchSync : INSTALL_COPY.launchPlain}
        </p>
      </div>

      <div className="w-full max-w-xs flex flex-col gap-2.5" data-testid="pwa-connect-actions">
        <Button
          variant="brand"
          className="w-full h-11 text-white font-semibold"
          onClick={handleStartEmpty}
          type="button"
          data-testid="pwa-connect-start-empty"
        >
          처음 사용해요 (빈 상태로 시작)
        </Button>
        <Button
          variant="secondary"
          className="w-full h-11"
          onClick={handlePaste}
          disabled={isSharePending}
          type="button"
          data-testid="pwa-connect-paste"
        >
          <ClipboardPaste className="mr-2 size-4" /> 코드 붙여넣기
        </Button>
        {/* 붙여넣기 실패 시에만 펼침(항상 마운트 + 높이 펼침, 닫힘은 inert) */}
        <div
          data-testid="pwa-connect-manual"
          inert={!manualOpen}
          className={`grid ease-out motion-safe:transition-[grid-template-rows,opacity] motion-safe:duration-200 ${manualOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="flex flex-col gap-2.5">
              <Input
                data-testid="pwa-connect-code-input"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="또는 코드 직접 입력 (sync: 또는 share:)"
                className="text-center font-mono text-sm"
                onKeyDown={(e) => { if (e.key === "Enter") void handleImport(); }}
              />
              <Button
                variant="brand"
                className="w-full h-11 text-white font-semibold"
                onClick={() => void handleImport()}
                disabled={isSharePending || !code.trim()}
                type="button"
                data-testid="pwa-connect-import"
              >
                {isSharePending ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Download className="mr-2 size-4" />} 자산 가져오기
              </Button>
            </div>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}
