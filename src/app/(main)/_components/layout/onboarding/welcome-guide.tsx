"use client";

import React from "react";
import { ArrowRight, FolderInput, ImageUp, ChevronDown, Link2, ExternalLink, Loader2, Building2, TrendingUp, Bitcoin, Wallet, CreditCard, Plus } from "lucide-react";
import { useOnboardingWizardStore } from "@/stores/onboarding-wizard-store";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SheetGrabHandle } from "@/components/ui/sheet-grab-handle";
import { useState, useEffect, useRef } from "react";
import { useAssetImport } from "@/hooks/use-asset-import";
import { usePWAInstall } from "@/hooks/use-pwa-install";
import { useMediaQuery } from "@/app/(main)/_components/views/invest/use-width";
import { InAppExternalGuide } from "../../pwa/in-app-external-guide";
import { hasRestoreHash } from "../../pwa/in-app-browser-gate";
import { useExternalMove } from "@/hooks/use-external-move";
import { ADD_TRIGGER_EVENTS } from "@/app/(main)/_components/layout/navigation/asset-dispatch";
import { track, trackScreen, trackThenNavigate, type GaParams } from "@/lib/analytics/ga";
import { TRIAL_ENTRY_URL } from "@/lib/trial/trial-mode";
import { consumeTrialExit, resolveTrialExit, type TrialExitAsset } from "@/lib/trial/trial-exit";
import { WIZARD_CATEGORIES, type WizardCategory } from "@/lib/onboarding-wizard-status";
import { detectBrowserEnv, isStandaloneDisplay } from "@/lib/pwa/detect-browser";
import { useCloudSync } from "@/lib/cloud-sync/cloud-sync-provider";
import { SecurityFactList } from "@/app/(main)/_components/layout/ui/security-fact-list";
import { ENTER, WELCOME_MAIN, WELCOME_ROOT, WELCOME_SIDE, WELCOME_TRUST_WRAP, WelcomeHero, WelcomeTrustLine } from "./welcome-intro";

// 5.198 #410 웰컴 재구성(시안 r4): 보안 → 홈 미리보기 위 '직접 둘러보기'(주) → '내 자산 등록'(보조, 640 미만 시트·이상 팝오버).
// 정적 예시 미리보기 블록·데스크톱 설치 박스는 삭제했다(미리보기는 실제 체험 홈 캡처 이미지, 설치는 홈 #78 안내).

// ── GA 호출 조건 고정용 순수 매핑(#48) — 위치만 바뀌고 값·조건은 기존과 동일
/** welcome_view source 판정: standalone → pwa, 인앱 → inapp, 그 외 → web */
export function welcomeSource(standalone: boolean, inApp: boolean): "pwa" | "inapp" | "web" {
  return standalone ? "pwa" : inApp ? "inapp" : "web";
}

/** 웰컴 CTA 버튼별 onboarding_action method */
export const WELCOME_CTA_METHODS = {
  wizard: "wizard",
  manual: "manual",
  import: "import",
  syncConnect: "sync_connect",
  trialStart: "trial_start",
} as const satisfies Record<string, NonNullable<GaParams["method"]>>;

/** CTA 슬롯 상태 — pending: 마운트 전(SSR 동일) / inapp: 인앱 브라우저(외부 이동 안내, #60) / asset: 자산 등록(모바일 웹 미설치 포함, #167) */
export type WelcomeCtaState = "pending" | "inapp" | "asset";
export function welcomeCtaState(env: { mounted: boolean; isStandalone: boolean; isInApp: boolean }): WelcomeCtaState {
  if (!env.mounted) return "pending";
  if (env.isInApp && !env.isStandalone) return "inapp";
  return "asset";
}

/** 등록 메뉴 직접 입력 5행(#167) — 라벨·아이콘은 FAB ASSET_TYPES와 같은 값(테스트가 grep으로 고정). 순서는 웰컴 문구 순서 */
export const WELCOME_MANUAL_ROWS = [
  { type: "real-estate", label: "부동산", icon: Building2 },
  { type: "stock", label: "주식", icon: TrendingUp },
  { type: "crypto", label: "암호화폐", icon: Bitcoin },
  { type: "cash", label: "현금성 자산", icon: Wallet },
  { type: "loan", label: "대출", icon: CreditCard },
] as const satisfies readonly { type: keyof typeof ADD_TRIGGER_EVENTS; label: string; icon: React.ElementType }[];

