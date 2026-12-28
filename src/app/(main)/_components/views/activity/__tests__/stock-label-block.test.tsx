// #239 [5.125 재설계 5차 5b] 내 자산 불리기 블록 렌더 — 종합 카드(라벨 3행·기준 4칸)·내 종목(묶음·행 2줄)·점검 한 장·기본 주기.
// 값 계산은 grow-board.test.ts, 저장 동작은 use-stock-labels.test.ts
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { Stock } from "@/types/asset";
import type { StockLabels } from "@/lib/asset/stock-labels";
import { computeStockTotals } from "../../detail/asset-detail-tabs";

const h = vi.hoisted(() => ({
  stocks: [] as unknown[], labels: null as unknown, ready: true, tx: [] as unknown[],
  div: { isLoading: false, failedCount: 0, annualAtHeldQty: 0 },
}));

vi.mock("@/contexts/asset-data-context", () => ({
  useAssetData: () => ({ assetData: { stocks: h.stocks, transactions: h.tx }, exchangeRates: { USD: 1400, JPY: 9 } }),
  notifyAssetUserEdit: () => {},
}));
vi.mock("@/hooks/use-stock-labels", () => ({
  useStockLabels: () => ({ labels: h.labels, ready: h.ready, setLabel: () => {}, record: () => {}, setPlan: () => {}, setCycle: () => {} }),
}));
vi.mock("../performance-hub", () => ({ useDividendAnnualTotals: () => h.div }));
vi.mock("../../../layout/navigation/navigation-context", () => ({ useAssetNavigation: () => ({ navigate: () => {} }) }));

import { AxisPanel, rateColWidth, planDraftDirty, planFromDraft, ReviewSheet, StockLabelBlock, type PlanDraft } from "../stock-label-block";
import { readFileSync } from "node:fs";
import path from "node:path";
import { boardScale, buildAxisGroups, buildBoardRows } from "@/lib/asset/grow-board";

const ago = (n: number) => new Date(Date.now() - n * 86_400_000 + 9 * 3_600_000).toISOString().slice(0, 10);
const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const st = (id: string, ticker: string, quantity: number, averagePrice = 100, currentPrice = 100, heldDays = 400): Stock => ({
  id, category: "domestic", name: `종목 ${ticker || id}`, ticker, quantity, averagePrice, currentPrice, currency: "KRW", purchaseDate: ago(heldDays),
} as Stock);
const mk = (items: StockLabels["items"], months: 3 | 6 | 12 | null = null): StockLabels => ({ v: 1, cycle: { months, at: months ? day(400) : "" }, items });
const render = (stocks: Stock[], labels: StockLabels, opts: { ready?: boolean; tx?: unknown[]; div?: typeof h.div } = {}) => {
  h.stocks = stocks; h.labels = labels; h.ready = opts.ready ?? true; h.tx = opts.tx ?? [];
  h.div = opts.div ?? { isLoading: false, failedCount: 0, annualAtHeldQty: 0 };
  return renderToStaticMarkup(<StockLabelBlock />);
};
// 보유 일수: AAA 800(2년+), BBB 500, CCC 200, DDD 100, EEE 50, FFF 30 — 이익·손실 섞음
const SIX = [
  st("a", "AAA", 60, 100, 50, 800), st("b", "BBB", 50, 100, 200, 500), st("c", "CCC", 40, 100, 110, 200),
  st("d", "DDD", 30, 100, 100, 100), st("e", "EEE", 20, 100, 130, 50), st("f", "FFF", 10, 100, 90, 30),
];
const rowsOf = (html: string) => [...html.matchAll(/<li data-testid="grow-row"[^>]*>/g)].map((m) => m[0]);
const attr = (tag: string, name: string) => tag.match(new RegExp(`${name}="([^"]*)"`))![1];
const text = (html: string) => html.replace(/<[^>]+>/g, "");

