// 5.199 #413 — 성과 › 자산 변화 주 탭: 원인 줄 합 = Hero 증감(C150). 줄마다 따로 반올림한 1원 차·10원 미만으로 숨긴 줄 몫을 보이는 줄에 얹는다.
// C178 패턴표: 입금만·출금 동반·혼합·대출 상환 + qa 재현(1,000,000 + 334,573 + 319,997 vs Hero 1,654,569)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { AttributionDisplayItem } from "@/lib/report/asset-report";
import { computeAttributionView, mapWeekCauses, weekLineOf } from "../week-attribution";
import { CauseBlock, ChangeHero } from "../change-hero";
import { NOW_ISO, RICH_STEPS, buildScenario, deposit, loanRepay, stockBuy, withdraw, type Step } from "./week-fixtures";

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(NOW_ISO)); });
afterEach(() => vi.useRealTimers());

const item = (key: string, amount: number, estimated = false) => ({ key, amount, ...(estimated ? { estimated } : {}) }) as unknown as AttributionDisplayItem;
type Mapped = ReturnType<typeof mapWeekCauses>;
const sumOf = (m: Mapped) => m.causes.reduce((s, c) => s + c.amount, 0);
const byKey = (m: Mapped) => Object.fromEntries(m.causes.map((c) => [c.key, c.amount])) as Record<string, number>;

