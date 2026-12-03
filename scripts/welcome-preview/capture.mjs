// 웰컴 홈 미리보기 이미지 생성(#410 5.198). 실제 체험 홈(`/?trial=1`, 데모 데이터)을 375폭·DPR2로 찍어
// public/welcome/ 아래 WebP 4장(모바일·데스크톱 크롭 × 라이트·다크)을 다시 만든다. 이미지는 손으로 고치지 않는다.
// 사용: node scripts/welcome-preview/capture.mjs [기준 URL, 기본 http://localhost:3000]
//   - 로컬 `npm run build && npm start` 또는 preview URL에 대고 실행한다(운영 URL 금지 — 실제 사용자 지표에 섞이지 않게 ga-optout).
//   - Playwright는 이 저장소 의존성이 아니다. 전역 설치본을 쓴다(PLAYWRIGHT_MODULE로 경로 지정 가능).
// 재촬영 시점: 홈 Hero·도넛·범례 모양이나 체험 데모 값(demo-data.json)이 바뀌는 릴리스(qa가 체험 첫 화면과 비교).
// 확인: 찍은 Hero 순자산 = welcome-preview-data.json 순자산(C27) — 다르면 종료 코드 1.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "/opt/node22/lib/node_modules/playwright");
const sharp = require("sharp");

const BASE = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
const OUT = path.join(root, "public/welcome");
const WIDTH = 375;
/** 크롭 — mobile: 순자산 카드 위 12px부터 518px(웰컴 375 프레임 222×302 안쪽 210×290 = 축척 0.56), desktop: 맨 위부터 740px(1280 프레임 320×620 안쪽 308×608 = 축척 0.82).
 *  저장 폭 = 표시 폭 × 2(mobile 420, desktop 616 — welcome-home-preview.tsx PREVIEW_IMG와 같아야 한다, qa D-1 용량) */
const CROPS = { mobile: { fromHero: -12, height: 518, out: 420 }, desktop: { top: 0, height: 740, out: 616 } };

function previewNet() {
  const w = JSON.parse(fs.readFileSync(path.join(root, "src/app/(main)/_components/layout/onboarding/welcome-preview-data.json"), "utf8"));
  const fx = (c) => (c === "USD" ? w.exchangeRates.USD : c === "JPY" ? w.exchangeRates.JPY / 100 : 1);
  const stock = w.stocks.reduce((s, x) => s + x.quantity * x.currentPrice * fx(x.currency), 0);
  return Math.round(w.realEstateValue + stock + w.cryptoValue + w.cashValue - w.loanValue);
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? "/opt/pw-browsers/chromium" });
let exit = 0;
try {
  fs.mkdirSync(OUT, { recursive: true });
  for (const theme of ["dark", "light"]) {
    const ctx = await browser.newContext({ viewport: { width: WIDTH, height: 900 }, deviceScaleFactor: 2, colorScheme: theme, reducedMotion: "reduce" });
    await ctx.addCookies([{ name: "theme_mode", value: theme, url: BASE }]);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/?trial=1&ga-optout=1`, { waitUntil: "networkidle" });
    await page.waitForSelector("[data-testid=trial-banner]");
    await page.waitForSelector("[data-testid=home-donut] .recharts-pie");
    await page.waitForTimeout(1200);
    const m = await page.evaluate(() => {
      // 체험 띠는 미리보기에서 숨긴다(웰컴은 체험 전 화면). 홈 팁 카드도 숨긴다 — 첫 방문 안내라 미리보기 주인공이 아니다
      for (const s of ["[data-testid=trial-banner]", "[data-testid=home-tip]"]) document.querySelectorAll(s).forEach((e) => { e.style.display = "none"; });
      window.scrollTo(0, 0);
      const amount = [...document.querySelectorAll("p,span,div")].find((e) => e.children.length === 0 && /^[\d,]+원$/.test(e.textContent.trim()));
      let card = amount;
      while (card && !/\brounded-(xl|2xl|lg)\b/.test(card.className || "")) card = card.parentElement;
      const r = (card ?? amount).getBoundingClientRect();
      return { heroTop: Math.round(r.top + scrollY), net: Number(amount.textContent.replace(/[^\d]/g, "")) };
    });
    const expect = previewNet();
    if (Math.abs(m.net - expect) / expect > 0.01) {
      console.error(`[${theme}] Hero 순자산 ${m.net} ≠ welcome-preview-data ${expect} (±1% 밖, C27)`);
      exit = 1;
    }
    await page.waitForTimeout(300);
    for (const [kind, c] of Object.entries(CROPS)) {
      const y = "top" in c ? c.top : Math.max(0, m.heroTop + c.fromHero);
      const png = await page.screenshot({ clip: { x: 0, y, width: WIDTH, height: c.height }, fullPage: true });
      const file = path.join(OUT, `home-preview-${kind}-${theme}.webp`);
      await sharp(png).resize({ width: c.out }).webp({ quality: 82, effort: 6 }).toFile(file);
      console.log(`${path.relative(root, file)} ${fs.statSync(file).size}B y=${y} net=${m.net}`);
    }
    await ctx.close();
  }
} finally {
  await browser.close();
}
process.exit(exit);