describe("블록 노출", () => {
  it("주식 0·저장소 읽기 전에는 DOM이 없다", () => {
    expect(render([], mk({}))).toBe("");
    expect(render(SIX, mk({}), { ready: false })).toBe("");
  });
  it("티커 없는 종목도 행이 있다(합계에 들어간다)", () => {
    expect(rowsOf(render([st("m", "", 1), st("a", "AAA", 1)], mk({})))).toHaveLength(2);
  });
  it("화면 문자열에 '이름표' 단어가 없다(5차 대표 피드백 ③) — 정한 것 있음·없음 모두", () => {
    expect(text(render(SIX, mk({})))).not.toContain("이름표");
    expect(text(render(SIX, mk({ AAA: { label: "keep", labeledAt: day(40), at: day(40) } }, 3)))).not.toContain("이름표");
    expect(render(SIX, mk({}))).not.toMatch(/aria-label="[^"]*이름표/);
  });
});

describe("① 종합 카드", () => {
  it("합계 = 상세 › 주식 '전체' 헤더와 같은 공용 함수(원 단위), 손익색, 종목 수", () => {
    const html = render(SIX, mk({}));
    const t = computeStockTotals(SIX, { USD: 1400, JPY: 9 });
    const card = html.match(/<p data-testid="grow-total"[^>]*>/)![0];
    expect(Number(attr(card, "data-profit"))).toBe(Math.round(t.totalProfit));
    expect(attr(card, "data-rate")).toBe(`${t.totalProfitRate > 0 ? "+" : ""}${t.totalProfitRate.toFixed(1)}%`);
    expect(card).toMatch(/text-rose-|text-blue-/);
    // 5.276 D5: 머리 `주식 평가손익`(상세 › 주식 헤더와 같은 이름), 종목 수는 ⓘ
    expect(text(html)).toContain("주식 평가손익");
    expect(text(html)).not.toContain("평단 대비 수익 ·");
    expect(readFileSync(path.resolve(__dirname, "../stock-label-block.tsx"), "utf8")).toContain("내 주식 {rows.length}종목의 합이에요."); // ⓘ 팝오버 안
  });
  it("시세 없는 종목이 있으면 합계 대신 안내, 기준 4칸 숨김, 그 행은 —", () => {
    const html = render([...SIX.slice(0, 2), st("z", "ZZZ", 1, 100, 0)], mk({}));
    expect(html).toContain('data-state="unpriced"');
    expect(text(html)).toContain("시세를 불러오면 합계가 보여요.");
    expect(html).not.toContain('data-testid="grow-axes"');
    expect(html).toMatch(/data-testid="grow-row-rate" data-rate=""/);
  });
  it("배당 줄은 없다(5.188 P1) — 성과 탭 배당 숫자는 허브·배당 화면 1개 정의, '예정' 잔존 0", () => {
    const html = render(SIX, mk({}), { div: { isLoading: false, failedCount: 0, annualAtHeldQty: 172_000 } });
    expect(html).not.toContain('data-testid="grow-next-dividend"');
    expect(text(html)).not.toMatch(/1년 약|지금 수량 기준 가정|예정/);
    expect(text(html)).not.toContain("배당");
  });
  it("첫 사용자(정한 것 0): 라벨 행·안내 문장 없음(5.191 G3 삭제 — 묶음 머리 `눌러서 정해요`가 대신), 배당 행은 없다", () => {
    const html = render(SIX, mk({ CCC: { label: null, labeledAt: day(4), at: day(4) } }));
    expect(html).not.toContain('data-testid="grow-guide"');
    expect(html).not.toMatch(/grow-summary-keep|grow-summary-check/);
    expect(html).not.toContain('data-testid="grow-next-dividend"');
  });
  const dd = (html: string, id: string) => text(html.match(new RegExp(`<dd data-testid="${id}"[^>]*>(.*?)</dd>`))![1]);
  // 5.191 1차: `2종목 +15.4%`, 평단 아래 종목이 있을 때만 `· K종목 평단 아래`/`· 모두 평단 아래`
  it("장기 보유 행 — `N종목 ±x%` + 평단 아래 수(있을 때만), 손익색은 %에만", () => {
    const keep = (t: string) => ({ [t]: { label: "keep" as const, labeledAt: day(40), at: day(40) } });
    expect(dd(render(SIX, mk({ ...keep("BBB"), ...keep("CCC") })), "grow-summary-keep")).toMatch(/^2종목 \+[\d,]+원 \+\d+\.\d%$/);
    expect(dd(render(SIX, mk({ ...keep("AAA"), ...keep("BBB") })), "grow-summary-keep")).toMatch(/^2종목 [+-]?[\d,]+원 [+-]?\d+\.\d% · 1종목 평단 아래$/);
    expect(dd(render(SIX, mk({ ...keep("AAA"), ...keep("FFF") })), "grow-summary-keep")).toMatch(/^2종목 -[\d,]+원 -\d+\.\d% · 모두 평단 아래$/);
    const html = render(SIX, mk({ ...keep("AAA"), ...keep("BBB") }));
    const keepDd = html.match(/<dd data-testid="grow-summary-keep"[^>]*>(.*?)<\/dd>/)![1];
    expect(keepDd.match(/class="[^"]*text-(rose|blue)-/g)).toHaveLength(2); // 5.276 R2: 금액·% 조각 둘(같은 손익색)
    expect(keepDd).toContain('data-testid="grow-summary-amount"');
    expect(keepDd.indexOf("grow-summary-amount")).toBeLessThan(keepDd.search(/\d\.\d%/));
  });
  it("5.191 2차: 카드 `점검 대상` 줄 삭제(위 칸 `점검 차례 N개`·묶음 `점검 대상 N`·행 `점검 차례`와 중복)", () => {
    const chk = (t: string, d: number) => ({ [t]: { label: "check" as const, labeledAt: day(d), at: day(d) } });
    const html = render(SIX, mk({ ...chk("BBB", 200), ...chk("CCC", 200) }, 3));
    expect(html).not.toContain("grow-summary-check");
    expect(html).toContain('data-testid="grow-row-due"');
  });
  it("행 오른쪽 화살표는 첫 줄(% 줄) 칸에만 놓인다 — 두 줄을 걸치지 않는다(5.126 p2)", () => {
    const html = render(SIX, mk({}));
    const toggles = [...html.matchAll(/<button[^>]*data-testid="grow-row-toggle"[^>]*>(.*?)<\/button>/g)].map((m) => m[1]);
    expect(toggles.length).toBeGreaterThan(0);
    for (const t of toggles) {
      const chevron = t.match(/<svg[^>]*lucide-chevron-right[^>]*>/)![0];
      expect(chevron).not.toContain("row-span-2");
      expect(chevron).toContain("self-center");
    }
  });
  it("rateColWidth — 6자 이하는 3.625rem(main 최소), 7자 이상은 최대 글자 수만큼(5.232)", () => {
    expect(rateColWidth([{ rate: 8.8 }, { rate: -12.3 }, { rate: null }])).toBe("3.625rem");
    expect(rateColWidth([{ rate: 8.8 }, { rate: 645.3 }])).toBe("7ch");
    expect(rateColWidth([])).toBe("3.625rem");
  });
  it("수익률 열은 목록 공통 폭 변수 — 행마다 막대 시작 x 동일(5.232), 줄바꿈 없음(#254)", () => {
    const html = render(SIX, mk({}));
    const btn = html.match(/<button[^>]*data-testid="grow-row-toggle"[^>]*>/)![0];
    // 5.276 D6: 주식 행은 막대 없이 우측 열(금액 위·% 아래)이 내용 폭(auto) — 코인·부동산 행은 종전 공통 폭 변수
    expect(btn).toContain("grid-cols-[minmax(0,1fr)_auto_0.875rem]");
    expect(btn).toContain("--rate-w:");
    expect(html.match(/data-testid="grow-row-amount"[^>]*class="[^"]*whitespace-nowrap/)).not.toBeNull();
    expect(html.match(/data-testid="grow-row-rate"[^>]*class="[^"]*whitespace-nowrap/)).not.toBeNull();
  });
  it("기준 4칸 균등 버튼, 기본은 모두 닫힘(패널 없음). 묶음이 1개뿐인 축은 숨긴다(P2-7)", () => {
    const html = render(SIX, mk({ AAA: { label: "keep", labeledAt: day(40), at: day(40) } }));
    const axes = [...html.matchAll(/data-testid="grow-axis-(\w+)" aria-expanded="(\w+)"/g)].map((m) => [m[1], m[2]]);
    // 분야·시가총액은 캐시가 없어 모두 미분류 1묶음 → 숨김. ETF·개별도 모두 개별 1묶음 → 숨김
    expect(axes).toEqual([["hold", "false"]]);
    expect(html).not.toContain('data-testid="grow-groups"');
    expect(render([SIX[0]], mk({}))).not.toContain('data-testid="grow-axes"');
  });
});

