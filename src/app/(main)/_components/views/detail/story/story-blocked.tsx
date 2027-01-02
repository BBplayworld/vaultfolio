// 걸린 문장 표시(대표 지시) — 올리지 못한 글·댓글에서 고칠 문장만 강조하고 이유를 한 줄로 보인다. 위치·이유 코드만 받는다.
import { splitSentences, WHY_LINE, type Blocked, type WhyCode } from "@/lib/forum/story/text";

/** 올리기·다음을 눌렀는데 걸리면 안내 상자로 스크롤 — 거절 안내는 이 상자 한 곳에만 보인다 */
export const scrollToBlocked = (): void => {
  requestAnimationFrame(() => document.querySelector('[data-testid="story-blocked"]')?.scrollIntoView?.({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
};

export function BlockedSentences({ body, at, why }: { body: string; at: Blocked[]; why: WhyCode }) {
  const sentences = splitSentences(body);
  const items = at.filter((x) => sentences[x.i]);
  return (
    <div role="alert" data-testid="story-blocked" className="flex flex-col gap-2 rounded-xl bg-muted px-3 py-2.5 text-sm break-keep [overflow-wrap:anywhere]">
      <p className="font-bold">{items.length ? "표시한 문장을 고치면 올릴 수 있어요" : `${WHY_LINE[why]} · 고쳐서 다시 올려 주세요`}</p>
      {items.map((x) => (
        <p key={x.i} className="flex flex-col gap-0.5">
          <mark data-testid="story-blocked-sentence" className="self-start rounded-md bg-amber-500/25 px-1.5 py-0.5 font-semibold text-foreground">{sentences[x.i]}</mark>
          <span className="text-xs text-muted-foreground">{WHY_LINE[x.why] ?? WHY_LINE.other}</span>
        </p>
      ))}
    </div>
  );
}
