// 5.238 #512 확장 — 인증카드 팔레트가 MAIN_PALETTE 인덱스 참조 7색(신규 hex 0), 라벨 4.5:1, 빨강은 3번째(앞 3색=홈 3색)
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as theme from "../theme";
import { MAIN_PALETTE, SHARE_SAFE_PALETTE, SHARE_ETC_COLOR, SHARE_PIN_COLOR, darkenColor, pickDonutLabelColor } from "../theme";

const norm = (h: string) => h.slice(0, 7).toLowerCase();
const lum = (hex: string) => {
  const h = hex.replace("#", "").slice(0, 6);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe("SHARE_SAFE_PALETTE", () => {
  it("MAIN_PALETTE [0,3,1,5,4,8,9] 7색(6자리 정규화 일치)", () => {
    expect(SHARE_SAFE_PALETTE).toHaveLength(7);
    expect(SHARE_SAFE_PALETTE.map(norm)).toEqual([0, 3, 1, 5, 4, 8, 9].map((i) => norm(MAIN_PALETTE[i])));
  });
  it("구 10색(핑크·퍼플·마젠타·라임·시안·앰버·오렌지·코랄) hex가 소스에 없다", () => {
    const src = readFileSync(path.join(__dirname, "../theme.ts"), "utf8");
    for (const h of ["5B7CFA", "FF4D8D", "00C795", "A855F7", "FF7A2F", "12B5E5", "84CC16", "F5A623", "D946EF", "FF5A5A"]) expect(src.toUpperCase()).not.toContain(h);
    expect("PORTFOLIO_PALETTE" in theme).toBe(false);
  });
  it("라벨(도넛 조각 글자) 7색 모두 ≥4.5:1", () => {
    for (const c of SHARE_SAFE_PALETTE) expect(contrast(c, pickDonutLabelColor(c))).toBeGreaterThanOrEqual(4.5);
  });
  it("흰·검정 캡처 배경 대비: 다크(검정) ≥3.0, 라이트(흰) ≥1.95", () => {
    for (const c of SHARE_SAFE_PALETTE) {
      expect(contrast(c, "#000000")).toBeGreaterThanOrEqual(3.0);
      expect(contrast(c, "#ffffff")).toBeGreaterThanOrEqual(1.95);
    }
  });
  it("darkenColor 후 상대휘도 < 0.45 전수(ETF 배지 흰 글자)", () => {
    for (const c of SHARE_SAFE_PALETTE) expect(lum(darkenColor(c))).toBeLessThan(0.45);
  });
  it("빨강(MAIN_PALETTE[1])은 3번째, 앞 3색 = 홈 3색(인디고·황금·빨강)", () => {
    const red = norm(MAIN_PALETTE[1]);
    expect(SHARE_SAFE_PALETTE.map(norm).indexOf(red)).toBe(2);
    expect(SHARE_SAFE_PALETTE.slice(0, 3).map(norm)).toEqual([0, 3, 1].map((i) => norm(MAIN_PALETTE[i])));
  });
  it("3~6항목 도넛(원형)에서 하늘과 인디고가 이웃하지 않는다", () => {
    const sky = norm(MAIN_PALETTE[9]);
    const indigo = norm(MAIN_PALETTE[0]);
    for (const n of [3, 4, 5, 6]) {
      const cols = SHARE_SAFE_PALETTE.slice(0, n).map(norm);
      for (let i = 0; i < n; i++) {
        const pair = [cols[i], cols[(i + 1) % n]];
        expect(pair.includes(sky) && pair.includes(indigo)).toBe(false);
      }
    }
  });
  it("압정 = MAIN_PALETTE[1], '그 외' #8E8E93 불변", () => {
    expect(norm(SHARE_PIN_COLOR)).toBe(norm(MAIN_PALETTE[1]));
    expect(SHARE_ETC_COLOR).toBe("#8E8E93");
  });
});

describe("share-card 배선", () => {
  const card = readFileSync(path.join(__dirname, "../../app/(main)/_components/header-menu/share/share-card.tsx"), "utf8");
  it("압정은 SHARE_PIN_COLOR, 팔레트 순환은 SHARE_SAFE_PALETTE.length(7)", () => {
    expect(card).toContain("TAG_PIN_COLOR = SHARE_PIN_COLOR");
    expect(card).toContain("SHARE_SAFE_PALETTE[i % SHARE_SAFE_PALETTE.length]");
    expect(card).not.toContain("PORTFOLIO_PALETTE");
  });
});
