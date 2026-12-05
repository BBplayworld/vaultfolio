// 5.221 다크 destructive 채움 버튼 대비 — 흰 글자 4.5:1 이상(5.219 ui-review 재검수: 기존 destructive/60 합성은 ~4.3:1).
// globals.css 토큰을 파싱해 oklch → 선형 sRGB → 상대 휘도로 계산한다. 라이트 값은 --destructive와 같아 변화 0이어야 한다.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const css = readFileSync(join(__dirname, "../../app/globals.css"), "utf8");
const block = (sel: string) => css.slice(css.indexOf(`${sel} {`), css.indexOf("}", css.indexOf(`${sel} {`)));
const token = (b: string, name: string): [number, number, number] => {
  const m = b.match(new RegExp(`--${name}:\\s*oklch\\(([\\d.]+) ([\\d.]+) ([\\d.]+)\\)`));
  if (!m) throw new Error(`token ${name} 없음`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
};

function linear([L, C, h]: [number, number, number]): number[] {
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((x) => Math.max(0, Math.min(1, x)));
}
const lum = ([r, g, b]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const contrastOnWhite = (rgb: number[]) => 1.05 / (lum(rgb) + 0.05);
const over = (fg: number[], bg: number[], a: number) => fg.map((v, i) => v * a + bg[i] * (1 - a));

describe("destructive 채움 토큰 대비", () => {
  const root = block(":root");
  const dark = block(".dark");
  it("다크 --destructive-fill: 흰 글자 4.5:1 이상, hover(90% 합성, popover 위)도 4.5 이상", () => {
    const fill = linear(token(dark, "destructive-fill"));
    expect(contrastOnWhite(fill)).toBeGreaterThanOrEqual(4.5);
    const popover = linear(token(dark, "popover"));
    expect(contrastOnWhite(over(fill, popover, 0.9))).toBeGreaterThanOrEqual(4.5);
  });
  it("기준선 확인: 기존 destructive/60 합성은 4.5 미달이었다(popover 위)", () => {
    const old = over(linear(token(dark, "destructive")), linear(token(dark, "popover")), 0.6);
    expect(contrastOnWhite(old)).toBeLessThan(4.5);
  });
  it("라이트 --destructive-fill = --destructive(변화 0), 흰 글자 4.5 이상", () => {
    expect(token(root, "destructive-fill")).toEqual(token(root, "destructive"));
    expect(contrastOnWhite(linear(token(root, "destructive-fill")))).toBeGreaterThanOrEqual(4.5);
  });
  it("button·badge destructive는 --destructive-fill을 쓰고 destructive/60 합성은 없다", () => {
    for (const f of ["button", "badge"]) {
      const src = readFileSync(join(__dirname, `../../components/ui/${f}.tsx`), "utf8");
      expect(src).toContain("bg-destructive-fill");
      expect(src).not.toContain("dark:bg-destructive/60");
    }
  });
});