/** 직접 입력 행 전송 — onboarding_action(manual) 1회 + 해당 자산군 추가 폼 열기 이벤트(숨김 마운트된 입력 창이 수신). 자산 추가 시작 이벤트는 보내지 않는다 */
export function handleManualAdd(type: (typeof WELCOME_MANUAL_ROWS)[number]["type"]) {
  track("onboarding_action", { method: WELCOME_CTA_METHODS.manual });
  window.dispatchEvent(new CustomEvent(ADD_TRIGGER_EVENTS[type], { detail: { mode: "manual" } }));
}

/** 웰컴 주 CTA(design-system §5 '웰컴 주 CTA', 웰컴 한정) — brand lg + 높이 48·전체 폭·16px 굵게 */
export const WELCOME_PRIMARY_CTA = "h-12 w-full gap-2 text-base font-semibold shadow-lg";

/** skipHeroEnter: 루트 사전 조각을 거친 첫 mount — 히어로·신뢰 줄은 조각과 같은 자리에 애니메이션 없이 이어진다(#113) */
export function WelcomeGuide({ allowTrial = false, skipHeroEnter = false }: { allowTrial?: boolean; skipHeroEnter?: boolean } = {}) {
  const { isStandalone, isInApp, isIOS } = usePWAInstall();
  const [skipEnter] = useState(skipHeroEnter); // mount 시점 값 고정 — 이후 prop 변화로 ENTER가 재생되지 않게
  const [mounted, setMounted] = useState(false);
  const [focusCta, setFocusCta] = useState(false); // 체험 종료 복귀 시에만 등록 버튼으로 포커스·진입 모션
  const [trialPick, setTrialPick] = useState<TrialExitAsset | null>(null); // 체험에서 보던 자산군(#249) — 이 웰컴이 떠 있는 동안만
  const [securityOpen, setSecurityOpen] = useState(false); // 보안 상세 펼침 — 메모리 상태만(저장 안 함)
  const securitySent = useRef(false); // GA `웰컴·보안 자세히` 페이지 로드당 1회(펼칠 때만, 접을 때 0회)
  const [restoreHash, setRestoreHash] = useState(false); // #share·#sync 링크 진입이면 체험 진입 숨김(#59)

  useEffect(() => {
    setMounted(true);
    // 활성화 퍼널 1단계(S-4.28)
    track("welcome_view", { source: welcomeSource(isStandaloneDisplay(), detectBrowserEnv().isInApp) });
  }, []);

  // 체험 종료(#59) 복귀: 표식 1회 소비(보던 화면 키와 함께 삭제, #249) → trial_start 전송(+허용 화면이면 꼬리 1건) → 등록 버튼으로 포커스 이동
  useEffect(() => {
    setRestoreHash(hasRestoreHash(window.location.hash));
    let exit: ReturnType<typeof consumeTrialExit>;
    try {
      exit = consumeTrialExit(sessionStorage);
    } catch {
      return;
    }
    if (!exit.returned) return;
    track("onboarding_action", { method: WELCOME_CTA_METHODS.trialStart });
    const target = resolveTrialExit(exit.from);
    if (target.ga) track("onboarding_action", { method: WELCOME_CTA_METHODS.trialStart, ...target.ga });
    setTrialPick(target.asset);
    setFocusCta(true);
  }, []);

  useEffect(() => {
    if (!securityOpen || securitySent.current) return;
    securitySent.current = true;
    trackScreen("welcome:security");
  }, [securityOpen]);

  const ctaState = welcomeCtaState({ mounted, isStandalone, isInApp });
  // 체험 진입은 화면에 1개(C124): 마운트 후 + 공유 대기 아님 + 복원 해시 없음. 체험 복귀(#249)·진입 불가면 등록이 주 CTA
  const trialShown = mounted && allowTrial && !restoreHash;

  return (
    <div className={WELCOME_ROOT}>
      <div className={WELCOME_MAIN}>

      {/* ① 히어로 */}
      <WelcomeHero enter={!skipEnter} />

      {/* ② 신뢰 한 줄 + 자세히 보기 + 보안 상세(제자리 펼침) — 접힌 상세가 여백을 남기지 않게 gap 없음 */}
      <div
        data-testid="welcome-trust"
        className={skipEnter ? WELCOME_TRUST_WRAP : `${WELCOME_TRUST_WRAP} ${ENTER}`}
        style={skipEnter ? undefined : { animationDelay: "60ms" }}
      >
        <WelcomeTrustLine />
        <button
          type="button"
          data-testid="welcome-security-toggle"
          onClick={() => setSecurityOpen((v) => !v)}
          aria-expanded={securityOpen}
          aria-controls="welcome-security-detail"
          className="mt-1 inline-flex min-h-10 items-center gap-1 px-2 xl:-ml-2 text-sm text-muted-foreground hover:text-foreground motion-safe:active:scale-[0.96] transition-[color,transform]"
        >
          {securityOpen ? "접기" : "자세히 보기"}
          <ChevronDown aria-hidden className={`size-3.5 motion-safe:transition-transform duration-200 ${securityOpen ? "rotate-180" : ""}`} />
        </button>
        {/* 항상 마운트 + grid-rows 0fr↔1fr 높이 전환(재마운트 없음, 전환 중 재탭은 현재 값에서 역전). 닫힘은 inert */}
        <div
          id="welcome-security-detail"
          data-testid="welcome-security-detail"
          role="region"
          aria-label="보안 상세"
          {...(securityOpen ? {} : { inert: true })}
          className={`grid w-full ease-out motion-safe:transition-[grid-template-rows,opacity,visibility] motion-safe:duration-300 ${securityOpen ? "grid-rows-[1fr] opacity-100 visible" : "grid-rows-[0fr] opacity-0 invisible"}`}
        >
          <div className="min-h-0 overflow-hidden">
            {/* 보안 사실 4줄 — 앱가이드와 같은 SECURITY_FACTS(5.197 #408). 신뢰 줄과 같은 max-w-xl */}
            <SecurityFactList testId="welcome-security-list" className="mx-auto xl:mx-0 w-full max-w-xl space-y-2 pt-1 text-left" />
          </div>
        </div>
      </div>

      {/* ③ 홈 미리보기(640 이상 1280 미만·모바일) + 시작 CTA 단일 슬롯(#33 대체 지점) — 셸 노드는 상태가 바뀌어도 유지, 안쪽 콘텐츠만 교체 */}
      <div
        data-testid="welcome-cta-slot"
        data-state={ctaState}
        className={`mx-auto w-full max-w-sm xl:mx-0 ${ENTER}`}
        style={{ animationDelay: "120ms" }}
      >
        <WelcomeHomePreview kind="mobile" className="xl:hidden" />
        {/* 미리보기 아래 20px에 겹쳐 '이 화면으로 들어가는 문'으로 읽힌다(시안 r4). 1280은 미리보기가 오른쪽 열이라 겹침 없음 */}
        <div className="relative z-10 -mt-5 xl:mt-0">
          {ctaState === "pending" && <div aria-hidden className="h-32" />}
          {ctaState === "inapp" && (
            trialShown ? (
              <>
                <WelcomeTrialButton inApp />
                <WelcomeTrialCaption />
                <div className="mt-5"><WelcomeInAppCta isIOS={isIOS} primary={false} /></div>
              </>
            ) : (
              <WelcomeInAppCta isIOS={isIOS} />
            )
          )}
          {ctaState === "asset" && (
            trialShown && !focusCta ? (
              <>
                <WelcomeTrialButton />
                <WelcomeTrialCaption />
                <div className="mt-4"><WelcomeAssetCta /></div>
              </>
            ) : (
              <>
                {/* 체험 복귀(#249)·체험 진입 불가: 등록이 주 CTA, 둘러보기는 글자 버튼(진입 1개 유지, C124) */}
                <WelcomeAssetCta primary focusOnMount={focusCta} pick={trialPick} />
                {trialShown && <div className="mt-2 flex justify-center xl:justify-start xl:-ml-2"><WelcomeTrialButton again /></div>}
              </>
            )
          )}
        </div>
      </div>
      </div>

      {/* 1280 이상: 오른쪽 열 홈 프레임(시안 r2 (c)) */}
      <div className={`hidden xl:flex xl:items-center xl:justify-center ${WELCOME_SIDE} ${ENTER}`} style={{ animationDelay: "120ms" }}>
        <WelcomeHomePreview kind="desktop" />
      </div>
    </div>
  );
}

