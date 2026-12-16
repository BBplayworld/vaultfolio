import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  INSTALL_REVISIT_TIP_ID,
  pickInstallNudgeVariant,
  shouldShowInstallNudge,
  type InstallNudgeInput,
  type InstallNudgeVariantInput,
} from "@/lib/pwa/install-nudge-policy";
import { dismissTip, isTipDismissed, pickRecommendedFeature } from "@/lib/feature-usage";
import { STORAGE_KEYS } from "@/lib/local-storage";
import { APP_FEATURES } from "@/config/app-features";
import type { AssetData } from "@/types/asset";

// #418 A1: 자산 있는 두 번째 이후 방문 홈에서 기존 설치 카드를 기기당 평생 1회. 새 저장 키·필드 0

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => (m.has(k) ? m.get(k)! : null),
    key: (i) => Array.from(m.keys())[i] ?? null,
    removeItem: (k) => { m.delete(k); },
    setItem: (k, v) => { m.set(k, String(v)); },
  };
}
const g = globalThis as unknown as { window?: unknown; localStorage?: Storage };

beforeEach(() => {
  g.window = { location: { origin: "https://secretasset.xyz", pathname: "/", hash: "", search: "" }, gtag: () => {} };
  g.localStorage = memoryStorage();
});

const TODAY = "2026-12-03";
const base: InstallNudgeVariantInput = { firstSave: false, previousVisitDate: "2026-12-02", today: TODAY, revisitDone: false };
const home: InstallNudgeInput = {
  firstSave: true, dismissed: false, trial: false, inApp: false, isMobile: true,
  isIOS: true, isInstallable: false, isHome: true, assetCount: 3, wizardOpen: false, dialogOpen: false,
};
// 컴포넌트와 같은 합성: 카드 종류가 있으면 나머지 조건을 기존 판정에 맡긴다
const visible = (v: Partial<InstallNudgeVariantInput>, h: Partial<InstallNudgeInput> = {}) =>
  !!pickInstallNudgeVariant({ ...base, ...v }) && shouldShowInstallNudge({ ...home, ...h });

describe("재방문 설치 카드 노출 조건 표(#418)", () => {
  it.each<[string, Partial<InstallNudgeVariantInput>, Partial<InstallNudgeInput>, boolean]>([
    ["첫 방문(지난 접속일 없음)", { previousVisitDate: null }, {}, false],
    ["같은 날 다시 연 방문(지난 접속일=오늘)", { previousVisitDate: TODAY }, {}, false],
    ["2회째 방문(지난 접속일<오늘)", {}, {}, true],
    ["2회째 방문·안드로이드 설치 신호", {}, { isIOS: false, isInstallable: true }, true],
    ["첫 카드에서 추가하기를 누른 기기(install-revisit 기록)", { revisitDone: true }, {}, false],
    ["이미 한 번 본 기기(보이는 순간 기록)", { revisitDone: true }, {}, false],
    ["이번 세션에서 닫은 기기(나중에)", {}, { dismissed: true }, false],
    ["설치된 안드로이드(설치 신호 없음)", {}, { isIOS: false, isInstallable: false }, false],
    ["체험", {}, { trial: true }, false],
    ["인앱 브라우저", {}, { inApp: true }, false],
    ["자산 0(웰컴)", {}, { assetCount: 0 }, false],
    ["768 이상(모바일 아님)", {}, { isMobile: false }, false],
    ["마법사 열림", {}, { wizardOpen: true }, false],
  ])("%s → %s", (_n, v, h, expected) => {
    expect(visible(v, h)).toBe(expected);
  });

  it("첫 저장 세션은 기존 카드(first-save)가 우선한다", () => {
    expect(pickInstallNudgeVariant({ ...base, firstSave: true })).toBe("first-save");
    expect(pickInstallNudgeVariant({ ...base, firstSave: true, previousVisitDate: null })).toBe("first-save");
    expect(pickInstallNudgeVariant(base)).toBe("revisit");
  });

  it("설치된 앱(standalone)은 설치 흐름이 렌더되지 않아 카드도 0이다", () => {
    const src = readFileSync(path.resolve(__dirname, "../../app/(main)/_components/pwa/pwa-install-flow.tsx"), "utf8");
    expect(src).toContain("if (!mounted || isStandalone) return null;");
  });
});

describe("기기당 평생 1회 기록 — 기존 dismissedTipIds 재사용(새 저장 키·필드 0)", () => {
  it("보이는 순간 기록하면 다음 방문(다음 마운트)부터 노출 0", () => {
    expect(isTipDismissed(INSTALL_REVISIT_TIP_ID)).toBe(false);
    expect(visible({ revisitDone: isTipDismissed(INSTALL_REVISIT_TIP_ID) })).toBe(true);
    dismissTip(INSTALL_REVISIT_TIP_ID);
    expect(visible({ revisitDone: isTipDismissed(INSTALL_REVISIT_TIP_ID) })).toBe(false);
  });

  it("저장 키는 secretasset_feature_usage 1개, 형태는 visits·dismissedTipIds 그대로", () => {
    dismissTip(INSTALL_REVISIT_TIP_ID);
    const ls = g.localStorage!;
    expect(ls.length).toBe(1);
    expect(ls.key(0)).toBe(STORAGE_KEYS.featureUsage);
    const parsed = JSON.parse(ls.getItem(STORAGE_KEYS.featureUsage)!);
    expect(Object.keys(parsed).sort()).toEqual(["dismissedTipIds", "visits"]);
    expect(parsed.dismissedTipIds).toEqual(["install-revisit"]);
  });

  it("기존 해제 기록을 보존하고 중복 기록하지 않는다", () => {
    g.localStorage!.setItem(STORAGE_KEYS.featureUsage, JSON.stringify({ visits: { home: { count: 2, lastVisitedAt: "2026-12-01T00:00:00.000Z" } }, dismissedTipIds: ["relink-offer"] }));
    dismissTip(INSTALL_REVISIT_TIP_ID);
    dismissTip(INSTALL_REVISIT_TIP_ID);
    const parsed = JSON.parse(g.localStorage!.getItem(STORAGE_KEYS.featureUsage)!);
    expect(parsed.dismissedTipIds).toEqual(["relink-offer", "install-revisit"]);
    expect(parsed.visits.home.count).toBe(2);
  });

  it("롤백 무해: 구버전 코드가 모르는 id는 기능 팁 추천·해제 판정에 영향 0", () => {
    expect(APP_FEATURES.some((f) => f.id === INSTALL_REVISIT_TIP_ID)).toBe(false);
    const assets = { stocks: [], realEstate: [], crypto: [], cash: [{ id: "c1" }], loans: [] } as unknown as AssetData;
    const before = pickRecommendedFeature(assets)?.id ?? null;
    dismissTip(INSTALL_REVISIT_TIP_ID);
    expect(pickRecommendedFeature(assets)?.id ?? null).toBe(before);
    expect(isTipDismissed("relink-offer")).toBe(false);
    expect(isTipDismissed("notify-offer")).toBe(false);
  });
});

