import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/components/logo", () => ({ Logo: () => null })); // next/font 의존 제거(node 환경)

import { GUIDES, GUIDE_SLUGS, type GuideSlug } from "../guide-copy";
import { MarketHistoryArticle } from "../_components/market-history-article";
import { GuideShell as GuideShellFor, guideMetadata } from "../guide-shell";
import { WEB_APPLICATION_JSON_LD } from "@/config/app";
import { RATIO_PREVIEW_UPLOAD_NOTICE, SECURITY_COPY } from "@/config/security-copy";
import sitemap from "@/app/sitemap";

// 5.200 #416 가이드 4편 핵심 요약·간소화. 시장 가이드 7편은 본문(MarketHistoryArticle) 출력이 main과 같아야 한다(스냅숏 = main d76de6a7에서 생성)
const MARKET_OTHERS: GuideSlug[] = ["index-returns-by-year", "rate-hike-years", "recession-years", "recovery-years", "kospi-by-year", "monthly-buying", "yield-spread-years"];

describe("시장 가이드 7편 본문 diff 0(5.200)", () => {
  it.each(MARKET_OTHERS)("%s: MarketHistoryArticle SSR이 main 스냅숏과 같다", (slug) => {
    const html = renderToStaticMarkup(<MarketHistoryArticle doc={GUIDES[slug]} />);
    expect(html).toMatchSnapshot();
  });
  it("가이드 슬러그 11편", () => {
    expect(GUIDE_SLUGS).toHaveLength(11);
    expect(readFileSync(join(__dirname, "../guide-copy.ts"), "utf8")).toContain("export const GUIDE_SLUGS");
  });
});

// 검색 유입 불변(5.200): title·description·h1·주소·요약·링크 줄 글자·CTA·JSON-LD는 main과 글자 일치(스냅숏 = main d76de6a7에서 생성)
describe("검색 메타 불변(5.200)", () => {
  it.each(GUIDE_SLUGS)("%s: metadata·h1·summary·linkLabel·CTA가 main과 같다", (slug) => {
    const d = GUIDES[slug];
    expect({ meta: guideMetadata(slug), h1: d.h1, summary: d.summary, linkLabel: d.linkLabel, primary: d.primary, secondary: d.secondary }).toMatchSnapshot();
  });
  it("루트 JSON-LD(WebApplication)가 main과 같다", () => {
    expect(WEB_APPLICATION_JSON_LD).toMatchSnapshot();
  });
});

// ── 글 3편 구조(5.200 #416) ──────────────────────────────────────
const ARTICLES: GuideSlug[] = ["year-end", "net-worth", "stock-ratio"];
/** 태그를 벗기고 기본 엔티티만 되돌린 보이는 글자 */
const plain = (h: string) => h.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const sentences = (arr: string[]) => arr.join(" ").split(/(?<=[.요])\s+/).map((x) => x.trim()).filter(Boolean).sort();
const between = (h: string, from: string, to: string) => h.slice(h.indexOf(from), h.indexOf(to, h.indexOf(from)));