/** 홈 미리보기 이미지(scripts/welcome-preview/capture.mjs가 체험 홈을 찍어 만든다 — 손으로 고치지 않는다). 라이트·다크 2장 중 보이는 1장만 받는다(숨은 쪽은 lazy라 요청 0) */
const PREVIEW_IMG = {
  mobile: { w: 750, h: 1036, box: "h-[302px] w-[222px]" },
  desktop: { w: 750, h: 1480, box: "h-[620px] w-[320px]" },
} as const;

/** 폰 프레임 홈 미리보기 — 누를 수 없는 그림(aria-hidden, 버튼 아님). 프레임을 눌러 체험에 들어가게 하면 진입이 2개가 된다(C124) */
export function WelcomeHomePreview({ kind, className = "" }: { kind: "mobile" | "desktop"; className?: string }) {
  const { w, h, box } = PREVIEW_IMG[kind];
  return (
    <div aria-hidden data-testid={`welcome-home-preview-${kind}`} className={`pointer-events-none relative mx-auto select-none ${box} ${className}`}>
      {/* 뒤쪽 빛: brand 28% radial(웰컴 한정, design-system §5) */}
      <div className="absolute -inset-x-12 -inset-y-6 bg-[radial-gradient(closest-side,color-mix(in_oklch,var(--brand)_28%,transparent),transparent)]" />
      <div className="relative h-full rounded-[32px] bg-muted p-1.5 shadow-lg">
        <div className="h-full overflow-hidden rounded-[26px] bg-background">
          {/* eslint-disable-next-line @next/next/no-img-element -- 정적 캡처 2장 중 테마에 맞는 1장만 lazy로 받는다(next/image 최적화 불필요) */}
          <img src={`/welcome/home-preview-${kind}-light.webp`} alt="" width={w} height={h} loading="lazy" decoding="async" draggable={false} className="block h-auto w-full dark:hidden" />
          {/* eslint-disable-next-line @next/next/no-img-element -- 위와 같음 */}
          <img src={`/welcome/home-preview-${kind}-dark.webp`} alt="" width={w} height={h} loading="lazy" decoding="async" draggable={false} className="hidden h-auto w-full dark:block" />
        </div>
      </div>
      {/* 버튼 쪽 흐림 20px(모바일만 — 버튼이 프레임 아래 20px에 겹친다) */}
      {kind === "mobile" && <div className="absolute -inset-x-3 -bottom-px h-5 bg-gradient-to-b from-transparent to-background to-[78%]" />}
    </div>
  );
}

