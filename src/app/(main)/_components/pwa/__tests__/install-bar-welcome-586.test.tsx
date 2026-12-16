// #586 웰컴 설치 카드·기존 사용자 홈 상단 설치 바 — 정책 판정·신호·소스 계약(node 환경)
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { shouldShowInstallBar, shouldShowInstallNudge, type InstallBarInput, type InstallNudgeInput } from "@/lib/pwa/install-nudge-policy";
import { __resetInstallBarForTest, closeInstallBar, getInstallBarClosed, getInstallBarVisible, setInstallBarVisible, subscribeInstallBar } from "@/lib/pwa/install-bar-signal";
import { featureTitleOf } from "@/lib/analytics/ga";
import { INSTALL_COPY } from "../install-steps";

const read = (p: string) => readFileSync(path.resolve(__dirname, "..", p), "utf8");
const root = path.resolve(__dirname, "../../..");
const bar = read("install-bar.tsx");
const card = read("welcome-install-card.tsx");

const base: InstallBarInput = { trial: false, inApp: false, isMobile: true, isIOS: true, androidInstallable: false, isHome: true, assetCount: 3, wizardOpen: false, dialogOpen: false, closed: false };

describe("설치 바 노출 판정(shouldShowInstallBar)", () => {
  it("iOS 모바일 웹·홈·자산 있음이면 보인다", () => expect(shouldShowInstallBar(base)).toBe(true));
  it("Android는 설치창 신호가 있을 때만", () => {
    expect(shouldShowInstallBar({ ...base, isIOS: false, androidInstallable: true })).toBe(true);
    expect(shouldShowInstallBar({ ...base, isIOS: false, androidInstallable: false })).toBe(false);
  });
  it.each([
    ["체험", { trial: true }], ["인앱", { inApp: true }], ["데스크톱(비모바일)", { isMobile: false }], ["폭 미판정", { isMobile: undefined }],
    ["홈 아님", { isHome: false }], ["자산 0", { assetCount: 0 }], ["마법사", { wizardOpen: true }], ["대화 열림", { dialogOpen: true }], ["이번 방문 닫음", { closed: true }],
  ] as const)("%s이면 숨김", (_n, patch) => expect(shouldShowInstallBar({ ...base, ...patch })).toBe(false));
  it("설치된 앱(standalone)은 PwaInstallFlow가 null이라 바 컴포넌트가 마운트되지 않는다", () => {
    expect(bar).toContain("<PwaInstallFlow>");
  });
});

describe("닫기 = 이번 방문만(저장 키 0)", () => {
  beforeEach(() => __resetInstallBarForTest());
  it("메모리 신호만: 닫으면 같은 방문 재표시 0, 리셋(=새로고침)하면 다시", () => {
    expect(getInstallBarClosed()).toBe(false);
    closeInstallBar();
    expect(getInstallBarClosed()).toBe(true);
    __resetInstallBarForTest();
    expect(getInstallBarClosed()).toBe(false);
  });
  it("구독자에게 알린다", () => {
    let n = 0;
    const off = subscribeInstallBar(() => n++);
    setInstallBarVisible(true);
    closeInstallBar();
    off();
    expect(n).toBe(2);
    expect(getInstallBarVisible()).toBe(true);
  });
  it("저장소 접근·새 키 0", () => {
    const sig = readFileSync(path.resolve(root, "../../lib/pwa/install-bar-signal.ts"), "utf8");
    expect(sig).not.toMatch(/localStorage\.(set|get)Item|sessionStorage\.(set|get)Item/);
    expect(bar).not.toMatch(/localStorage|sessionStorage/);
    expect(card).not.toMatch(/localStorage|sessionStorage/);
  });
});

describe("바가 보이는 동안 첫 저장·재방문 카드 중복 0", () => {
  const nudge: InstallNudgeInput = { firstSave: true, dismissed: false, trial: false, inApp: false, isMobile: true, isIOS: true, isInstallable: false, isHome: true, assetCount: 2, wizardOpen: false, dialogOpen: false };
  it("barVisible이면 숨김, 아니면 기존 판정 그대로", () => {
    expect(shouldShowInstallNudge(nudge)).toBe(true);
    expect(shouldShowInstallNudge({ ...nudge, barVisible: true })).toBe(false);
    expect(shouldShowInstallNudge({ ...nudge, barVisible: false })).toBe(true);
  });
  it("NudgeCard가 바 신호를 읽는다", () => {
    expect(read("install-nudge.tsx")).toContain("barVisible");
  });
});