describe("글 3편 핵심 요약·자세히 보기(5.200)", () => {
  it.each(ARTICLES)("%s: facts 배열은 그대로, 보이는 fact + 접힌 fact = 원본 facts(문장 단위)", (slug) => {
    const d = GUIDES[slug];
    const b = d.brief!;
    expect(sentences([...b.facts, ...b.detailFacts])).toEqual(sentences(d.facts));
    expect(b.keyLines).toHaveLength(3);
  });
  it.each(ARTICLES)("%s: 순서 h1 → 요약 → 핵심 3줄 → 예시 → 시크릿에셋으로 하면 → CTA 2개 → 자세히 보기 → 다른 가이드", (slug) => {
    const h = renderToStaticMarkup(<GuideShellFor slug={slug} />);
    const order = ["guide-title", "guide-summary", "guide-key", "guide-key-line-1", "guide-key-line-3", "guide-note", "guide-fact-box", "guide-cta-primary", "guide-cta-secondary", "guide-detail", "guide-other-list", "guide-brand"].map((id) => h.indexOf(`data-testid="${id}"`));
    order.forEach((i) => expect(i).toBeGreaterThan(-1));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
  it.each(ARTICLES)("%s: 자세히 보기는 기본 접힘(inert·0fr·aria-expanded=false)이고 원문 단계·접힌 fact가 SSR HTML에 모두 있다", (slug) => {
    const d = GUIDES[slug];
    const h = renderToStaticMarkup(<GuideShellFor slug={slug} />);
    const detail = between(h, 'data-testid="guide-detail"', 'data-testid="guide-other-list"');
    expect(detail).toContain('aria-expanded="false"');
    expect(detail).toMatch(/data-testid="guide-detail-panel"[^>]*inert=""/);
    expect(detail).toContain("grid-rows-[0fr]");
    const t = plain(detail);
    for (const s of d.steps) {
      expect(t).toContain(s.title);
      expect(t).toContain(s.body);
      if (s.inlineLink) expect(detail).toContain(`href="${s.inlineLink.href}"`);
    }
    for (const f of d.brief!.detailFacts) expect(t).toContain(f);
    // 단계 제목은 접힘 안 h3
    expect(detail.match(/<h3/g)).toHaveLength(d.steps.length + 1);
    expect(detail).toMatch(/<h2><button[^>]*data-testid="guide-detail-toggle"/);
  });
  it.each(ARTICLES)("%s: 보이는 영역(자세히 보기 앞)에는 핵심 3줄·예시·보이는 fact만 있고 단계 본문은 없다", (slug) => {
    const d = GUIDES[slug];
    const h = renderToStaticMarkup(<GuideShellFor slug={slug} />);
    const visible = plain(h.slice(0, h.indexOf('data-testid="guide-detail"')));
    for (const x of [d.summary, ...d.brief!.keyLines, d.brief!.note, ...d.brief!.facts]) expect(visible).toContain(x);
    for (const s of d.steps) expect(visible).not.toContain(s.body);
  });
  it("stock-ratio: 전송 고지·로컬 저장 문장은 접히지 않은 fact 상자에 security-copy 원문 그대로", () => {
    const h = renderToStaticMarkup(<GuideShellFor slug="stock-ratio" />);
    const box = plain(between(h, 'data-testid="guide-fact-box"', 'data-testid="guide-cta-primary"'));
    expect(box).toContain(RATIO_PREVIEW_UPLOAD_NOTICE);
    expect(box).toContain(SECURITY_COPY.find((c) => c.id === "local")!.desc);
    for (const slug of ARTICLES) expect(GUIDES[slug].brief!.facts).toContain(SECURITY_COPY.find((c) => c.id === "local")!.desc);
  });
  it.each(ARTICLES)("%s: 5.198 CTA 이름·a href 유지(직접 둘러보기 = /?trial=1, 캡처로 내 비중 보기 = /ratio)", (slug) => {
    const h = renderToStaticMarkup(<GuideShellFor slug={slug} />);
    if (slug === "year-end") expect(h).toMatch(/<a[^>]*href="\/\?trial=1#activity\/netasset"[^>]*>예시로 올해 결산 보기<\/a>/); // 5.237 #507
    else expect(h).toMatch(/<a[^>]*href="\/\?trial=1"[^>]*>직접 둘러보기<\/a>/);
    expect(h).toMatch(/<a[^>]*href="\/ratio"[^>]*>캡처로 내 비중 보기<\/a>/);
  });
});

describe("다른 가이드 목록 접힘(5.200)", () => {
  it.each(GUIDE_SLUGS)("%s: 웰컴 4편 중 다른 편만 보이고 시장 기록 글은 접힘, 링크 10개 모두 SSR", (slug) => {
    const h = renderToStaticMarkup(<GuideShellFor slug={slug} />);
    const list = between(h, 'data-testid="guide-other-list"', 'data-testid="guide-brand"');
    expect(list.match(/data-testid="guide-other-link-/g)).toHaveLength(10);
    const welcome = ["stock-ratio", "net-worth", "year-end", "market-history"].filter((s) => s !== slug);
    const head = list.slice(0, list.indexOf('data-testid="guide-other-more"'));
    expect(head.match(/data-testid="guide-other-link-/g)).toHaveLength(welcome.length);
    welcome.forEach((s) => expect(head).toContain(`href="/guide/${s}"`));
    const more = list.slice(list.indexOf('data-testid="guide-other-more"'));
    expect(more).toMatch(/data-testid="guide-other-more-panel"[^>]*inert=""/);
    expect(plain(more)).toContain(`시장 기록 글 ${10 - welcome.length}편`);
  });
  it("웰컴 링크 줄 4편과 같은 편이 펼쳐 보인다", () => {
    const src = readFileSync(join(__dirname, "../../(main)/_components/layout/onboarding/root-guide-links.tsx"), "utf8");
    const order = JSON.parse(src.match(/const ORDER: GuideSlug\[\] = (\[[^\]]+\])/)![1]) as string[];
    const shell = readFileSync(join(__dirname, "../guide-shell.tsx"), "utf8");
    const welcome = JSON.parse(shell.match(/const WELCOME_GUIDE_SLUGS: GuideSlug\[\] = (\[[^\]]+\])/)![1]) as string[];
    expect([...welcome].sort()).toEqual([...order].sort());
  });
});

describe("market-history 블록 덜기(5.200)", () => {
  const h = renderToStaticMarkup(<GuideShellFor slug="market-history" />);
  it("그림 카드는 보이고, 크게 빠진 때·연도별 수익률은 접힘(SSR 유지), 크게 오른 해·기간 계산·더 깊이 보기는 없다", () => {
    expect(h).toContain('data-testid="invest-sec1"');
    const drops = between(h, 'data-testid="invest-fold-drops"', 'data-testid="invest-fold-grid"');
    expect(drops).toMatch(/data-testid="invest-fold-drops-panel"[^>]*inert=""/);
    expect(plain(drops)).toContain("크게 빠진 4번 — 바닥까지\u2060·\u2060전고점까지");
    expect(drops.match(/data-testid="drop-row"/g)).toHaveLength(4);
    const grid = h.slice(h.indexOf('data-testid="invest-fold-grid"'));
    expect(grid).toMatch(/data-testid="invest-fold-grid-panel"[^>]*inert=""/);
    expect(plain(grid)).toContain("연도별 수익률 격자");
    // ui-review 필수2: 기간 카드가 없는 편은 격자 기간 범례 0, 같은 InvestView를 쓰는 다른 편은 그대로 1
    expect(h).not.toContain('data-testid="yearly-legend-period"');
    expect(renderToStaticMarkup(<GuideShellFor slug="index-returns-by-year" />).match(/data-testid="yearly-legend-period"/g)).toHaveLength(1);
    expect(grid).toContain('data-testid="yearly-grid"');
    for (const id of ["rise-list", "rise-answer", "q-period", "invest-deeper", "pattern-conclusion"]) expect(h, id).not.toContain(`data-testid="${id}"`);
    expect(h).toContain('data-testid="invest-source-button"');
    // qa R-1: 접힘 여백(pt-3)은 잘리는 칸 안쪽 → 닫힘 높이 0
    expect(h).toContain('class="min-h-0 overflow-hidden"><div class="pt-3">');
    expect(h).not.toContain("min-h-0 overflow-hidden pt-3");
  });
  it("description의 '연도별 수익률' 약속은 접힌 격자로 유지된다", () => {
    expect(GUIDES["market-history"].description).toContain("연도별 수익률도 볼 수 있어요");
    expect(h).toContain("연도별 수익률");
  });
});

describe("sitemap(5.200)", () => {
  it("11편 유지, 고친 4편만 lastModified 2026-12-03", () => {
    const m = sitemap();
    const changed = ["stock-ratio", "net-worth", "year-end", "market-history"];
    expect(m.filter((e) => e.url.includes("/guide/"))).toHaveLength(11);
    for (const slug of GUIDE_SLUGS) {
      const e = m.find((x) => x.url.endsWith(`/guide/${slug}`))!;
      const iso = (e.lastModified as Date).toISOString().slice(0, 10);
      if (slug === "net-worth" || slug === "year-end") expect(iso, slug).toBe("2026-12-05"); // 5.230 #485 화면 일치 수정
      else if (changed.includes(slug)) expect(iso, slug).toBe("2026-12-03");
      else expect(iso, slug).not.toBe("2026-12-03");
    }
  });
});

describe("가이드 문장 ↔ 앱 화면 라벨(5.230 #485)", () => {
  const all = (slug: GuideSlug) => JSON.stringify(GUIDES[slug]);
  it("결산 화면 버튼명은 앱 화면과 같다", () => {
    const view = readFileSync(join(process.cwd(), "src/app/(main)/_components/views/activity/settlement-view.tsx"), "utf8");
    expect(view).toContain("매월 결산일을 캘린더에 추가");
    expect(all("net-worth")).toContain("'매월 결산일을 캘린더에 추가'");
    expect(all("net-worth")).not.toContain("캘린더에 매월 결산일 추가");
  });
  it("불어난 돈 설명에 배당 입금이 포함된다", () => {
    expect(all("year-end")).toContain("시세 변동·평가 갱신·환율 효과·배당 입금");
  });
});
