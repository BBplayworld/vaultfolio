import { describe, it, expect } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

// #418 C1: 죽은 설치 배너 삭제·상단 바 설치 아이콘 누름 GA(기존 feature_use category, 새 이벤트 이름 0)
const SRC = path.resolve(__dirname, "../..");
const PWA = path.join(SRC, "app/(main)/_components/pwa");

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(n) && !p.includes("__tests__")) out.push(p);
  }
  return out;
}

describe("PWA 설치 정리(#418 C1)", () => {
  it("pwa-install-banner.tsx는 삭제되고 참조·전용 키 읽기 코드가 0이다", () => {
    expect(existsSync(path.join(PWA, "pwa-install-banner.tsx"))).toBe(false);
    const hits = walk(SRC).filter((f) => /PwaInstallBanner|pwa-install-banner|secretasset_pwa_banner_dismissed/.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });

  it("상단 바 설치 아이콘은 누를 때 install_icon_tap을 보내고 설치 흐름을 그대로 연다", () => {
    const src = readFileSync(path.join(PWA, "pwa-install-button.tsx"), "utf8");
    expect(src).toContain('track("feature_use", { category: "install_icon_tap" });');
    expect(src).toMatch(/install_icon_tap[\s\S]*onClick\(\);/);
  });
});
