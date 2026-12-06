// 5.238 팔레트 3색 단색 A안 — CSS 별칭이 MAIN_PALETTE와 같은 값, Hero 막대·잠금 링/PIN 점은 다크 한정 단색(신규 hex·그라데이션 0)
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MAIN_PALETTE } from "../theme";

const root = path.join(__dirname, "../../");
const read = (p: string) => readFileSync(path.join(root, p), "utf8");
const css = read("app/globals.css");
const norm = (h: string) => h.slice(0, 7).toLowerCase(); // [3]은 8자리(#d6b72eff) → 6자리
const alias = (n: string) => new RegExp(`--accent-${n}:\\s*(#[0-9a-fA-F]{6,8})`).exec(css)?.[1];

describe("--accent-* ↔ MAIN_PALETTE 동기화", () => {
  it("파랑[0]·하늘파랑[9]·노랑[3]·빨강[1]", () => {
    expect(norm(alias("blue")!)).toBe(norm(MAIN_PALETTE[0]));
    expect(norm(alias("sky")!)).toBe(norm(MAIN_PALETTE[9]));
    expect(norm(alias("yellow")!)).toBe(norm(MAIN_PALETTE[3]));
    expect(norm(alias("red")!)).toBe(norm(MAIN_PALETTE[1]));
  });
});

const hero = read("app/(main)/_components/views/home/dashboard.tsx");
const lock = read("app/(main)/_components/pwa/pwa-lock-screen.tsx");

describe("순자산 Hero 상단 막대", () => {
  it("2px 단색 3분할(파랑 60·하늘 25·노랑 15), 다크 한정, 장식 숨김", () => {
    expect(hero).toContain('data-testid="hero-accent-bar"');
    expect(hero).toMatch(/hero-accent-bar[\s\S]{0,200}h-0\.5/);
    expect(hero).toMatch(/hero-accent-bar[\s\S]{0,200}dark:flex/);
    expect(hero).toMatch(/hero-accent-bar[\s\S]{0,200}aria-hidden/);
    for (const c of ["--accent-blue", "--accent-sky", "--accent-yellow"]) expect(hero).toContain(c);
    expect(hero).not.toContain("--accent-red"); // 금액 화면에 빨강 장식 0
  });
});

describe("잠금 화면 링·PIN 점", () => {
  it("자물쇠 단색 링(파랑·노랑·빨강 각 1/3), 다크 한정", () => {
    expect(lock).toContain('data-testid="lock-ring"');
    for (const c of ["--accent-blue", "--accent-yellow", "--accent-red"]) expect(lock).toContain(c);
    expect(lock).toMatch(/relative grid size-8 place-items-center dark:size-11/);
  });
  it("PIN 점 색 순서 파랑·노랑·빨강·하늘, 빈 점은 현행", () => {
    const m = lock.match(/PIN_DOT_COLORS = \[(.*)\];/)!;
    expect(m[1].match(/--accent-(\w+)/g)).toEqual(["--accent-blue", "--accent-yellow", "--accent-red", "--accent-sky"]);
    expect(lock).toContain("bg-muted-foreground/30");
  });
  it("신규 hex·그라데이션·blur 0", () => {
    for (const src of [lock, hero.slice(hero.indexOf("hero-accent-bar") - 100, hero.indexOf("hero-accent-bar") + 900)]) {
      expect(src).not.toMatch(/#[0-9a-fA-F]{6}/);
      expect(src).not.toMatch(/gradient|backdrop-blur|\bblur-|radial/);
    }
  });
});
