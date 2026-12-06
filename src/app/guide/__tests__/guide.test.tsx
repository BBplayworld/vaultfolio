import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { APP_CONFIG, OG_IMAGE, WEB_APPLICATION_JSON_LD } from "@/config/app";
import { RATIO_PREVIEW_UPLOAD_NOTICE, SECURITY_COPY } from "@/config/security-copy";
import sitemap from "@/app/sitemap";
import { allowedUtmQuery } from "@/lib/analytics/utm-allow";
import { featureTitleOf, screenPath, trackScreen, trackThenNavigate, __resetGaStateForTest } from "@/lib/analytics/ga";

vi.mock("@/components/logo", () => ({ Logo: () => null })); // next/font 의존 제거(node 환경)

import { GUIDES, GUIDE_RELATED, GUIDE_SLUGS, GUIDE_BRAND_LINE } from "../guide-copy";
import { decadeCounts, GUIDE_TABLE_DISCLAIMER as GUIDE_TABLE_DISCLAIMER_TEXT } from "../_components/decade-table";
import { YEAR_SETTLE_COPY } from "@/lib/report/year-settlement";
import { CARD_UNTIL_DAY, FIRST_RECORD_MIN_DAYS } from "@/lib/report/settlement";
import { GuideShell, guideMetadata } from "../guide-shell";
import { buildIndexView } from "@/lib/invest/calc";
import { marketHistory } from "@/lib/invest/market-history";
import { hikeYearRows, kospiDropYears, recessionYearRows, recoveryRows } from "@/lib/invest/guide-tables";
import { APPROX_LINE, periodResult } from "@/lib/invest/period";
import { monthlyBuyingRows, spreadYearRows } from "@/lib/invest/guide-tables";
import { monthsLabel, spreadNegMonths } from "@/lib/invest/pattern";
import { criterionRows } from "@/lib/invest/three";
import { CALC_DIV, CALC_FOOT, CALC_PAST, TERMS, fmtPct } from "@/lib/invest/text";

// 가이드(#77) 정적 규칙 — node 환경, 서버 렌더 마크업·문구 상수·메타 대상
const WWW = "https://www.secretasset.xyz";
// 본문이 글 3편(단계·fact 구조)인 가이드. market-history(#263)는 본문이 투자 탭 컴포넌트라 따로 검사한다
const ARTICLE_SLUGS = GUIDE_SLUGS.filter((s) => !["market-history", "index-returns-by-year", "rate-hike-years", "recession-years", "recovery-years", "kospi-by-year", "monthly-buying", "yield-spread-years"].includes(s));
const FORBIDDEN = /[0-9]\s*(원|만|억|%)|줄이세요|늘리세요|리밸런싱|사세요|파세요|추천|절대|완벽|원천|서버로 아무것도|세금|엑셀|시트|노션|절세/;

describe("정본 호스트", () => {
  it("siteUrl 기본값은 www로 시작한다", () => {
    expect(APP_CONFIG.siteUrl.startsWith("https://www.")).toBe(true);
  });
  it("PWA 안내 그림 DOMAIN은 리터럴 secretasset.xyz", () => {
    const src = readFileSync(join(__dirname, "../../(main)/_components/pwa/pwa-guide-illustrations.tsx"), "utf8");
    expect(src).toContain('const DOMAIN = "secretasset.xyz";');
  });
});

describe("sitemap", () => {
  const a = sitemap();
  it("13건(가이드 11편), 모두 www 접두(시장 가이드 8편 포함)", () => {
    expect(a.map((e) => e.url)).toEqual([WWW, `${WWW}/ratio`, `${WWW}/guide/stock-ratio`, `${WWW}/guide/net-worth`, `${WWW}/guide/year-end`, `${WWW}/guide/market-history`, `${WWW}/guide/index-returns-by-year`, `${WWW}/guide/rate-hike-years`, `${WWW}/guide/recession-years`, `${WWW}/guide/recovery-years`, `${WWW}/guide/kospi-by-year`, `${WWW}/guide/monthly-buying`, `${WWW}/guide/yield-spread-years`]);
    expect(a.map((e) => e.priority)).toEqual([1, 0.8, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6]);
  });
  it("lastModified는 호출마다 같은 고정 날짜", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2030-01-01"));
    const b = sitemap();
    vi.useRealTimers();
    expect(b.map((e) => e.lastModified)).toEqual(a.map((e) => e.lastModified));
    expect(String(a[0].lastModified instanceof Date ? a[0].lastModified.toISOString() : "")).toContain("2026-11-21");
    expect(String(a[5].lastModified instanceof Date ? a[5].lastModified.toISOString() : "")).toContain("2026-12-03"); // 5.200 #416 간소화
    expect(String(a[6].lastModified instanceof Date ? a[6].lastModified.toISOString() : "")).toContain("2026-11-22"); // 손대지 않은 시장 가이드는 그대로
  });
});

describe("metadata", () => {
  it.each(GUIDE_SLUGS)("%s: canonical·og.url·images 재선언", (slug) => {
    const m = guideMetadata(slug);
    const url = `${APP_CONFIG.siteUrl}/guide/${slug}`;
    expect(m.alternates?.canonical).toBe(url);
    expect((m.openGraph as { url: string }).url).toBe(url);
    expect((m.openGraph as { images: unknown[] }).images).toHaveLength(1);
    expect((m.twitter as { images: string[] }).images).toEqual([OG_IMAGE.url]);
    expect(m.title).toBe(`${GUIDES[slug].title} — ${APP_CONFIG.name}`);
  });
  it("page.tsx는 guideMetadata를 export한다", () => {
    for (const slug of GUIDE_SLUGS) {
      const src = readFileSync(join(__dirname, "..", slug, "page.tsx"), "utf8");
      expect(src).toContain(`export const metadata = guideMetadata("${slug}")`);
    }
  });
});