describe("② 내 종목", () => {
  const L = mk({
    AAA: { label: "keep", labeledAt: day(400), at: day(400), base: { qty: 60, price: 40 } }, // −50%, 12개월 지남 → 점검 차례
    BBB: { label: "keep", labeledAt: day(380), at: day(380) }, // +100%, 점검 차례
    CCC: { label: "check", labeledAt: day(150), at: day(150) }, // 주기 3개월 지남
    DDD: { label: "check", labeledAt: day(10), at: day(10) },
  }, 3);
  const html = render(SIX, L);
  it("묶음 고정 순서 장기 보유 → 점검 대상 → 정하지 않음, 머리에 개수(묶음 합계 %·금액 없음)", () => {
    expect([...html.matchAll(/data-testid="grow-bucket" data-bucket="(\w+)"/g)].map((m) => m[1])).toEqual(["keep", "check", "none"]);
    const heads = [...html.matchAll(/<h3[^>]*>(.*?)<\/h3>/g)].map((m) => text(m[1]));
    expect(heads).toEqual(["장기 보유2", "점검 대상2", "정하지 않음2"]);
  });
  it("묶음 안: 점검 차례 → 오래 가진 순. 오래 둘 차례 안에서 산 날보다 낮은 행 먼저(낮은 행에 색·배지 추가 없음)", () => {
    expect(rowsOf(html).map((r) => attr(r, "data-key"))).toEqual(["t:AAA", "t:BBB", "t:CCC", "t:DDD", "t:EEE", "t:FFF"]);
    const flipped = render(SIX, mk({ AAA: { label: "keep", labeledAt: day(40), at: day(40) }, BBB: { label: "keep", labeledAt: day(380), at: day(380) }, FFF: { label: "keep", labeledAt: day(20), at: day(20) } }, 3));
    expect(rowsOf(flipped).slice(0, 3).map((r) => attr(r, "data-key"))).toEqual(["t:BBB", "t:AAA", "t:FFF"]); // 차례인 BBB 먼저, 나머지 오래 가진 순
    const aaa = html.match(/<li data-testid="grow-row" data-key="t:AAA"[\s\S]*?<\/li>/)![0];
    expect(aaa).not.toMatch(/destructive|amber|orange|주의|badge/);
  });
  it("행 2줄: `기간 · 점 칸`(5.276 D7, 정한 날 대비는 펼친 화면, 5.191), 오른쪽 `점검 차례`, 모든 행 끝 `›`", () => {
    const aaa = text(html.match(/<li data-testid="grow-row" data-key="t:AAA"[\s\S]*?<\/li>/)![0]);
    expect(aaa).toMatch(/^종목 AAA-3,000원-50\.0%2년 2개월·기준 5개 중 1개점검 차례/);
    expect(html).not.toContain("grow-row-since");
    expect(text(html.match(/<li data-testid="grow-row" data-key="t:EEE"[\s\S]*?<\/li>/)![0])).toContain("1개월·측정 중");
    expect(html.match(/data-testid="grow-row-toggle"/g)).toHaveLength(6);
    expect(html.match(/<svg[^>]*lucide-chevron-right[^>]*size-3\.5 self-center/g)).toHaveLength(6); // 5.126 p2: 두 줄 걸침(row-span-2) 제거, 첫 줄 칸
    expect(text(html)).not.toMatch(/재확인 차례|점수 \d(?!점)|정한 날 대비/);
  });
  it("점검 한 장은 닫혀 있다(inert), 열린 행이 없으면 내용도 그리지 않는다", () => {
    expect(html.match(/inert=""[^>]*class="[^"]*grid-rows-\[0fr\]/g)!.length).toBeGreaterThanOrEqual(6);
    expect(html).not.toContain('data-testid="grow-sheet"');
  });
  it("첫 사용자: `정하지 않음 N · 눌러서 정해요`, 빈 묶음은 머리째 숨김", () => {
    const first = render(SIX, mk({}));
    expect([...first.matchAll(/<h3[^>]*>(.*?)<\/h3>/g)].map((m) => text(m[1]))).toEqual(["정하지 않음6 · 눌러서 정해요"]);
  });
  it("손익색은 %·막대·큰 합계에만, 주황·경고색 없음. 목록 머리 오른쪽은 `평단 대비 수익률`(범례 숫자 없음)", () => {
    expect(html).not.toMatch(/orange-|amber-|destructive|important/);
    expect(text(html.match(/<section data-testid="grow-list"[\s\S]*?<\/h2>|<section data-testid="grow-list"[\s\S]*?평단 대비 수익률/)![0])).toContain("내 종목");
    expect(html).not.toMatch(/0~\+30%|오래 가진 순/);
  });
  it("점검 주기는 맨 아래 설정 줄 1개", () => {
    const h3 = render(SIX, mk({}, 3));
    expect(text(h3.match(/<button[^>]*data-testid="grow-cycle-row"[^>]*>.*?<\/button>/)![0])).toBe("점검 주기3개월");
    expect(h3.indexOf('data-testid="grow-cycle-row"')).toBeGreaterThan(h3.lastIndexOf('data-testid="grow-row"'));
    expect(text(render(SIX, mk({})).match(/<button[^>]*data-testid="grow-cycle-row"[^>]*>.*?<\/button>/)![0])).toBe("점검 주기정하지 않음");
  });
});