/** 웰컴 체험 진입 GA 인자(5.122 #234) — 일반은 { category: "demo" }(title '체험 모드'), 인앱은 title '체험 모드·인앱'으로 구분. GA로는 page_title만 나간다 */
export const WELCOME_TRIAL_PARAMS = {
  chip: { category: "demo" },
  inAppChip: { category: "demo", source: "inapp" },
} as const satisfies Record<string, GaParams>;

/** 체험 진입 공통 — 진입 이벤트를 실제 페이지에서 보낸 뒤 /?trial=1로 이동(연타 1회) */
function useTrialEntry(params: GaParams) {
  const [busy, setBusy] = useState(false);
  const firedRef = useRef(false); // 한 태스크 안 동기 다중 click도 1회만(state 반영 전)
  const handleClick = () => {
    if (firedRef.current) return;
    firedRef.current = true;
    setBusy(true);
    trackThenNavigate("feature_use", params, TRIAL_ENTRY_URL);
  };
  return { busy, handleClick };
}

/**
 * 웰컴 "직접 둘러보기"(#59 → 5.198 #410 주 CTA) — 데모로 즉시 둘러보는 유일한 진입점(5.123 대표 지시: 같은 기능은 진입점 1개).
 * 기본 = brand 48px 주 CTA. again = 체험 복귀 화면의 글자 버튼 '다시 둘러보기'(등록이 주일 때). testid는 둘 다 welcome-trial-link(qa 계약).
 * inApp이면 GA title만 '체험 모드·인앱'으로 분리(화면 동일)
 */
