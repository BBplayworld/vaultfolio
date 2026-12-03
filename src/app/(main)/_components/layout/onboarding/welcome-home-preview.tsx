"use client";

import { useThemeModeOrDefault } from "@/stores/preferences/preferences-provider";
import { isTrialMode } from "@/lib/trial/trial-mode";

// 웰컴 홈 미리보기(5.198 #410) — 루트 첫 조각(RootFirstPaint, 서버 HTML)과 웰컴이 같은 코드를 렌더한다.
// 이미지는 scripts/welcome-preview/capture.mjs가 실제 체험 홈을 찍어 만든다(손으로 고치지 않는다).
// LCP(qa D-1): 서버가 쿠키 테마(theme_mode, 기본 dark)로 1장만 고르고 eager·fetchpriority high로 첫 HTML에 넣는다 — JS를 기다리지 않는다.
// 5.199 #412(CEO 대안): 체험 중 클라이언트에서 다시 그리는 첫 조각만 그림을 받지 않는다(isTrialMode). 자산 보유자의 숨긴 조각은 종전처럼 받는다 —
// 보유 여부는 기기 안에만 있어 판정이 CSS 뒤로 밀리면 첫 방문자 LCP가 늦어지기 때문(5.199 dev-notes LCP 표).
// 1280 기준으로 모바일·데스크톱 크롭이 자리가 달라 둘 다 마크업에 있지만, <picture> media가 맞지 않는 쪽은 1×1 빈 그림만 받는다.

/** 표시 크기의 2배 폭으로 저장(mobile 210px → 420, desktop 308px → 616) */
export const PREVIEW_IMG = {
  mobile: { w: 420, h: 580, box: "h-[302px] w-[222px]", media: "(max-width: 1279px)", off: "(min-width: 1280px)" },
  desktop: { w: 616, h: 1216, box: "h-[620px] w-[320px]", media: "(min-width: 1280px)", off: "(max-width: 1279px)" },
} as const;

/** 반대 폭에서 받을 1×1 투명 GIF(요청 0) */
const BLANK = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

/** 폰 프레임 홈 미리보기 — 누를 수 없는 그림(aria-hidden, 버튼 아님). 프레임을 눌러 체험에 들어가게 하면 진입이 2개가 된다(C124) */
export function WelcomeHomePreview({ kind, className = "", firstPaint = false }: {
  kind: "mobile" | "desktop";
  className?: string;
  /** 루트 첫 조각용 — 체험 중(게이트가 쿼리를 지운 뒤 클라이언트 렌더)이면 src 없음(5.199 #412). 서버 HTML·하이드레이션은 체험 판정 false라 종전과 같다 */
  firstPaint?: boolean;
}) {
  const theme = useThemeModeOrDefault();
  const { w, h, box, off } = PREVIEW_IMG[kind];
  const src = firstPaint && isTrialMode() ? undefined : `/welcome/home-preview-${kind}-${theme}.webp`;
  return (
    <div aria-hidden data-testid={`welcome-home-preview-${kind}`} className={`pointer-events-none relative mx-auto select-none ${box} ${className}`}>
      {/* 뒤쪽 빛: brand 28% radial(웰컴 한정, design-system §5) */}
      <div className="absolute -inset-x-12 -inset-y-6 bg-[radial-gradient(closest-side,color-mix(in_oklch,var(--brand)_28%,transparent),transparent)]" />
      <div className="relative h-full rounded-[32px] bg-muted p-1.5 shadow-lg">
        <div className="h-full overflow-hidden rounded-[26px] bg-background">
          <picture>
            <source media={off} srcSet={BLANK} />
            {/* 정적 캡처 1장(테마·폭에 맞는 것)만 첫 HTML에서 바로 받는다(<picture> 안이라 next/image 규칙 대상 아님) */}
            <img src={src} alt="" width={w} height={h} loading="eager" fetchPriority="high" decoding="async" draggable={false} className="block h-auto w-full" />
          </picture>
        </div>
      </div>
      {/* 버튼 쪽 흐림 20px(모바일만 — 버튼이 프레임 아래 20px에 겹친다) */}
      {kind === "mobile" && <div className="absolute -inset-x-3 -bottom-px h-5 bg-gradient-to-b from-transparent to-background to-[78%]" />}
    </div>
  );
}