describe("JS 없는 본문", () => {
  it.each(ARTICLE_SLUGS)("%s: h1·h2·행동 링크·브랜드 문장이 HTML에 있다", (slug) => {
    const doc = GUIDES[slug];
    const html = renderToStaticMarkup(<GuideShell slug={slug} />);
    expect(html.match(/<h1/g)).toHaveLength(1);
    // 5.200 #416: h2 = 이 글의 핵심·시크릿에셋으로 하면·자세히 보기·다른 가이드, 단계 제목은 접힘 안 h3(+ 접힌 fact 제목 h3 1개)
    expect(html.match(/<h2/g)).toHaveLength(4);
    expect(html.match(/<h3/g)).toHaveLength(doc.steps.length + 1);
    expect(html).toContain('href="/ratio"');
    expect(html).toContain(slug === "year-end" ? 'href="/?trial=1#activity/netasset"' : 'href="/?trial=1"'); // 5.237 #507
    expect(html).toContain(GUIDE_BRAND_LINE);
    const others = GUIDE_SLUGS.filter((x) => x !== slug);
    expect(html.match(/data-testid="guide-other-link-/g)).toHaveLength(GUIDE_SLUGS.length - 1);
    others.forEach((o) => expect(html).toContain(`data-testid="guide-other-link-${o}"`));
    expect(html.indexOf(`guide-other-link-${others[0]}`)).toBeLessThan(html.indexOf(`guide-other-link-${others[1]}`));
    for (const id of ["guide-page", "guide-title", "guide-summary", "guide-key", "guide-key-line-3", "guide-note", "guide-steps", "guide-step-1", "guide-fact-box", "guide-cta-primary", "guide-cta-secondary", "guide-detail", "guide-detail-facts", "guide-other-list", "guide-brand"]) {
      expect(html).toContain(`data-testid="${id}"`);
    }
    expect(html).toContain('aria-labelledby="guide-other-title"');
    expect(html).not.toMatch(/utm_/);
  });
});

describe("market-history 가이드(#263)", () => {
  const doc = GUIDES["market-history"];
  const html = renderToStaticMarkup(<GuideShell slug="market-history" />);
  it("SEO 제목·설명(spec 9절)과 h1 1개, 내 자산 정리 CTA·다른 가이드", () => {
    expect(doc.title).toBe("S&P 500·나스닥100·코스피, 크게 빠진 때와 금리 한 장으로 보기");
    expect(guideMetadata("market-history").title).toBe(`${doc.title} — ${APP_CONFIG.name}`);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain("내 자산도 정리해 보기");
    expect(html).toContain('data-testid="guide-cta-primary"');
    expect(html).toContain(GUIDE_BRAND_LINE);
    expect(html.match(/data-testid="guide-other-link-/g)).toHaveLength(GUIDE_SLUGS.length - 1);
  });
  it("설명의 숫자(시작 연도·건수)는 투자 데이터에서 파생한 값과 같다", () => {
    const v = buildIndexView(marketHistory, "spx");
    expect(doc.description).toContain(`${v.start + 1}년 이후 S&P 500이 연말 기준 15% 넘게 빠진 ${v.eps.length}번을`);
    expect(doc.description).toBe(`${v.start + 1}년 이후 S&P 500이 연말 기준 15% 넘게 빠진 ${v.eps.length}번을 기준금리, 미국 경기침체, 같은 시기 사건과 한 장에 모았어요. 바닥까지·전고점까지 걸린 기간과 연도별 수익률도 볼 수 있어요.`);
  });
  it("SSR: 머리 3줄·목록 행은 있고 지수 수준값·연도별 표·다운로드·CSV 링크는 없다(AC34)", () => {
    expect(html).toContain("1961년 이후 연말 기준 15% 넘게 빠진 때는 4번이었어요");
    expect(html.match(/data-testid="drop-row"/g)).toHaveLength(4);
    expect(html).not.toContain('data-testid="yearly-table"');
    // 5.200 #416: 더 깊이 보기(하락 전 12개월)는 market-history에서 빼고 같은 InvestView를 쓰는 다른 편에 그대로 남는다
    expect(html).not.toContain("pattern-conclusion");
    const hIR = renderToStaticMarkup(<GuideShell slug="index-returns-by-year" />);
    expect(hIR).toContain("pattern-conclusion");
    expect(hIR).toContain("크게 빠지기 전 12개월에 연준 금리가 올라간 때는 자료가 있는 3번 중 1번이었어요.");
    for (const level of ["6,846", "6846", "5,882", "903"]) expect(html).not.toContain(level);
    expect(html).not.toMatch(/\.csv|download|datasets\//i);
  });
  it("기본 지수 S&P 500 고정(내 자산 판정 0): 가이드 소스에 자산 컨텍스트 import 0", () => {
    const src = readFileSync(join(__dirname, "../_components/market-history-article.tsx"), "utf8");
    expect(src).toContain('defaultIndex={doc.slug === "kospi-by-year" ? "kospi" : "spx"}'); // 5.141: G3만 코스피, 나머지 5편 S&P 500 고정
    expect(src).not.toMatch(/asset-data-context|useAssetData/);
  });
  it("가이드 문구에 금지어(투자 탭 R1~R11) 0", () => {
    const t = [doc.title, doc.description, doc.h1, doc.summary, doc.primary.label, doc.secondary.label, doc.linkLabel].join("\n");
    const tt = t.replace("연도별 수익률", ""); // meta description 1회 허용(CEO R4.1)
    for (const w of ["때문", "덕분", "로 인해", "영향으로", "촉발", "여파", "역전", "신호", "예고", "기회", "타이밍", "유리", "추천", "수익", "로그", "지금 사면", "전조", "조심", "경고", "과열", "붐", "기대", "연착륙", "반등"]) expect(tt).not.toContain(w);
  });
  it("공개 데이터셋 링크는 없고 앱 본문 번들 격리: guide-copy는 투자 데이터를 import하지 않는다", () => {
    const src = readFileSync(join(__dirname, "../guide-copy.ts"), "utf8");
    expect(src).not.toMatch(/from\s+["'][^"']*invest/);
  });
});

describe("index-returns-by-year 가이드(5.138)", () => {
  const doc = GUIDES["index-returns-by-year"];
  const html = renderToStaticMarkup(<GuideShell slug="index-returns-by-year" />);
  const mh = GUIDES["market-history"];
  it("SEO·canonical·h1 1개·고유 표 1개(연대 × 3지수, 오른 해/전체 해)", () => {
    expect(guideMetadata("index-returns-by-year").alternates?.canonical).toBe(`${WWW}/guide/index-returns-by-year`);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html.match(/data-testid="guide-unique-table"/g)).toHaveLength(1);
    expect(html).toContain('<th scope="row"');
    expect(html).toContain("<caption");
    expect(html).toContain("내 자산도 정리해 보기");
  });
  it("표 값: 연대별 오른 해 수가 투자 데이터에서 파생된다(S&P 1961~69, 나스닥 60·70년대 `—`)", () => {
    const rows = decadeCounts();
    const v = buildIndexView(marketHistory, "spx");
    const d60 = rows.find((r) => r.decade === 1960)!.cells[0]!;
    let up = 0; for (let y = 1961; y <= 1969; y++) if ((v.ret[y - v.start] as number) > 0) up++;
    expect(d60).toEqual({ up, n: 9 });
    expect(rows.find((r) => r.decade === 1960)!.cells[1]).toBeNull();
    expect(rows.at(-1)!.cells[0]!.n).toBe(6);
  });
  it("SSR에 지수 수준값 0, 요약·제목이 market-history와 겹치지 않고 금지어 0", () => {
    for (const level of ["6,846", "6846", "5,882"]) expect(html).not.toContain(level);
    expect(doc.summary).not.toBe(mh.summary);
    expect(doc.title).not.toBe(mh.title);
    const sentences = (t: string) => t.split(/[.]/).map((x) => x.trim()).filter((x) => x.length > 8);
    const mhs = new Set(sentences(mh.summary));
    for (const x of sentences(doc.summary)) expect(mhs.has(x), x).toBe(false);
    const t = [doc.summary, doc.primary.label, doc.linkLabel].join("\n");
    for (const w of ["때문", "덕분", "추천", "수익", "과열", "기대", "반등", "신호", "기회"]) expect(t).not.toContain(w);
  });
  it("첫 화면 가이드 링크는 4개 그대로(새 편은 루트 링크 줄에 없다)", () => {
    const src = readFileSync(join(__dirname, "../../(main)/_components/layout/onboarding/root-guide-links.tsx"), "utf8");
    expect(src).toContain('const ORDER: GuideSlug[] = ["year-end", "net-worth", "stock-ratio", "market-history"];');
  });
});

describe("문구 규칙", () => {
  const local = SECURITY_COPY.find((c) => c.id === "local")!.desc;
  const text = (slug: (typeof GUIDE_SLUGS)[number]) => {
    const d = GUIDES[slug];
    return [d.title, d.description, d.h1, d.summary, ...(d.brief ? [...d.brief.keyLines, d.brief.note] : []), ...d.steps.flatMap((s) => [s.title, s.body, s.inlineLink?.label ?? ""]), ...d.facts, d.primary.label, d.secondary.label].join("\n");
  };
  // 5.200 #416(대표 지시 12-03): 분량 규칙 = 보이는 본문 450자 이하 + 전체(접힘 포함) 800~1,500자 유지
  it.each(ARTICLE_SLUGS)("%s: 금지어 0·보이는 본문 450자 이하·전체 800~1,500자", (slug) => {
    const d = GUIDES[slug];
    expect(text(slug)).not.toMatch(FORBIDDEN);
    const b = d.brief!;
    const visible = [d.summary, ...b.keyLines, b.note, ...b.facts].join("").length;
    expect(visible).toBeLessThanOrEqual(450);
    const body = [d.summary, ...b.keyLines, b.note, ...d.steps.flatMap((s) => [s.title, s.body]), ...d.facts].join("").length;
    expect(body).toBeGreaterThanOrEqual(800);
    expect(body).toBeLessThanOrEqual(1500);
  });
  it("보안 문장은 security-copy 원문과 일치", () => {
    expect(GUIDES["stock-ratio"].facts).toContain(RATIO_PREVIEW_UPLOAD_NOTICE);
    for (const slug of ARTICLE_SLUGS) expect(GUIDES[slug].facts).toContain(local);
    expect(local).toBe("자산 데이터는 동기화를 켜지 않는 한 이 기기의 브라우저에만 저장돼요.");
  });
  it("year-end: 앱 상수와 같은 글자·fact 순서·보안 문장", () => {
    const f = GUIDES["year-end"].facts;
    expect(f).toHaveLength(7);
    expect(f[1]).toContain(YEAR_SETTLE_COPY.periodSub);
    expect(f[2]).toContain(YEAR_SETTLE_COPY.loanHint);
    expect(f[3]).toContain(YEAR_SETTLE_COPY.help);
    expect(f[4]).toContain(`${FIRST_RECORD_MIN_DAYS}일`);
    expect(f[5]).toContain(`1월 ${CARD_UNTIL_DAY}일`);
    expect(f.at(-1)).toBe(local);
    expect(FIRST_RECORD_MIN_DAYS).toBe(7);
    expect(CARD_UNTIL_DAY).toBe(10);
    // 앱 cause label 원문 대조(asset-report 값 import 없이 소스 문자열로)
    const src = readFileSync(join(__dirname, "../../../lib/report/asset-report.ts"), "utf8");
    expect(src).toContain('label: "기록 안 된 변화"');
    expect(f[3]).toContain("'기록 안 된 변화'");
    expect(f[0]).toContain("성과 > 자산 변화");
    expect(src.includes("바로 나눠")).toBe(false);
  });
  it("year-end: 빠져나간 돈은 fact F3에서만, 약속 문장 0, net-worth와 같은 문장 0", () => {
    const d = GUIDES["year-end"];
    expect(text("year-end").split(YEAR_SETTLE_COPY.loan).length - 1).toBe(1);
    expect(d.facts[2]).toContain(YEAR_SETTLE_COPY.loan);
    expect(text("year-end")).toContain("출금이 더 많은 해에는 '꺼낸 돈'으로 보여요");
    expect(text("year-end")).not.toMatch(/바로 나눠/);
    const sentences = (slug: (typeof GUIDE_SLUGS)[number]) =>
      text(slug).split(/[.\n]/).map((x) => x.trim()).filter((x) => x.length > 8);
    const nw = new Set(sentences("net-worth"));
    for (const x of sentences("year-end")) if (x !== local.replace(/\.$/, "") && x !== GUIDES["net-worth"].title && x !== GUIDES["year-end"].primary.label && x !== GUIDES["year-end"].secondary.label) expect(nw.has(x), x).toBe(false);
    expect(d.steps[1].inlineLink).toEqual({ label: "월말 순자산 정리하는 법", href: "/guide/net-worth" });
  });
  it("linkLabel 4종·GUIDE_SLUGS 순서", () => {
    expect(GUIDE_SLUGS).toEqual(["stock-ratio", "net-worth", "year-end", "market-history", "index-returns-by-year", "rate-hike-years", "recession-years", "recovery-years", "kospi-by-year", "monthly-buying", "yield-spread-years"]);
    expect(GUIDES["index-returns-by-year"].linkLabel).toBe("해마다 오르내린 %, 한 격자로 보기");
    expect(GUIDES["market-history"].linkLabel).toBe("크게 빠진 때와 금리, 한 장으로 보기");
    expect(GUIDES["year-end"].linkLabel).toBe("올해 자산 결산");
    expect(GUIDES["net-worth"].linkLabel).toBe("월말 순자산 정리");
    expect(GUIDES["stock-ratio"].linkLabel).toBe("주식 비중 한 번에 보기");
  });
  it("본문 중간 행동 링크는 편당 최대 1곳", () => {
    for (const slug of GUIDE_SLUGS) expect(GUIDES[slug].steps.filter((s) => s.inlineLink).length).toBeLessThanOrEqual(1);
  });
});

describe("GA·UTM", () => {
  const gtag = vi.fn();
  beforeEach(() => {
    gtag.mockReset();
    (globalThis as unknown as { window: unknown }).window = { gtag, location: { origin: WWW, pathname: "/guide/stock-ratio", search: "?utm_source=threads&utm_campaign=guide_v1" } };
    __resetGaStateForTest();
  });
  afterEach(() => {
    delete (globalThis as unknown as { window?: unknown }).window;
  });

  it("화면 제목 2종", () => {
    expect(featureTitleOf("page_view", {}, "guide:stock-ratio")).toBe("가이드·주식 비중");
    expect(featureTitleOf("page_view", {}, "guide:net-worth")).toBe("가이드·순자산 정리");
    expect(screenPath("guide:net-worth")).toBe("/v/guide/net-worth");
  });
  it("trackScreen: page_title·UTM 귀속", () => {
    trackScreen("guide:stock-ratio");
    const payload = gtag.mock.calls.at(-1)![2];
    expect(payload.page_title).toBe("가이드·주식 비중");
    expect(payload.page_location).toBe(`${WWW}/v/guide/stock-ratio?utm_source=threads&utm_campaign=guide_v1`);
  });
  it("year-end 화면 제목·guide_open 제목", () => {
    expect(featureTitleOf("page_view", {}, "guide:year-end")).toBe("가이드·올해 결산");
    expect(screenPath("guide:year-end")).toBe("/v/guide/year-end");
    expect(featureTitleOf("feature_use", { category: "guide_open" }, "home")).toBe("웰컴·가이드 열기");
  });
  it("체험 이동: feature_use demo(4.88 title 가이드·체험), 가상 경로 /v/guide/<slug>", () => {
    trackScreen("guide:net-worth");
    const nav = vi.fn();
    trackThenNavigate("feature_use", { category: "demo" }, "/?trial=1", nav);
    const [, name, payload] = gtag.mock.calls.at(-1)!;
    expect(name).toBe("feature_use");
    expect(payload.page_title).toBe("가이드·체험");
    expect(payload.page_location).toContain("/v/guide/net-worth");
  });
  it("UTM 허용 경로", () => {
    const s = "?utm_source=a&evil=1";
    expect(allowedUtmQuery("/guide/stock-ratio", s)).toBe("?utm_source=a");
    expect(allowedUtmQuery("/guide/net-worth/", s)).toBe("?utm_source=a");
    for (const p of ["/guide", "/guide/", "/guide/a/b", "/", "/guide/A"]) expect(allowedUtmQuery(p, s)).toBe("");
  });
});

describe("JSON-LD", () => {
  it("직렬화 가능한 WebApplication, 가격·금액 없음", () => {
    const o = JSON.parse(JSON.stringify(WEB_APPLICATION_JSON_LD));
    expect(o["@type"]).toBe("WebApplication");
    expect(o.url).toBe(APP_CONFIG.siteUrl);
    expect(o.description).toBe(APP_CONFIG.meta.description);
    expect(o).not.toHaveProperty("offers");
  });
  it("layout head에 ld+json 1개", () => {
    const src = readFileSync(join(__dirname, "../../layout.tsx"), "utf8");
    expect(src.match(/application\/ld\+json/g)).toHaveLength(1);
  });
});

describe("rate-hike-years·recession-years 가이드(5.139)", () => {
  const RH = GUIDES["rate-hike-years"], RC = GUIDES["recession-years"];
  const hRH = renderToStaticMarkup(<GuideShell slug="rate-hike-years" />);
  const hRC = renderToStaticMarkup(<GuideShell slug="recession-years" />);
  const hMH = renderToStaticMarkup(<GuideShell slug="market-history" />);
  const hIR = renderToStaticMarkup(<GuideShell slug="index-returns-by-year" />);
  const { rows: rhRows, phases } = hikeYearRows(marketHistory);
  const { rows: rcRows, spxUpInRecession } = recessionYearRows(marketHistory);
  it("canonical·h1 1개·고유 표 1개(th scope·caption)·고지(CC BY-SA·상표·제휴 아님·투자 권유 아님)", () => {
    for (const [slug, h] of [["rate-hike-years", hRH], ["recession-years", hRC]] as const) {
      expect(guideMetadata(slug).alternates?.canonical).toBe(`${WWW}/guide/${slug}`);
      expect(h.match(/<h1/g)).toHaveLength(1);
      expect(h.match(/data-testid="guide-unique-table"/g)).toHaveLength(1);
      expect(h).toContain('<th scope="row"');
      expect(h).toContain("<caption");
      for (const w of ["CC BY-SA 4.0", "상표", "제휴 관계가 아니에요", "투자 권유가 아니에요"]) expect(h, w).toContain(w);
    }
  });
  it("2편: 정의 문장이 요약 첫 문장, 국면 6개·걸친 해 14개·9/14가 데이터와 같고 두 행의 해 수 합 = 전체 해 수", () => {
    expect(RH.summary.startsWith("인상 국면이 걸친 해는")).toBe(true);
    expect(phases.map((p) => `${p.from}~${p.to}`)).toEqual(["1994-02~1995-02", "1997-03~1997-03", "1999-06~2000-05", "2004-06~2006-06", "2015-12~2018-12", "2022-03~2023-07"]);
    expect(rhRows[0].years).toHaveLength(14);
    expect(rhRows[0].years.length + rhRows[1].years.length).toBe(marketHistory.last - 1990 + 1);
    expect(new Set([...rhRows[0].years, ...rhRows[1].years]).size).toBe(marketHistory.last - 1990 + 1);
    expect(rhRows[0].cells.map((c) => `${c!.up}/${c!.n}`)).toEqual(["9/14", "11/14", "9/14"]);
    expect(rhRows[1].cells.map((c) => `${c!.up}/${c!.n}`)).toEqual(["17/22", "18/22", "14/22"]);
    expect(RH.summary).toContain("6번, 걸친 해는 14개였고 S&P 500과 코스피는 그중 9개 해");
    expect(hRH).toContain("9/14");
    expect(hRH.slice(hRH.indexOf("<table"), hRH.indexOf("</table>"))).not.toContain("%");
  });
  it("3편: 침체 중 오른 해 표기(8개 연도)·요약 숫자(14개·6내림·8오름·2008 −38.5%)가 데이터와 같다", () => {
    expect(spxUpInRecession).toEqual([1961, 1970, 1975, 1980, 1982, 1991, 2009, 2020]);
    expect(hRC).toContain("침체 달이 있던 해 중 S&amp;P 500이 오른 해: 1961·1970·1975·1980·1982·1991·2009·2020년");
    expect(rcRows[0].years).toHaveLength(14);
    expect(rcRows[0].cells.map((c) => `${c!.up}/${c!.n}`)).toEqual(["8/14", "3/6", "3/7"]);
    expect(rcRows[1].cells.map((c) => `${c!.up}/${c!.n}`)).toEqual(["40/51", "30/34", "26/37"]);
    const v = buildIndexView(marketHistory, "spx");
    const worst = rcRows[0].years.reduce((b, y) => ((v.ret[y - v.start] as number) < (v.ret[b - v.start] as number) ? y : b));
    expect(worst).toBe(2008);
    expect(RC.summary).toContain("2008년(−38.5%)");
    expect(RC.summary).toContain("14개였고, S&P 500은 그중 6개 해에 내렸고 8개 해에는 올랐어요");
  });
  it("SSR에 지수 수준값 0, 1편·market-history와 문장 겹침 0, 금지어·인과·예측 0", () => {
    for (const h of [hRH, hRC]) for (const level of ["6,846", "6846", "5,882"]) expect(h).not.toContain(level);
    const sentences = (t: string) => t.split(/[.]/).map((x) => x.trim()).filter((x) => x.length > 8);
    const others = new Set([...sentences(GUIDES["market-history"].summary), ...sentences(GUIDES["index-returns-by-year"].summary), ...sentences(RC.summary)]);
    for (const x of sentences(RH.summary)) expect(others.has(x), x).toBe(false);
    for (const d of [RH, RC]) {
      const t = [d.title, d.summary, d.description, d.primary.label, d.linkLabel].join("\n");
      for (const w of ["때문", "덕분", "추천", "수익", "과열", "기대", "반등", "신호", "기회", "영향", "역전", "해서", "→"]) expect(t, w).not.toContain(w);
    }
  });
  it("market-history 편 '관련 글' 줄은 네 편으로 링크(5.200: 기간 계산·연도별 표 편 추가), 첫 화면 가이드 링크는 4개 그대로", () => {
    expect(hMH).toContain('href="/guide/rate-hike-years"');
    expect(hMH).toContain('href="/guide/recession-years"');
    expect(hMH).toContain('href="/guide/monthly-buying"');
    expect(hMH).toContain('href="/guide/index-returns-by-year"');
    expect(hIR).toContain('data-testid="guide-related"');
    const src = readFileSync(join(__dirname, "../../(main)/_components/layout/onboarding/root-guide-links.tsx"), "utf8");
    expect(src).toContain('const ORDER: GuideSlug[] = ["year-end", "net-worth", "stock-ratio", "market-history"];');
    expect(GUIDES["rate-hike-years"].linkLabel).toBe("금리 인상기의 지수");
    expect(GUIDES["recession-years"].linkLabel).toBe("경기침체 때의 지수");
  });
});

describe("recovery-years·kospi-by-year 가이드(5.141 #274)", () => {
  const G1 = GUIDES["recovery-years"], G3 = GUIDES["kospi-by-year"];
  const h1 = renderToStaticMarkup(<GuideShell slug="recovery-years" />);
  const h3 = renderToStaticMarkup(<GuideShell slug="kospi-by-year" />);
  const rec = recoveryRows(marketHistory), kd = kospiDropYears(marketHistory);
  it("메타·h1 1개·고유 표 1개·고지(CC BY-SA·상표·제휴 아님·권유 아님)·정의 줄", () => {
    for (const [slug, h] of [["recovery-years", h1], ["kospi-by-year", h3]] as const) {
      expect(guideMetadata(slug).alternates?.canonical).toBe(`${WWW}/guide/${slug}`);
      expect(h.match(/<h1/g)).toHaveLength(1);
      expect(h.match(/data-testid="guide-unique-table"/g)).toHaveLength(1);
      expect(h).toContain("<caption");
      expect(h).toContain('data-testid="guide-definition"');
      for (const w of ["CC BY-SA 4.0", "상표", "제휴 관계가 아니에요", "투자 권유가 아니에요"]) expect(h, w).toContain(w);
    }
    expect(G1.title).toBe(G1.h1);
    expect(G3.title).toBe(G3.h1);
    expect(h1).toContain("연말 기준 고점 대비 15% 넘게 빠진 때예요. 연말만 재서 장중 저점보다 얕게 나와요.");
    expect(h3).toContain("−15% 이하 해는 그해 연말 값이 전해 연말보다 15% 이상 내린 해예요. 같은 시기에 있었다는 기록이고, 무엇이 원인인지는 말하지 않아요.");
  });
  it("G1 요약 숫자 = 데이터: 13번, S&P 4번 2~14년·나스닥 3번 2~15년·코스피 6번 3~6년, description 13번", () => {
    expect(rec).toHaveLength(13);
    const span = (k: string) => { const r = rec.filter((x) => x.index === k).map((x) => x.toPrev as number); return `${r.length}번 ${Math.min(...r)}~${Math.max(...r)}년`; };
    expect(G1.summary).toContain(`S&P 500은 ${span("spx")}, 나스닥100은 ${span("ndx")}, 코스피는 ${span("kospi")}이 걸렸어요`);
    expect(G1.summary).toContain("세 지수 13번 모두");
    expect(G1.description).toContain("15% 넘게 빠진 13번을");
    expect(rec.every((x) => x.toPrev != null)).toBe(true);
  });
  const tbl = (h: string) => h.slice(h.indexOf('data-testid="guide-unique-table"'), h.indexOf("</table>", h.indexOf('data-testid="guide-unique-table"')));
  it("G1 표: 13행 + 지수 그룹 행 3개(rowgroup)·4열, 진행 중은 `아직이에요`, 지수 수준값 0", () => {
    expect(tbl(h1).match(/<th scope="rowgroup"/g)).toHaveLength(3);
    expect(tbl(h1).match(/<th scope="row"/g)).toHaveLength(13);
    expect(tbl(h1).match(/<th scope="col"/g)).toHaveLength(4);
    expect(h1).toContain("1973~74년 하락");
    expect(h1).toContain("−73.5%");
    for (const level of ["6,846", "6846", "5,882", "903"]) expect(h1).not.toContain(level);
  });
  it("G3 요약 숫자 = 데이터: 1982년 이후 44해 중 29해·−15% 이하 7해·2000년 −50.9%", () => {
    expect(kd.from).toBe(1982);
    expect(G3.summary).toContain(`${kd.from}년 이후 코스피는 ${kd.n}해 중 ${kd.up}해에`);
    expect(G3.summary).toContain(`−15% 이하로 내린 해는 ${kd.rows.length}해였어요`);
    expect(G3.summary).toContain(`가장 크게 내린 해는 ${kd.worst.y}년 ${fmtPct(kd.worst.ret)}였어요`);
    expect(G3.description).toContain(`${kd.from}년 이후`);
    expect(G3.description).toContain(`−15% 이하로 내린 ${kd.rows.length}해`);
    expect(kd.rows.map((r) => r.y)).toEqual([1990, 1996, 1997, 2000, 2008, 2018, 2022]);
  });
  it("G3 표: 7행, 같은 해 이슈는 최대 2건 + `외 n건`, 기본 지수 코스피", () => {
    expect(tbl(h3).match(/<th scope="row"/g)).toHaveLength(7);
    expect(tbl(h3)).toContain("외 1건");
    expect(kd.rows.every((r) => r.issues.length > 0)).toBe(true);
    const src = readFileSync(join(__dirname, "../_components/market-history-article.tsx"), "utf8");
    expect(src).toContain('doc.slug === "kospi-by-year" ? "kospi" : "spx"');
    expect(h3).toContain('data-variant="guide"');
    expect(h3).toContain("1982년 이후 연말 기준 15% 넘게 빠진 때는 6번이었어요");
  });
  it("관련 글 줄: 8편 모두 있고 링크 대상이 spec 대응표와 같으며 모든 편이 다른 편에서 1번 이상 링크된다", () => {
    const expected: Record<string, string[]> = {
      "market-history": ["rate-hike-years", "recession-years", "monthly-buying", "index-returns-by-year"],
      "index-returns-by-year": ["kospi-by-year", "market-history"],
      "rate-hike-years": ["recession-years", "market-history", "yield-spread-years"],
      "recession-years": ["recovery-years", "rate-hike-years"],
      "recovery-years": ["market-history", "monthly-buying"],
      "kospi-by-year": ["index-returns-by-year", "recovery-years"],
      "monthly-buying": ["index-returns-by-year", "recovery-years"],
      "yield-spread-years": ["rate-hike-years", "index-returns-by-year"],
    };
    expect(GUIDE_RELATED).toEqual(expected);
    const incoming = new Map<string, number>();
    for (const [slug, rel] of Object.entries(expected)) {
      const h = renderToStaticMarkup(<GuideShell slug={slug as never} />);
      expect(h.match(/data-testid="guide-related"/g)).toHaveLength(1);
      const block = h.slice(h.indexOf('data-testid="guide-related"'));
      const links = [...block.slice(0, block.indexOf("</div></div>")).matchAll(/href="\/guide\/([^"]+)"/g)].map((m) => m[1]);
      expect(links).toEqual(rel);
      expect(block).toContain("관련 글");
      rel.forEach((r) => { expect(r).not.toBe(slug); incoming.set(r, (incoming.get(r) ?? 0) + 1); });
    }
    for (const slug of Object.keys(expected)) expect(incoming.get(slug) ?? 0, slug).toBeGreaterThanOrEqual(1);
    for (const [slug, rel] of Object.entries(expected)) for (const r of rel) expect(GUIDES[r as keyof typeof GUIDES].linkLabel.length, `${slug}→${r}`).toBeGreaterThan(0);
  });
  it("금지 어휘 0(제목·요약·설명·정의·링크 라벨)", () => {
    for (const d of [G1, G3]) {
      const t = [d.title, d.summary, d.description, d.primary.label, d.linkLabel].join("\n") + h1 + h3;
      const body = t.replace(/<[^>]*>/g, " ");
      for (const w of ["상관", "예측", "전망", "신호", "전조", "경고", "앞두고", "기회", "타이밍", "유리", "불리", "추천", "결국", "오래 들고", "때문", "덕분", "로 인해", "영향으로", "여파", "함께", "확률", "비율", "하세요"]) expect(body, w).not.toContain(w);
      expect(body).not.toMatch(/\d+해 중 \d+%/);
    }
    expect(G1.linkLabel).toBe("크게 빠진 뒤 전고점까지 걸린 해");
    expect(G3.linkLabel).toBe("코스피 연도별 수익률과 크게 빠진 해");
  });
  it("GA 화면 제목·첫 화면 가이드 링크 4개 그대로", () => {
    expect(featureTitleOf("page_view", {}, "guide:recovery-years")).toBe("가이드·회복 기간");
    expect(featureTitleOf("page_view", {}, "guide:kospi-by-year")).toBe("가이드·코스피");
    expect(screenPath("guide:recovery-years")).toBe("/v/guide/recovery-years");
  });
});

describe("monthly-buying 가이드(5.142 #279)", () => {
  const G2 = GUIDES["monthly-buying"];
  const html = renderToStaticMarkup(<GuideShell slug="monthly-buying" />);
  const t = html.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
  const { rows, starts, last, holds } = monthlyBuyingRows(marketHistory);
  const spx = buildIndexView(marketHistory, "spx"), ndx = buildIndexView(marketHistory, "ndx");
  it("정적 문자열 = 데이터: 시작 해 5개(≥1985)·마지막 해·각주 평균 기간(연간 갱신 때 이 테스트가 막는다)", () => {
    expect(starts).toEqual([2000, 2005, 2010, 2015, 2020]);
    expect(Math.min(...starts)).toBeGreaterThanOrEqual(Math.max(spx.start, ndx.start));
    expect(last).toBe(2025);
    const s = starts.join("·");
    expect(G2.description).toBe(`S&P 500·나스닥100에 같은 총액을 ${s}년 말에 한 번에 넣은 경우와 매달 나눠 넣은 경우의 ${last}년 말 결과를 한 표에 모았어요. 연말 값으로 어림했고 투자 권유가 아니에요.`);
    expect(G2.summary).toBe(`시작 해 5개(${s}년 말)부터 ${last}년 말까지, 같은 총액을 한 번에 넣은 경우와 매달 나눠 넣은 경우의 넣은 돈 대비 배수를 같은 표에 나란히 놓았어요. 매달 나눠 넣기는 월 값 대신 연말 값의 평균으로 어림했고, 늦게 넣은 돈일수록 짧게 들어가 있었어요. 과거 기록을 모은 글이라 앞날을 말해 주지 않아요.`);
    expect(holds).toEqual(["2.5", "5.0", "7.5", "10.0", "12.5"]);
    expect(t).toContain(`기간 5·10·15·20·25년에 넣은 돈이 들어가 있던 기간은 평균 ${holds.join("·")}년이에요.`);
    expect(G2.title).toBe(G2.h1);
    expect(G2.h1).toBe("S&P 500·나스닥100, 한 번에 넣었을 때와 매달 나눠 넣었을 때 — 시작 연도별 결과");
    expect(G2.linkLabel).toBe("한 번에 넣기와 매달 나눠 넣기, 시작 해별 결과");
  });
  it("표 20칸 = 기간 카드 periodResult 재계산(S&P 2015 3.35/2.01·2000 5.18/4.02, 나스닥 2010 11.38/4.60)", () => {
    expect(rows).toHaveLength(10);
    for (const r of rows) {
      const v = r.index === "spx" ? spx : ndx, p = periodResult(v, r.start, v.last);
      expect(r.lump).toBe(p.lumpMult.toFixed(2));
      expect(r.dca).toBe(p.dcaMult.toFixed(2));
      expect(r.years).toBe(v.last - r.start);
    }
    const get = (i: string, y: number) => rows.find((r) => r.index === i && r.start === y)!;
    expect([get("spx", 2015).lump, get("spx", 2015).dca]).toEqual(["3.35", "2.01"]);
    expect([get("spx", 2000).lump, get("spx", 2000).dca]).toEqual(["5.18", "4.02"]);
    expect([get("ndx", 2010).lump, get("ndx", 2010).dca]).toEqual(["11.38", "4.60"]);
  });
  it("표 구조: 그룹 행 2·행 10·4열, 두 값 열은 같은 굵기·색(강조 0), 값은 배수만, 지수 수준값 0", () => {
    const tb = html.slice(html.indexOf('data-testid="guide-unique-table"'), html.indexOf("</table>", html.indexOf('data-testid="guide-unique-table"')));
    expect(tb.match(/<th scope="rowgroup"/g)).toHaveLength(2);
    expect(tb.match(/<th scope="row"/g)).toHaveLength(10);
    expect(tb.match(/<th scope="col"/g)).toHaveLength(4);
    const cells = [...tb.matchAll(/<td class="([^"]*)">([^<]*)배</g)];
    expect(cells).toHaveLength(20);
    expect(new Set(cells.map((c) => c[1]))).toEqual(new Set(["text-right font-medium text-foreground"]));
    for (const level of ["6,846", "6846", "5,882", "903", "25,000"]) expect(html).not.toContain(level);
  });
  it("정의·각주 4개가 정본과 글자 일치, 표 머리", () => {
    expect(t).toContain(`${TERMS.lumpDca.def} ${APPROX_LINE}.`);
    expect(t).toContain(`넣은 돈 대비 배수는 ${last}년 말 평가액을 넣은 총액으로 나눈 값이에요.`);
    expect(t).toContain(`${CALC_PAST} ${CALC_FOOT} ${CALC_DIV}`);
    expect(html.match(/data-testid="guide-footnotes"[^]*?<\/div>/)![0].match(/<p /g)).toHaveLength(4);
    for (const h of ["시작(연도 말)", "기간", "한 번에 넣기", "매달 나눠 넣기"]) expect(t).toContain(h);
    for (const w of ["CC BY-SA 4.0", "상표", "제휴 관계가 아니에요", "투자 권유가 아니에요"]) expect(t, w).toContain(w);
  });
  it("금지 어휘 0(5.141 목록 + G2 추가: 우열·비교 서술)", () => {
    const body = [G2.title, G2.summary, G2.description, G2.linkLabel, t].join(" ");
    for (const w of ["상관", "예측", "전망", "신호", "전조", "경고", "앞두고", "기회", "타이밍", "유리", "불리", "추천", "결국", "오래 들고", "때문", "덕분", "로 인해", "영향으로", "여파", "함께", "확률", "비율", "하세요", "보다 컸", "보다 많", "앞섰", "나았", "손해", "이득", "효과", "더 좋"]) expect(body, w).not.toContain(w);
  });
  it("관련 글 줄(index-returns-by-year·recovery-years)·모든 편 역링크 ≥1·첫 화면 가이드 링크 4개·SSR 기본 지수 S&P 500", () => {
    expect(GUIDE_RELATED["monthly-buying"]).toEqual(["index-returns-by-year", "recovery-years"]);
    const incoming = new Set(Object.values(GUIDE_RELATED).flat());
    for (const s of ["market-history", "index-returns-by-year", "rate-hike-years", "recession-years", "recovery-years", "kospi-by-year", "monthly-buying", "yield-spread-years"]) expect(incoming.has(s as never), s).toBe(true);
    for (const [s, rel] of Object.entries(GUIDE_RELATED)) expect(rel, s).not.toContain(s as never);
    expect(readFileSync(join(__dirname, "../../(main)/_components/layout/onboarding/root-guide-links.tsx"), "utf8")).toContain('const ORDER: GuideSlug[] = ["year-end", "net-worth", "stock-ratio", "market-history"];');
    expect(featureTitleOf("page_view", {}, "guide:monthly-buying")).toBe("가이드·매달 나눠 넣기");
    expect(html).toContain('data-variant="guide"');
    expect(guideMetadata("monthly-buying").alternates?.canonical).toBe(`${WWW}/guide/monthly-buying`);
  });
});

describe("yield-spread-years 가이드(5.143 #282, G4)", () => {
  const G4 = GUIDES["yield-spread-years"];
  const html = renderToStaticMarkup(<GuideShell slug="yield-spread-years" />);
  const t = html.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
  const r = spreadYearRows(marketHistory);
  const spx = buildIndexView(marketHistory, "spx");
  it("정적 문자열 = 데이터(범위·해 수·오른 해 수, 연간 갱신 때 이 테스트가 막는다)", () => {
    const { from, last, has: h, none: o } = r;
    expect([from, last]).toEqual([1976, 2025]);
    expect([h.n, h.up, h.nNext, h.upNext]).toEqual([14, 10, 14, 10]);
    expect([o.n, o.up, o.nNext, o.upNext]).toEqual([36, 28, 35, 27]);
    expect(G4.description).toBe(`${from}~${last}년 중 장단기 금리차(10년−2년)가 마이너스인 달이 있던 해와 없던 해로 나눠, 그해와 다음 해 S&P 500 연말 등락을 같은 표에 놓았어요. 과거 사실이고 투자 권유가 아니에요.`);
    expect(G4.summary).toBe(`${from}~${last}년 중 금리차가 마이너스인 달이 있던 해는 ${h.n}해, 없던 해는 ${o.n}해였어요. 있던 해는 그해 ${h.n}해 중 ${h.up}해, 다음 해 ${h.nNext}해 중 ${h.upNext}해에 S&P 500이 올랐어요. 없던 해는 그해 ${o.n}해 중 ${o.up}해, 다음 해 ${o.nNext}해 중 ${o.upNext}해에 올랐어요. 두 값을 같은 해에 나란히 놓았을 뿐, 한쪽이 다른 쪽을 움직였다는 뜻은 아니에요.`);
    expect(G4.title).toBe(G4.h1);
    expect(G4.h1).toBe("장단기 금리차가 마이너스였던 해와 그해·다음 해 S&P 500 연말 등락");
    expect(G4.linkLabel).toBe("금리차가 마이너스였던 해의 S&P 500");
  });
  it("요약 4칸 = 5.142 A2 S&P 셀과 같은 값(같은 함수 spreadNegMonths)", () => {
    const a2 = criterionRows(marketHistory, { spx: spx, ndx: buildIndexView(marketHistory, "ndx"), kospi: buildIndexView(marketHistory, "kospi") } as never, "spread").rows;
    expect([a2[0].cells[0], a2[1].cells[0]]).toEqual([{ n: 14, k: 10 }, { n: 36, k: 28 }]);
    const has = Array.from({ length: 50 }, (_, i) => 1976 + i).filter((y) => (spreadNegMonths(marketHistory, y, "a") ?? []).length > 0);
    expect(has).toEqual([1978, 1979, 1980, 1981, 1982, 1989, 1990, 1998, 2000, 2006, 2007, 2022, 2023, 2024]);
    expect(r.years.map((y) => y.y)).toEqual(has);
  });
  it("해별 14행: 달·그해·다음 해(마지막 해 다음 해 `—`) = 재계산, 1990·1998은 1개월", () => {
    const tb = html.slice(html.indexOf('data-testid="g4-year-table"'), html.indexOf("</table>", html.indexOf('data-testid="g4-year-table"')));
    expect(tb.match(/<th scope="row"/g)).toHaveLength(14);
    expect(tb.match(/<th scope="col"/g)).toHaveLength(4);
    r.years.forEach((y) => {
      expect(tb).toContain(`>${monthsLabel(y.months)}<`);
      expect(y.ret).toBe(spx.ret[y.y - spx.start]);
      expect(tb).toContain(fmtPct(y.ret as number));
    });
    expect(r.years.find((y) => y.y === 1990)!.months).toEqual([3]);
    expect(r.years.find((y) => y.y === 1998)!.months).toEqual([6]);
    expect(r.years.find((y) => y.y === 2024)!.next).toBe(spx.ret[2025 - spx.start]);
  });
  it("요약 표: 두 행 같은 굵기·색·배경(강조 0), `n해 중 k해`만, 비율 % 0, 머리 정본", () => {
    const tb = html.slice(html.indexOf('data-testid="g4-summary-table"'), html.indexOf("</table>", html.indexOf('data-testid="g4-summary-table"')));
    for (const h of ["구분", "그해 오른 해", "다음 해 오른 해"]) expect(tb).toContain(h);
    expect(tb.match(/<th scope="col"/g)).toHaveLength(3);
    const cells = [...tb.matchAll(/<td class="([^"]*)">/g)].map((m) => m[1]);
    expect(cells).toHaveLength(4);
    expect(new Set(cells).size).toBe(1);
    const rowHeads = [...tb.matchAll(/<th scope="row" class="([^"]*)">/g)].map((m) => m[1]);
    expect(new Set(rowHeads).size).toBe(1);
    expect(tb.replace(/<[^>]*>/g, " ")).not.toMatch(/%/);
    expect(tb.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ")).toMatch(/14해 중 10해.*14해 중 10해.*36해 중 28해.*35해 중 27해/);
  });
  it("정의·각주 정본 글자 일치, 지수 수준값 SSR 0", () => {
    expect(t).toContain(`${TERMS.spread.def} ${TERMS.spreadNeg.def} ${TERMS.yearEnd.def}`);
    expect(t).toContain("금리차가 마이너스인 해가 이어지면, 앞 해의 다음 해 값과 뒤 해의 그해 값이 같아요. 해마다 따로 센 값이 아니에요.");
    expect(t).toContain(CALC_PAST);
    for (const w of ["CC BY-SA 4.0", "상표", "제휴 관계가 아니에요", "투자 권유가 아니에요"]) expect(t, w).toContain(w);
    for (const level of ["6,846", "6846", "5,882", "903", "25,000"]) expect(html).not.toContain(level);
  });
  it("G4 본문 금지 어휘 0(제목·설명·요약·정의·표·각주만, 공통 고지·관련 글 줄 제외)", () => {
    const main = html.slice(html.indexOf('data-testid="guide-title"'), html.indexOf('data-variant="guide"'));
    const body = [G4.title, G4.summary, G4.description, G4.linkLabel, main.replace(/<[^>]*>/g, " ")].join(" ");
    const body2 = body.replace(GUIDE_TABLE_DISCLAIMER_TEXT, "");
    for (const w of ["신호", "전조", "경고", "예측", "앞두고", "역전", "침체", "경기", "선행", "미리", "뒤따", "이어졌", "보다 컸", "보다 많", "앞섰", "나았", "상관", "전망", "때문", "덕분", "영향으로", "여파", "함께", "확률", "비율", "하세요", "추천"]) expect(body2, w).not.toContain(w);
    expect(body2).not.toMatch(/\d+해 중 \d+%/);
  });
  it("GA 화면 제목·기본 지수 S&P 500·첫 화면 가이드 링크 4개", () => {
    expect(featureTitleOf("page_view", {}, "guide:yield-spread-years")).toBe("가이드·금리차");
    expect(screenPath("guide:yield-spread-years")).toBe("/v/guide/yield-spread-years");
    expect(html).toContain('data-variant="guide"');
    expect(guideMetadata("yield-spread-years").alternates?.canonical).toBe(`${WWW}/guide/yield-spread-years`);
    expect(readFileSync(join(__dirname, "../../(main)/_components/layout/onboarding/root-guide-links.tsx"), "utf8")).toContain('const ORDER: GuideSlug[] = ["year-end", "net-worth", "stock-ratio", "market-history"];');
  });
});