describe("점검 한 장", () => {
  const rates = { USD: 1400, JPY: 9 };
  const sheet = (labels: StockLabels, ticker: string, opts: { planOpen?: boolean; tx?: unknown[] } = {}) => {
    const row = buildBoardRows(SIX, rates, labels, Date.now(), (opts.tx ?? []) as never).find((r) => r.labelKey === ticker)!;
    return renderToStaticMarkup(
      <ReviewSheet row={row} labels={labels} nowMs={Date.now()} planOpen={!!opts.planOpen} onPlanOpen={() => {}} onChoose={() => {}} onSavePlan={() => {}} onOpenPage={() => {}} />,
    );
  };
  const CHECK = (o: Partial<StockLabels["items"][string]> = {}) => mk({ BBB: { label: "check", labeledAt: day(150), at: day(150), ...o } }, 3);
  // 5.191 2차: 이유 줄 삭제 → 닿은 조건만 다시 볼 조건 줄 안 DUE 색, 다음 점검은 `그대로 두기` 아래 칸, 상시 경고 → 토스트, 꼬리 `이 앱 기록`은 ⓘ
  it("섹션: 정한 날 대비 → 선택 3버튼 + 버튼 아래 `다음 점검 M월 D일` → 조건 요약(닿은 조건 강조) → 바닥 줄", () => {
    const html = sheet(CHECK({ plan: { down: 10, memo: "실적 발표 뒤 다시 보기" } }), "BBB");
    const t = text(html);
    expect(html).not.toContain("grow-sheet-reason");
    expect([...html.matchAll(/data-testid="grow-choice-(same|keep|check|none)"/g)].map((m) => m[1])).toEqual(["same", "keep", "none"]);
    // #242: 날짜는 버튼 밖 바로 아래 한 줄 — 버튼 안 글자는 낱말 1줄
    expect(text(html.match(/<button[^>]*data-testid="grow-choice-same"[\s\S]*?<\/button>/)![0])).toBe("그대로 두기");
    expect(text(html.match(/<p[^>]*data-testid="grow-choice-next"[\s\S]*?<\/p>/)![0])).toMatch(/^다음 점검 \d{1,2}월 \d{1,2}일$/);
    expect(html.indexOf('data-testid="grow-choice-next"')).toBeGreaterThan(html.indexOf('data-testid="grow-choice-none"'));
    expect(html.indexOf('data-testid="grow-choice-next"')).toBeLessThan(html.indexOf('data-testid="grow-plan-summary"'));
    // 기본 주기 3개월이 지나 차례 — 기간 조각만 DUE 색 `3개월 지남`
    expect(text(html.match(/<button[^>]*data-testid="grow-plan-summary"[\s\S]*?<\/button>/)![0])).toBe("다시 볼 조건−10% 이하 · 3개월 지남 · 메모");
    expect(text(html.match(/<b[^>]*data-testid="grow-plan-hit"[^>]*>.*?<\/b>/)![0])).toBe("3개월 지남");
    expect(t).not.toContain("점검 대상에서 빼면");
    expect(html).not.toContain("grow-plan-warn");
    // 조건이 있으면 빼기 버튼에 aria-describedby(토스트와 같은 문장)
    const drop = attr(html.match(/<button[^>]*data-testid="grow-choice-keep"[^>]*>/)![0], "aria-describedby");
    expect(html).toMatch(new RegExp(`id="${drop}"[^>]*>누르면 다시 볼 조건·메모가 지워져요<`)); // 누르기 전 문구(토스트는 `…지웠어요`)
    expect(t).not.toContain("아직 점검 기록이 없어요");
    expect(t).toContain("최근 3개월 거래 0건종목 페이지");
    expect(t).not.toContain("이 앱 기록");
    // 메모 값은 요약에 없다(표시만)
    expect(t).not.toContain("실적 발표");
  });
  it("조건이 없으면 `다시 볼 조건 정하기`, 이동 안내 없음. 장기 보유는 조건 없이 `그대로 두기·점검 대상으로·정하지 않음`(두 묶음 같은 낱말)", () => {
    const html = sheet(CHECK(), "BBB");
    expect(text(html.match(/<button[^>]*data-testid="grow-plan-summary"[\s\S]*?<\/button>/)![0])).toBe("다시 볼 조건 정하기");
    expect(html).not.toContain("grow-plan-warn");
    const keep = sheet(mk({ BBB: { label: "keep", labeledAt: day(40), at: day(40) } }, 3), "BBB");
    expect([...keep.matchAll(/aria-label="종목 BBB ([^"]+)"/g)].map((m) => m[1])).toEqual(["그대로 두기", "점검 대상으로", "정하지 않음"]);
    expect(keep).not.toContain("grow-plan-summary");
    const unset = sheet(mk({}), "BBB");
    expect([...unset.matchAll(/data-testid="grow-choice-(same|keep|check|none)"/g)].map((m) => m[1])).toEqual(["keep", "check"]);
    expect(unset).not.toContain("grow-history");
  });
  it("조건 폼: 빈 칸 시작(예시 숫자 없음), 기간 기본, 메모 칸은 캡처 숨김·글자 수, 안내 1줄", () => {
    const html = sheet(CHECK({ plan: { up: 25 } }), "BBB", { planOpen: true });
    const inputs = [...html.matchAll(/<input[^>]*>/g)].map((m) => m[0]);
    expect(inputs).toHaveLength(3);
    for (const i of inputs) expect(i).not.toMatch(/placeholder=/);
    expect(attr(inputs.find((i) => i.includes("grow-plan-down"))!, "value")).toBe("");
    expect(attr(inputs.find((i) => i.includes("grow-plan-up"))!, "value")).toBe("25");
    expect(html).toMatch(/<label data-screenshot-hide="[^"]*"[^>]*>(?:(?!<\/label>)[\s\S])*grow-plan-memo/);
    expect(html).toMatch(/maxlength="40"/i);
    expect(text(html)).toContain("기본 3개월");
    expect(text(html)).not.toContain("내가 정한 조건이에요"); // 5.191 1차 L6 삭제
  });
  it("최근 기록: `점검 N번 · 그대로 M번`, 최신 3건. 오른쪽 값은 afterOf를 넘기지 않으면 비어 있다(`그때 수익률` 없음, #242)", () => {
    const L: StockLabels = { ...CHECK(), reviews: [
      { t: "BBB", at: day(20), from: "check", choice: "same", price: 190, rate: 90 },
      { t: "BBB", at: day(60), from: "check", choice: "same", price: 150, rate: 50.04 },
      { t: "BBB", at: day(90), from: "keep", choice: "check", price: 120, rate: 20 },
      { t: "BBB", at: day(120), from: "check", choice: "keep", price: 110, rate: -10 },
      { t: "AAA", at: day(20), from: "keep", choice: "same", price: 50, rate: -50 },
    ] };
    const html = sheet(L, "BBB");
    expect(text(html)).toContain("최근 기록 · 점검 4번 · 그대로 2번");
    const rows = [...html.matchAll(/<p data-testid="grow-history-row"[\s\S]*?<\/p>/g)].map((m) => text(m[0]));
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatch(/^\d{1,2}월 \d{1,2}일그대로 두기$/);
    expect(rows[2]).toMatch(/점검 대상으로$/);
    expect(text(html)).not.toContain("그때 수익률");
    // 맨 위 = 점검일 대비(마지막 그대로 둠 가격 190 기준)
    expect(text(html)).toMatch(/^점검일 대비[+-]\d+\.\d%/);
  });
  it("오늘 그대로 둔 행은 `오늘 점검함` — 다시 누를 수 없다(aria-disabled), 버튼 아래 다음 점검일", () => {
    const html = sheet({ ...CHECK({ checkedAt: day(0), at: day(0) }), reviews: [{ t: "BBB", at: day(0), from: "check", choice: "same", price: 200, rate: 100 }] }, "BBB");
    expect(html.match(/<button[^>]*data-testid="grow-choice-same"[^>]*>/)![0]).toContain('aria-disabled="true"');
    expect(text(html)).toMatch(/^점검일 대비오늘 점검함/);
    expect(text(html.match(/<p[^>]*data-testid="grow-choice-next"[\s\S]*?<\/p>/)![0])).toMatch(/^다음 점검 \d{1,2}월 \d{1,2}일$/);
  });
});

describe("조건 폼 — 입력 중 화면을 벗어나도 저장(ui-review 5b)", () => {
  const draft = (o: Partial<PlanDraft> = {}): PlanDraft => ({ down: "", up: "", months: "", memo: "", ...o });
  it("저장값과 다른 입력만 dirty — 같은 정리 규칙(범위 끝값·메모 공백·제어문자)을 거쳐 비교", () => {
    expect(planDraftDirty(draft({ memo: "실적 발표 뒤" }), undefined)).toBe(true);
    expect(planDraftDirty(draft({ down: "10", memo: "메모" }), { down: 10, memo: "메모", at: "2026-11-01" })).toBe(false);
    expect(planDraftDirty(draft({ down: "95" }), { down: 90 })).toBe(false); // 범위 밖 → 끝값 90
    expect(planDraftDirty(draft({ memo: "  메모  " }), { memo: "메모" })).toBe(false);
    expect(planDraftDirty(draft(), undefined)).toBe(false);
    expect(planFromDraft(draft({ down: "0", up: "600", months: "6", memo: "x" }))).toEqual({ down: undefined, up: 500, months: 6, memo: "x" });
  });
  it("언마운트·접힘 때 남은 입력을 저장한다(blur 없이 이동)", () => {
    const src = readFileSync(path.resolve(__dirname, "../stock-label-block.tsx"), "utf8");
    const editor = src.slice(src.indexOf("function PlanEditor("), src.indexOf("export function ReviewSheet("));
    expect(editor).toContain("useEffect(() => () => flush(), [])");
    expect(editor).toMatch(/if \(wasOpen\.current && !open\) flush\(\)/);
    expect(editor).toContain("if (planDraftDirty(d, saved)) save(planFromDraft(d));");
  });
});

describe("6차 — 기준 패널·정한 날 표시", () => {
  it("5.191: 목록 머리 캡션·오른쪽 `평단 대비 수익률` 삭제 — 점수 기준·% 기준은 ⓘ", () => {
    const html = render(SIX, mk({}));
    expect(html).not.toContain("grow-score-caption");
    const head = html.slice(html.indexOf('data-testid="grow-list"'), html.indexOf('data-testid="grow-buckets"'));
    expect(text(head)).not.toContain("평단 대비 수익률");
  });
  const rates = { USD: 1400, JPY: 9 };
  const panel = (stocks: Stock[]) => {
    const rows = buildBoardRows(stocks, rates, mk({}), Date.now());
    const groups = buildAxisGroups("hold", rows);
    const t = computeStockTotals(stocks, rates);
    const scale = boardScale([...groups.map((g) => g.rate), ...rows.flatMap((r) => (r.rate === null ? [] : [r.rate]))]);
    return renderToStaticMarkup(<AxisPanel axis="hold" groups={groups} total={{ count: rows.length, profit: t.totalProfit, rate: t.totalProfitRate }} scale={scale} filterKey={null} onGroup={() => {}} />);
  };
  it("첫 행 `내 주식 전체 · N종목`(무채색 막대), `0`·`전체 ±x%` 라벨과 점선 없음, 손실이 없으면 0점 눈금도 없음", () => {
    const html = panel([SIX[1], SIX[2], SIX[3]]);
    const total = html.match(/<div data-testid="grow-group-total"[\s\S]*?<\/div><\/div>|<div data-testid="grow-group-total"[\s\S]*?종목<\/span>/)![0];
    expect(text(total)).toContain("내 주식 전체3종목");
    expect(html).toContain("bg-foreground/40");
    expect(text(html)).not.toMatch(/전체 [+-]|^0/);
    expect(html).not.toMatch(/border-dashed|grow-ref-/);
    expect(html).not.toContain("grow-zero-tick");
  });
  it("손실이 있으면 막대마다 라벨 없는 1px 0점 눈금", () => {
    const html = panel(SIX);
    expect(html.match(/data-testid="grow-zero-tick"/g)!.length).toBe(1 + buildAxisGroups("hold", buildBoardRows(SIX, rates, mk({}), Date.now())).length);
    expect(html.match(/<span data-testid="grow-zero-tick"[^>]*>/)![0]).toContain("w-px");
  });
  it("행 2줄은 `기간 · N/5점`만(정한 날 대비는 펼친 화면 맨 위, 5.191)", () => {
    const none = text(render(SIX, mk({ BBB: { label: "keep", labeledAt: day(40), at: day(40) } })).match(/<li data-testid="grow-row" data-key="t:BBB"[\s\S]*?<\/li>/)![0]);
    expect(none).toMatch(/1년 4개월·기준 5개 중 5개$/); // 5.276 D7: 점 칸 낭독
    expect(none).not.toMatch(/—|정한 날|오늘 정함/);
  });
});

describe("5.276 #600 D5~D7 — 평가손익 이름·행 금액·묶음 금액·점 칸", () => {
  const html = render(SIX, mk({}));
  const rates = { USD: 1400, JPY: 9 };
  it("종합 카드 이름 `주식 평가손익`, 값 = 상세 › 주식 헤더와 같은 공용 함수(원 단위)", () => {
    expect(text(html)).toContain("주식 평가손익");
    const total = html.match(/<p data-testid="grow-total"[^>]*>/)![0];
    expect(Number(attr(total, "data-profit"))).toBe(Math.round(computeStockTotals(SIX, rates).totalProfit));
  });
  it("종목 행: 금액(손익색) 위 · % 아래, 수익률 막대 없음, 금액 합 = 종합 손익", () => {
    const amounts = [...html.matchAll(/data-testid="grow-row-amount" data-profit="(-?\d+)"/g)].map((m) => Number(m[1]));
    expect(amounts).toHaveLength(6);
    expect(amounts.reduce((a, b) => a + b, 0)).toBeCloseTo(Math.round(computeStockTotals(SIX, rates).totalProfit), -1);
    const aaa = html.match(/<li data-testid="grow-row" data-key="t:AAA"[\s\S]*?<\/li>/)![0];
    expect(aaa).not.toContain("grow-zero-tick");
    expect(aaa.indexOf("grow-row-amount")).toBeLessThan(aaa.indexOf("grow-row-rate"));
  });
  it("묶음 행에 금액이 보이고 묶음 금액 합 = 전체(모든 기준 축)", () => {
    const rows = buildBoardRows(SIX, rates, mk({}), Date.now());
    const scale = boardScale(rows.map((r) => r.rate ?? 0));
    const total = { count: rows.length, profit: computeStockTotals(SIX, rates).totalProfit, rate: computeStockTotals(SIX, rates).totalProfitRate };
    const groups = buildAxisGroups("hold", rows);
    const out = renderToStaticMarkup(<AxisPanel axis="hold" groups={groups} total={total} scale={scale} filterKey={null} onGroup={() => {}} />);
    expect(out.match(/data-testid="grow-group-amount"/g)).toHaveLength(groups.length);
    expect(groups.reduce((s, g) => s + Math.round(g.profit), 0)).toBeCloseTo(Math.round(total.profit), -1);
  });
  it("점 칸 개수 = 점수, `N/5점`·`N점` 문자열 0, 낭독 `기준 5개 중 N개`", () => {
    const dots = [...html.matchAll(/<li data-testid="grow-row" data-key="t:(\w+)"[\s\S]*?<\/li>/g)].map((m) => m[0]);
    for (const li of dots) {
      const m = li.match(/data-testid="grow-row-score" data-state="score" data-score="(\d)"/);
      if (!m) continue;
      expect(li.match(/data-on="true"/g) ?? []).toHaveLength(Number(m[1]));
      expect(li.match(/data-on="(true|false)"/g)).toHaveLength(5);
      expect(text(li)).toContain(`기준 5개 중 ${m[1]}개`);
    }
    expect(text(html)).not.toMatch(/\d\/5점|\d점/);
  });
});
