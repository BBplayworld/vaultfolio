// 주식 Hero 기준가 없음 상태(ui-review) — 증감 줄 대신 안내 1줄, 이름 줄 유지
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CauseBars, CauseBlock, ChangeHero, splitCauseLabel } from "../change-hero";

describe("ChangeHero 기준가 없음", () => {
  it("delta=null이면 change-hero-delta·시작→끝 없이 안내 문구만", () => {
    const html = renderToStaticMarkup(
      <ChangeHero title="하루 주식 수익" delta={null} start={0} end={0} message="기준가를 불러오지 못했어요. 잠시 후 다시 확인해 주세요" />,
    );
    expect(html).not.toContain("change-hero-delta");
    expect(html).not.toContain("change-hero-start");
    expect(html).toContain("기준가를 불러오지 못했어요");
    expect(html).toContain("하루 주식 수익");
  });
});

describe("CauseBlock 예측 배지 밀도", () => {
  const causes = (n: number) => ({
    causes: [
      { key: "price" as const, amount: 1_000_000, estimated: n >= 1 },
      { key: "fx" as const, amount: -50_000, estimated: n >= 2 },
      { key: "unrecorded" as const, amount: 300_000, estimated: n >= 3 },
      { key: "income" as const, amount: 500_000, estimated: false },
    ],
    deltaNet: 1_750_000,
    showUnrecordedHint: false,
  });
  const count = (html: string) => (html.match(/data-testid="cause-estimated-badge"/g) ?? []).length;
  it("예측 행 2개 이상이면 제목 옆 1개만, 행 배지 0", () => {
    const html = renderToStaticMarkup(<CauseBlock scope="year" mapped={causes(3)} estimatedLabel="일부 예측" />);
    expect(count(html)).toBe(1);
    expect(html.indexOf("cause-estimated-badge")).toBeLessThan(html.indexOf('data-testid="cause-row"'));
  });
  it("예측 행 1개면 그 행에 둔다(월 탭 기존 동작)", () => {
    const html = renderToStaticMarkup(<CauseBlock scope="month" mapped={causes(1)} estimatedLabel="예측" />);
    expect(count(html)).toBe(1);
    expect(html.indexOf("cause-estimated-badge")).toBeGreaterThan(html.indexOf('data-key="price"'));
  });
});

// ── 5.108 A2: 월 탭 원인 정렬 + `외 N개` ──
import { orderMonthCauses } from "../change-hero";
import type { SettlementCause, SettlementCauseKey } from "@/lib/report/settlement";

const mk = (rows: [SettlementCauseKey, number, boolean?][]): { causes: SettlementCause[]; deltaNet: number; showUnrecordedHint: boolean } => ({
  causes: rows.map(([key, amount, estimated]) => ({ key, amount, estimated: !!estimated })),
  deltaNet: rows.reduce((s, [, a]) => s + a, 0),
  showUnrecordedHint: false,
});
const F1 = mk([["price", 300_000], ["fx", -50_000], ["income", 100_000], ["unrecorded", 1_200_000]]);
const F2 = mk([["price", -200_000], ["valuation", 30_000], ["fx", 20_000], ["income", 2_000_000], ["unrecorded", -10_000]]);
const F3 = mk([["price", 500_000], ["income", -500_000], ["unrecorded", 500_000], ["fx", 10_000]]);
// 5.191 CauseBars: 행 = data-testid="cause-row" data-key, 외 줄 = cause-more data-value
const keys = (html: string) => [...html.matchAll(/data-testid="cause-row" data-key="([a-z]+)"/g)].map((m) => `cause-row-${m[1]}`);
const sumTop = (html: string) => [...html.matchAll(/data-testid="cause-row" data-key="[a-z]+" data-value="(-?\d+)"/g)].slice(0, 2).reduce((s, m) => s + Number(m[1]), 0);
const restSum = (html: string) => Number(html.match(/data-testid="cause-more" data-value="(-?\d+)"/)?.[1]);

