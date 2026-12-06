// InlineSelector 기본 경로 회귀 방지(#32 r2 S1) — fullWidth 미지정 렌더 HTML을 변경 전 기준으로 고정한다.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { InlineSelector, nextEnabledIndex, thumbStyle } from "../inline-selector";

const OPTS = [
  { value: "a", label: "가" },
  { value: "b", label: "나", testId: "opt-b" },
  { value: "c", label: "다", dataTutorial: "tut-c" },
] as const;
const noop = () => {};

describe("InlineSelector 기본 경로 스냅샷", () => {
  it("size sm", () => {
    expect(renderToStaticMarkup(<InlineSelector value="a" onChange={noop} options={OPTS} size="sm" ariaLabel="선택" />)).toMatchInlineSnapshot(`"<div role="radiogroup" aria-label="선택" class="relative inline-flex items-center gap-0.5 rounded-md dark:rounded-lg bg-muted/60 dark:bg-foreground/[0.04] dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/.10)] p-0.5 "><button type="button" role="radio" aria-checked="true" class="text-xs px-1.5 py-1 seg-press whitespace-nowrap shrink-0 rounded dark:rounded-md bg-background dark:bg-foreground/10 dark:shadow-none text-foreground font-semibold shadow-sm"><span data-slot="label" class="inline-block">가</span></button><button type="button" role="radio" aria-checked="false" data-testid="opt-b" class="text-xs px-1.5 py-1 seg-press whitespace-nowrap shrink-0 rounded dark:rounded-md text-muted-foreground hover:text-foreground"><span data-slot="label" class="inline-block">나</span></button><button type="button" role="radio" aria-checked="false" data-tutorial="tut-c" class="text-xs px-1.5 py-1 seg-press whitespace-nowrap shrink-0 rounded dark:rounded-md text-muted-foreground hover:text-foreground"><span data-slot="label" class="inline-block">다</span></button><span aria-hidden="true" data-slot="underline" class="seg-ul pointer-events-none absolute left-0 top-0 h-0.5 w-4 rounded-sm bg-brand" style="translate:0 0;visibility:hidden"></span></div>"`);
  });
  it("size md(기본)", () => {
    expect(renderToStaticMarkup(<InlineSelector value="b" onChange={noop} options={OPTS} ariaLabel="선택" />)).toMatchInlineSnapshot(`"<div role="radiogroup" aria-label="선택" class="relative inline-flex items-center gap-0.5 rounded-md dark:rounded-lg bg-muted/60 dark:bg-foreground/[0.04] dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/.10)] p-0.5 "><button type="button" role="radio" aria-checked="false" class="text-sm px-2 py-1.5 seg-press whitespace-nowrap shrink-0 rounded dark:rounded-md text-muted-foreground hover:text-foreground"><span data-slot="label" class="inline-block">가</span></button><button type="button" role="radio" aria-checked="true" data-testid="opt-b" class="text-sm px-2 py-1.5 seg-press whitespace-nowrap shrink-0 rounded dark:rounded-md bg-background dark:bg-foreground/10 dark:shadow-none text-foreground font-semibold shadow-sm"><span data-slot="label" class="inline-block">나</span></button><button type="button" role="radio" aria-checked="false" data-tutorial="tut-c" class="text-sm px-2 py-1.5 seg-press whitespace-nowrap shrink-0 rounded dark:rounded-md text-muted-foreground hover:text-foreground"><span data-slot="label" class="inline-block">다</span></button><span aria-hidden="true" data-slot="underline" class="seg-ul pointer-events-none absolute left-0 top-0 h-0.5 w-4 rounded-sm bg-brand" style="translate:0 0;visibility:hidden"></span></div>"`);
  });
  it("size lg", () => {
    expect(renderToStaticMarkup(<InlineSelector value="c" onChange={noop} options={OPTS} size="lg" />)).toMatchInlineSnapshot(`"<div role="radiogroup" class="relative inline-flex items-center gap-0.5 rounded-md dark:rounded-lg bg-muted/60 dark:bg-foreground/[0.04] dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/.10)] p-0.5 "><button type="button" role="radio" aria-checked="false" class="text-sm md:text-base px-3 py-2 seg-press whitespace-nowrap shrink-0 rounded dark:rounded-md text-muted-foreground hover:text-foreground"><span data-slot="label" class="inline-block">가</span></button><button type="button" role="radio" aria-checked="false" data-testid="opt-b" class="text-sm md:text-base px-3 py-2 seg-press whitespace-nowrap shrink-0 rounded dark:rounded-md text-muted-foreground hover:text-foreground"><span data-slot="label" class="inline-block">나</span></button><button type="button" role="radio" aria-checked="true" data-tutorial="tut-c" class="text-sm md:text-base px-3 py-2 seg-press whitespace-nowrap shrink-0 rounded dark:rounded-md bg-background dark:bg-foreground/10 dark:shadow-none text-foreground font-semibold shadow-sm"><span data-slot="label" class="inline-block">다</span></button><span aria-hidden="true" data-slot="underline" class="seg-ul pointer-events-none absolute left-0 top-0 h-0.5 w-4 rounded-sm bg-brand" style="translate:0 0;visibility:hidden"></span></div>"`);
  });
  it("size xl + className", () => {
    expect(renderToStaticMarkup(<InlineSelector value="a" onChange={noop} options={OPTS} size="xl" className="w-full" />)).toMatchInlineSnapshot(`"<div role="radiogroup" class="relative inline-flex items-center gap-0.5 rounded-md dark:rounded-lg bg-muted/60 dark:bg-foreground/[0.04] dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/.10)] p-0.5 w-full"><button type="button" role="radio" aria-checked="true" class="text-lg md:text-xl font-bold px-3 py-1 lg:py-0.5 seg-press whitespace-nowrap shrink-0 rounded dark:rounded-md bg-background dark:bg-foreground/10 dark:shadow-none text-foreground font-semibold shadow-sm"><span data-slot="label" class="inline-block">가</span></button><button type="button" role="radio" aria-checked="false" data-testid="opt-b" class="text-lg md:text-xl font-bold px-3 py-1 lg:py-0.5 seg-press whitespace-nowrap shrink-0 rounded dark:rounded-md text-muted-foreground hover:text-foreground"><span data-slot="label" class="inline-block">나</span></button><button type="button" role="radio" aria-checked="false" data-tutorial="tut-c" class="text-lg md:text-xl font-bold px-3 py-1 lg:py-0.5 seg-press whitespace-nowrap shrink-0 rounded dark:rounded-md text-muted-foreground hover:text-foreground"><span data-slot="label" class="inline-block">다</span></button><span aria-hidden="true" data-slot="underline" class="seg-ul pointer-events-none absolute left-0 top-0 h-0.5 w-4 rounded-sm bg-brand" style="translate:0 0;visibility:hidden"></span></div>"`);
  });
  it("disabledValues + disabledTitle", () => {
    expect(renderToStaticMarkup(
      <InlineSelector value="a" onChange={noop} options={OPTS} disabledValues={["c"]} disabledTitle="사용 불가" ariaLabel="선택" />,
    )).toMatchInlineSnapshot(`"<div role="radiogroup" aria-label="선택" class="relative inline-flex items-center gap-0.5 rounded-md dark:rounded-lg bg-muted/60 dark:bg-foreground/[0.04] dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/.10)] p-0.5 "><button type="button" role="radio" aria-checked="true" class="text-sm px-2 py-1.5 seg-press whitespace-nowrap shrink-0 rounded dark:rounded-md bg-background dark:bg-foreground/10 dark:shadow-none text-foreground font-semibold shadow-sm"><span data-slot="label" class="inline-block">가</span></button><button type="button" role="radio" aria-checked="false" data-testid="opt-b" class="text-sm px-2 py-1.5 seg-press whitespace-nowrap shrink-0 rounded dark:rounded-md text-muted-foreground hover:text-foreground"><span data-slot="label" class="inline-block">나</span></button><button type="button" role="radio" aria-checked="false" disabled="" title="사용 불가" data-tutorial="tut-c" class="text-sm px-2 py-1.5 seg-press whitespace-nowrap shrink-0 rounded dark:rounded-md text-muted-foreground/40 cursor-not-allowed"><span data-slot="label" class="inline-block">다</span></button><span aria-hidden="true" data-slot="underline" class="seg-ul pointer-events-none absolute left-0 top-0 h-0.5 w-4 rounded-sm bg-brand" style="translate:0 0;visibility:hidden"></span></div>"`);
  });
});

