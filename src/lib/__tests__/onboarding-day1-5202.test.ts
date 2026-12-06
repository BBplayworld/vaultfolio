// 5.202 #420 첫날 안내 정리 — 코치마크 렌더 중단·첫 저장 당일 홈 팁 숨김. node 환경: grep·store 동작
import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const track = vi.fn();
vi.mock("@/lib/analytics/ga", () => ({ track: (...a: unknown[]) => track(...a) }));

import { tutorialStore } from "@/stores/tutorial/tutorial-store";
import { STORAGE_KEYS, readTutorialStatus } from "@/lib/local-storage";

const SRC_ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.resolve(SRC_ROOT, rel), "utf8");
const PAGE = read("app/(main)/page.tsx");
const DASH = read("app/(main)/_components/views/home/dashboard.tsx");

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) { if (f !== "__tests__") walk(p, out); }
    else if (/\.tsx?$/.test(f)) out.push(p);
  }
  return out;
}

beforeEach(() => {
  track.mockClear();
  const m = new Map<string, string>();
  vi.stubGlobal("window", {});
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
  });
});

describe("코치마크 렌더 중단", () => {
  it("page.tsx에 TutorialOverlay 렌더·import 0, tutorial-complete-step 리스너 0", () => {
    expect(PAGE).not.toContain("TutorialOverlay");
    expect(PAGE).not.toContain("tutorial-complete-step");
    expect(PAGE).not.toContain("completeStep");
  });
  it("앱 어디에서도 TutorialOverlay를 렌더하지 않고 tutorial-complete 이벤트를 받는 곳이 없다", () => {
    for (const f of walk(SRC_ROOT)) {
      const s = readFileSync(f, "utf8");
      if (f.endsWith("tutorial-overlay.tsx")) continue;
      expect(s, f).not.toMatch(/<TutorialOverlay\b/);
      expect(s, f).not.toMatch(/addEventListener\(\s*["']tutorial-complete/);
    }
  });
  it("GA tutorial_*를 보내는 completeStep·startWaiting 호출처는 store·오버레이 밖에 없다(인증카드 공유 이벤트는 받는 곳 0)", () => {
    for (const f of walk(SRC_ROOT)) {
      if (/stores[\\/]tutorial[\\/]|tutorial-overlay\.tsx$/.test(f)) continue;
      expect(readFileSync(f, "utf8"), f).not.toMatch(/completeStep|startWaiting/);
    }
  });
  it("initTutorial은 GA를 보내지 않고 기존 tutorialStatus 값을 그대로 읽는다(롤백 시 남은 단계부터)", () => {
    const saved = { 1: "done", 2: "pending", 3: "pending", 4: "pending", 5: "pending" };
    localStorage.setItem(STORAGE_KEYS.tutorialStatus, JSON.stringify(saved));
    tutorialStore.getState().initTutorial();
    expect(tutorialStore.getState().activeStep).toBe(3);
    expect(readTutorialStatus()).toEqual(saved);
    expect(localStorage.getItem(STORAGE_KEYS.tutorialStatus)).toBe(JSON.stringify(saved));
    expect(track).not.toHaveBeenCalled();
  });
});

describe("첫 저장 당일 홈 팁 숨김", () => {
  it("HomeTipBox 렌더는 1곳, headerChange !== null일 때만(지수 종가 줄과 같은 판정)", () => {
    expect(DASH.match(/<HomeTipBox\b/g)?.length).toBe(1);
    expect(DASH).toMatch(/\{headerChange !== null && \(\s*<div [^>]*className=\{`lg:col-span-2 empty:hidden[^>]*>\s*<HomeTipBox marketLine=\{marketLine\} \/>/);
    expect(DASH).toContain("marketLineState({ hasHeaderChange: headerChange !== null,");
    // 새 판정 함수 없음 — headerChange는 Hero와 같은 useHeaderNetChange 1회
    expect(DASH.match(/= useHeaderNetChange\(\)/g)?.length).toBe(1);
  });
  it("2일째 이후(headerChange 있음)는 main과 같은 props — 팁 우선순위·결산 팁은 HomeTipBox·pickHomeTip이 그대로 판정", () => {
    const box = read("app/(main)/_components/views/home/home-tip-box.tsx");
    expect(box).toContain("export function HomeTipBox({ marketLine = \"off\" }: { marketLine?: MarketLineState })");
    expect(box).not.toMatch(/headerChange|firstSaveDay/);
  });
});
