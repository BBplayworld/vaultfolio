// 5.241 #523 — iPhone PWA: 알약 축소 미동작(nav 늦은 마운트·컨테이너 스크롤·키보드 오판) + 시트 하단 여유
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { clampScroll, isKeyboardResize, KEYBOARD_MIN_PX } from "../pwa/pill-shrink";
import { MODAL_SHELL } from "../../components/ui/modal-shell";

const SRC = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(SRC, rel), "utf8");
const nav = read("app/(main)/_components/pwa/bottom-nav.tsx");
const hook = read("app/(main)/_components/pwa/use-pill-shrink.ts");
const fab = read("app/(main)/_components/layout/floating/floating-add-button.tsx");

describe("알약 축소 훅 — 원인 방어", () => {
  it("nav가 늦게 마운트돼도 훅이 다시 붙는다: enabled가 웰컴가이드 여부를 포함하고 훅이 early return보다 앞", () => {
    expect(nav).toMatch(/usePillShrink\(navRef, [^)]*!isWelcomeGuide/);
    expect(nav.indexOf("usePillShrink(")).toBeLessThan(nav.indexOf("if (!mounted) return null"));
    expect(nav.indexOf("const isWelcomeGuide")).toBeLessThan(nav.indexOf("usePillShrink("));
  });
  it("window뿐 아니라 내부 스크롤 컨테이너 스크롤도 capture로 받는다", () => {
    expect(hook).toMatch(/addEventListener\("scroll", onScroll, \{ passive: true, capture: true \}\)/);
    expect(hook).toContain("scrollTop");
  });
  it("키보드 판정은 높이 감소 임계(120px) 이상일 때만", () => {
    expect(KEYBOARD_MIN_PX).toBe(120);
    expect(isKeyboardResize(844, 844)).toBe(false);
    expect(isKeyboardResize(844, 800)).toBe(false);
    expect(isKeyboardResize(844, 500)).toBe(true);
    expect(hook).toContain("isKeyboardResize(");
  });
  it("rubber band 값 클램프", () => {
    expect(clampScroll(-40, 2000)).toBe(0);
    expect(clampScroll(2100, 2000)).toBe(2000);
    expect(clampScroll(300, 2000)).toBe(300);
  });
});

describe("시트 하단 여유 — 모바일(비PC)만 홈 바 + 40px, PC는 기존 값", () => {
  const SA = "var(--sa-bottom,env(safe-area-inset-bottom))";
  const BAR = `max(${SA},34px)`; // iOS 홈 바 최소값 보장: viewport-fit 미설정 시 env()가 0이어도 34px 확보
  const MOB = "[html:not([data-device=pc])_&]";
  it("FAB 시트 본문: PC 기존 16px, 모바일 가산", () => {
    expect(fab).toContain(`pb-[max(16px,${SA})]`);
    expect(fab).toContain(`${MOB}:pb-[calc(${BAR}+40px)]`);
  });
  it("ModalShell(입력 레이어): 푸터·본문 끝 여유는 홈 바 + 12px만(+40 가산 제거), PC 기존 값 유지", () => {
    const END = `${MOB}:pb-[calc(${BAR}+12px)]`;
    expect(MODAL_SHELL.footer).toContain(`pb-[max(12px,${SA})]`);
    expect(MODAL_SHELL.footer).toContain(END);
    expect(MODAL_SHELL.body).toContain(END);
    expect(MODAL_SHELL.body).toContain(`${MOB}:has-[[data-slot=modal-footer]]:pb-0`);
    expect(MODAL_SHELL.footer + MODAL_SHELL.body).not.toContain("+40px");
  });
});

describe("F3 가로 스크롤은 무시", () => {
  it("내부 컨테이너 scrollTop이 바뀌지 않은 scroll 이벤트는 건너뛴다", () => {
    expect(hook).toContain("lastTop");
    expect(hook).toMatch(/scrollTop === lastTop/);
  });
});

describe("자산 업데이트 시트 — 선택·콜아웃 차단, 눌림 면 동심 radius(5.241 대표 피드백)", () => {
  it("시트 루트에 select-none·touch-callout none, 입력 필드는 선택 가능", () => {
    expect(fab).toContain("select-none");
    expect(fab).toContain("[-webkit-touch-callout:none]");
    expect(fab).toContain("[&_input]:select-text");
    expect(fab).toContain("[&_textarea]:select-text");
    expect(fab).toContain("[&_[contenteditable]]:select-text");
  });
  it("목록은 안쪽 여백 p-1(시트 면과 행 사이), 행은 rounded-lg(목록 16 − 4 = 12) — 눌림 면이 직사각형으로 꽉 차지 않는다", () => {
    expect((fab.match(/overflow-hidden rounded-xl bg-card p-1 shadow-xs/g) ?? []).length).toBe(2);
    const rows = fab.match(/relative flex min-h-\[52px\] w-full items-center gap-3 rounded-lg px-3/g) ?? [];
    expect(rows.length).toBe(4); // 업데이트 행·자산 추가 토글·미보유 행·매수·매도 행
  });
});

describe("입력 레이어 하나의 스크롤·세로 확장(모바일 한정, 5.241 대표 피드백)", () => {
  const MOB = "[html:not([data-device=pc])_&]";
  it("푸터는 모바일에서 sticky 해제(본문 끝에 이어 붙음), 페이드 숨김, PC sticky 유지", () => {
    expect(MODAL_SHELL.footer).toContain("sticky bottom-0");
    expect(MODAL_SHELL.footer).toContain(`${MOB}:static`);
    expect(MODAL_SHELL.footer).toContain(`${MOB}:before:hidden`);
  });
  it("모바일 레이어 상한 100dvh-24px(기존 48px에서 확대), 데스크톱 90dvh 유지", () => {
    expect(MODAL_SHELL.content).toContain(`max-sm:${MOB}:max-h-[calc(100dvh-24px)]`);
    expect(MODAL_SHELL.content).toContain("sm:max-h-[90dvh]");
  });
  it("스크린샷 가져오기 5곳: 모바일에서 안쪽 목록은 자체 스크롤 없이 본문 하나만 스크롤", () => {
    for (const f of ["trade/crypto-trade-screenshot-import", "trade/trade-screenshot-import", "asset-update/screenshot/crypto-screenshot-import", "asset-update/screenshot/stock-screenshot-import", "asset-update/screenshot/cash-screenshot-import", "asset-update/screenshot/loan-screenshot-import"]) {
      const src = read(`app/(main)/_components/forms/${f}.tsx`);
      expect(src, f).toMatch(/max-h-\[(45|50)vh\] overflow-y-auto[^"]*max-sm:max-h-none max-sm:overflow-visible/);
    }
  });
});

describe("tap-row는 scale 없이 면만(G4) — 같은 행에 tap 단독 토큰 금지(qa F4)", () => {
  it("앱 전체 tsx에서 tap-row와 bare tap이 함께 붙은 줄 0", () => {
    const bad: string[] = [];
    const walk = (dir: string) => {
      for (const n of readdirSync(dir)) {
        if (n === "__tests__" || n === "node_modules") continue;
        const f = path.join(dir, n);
        if (statSync(f).isDirectory()) walk(f);
        else if (f.endsWith(".tsx")) readFileSync(f, "utf8").split("\n").forEach((l, i) => { if (l.includes("tap-row") && /(^|[\s"'`])tap(?=[\s"'`]|$)/.test(l)) bad.push(`${path.relative(SRC, f)}:${i + 1}`); });
      }
    };
    walk(SRC);
    expect(bad).toEqual([]);
  });
});
