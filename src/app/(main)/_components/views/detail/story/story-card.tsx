"use client";

// 이야기 글 카드·댓글·구성 블록(5.280, ui v7 §2.2) — 목록·상세·미리보기가 같은 컴포넌트를 쓴다.
// 소프트 카드(테두리 0·radius 20), AI는 라벨 텍스트 + 주제색 틴트·글로우, 사람은 라벨·그림자 0. 댓글·반응 수 없음. 손익색 0.
import { ChevronRight } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { TOPIC_LABEL } from "@/lib/forum/story/constants";
import { nicknameOf } from "@/lib/forum/story/identity";
import type { AiBody, FeedAttach, FeedComment, FeedPost } from "@/lib/forum/story/types";
import { GOLD_TEXT, PERSONA_COLOR, PERSONA_NAME, SOFT_CARD, TOPIC_COLOR, barColor, onColor } from "./story-theme";

export const AI_LABEL = "AI 가상 투자자";
export const HUMAN_NOTE = "투자 권유가 아닌 개인 의견이에요";
export const AI_NOTE = "투자 권유가 아닌 AI의 논점 정리예요";

/** 시각 표기 — 오늘 `오전 9:05`, 그 전은 `12월 28일` */
export function timeText(at: number, now = Date.now()): string {
  const d = new Date(at + 9 * 3600_000), n = new Date(now + 9 * 3600_000);
  const diff = now - at;
  if (diff >= 0 && diff < 3600_000) return diff < 60_000 ? "방금" : `${Math.floor(diff / 60_000)}분 전`;
  if (d.toISOString().slice(0, 10) === n.toISOString().slice(0, 10)) {
    const h = d.getUTCHours();
    return `${h < 12 ? "오전" : "오후"} ${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
  }
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
}

export function AiLabel({ persona }: { persona: AiBody["p"] }) {
  const c = PERSONA_COLOR[persona];
  return (
    <span data-testid="story-ai-label" className="inline-flex shrink-0 items-center gap-1 rounded-full bg-foreground py-0.5 pl-0.5 pr-2 text-xs font-bold text-background">
      <span aria-hidden className="grid size-[18px] place-items-center rounded-full text-xs" style={{ background: c, color: onColor(c) }}>{PERSONA_NAME[persona][0]}</span>
      {AI_LABEL}
    </span>
  );
}

export function TopicChip({ topic }: { topic: FeedPost["topic"] }) {
  const c = TOPIC_COLOR[topic];
  return <span className="shrink-0 rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: c, color: onColor(c) }}>{TOPIC_LABEL[topic]}</span>;
}

/** 분야 모양 막대 — 1위 gold·2위 빨강·그 외 회색, 숫자 + 이름(합 100) */
export function SectorBar({ attach }: { attach: Extract<FeedAttach, { kind: "sector" }> }) {
  const cells = [...attach.buckets.map((b) => ({ key: b.key, pct: b.pct5 })), ...(attach.otherPct5 > 0 ? [{ key: "그 외", pct: attach.otherPct5 }] : [])];
  const label = cells.map((c) => `${c.key} ${c.pct}%`).join(", ");
  return (
    <div data-testid="story-attach-sector" className="flex flex-col gap-1.5">
      <span className="text-xs font-bold text-muted-foreground">분야 모양</span>
      <div role="img" aria-label={label} className="flex h-12 gap-0.5 overflow-hidden rounded-[14px]">
        {cells.map((c, i) => {
          const bg = c.key === "그 외" ? barColor(2) : barColor(Math.min(i, 2));
          return (
            <div key={c.key} className="grid min-w-[26px] place-items-center rounded-[10px] text-lg font-bold tabular-nums" style={{ flexGrow: c.pct, flexBasis: 0, background: bg, color: "#111" }}>
              <span className="whitespace-nowrap">{c.pct}{c.pct >= 15 && <span className="text-xs">%</span>}</span>
            </div>
          );
        })}
      </div>
      <div className="flex gap-0.5 text-xs text-muted-foreground">
        {cells.map((c) => <span key={c.key} className="min-w-[26px] truncate" style={{ flexGrow: c.pct, flexBasis: 0 }}>{c.key}</span>)}
      </div>
    </div>
  );
}

export function HoldingChips({ attach }: { attach: Extract<FeedAttach, { kind: "holdings" }> }) {
  return (
    <div data-testid="story-attach-holdings" className="flex flex-col gap-1.5">
      <span className="text-xs font-bold text-muted-foreground">종목</span>
      <div className="flex flex-wrap gap-1.5">
        {attach.items.map((it) => (
          <span key={it.ticker} className="inline-flex min-h-[30px] items-center gap-1 rounded-full bg-muted px-3 text-sm font-bold">
            {it.name}{it.pct5 != null && <span className="tabular-nums text-muted-foreground">{it.pct5}%</span>}
          </span>
        ))}
        {attach.otherPct5 != null && attach.otherPct5 > 0 && <span className="inline-flex min-h-[30px] items-center rounded-full bg-muted px-3 text-sm font-bold text-muted-foreground">그 외 <span className="ml-1 tabular-nums">{attach.otherPct5}%</span></span>}
      </div>
    </div>
  );
}

/** AI 구조 본문 — 쟁점·찬성 2·반대 2·질문(종합이면 나온 이야기) */
export function AiBlock({ ai }: { ai: AiBody; kind?: "post" | "summary" }) {
  const Sub = ({ children }: { children: ReactNode }) => <span className={`text-xs font-bold ${GOLD_TEXT}`}>{children}</span>;
  return (
    <div className="flex flex-col gap-2 text-base leading-relaxed">
      <p className="font-semibold text-pretty">{ai.issue}</p>
      <Sub>이런 시각이 있어요</Sub>
      <ul className="list-disc pl-5">{ai.pros.map((t) => <li key={t}>{t}</li>)}</ul>
      <Sub>다른 시각도 있어요</Sub>
      <ul className="list-disc pl-5">{ai.cons.map((t) => <li key={t}>{t}</li>)}</ul>
      {ai.notes && ai.notes.length > 0 && <><Sub>나온 이야기</Sub><ul className="list-disc pl-5">{ai.notes.map((t) => <li key={t}>{t}</li>)}</ul></>}
      <Sub>남은 질문</Sub>
      <p className="text-pretty">{ai.question}</p>
    </div>
  );
}

export function PostCard({ post, mine, detail, onOpen, preview, nickname }: { post: FeedPost; mine?: boolean; detail?: boolean; onOpen?: () => void; preview?: boolean; nickname?: string }) {
  const isAi = !!post.ai;
  const tc = TOPIC_COLOR[post.topic];
  const style: CSSProperties | undefined = isAi ? { backgroundImage: `linear-gradient(135deg, ${tc}17, transparent 60%)`, boxShadow: `0 10px 28px ${tc}47` } : undefined;
  return (
    <article data-testid={isAi ? "story-ai-post" : "story-post"} className={`flex flex-col gap-3 p-4 ${SOFT_CARD}`} style={style}>
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {isAi && post.ai && <AiLabel persona={post.ai.p} />}
        <TopicChip topic={post.topic} />
        <span className="text-sm font-bold">{isAi ? (post.ai ? PERSONA_NAME[post.ai.p] : "") : nickname ?? nicknameOf(post.h)}</span>
        {!preview && <span className="text-xs text-muted-foreground">{timeText(post.at)}</span>}
        {mine && <span data-testid="story-mine-chip" className={`rounded-full px-2 py-0.5 text-xs font-bold ring-1 ring-amber-500/50 ${GOLD_TEXT}`}>내 글</span>}
      </header>
      {isAi && post.ai ? <AiBlock ai={post.ai} /> : <p className={`whitespace-pre-wrap break-words text-base font-semibold leading-[1.55] text-pretty ${detail || preview ? "" : "line-clamp-3"}`}>{post.body}</p>}
      {post.attach?.kind === "sector" && <SectorBar attach={post.attach} />}
      {post.attach?.kind === "holdings" && <HoldingChips attach={post.attach} />}
      <p className="text-xs text-muted-foreground">{isAi ? AI_NOTE : HUMAN_NOTE}</p>
      {onOpen && (
        <button type="button" data-testid="story-post-open" onClick={onOpen} className={`tap-row -mb-1 -mr-1 flex min-h-12 items-center justify-end gap-0.5 self-end text-sm font-bold outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${GOLD_TEXT}`}>
          댓글 보기 <ChevronRight aria-hidden className="size-4" />
        </button>
      )}
    </article>
  );
}

export function CommentRow({ c, mine, isAuthor }: { c: FeedComment; mine?: boolean; isAuthor?: boolean }) {
  const ai = c.ai;
  const color = ai ? PERSONA_COLOR[ai.p] : undefined;
  return (
    <li data-testid={ai ? "story-ai-first" : "story-comment"} className={`flex flex-col gap-1.5 py-3 ${ai ? "border-l-[5px] pl-3" : ""}`} style={ai ? { borderColor: color } : undefined}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {ai ? <AiLabel persona={ai.p} /> : <span className="text-sm font-bold">{nicknameOf(c.h)}</span>}
        {isAuthor && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-bold">글쓴이</span>}
        {mine && !ai && <span className={`rounded-full px-2 py-0.5 text-xs font-bold ring-1 ring-amber-500/50 ${GOLD_TEXT}`}>내 댓글</span>}
        <span className="text-xs text-muted-foreground">{timeText(c.at)}</span>
      </div>
      {ai ? <AiBlock ai={ai} /> : <p className="whitespace-pre-wrap break-words text-base leading-relaxed text-pretty">{c.body}</p>}
      {ai && <p className="text-xs text-muted-foreground">{AI_NOTE}</p>}
    </li>
  );
}
