"use client";

// 종목 이야기 화면(5.277 #616 1-a, ui.md 8·8-1절) — 읽기 전용. 위→아래: (체험 배너) · 규칙 카드(1회) · 읽기 전용 줄 · 내 종목 방 · 오늘의 쟁점 · 면책.
// 서버로 나가는 값 0: feed를 받아 내 종목과 기기에서 대조한다. 새 저장 키 0(규칙 카드 닫힘은 feature_usage.dismissedTipIds).
import { useEffect, useMemo, useState } from "react";
import { useAssetData } from "@/contexts/asset-data-context";
import { useForumFeed } from "@/hooks/use-forum-feed";
import { dismissTip, isTipDismissed } from "@/lib/feature-usage";
import { kstTodayString } from "@/lib/asset/import-inherit";
import { track } from "@/lib/analytics/ga";
import { myRooms, roomRowLabel } from "@/lib/forum/client";
import {
  DISCLAIMER, ERROR_ROOM, PAUSED_ROOM, READONLY_LINE, ROOM_END_NOTE, ROOM_NONE, RULES, RULES_DISMISS_ID, RULES_TITLE, SERVER_LINE, TRIAL_BANNER,
} from "@/lib/forum/copy";
import type { ForumPost, PersonaId } from "@/lib/forum/types";
import { isTrialMode } from "@/lib/trial/trial-mode";
import { useForumViewStore } from "@/stores/forum-view-store";
import { useAssetNavigation } from "../../../layout/navigation/navigation-context";
import { PersonaProfile, PostCard, tailLinkLabel } from "./forum-parts";

export function RulesCard({ onDone }: { onDone: () => void }) {
  const [closing, setClosing] = useState(false);
  return (
    <section
      data-testid="forum-rules"
      className={`grid rounded-xl bg-card dark:shadow-sm motion-safe:transition-[grid-template-rows,opacity] motion-safe:duration-[180ms] ease-[cubic-bezier(.4,0,.6,1)] ${closing ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100"}`}
      onTransitionEnd={(e) => { if (closing && e.target === e.currentTarget) onDone(); }}
    >
      <div className="min-h-0 overflow-hidden">
        <div className="flex flex-col gap-2 p-4">
          <h3 className="text-sm font-bold">{RULES_TITLE}</h3>
          <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm text-pretty break-keep">{RULES.map((r) => <li key={r}>{r}</li>)}</ol>
          <button
            type="button"
            data-testid="forum-rules-ok"
            onClick={() => { dismissTip(RULES_DISMISS_ID); if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) onDone(); else setClosing(true); }}
            className="mt-1 min-h-11 rounded-lg bg-brand px-4 text-sm font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-ring/50 tap"
          >확인했어요</button>
        </div>
      </div>
    </section>
  );
}