describe("월 탭 원인 정렬·접기(A2)", () => {
  it("F1 기록 안 된 변화 최대: 보임 = 기록 안 된 변화·시세, 외 2개 +50,000, 합 = 증감", () => {
    expect(orderMonthCauses(F1.causes).map((c) => c.key)).toEqual(["unrecorded", "price", "income", "fx"]);
    const html = renderToStaticMarkup(<CauseBlock scope="month" mapped={F1} estimatedLabel="예측" />);
    expect(keys(html).slice(0, 2)).toEqual(["cause-row-unrecorded", "cause-row-price"]);
    expect(html).toContain("외 2개");
    expect(restSum(html)).toBe(50_000);
    expect(sumTop(html) + restSum(html)).toBe(F1.deltaNet);
    expect(html).toContain("grid-rows-[0fr]");
    expect(html).toContain('inert=""');
  });
  it("F2 순유입 최대: 보임 = 순유입·시세, 외 3개 +40,000", () => {
    const html = renderToStaticMarkup(<CauseBlock scope="month" mapped={F2} estimatedLabel="예측" />);
    expect(keys(html).slice(0, 2)).toEqual(["cause-row-income", "cause-row-price"]);
    expect(html).toContain("외 3개");
    expect(restSum(html)).toBe(40_000);
    expect(sumTop(html) + restSum(html)).toBe(F2.deltaNet);
  });
  it("F3 동률: 기존 순서 유지(시세·순유입), 외 2개 +510,000", () => {
    const html = renderToStaticMarkup(<CauseBlock scope="month" mapped={F3} estimatedLabel="예측" />);
    expect(keys(html).slice(0, 2)).toEqual(["cause-row-price", "cause-row-income"]);
    expect(restSum(html)).toBe(510_000);
    expect(orderMonthCauses(F3.causes).map((c) => c.key)).toEqual(["price", "income", "unrecorded", "fx"]);
  });
  it("정렬은 mapped를 바꾸지 않는다", () => {
    const before = F1.causes.map((c) => c.key).join();
    orderMonthCauses(F1.causes);
    expect(F1.causes.map((c) => c.key).join()).toBe(before);
  });
  it("3행 이하는 전부 표시·토글 없음(정렬 순)", () => {
    const m = mk([["price", 100], ["income", -900], ["fx", 5]]);
    const html = renderToStaticMarkup(<CauseBlock scope="month" mapped={m} estimatedLabel="예측" />);
    expect(keys(html)).toEqual(["cause-row-income", "cause-row-price", "cause-row-fx"]);
    expect(html).not.toContain("외 ");
    expect(html).not.toContain("grid-rows-");
  });
  it("나머지 합 0원이면 외 N개 0원(muted)", () => {
    const m = mk([["price", 1000], ["income", 900], ["fx", 50], ["loan", -50]]);
    const html = renderToStaticMarkup(<CauseBlock scope="month" mapped={m} estimatedLabel="예측" />);
    expect(restSum(html)).toBe(0);
    expect(html).toMatch(/text-muted-foreground">0원/);
  });
  it("예측 행이 접힌 쪽에만 있으면 외 줄에 배지 1개(testId 없음), 그룹 배지 없음", () => {
    const m = mk([["price", 1000], ["income", 900], ["fx", 50], ["loan", -40, true]]);
    const html = renderToStaticMarkup(<CauseBlock scope="month" mapped={m} estimatedLabel="예측" />);
    const toggle = html.slice(html.indexOf("외 2개"));
    expect(toggle.slice(0, 200)).toContain("예측");
  });
  // 5.191: 4기간 같은 규칙 — 연·주·일도 금액순 + 4줄 이상이면 상위 2 + 외 N개, 행 DOM·클래스 동일
  it("연·주·일도 월과 같은 정렬·접기·행 모양", () => {
    const month = renderToStaticMarkup(<CauseBlock scope="month" mapped={F1} estimatedLabel="예측" />);
    for (const [scope, period] of [["year", "year"], ["week", "week"], ["week", "day"]] as const) {
      const html = renderToStaticMarkup(<CauseBlock scope={scope} period={period} mapped={F1} estimatedLabel="예측" />);
      expect(keys(html)).toEqual(keys(month));
      expect(html).toContain("외 2개");
      expect(html).toContain(`data-period="${period}"`);
      const rowClass = (h: string) => h.match(/data-testid="cause-row"[^>]*class="([^"]+)"/)?.[1];
      expect(rowClass(html)).toBe(rowClass(month));
    }
  });
  it("막대 길이 = |값| ÷ 보이는 행 최댓값(최소 3%)", () => {
    const html = renderToStaticMarkup(<CauseBlock scope="month" mapped={F1} estimatedLabel="예측" />);
    const widths = [...html.matchAll(/data-testid="cause-row" data-key="[a-z]+" data-value="-?\d+" data-width="([\d.]+)"/g)].map((m) => Number(m[1]));
    expect(widths[0]).toBe(100);
    expect(widths[1]).toBe(25);
    expect(Number(html.match(/data-testid="cause-more" data-value="-?\d+" data-width="([\d.]+)"/)?.[1])).toBe(4.2);
  });
});

