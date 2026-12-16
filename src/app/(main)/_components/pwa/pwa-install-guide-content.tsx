"use client";

import { useState } from "react";
import { Share, SquarePlus, AlertTriangle, Copy, Check, ChevronDown, CheckCircle2, CircleHelp } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { BrowserEnv, GuideBrowser } from "@/lib/pwa/detect-browser";
import { PwaSetupAnimation } from "./pwa-guide-illustrations";
import { FoldPanel } from "@/components/ui/fold-panel";
import { INSTALL_COPY } from "./install-steps";
import { useAssetData } from "@/contexts/asset-data-context";
import { ASSET_THEME } from "@/config/theme";

interface InstallGuideContentProps {
  env: BrowserEnv;
  className?: string;
  shareCode?: string | null;
  codeLabel?: string;
  isSyncMode?: boolean;
}

const IOS_BROWSERS: GuideBrowser[] = ["safari", "chrome", "whale"];
const ANDROID_BROWSERS: GuideBrowser[] = ["chrome", "whale", "samsung"];
const BROWSER_LABEL: Record<GuideBrowser, string> = { safari: "Safari", chrome: "Chrome", whale: "Whale", samsung: "삼성 인터넷" };

/** 1단계(공유/메뉴 진입) 안내 문구 — 플랫폼·브라우저별 */
function step1Text(platform: "ios" | "android", browser: GuideBrowser, safariModern = false) {
  if (browser === "samsung")
    return (<>하단 툴바 우측 메뉴(<span className="font-semibold text-foreground font-mono">☰</span>)에서 <span className="font-semibold text-foreground">+ 현재 페이지 추가</span>를 터치합니다.</>);
  if (browser === "whale")
    return (<>하단 우측 메뉴(<span className="font-semibold text-foreground font-mono">≡</span>)에서 <span className="font-semibold text-foreground inline-flex items-center gap-0.5">공유 <Share className="size-3" /></span>를 선택합니다.</>);
  if (browser === "chrome")
    return platform === "ios"
      ? (<>주소창 우측의 <span className="font-semibold text-foreground inline-flex items-center gap-0.5">공유 <Share className="size-3" /></span> 버튼을 터치합니다.</>)
      : (<>우측 상단 메뉴(<span className="font-semibold text-foreground font-mono">⋮</span>)에서 <span className="font-semibold text-foreground inline-flex items-center gap-0.5">공유 <Share className="size-3" /></span>를 선택합니다.</>);
  // safari (신형 iOS 15+ = 하단 우측 ⋯ 메뉴 안에 공유 / 구형 = 하단 중앙 공유 버튼)
  if (safariModern)
    return (<>하단 주소창 우측 <span className="font-semibold text-foreground font-mono">⋯</span> 메뉴에서 <span className="font-semibold text-foreground inline-flex items-center gap-0.5">공유 <Share className="size-3" /></span>를 선택합니다.</>);
  return (<>하단 중앙의 <span className="font-semibold text-foreground inline-flex items-center gap-0.5">공유 <Share className="size-3" /></span> 버튼을 터치합니다.</>);
}

/** 2단계(홈 화면에 추가 → 추가) 안내 문구 */
function step2Text(browser: GuideBrowser) {
  if (browser === "samsung")
    return (<>나타나는 &lsquo;현재 페이지 추가&rsquo;에서 <span className="font-semibold text-foreground">홈 화면</span>을 선택해 설치를 완료합니다.</>);
  return (<>메뉴에서 <span className="font-semibold text-foreground inline-flex items-center gap-0.5">홈 화면에 추가 <SquarePlus className="size-3" /></span>를 찾아 터치하고 <span className="font-semibold text-foreground">[추가]</span>를 누릅니다.</>);
}

/**
 * 통합 설치 가이드 콘텐츠 — 접속 환경 자동감지.
 * 모바일(iOS·Android): 감지 브라우저 3단계 애니메이션 + 단계 설명. PC: 설치 방법 2줄 + 접힘 문제해결(#418).
 * 하단에 접이식 "설치가 안 되나요?" 섹션(환경별 문제해결)·작은 브라우저 재선택 링크.
 */
