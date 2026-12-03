// #48 첫 화면 "가치 먼저" 재배열 — node 환경(jsdom 없음): 정적 마크업·순수 매핑·grep만 검사.
// 런타임 호출 횟수(welcome_view 1회, 토글 0회 등)는 qa Playwright(gtag 스텁 계수)가 판정한다.
import { describe, expect, it, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/hooks/use-asset-import", () => ({
  useAssetImport: () => ({ fileInputRef: { current: null }, isImporting: false, openFilePicker: () => {}, handleFileChange: () => {} }),
}));
vi.mock("@/lib/cloud-sync/cloud-sync-provider", () => ({
  useCloudSync: () => ({ setShowConnectDialog: () => {}, syncLink: null }),
}));
vi.mock("@/hooks/use-share-artifacts", () => ({
  useShareArtifacts: () => ({ generateShareArtifacts: async () => null, hasAssets: false }),
}));

import {
  WelcomeGuide,
  WelcomeAssetCta,
  WELCOME_MANUAL_ROWS,
  handleManualAdd,
  WelcomeInAppCta,
  WelcomeTrialButton,
  WelcomeHomePreview,
  WELCOME_PRIMARY_CTA,
  WELCOME_MENU_POPOVER_QUERY,
  WELCOME_TRIAL_PARAMS,
  welcomeSource,
  welcomeCtaState,
  WELCOME_CTA_METHODS,
} from "../welcome-guide";
import { featureTitleOf } from "@/lib/analytics/ga";
import { SECURITY_COPY, SECURITY_FACTS } from "@/config/security-copy";

const SRC = readFileSync(path.resolve(__dirname, "../welcome-guide.tsx"), "utf8");
const ROOT = path.resolve(__dirname, "../../../../../../..");

describe("GA 매핑(위치 이동 후에도 값 동일)", () => {
  it.each([
    [true, false, "pwa"],
    [true, true, "pwa"],
    [false, true, "inapp"],
    [false, false, "web"],
  ])("welcome_view source: standalone=%s inApp=%s → %s", (standalone, inApp, code) => {
    expect(welcomeSource(standalone, inApp)).toBe(code);
  });

  it("CTA 버튼별 method 값 고정", () => {
    expect(WELCOME_CTA_METHODS).toMatchObject({
      wizard: "wizard",
      manual: "manual",
      import: "import",
      syncConnect: "sync_connect",
    });
  });

  it("웰컴 이벤트 page_title은 웰컴", () => {
    expect(featureTitleOf("welcome_view", { source: "web" }, "home")).toBe("웰컴");
    expect(featureTitleOf("onboarding_action", { method: WELCOME_CTA_METHODS.wizard }, "home")).toBe("웰컴·스크린샷 등록");
  });
});

describe("CTA 슬롯 상태", () => {
  const base = { mounted: true, isStandalone: false, isInApp: false };
  it("마운트 전은 환경과 무관하게 pending(SSR·첫 렌더 동일, S3)", () => {
    expect(welcomeCtaState({ ...base, mounted: false })).toBe("pending");
    expect(welcomeCtaState({ ...base, mounted: false, isInApp: true })).toBe("pending");
  });
  it("기본 경로(S1·S4): 모바일·데스크톱 구분 없이 미설치 웹도 asset — install 상태 없음(#167)", () => {
    expect(welcomeCtaState(base)).toBe("asset");
  });
  it("PWA standalone(S5) → asset", () => {
    expect(welcomeCtaState({ ...base, isStandalone: true })).toBe("asset");
  });
  it("인앱(S6, #60): asset보다 우선, standalone이면 아님", () => {
    expect(welcomeCtaState({ ...base, isInApp: true })).toBe("inapp");
    expect(welcomeCtaState({ ...base, isInApp: true, isStandalone: true })).toBe("asset");
  });
});

