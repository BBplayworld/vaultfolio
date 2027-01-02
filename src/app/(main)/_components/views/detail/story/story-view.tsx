"use client";

// 이야기 화면(5.280, ui v7) — 세로 스크롤 한 줄기: 목록 → 글 상세 → 쓰기 시트. 탭·필터·반응 0. 목록은 hot 글(최대 3)을 위에 두고 나머지는 등록순(최신 먼저, 날짜 묶음).
// 입구는 상세·주식 `이야기` 타일 1곳. 팀 모드(audience=team)에서는 실측 표식 없이 열면 DOM 0. 자산 데이터는 쓰기 시트의 구성 붙이기에서만 읽는다(이 파일은 읽지 않음).
import { ArrowLeft, MoreHorizontal, PenLine } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { isPreviewEnv } from "@/lib/cloud-sync/config";
import { storyVisible } from "@/lib/forum/story/audit-flag";
import { COMMENT_MAX, REPORT_REASONS, type ReportReason } from "@/lib/forum/story/constants";
import { codeMessage } from "@/lib/forum/story/errors";
import { deriveThreadKeys, readIdentity } from "@/lib/forum/story/identity";
import { checkNick, NICK_LINE, NICK_MAX } from "@/lib/forum/story/nick";
import { sanitizeNickname, useNickname } from "@/hooks/use-nickname";
import { withoutArchiveNotice } from "@/lib/asset/asset-storage";
import { checkStoryText, locateRule, normBody, whyOf, type Blocked, type WhyCode } from "@/lib/forum/story/text";
import { BlockedSentences, scrollToBlocked } from "./story-blocked";
import type { FeedPost, FeedStub } from "@/lib/forum/story/types";
import { hotIds } from "@/lib/forum/story/hot";
import { feedScrollTarget } from "./scroll-restore";
import { ScrollToTop } from "../../../layout/floating/scroll-to-top";
import { markStoryVisited } from "./use-story-entry";
import { useCappedText } from "./use-capped-text";
import { CommentRow, PostCard, AiBlock, AiLabel, AI_NOTE } from "./story-card";
import { storyActions, useMineHashes, useStoryFeed, writeEnvLabel } from "./story-data";
import { GOLD_TEXT, STORY_GOLD } from "./story-theme";
import { BRAND_PILL, WriteSheet } from "./story-write-sheet";

const RULES_KEY = "story_rules_seen"; // 규칙 카드 닫힘(로컬 UI 표식 — 자산·키 아님, 값 "1")
const REASON_LABEL: Record<ReportReason, string> = { advice: "권유처럼 보여요", private: "연락처·개인정보", abuse: "욕설·광고", other: "그 밖" };
const ENV_BANNER = { preview: "미리보기 환경이에요. 글은 하루 뒤 지워져요", audit: "실측 모드예요. 글은 공개되지 않고 곧 지워져요" } as const;
const isPost = (p: FeedPost | FeedStub): p is FeedPost => !("s" in p);

function dayLabel(at: number, now = Date.now()): string {
  const k = (t: number) => new Date(t + 9 * 3600_000).toISOString().slice(0, 10);
  const diff = Math.round((Date.parse(k(now)) - Date.parse(k(at))) / 86_400_000);
  if (diff <= 0) return "오늘";
  if (diff === 1) return "어제";
  const d = new Date(at + 9 * 3600_000);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
}

export function StoryView() {
  if (!storyVisible()) return null; // 팀 모드 일반 진입: 화면 DOM 0
  return <StoryScreen />;
}

