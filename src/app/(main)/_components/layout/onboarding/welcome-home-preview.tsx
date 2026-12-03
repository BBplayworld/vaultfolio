"use client";

import { useSyncExternalStore } from "react";

import { useThemeModeOrDefault } from "@/stores/preferences/preferences-provider";
import { isTrialMode } from "@/lib/trial/trial-mode";

// 웰컴 홈 미리보기(5.198 #410) — 루트 첫 조각(RootFirstPaint, 서버 HTML)과 웰컴이 같은 코드를 렌더한다.
// 이미지는 scripts/welcome-preview/capture.mjs가 실제 체험 홈을 찍어 만든다(손으로 고치지 않는다).
// LCP(qa D-1): 서버가 쿠키 테마(theme_mode, 기본 dark)로 1장만 고르고 eager·fetchpriority high로 첫 HTML에 넣는다 — JS를 기다리지 않는다.
// 5.199 #412: 첫 조각은 자산 보유자·체험 진입이면 그림을 받지 않는다(FIRST_PAINT_IMG_SCRIPT, 기기 안 판정).
// 1280 기준으로 모바일·데스크톱 크롭이 자리가 달라 둘 다 마크업에 있지만, <picture> media가 맞지 않는 쪽은 1×1 빈 그림만 받는다.

/** 표시 크기의 2배 폭으로 저장(mobile 210px → 420, desktop 308px → 616) */
export const PREVIEW_IMG = {
  mobile: { w: 420, h: 580, box: "h-[302px] w-[222px]", media: "(max-width: 1279px)", off: "(min-width: 1280px)" },
  desktop: { w: 616, h: 1216, box: "h-[620px] w-[320px]", media: "(min-width: 1280px)", off: "(max-width: 1279px)" },
} as const;

/** 루트 첫 조각(RootFirstPaint)에서 그림을 받아도 되는지(5.199 #412) — 자산 키가 있는 기기(head 스크립트가 html[data-has-assets] 설정, 조각은 CSS로 숨김)와
 *  체험 진입(`?trial=1`, 웰컴 대신 체험 홈)은 받지 않는다. 판정은 기기 안에서만 하고 서버로 보내는 값은 없다(쿠키 추가 0).
 *  아래 FIRST_PAINT_IMG_SCRIPT와 같은 조건 — 둘 중 하나를 바꾸면 다른 쪽도 바꾼다(테스트가 두 쪽을 같은 표로 대조).
 *  trialActive: 클라이언트 렌더 전용 — 체험 게이트가 쿼리를 지운 뒤 앱이 처음 그리는 첫 조각(서버 HTML 아님)도 막는다 */
export function firstPaintPreviewAllowed(env: { hasAssetsAttr: boolean; search: string; trialActive?: boolean }): boolean {
  return !env.hasAssetsAttr && !env.trialActive && !/[?&]trial=1(?:&|$)/.test(env.search);
}

/** 첫 HTML 파싱 중 그림 바로 뒤에서 실행되는 인라인 스크립트 — 허용될 때만 data-src를 src로 옮겨 요청을 시작한다.
 *  숨긴 조각 안의 <img src>도 브라우저가 받기 때문에(display:none은 요청을 막지 않는다) src를 HTML에 두지 않는다.
 *  파서가 그림을 만나는 시점에 바로 요청하므로 첫 방문자 LCP는 eager <img>와 같다(5.198 qa D-1 유지) */
export const FIRST_PAINT_IMG_SCRIPT =
  "try{var d=document.documentElement;if(!d.hasAttribute('data-has-assets')&&!/[?&]trial=1(?:&|$)/.test(location.search)){var p=document.currentScript&&document.currentScript.previousElementSibling;var i=p&&p.querySelector('img[data-src]');if(i)i.src=i.getAttribute('data-src')}}catch(e){}";

const noopSubscribe = () => () => {};
/** 서버 렌더·하이드레이션 중이면 true, 그 뒤 클라이언트 렌더는 false — 인라인 스크립트는 서버 HTML에만 둔다(클라이언트에서 만든 script는 실행되지 않음) */
const useServerPass = () => useSyncExternalStore(noopSubscribe, () => false, () => true);

/** 반대 폭에서 받을 1×1 투명 GIF(요청 0) */
const BLANK = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

/** 폰 프레임 홈 미리보기 — 누를 수 없는 그림(aria-hidden, 버튼 아님). 프레임을 눌러 체험에 들어가게 하면 진입이 2개가 된다(C124) */
export function WelcomeHomePreview({ kind, className = "", firstPaint = false }: {
  kind: "mobile" | "desktop";
  className?: string;
  /** 루트 첫 조각용 — src 대신 data-src + 인라인 스크립트로 허용된 방문자만 받는다(5.199 #412). 웰컴 화면(보이는 그림)은 false */
  firstPaint?: boolean;
}) {
  const theme = useThemeModeOrDefault();
  const serverPass = useServerPass();
  const { w, h, box, off } = PREVIEW_IMG[kind];
  const url = `/welcome/home-preview-${kind}-${theme}.webp`;
  // 첫 조각: 서버 HTML·하이드레이션은 src 없음(스크립트가 채움). 그 뒤 클라이언트 렌더는 같은 조건으로 src를 React가 가진다(테마 바뀜 교체 유지)
  const src = !firstPaint ? url
    : serverPass ? undefined
    : firstPaintPreviewAllowed({ hasAssetsAttr: document.documentElement.hasAttribute("data-has-assets"), search: window.location.search, trialActive: isTrialMode() }) ? url : undefined;
  return (
    <div aria-hidden data-testid={`welcome-home-preview-${kind}`} className={`pointer-events-none relative mx-auto select-none ${box} ${className}`}>
      {/* 뒤쪽 빛: brand 28% radial(웰컴 한정, design-system §5) */}
      <div className="absolute -inset-x-12 -inset-y-6 bg-[radial-gradient(closest-side,color-mix(in_oklch,var(--brand)_28%,transparent),transparent)]" />
      <div className="relative h-full rounded-[32px] bg-muted p-1.5 shadow-lg">
        <div className="h-full overflow-hidden rounded-[26px] bg-background">
          <picture>
            <source media={off} srcSet={BLANK} />
            {/* 정적 캡처 1장(테마·폭에 맞는 것)만 첫 HTML에서 바로 받는다(<picture> 안이라 next/image 규칙 대상 아님) */}
            <img
              src={src}
              {...(firstPaint ? { "data-src": url } : {})}
              alt="" width={w} height={h} loading="eager" fetchPriority="high" decoding="async" draggable={false} className="block h-auto w-full"
              // 첫 조각은 스크립트가 넣은 src가 서버 HTML에 없어 하이드레이션 속성 차이가 난다(의도) — 이 요소만 경고를 끈다
              suppressHydrationWarning={firstPaint}
            />
          </picture>
          {firstPaint && serverPass && <script dangerouslySetInnerHTML={{ __html: FIRST_PAINT_IMG_SCRIPT }} />}
        </div>
      </div>
      {/* 버튼 쪽 흐림 20px(모바일만 — 버튼이 프레임 아래 20px에 겹친다) */}
      {kind === "mobile" && <div className="absolute -inset-x-3 -bottom-px h-5 bg-gradient-to-b from-transparent to-background to-[78%]" />}
    </div>
  );
}