describe("InlineSelector fullWidth", () => {
  it("선택 index별 썸이 translateX(index*100%)로 한 칸 폭만큼 이동한다", () => {
    expect(thumbStyle(0, 4).transform).toBe("translateX(0%)");
    expect(thumbStyle(2, 4).transform).toBe("translateX(200%)");
    expect(thumbStyle(1, 2).width).toBe("calc((100% - 0.25rem) / 2)");
    const html = renderToStaticMarkup(<InlineSelector fullWidth value="c" onChange={noop} options={OPTS} ariaLabel="기간 선택" />);
    expect(html).toContain("transform:translateX(200%)");
    expect(html).toContain("grid-template-columns:repeat(3, minmax(0, 1fr))");
    expect(html).not.toContain("transition-all");
    expect(html).not.toMatch(/(^|\s)border(\s|-)/);
  });
  it("로빙 tabindex — 선택 칸만 tabindex 0", () => {
    const html = renderToStaticMarkup(<InlineSelector fullWidth value="b" onChange={noop} options={OPTS} />);
    expect(html.match(/tabindex="0"/g)?.length).toBe(1);
    expect(html.match(/tabindex="-1"/g)?.length).toBe(2);
  });
  it("nextEnabledIndex — 비활성 건너뛰기·Home/End·끝에서 정지", () => {
    const dis = [false, true, false, false];
    expect(nextEnabledIndex(0, "ArrowRight", dis)).toBe(2);
    expect(nextEnabledIndex(2, "ArrowLeft", dis)).toBe(0);
    expect(nextEnabledIndex(3, "ArrowRight", dis)).toBe(3);
    expect(nextEnabledIndex(0, "ArrowLeft", dis)).toBe(0);
    expect(nextEnabledIndex(2, "Home", dis)).toBe(0);
    expect(nextEnabledIndex(0, "End", dis)).toBe(3);
    expect(nextEnabledIndex(1, "Enter", dis)).toBe(1);
  });
});