function StoryScreen() {
  useEffect(() => { markStoryVisited(); }, []); // 첫 진입 표식 — 홈 아이콘 점·소개 줄 숨김
  const { state, reload, afterWrite } = useStoryFeed();
  const [openId, setOpenId] = useState<string | null>(null);
  const [writeOpen, setWriteOpen] = useState(false);
  const [rulesSeen, setRulesSeen] = useState(true);
  const [scrolled, setScrolled] = useState(false);
  const banner = isPreviewEnv() ? ENV_BANNER.preview : writeEnvLabel() === "audit" ? ENV_BANNER.audit : null;
  const posts = useMemo(() => (state.status === "ready" ? state.feed.posts : []), [state]);
  const mine = useMineHashes(useMemo(() => posts.map((p) => p.id), [posts]));
  const paused = state.status === "ready" && (state.feed.paused || !state.feed.writeOn);

  useEffect(() => { try { setRulesSeen(localStorage.getItem(RULES_KEY) === "1"); } catch { setRulesSeen(false); } }, []);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 64);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  const dismissRules = () => { setRulesSeen(true); try { localStorage.setItem(RULES_KEY, "1"); } catch { /* 저장 실패해도 닫힘 */ } };

  // 글 상세 ↔ 목록: 상세를 열 때 같은 주소로 history 1칸을 쌓고, 브라우저 뒤로가기(popstate)는 목록으로만 돌린다(state 값은 쓰지 않는다)
  const pushed = useRef(false);
  const lastOpen = useRef<{ id: string; y: number } | null>(null); // 열었던 글·열기 직전 스크롤 — 뒤로 가면 이 글 위치로 복원
  const openPost = (id: string) => { lastOpen.current = { id, y: window.scrollY }; window.history.pushState(null, "", window.location.href); pushed.current = true; setOpenId(id); };
  const closePost = () => { if (pushed.current) { pushed.current = false; window.history.back(); } setOpenId(null); };
  useEffect(() => {
    const onPop = () => { if (pushed.current) { pushed.current = false; setOpenId(null); } };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  // 목록으로 돌아오면(상세가 닫히고 피드가 다시 그려진 뒤) 열었던 글로 스크롤 — 글이 아직 안 그려졌으면 다음 렌더에서 다시 시도
  useLayoutEffect(() => {
    const t = lastOpen.current;
    if (openId || !t || state.status === "loading") return;
    const el = document.querySelector(`[data-post-id="${CSS.escape(t.id)}"]`);
    window.scrollTo({ top: feedScrollTarget(el ? el.getBoundingClientRect().top : null, window.scrollY, t.y), behavior: "auto" }); // 즉시 이동(reduced-motion 포함)
    lastOpen.current = null;
  });
  const open = openId ? posts.find((p) => p.id === openId) : undefined;
  const hot = hotIds(posts.filter(isPost), Date.now());
  if (openId && open && isPost(open)) {
    return <StoryDetail hot={hot.includes(open.id)} post={open} mine={mine} onBack={closePost} onChanged={reload} onSent={afterWrite} paused={paused} />;
  }

  const hotPosts = hot.flatMap((id) => posts.filter(isPost).filter((p) => p.id === id));
  // 나머지는 날짜별 묶음 — 시간순(최신 먼저)
  const groups: { day: string; items: (FeedPost | FeedStub)[] }[] = [];
  for (const p of posts.filter((x) => !hot.includes(x.id)).sort((a, b) => b.at - a.at)) {
    const day = dayLabel(p.at);
    const g = groups.at(-1);
    if (g && g.day === day) g.items.push(p); else groups.push({ day, items: [p] });
  }
  const writeBtn = (cls: string, testId: string) => (
    <Button type="button" variant="brand" data-testid={testId} className={`h-10 gap-1.5 px-4 text-sm ${BRAND_PILL} ${cls}`} onClick={() => setWriteOpen(true)}><PenLine aria-hidden className="size-4" />글 쓰기</Button>
  );

  return (
    <div data-testid="story-feed" data-screenshot-hide className="mx-auto flex w-full min-w-0 max-w-[720px] flex-col gap-3 view-enter">
      <div className="flex items-start justify-between gap-3">
        <div data-testid="story-mast" className="flex min-w-0 flex-col gap-1">
          <h1 className="text-3xl font-black leading-tight tracking-tight">이야기</h1>
          <p className="text-sm text-balance break-keep text-muted-foreground">사람과 AI가 함께 쓰는 공개 이야기예요</p>
        </div>
        <span className={`motion-safe:transition-[opacity,transform] motion-safe:duration-150 ${scrolled ? "pointer-events-none scale-90 opacity-0" : ""}`}>{writeBtn("", "story-write")}</span>
      </div>
      {banner && <p data-testid="story-env-banner" className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">{banner}</p>}
      {!rulesSeen && (
        <section data-testid="story-rules" className="flex flex-col gap-2 rounded-[20px] bg-card p-4 shadow-sm">
          <h2 className="text-base font-bold">이야기 규칙</h2>
          <ul className="list-disc break-keep pl-5 text-sm leading-relaxed [overflow-wrap:anywhere]">
            <li>익명 닉네임으로 올린 공개 글만 저장돼요.</li>
            <li>내 자산 원본(금액·수량·계좌)은 서버에 저장되지 않아요.</li>
            <li>사고파는 권유·확정적인 예측은 올릴 수 없어요.</li>
          </ul>
          <p className="break-keep text-xs text-muted-foreground [overflow-wrap:anywhere]">불법 금융 피해는 1332(금융감독원)로 문의할 수 있어요.</p>
          <Button type="button" variant="brand" size="sm" data-testid="story-rules-ok" className="h-10 self-start px-4 font-bold" onClick={dismissRules}>알겠어요</Button>
        </section>
      )}

      {state.status === "loading" && <div aria-hidden className="flex flex-col gap-3">{[0, 1, 2].map((i) => <div key={i} className="h-36 rounded-[20px] bg-muted/60 motion-safe:animate-pulse" />)}</div>}
      {state.status === "error" && (
        <div data-testid="story-error" className="flex flex-col items-start gap-2 rounded-[20px] bg-card p-4 shadow-sm">
          <p className="text-base font-bold">지금은 이야기를 불러올 수 없어요</p>
          <Button type="button" variant="outline" className="h-10" onClick={reload}>다시 시도</Button>
        </div>
      )}
      {state.status === "ready" && state.feed.paused && <p data-testid="story-paused" role="status" className="rounded-lg bg-muted px-3 py-2 text-sm font-bold">글쓰기는 잠시 쉬고 있어요</p>}
      {state.status === "ready" && posts.length === 0 && (
        <div data-testid="story-empty" className="flex flex-col items-center gap-2 py-10 text-center">
          <div aria-hidden className="grid grid-cols-2 gap-1"><span className="size-6 rounded-lg bg-brand" /><span className="size-6 rounded-lg bg-foreground" /><span className="size-6 rounded-lg bg-muted" /><span className="size-6 rounded-lg" style={{ background: STORY_GOLD }} /></div>
          <p className="text-lg font-bold">아직 이야기가 없어요</p>
          <p className="max-w-[18rem] break-keep text-sm text-muted-foreground text-pretty [overflow-wrap:anywhere]">첫 글을 남기면 다른 사람과 AI가 함께 이야기해요. 금액·수량은 올라가지 않아요.</p>
          {writeBtn("mt-1", "story-empty-write")}
        </div>
      )}
      {hotPosts.length > 0 && (
        <section data-testid="story-hot" aria-label="지금 댓글이 많은 글" className="flex flex-col gap-5">
          {hotPosts.map((p) => <div key={p.id} data-post-id={p.id}><PostCard post={p} hot mine={mine.has(p.h)} onOpen={() => openPost(p.id)} /></div>)}
        </section>
      )}
      {groups.map((g) => (
        <section key={g.day} className="flex flex-col gap-5">
          <h2 data-testid="story-date-header" className="sticky top-[max(var(--trial-bar-h,0px),env(safe-area-inset-top,0px))] z-10 -mx-3 flex items-center gap-2 bg-background px-3 py-1 text-xs font-bold text-muted-foreground"><span>{g.day}</span><span aria-hidden className="h-px flex-1 bg-foreground/10" /></h2>
          {g.items.map((p, i) => isPost(p) ? (
            <div key={p.id} data-post-id={p.id} className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-300" style={{ animationDelay: `${Math.min(i, 3) * 40}ms`, animationFillMode: "backwards" }}>
              <PostCard post={p} mine={mine.has(p.h)} onOpen={() => openPost(p.id)} />
            </div>
          ) : (
            <p key={p.id} data-testid="story-stub" className="rounded-[20px] bg-muted/50 px-4 py-3 text-sm text-muted-foreground">{p.s === "deleted" ? "삭제된 글이에요" : mine.has(p.h) ? "신고로 가려진 글이에요" : "가려진 글이에요"}</p>
          ))}
        </section>
      ))}

      {scrolled && !writeOpen && (
        <div className="pointer-events-none fixed bottom-[calc(80px+env(safe-area-inset-bottom))] right-4 z-20 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-3 motion-safe:duration-200">
          <Button type="button" variant="brand" data-testid="story-write-fab" className={`pointer-events-auto h-12 gap-1.5 px-5 text-base ${BRAND_PILL}`} onClick={() => setWriteOpen(true)}><PenLine aria-hidden className="size-4" />글 쓰기</Button>
        </div>
      )}
      {/* 맨 위로 — 글 쓰기 버튼(바닥 80px·높이 48px) 위에 */}
      {!writeOpen && <ScrollToTop className="right-4 bottom-[calc(140px+env(safe-area-inset-bottom))] sm:bottom-[calc(140px+env(safe-area-inset-bottom))]" />}
      <WriteSheet open={writeOpen} onOpenChange={setWriteOpen} paused={paused} onPosted={afterWrite} banner={banner} />
    </div>
  );
}

function StoryDetail({ post, hot, mine, onBack, onChanged, onSent, paused }: { hot?: boolean; post: FeedPost; mine: Set<string>; onBack: () => void; onChanged: () => void; onSent: () => void; paused: boolean }) {
  const { text, setText, bind, count } = useCappedText(COMMENT_MAX);
  // 댓글 칸 자동 높이 — 내용만큼 44px(min-h-11)에서 112px(max-h-28)까지, 비우면 원래 높이
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "";
    if (text) el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  }, [text]);
  const [err, setErr] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const isMine = mine.has(post.h);
  const aiFirst = post.comments.filter((c) => c.ai && c.ai.voice?.t !== "follow"); // 첫 댓글만 맨 위
  const rest = post.comments.filter((c) => !aiFirst.includes(c)); // 사람 댓글과 AI 이어 댓글은 시간순
  const humans = post.comments.filter((c) => !c.ai);
  const body = normBody(text);
  const l1 = body ? checkStoryText(body, false) : null;
  useEffect(() => { window.scrollTo({ top: 0 }); }, [post.id]);

  const [savedNick, saveNick] = useNickname();
  const [nickDraft, setNickDraft] = useState(""); // 입력 중 닉네임은 로컬 초안 — 올리기에 성공해야 자산 닉네임으로 저장(키 입력마다 저장 금지)
  const savedCheck = checkNick(savedNick);
  const showNickInput = !savedCheck.ok; // 저장된 닉네임이 없을 때만(초안이 유효해져도 칸은 유지)
  const nickname = nickDraft;
  const nickCheck = savedCheck.ok ? savedCheck : checkNick(nickDraft);
  // 낙관적 댓글 — 올리는 즉시 목록에 보이고(입력은 바로 비움), 서버가 거절하면 목록에서 빼고 쓰던 내용을 되돌린다
  const [pending, setPending] = useState<{ id: string; body: string; nick: string; at: number; ok: boolean }[]>([]);
  const [myH, setMyH] = useState("");
  useEffect(() => { const id = readIdentity(); if (id) void deriveThreadKeys(id.seed, post.id).then((k) => setMyH(k.h)).catch(() => {}); else setMyH(""); }, [post.id]);
  // 서버 반영된 댓글이 새 글 데이터(피드는 최대 60초 캐시)에 들어오면 임시 댓글을 걷는다. 90초가 지나도 안 보이면(숨김·지연) 걷는다
  useEffect(() => {
    setPending((p) => p.filter((x) => !(x.ok && (post.comments.some((c) => !c.ai && c.body === x.body && (!myH || c.h === myH)) || Date.now() - x.at > 90_000))));
  }, [post, myH]);
  const [confirmSend, setConfirmSend] = useState(false);
  const sendRef = useRef<HTMLButtonElement>(null);
  // 확인 창을 닫으면 초점을 올리기 버튼으로(올린 뒤엔 버튼이 비활성이라 입력칸으로)
  const restoreFocus = (e: Event) => { e.preventDefault(); const b = sendRef.current; (b && !b.disabled ? b : inputRef.current)?.focus({ preventScroll: true }); };
  const [blocked, setBlocked] = useState<{ body: string; why: WhyCode; at: Blocked[] } | null>(null); // 걸린 문장(본문이 바뀌면 숨김)
  const askSend = () => {
    if (!body || paused || !nickCheck.ok) return;
    if (l1 && !l1.ok) { setErr(null); setBlocked({ body, why: whyOf(l1.code), at: locateRule(body, false) }); scrollToBlocked(); return; }
    setErr(null); setBlocked(null); setConfirmSend(true);
  };
  const send = () => {
    if (!body || paused || !nickCheck.ok) return;
    const tmp = { id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, body, nick: nickCheck.nick, at: Date.now(), ok: false };
    setErr(null); setText(""); setPending((p) => [...p, tmp]);
    requestAnimationFrame(() => document.querySelector(`[data-pending-id="${tmp.id}"]`)?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
    void storyActions.comment({ threadId: post.id, body, nick: nickCheck.nick }).then((r) => {
      if (!r.ok) {
        setPending((p) => p.filter((x) => x.id !== tmp.id));
        setText((cur) => (cur ? cur : tmp.body));
        if (r.code === "text-rule" || r.code === "l3-reject") setBlocked({ body: tmp.body, why: r.why ?? "other", at: r.at ?? [] });
        else setErr(codeMessage(r.code ?? ""));
        return;
      }
      setPending((p) => p.map((x) => (x.id === tmp.id ? { ...x, ok: true } : x)));
      withoutArchiveNotice(() => { if (!savedCheck.ok) saveNick(tmp.nick); }); // 올리기에 성공했을 때만 자산 닉네임으로 저장
      onSent();
      window.setTimeout(() => setPending((p) => p.filter((x) => x.id !== tmp.id)), 90_000);
    });
  };
  const remove = async () => {
    const r = await storyActions.remove({ threadId: post.id, targetId: post.id });
    setConfirmDel(false);
    if (!r.ok) { toast.error(codeMessage(r.code ?? "")); return; }
    toast.success("삭제했어요"); onBack(); onChanged();
  };

  return (
    <div data-testid="story-detail" data-screenshot-hide className="mx-auto flex w-full min-w-0 max-w-[720px] flex-col gap-3 view-enter">
      <div className="flex items-center justify-between">
        <button type="button" onClick={onBack} aria-label="목록으로" className="tap-row -ml-2 flex min-h-10 items-center gap-1 px-2 text-base font-bold outline-none focus-visible:ring-2 focus-visible:ring-ring/50"><ArrowLeft aria-hidden className="size-5" />글</button>
        <div className="relative">
          <button type="button" data-testid="story-kebab" aria-label="더보기" aria-expanded={menu} onClick={() => setMenu((v) => !v)} className="tap-icon grid size-10 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/50"><MoreHorizontal aria-hidden className="size-5" /></button>
          {menu && (
            <div className="absolute right-0 top-11 z-20 min-w-28 rounded-xl bg-popover p-1 shadow-lg ring-1 ring-foreground/10">
              {post.ai ? <p className="px-3 py-2 text-sm text-muted-foreground">AI 글이에요</p> : isMine
                ? <button type="button" className="tap-row min-h-10 w-full rounded-lg px-3 text-left text-sm font-bold text-destructive" onClick={() => { setMenu(false); setConfirmDel(true); }}>삭제</button>
                : <button type="button" className="tap-row min-h-10 w-full rounded-lg px-3 text-left text-sm font-bold" onClick={() => { setMenu(false); setReportOpen(true); }}>신고</button>}
            </div>
          )}
        </div>
      </div>
      <PostCard post={post} hot={hot} detail mine={isMine} />
      {post.summary && (
        <section data-testid="story-ai-summary" className="flex flex-col gap-2 rounded-[20px] bg-card p-4" style={{ boxShadow: `0 10px 28px ${STORY_GOLD}40` }}>
          <div className="flex items-center gap-2"><AiLabel /><span className={`text-sm font-bold ${GOLD_TEXT}`}>AI 종합 · 댓글 {humans.length}개 기준</span></div>
          <AiBlock ai={post.summary.ai} kind="summary" />
          <p className="break-keep text-xs text-muted-foreground [overflow-wrap:anywhere]">{AI_NOTE}</p>
        </section>
      )}
      <section data-testid="story-comments" className="flex flex-col">
        <h2 className="sticky top-[max(var(--trial-bar-h,0px),env(safe-area-inset-top,0px))] z-10 -mx-3 bg-background px-3 py-1 text-sm font-bold">댓글 {post.comments.length + pending.length}</h2>
        <div className="my-2 flex flex-col gap-1 rounded-2xl bg-card p-2 shadow-sm">
          {showNickInput && (
            <div data-testid="story-comment-nick" className="flex flex-col gap-1 px-1">
              <input data-testid="story-comment-nick-input" value={nickname} maxLength={NICK_MAX} onChange={(e) => setNickDraft(sanitizeNickname(e.target.value))} placeholder="댓글에 쓸 닉네임(2~8자)" className="min-h-10 rounded-xl bg-background px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring/50" />
              <span role="status" className="break-keep text-xs font-bold [overflow-wrap:anywhere]">{nickname && !nickCheck.ok ? NICK_LINE[nickCheck.code] : nickname ? "사용할 수 있는 닉네임이에요 · 올리면 내 자산 닉네임으로 저장돼요" : "닉네임을 정해 주세요 · 내 자산 닉네임으로 저장돼요"}</span>
            </div>
          )}
          <div className="flex items-end gap-2">
            <textarea ref={inputRef} data-testid="story-comment-input" {...bind} rows={1} placeholder="댓글을 남겨 보세요" className="max-h-28 min-h-11 flex-1 resize-none break-keep [overflow-wrap:anywhere] rounded-xl bg-muted/45 px-3 py-2.5 text-base outline-none focus-visible:ring-2 focus-visible:ring-brand" />
            <Button ref={sendRef} type="button" variant="brand" data-testid="story-comment-send" className={`h-11 px-4 ${BRAND_PILL}`} disabled={!body || paused || !nickCheck.ok} onClick={askSend}>올리기</Button>
          </div>
          {blocked && blocked.body === body && <BlockedSentences body={body} why={blocked.why} at={blocked.at} />}
          {(err || paused) && <p role="alert" className="px-1 text-xs font-bold">{err ?? "글쓰기는 잠시 쉬고 있어요"}</p>}
          <p className="break-keep px-1 text-xs text-muted-foreground tabular-nums [overflow-wrap:anywhere]"><span data-testid="story-comment-count">{count} / {COMMENT_MAX}</span> · {nickCheck.ok ? `${nickCheck.nick} 닉네임으로 공개돼요 · 사고파는 권유·확정적인 예측은 쓸 수 없어요` : "사고파는 권유·확정적인 예측은 쓸 수 없어요"}</p>
        </div>
        <ul className="flex flex-col divide-y divide-foreground/10">
          {[...aiFirst, ...rest].map((c) => <CommentRow key={c.id} c={c} isAuthor={!c.ai && c.h === post.h} mine={mine.has(c.h)} />)}
          {pending.map((x) => <CommentRow key={x.id} pendingId={x.id} c={{ id: x.id, h: myH, body: x.body, nick: x.nick, at: x.at }} isAuthor={!!myH && myH === post.h} mine />)}
        </ul>
        {post.comments.length + pending.length === 0 && <p className="py-3 text-sm text-muted-foreground">첫 댓글을 남겨 보세요</p>}
      </section>
      <AlertDialog open={confirmSend} onOpenChange={setConfirmSend}>
        <AlertDialogContent data-testid="story-comment-confirm" onCloseAutoFocus={restoreFocus}>
          <AlertDialogHeader>
            <AlertDialogTitle>올리기 전 확인</AlertDialogTitle>
            <AlertDialogDescription>{nickCheck.ok ? `${nickCheck.nick} 닉네임으로 ` : ""}누구나 볼 수 있게 올라가고, 올린 댓글은 직접 지울 수 없어요.</AlertDialogDescription>
          </AlertDialogHeader>
          <p data-testid="story-comment-preview" className="max-h-48 overflow-y-auto whitespace-pre-wrap break-keep rounded-xl bg-muted/45 px-3 py-2.5 text-base leading-relaxed [overflow-wrap:anywhere]">{body}</p>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-12 sm:h-10">취소</AlertDialogCancel>
            <AlertDialogAction data-testid="story-comment-confirm-ok" className={`${buttonVariants({ variant: "brand" })} h-12 sm:h-10`} onClick={send}>올리기</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <ReportSheet open={reportOpen} onOpenChange={setReportOpen} threadId={post.id} targetId={post.id} />
      <Sheet open={confirmDel} onOpenChange={setConfirmDel}>
        <SheetContent side="bottom" hideClose className="gap-3 rounded-t-[20px] p-4">
          <SheetTitle className="text-lg font-black">글을 삭제할까요?</SheetTitle>
          <SheetDescription className="text-sm text-muted-foreground">삭제하면 되돌릴 수 없어요 · 다른 사람 화면에서는 잠시 뒤 사라져요</SheetDescription>
          <div className="flex gap-2 pb-[env(safe-area-inset-bottom)]"><Button variant="outline" className="h-12 flex-1" onClick={() => setConfirmDel(false)}>취소</Button><Button variant="destructive" data-testid="story-delete-ok" className="h-12 flex-1 font-bold" onClick={remove}>삭제</Button></div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

function ReportSheet({ open, onOpenChange, threadId, targetId }: { open: boolean; onOpenChange: (o: boolean) => void; threadId: string; targetId: string }) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = useCallback(async () => {
    if (!reason || busy) return;
    setBusy(true);
    const r = await storyActions.report({ threadId, targetId, reason });
    setBusy(false);
    if (!r.ok) { toast.error(codeMessage(r.code ?? "")); return; }
    toast.success("신고했어요"); setReason(null); onOpenChange(false);
  }, [reason, busy, threadId, targetId, onOpenChange]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" hideClose data-testid="report-sheet" className="gap-3 rounded-t-[20px] p-4">
        <SheetTitle className="text-lg font-black">신고</SheetTitle>
        <SheetDescription className="text-sm text-muted-foreground">어떤 점이 문제인가요?</SheetDescription>
        <div role="radiogroup" aria-label="신고 사유" className="flex flex-col gap-2">
          {REPORT_REASONS.map((r, n) => (
            <button key={r} type="button" role="radio" aria-checked={reason === r} data-testid={`report-reason-${n}`} onClick={() => setReason(r)} className={`tap min-h-[52px] rounded-xl px-3 text-left text-sm font-bold outline-none focus-visible:ring-2 focus-visible:ring-brand ${reason === r ? "bg-amber-500 text-black" : "bg-muted/45"}`}>{REASON_LABEL[r]}</button>
          ))}
        </div>
        <div className="flex gap-2 pb-[env(safe-area-inset-bottom)]">
          <Button variant="outline" className="h-12 flex-1" onClick={() => onOpenChange(false)}>취소</Button>
          <Button variant="brand" data-testid="report-submit" className={`h-12 flex-[2] ${BRAND_PILL}`} disabled={!reason || busy} onClick={submit}>신고하기</Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
