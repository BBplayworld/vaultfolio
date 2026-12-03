import Link from "next/link";
import type { ReactNode } from "react";

import type { GuideDoc } from "../guide-copy";
import { GuideActions } from "../guide-actions";
import { FoldPanel } from "@/components/ui/fold-panel";

// '·'·'/'로 이어진 어구(국내/해외, 증권사·은행·거래소 등)는 줄바꿈 기회가 되므로 통째로 nowrap으로 묶는다(C25)
const JOINED_PHRASE = /[가-힣·/]+/g;
export function withNowrap(text: string, phrases: string[] = []): ReactNode {
  if (phrases.length) {
    // 지정 어구(숫자+단위·'>'·따옴표+조사)는 통째로 nowrap — 나머지는 기본 규칙
    const esc = phrases.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const parts = text.split(new RegExp(`(${esc.join("|")})`));
    if (parts.length > 1) {
      return parts.map((part, i) =>
        i % 2 === 1 ? (
          <span key={i} className="whitespace-nowrap">
            {part}
          </span>
        ) : (
          <span key={i}>{withNowrap(part)}</span>
        ),
      );
    }
  }
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(JOINED_PHRASE)) {
    if (!/[·/]/.test(m[0])) continue;
    out.push(text.slice(last, m.index));
    out.push(
      <span key={m.index} className="whitespace-nowrap">
        {m[0]}
      </span>,
    );
    last = m.index + m[0].length;
  }
  if (last === 0) return text;
  out.push(text.slice(last));
  return out;
}

const BODY = "text-sm leading-7 text-foreground/90 text-pretty break-keep";
const H2 = "text-base font-semibold leading-snug text-balance break-keep";
const INLINE_LINK = "block min-h-10 py-2 text-sm font-medium text-foreground underline underline-offset-4 dark:text-primary break-keep";

const H3 = "text-sm font-semibold leading-snug text-balance break-keep";
const FACT = "text-sm leading-relaxed text-muted-foreground text-pretty break-keep";
export const GUIDE_KEY_TITLE = "이 글의 핵심";
export const GUIDE_DETAIL_LABEL = "자세히 보기";

/** 가이드 본문 — 서버 컴포넌트, 행동 버튼·접기만 클라이언트.
 *  5.200 #416: h1 → 요약 → 「이 글의 핵심」 3줄(h2)·예시 1줄 → 「시크릿에셋으로 하면」 보이는 fact(h2) → CTA 2개 → 「자세히 보기」 접힘(원문 단계 h3 + 나머지 fact, SSR 유지) */
export function GuideArticle({ doc }: { doc: GuideDoc }) {
  const brief = doc.brief!;
  const nw = (t: string) => withNowrap(t, doc.nowrapPhrases);
  return (
    <>
      <div>
        <h1 data-testid="guide-title" className="text-xl md:text-2xl font-bold leading-snug text-balance break-keep">
          {doc.h1}
        </h1>
        <p
          data-testid="guide-summary"
          className="mt-2 text-sm leading-relaxed text-muted-foreground text-pretty break-keep"
        >
          {nw(doc.summary)}
        </p>
      </div>
      <section data-testid="guide-key" aria-labelledby="guide-key-title">
        <h2 id="guide-key-title" className={H2}>
          {GUIDE_KEY_TITLE}
        </h2>
        <ol className="mt-2 flex flex-col gap-2.5">
          {brief.keyLines.map((line, i) => (
            <li key={line} data-testid={`guide-key-line-${i + 1}`} className="flex gap-2.5">
              <span aria-hidden className="w-3 shrink-0 text-sm font-semibold leading-relaxed tabular-nums text-primary">
                {i + 1}
              </span>
              <p className="text-sm leading-relaxed text-foreground/90 text-pretty break-keep">{nw(line)}</p>
            </li>
          ))}
        </ol>
        <p data-testid="guide-note" className={`${FACT} mt-2`}>
          {nw(brief.note)}
        </p>
      </section>
      <section data-testid="guide-fact-box" className="rounded-xl bg-card p-4 dark:border dark:shadow-sm">
        <h2 className={H2}>{doc.factTitle}</h2>
        <ul className="mt-2 flex flex-col gap-2">
          {brief.facts.map((fact) => (
            <li key={fact} className={FACT}>
              {nw(fact)}
            </li>
          ))}
        </ul>
      </section>
      <GuideActions primary={doc.primary} secondary={doc.secondary} />
      <FoldPanel
        testId="guide-detail"
        heading="h2"
        label={GUIDE_DETAIL_LABEL}
        buttonClassName="border-t border-border py-2.5 text-base font-semibold dark:border-border/40"
      >
        <ol data-testid="guide-steps" className="flex flex-col gap-4 pb-1 pt-2">
          {doc.steps.map((step, i) => (
            <li key={step.title} data-testid={`guide-step-${i + 1}`}>
              <span aria-hidden className="text-2xs font-semibold tabular-nums text-primary">
                {String(i + 1).padStart(2, "0")}
              </span>
              <h3 className={`${H3} mt-0.5`}>{nw(step.title)}</h3>
              <p className={`${BODY} mt-1`}>{nw(step.body)}</p>
              {step.inlineLink && (
                <Link data-testid="guide-inline-link" href={step.inlineLink.href} className={INLINE_LINK}>
                  {step.inlineLink.label}
                </Link>
              )}
            </li>
          ))}
        </ol>
        <div data-testid="guide-detail-facts" className="mt-3 border-t border-border pt-4 pb-1 dark:border-border/40">
          <h3 className={H3}>{doc.factTitle}</h3>
          <ul className="mt-2 flex flex-col gap-2">
            {brief.detailFacts.map((fact) => (
              <li key={fact} className={FACT}>
                {nw(fact)}
              </li>
            ))}
          </ul>
        </div>
      </FoldPanel>
    </>
  );
}
