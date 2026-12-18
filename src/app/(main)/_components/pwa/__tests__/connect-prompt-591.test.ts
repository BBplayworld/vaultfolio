// #591 설치 앱 첫 실행 화면 — 노출 판정·붙여넣기 분류·위계·GA·저장 키 0 (node 환경: 판정은 순수 함수, 화면 계약은 소스 단언)
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { classifyPastedCode, nextManualOpen, shouldShowConnectPrompt, type ConnectPromptInput } from "@/lib/pwa/connect-prompt-policy";
import { detectBrowserEnv } from "@/lib/pwa/detect-browser";
import { featureTitleOf } from "@/lib/analytics/ga";
import { INSTALL_COPY } from "../install-steps";

const src = readFileSync(path.resolve(__dirname, "../pwa-connect-prompt.tsx"), "utf8");
const base: ConnectPromptInput = { mounted: true, isStandalone: true, hasAssets: false, dismissed: false, platform: "ios" };

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";
const PC = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

describe("노출 판정", () => {
  it("iOS standalone·자산 0·미닫음이면 보인다", () => expect(shouldShowConnectPrompt(base)).toBe(true));
  it("Android standalone은 숨긴다(UA는 Android Chrome 설치 앱)", () => {
    expect(detectBrowserEnv(ANDROID, 5).platform).toBe("android");
    expect(shouldShowConnectPrompt({ ...base, platform: detectBrowserEnv(ANDROID, 5).platform })).toBe(false);
  });
  it("iPhone·iPadOS(터치 위장 UA)·PC는 그대로 노출한다", () => {
    expect(shouldShowConnectPrompt({ ...base, platform: detectBrowserEnv(IPHONE, 5).platform })).toBe(true);
    expect(shouldShowConnectPrompt({ ...base, platform: detectBrowserEnv(IPAD, 5).platform })).toBe(true);
    expect(shouldShowConnectPrompt({ ...base, platform: detectBrowserEnv(PC, 0).platform })).toBe(true);
  });
  it.each([
    ["마운트 전", { mounted: false }], ["플랫폼 판정 전", { platform: null }], ["standalone 아님", { isStandalone: false }],
    ["자산 있음", { hasAssets: true }], ["이번 세션 닫음", { dismissed: true }],
  ] as const)("%s이면 숨김", (_n, patch) => expect(shouldShowConnectPrompt({ ...base, ...patch })).toBe(false));
});

describe("붙여넣기 분류·펼침", () => {
  it.each([["sync:abc", "sync"], ["share:K_L", "share"], [" s:K_L ", "share"], ["hello", "invalid"], ["  ", "empty"], ["", "empty"]] as const)("%j = %s", (t, k) => expect(classifyPastedCode(t)).toBe(k));
  it("실패(거부·빈 값·형식 아님)에서만 펼치고 성공 형식은 펼치지 않는다, 한번 펼치면 유지", () => {
    expect(nextManualOpen(false, "denied")).toBe(true);
    expect(nextManualOpen(false, "empty")).toBe(true);
    expect(nextManualOpen(false, "invalid")).toBe(true);
    expect(nextManualOpen(false, "share")).toBe(false);
    expect(nextManualOpen(false, "sync")).toBe(false);
    expect(nextManualOpen(true, "share")).toBe(true);
  });
});

describe("화면 계약", () => {
  it("주 버튼(brand)이 DOM 순서상 보조(secondary)보다 위, 하단 회색 글자 버튼은 없다", () => {
    const iStart = src.indexOf('data-testid="pwa-connect-start-empty"');
    const iPaste = src.indexOf('data-testid="pwa-connect-paste"');
    const iManual = src.indexOf('data-testid="pwa-connect-manual"');
    expect(iStart).toBeGreaterThan(0);
    expect(iStart).toBeLessThan(iPaste);
    expect(iPaste).toBeLessThan(iManual);
    expect(src).toMatch(/variant="brand"[^>]*\n[^>]*\n[^>]*onClick=\{handleStartEmpty\}/);
    expect(src).not.toContain("tap-row");
  });
  it("입력칸·가져오기는 항상 마운트 + 닫힘 inert·grid-rows-[0fr], transition-all 없음", () => {
    expect(src).toContain("inert={!manualOpen}");
    expect(src).toContain("grid-rows-[0fr] opacity-0");
    expect(src).toContain("motion-safe:transition-[grid-template-rows,opacity]");
    expect(src).not.toContain("transition-all");
  });
  it("키보드 대응 overflow-y-auto, testId 6종", () => {
    expect(src).toContain("overflow-y-auto");
    // 짧은 화면에서 위가 잘리지 않도록 루트는 justify-center 없이 내용 묶음에 my-auto
    const root = src.slice(src.indexOf('data-testid="pwa-connect-prompt"'), src.indexOf("my-auto"));
    expect(root).not.toContain("justify-center");
    expect(src).toContain("my-auto flex w-full flex-col items-center gap-6");
    for (const id of ["pwa-connect-prompt", "pwa-connect-start-empty", "pwa-connect-paste", "pwa-connect-manual", "pwa-connect-code-input", "pwa-connect-import"]) expect(src).toContain(`"${id}"`);
  });
  it("문구 불변: 제목·버튼·placeholder·INSTALL_COPY 참조", () => {
    for (const t of ["웹에서 쓰던 자산이 있나요?", "처음 사용해요 (빈 상태로 시작)", "코드 붙여넣기", "자산 가져오기", "또는 코드 직접 입력 (sync: 또는 share:)", "코드를 붙여넣었습니다.", "붙여넣기 권한이 없습니다. 코드를 직접 입력해주세요."]) expect(src).toContain(t);
    expect(src).toContain("INSTALL_COPY.launchSync : INSTALL_COPY.launchPlain");
    expect(INSTALL_COPY.launchSync).toBeTruthy();
  });
  it("sync: 코드는 기존대로 dismiss 후 #sync= 해시, 복원 코드는 importSharedByCode", () => {
    expect(src).toContain("window.location.hash = `${SYNC_HASH_PARAM}=${assetId}`");
    expect(src).toContain("await importSharedByCode(trimmed)");
  });
});

describe("GA·저장 키", () => {
  it("category 2개가 화면 제목에 매핑된다", () => {
    expect(featureTitleOf("feature_use", { category: "pwa_first_view" }, "home")).toBe("설치 앱 첫 화면");
    expect(featureTitleOf("feature_use", { category: "pwa_first_start" }, "home")).toBe("설치 앱 첫 화면·처음 시작");
  });
  it("노출은 렌더 조건 참일 때 ref로 1회, 누름은 주 버튼에서만, 새 이벤트명 0", () => {
    expect(src).toContain("viewTracked.current");
    expect(src).toContain('track("feature_use", { category: "pwa_first_view" })');
    expect(src).toContain('track("feature_use", { category: "pwa_first_start" })');
    expect(src.match(/track\(/g)?.length).toBe(2);
  });
  it("저장소는 기존 sessionStorage dismiss 키만, localStorage·새 키 0", () => {
    expect(src).not.toContain("localStorage");
    expect(src.match(/sessionStorage\.(set|get)Item/g)?.length).toBe(2);
    expect(src).toContain('"secretasset_pwa_connect_dismissed"');
  });
});