// 5.191 ui R4·R5 — 블록 안 모든 행이 같은 금액 열 폭(--cause-amt)을 써 트랙 폭이 같고, md 이상은 금액이 트랙 바로 옆
import { causeAmountWidth } from "../change-hero";
describe("원인 행 금액 열 공유(ui R5)·md 왼쪽 정렬(ui R4)", () => {
  it("가장 긴 금액(펼침·외 N개 포함)으로 폭을 정한다", () => {
    expect(causeAmountWidth(["+1,000원", "+10,000,000원", "−5원"])).toBe("calc(9.9ch + 1.2em)"); // `+10,000,000` 부호·숫자 9 + 쉼표 2 × 0.45
    const html = renderToStaticMarkup(<CauseBlock scope="month" mapped={F2} estimatedLabel="추정" />);
    // F2 가장 긴 금액 = +2,000,000원(9자리 문자) — 접힌 행까지 포함
    expect(html).toContain(`--cause-amt:${causeAmountWidth(["+2,000,000원"])}`);
  });
  it("모든 행·외 N개 줄이 같은 열 정의(var(--cause-amt))와 md:justify-start, 360 미만 이름 5.5rem", () => {
    const html = renderToStaticMarkup(<CauseBlock scope="month" mapped={F2} estimatedLabel="추정" />);
    const grids = [...html.matchAll(/data-testid="cause-(?:row|more)"[^>]*class="([^"]*)"/g)].map((m) => m[1].match(/grid-cols-\[[^\]]+\](?: max-\[360px\]:grid-cols-\[[^\]]+\])? md:grid-cols-\[[^\]]+\]/)![0]);
    expect(grids.length).toBe(F2.causes.length + 1);
    expect(new Set(grids).size).toBe(1);
    expect(grids[0]).toContain("var(--cause-amt,auto)");
    expect(grids[0]).toContain("max-[360px]:grid-cols-[minmax(0,5.5rem)");
    expect(html).toMatch(/data-testid="cause-row"[^>]*class="[^"]*md:justify-start/);
    expect(grids[0]).toContain("md:grid-cols-[minmax(0,9rem)_minmax(0,24rem)"); // 5.194: md 이름 열 9rem, 트랙 상한 24rem 유지(R3)
  });
});

// 5.194 #401 B — 행 이름은 괄호 묶음·마지막 띄어쓰기에서만 꺾고, 꼬리와 ⓘ는 한 nowrap 묶음(C114)
describe("원인 행 이름 줄바꿈 자리(#401 B)", () => {
  it("괄호 묶음·마지막 어절을 꼬리로 나눈다", () => {
    expect(splitCauseLabel("1~10월(기록 전)")).toEqual({ head: "1~10월", sep: "", tail: "(기록 전)" });
    expect(splitCauseLabel("기록 안 된 변화")).toEqual({ head: "기록 안 된", sep: " ", tail: "변화" });
    expect(splitCauseLabel("10월 기록 전")).toEqual({ head: "10월", sep: " ", tail: "기록 전" }); // 해 건너뜀 기간 행 — `전`만 홀로 남지 않게
    expect(splitCauseLabel("1월 기록 전")).toEqual({ head: "1월", sep: " ", tail: "기록 전" });
    expect(splitCauseLabel("순유입")).toEqual({ head: "", sep: "", tail: "순유입" });
  });
  it("괄호 꼬리·ⓘ가 같은 nowrap 묶음, 괄호 앞은 <wbr>, 글자는 원래 이름 그대로", () => {
    const html = renderToStaticMarkup(
      <CauseBars period="year" total={3_000_000} rows={[
        { key: "period", label: "1~10월(기록 전)", amount: 2_000_000, hint: "기록 전 기간" },
        { key: "unrecorded", label: "기록 안 된 변화", amount: 1_000_000, hint: "설명" },
      ]} />,
    );
    const row = (k: string) => html.match(new RegExp(`data-key="${k}"[\\s\\S]*?</div>`))![0];
    expect(row("period")).toMatch(/1~10월<\/span><wbr\/><span class="inline-flex items-center gap-x-1 whitespace-nowrap">\(기록 전\)<span data-screenshot-hide[^>]*><button[^>]*aria-label="설명 보기"/);
    expect(row("unrecorded")).toMatch(/기록 안 된<\/span> <span class="inline-flex items-center gap-x-1 whitespace-nowrap">변화<span data-screenshot-hide[^>]*><button[^>]*aria-label="설명 보기"/);
    expect(row("period").replace(/<[^>]+>/g, "")).toContain("1~10월(기록 전)");
  });
  it("해 건너뜀 `10월 기록 전`: `10월` | `기록 전 ⓘ` 한 nowrap 묶음, 글자 그대로", () => {
    const html = renderToStaticMarkup(<CauseBars period="year" total={1_000_000} rows={[{ key: "period", label: "10월 기록 전", amount: 1_000_000, hint: "기록 전 기간" }]} />);
    expect(html).toMatch(/10월<\/span> <span class="inline-flex items-center gap-x-1 whitespace-nowrap">기록 전<span data-screenshot-hide[^>]*><button[^>]*aria-label="설명 보기"/);
    expect(html.replace(/<[^>]+>/g, "")).toContain("10월 기록 전");
  });
});
