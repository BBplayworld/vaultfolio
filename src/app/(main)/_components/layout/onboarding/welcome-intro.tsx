import { ShieldCheck } from "lucide-react";

import { RootGuideLinks } from "./root-guide-links";
import { WelcomeHomePreview } from "./welcome-home-preview";

// 웰컴 첫 부분(히어로·신뢰 한 줄) 공용 조각 — 훅·window 없음, 서버/클라이언트 첫 렌더 동일(#113).
// WelcomeGuide와 루트 첫 화면 사전 조각(RootFirstPaint)이 같은 코드를 렌더해 위치·글자가 구조적으로 일치한다.

// 진입 stagger 공용 클래스 (모션 비활성 환경에선 즉시 표시) — delay는 style로 분산
export const ENTER = "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-3 motion-safe:duration-500";

/** page 웰컴 분기 래퍼 / WelcomeGuide 루트 / 신뢰 줄 래퍼 클래스 — 조각과 웰컴 완성 화면이 같은 값을 쓴다.
 *  1280 이상(5.198 #410 시안 r2 (c))은 2열: 왼쪽 문구·버튼(위 여백 고정 — 오른쪽 프레임 620px 가운데쯤, 내용 높이와 무관해 조각→웰컴 점프 0), 오른쪽 홈 프레임 */
export const WELCOME_PAGE_WRAP = "flex flex-col gap-4 md:gap-6";
export const WELCOME_ROOT = "w-full py-2 xl:mx-auto xl:grid xl:max-w-[1040px] xl:grid-cols-[minmax(0,1fr)_360px] xl:gap-x-18";
export const WELCOME_MAIN = "space-y-5 xl:pt-36";
/** 1280 오른쪽 열 자리(프레임 높이) — 조각은 빈 자리만 둬 가이드 줄이 웰컴 완성 뒤 같은 자리에 있다 */
export const WELCOME_SIDE = "xl:h-[620px]";
export const WELCOME_TRUST_WRAP = "w-full flex flex-col items-center xl:items-start";
/** ③ 홈 미리보기 + CTA 묶음 래퍼(조각·웰컴 공용) */
export const WELCOME_SLOT = "mx-auto w-full max-w-sm xl:mx-0";

/** 사전 조각이 실제로 보였는지(마운트 시점 판정) — 로드 전 첫 렌더이고 보유자 숨김 속성이 없을 때만 true.
 *  키만 남은 0건 기기는 조각이 숨겨졌으므로 false(웰컴 ENTER 유지) */
export function shouldSkipHeroEnter(env: { isDataLoaded: boolean; hasAssetsAttr: boolean }): boolean {
  return !env.isDataLoaded && !env.hasAssetsAttr;
}

/** ① 히어로 — enter=false면 진입 애니메이션 없음(사전 조각 직후 웰컴·조각 자체) */
export function WelcomeHero({ enter }: { enter: boolean }) {
  return (
    <section data-testid="welcome-hero" className={`text-center xl:text-left space-y-2${enter ? ` ${ENTER}` : ""}`}>
      <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-balance break-keep">
        나만의 비밀 자산 금고
      </h1>
      <p className="text-base md:text-lg text-muted-foreground max-w-xl mx-auto xl:mx-0 leading-relaxed text-pretty break-keep">
        계좌 연동 없이, 여러 증권사 주식을 한 화면에 모아 보세요.
      </p>
    </section>
  );
}

/** ② 신뢰 한 줄(아이콘 + 3항목) — 래퍼(data-testid="welcome-trust")는 호출처가 WELCOME_TRUST_WRAP으로 둔다.
 *  5.198 #410 보안 강조: 글 foreground(히어로 부제 muted보다 진하게), 방패 brand(주 CTA와 같은 색으로 시선 연결). 문구는 v5.195 그대로 */
export function WelcomeTrustLine() {
  return (
    <p className="max-w-xl text-sm text-foreground leading-relaxed text-center xl:text-left">
      <ShieldCheck aria-hidden className="inline size-4 -mt-0.5 mr-1.5 text-brand" />
      {/* 구분자를 앞 항목과 한 덩어리로 묶어 줄바꿈은 구분자 뒤에서만 일어나게 */}
      <span className="whitespace-nowrap">로그인 없음<span aria-hidden className="mx-1.5 text-muted-foreground/50">·</span></span>
      <span className="whitespace-nowrap">자산은 내 기기에 저장<span aria-hidden className="mx-1.5 text-muted-foreground/50">·</span></span>
      <span className="whitespace-nowrap">동기화해도 관리자는 내용을 못 봐요</span>
    </p>
  );
}

/** 루트 `/` 데이터 로드 전 정적 사전 조각 — 0건 방문자·수집기가 첫 HTML에서 읽는다. html[data-has-assets]이면 CSS로 숨김.
 *  5.198 qa D-1: 홈 미리보기 그림(테마 1장, eager)까지 넣어 LCP가 JS를 기다리지 않는다.
 *  5.199 #412: 그림은 firstPaint(인라인 스크립트)로 자산 보유자·체험 진입이면 요청하지 않는다 */
export function RootFirstPaint() {
  return (
    <div data-first-paint data-testid="first-paint-shell" className={WELCOME_PAGE_WRAP}>
      <div className={WELCOME_ROOT}>
        <div className={WELCOME_MAIN}>
          <WelcomeHero enter={false} />
          <div data-testid="welcome-trust" className={WELCOME_TRUST_WRAP}>
            <WelcomeTrustLine />
            {/* '자세히 보기' 버튼 자리(mt-1 + 40px) — 조각 → 웰컴에서 미리보기가 같은 자리에 있게 */}
            <div aria-hidden className="h-11" />
          </div>
          {/* 홈 미리보기를 첫 HTML에 넣어 JS 전에 받는다(LCP, qa D-1). 버튼 묶음 자리 128px(-mt-5 겹침 포함)는 웰컴 pending과 같다 */}
          <div className={WELCOME_SLOT}>
            <WelcomeHomePreview kind="mobile" className="xl:hidden" firstPaint />
            <div aria-hidden className="relative -mt-5 h-32 xl:mt-0" />
          </div>
        </div>
        <div className={`${WELCOME_SIDE} hidden xl:flex xl:items-center xl:justify-center`}>
          <WelcomeHomePreview kind="desktop" firstPaint />
        </div>
      </div>
      <RootGuideLinks />
    </div>
  );
}