export function StockForumView() {
  const { assetData } = useAssetData();
  const state = useForumFeed();
  const { navigate } = useAssetNavigation();
  const today = useMemo(() => kstTodayString(), []);
  const trial = isTrialMode();
  const [rulesOpen, setRulesOpen] = useState(() => (typeof window === "undefined" ? false : !isTipDismissed(RULES_DISMISS_ID)));
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [instantKey, setInstantKey] = useState<string | null>(null);
  const [profile, setProfile] = useState<PersonaId | null>(null);

  const feed = state.status === "ready" ? state.feed : null;
  const mine = useMemo(() => (feed ? myRooms(assetData.stocks, feed) : []), [assetData.stocks, feed]);
  // 내 종목 방에 이미 나온 글은 오늘의 쟁점에서 뺀다(같은 글 중복 노출 금지)
  const todayRest = useMemo(() => (feed ? feed.today.filter((p) => !mine.some((m) => m.post.id === p.id)) : []), [feed, mine]);
  const mineTickers = useMemo(() => new Set(mine.map((m) => m.ticker)), [mine]);

  // 종목 한 장 블록에서 들어오면 그 종목 글을 애니메이션 없이 펼친 채(1회 소비)
  useEffect(() => {
    if (!feed) return;
    const t = useForumViewStore.getState().openTicker;
    if (!t) return;
    useForumViewStore.getState().clear();
    const post = feed.latest[t];
    if (post) { const k = `my:${post.id}`; setOpenKey(k); setInstantKey(k); }
  }, [feed]);

  const toggle = (k: string) => { setInstantKey(null); setOpenKey((cur) => (cur === k ? null : k)); };
  const tailFor = (p: ForumPost) => {
    const label = tailLinkLabel(p.persona, mineTickers.has(p.ticker));
    if (!label) return null;
    return { label, onClick: () => navigate(p.persona === "daon" ? { type: "activity", tab: "dividend" } : { type: "activity", tab: "change" }) };
  };
  const openProfile = (p: PersonaId) => { track("feature_use", { category: "forum_persona" }); setProfile(p); };

  return (
    <div data-testid="forum-room" className="flex flex-col gap-3 sm:gap-4 min-w-0 break-keep">
      <h2 className="text-base font-semibold">종목 이야기</h2>
      {trial && <p data-testid="forum-trial-banner" role="status" className="rounded-lg bg-muted/60 px-3 py-2 text-sm text-pretty">{TRIAL_BANNER}</p>}
      {rulesOpen && <RulesCard onDone={() => setRulesOpen(false)} />}
      <p data-testid="forum-readonly" role="status" className="text-sm text-muted-foreground text-pretty">{READONLY_LINE}</p>

      {state.status === "loading" && (
        <div data-testid="forum-loading" aria-hidden className="flex flex-col gap-2 motion-safe:animate-pulse">
          {[0, 1, 2].map((i) => <div key={i} className="h-16 rounded-xl bg-muted/60" />)}
        </div>
      )}
      {state.status === "error" && <p data-testid="forum-error" className="rounded-xl bg-card p-4 text-sm text-muted-foreground dark:shadow-sm">{ERROR_ROOM}</p>}
      {feed?.paused && <p data-testid="forum-paused" className="rounded-xl bg-card p-4 text-sm text-muted-foreground dark:shadow-sm">{PAUSED_ROOM}</p>}

      {feed && !feed.paused && (
        <>
          <section data-testid="forum-my-rooms" aria-label="내 종목 방" className="flex flex-col gap-2">
            {mine.length > 0 ? (
              <>
                <h3 className="text-xs font-semibold text-muted-foreground">내 종목 방</h3>
                {mine.map((m) => {
                  const k = `my:${m.post.id}`;
                  return (
                    <div key={m.ticker} data-testid="forum-room-row" className="flex flex-col gap-1.5">
                      <p className="flex items-baseline justify-between gap-2 px-1 text-sm"><span className="min-w-0 truncate font-semibold">{m.name}</span><span className="shrink-0 text-xs text-muted-foreground">{roomRowLabel(m.post, today)}</span></p>
                      <PostCard post={m.post} today={today} open={openKey === k} instant={instantKey === k} onToggle={() => toggle(k)} onProfile={openProfile} tail={tailFor(m.post)} />
                    </div>
                  );
                })}
                <p className="px-1 text-xs text-muted-foreground">{ROOM_END_NOTE}</p>
              </>
            ) : (
              <p data-testid="forum-room-none" className="px-1 text-sm text-muted-foreground">{ROOM_NONE}</p>
            )}
          </section>

          {todayRest.length > 0 && (
            <section data-testid="forum-today" aria-label="오늘의 쟁점" className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold text-muted-foreground">오늘의 쟁점</h3>
              {todayRest.map((p) => {
                const k = `today:${p.id}`;
                const isMine = mineTickers.has(p.ticker);
                return <PostCard key={p.id} post={p} today={today} open={openKey === k} onToggle={() => toggle(k)} onProfile={openProfile} mine={isMine} tail={tailFor(p)} />;
              })}
            </section>
          )}
          <p data-testid="forum-disclaimer" className="px-1 text-xs text-muted-foreground">{DISCLAIMER}</p>
          <p data-testid="forum-server-line" className="px-1 text-xs text-muted-foreground">{SERVER_LINE}</p>
        </>
      )}
      <PersonaProfile persona={profile} onClose={() => setProfile(null)} />
    </div>
  );
}