export function InstallGuideContent({
  env,
  className,
  shareCode,
  codeLabel = "복원 코드",
  isSyncMode = false,
}: InstallGuideContentProps) {
  const [browser, setBrowser] = useState<GuideBrowser>(env.browser);
  const [showChips, setShowChips] = useState(false);
  const [copied, setCopied] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);
  const [troubleOpen, setTroubleOpen] = useState(false);
  const { assetData } = useAssetData();
  // 복원 코드(공유 토큰)에는 실물이 들어가지 않는다(#58). 동기화 코드(E2EE 동기화)는 실물까지 옮기므로 안내하지 않는다
  const showPhysicalNote = !isSyncMode && (assetData.physicalAssets?.length ?? 0) > 0;

  const handleCopyAppsLink = async () => {
    try {
      await navigator.clipboard.writeText("chrome://apps");
      setCopied(true); // 성공은 버튼 안 '복사됨'으로만 알린다(토스트 0, #418)
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("주소 복사에 실패했습니다.");
    }
  };

  // ── PC: 단계 애니메이션 없음 → 설치 방법 2줄이 본문, 문제해결은 접힘(#418 B1) ──
  if (env.platform === "pc") {
    return (
      <div className={className}>
        <ul data-testid="pwa-guide-pc-steps" aria-label="설치 방법" className="space-y-2">
          <li data-testid="pwa-guide-pc-step-chromium" className="rounded-xl bg-muted/40 p-3 text-sm leading-relaxed text-muted-foreground text-pretty">
            <span className="font-semibold text-foreground">Chrome·Edge·웨일:</span> 주소창 오른쪽 설치 아이콘을 누르거나, 브라우저 메뉴에서{" "}
            <span className="font-semibold text-foreground">{"'앱 설치'·'설치'"}</span>를 고르세요.
          </li>
          <li data-testid="pwa-guide-pc-step-safari" className="rounded-xl bg-muted/40 p-3 text-sm leading-relaxed text-muted-foreground text-pretty">
            <span className="font-semibold text-foreground">Mac Safari:</span> 메뉴 막대{" "}
            <span className="font-semibold text-foreground">{"'파일 → Dock에 추가'"}</span>(macOS Sonoma 이상).
          </li>
        </ul>
        <Collapsible open={troubleOpen} onOpenChange={setTroubleOpen} className="mt-4 rounded-xl bg-muted/10">
          <CollapsibleTrigger
            data-testid="pwa-guide-pc-trouble"
            className="flex w-full items-center justify-between rounded-xl px-4 py-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex items-center gap-2"><CircleHelp className="size-4 text-muted-foreground" /> 설치 아이콘이 안 보이나요?</span>
            <ChevronDown className={`size-4 text-muted-foreground motion-safe:transition-transform motion-safe:duration-200 ${troubleOpen ? "rotate-180" : ""}`} />
          </CollapsibleTrigger>
          <CollapsibleContent data-testid="pwa-guide-pc-trouble-body" className="px-4 pb-4">
            <PcTroubleshooting copied={copied} onCopy={handleCopyAppsLink} />
          </CollapsibleContent>
        </Collapsible>
      </div>
    );
  }

  // ── 모바일(iOS·Android) ──
  const platform = env.platform; // "ios" | "android"
  const chips = platform === "ios" ? IOS_BROWSERS : ANDROID_BROWSERS;

  // ── iOS(#586 G1): 한 줄 + 코드 복사 행 + 접힘 '자세히'. 기존 그림·단계·재선택·문제해결은 자세히 안으로 ──
  if (platform === "ios") {
    const [shareLabel, addLabel] = INSTALL_COPY.steps[1].split(" → "); // 문구는 INSTALL_COPY 재사용, 아이콘 칩만 더한다
    const chip = "inline-flex size-[26px] items-center justify-center rounded-md bg-white/8 align-middle";
    return (
      <div className={`flex flex-col gap-3 ${className ?? ""}`}>
        <p data-testid="g1-line" className="py-3 text-center text-base font-bold leading-loose break-keep">
          <span aria-hidden className={chip}><Share className="size-4" /></span> {shareLabel} <span aria-hidden>→</span>{" "}
          <span aria-hidden className={chip}><SquarePlus className="size-4" /></span> {addLabel}
        </p>
        {shareCode && (
          <div data-testid="g1-code-row" className="flex items-center justify-between gap-2 border-b border-border/50 pb-2">
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <CheckCircle2 aria-hidden className="size-4 shrink-0 text-emerald-500" />
              {INSTALL_COPY.codeCopied}
            </p>
            <Button
              variant="secondary"
              size="sm"
              type="button"
              className="h-10 px-3 shrink-0 text-sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(shareCode);
                  setCodeCopied(true);
                  toast.success("코드를 복사했습니다.");
                  setTimeout(() => setCodeCopied(false), 2000);
                } catch {
                  toast.error("복사에 실패했습니다. 다시 시도해주세요.");
                }
              }}
            >
              {codeCopied ? "복사됨" : "복사"}
            </Button>
          </div>
        )}
        {shareCode && showPhysicalNote && (
          <p data-testid="backup-code-physical-note" className="text-xs text-muted-foreground break-keep text-pretty">
            실물 자산은 코드에 포함되지 않아요. 백업 파일로 옮겨 주세요.
          </p>
        )}
        <FoldPanel
          testId="g1-more"
          label={<span className="text-sm font-semibold">{INSTALL_COPY.more}</span>}
          buttonClassName="px-1"
          panelClassName="flex flex-col gap-4 pt-1 pb-2"
        >
          <p data-testid="g1-first" className="px-1 text-sm font-semibold break-keep">{INSTALL_COPY.moreFirst}</p>
          <PwaSetupAnimation platform={platform} browser={browser} safariModern={env.iosSafariModern} className="w-full" />
          <div className="w-full space-y-3">
            <div className="flex items-start gap-3 p-3 rounded-xl bg-muted/10">
              <span className="shrink-0 size-5 rounded-full bg-primary/10 text-indigo-700 dark:text-primary flex items-center justify-center text-xs font-bold mt-0.5">1</span>
              <div className="space-y-0.5">
                <p className="text-sm font-bold text-foreground">브라우저 메뉴 열기</p>
                <p className="text-sm text-muted-foreground leading-relaxed">{step1Text(platform, browser, env.iosSafariModern)}</p>
              </div>
            </div>
            <div className="flex items-start gap-3 p-3 rounded-xl bg-muted/10">
              <span className="shrink-0 size-5 rounded-full bg-primary/10 text-indigo-700 dark:text-primary flex items-center justify-center text-xs font-bold mt-0.5">2</span>
              <div className="space-y-0.5">
                <p className="text-sm font-bold text-foreground">홈 화면에 추가</p>
                <p className="text-sm text-muted-foreground leading-relaxed">{step2Text(browser)}</p>
              </div>
            </div>
          </div>
          <div className="flex flex-col items-center gap-1.5">
            <button type="button" onClick={() => setShowChips(v => !v)} className="tap-row text-sm text-muted-foreground hover:text-foreground transition-colors underline underline-offset-2">
              다른 브라우저인가요?
            </button>
            {showChips && (
              <div className="flex gap-1 bg-muted/50 p-0.5 rounded-lg border">
                {chips.map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setBrowser(b)}
                    className={`tap tap-ctl text-sm px-2.5 py-0.5 rounded-md font-semibold transition-colors ${browser === b ? "bg-background text-primary shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                  >
                    {BROWSER_LABEL[b]}
                  </button>
                ))}
              </div>
            )}
          </div>
          <Collapsible open={troubleOpen} onOpenChange={setTroubleOpen} className="rounded-xl bg-muted/10">
            <CollapsibleTrigger className="flex w-full items-center justify-between px-4 py-3 text-sm font-semibold">
              <span className="flex items-center gap-2"><AlertTriangle className="size-4 text-amber-500" /> 설치가 안 되나요?</span>
              <ChevronDown className={`size-4 text-muted-foreground transition-transform ${troubleOpen ? "rotate-180" : ""}`} />
            </CollapsibleTrigger>
            <CollapsibleContent className="px-4 pb-4">
              <MobileTroubleshooting />
            </CollapsibleContent>
          </Collapsible>
        </FoldPanel>
      </div>
    );
  }

  return (
    <div className={`flex flex-col gap-4 ${className ?? ""}`}>
      {/* 최상단에 SVG 애니메이션 플레이어 배치 */}
      <PwaSetupAnimation platform={platform} browser={browser} safariModern={env.iosSafariModern} className="w-full" />

      {/* 단계 설명 (Step 1~4) */}
      <div className="w-full space-y-3 pt-2">
        {/* Step 1: 복원 코드 복사 */}
        {shareCode && (
          <div className="flex flex-col gap-2 p-3 rounded-xl bg-muted/10">
            <div className="flex items-center gap-2">
              <span className="shrink-0 size-5 rounded-full bg-primary/10 text-indigo-700 dark:text-primary flex items-center justify-center text-xs font-bold">1</span>
              <p className="text-sm font-bold text-foreground">{codeLabel} 복사</p>
            </div>
            <div className="flex items-center gap-1.5 rounded-lg bg-emerald-500/10 px-2.5 py-1.5 text-2xs font-medium text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="size-3.5 shrink-0" />
              {codeLabel}가 클립보드에 복사되었습니다.
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 truncate rounded-lg bg-background px-2.5 py-1.5 text-sm font-mono text-foreground border">{shareCode}</code>
              <Button
                variant="secondary"
                size="sm"
                type="button"
                className="h-8 px-2.5 shrink-0 text-sm"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(shareCode);
                    setCodeCopied(true);
                    toast.success(`${codeLabel}를 복사했습니다.`);
                    setTimeout(() => setCodeCopied(false), 2000);
                  } catch {
                    toast.error("복사에 실패했습니다. 코드를 길게 눌러 복사해주세요.");
                  }
                }}
              >
                {codeCopied ? <Check className="mr-1 size-3 text-emerald-500" /> : <Copy className="mr-1 size-3" />}
                {codeCopied ? "복사됨" : "복사"}
              </Button>
            </div>
            {showPhysicalNote && (
              <p data-testid="backup-code-physical-note" className="text-xs text-muted-foreground break-keep text-pretty">
                실물 자산은 복원 코드에 포함되지 않아요. 백업 파일로 옮겨 주세요.
              </p>
            )}
          </div>
        )}

        {/* Step 2: 브라우저 공유/메뉴 열기 */}
        <div className="flex items-start gap-3 p-3 rounded-xl bg-muted/10">
          <span className="shrink-0 size-5 rounded-full bg-primary/10 text-indigo-700 dark:text-primary flex items-center justify-center text-xs font-bold mt-0.5">
            {shareCode ? 2 : 1}
          </span>
          <div className="space-y-0.5">
            <p className="text-sm font-bold text-foreground">브라우저 메뉴 열기</p>
            <p className="text-sm text-muted-foreground leading-relaxed">{step1Text(platform, browser, env.iosSafariModern)}</p>
          </div>
        </div>

        {/* Step 3: 홈 화면에 추가 */}
        <div className="flex items-start gap-3 p-3 rounded-xl bg-muted/10">
          <span className="shrink-0 size-5 rounded-full bg-primary/10 text-indigo-700 dark:text-primary flex items-center justify-center text-xs font-bold mt-0.5">
            {shareCode ? 3 : 2}
          </span>
          <div className="space-y-0.5">
            <p className="text-sm font-bold text-foreground">홈 화면에 추가</p>
            <p className="text-sm text-muted-foreground leading-relaxed">{step2Text(browser)}</p>
          </div>
        </div>

        {/* Step 4: 앱 첫 실행 및 복원 */}
        <div className="flex items-start gap-3 p-3 rounded-xl bg-muted/10">
          <span className="shrink-0 size-5 rounded-full bg-primary/10 text-indigo-700 dark:text-primary flex items-center justify-center text-xs font-bold mt-0.5">
            {shareCode ? 4 : 3}
          </span>
          <div className="space-y-0.5">
            <p className="text-sm font-bold text-foreground">앱 실행 및 데이터 복원</p>
            <p className="text-sm text-muted-foreground leading-relaxed">
              {shareCode ? (
                <>
                  추가된 <span className="font-semibold text-foreground">앱을 처음 실행</span>하고 복사된 코드를 붙여넣은 뒤,{" "}
                  {isSyncMode ? (
                    <><span className="font-semibold text-foreground">금고 암호</span>를 입력하여 동기화를 완료합니다.</>
                  ) : (
                    <><span className="font-semibold text-foreground">PIN 4자리</span>를 입력하여 자산을 복원합니다.</>
                  )}
                </>
              ) : (
                <>
                  추가된 <span className="font-semibold text-foreground">앱을 실행</span>하여 PIN 번호를 설정하고 안전하게 금고를 시작합니다.
                </>
              )}
            </p>
          </div>
        </div>
      </div>

      {/* 브라우저 재선택 (오감지 대비, 기본 접힘) */}
      <div className="flex flex-col items-center gap-1.5">
        <button type="button" onClick={() => setShowChips(v => !v)} className="tap-row text-sm text-muted-foreground hover:text-foreground transition-colors underline underline-offset-2">
          다른 브라우저인가요?
        </button>
        {showChips && (
          <div className="flex gap-1 bg-muted/50 p-0.5 rounded-lg border">
            {chips.map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => setBrowser(b)}
                className={`tap tap-ctl text-sm px-2.5 py-0.5 rounded-md font-semibold transition-colors ${browser === b ? "bg-background text-primary shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
              >
                {BROWSER_LABEL[b]}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 접이식 문제해결 */}
      <Collapsible open={troubleOpen} onOpenChange={setTroubleOpen} className="rounded-xl bg-muted/10">
        <CollapsibleTrigger className="flex w-full items-center justify-between px-4 py-3 text-sm font-semibold">
          <span className="flex items-center gap-2"><AlertTriangle className="size-4 text-amber-500" /> 설치가 안 되나요?</span>
          <ChevronDown className={`size-4 text-muted-foreground transition-transform ${troubleOpen ? "rotate-180" : ""}`} />
        </CollapsibleTrigger>
        <CollapsibleContent className="px-4 pb-4">
          <MobileTroubleshooting />
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}

/** 모바일 문제해결 — 인앱 브라우저·완전 삭제 */
function MobileTroubleshooting() {
  return (
    <div className="space-y-3">
      <div className={`rounded-xl bg-amber-500/5 p-3 text-sm ${ASSET_THEME.warningText}`}>
        <p className="font-semibold">카카오톡·인스타그램 등으로 접속하셨나요?</p>
        <p className={`leading-relaxed ${ASSET_THEME.warningText} mt-0.5`}>
          인앱 브라우저에서는 홈 화면 추가가 막혀 있습니다. <span className="font-semibold text-foreground">우측 상단 메뉴 → &ldquo;다른 브라우저로 열기&rdquo;</span>로 Safari·Chrome·삼성 인터넷에서 다시 열어 주세요.
        </p>
      </div>
      <div className="rounded-xl bg-muted/20 p-3 text-sm text-muted-foreground leading-relaxed">
        <strong className="text-foreground font-semibold">※ 재설치가 안 될 때</strong><br />
        홈 화면의 앱 아이콘을 길게 눌러 삭제하거나 기기 [설정]에서 앱을 완전히 삭제한 뒤 다시 시도해 주세요.
      </div>
    </div>
  );
}

/** PC 문제해결(접힘 본문) — 시크릿모드 → Firefox → 재설치(chrome://apps 수동 복사) */
function PcTroubleshooting({ copied, onCopy }: { copied: boolean; onCopy: () => void }) {
  return (
    <div className="space-y-3 text-sm">
      <div className={`rounded-lg bg-amber-500/5 p-3 flex gap-3 items-start ${ASSET_THEME.warningText}`}>
        <AlertTriangle className="size-5 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold">시크릿 모드(사생활 보호 모드) 설치 불가</p>
          <p className={`leading-relaxed ${ASSET_THEME.warningText}`}>
            시크릿/사생활 보호 모드에서는 보안 정책으로 앱 설치(PWA)가 지원되지 않습니다. <strong>일반 브라우저 창</strong>으로 다시 접속해 설치해 주세요.
          </p>
        </div>
      </div>

      <div className={`rounded-lg bg-amber-500/5 p-3 flex gap-3 items-start ${ASSET_THEME.warningText}`}>
        <AlertTriangle className="size-5 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold">Firefox 등 일부 브라우저 미지원</p>
          <p className={`leading-relaxed ${ASSET_THEME.warningText}`}>
            Firefox 등은 PWA 설치를 지원하지 않습니다. Chrome·Edge·웨일로 열어 설치해 주세요.
          </p>
        </div>
      </div>

      <div className="border-t pt-3">
        <div className="text-muted-foreground leading-relaxed space-y-2">
          <p className="text-foreground font-semibold">아이콘만 지운 뒤 재설치가 안 될 때</p>
          <p>브라우저에 기존 설치 기록이 남은 상태입니다. 아래 버튼으로 앱 관리 주소를 복사해 새 탭 주소창에 붙여넣어 주세요.</p>
          <div className="flex items-center gap-2 my-2 bg-muted/60 rounded-lg p-2">
            <code className="text-sm font-mono text-foreground flex-1 select-all pl-1">chrome://apps</code>
            <Button type="button" size="sm" variant="ghost" onClick={onCopy} data-testid="pwa-guide-apps-copy" className="h-10 px-3 text-sm gap-1">
              {copied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
              {copied ? "복사됨" : "주소 복사"}
            </Button>
          </div>
          <p>이동 후 목록에서 <span className="text-foreground font-semibold">시크릿에셋</span>을 우클릭 → <span className="text-foreground font-semibold">[Chrome에서 제거]</span> 후, 이 페이지를 새로고침(<span className="font-mono border px-1.5 py-0.5 rounded bg-muted">F5</span>)해 주세요.</p>
        </div>
      </div>
    </div>
  );
}