export function WelcomeTrialButton({ inApp = false, again = false }: { inApp?: boolean; again?: boolean } = {}) {
  const { busy, handleClick } = useTrialEntry(inApp ? WELCOME_TRIAL_PARAMS.inAppChip : WELCOME_TRIAL_PARAMS.chip);
  const icon = busy ? <Loader2 aria-hidden className="size-4 motion-safe:animate-spin" /> : <ArrowRight aria-hidden className="size-4" />;
  if (again) {
    return (
      <button
        type="button"
        data-testid="welcome-trial-link"
        data-variant="again"
        onClick={handleClick}
        disabled={busy}
        aria-busy={busy || undefined}
        className="inline-flex min-h-10 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-60 motion-safe:transition-[color,scale] motion-safe:duration-150 motion-safe:active:not-disabled:scale-[0.96]"
      >
        다시 둘러보기
        {busy ? <Loader2 aria-hidden className="size-3.5 motion-safe:animate-spin" /> : <ArrowRight aria-hidden className="size-3.5" />}
      </button>
    );
  }
  return (
    <Button
      type="button"
      variant="brand"
      size="lg"
      data-testid="welcome-trial-link"
      data-variant="primary"
      onClick={handleClick}
      disabled={busy}
      aria-busy={busy || undefined}
      className={WELCOME_PRIMARY_CTA}
    >
      직접 둘러보기
      {icon}
    </Button>
  );
}

/** 주 CTA 아래 캡션 — '저장되지 않아요'는 체험 띠 문구 재사용 */
function WelcomeTrialCaption() {
  return (
    <p data-testid="welcome-trial-caption" className="mt-2 text-center text-xs text-muted-foreground break-keep xl:text-left">
      예시 자산으로 바로 써 봐요 · 저장되지 않아요
    </p>
  );
}

/** CTA 슬롯 inapp 상태(#60): 등록 진입점 없이 외부 브라우저 이동만. iOS는 주소 복사 + 수동 가이드 펼침.
 *  primary=false(5.198 #410): 위에 직접 둘러보기가 주 CTA로 있을 때 이 버튼은 보조(secondary) */
export function WelcomeInAppCta({ isIOS, primary = true }: { isIOS: boolean; primary?: boolean }) {
  const { go, iosFallback } = useExternalMove(isIOS);
  const [busy, setBusy] = useState(false);

  const handleMove = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await go(window.location.origin + "/");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200">
      {/* 제목 묶음 + 버튼만 space-y — 닫힌 가이드 앞에 아래 여백이 남지 않게 가이드는 형제로 둔다 */}
      <div className="space-y-5">
        <div className="text-center xl:text-left space-y-1">
          <h2 className={`${primary ? "text-lg" : "text-base"} font-semibold text-balance break-keep`}>
            자산 등록은 <span className="whitespace-nowrap">Chrome·Safari에서</span> 시작해요
          </h2>
          <p className="text-sm text-muted-foreground text-pretty break-keep">이 화면에서는 입력한 내용이 사라질 수 있어요.</p>
        </div>
        <div className="flex justify-center xl:justify-start">
          <Button
            variant={primary ? "brand" : "secondary"}
            size="lg"
            data-testid="welcome-cta-inapp"
            className={primary ? "w-full gap-2 break-keep sm:w-auto" : "w-full gap-2 break-keep"}
            onClick={handleMove}
            disabled={busy}
            aria-controls="welcome-inapp-guide"
            {...(isIOS ? { "aria-expanded": iosFallback } : {})}
          >
            {busy ? <Loader2 aria-hidden className="size-4 motion-safe:animate-spin" /> : <ExternalLink aria-hidden className="size-4" />}
            외부 브라우저에서 시작하기
          </Button>
        </div>
      </div>
      {/* iOS 수동 가이드 — 항상 마운트 + grid-rows 0fr↔1fr 높이 전환(재마운트 없음). 닫힘은 inert */}
      <div
        id="welcome-inapp-guide"
        data-testid="welcome-inapp-guide"
        role="region"
        aria-label="외부 브라우저 이동 방법"
        {...(iosFallback ? {} : { inert: true })}
        className={`grid ease-out motion-safe:transition-[grid-template-rows,opacity,visibility] motion-safe:duration-300 ${iosFallback ? "grid-rows-[1fr] opacity-100 visible" : "grid-rows-[0fr] opacity-0 invisible"}`}
      >
        <div className="min-h-0 overflow-hidden">
          {/* 간격(pt-5)은 펼침 영역 안에 — 닫힘 높이 0. break-keep은 상속돼 공용 가이드는 무변경 */}
          <div className="pt-5 text-left break-keep">
            <InAppExternalGuide
              notice={
                <p role="status" data-testid="welcome-inapp-caption" className="text-sm font-semibold break-keep text-pretty">
                  주소가 복사됐어요. 브라우저에 붙여넣어 주세요.
                </p>
              }
              lastStep="이동한 브라우저에서 주소로 접속하면 이어집니다."
            />
          </div>
        </div>
      </div>
    </div>
  );
}