/** 화면 문자열 단계(C150) — Hero 증감 글자와 원인 줄 글자를 읽어 합을 비교 */
const num = (s: string) => Number(s.replace(/[^\d-]/g, ""));
function shown(delta: number, mapped: Mapped) {
  const html = renderToStaticMarkup(<><ChangeHero title="최근 7일" delta={delta} pct={null} contentKey="week" /><CauseBlock scope="week" mapped={mapped} estimatedLabel="추정" /></>);
  const hero = html.match(/data-testid="change-hero-delta"[^>]*>([^<]+)</)![1];
  const rows = [...html.matchAll(/data-testid="cause-row"[\s\S]*?font-bold tabular-nums[^"]*">([^<]+)</g)].map((m) => m[1]);
  const more = html.match(/data-testid="cause-more" data-value="(-?\d+)"/);
  return { hero: num(hero), rows: rows.map(num), more: more ? Number(more[1]) : 0, rowText: rows };
}

describe("qa 재현 — 행별 반올림 1원 차", () => {
  // Hero 1,654,569 / 줄 순유입 1,000,000 · 시세 334,573 · 환율 319,997 (합 1,654,570, 기록 안 된 변화 −1 → 10원 미만이라 숨김)
  const DELTA = 1_654_569.4;
  const view = { attr: { deltaNet: DELTA } as never, causes: [item("income", 1_000_000), item("price:stock", 200_000.3), item("price:crypto", 134_573.1), item("fx", 319_996.6, true)] };
  it("엔진: 줄 합 = round(Hero), 순유입은 기록 금액 그대로, 1원은 시세(같은 부호 없음 → 시세·환율 중 절대값 최대)에", () => {
    const m = mapWeekCauses(view);
    expect(byKey(m)).toEqual({ price: 334_572, fx: 319_997, income: 1_000_000 });
    expect(sumOf(m)).toBe(1_654_569);
    expect(m.causes.find((c) => c.key === "fx")?.estimated).toBe(true); // 추정 표시 그대로
  });
  it("화면 문자열: Hero 글자 = 원인 줄 글자 합", () => {
    const m = mapWeekCauses(view);
    const s = shown(DELTA, m);
    expect(s.hero).toBe(1_654_569);
    expect(s.rows.reduce((a, b) => a + b, 0) + (s.rows.length < m.causes.length ? s.more : 0)).toBe(s.hero);
    expect(s.rowText).toEqual(["+1,000,000원", "+334,572원", "+319,997원"]);
  });
});

describe("숨긴 몫 얹기 규칙", () => {
  it("10원 이상 잔차는 종전대로 기록 안 된 변화 줄(다른 줄 값 변화 0)", () => {
    const m = mapWeekCauses({ attr: { deltaNet: 1_005_000 } as never, causes: [item("price:stock", 1_000_000)] });
    expect(m.causes).toEqual([{ key: "price", amount: 1_000_000, estimated: false }, { key: "unrecorded", amount: 5_000, estimated: false }]);
  });
  it("기록 안 된 변화 줄이 보이면 숨긴 환율 7원은 그 줄에", () => {
    const m = mapWeekCauses({ attr: { deltaNet: 1_505_007 } as never, causes: [item("price:stock", 1_000_000), item("fx", 7), item("unrecorded", 505_000)] });
    expect(byKey(m)).toEqual({ price: 1_000_000, unrecorded: 505_007 });
    expect(sumOf(m)).toBe(1_505_007);
  });
  it("같은 부호 줄 우선: −3원은 음수 시세·환율 중 절대값 최대(환율 −40,000)에, 양수 시세는 그대로", () => {
    const m = mapWeekCauses({ attr: { deltaNet: 59_997 } as never, causes: [item("price:stock", 100_000), item("fx", -40_000), item("price:realEstate", -3)] });
    expect(byKey(m)).toEqual({ price: 100_000, fx: -40_003 });
    expect(sumOf(m)).toBe(59_997);
  });
  it("시세·평가·환율 줄이 없으면 순유입에(대출 상환만 있는 주 등)", () => {
    const m = mapWeekCauses({ attr: { deltaNet: 2_000_001 } as never, causes: [item("income", 2_000_000), item("price:stock", 1.4)] });
    expect(byKey(m)).toEqual({ income: 2_000_001 });
  });
  it("배당 입금 줄은 기록값이라 얹지 않는다", () => {
    const m = mapWeekCauses({ attr: { deltaNet: 150_004 } as never, causes: [item("dividend", 50_000), item("price:stock", 100_000), item("fx", 4)] });
    expect(byKey(m)).toEqual({ price: 100_004, dividend: 50_000 });
  });
  it("배당 입금만 보이면 얹을 줄이 없어 그대로(종전과 같음)", () => {
    const m = mapWeekCauses({ attr: { deltaNet: 50_004 } as never, causes: [item("dividend", 50_000), item("fx", 4)] });
    expect(byKey(m)).toEqual({ dividend: 50_000 });
  });
  it("1만 경계: |Hero| < 1만이면 줄 0개(종전), 1만 이상이면 합 = Hero", () => {
    expect(mapWeekCauses({ attr: { deltaNet: 9_999.4 } as never, causes: [item("price:stock", 9_990.3), item("fx", 9.1)] }).causes).toEqual([]);
    const m = mapWeekCauses({ attr: { deltaNet: 10_000.4 } as never, causes: [item("price:stock", 9_990.6), item("fx", 9.4)] });
    expect(byKey(m)).toEqual({ price: 10_000 });
  });
});

describe("C178 실사용 거래 패턴 — 줄 합 = Hero, 기록 금액 줄은 그대로", () => {
  const view = (steps: Step[]) => computeAttributionView({ ...buildScenario(steps), sinceDate: "2026-11-05" })!;
  // 기대값(4.79 week-causes T11 표와 같음 — 이 픽스처에는 반올림 잔차가 없어 얹기 전후 같다)
  const patterns: [string, Step[], Record<string, number>][] = [
    ["입금만", [deposit("2026-11-08", 3_000_000)], { price: 1_309_840, fx: 162_400, income: 3_000_000 }],
    ["출금 동반(출금 → 같은 날 매수)", [withdraw("2026-11-08", 3_590_000), stockBuy("2026-11-08", "s_sam", 50, 71800)], { price: 1_429_840, fx: 162_400 }],
    ["대출 상환(출금 → 상환)", [withdraw("2026-11-08", 5_000_000), loanRepay("2026-11-08", 5_000_000)], { price: 1_309_840, fx: 162_400 }],
  ];
  it.each(patterns)("%s", (_n, steps, expected) => {
    const v = view(steps);
    const m = mapWeekCauses(v);
    expect(byKey(m)).toEqual(expected);
    expect(sumOf(m)).toBe(Math.round(v.attr.deltaNet));
  });
  it("혼합(풍부한 7일): 줄 합 = Hero, 각 줄은 그룹 반올림값에서 숨긴 몫(10원 미만 × 숨긴 줄 수) 안", () => {
    const v = view(RICH_STEPS);
    const m = mapWeekCauses(v);
    expect(sumOf(m)).toBe(Math.round(v.attr.deltaNet));
    for (const c of m.causes) {
      const group = v.causes.filter((i) => weekLineOf(i.key) === c.key).reduce((s, i) => s + i.amount, 0);
      expect(Math.abs(c.amount - Math.round(group))).toBeLessThan(c.key === "unrecorded" ? 10_000 : 10 * 7);
    }
  });
});

describe("무작위 스윕(1만 이상) — 줄 합 = round(Hero), 바뀌는 줄은 최대 1개·숨긴 몫만큼", () => {
  it("2,000회", () => {
    let seed = 413;
    const rnd = () => ((seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31) / 2 ** 31);
    const KEYS = ["price:stock", "price:crypto", "price:realEstate", "fx", "income", "debt", "dividend"];
    for (let n = 0; n < 2000; n++) {
      const causes = KEYS.filter(() => rnd() < 0.6).map((k) => item(k, (rnd() < 0.3 ? rnd() * 20 : rnd() * 3_000_000) * (rnd() < 0.3 ? -1 : 1)));
      const raw = causes.reduce((s, c) => s + c.amount, 0) + (rnd() < 0.5 ? (rnd() - 0.5) * 2 : 0);
      const m = mapWeekCauses({ attr: { deltaNet: raw } as never, causes });
      if (Math.abs(Math.round(raw)) < 10_000) continue;
      const onlyDividend = m.causes.every((c) => c.key === "dividend");
      if (!onlyDividend) expect(sumOf(m)).toBe(Math.round(raw));
      // 줄별 반올림값 대비 바뀐 줄 수 ≤ 1(기록 안 된 변화는 항등식 줄이라 제외)
      const changed = m.causes.filter((c) => c.key !== "unrecorded" && c.key !== "dividend").filter((c) => {
        const g = causes.filter((i) => weekLineOf(i.key) === c.key).reduce((s, i) => s + i.amount, 0);
        return c.amount !== Math.round(g);
      });
      expect(changed.length).toBeLessThanOrEqual(1);
    }
  });
});
