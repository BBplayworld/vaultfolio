// 5.238 #517 qa C64 — 진입 애니메이션이 끝난 뒤 부모에 transform 효과가 남아 position:fixed 자손(맨 위로 가기)의 기준 박스가 바뀌던 회귀 방지
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(__dirname, "../..");
const css = readFileSync(path.join(SRC, "app/globals.css"), "utf8");

describe("진입 애니메이션 fill-mode", () => {
  it("tap-enter를 쓰는 모든 animation 선언은 both·forwards가 아니라 backwards", () => {
    const decls = [...css.matchAll(/animation:\s*(tap-enter[^;]*);/g)].map((m) => m[1]);
    expect(decls.length).toBeGreaterThanOrEqual(4);
    for (const d of decls) {
      expect(d, d).not.toMatch(/\b(both|forwards)\b/);
      expect(d, d).toContain("backwards");
    }
  });
  it("tap-check(체크 표시)도 종료 후 효과를 남기지 않는다", () => {
    expect(css.match(/animation:\s*tap-check[^;]*;/)?.[0]).not.toMatch(/\b(both|forwards)\b/);
  });
  it("소스에 animation-fill-mode both·forwards 인라인 진입이 view-enter·stagger-in 클래스와 같이 쓰이지 않는다", () => {
    const walk = (d: string, out: string[] = []): string[] => {
      for (const n of readdirSync(d)) {
        const p = path.join(d, n);
        if (statSync(p).isDirectory()) { if (n !== "__tests__") walk(p, out); } else if (/\.tsx$/.test(n)) out.push(p);
      }
      return out;
    };
    const bad = walk(SRC).filter((f) => { const s = readFileSync(f, "utf8"); return /(view-enter|stagger-in|tap-enter)/.test(s) && /animation-fill-mode:\s*(both|forwards)/.test(s); });
    expect(bad).toEqual([]);
  });
});

describe("레거시 누름 scale 잔존 0 (qa §23)", () => {
  const walk = (d: string, out: string[] = []): string[] => {
    for (const n of readdirSync(d)) {
      const p = path.join(d, n);
      if (statSync(p).isDirectory()) { if (n !== "__tests__") walk(p, out); } else if (/\.tsx?$/.test(n)) out.push(p);
    }
    return out;
  };
  it("active:scale·active:not-disabled:scale·group-active:scale 0줄(PC 하단 내비 active:scale-95만 보호 유지)", () => {
    const hits = walk(SRC)
      .filter((f) => !f.endsWith("pwa/bottom-nav.tsx"))
      .filter((f) => /(?:group-)?(?:motion-safe:)?active:(?:not-disabled:)?scale-/.test(readFileSync(f, "utf8")))
      .map((f) => path.relative(SRC, f));
    expect(hits).toEqual([]);
  });
});

describe("소형 버튼은 등급(tap-icon)·둥근 눌림 면", () => {
  const rd = (r: string) => readFileSync(path.join(SRC, "app/(main)/_components", r), "utf8");
  it("홈 팁 닫기·환차손익 보기·설명 보기 = tap tap-icon", () => {
    expect(rd("views/home/home-tip-box.tsx")).toMatch(/data-testid="home-tip-close"\s+className="tap tap-icon /);
    expect(rd("views/detail/tabs/stock-tab.tsx")).toMatch(/aria-label="환차손익 보기"[\s\S]{0,300}className="tap tap-icon /);
    expect(rd("views/activity/profit-chart.tsx")).toMatch(/aria-label="환차손익 보기"[\s\S]{0,300}className="tap tap-icon /);
    expect(rd("layout/ui/info-hint.tsx")).toMatch(/aria-label="설명 보기"[\s\S]{0,300}className="tap tap-icon /);
  });
  it("내 선택 토글은 눌림 면에 radius(rounded-md)", () => {
    expect(rd("views/activity/grow-pick-panel.tsx")).toMatch(/className="tap-row relative [^"]*rounded-md/);
  });
});
