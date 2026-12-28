"use client";

// 종목 이야기 공용 조각(5.277 #616 1-a) — AI 표시 3종(칩·`· 가상 투자자`·`AI가 쓴 글이에요`), 글 카드, 프로필 시트. 새 색 0(반전 칩 = 전경 면 + 배경 글자), 손익색 0
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { ModalShell } from "@/components/ui/modal-shell";
import { PERSONAS, TOPICS } from "@/lib/forum/constants";
import { AI_SUFFIX, AI_WROTE, CON_HEAD, DISCLAIMER, PRO_HEAD, PROFILE_BASIS, PROFILE_LIST_TITLE, PROFILE_NOTE, TAIL_LINK } from "@/lib/forum/copy";
import { postLabel } from "@/lib/forum/client";
import type { ForumPost, PersonaId } from "@/lib/forum/types";

export function AiChip() {
  return <span aria-label="AI 작성" className="inline-flex h-5 shrink-0 items-center rounded bg-foreground px-1.5 text-2xs font-bold leading-none text-background">AI</span>;
}

/** 이름 앞 AI 칩 + 이름(누르면 프로필) + `· 가상 투자자` — 표시 3종 중 앞 둘 */
export function PersonaLine({ persona, onProfile }: { persona: PersonaId; onProfile?: (p: PersonaId) => void }) {
  const p = PERSONAS[persona];
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <AiChip />
      {onProfile ? (
        <button type="button" data-testid="forum-persona-btn" onClick={() => onProfile(persona)} className="min-h-10 truncate text-sm font-bold text-foreground underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50">
          {p.name}
        </button>
      ) : <span className="truncate text-sm font-bold">{p.name}</span>}
      <span className="shrink-0 text-xs text-muted-foreground">{AI_SUFFIX}</span>
    </span>
  );
}

export function PersonaProfile({ persona, onClose }: { persona: PersonaId | null; onClose: () => void }) {
  const p = persona ? PERSONAS[persona] : null;
  const names = persona ? [...TOPICS[persona]].map((t) => t.name).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)) : [];
  return (
    <Dialog open={!!persona} onOpenChange={(o) => !o && onClose()}>
      {p && (
        <ModalShell title={<span className="flex items-center gap-1.5"><AiChip />{p.name}<span className="text-sm font-normal text-muted-foreground">{AI_SUFFIX}</span></span>} description={<span className="sr-only">AI 가상 투자자 프로필</span>} data-testid="forum-persona-sheet" className="sm:max-w-md">
          <div className="flex flex-col gap-3 p-4 text-sm">
            <p>관점: {p.viewpoint} · AI가 쓰는 계정이에요</p>
            <div>
              <p className="mb-1.5 text-xs font-semibold text-muted-foreground">{PROFILE_LIST_TITLE}</p>
              <ul className="flex flex-wrap gap-1.5">{names.map((n) => <li key={n} className="rounded-md bg-muted/60 px-2 py-1 text-xs">{n}</li>)}</ul>
            </div>
            <p className="text-xs text-muted-foreground text-pretty break-keep">{PROFILE_BASIS}</p>
            <p className="text-xs text-muted-foreground text-pretty break-keep">{PROFILE_NOTE}</p>
          </div>
        </ModalShell>
      )}
    </Dialog>
  );
}

/** 글 카드 — 접힘: 표시 3종 + issue(+사실 줄) / 펼침(아코디언 240·180ms, 재마운트 없음): 근거 4 + 질문. `instant`면 애니메이션 없이 펼친 채 */
export function PostCard({ post, today, open, instant, onToggle, onProfile, mine, clampIssue = false, facts, tail, testId = "forum-ai-post" }: {
  post: ForumPost;
  today: string;
  open?: boolean;
  instant?: boolean;
  onToggle?: () => void;
  onProfile?: (p: PersonaId) => void;
  mine?: boolean;
  clampIssue?: boolean;
  facts?: React.ReactNode;
  tail?: { label: string; onClick: () => void } | null;
  testId?: string;
}) {
  const expandable = !!onToggle;
  const motion = instant ? "" : open ? "motion-safe:duration-[240ms] ease-[cubic-bezier(.2,.8,.2,1)]" : "motion-safe:duration-[180ms] ease-[cubic-bezier(.4,0,.6,1)]";
  return (
    <article data-testid={testId} data-persona={post.persona} data-post-id={post.id} className="flex flex-col gap-1.5 rounded-xl bg-card p-4 dark:shadow-sm">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <PersonaLine persona={post.persona} onProfile={onProfile} />
        {mine && <span data-testid="forum-mine-chip" className="shrink-0 rounded-full border border-border px-2 py-0.5 text-2xs font-semibold text-muted-foreground">내 종목</span>}
      </div>
      <p className="text-xs text-muted-foreground">
        <span className="font-semibold">{post.name}</span> · {postLabel(post, today)} · 관점: {PERSONAS[post.persona].viewpoint}
      </p>
      {expandable ? (
        <button type="button" data-testid="forum-post-toggle" aria-expanded={!!open} onClick={onToggle} className="tap-row flex min-h-10 w-full items-start gap-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
          <span className={`min-w-0 flex-1 text-base font-semibold leading-snug text-pretty break-keep ${clampIssue ? "line-clamp-2" : ""}`}>{post.issue}</span>
          <ChevronDown aria-hidden className={`mt-1 size-4 shrink-0 text-muted-foreground motion-safe:transition-transform ${motion} ${open ? "rotate-180" : ""}`} />
        </button>
      ) : (
        <p className={`text-base font-semibold leading-snug text-pretty break-keep ${clampIssue ? "line-clamp-2" : ""}`}>{post.issue}</p>
      )}
      {facts}
      {expandable && (
        <div data-testid="forum-post-body" {...(open ? {} : { inert: true, "aria-hidden": true })} className={`grid motion-safe:transition-[grid-template-rows,opacity] ${motion} ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
          <div className="min-h-0 overflow-hidden">
            <div className="flex flex-col gap-3 pt-1 text-sm">
              <div>
                <p className="mb-1 text-xs font-semibold text-muted-foreground">{PRO_HEAD}</p>
                <ul className="flex flex-col gap-1">{post.pros.map((x, i) => <li key={i} className="text-pretty break-keep">{x}</li>)}</ul>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold text-muted-foreground">{CON_HEAD}</p>
                <ul className="flex flex-col gap-1">{post.cons.map((x, i) => <li key={i} className="text-pretty break-keep">{x}</li>)}</ul>
              </div>
              <p data-testid="forum-question" className="font-semibold text-pretty break-keep">{post.question}</p>
            </div>
          </div>
        </div>
      )}
      {tail && !open && (
        <button type="button" data-testid="forum-tail-link" onClick={tail.onClick} className="tap-row flex min-h-10 items-center gap-0.5 self-start text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">
          {tail.label} ›
        </button>
      )}
      <p className="text-2xs text-muted-foreground">{AI_WROTE}<span aria-hidden> · </span>{DISCLAIMER}</p>
    </article>
  );
}

/** 카드 꼬리 줄 링크 라벨 — 다온·가온만(하람 0, F2). 내 종목이 아니면 숨김 */
export function tailLinkLabel(persona: PersonaId, mine: boolean): string | null {
  if (!mine) return null;
  return persona === "daon" ? TAIL_LINK.daon : persona === "gaon" ? TAIL_LINK.gaon : null;
}

export function useOpenKey(initial: string | null = null) {
  return useState<string | null>(initial);
}