// 등록 메뉴 행 공통(시트·팝오버) — 히트영역 44px, 동심 radius(rounded-md), scale 전환만(transition-all 금지)
const ROW_CLASS =
  "flex min-h-11 w-full items-center gap-2.5 rounded-md px-3 text-left text-sm text-popover-foreground hover:bg-accent focus-visible:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset transition-[background-color,scale] motion-safe:active:scale-[0.98]";

/** 체험 복귀 등록 칸 제목·설명(#249) — 자산군 낱말 = 메뉴 행 라벨, 조사 확정(spec 4절). 5.198: 등록 버튼(주) 아래에 보인다 */
export const WELCOME_PICK_COPY: Record<TrialExitAsset, { title: string; desc: string }> = {
  stock: { title: "주식부터 추가해보세요", desc: "방금 본 화면이 내 주식으로 채워져요." },
  crypto: { title: "암호화폐부터 추가해보세요", desc: "방금 본 화면이 내 암호화폐로 채워져요." },
  cash: { title: "현금성 자산부터 추가해보세요", desc: "방금 본 화면이 내 현금성 자산으로 채워져요." },
  loan: { title: "대출부터 추가해보세요", desc: "방금 본 화면이 내 대출로 채워져요." },
  "real-estate": { title: "부동산부터 추가해보세요", desc: "부동산은 직접 입력으로 넣어요." },
};

/** 체험 복귀 자산군 → 마법사 시작 단계(부동산은 마법사 단계 없음 → 현행 재개 규칙) */
export function wizardStartOf(pick: TrialExitAsset | null | undefined): WizardCategory | undefined {
  return pick && (WIZARD_CATEGORIES as readonly string[]).includes(pick) ? (pick as WizardCategory) : undefined;
}

/** 등록 메뉴가 바텀 시트 대신 팝오버로 열리는 폭(시안 r1 §3: 375는 팝오버가 162px 잘림) */
export const WELCOME_MENU_POPOVER_QUERY = "(min-width: 640px)";

/**
 * CTA 슬롯 asset 상태의 '내 자산 등록'(5.198 #410) — 버튼 1개 → 640 미만 바텀 시트(FAB 시트 패턴), 이상 팝오버(최대 28rem).
 * 메뉴: 스크린샷으로 자산 등록(맨 위) · 직접 입력 5행 · 기존 데이터 가져오기 · 기존 동기화 자산 연결 — 각 행 GA method는 종전과 같다.
 * primary: 체험 복귀·체험 진입 불가일 때 주 CTA(brand 48px). 아니면 보조(secondary 40px, 직접 둘러보기 아래).
 * pick(#249, 체험 복귀 자산군): 버튼 아래 제목·설명, 마법사 시작 단계, 메뉴 첫 포커스·짚는 표시. 없으면 종전 기본 동작.
 */