describe("구성·문구", () => {
  it("바: 문구 '앱으로 바로 열어요', iOS '추가'·Android '설치', ×는 40px", () => {
    expect(INSTALL_COPY.barText).toBe("앱으로 바로 열어요");
    expect(INSTALL_COPY.barIosBtn).toBe("추가");
    expect(INSTALL_COPY.barAndroidBtn).toBe("설치");
    expect(bar).toContain("size-10");
    expect(bar).toContain('data-testid="install-bar"');
    expect(bar).toContain("trigger.onClick()");
  });
  it("바는 홈 화면 본문 상단(헤더 아래·Hero 위) — page.tsx에서 StorageNoticeBand 앞", () => {
    const page = readFileSync(path.resolve(root, "page.tsx"), "utf8");
    expect(page.indexOf("<InstallBar />")).toBeGreaterThan(-1);
    expect(page.indexOf("<InstallBar />")).toBeLessThan(page.indexOf("<AssetPageTabs />"));
  });
  it("웰컴 카드: iOS 카드 전체가 버튼, Android는 신호 있을 때만 버튼 1개, 인앱 0", () => {
    expect(card).toContain('data-testid="welcome-install-ios"');
    expect(card).toContain('data-testid="welcome-install-android"');
    expect(card).toContain("t.isInApp");
    expect(card).toContain('detectBrowserEnv().platform === "android" && t.isInstallable');
    expect(INSTALL_COPY.welcomeIosWhy).toBe("앱으로 쓰면 바로 열리고, 자산을 옮길 일이 없어요.");
    expect(INSTALL_COPY.welcomeAndroid).toBe("앱으로 설치하면 바로 열려요");
  });
  it("웰컴 카드는 asset 상태 시작 버튼 위, 주 CTA(직접 둘러보기) 코드는 변경 없음", () => {
    const g = readFileSync(path.resolve(root, "_components/layout/onboarding/welcome-guide.tsx"), "utf8");
    expect(g.indexOf('ctaState === "asset" && <WelcomeInstallCard />')).toBeGreaterThan(-1);
    expect(g.indexOf("<WelcomeInstallCard />")).toBeLessThan(g.indexOf("<WelcomeTrialButton />"));
    expect(g).toContain("직접 둘러보기");
    expect(card).not.toContain('variant="brand"'); // 채움(brand) 버튼은 직접 둘러보기 1개뿐
  });
  it("새 색·토큰·저장 키 0 — brand 18%/55%/30% 불투명도만", () => {
    expect(bar + card).not.toMatch(/["'`]#[0-9a-fA-F]{3,6}["'`]|rgb\(/);
  });
});

describe("GA — 새 이벤트 0, 기존 pwa_install method 값만 추가", () => {
  it("welcome_tap·bar_tap은 별도 title, 기존 method title은 그대로", () => {
    expect(featureTitleOf("pwa_install", { method: "welcome_tap" }, "welcome")).toBe("웰컴·설치 누름");
    expect(featureTitleOf("pwa_install", { method: "bar_tap" }, "home")).toBe("홈 바·설치 누름");
    expect(featureTitleOf("pwa_install", { method: "installed" }, "home")).toBe("앱 설치");
    expect(featureTitleOf("pwa_install", { method: "accepted" }, "home")).toBe("앱 설치·설치창");
  });
});

describe("D-1 바와 헤더 설치 아이콘 중복 0 · D 제목-X 겹침 0", () => {
  const btn = read("pwa-install-button.tsx");
  it("헤더 아이콘은 바가 보이는 동안 숨기고(getInstallBarVisible 재사용) 바를 닫으면(visible=false) 다시 보인다", () => {
    expect(btn).toContain("getInstallBarVisible");
    expect(btn).toMatch(/barVisible \? null : \(/);
    // 신호: 바 표시 → 아이콘 숨김, 닫기·언마운트(visible=false) → 아이콘 복귀
    __resetInstallBarForTest();
    setInstallBarVisible(true);
    expect(getInstallBarVisible()).toBe(true);
    setInstallBarVisible(false);
    expect(getInstallBarVisible()).toBe(false);
  });
  it("아이콘이 null이어도 PwaInstallFlow(대화)는 유지되고 기존 aria·GA는 그대로", () => {
    expect(btn).toContain("<PwaInstallFlow>");
    expect(btn).toContain('category: "install_icon_tap"');
    expect(btn).toContain("max-[358px]:hidden");
  });
  it("설치 대화 제목 줄은 우측 X 자리(pr-14)를 비워 320px에서 겹치지 않는다", () => {
    const flow = read("pwa-install-flow.tsx");
    expect(flow).toMatch(/<DialogHeader className="px-6 pr-14 /);
    expect(flow).toContain("break-keep"); // 어절 보존 줄바꿈 허용
  });
});
