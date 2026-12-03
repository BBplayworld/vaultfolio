import type { Metadata } from "next";
import Link from "next/link";

import { Logo } from "@/components/logo";
import { APP_CONFIG, OG_IMAGE } from "@/config/app";
import { MAIN_PALETTE } from "@/config/theme";

import { GuideArticle, withNowrap } from "./_components/guide-article";
import { MarketHistoryArticle } from "./_components/market-history-article";
import { GuideScreenTracker } from "./guide-actions";
import { ChevronRight } from "lucide-react";
import { FoldPanel } from "@/components/ui/fold-panel";

import { GUIDE_BRAND_LINE, GUIDES, GUIDE_SLUGS, type GuideSlug } from "./guide-copy";

/** 본문이 투자 탭 컴포넌트(MarketHistoryArticle)인 편 */
const MARKET_ARTICLE_SLUGS: GuideSlug[] = ["market-history", "index-returns-by-year", "rate-hike-years", "recession-years", "recovery-years", "kospi-by-year", "monthly-buying", "yield-spread-years"];

/** 웰컴 링크 줄(RootGuideLinks ORDER)과 같은 4편 — 「다른 가이드」에서 펼쳐 보이는 편(5.200) */
const WELCOME_GUIDE_SLUGS: GuideSlug[] = ["stock-ratio", "net-worth", "year-end", "market-history"];

function OtherLink({ slug }: { slug: GuideSlug }) {
  return (
    <Link
      data-testid={`guide-other-link-${slug}`}
      href={`/guide/${slug}`}
      className="flex min-h-11 items-center justify-between gap-3 border-t border-border py-2.5 text-sm font-medium text-foreground break-keep transition-colors hover:text-primary dark:border-border/40"
    >
      <span>{withNowrap(GUIDES[slug].title)}</span>
      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

/** 가이드 metadata — 자식 openGraph/twitter가 부모를 통째로 대체하므로 images까지 재선언한다(/ratio와 동일 규칙) */
export function guideMetadata(slug: GuideSlug): Metadata {
  const doc = GUIDES[slug];
  const title = `${doc.title} — ${APP_CONFIG.name}`;
  const url = `${APP_CONFIG.siteUrl}/guide/${slug}`;
  return {
    title,
    description: doc.description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      locale: "ko_KR",
      url,
      siteName: APP_CONFIG.name,
      title,
      description: doc.description,
      images: [{ url: OG_IMAGE.url, width: OG_IMAGE.width, height: OG_IMAGE.height, alt: OG_IMAGE.alt }],
    },
    twitter: { card: "summary_large_image", title, description: doc.description, images: [OG_IMAGE.url] },
  };
}

// (main) 밖 공개 정적 문서 — /ratio와 같은 껍데기(헤더 복사, 홈 링크 없음)
export function GuideShell({ slug }: { slug: GuideSlug }) {
  const doc = GUIDES[slug];
  const others = GUIDE_SLUGS.filter((s) => s !== slug);
  const shown = others.filter((s) => WELCOME_GUIDE_SLUGS.includes(s));
  const folded = others.filter((s) => !WELCOME_GUIDE_SLUGS.includes(s));
  return (
    <main id="guide-page" data-testid="guide-page" className="min-h-dvh bg-background">
      <div className="mx-auto flex w-full max-w-[480px] flex-col gap-5 px-3 pb-10 pt-4 sm:pt-12">
        <header className="flex h-10 items-center gap-1.5">
          <Logo size={22} style={{ color: MAIN_PALETTE[0] }} />
          <span className="text-sm font-semibold text-foreground">{APP_CONFIG.name}</span>
        </header>
        <GuideScreenTracker slug={slug} />
        {MARKET_ARTICLE_SLUGS.includes(slug) ? <MarketHistoryArticle doc={doc} /> : <GuideArticle doc={doc} />}
        <nav aria-labelledby="guide-other-title" data-testid="guide-other-list" className="flex flex-col">
          <h2 id="guide-other-title" className="mb-1 text-sm font-semibold">
            다른 가이드
          </h2>
          {shown.map((o) => (
            <OtherLink key={o} slug={o} />
          ))}
          {/* 5.200 #416: 웰컴 링크 줄 밖 시장 기록 글은 접힘 — 링크는 SSR HTML에 남는다(내부 링크·수집 경로 유지) */}
          {folded.length > 0 && (
            <FoldPanel
              testId="guide-other-more"
              label={`시장 기록 글 ${folded.length}편`}
              buttonClassName="border-t border-border py-2.5 text-sm font-medium text-foreground dark:border-border/40"
            >
              {folded.map((o) => (
                <OtherLink key={o} slug={o} />
              ))}
            </FoldPanel>
          )}
        </nav>
        <p data-testid="guide-brand" className="mt-2 text-center text-sm text-muted-foreground">
          {GUIDE_BRAND_LINE}
        </p>
      </div>
    </main>
  );
}