describe("WelcomeGuide 초기 마크업", () => {
  const html = renderToStaticMarkup(<WelcomeGuide />);
  const pos = (id: string) => html.indexOf(`data-testid="${id}"`);

  it("블록 DOM 순서(5.198 #410): 히어로 < 신뢰 < 보안 상세 < CTA 슬롯(모바일 홈 미리보기 포함) < 1280 홈 프레임 — 정적 예시 미리보기·안내 문장 없음", () => {
    const order = ["welcome-hero", "welcome-trust", "welcome-security-detail", "welcome-cta-slot", "welcome-home-preview-mobile", "welcome-home-preview-desktop"].map(pos);
    order.forEach((p) => expect(p).toBeGreaterThanOrEqual(0));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    for (const gone of ["welcome-preview-net", "welcome-preview-stock", "실제 자산을 입력하면", "포트폴리오 미리보기", "예시 데이터"]) expect(html).not.toContain(gone);
  });

  it("마운트 전 CTA 슬롯은 pending — 버튼 묶음 자리(128px = 48 + 캡션 24 + 16 + 40)만 비워 둔다(점프 0), 설치 박스 없음", () => {
    expect(html).toContain('data-state="pending"');
    expect(html).toContain('<div aria-hidden="true" class="h-32"></div>');
    expect(html).not.toContain('data-testid="welcome-trial-link"');
    expect(html).not.toContain('data-testid="welcome-register-more"');
    expect(html).not.toContain("welcome-install-box");
    expect(html).not.toContain("웹앱 설치하기");
  });

  it("보안 상세는 기본 접힘(항상 마운트·inert·invisible·0fr), 토글 aria-expanded=false", () => {
    const detail = html.match(/<div[^>]*data-testid="welcome-security-detail"[^>]*>/)?.[0] ?? "";
    expect(detail).toContain("inert");
    expect(detail).toContain("invisible");
    expect(detail).toContain("grid-rows-[0fr]");
    expect(html).toMatch(/data-testid="welcome-security-toggle"[^>]*aria-expanded="false"/);
    expect(html).toContain("자세히 보기");
    // 접힘 상세 바깥 가시 텍스트에 기술 용어 없음
    const visible = html.slice(0, pos("welcome-security-detail")) + html.slice(pos("welcome-cta-slot"));
    for (const word of ["PBKDF2", "Ed25519", "blob"]) expect(visible).not.toContain(word);
    // 상세 안에는 SECURITY_FACTS 4줄 목록(앱가이드와 같은 상수, 5.197 #408) — 카드 3장 제목 0
    expect(html).toContain('data-testid="welcome-security-list"');
    expect(html.match(/data-testid="security-fact"/g)?.length).toBe(4);
    for (const f of SECURITY_FACTS) expect(html).toContain(f);
    const detailHtml = html.slice(pos("welcome-security-detail"), pos("welcome-cta-slot"));
    for (const c of SECURITY_COPY) expect(detailHtml).not.toContain(c.title);
    expect(detailHtml).not.toContain("<h3");
    // 목록은 조건부 렌더 없이 접힘 상태에도 마운트(재마운트 없는 grid-rows 전환)
    expect(pos("welcome-security-list")).toBeGreaterThan(pos("welcome-security-detail"));
  });

  it("삭제 항목 없음 + '로그인 없' 1회(C1)", () => {
    expect(html).not.toContain("시작하기<");
    expect(html).not.toContain("설치 없이 웹에서 바로 시작");
    expect(html).not.toContain("로그인 없이, 서버 저장 없이");
    expect(html.match(/로그인 없/g)?.length).toBe(1);
    expect(html).toContain("계좌 연동 없이, 여러 증권사 주식을 한 화면에 모아 보세요.");
  });
});