export function WelcomeAssetCta({ primary = false, focusOnMount = false, pick = null }: { primary?: boolean; focusOnMount?: boolean; pick?: TrialExitAsset | null } = {}) {
  const [open, setOpen] = useState(false);
  const wide = useMediaQuery(WELCOME_MENU_POPOVER_QUERY);
  // 1280 2열: 버튼 오른쪽 빈 칸(미리보기 프레임 앞)에 연다 — 위·아래로 열면 h1·주 CTA를 덮거나 잘린다(5.198 ui-review R1)
  const xl = useMediaQuery("(min-width: 1280px)");
  const { fileInputRef, isImporting, openFilePicker, handleFileChange } = useAssetImport();
  const cs = useCloudSync();
  const openWizard = useOnboardingWizardStore((s) => s.open);
  const moreRef = useRef<HTMLButtonElement>(null);
  const pickedRowRef = useRef<HTMLButtonElement>(null);
  const pointerOpenRef = useRef(false); // 포인터·터치로 연 메뉴는 짚는 행 첫 포커스에 링 없음(키보드로 열면 focus-visible 링 유지)
  const copy = pick ? WELCOME_PICK_COPY[pick] : null;

  // 체험 종료 복귀 시 등록 버튼으로 포커스 이동(키보드·스크린리더 흐름 유지)
  useEffect(() => {
    if (focusOnMount) moreRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = () => setOpen(false);
  const handleWizard = () => {
    track("onboarding_action", { method: WELCOME_CTA_METHODS.wizard });
    close();
    openWizard(wizardStartOf(pick));
  };
  const handleManualRow = (type: (typeof WELCOME_MANUAL_ROWS)[number]["type"]) => {
    close();
    handleManualAdd(type);
  };
  // 짚는 행 첫 포커스(시트·팝오버 공통) — 자산군이 없으면 Radix 기본(첫 행)
  const autoFocus = pick ? { onOpenAutoFocus: (e: Event) => { e.preventDefault(); pickedRowRef.current?.focus(pointerOpenRef.current ? ({ focusVisible: false } as FocusOptions) : undefined); } } : {};
  // 시트는 공용 SheetContent가 첫 포커스를 막는다(모바일 키보드) — 자산군이 없으면 시트 자체에 포커스(제목부터 읽고 Tab이 시트 안에 머문다, 새 소식 시트와 같은 방식)
  const sheetAutoFocus = pick ? autoFocus : { onOpenAutoFocus: (e: Event) => { e.preventDefault(); (e.currentTarget as HTMLElement | null)?.focus({ preventScroll: true }); } };
  // 닫히면 등록 버튼으로 포커스 복귀(트리거 대신 앵커라 직접 돌려준다)
  const restoreFocus = (e: Event) => { e.preventDefault(); moreRef.current?.focus({ preventScroll: true }); };

  const menu = (
    <div data-testid="welcome-register-menu">
      <button type="button" data-testid="welcome-wizard" className={ROW_CLASS} onClick={handleWizard}>
        <ImageUp aria-hidden className="size-4 text-muted-foreground shrink-0" />
        <span className="font-medium">스크린샷으로 자산 등록</span>
      </button>
      <div role="separator" className="mx-3 my-1.5 h-px bg-border/40" />
      <div role="group" aria-labelledby="welcome-manual-label">
        <p id="welcome-manual-label" data-testid="welcome-manual-label" className="px-3 pt-1 pb-1 text-xs font-medium text-muted-foreground">직접 입력</p>
        {WELCOME_MANUAL_ROWS.map(({ type, label, icon: Icon }) => {
          // 짚는 표시(#249): 방금 본 자산군 행 — hover·focus-visible과 같은 bg-accent 면 + 굵은 라벨(링 없음)
          const picked = pick === type;
          return (
            <button
              key={type}
              ref={picked ? pickedRowRef : undefined}
              type="button"
              data-testid={`welcome-manual-${type}`}
              {...(picked ? { "data-picked": "", "aria-current": true } : {})}
              className={picked ? `${ROW_CLASS} bg-accent` : ROW_CLASS}
              onClick={() => handleManualRow(type)}
            >
              <Icon aria-hidden className={picked ? "size-4 text-foreground shrink-0" : "size-4 text-muted-foreground shrink-0"} />
              <span className={picked ? "font-semibold" : "font-medium"}>{label}</span>
            </button>
          );
        })}
      </div>
      <div role="separator" className="mx-3 my-1.5 h-px bg-border/40" />
      <div role="group" aria-label="가져오기">
        <button
          type="button"
          data-testid="welcome-import"
          className={`${ROW_CLASS} py-2 disabled:opacity-50 disabled:cursor-not-allowed`}
          onClick={() => { track("onboarding_action", { method: WELCOME_CTA_METHODS.import }); close(); openFilePicker(); }}
          disabled={isImporting}
        >
          <FolderInput aria-hidden className="size-4 text-muted-foreground shrink-0" />
          <div className="text-left">
            <p className="font-medium">{isImporting ? "가져오는 중..." : "기존 데이터 가져오기"}</p>
            <p className="text-xs text-muted-foreground">백업 JSON 파일 복원</p>
          </div>
        </button>
        <button
          type="button"
          data-testid="welcome-sync-connect"
          className={`${ROW_CLASS} py-2`}
          onClick={() => { track("onboarding_action", { method: WELCOME_CTA_METHODS.syncConnect }); close(); cs.setShowConnectDialog(true); }}
        >
          <Link2 aria-hidden className="size-4 text-muted-foreground shrink-0" />
          <div className="text-left">
            <p className="font-medium">기존 동기화 자산 연결</p>
            <p className="text-xs text-muted-foreground">다른 기기의 자산 불러오기</p>
          </div>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <Popover open={open && wide} onOpenChange={(v) => { if (!v) close(); }}>
        <PopoverAnchor asChild>
          <Button
            ref={moreRef}
            type="button"
            size="lg"
            variant={primary ? "brand" : "secondary"}
            data-testid="welcome-register-more"
            data-variant={primary ? "primary" : "secondary"}
            className={primary ? WELCOME_PRIMARY_CTA : "w-full gap-2"}
            aria-haspopup="dialog"
            aria-expanded={open}
            onPointerDown={() => { pointerOpenRef.current = true; }}
            onKeyDown={() => { pointerOpenRef.current = false; }}
            onClick={() => setOpen((v) => !v)}
          >
            <Plus aria-hidden className="size-4" />
            내 자산 등록
          </Button>
        </PopoverAnchor>
        <PopoverContent
          side={xl ? "right" : "bottom"}
          align={xl ? "start" : "center"}
          sideOffset={12}
          collisionPadding={8}
          className="w-60 p-1.5 max-h-[min(var(--radix-popover-content-available-height),28rem)] overflow-y-auto overscroll-contain"
          onInteractOutside={(e) => { if (moreRef.current?.contains(e.target as Node)) e.preventDefault(); }}
          onCloseAutoFocus={restoreFocus}
          {...autoFocus}
        >
          {menu}
        </PopoverContent>
      </Popover>
      <Sheet open={open && !wide} onOpenChange={(v) => { if (!v) close(); }}>
        <SheetContent
          side="bottom"
          hideClose
          data-testid="welcome-register-sheet"
          className="rounded-t-2xl pb-10 max-h-[80vh] overflow-y-auto touch-pan-y"
          onCloseAutoFocus={restoreFocus}
          {...sheetAutoFocus}
        >
          <SheetGrabHandle onClose={close} />
          <SheetHeader className="mt-3 mb-1">
            <SheetTitle>내 자산 등록</SheetTitle>
          </SheetHeader>
          <div className="px-3">{menu}</div>
        </SheetContent>
      </Sheet>
      {copy && (
        <div data-testid="welcome-pick-copy" className="mt-2 space-y-0.5 text-center xl:text-left">
          <p className="text-sm font-semibold text-balance break-keep">{copy.title}</p>
          <p className="text-xs text-muted-foreground text-pretty break-keep">{copy.desc}</p>
        </div>
      )}
      {/* 숨은 file input — 버튼 묶음 여백에 영향 없게 마지막에 */}
      <input ref={fileInputRef} type="file" accept="application/json" onChange={handleFileChange} className="hidden" />
    </>
  );
}
