/**
 * pwa/connect-prompt-policy.ts — 설치 앱 첫 실행 화면(PwaConnectPrompt, #591) 순수 판정.
 * 노출: standalone + 자산 0 + 이번 세션 미닫음 + Android 아님(PC·iPadOS는 그대로 노출, CEO 확정).
 * 플랫폼은 마운트 후 detectBrowserEnv().platform으로 판정(usePWAInstall().isIOS는 standalone에서 항상 false).
 */
import type { GuidePlatform } from "./detect-browser";

export interface ConnectPromptInput {
  mounted: boolean;
  isStandalone: boolean;
  hasAssets: boolean;
  dismissed: boolean;
  platform: GuidePlatform | null;
}

export function shouldShowConnectPrompt(i: ConnectPromptInput): boolean {
  return i.mounted && i.platform !== null && i.platform !== "android" && i.isStandalone && !i.hasAssets && !i.dismissed;
}

export type PasteKind = "sync" | "share" | "invalid" | "empty";

/** 클립보드 텍스트가 코드 형식(sync:·share:·구 s:)인지 prefix만 본다 — 검증은 기존 importSharedByCode·동기화 연결에 맡긴다 */
export function classifyPastedCode(text: string): PasteKind {
  const t = text.trim();
  if (!t) return "empty";
  if (t.startsWith("sync:")) return "sync";
  if (t.startsWith("share:") || t.startsWith("s:")) return "share";
  return "invalid";
}

/** 입력칸·가져오기 펼침: 붙여넣기 실패(권한 거부·빈 값·형식 아님) 때만, 한번 펼치면 유지 */
export function nextManualOpen(prevOpen: boolean, pasteResult: PasteKind | "denied"): boolean {
  return prevOpen || pasteResult === "denied" || pasteResult === "empty" || pasteResult === "invalid";
}