describe("문구·구조 계약(#418 A1·A2)", () => {
  const read = (p: string) => readFileSync(path.resolve(__dirname, "../../app/(main)/_components", p), "utf8");

  it("A2 iOS 다이얼로그 첫 화면은 #584 확정 문구(복사·기록 그대로), '설치해야'·'유실'·'옮겨 갈게요' 0", () => {
    const src = read("pwa/pwa-install-flow.tsx") + read("pwa/install-steps.tsx");
    expect(src).toContain("앱으로 복사해요. 브라우저 기록은 그대로예요.");
    expect(src).not.toMatch(/설치해야|유실|옮겨 갈게요/);
    // 동기화 중 금고 암호 안내 유지(PIN 불필요 경로)
    expect(src).toContain("기기 동기화 중</span>이에요");
  });

  it("카드 문구는 기존 그대로(새 문구 0), iOS 16.4 미만 분기 유지", () => {
    const src = read("pwa/install-nudge.tsx");
    expect(src).toContain("홈 화면에 추가해 둘까요?");
    expect(src).toContain('isIosBelow164() ? "다음부터 아이콘 한 번으로 바로 열 수 있어요." : "아이콘으로 바로 열고, 월 결산·세금 일정 알림도 받을 수 있어요."');
  });

  it("카드는 Hero 상자 아래에 겹쳐 뜬다(z는 Z_LAYER.raised, 하드코딩 z-40 0), testId·variant·캡처 제외", () => {
    const src = read("pwa/install-nudge.tsx");
    expect(src).toContain('data-testid="install-nudge"');
    expect(src).toContain("data-variant={variant}");
    expect(src).toContain("data-screenshot-hide");
    expect(src).toContain("absolute left-0 right-0 top-full mt-3 max-w-sm");
    expect(src).toContain("style={{ zIndex: Z_LAYER.raised }}");
    expect(src).not.toContain("z-40");
    const dash = read("views/home/dashboard.tsx");
    expect(dash).toContain("nudgeSlot={<InstallNudge />}");
    expect(read("header-menu/top-bar.tsx")).not.toContain("InstallNudge");
  });

  it("재방문 카드는 보이는 순간·첫 카드 추가하기 때 같은 id를 기록하고, 재방문 GA category를 분리한다", () => {
    const src = read("pwa/install-nudge.tsx");
    expect(src).toMatch(/if \(revisit\) dismissTip\(INSTALL_REVISIT_TIP_ID\);/);
    expect(src).toContain('revisit ? "install_nudge_revisit" : "install_nudge"');
    expect(src).toContain('revisit ? "install_nudge_revisit_tap" : "install_nudge_tap"');
    expect(src.match(/dismissTip\(INSTALL_REVISIT_TIP_ID\)/g)?.length).toBe(2);
  });

  it("금지어: 투자 조언·구체 금액 문구 0", () => {
    for (const f of ["pwa/install-nudge.tsx", "pwa/pwa-install-flow.tsx"]) {
      expect(read(f)).not.toMatch(/추천 종목|매수하세요|매도하세요|수익 보장|\d+만\s?원|\d+억\s?원/);
    }
  });
});

// #589 A: 홈 설치 바를 닫은 방문에는 재방문 카드를 띄우지 않고 평생 1회 기록도 쓰지 않는다(다음 방문으로 미룸)
describe("#589 설치 바를 닫은 방문", () => {
  it("barClosed면 재방문 카드 없음, 닫지 않았으면 기존대로 revisit", () => {
    expect(pickInstallNudgeVariant({ ...base, barClosed: true })).toBeNull();
    expect(pickInstallNudgeVariant({ ...base, barClosed: false })).toBe("revisit");
    expect(pickInstallNudgeVariant(base)).toBe("revisit");
  });
  it("첫 저장 카드는 barClosed와 무관(기존 동작)", () => {
    expect(pickInstallNudgeVariant({ ...base, firstSave: true, barClosed: true })).toBe("first-save");
  });
  it("카드가 안 뜨면 install-revisit 기록이 쓰여지지 않는다 — 기록은 카드 노출 효과에서만", () => {
    const src = readFileSync(path.join(process.cwd(), "src/app/(main)/_components/pwa/install-nudge.tsx"), "utf8");
    expect(src).toContain("barClosed });");
    expect(isTipDismissed(INSTALL_REVISIT_TIP_ID)).toBe(false);
  });
});