describe("CTA 슬롯 콘텐츠(5.198 #410)", () => {
  const tag = (html: string, id: string) => html.match(new RegExp(`<button[^>]*data-testid="${id}"[^>]*>`))?.[0] ?? "";
  it("등록(보조): '내 자산 등록' secondary 버튼 1개 — 제목·설명·스크린샷 버튼·outline 없음, 메뉴는 닫힘(행 마크업 0)", () => {
    const html = renderToStaticMarkup(<WelcomeAssetCta />);
    expect(html.match(/<button/g)?.length).toBe(1);
    expect(tag(html, "welcome-register-more")).toMatch(/\bbg-secondary\b/);
    expect(tag(html, "welcome-register-more")).toContain('aria-haspopup="dialog"');
    expect(tag(html, "welcome-register-more")).toContain('aria-expanded="false"');
    expect(html).toContain("내 자산 등록");
    for (const gone of ["첫 번째 자산을 추가해보세요", "자산을 등록해보세요", "welcome-cta-wizard", "welcome-cta-more", "welcome-wizard", "welcome-manual-", "dark:border-input", "웹앱 설치하기", "웹에서 바로 시작"]) expect(html).not.toContain(gone);
  });
  it("등록(주): brand + 웰컴 주 CTA 클래스(h-12 w-full text-base)", () => {
    const t = tag(renderToStaticMarkup(<WelcomeAssetCta primary />), "welcome-register-more");
    expect(t).toMatch(/\bbg-brand\b/);
    for (const c of WELCOME_PRIMARY_CTA.split(" ")) expect(t).toContain(c);
  });
  it("웰컴 주 CTA 토큰 = h-12 w-full text-base font-semibold(design-system §5 웰컴 한정)", () => {
    expect(WELCOME_PRIMARY_CTA.split(" ")).toEqual(expect.arrayContaining(["h-12", "w-full", "text-base", "font-semibold"]));
  });
  it("메뉴: 640 미만 바텀 시트(그랩 핸들·제목 '내 자산 등록'), 이상 팝오버(최대 28rem) — 소스 고정", () => {
    expect(WELCOME_MENU_POPOVER_QUERY).toBe("(min-width: 640px)");
    expect(SRC).toContain("<Popover open={open && wide}");
    expect(SRC).toContain("<Sheet open={open && !wide}");
    expect(SRC).toContain("max-h-[min(var(--radix-popover-content-available-height),28rem)]");
    expect(SRC).toContain("<SheetGrabHandle onClose={close} />");
    expect(SRC).toContain("<SheetTitle>내 자산 등록</SheetTitle>");
    // 메뉴 행 순서: 스크린샷(맨 위) → 직접 입력 5행 → 가져오기 → 동기화 연결
    const order = ['data-testid="welcome-wizard"', 'data-testid={`welcome-manual-${type}`}', 'data-testid="welcome-import"', 'data-testid="welcome-sync-connect"'].map((x) => SRC.indexOf(x));
    order.forEach((p) => expect(p).toBeGreaterThan(0));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
  it("(ui-review R1) 1280은 팝오버를 버튼 오른쪽(side right·align start·간격 12)으로 연다, 640~1279는 아래·가운데", () => {
    expect(SRC).toContain('const xl = useMediaQuery("(min-width: 1280px)");');
    expect(SRC).toContain('side={xl ? "right" : "bottom"}');
    expect(SRC).toContain('align={xl ? "start" : "center"}');
    expect(SRC).toContain("sideOffset={12}");
  });
  it("(ui-review R3) 인앱 보조 상태: 제목 text-base·버튼 w-full, 주 상태는 종전(text-lg·sm:w-auto)", () => {
    const sub = renderToStaticMarkup(<WelcomeInAppCta isIOS={false} primary={false} />);
    expect(sub).toContain('class="text-base font-semibold');
    expect(sub).not.toContain("sm:w-auto");
    const main = renderToStaticMarkup(<WelcomeInAppCta isIOS={false} />);
    expect(main).toContain('class="text-lg font-semibold');
    expect(main).toContain("sm:w-auto");
  });
  it("데스크톱 설치 박스·설치 흐름 코드 삭제", () => {
    for (const w of ["welcome-install-box", "PwaInstallFlow", "InstallButton", "웹앱으로 설치하세요"]) expect(SRC).not.toContain(w);
  });
});

describe("홈 미리보기(5.198 #410) — 누를 수 없는 정적 그림", () => {
  it.each(["mobile", "desktop"] as const)("%s: aria-hidden·pointer-events-none, 버튼·링크 0, 라이트·다크 img 2장(lazy·alt 빈 값)", (kind) => {
    const html = renderToStaticMarkup(<WelcomeHomePreview kind={kind} />);
    expect(html).toMatch(new RegExp(`^<div aria-hidden="true" data-testid="welcome-home-preview-${kind}" class="pointer-events-none`));
    expect(html).not.toMatch(/<(button|a)\b/);
    expect(html).not.toContain("tabindex");
    const imgs = html.match(/<img[^>]*>/g) ?? [];
    expect(imgs).toHaveLength(2);
    for (const img of imgs) {
      expect(img).toContain('alt=""');
      expect(img).toContain('loading="lazy"');
    }
    expect(imgs[0]).toContain(`/welcome/home-preview-${kind}-light.webp`);
    expect(imgs[0]).toContain("dark:hidden");
    expect(imgs[1]).toContain(`/welcome/home-preview-${kind}-dark.webp`);
    expect(imgs[1]).toContain("dark:block");
  });
  it("이미지 4장이 public/welcome에 있다(생성: scripts/welcome-preview/capture.mjs)", () => {
    for (const kind of ["mobile", "desktop"]) for (const theme of ["light", "dark"]) {
      const f = path.join(ROOT, `public/welcome/home-preview-${kind}-${theme}.webp`);
      expect(readFileSync(f).subarray(8, 12).toString("ascii"), f).toBe("WEBP");
    }
  });
});

describe("직접 입력 5행(#167)", () => {
  it("5행 type·라벨 순서 고정(부동산·주식·암호화폐·현금성 자산·대출)", () => {
    expect(WELCOME_MANUAL_ROWS.map((r) => r.type)).toEqual(["real-estate", "stock", "crypto", "cash", "loan"]);
    expect(WELCOME_MANUAL_ROWS.map((r) => r.label)).toEqual(["부동산", "주식", "암호화폐", "현금성 자산", "대출"]);
  });
  it("라벨·아이콘이 FAB ASSET_TYPES와 같은 값(비공개 상수 → 소스 grep)", () => {
    const fab = readFileSync(path.resolve(__dirname, "../../floating/floating-add-button.tsx"), "utf8");
    const icons: Record<string, string> = { "real-estate": "Building2", stock: "TrendingUp", crypto: "Bitcoin", cash: "Wallet", loan: "CreditCard" };
    for (const { type, label } of WELCOME_MANUAL_ROWS) {
      expect(fab).toContain(`type: "${type}" as AssetType, label: "${label}", icon: ${icons[type]},`);
      expect(SRC).toContain(`{ type: "${type}", label: "${label}", icon: ${icons[type]} }`);
    }
  });
  it("행 이벤트명이 숨김 마운트 입력 창의 수신 대상과 1:1(무반응 방지)", () => {
    const main = path.resolve(__dirname, "../../../..");
    const page = readFileSync(path.resolve(main, "page.tsx"), "utf8");
    const inputs: Record<string, [string, string]> = {
      "real-estate": ["RealEstateInput", "real-estate-input"],
      stock: ["StockInput", "stock-input"],
      crypto: ["CryptoInput", "crypto-input"],
      cash: ["CashInput", "cash-input"],
      loan: ["LoanInput", "loan-input"],
    };
    for (const { type } of WELCOME_MANUAL_ROWS) {
      const [comp, file] = inputs[type];
      expect(page, comp).toContain(`<${comp}`);
      const src = readFileSync(path.resolve(main, `_components/forms/asset-update/input/${file}.tsx`), "utf8");
      expect(src, file).toContain(`trigger-add-${type}`);
    }
  });
  it("행 클릭 전송: onboarding_action(manual) 1회 + 이벤트명 ADD_TRIGGER_EVENTS·detail.mode=manual, asset_add_start 없음", () => {
    expect(SRC.match(/asset_add_start/g)).toBeNull();
    expect(SRC).not.toContain("runDirectInput");
    expect(SRC).not.toContain("skip_install");
  });
  it("renderToStaticMarkup: 메뉴는 닫힘이라 행 testid는 마크업에 없음(qa Playwright가 열어서 확인)", () => {
    expect(renderToStaticMarkup(<WelcomeAssetCta />)).not.toContain("welcome-manual-");
  });
});

describe("handleManualAdd 전송", () => {
  afterEach(() => vi.unstubAllGlobals());
  it.each(WELCOME_MANUAL_ROWS.map((r) => r.type))("%s → 자산군 추가 이벤트 1회(detail.mode=manual)", async (type) => {
    const { ADD_TRIGGER_EVENTS } = await import("@/app/(main)/_components/layout/navigation/asset-dispatch");
    const events: CustomEvent[] = [];
    vi.stubGlobal("window", { dispatchEvent: (e: CustomEvent) => (events.push(e), true) });
    vi.stubGlobal("CustomEvent", class { type: string; detail: unknown; constructor(t: string, i?: { detail?: unknown }) { this.type = t; this.detail = i?.detail; } });
    handleManualAdd(type);
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe(ADD_TRIGGER_EVENTS[type]);
    expect(events[0].detail).toEqual({ mode: "manual" });
  });
});

describe("CTA 슬롯 inapp(#60)", () => {
  const html = renderToStaticMarkup(<WelcomeInAppCta isIOS />);
  it("등록·설치 진입점 없음, 외부 이동 버튼 1개", () => {
    for (const id of ["welcome-cta-wizard", "welcome-cta-more", "welcome-install-btn"]) {
      expect(html).not.toContain(`data-testid="${id}"`);
    }
    expect(html).not.toContain('type="file"');
    expect(html.match(/data-testid="welcome-cta-inapp"/g)?.length).toBe(1);
    expect(html.match(/<button/g)?.length).toBe(1);
    expect(html).toContain("외부 브라우저에서 시작하기");
    expect(html).toContain("이 화면에서는 입력한 내용이 사라질 수 있어요.");
    expect(html).toContain('<span class="whitespace-nowrap">Chrome·Safari에서</span>');
  });
  it("iOS 가이드: 항상 마운트·기본 닫힘(inert·0fr), 캡션 1회, 앱 설치 문장·기존 앰버 제목 없음", () => {
    const guide = html.match(/<div[^>]*data-testid="welcome-inapp-guide"[^>]*>/)?.[0] ?? "";
    expect(guide).toContain("inert");
    expect(guide).toContain("grid-rows-[0fr]");
    expect(html).toMatch(/data-testid="welcome-cta-inapp"[^>]*aria-expanded="false"/);
    expect(html.match(/주소가 복사됐어요\. 브라우저에 붙여넣어 주세요\./g)?.length).toBe(1);
    expect(html).not.toContain("앱 설치 기능");
    expect(html).not.toContain("현재 웹페이지 주소가 복사되었습니다!");
    expect(html).toContain("이동한 브라우저에서 주소로 접속하면 이어집니다.");
    // 가이드 래퍼 break-keep(상속) + 간격은 펼침 영역 안(pt-5), 가이드는 space-y 밖 형제(ui-review R1·R2)
    expect(html).toContain('class="pt-5 text-left break-keep"');
    expect(html).toMatch(/^<div class="motion-safe:animate-in[^"]*"><div class="space-y-5">/);
  });
  it("Android: aria-expanded 없음", () => {
    expect(renderToStaticMarkup(<WelcomeInAppCta isIOS={false} />)).not.toContain("aria-expanded");
  });
});

describe("5.123 데모 둘러보기 진입점 1개(대표 지시) + 인앱 GA 측정(#234)", () => {
  it("인앱 CTA: 주 버튼 1개뿐 — 버튼 자리 둘러보기 없음, 마크업은 v5.121과 같은 묶음", () => {
    for (const isIOS of [true, false]) {
      const html = renderToStaticMarkup(<WelcomeInAppCta isIOS={isIOS} />);
      expect(html).not.toContain('data-testid="welcome-inapp-trial"');
      expect(html).not.toContain("둘러보기");
      expect(html.match(/<button/g)?.length).toBe(1);
      expect(html).toContain('<div class="flex justify-center xl:justify-start">');
    }
  });

  it("둘러보기 진입은 한 화면에 1개(C124): 주 CTA·인앱 주 CTA·복귀 글자 버튼이 서로 다른 분기에만 있다", () => {
    expect(SRC.match(/<WelcomeTrialButton\b/g)?.length).toBe(3);
    expect(SRC).toContain("const trialShown = mounted && allowTrial && !restoreHash;");
    // 인앱: 진입 가능하면 주 CTA + 보조 외부 이동, 아니면 외부 이동만
    expect(SRC).toMatch(/ctaState === "inapp" && \(\s*trialShown \? \(\s*<>\s*<WelcomeTrialButton inApp \/>/);
    // 일반: 진입 가능 + 복귀 아님 → 주 CTA, 그 밖은 등록이 주이고 진입 가능할 때만 '다시 둘러보기'
    expect(SRC).toMatch(/trialShown && !focusCta \? \(\s*<>\s*<WelcomeTrialButton \/>/);
    expect(SRC).toContain("{trialShown && <div className=\"mt-2 flex justify-center xl:justify-start xl:-ml-2\"><WelcomeTrialButton again /></div>}");
    expect(SRC).toContain('{ctaState === "inapp" && (');
    expect(SRC).not.toContain("WelcomeInAppTrialButton");
    expect(SRC).not.toContain("예시로 먼저 둘러보기");
  });

  it("주 CTA 마크업: brand·h-12·'직접 둘러보기'·testid welcome-trial-link(qa 계약), 인앱 여부와 무관하게 동일", () => {
    const html = renderToStaticMarkup(<WelcomeTrialButton />);
    expect(html).toContain('data-testid="welcome-trial-link"');
    expect(html).toContain('data-variant="primary"');
    expect(html).toMatch(/\bbg-brand\b/);
    expect(html).toContain("h-12");
    expect(html).toContain("직접 둘러보기");
    expect(html).not.toContain('disabled=""');
    expect(renderToStaticMarkup(<WelcomeTrialButton inApp />)).toBe(html);
  });

  it("복귀 글자 버튼: '다시 둘러보기', 같은 testid, 히트 40px(min-h-10)", () => {
    const html = renderToStaticMarkup(<WelcomeTrialButton again />);
    expect(html).toContain('data-testid="welcome-trial-link"');
    expect(html).toContain('data-variant="again"');
    expect(html).toContain("다시 둘러보기");
    expect(html).toContain("min-h-10");
    expect(html).not.toMatch(/\bbg-brand\b/);
  });

  it("체험 진입 인자 → title: 일반 칩 '체험 모드', 인앱 칩 '체험 모드·인앱'(Threads 등 인앱 측정)", () => {
    expect(WELCOME_TRIAL_PARAMS.chip).toEqual({ category: "demo" });
    expect(featureTitleOf("feature_use", WELCOME_TRIAL_PARAMS.chip, "home")).toBe("체험 모드");
    expect(featureTitleOf("feature_use", WELCOME_TRIAL_PARAMS.inAppChip, "home")).toBe("체험 모드·인앱");
    expect(Object.keys(WELCOME_TRIAL_PARAMS)).toEqual(["chip", "inAppChip"]);
    expect(SRC).toContain("useTrialEntry(inApp ? WELCOME_TRIAL_PARAMS.inAppChip : WELCOME_TRIAL_PARAMS.chip)");
    // 이동 직전 전송은 공통 훅 1곳(연타 1회 가드 포함)
    expect(SRC.match(/trackThenNavigate\(/g)?.length).toBe(1);
    expect(SRC).toMatch(/if \(firedRef\.current\) return;\s*firedRef\.current = true;\s*setBusy\(true\);\s*trackThenNavigate\("feature_use", params, TRIAL_ENTRY_URL\);/);
  });

  it("도착 title: 인앱만 '웰컴·인앱', web·pwa는 '웰컴'", () => {
    expect(featureTitleOf("welcome_view", { source: welcomeSource(false, true) }, "home")).toBe("웰컴·인앱");
    expect(featureTitleOf("welcome_view", { source: welcomeSource(false, false) }, "home")).toBe("웰컴");
    expect(featureTitleOf("welcome_view", { source: welcomeSource(true, true) }, "home")).toBe("웰컴");
  });
});

describe("코드 불변 조건(grep)", () => {
  it("저장 경로 미접촉(C16) — 보안 카드 원문의 'localStorage' 단어는 문구라 코드 사용만 검사", () => {
    expect(SRC).not.toMatch(/\blocalStorage\s*[.[]/);
    for (const w of ["STORAGE_KEYS", "saveAssetData", "setAssetData", "notifyAssetUserEdit", "applyImportedPayload"]) {
      expect(SRC).not.toContain(w);
    }
  });
  it('track("welcome_view" 1곳, 마운트 effect([]) 안', () => {
    expect(SRC.match(/track\("welcome_view"/g)?.length).toBe(1);
    expect(SRC).toMatch(/useEffect\(\(\) => \{\s*setMounted\(true\);[\s\S]{0,120}track\("welcome_view"[^\n]*\n\s*\}, \[\]\);/);
  });
  it("토글 클릭 핸들러에 track 없음", () => {
    const toggle = SRC.slice(SRC.indexOf('data-testid="welcome-security-toggle"'), SRC.indexOf('id="welcome-security-detail"'));
    expect(toggle).not.toContain("track(");
  });
});

describe("웰컴·보안 자세히 GA(5.197 #408) — 소스 고정", () => {
  it("펼칠 때만·로드당 1회(useRef 가드), 토글 onClick에는 GA 없음, 목록 조건부 렌더 없음", () => {
    expect(SRC.match(/trackScreen\("welcome:security"\)/g)?.length).toBe(1);
    expect(SRC).toContain("if (!securityOpen || securitySent.current) return;");
    expect(SRC).toMatch(/onClick=\{\(\) => setSecurityOpen\(\(v\) => !v\)\}/);
    expect(SRC).not.toMatch(/securityOpen && <SecurityFactList/);
    expect(SRC).not.toContain("FeatureCard");
  });
});
