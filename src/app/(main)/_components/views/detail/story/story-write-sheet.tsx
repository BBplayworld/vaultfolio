"use client";

// 이야기 쓰기(5.280, ui v9) — 전면(<768)·상단 중앙(≥768) 다이얼로그 3단계: ① 대상(내 포트폴리오 / 종목·비중 / 그냥 이야기) → ② 내용 → ③ 확인(미리보기+올리기). 주 버튼은 머리에 둔다.
// 주제 칩은 없다: 대상이 카테고리이고, 서버가 요구하는 topic은 대상에서 자동으로 채운다(스키마 변경 0).
// 시트에는 숫자·금액·수량·가격·시점 입력 칸이 없다. 구성은 compose 어댑터가 기기 안에서 만든 구간값뿐이고, 올리기 전 미리보기로 확인한 내용만 공개된다.
// 올리기 실패 시 입력은 그대로 남는다(닫지 않음). 정지·미리보기 환경 안내는 상태 줄로만.
import { Check, ChevronLeft, List, MessageCircle, PieChart, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useAssetData } from "@/contexts/asset-data-context";
import { track } from "@/lib/analytics/ga";
import { isTrialMode } from "@/lib/trial/trial-mode";
import { BODY_MAX, type Topic } from "@/lib/forum/story/constants";
import { codeMessage } from "@/lib/forum/story/errors";
import { canAttachHoldings, composeHoldings, composeSector, supportedHoldings, type DataSource } from "@/lib/forum/story/compose";
import { checkStoryText, isTooLong, locateRule, normBody, TOO_LONG_LINE, whyOf, type Blocked, type WhyCode } from "@/lib/forum/story/text";
import { BlockedSentences, scrollToBlocked } from "./story-blocked";
import type { Attach, FeedAttach, FeedPost } from "@/lib/forum/story/types";
import { useCappedText } from "./use-capped-text";
import { createStepGuard, lockMsFor } from "./step-guard";
import { PostCard, SectorRing, holdingLabel } from "./story-card";
import { storyActions } from "./story-data";
import { KIND_COLOR, KIND_LABEL, SOFT_CARD, STORY_GOLD, type Kind } from "./story-theme";
import { nicknameOf } from "@/lib/forum/story/identity";
import { checkNick, NICK_LINE, NICK_MAX } from "@/lib/forum/story/nick";
import { sanitizeNickname, useNickname } from "@/hooks/use-nickname";

type Mode = Kind;
/** 서버가 요구하는 topic(enum) — 대상에서 자동으로 채운다. 화면 카테고리는 topic이 아니라 attach.kind로 계산한다 */
export const TARGET_TOPIC: Record<Mode, Topic> = { sector: "sector", holdings: "industry", none: "cycle" };
const PLACEHOLDER: Record<Mode, string> = { sector: "이 구성에서 고민되는 점을 적어 주세요", holdings: "이 종목들을 두고 궁금한 점을 적어 주세요", none: "이야기하고 싶은 것을 적어 주세요" };
const RB_NOTE = "수익률이 '수익 5~30%'처럼 범위로 공개돼요 · 정확한 수익률·매입가·금액은 보내지 않아요";
const QTY_NOTE = "보유 수량이 '10~49주'처럼 범위로 공개돼요 · 정확한 수량·금액은 보내지 않아요";
// 링 0 규약(v9): 비선택 = 면 색, 선택 = 골드 면. 초점만 ring-2(brand)
const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-brand";
const OFF = "bg-muted/45";
const ON = "bg-amber-500 text-black";
/** brand pill 버튼 — 인디고 그림자, 비활성은 흐린 인디고 대신 면 색 */
export const BRAND_PILL = "rounded-full font-bold shadow-[0_6px_16px_-4px_rgb(91_111_191/.55)] disabled:bg-muted/45 disabled:text-muted-foreground disabled:opacity-100 disabled:shadow-none";

export function WriteSheet({ open, onOpenChange, paused, onPosted, banner }: { open: boolean; onOpenChange: (o: boolean) => void; paused: boolean; onPosted: () => void; banner: string | null }) {
  const { assetData, exchangeRates } = useAssetData();
  const source: DataSource = isTrialMode() ? "trial" : "mine";
  const [step, setStep] = useState(1);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (step > 1) titleRef.current?.focus(); }, [step]); // 단계 전환 뒤 초점을 제목으로(키보드·스크린리더)
  const { text, setText, bind, count } = useCappedText(BODY_MAX);
  const [pick, setPick] = useState<Mode | null>(null); // 사용자가 고른 대상(null이면 기본값)
  const [picked, setPicked] = useState<string[]>([]);
  const [showPct, setShowPct] = useState(false);
  const [showQty, setShowQty] = useState(false); // 보유 범위 함께 보이기 — 글마다 OFF에서 시작
  const [showRb, setShowRb] = useState(false); // 수익률 범위 함께 보이기 — 글마다 OFF에서 시작
  const [consent, setConsent] = useState(false); // 보유 범위·수익률 범위 공개 동의(한 칸)
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState<{ body: string; why: WhyCode; at: Blocked[] } | null>(null); // 서버가 거절한 글의 걸린 문장(본문이 바뀌면 숨김)
  const [error, setError] = useState<string | null>(null);
  const [prep, setPrep] = useState<{ threadId: string; h: string } | null>(null);
  const [showMore, setShowMore] = useState(false);
  const guard = useRef(createStepGuard());
  const [locked, setLocked] = useState(false);
  // 단계가 바뀌면(열릴 때 포함) 700ms(3단계 올리기는 1500ms) 동안 진행 버튼 잠금 — 다음 → 올리기 연타로 미리보기를 못 보고 올라가는 것을 막는다
  useEffect(() => {
    const ms = lockMsFor(step);
    guard.current.enter(ms); setLocked(true);
    const t = setTimeout(() => setLocked(false), ms);
    return () => clearTimeout(t);
  }, [step, open]);

  const input = useMemo(() => ({ source, stocks: assetData.stocks, rates: exchangeRates }), [source, assetData.stocks, exchangeRates]);
  const holdings = useMemo(() => (source === "mine" ? supportedHoldings(input) : []), [input, source]);
  const holdingsOk = source === "mine" && canAttachHoldings(input);
  const sector = useMemo(() => (source === "mine" ? composeSector(input) : null), [input, source]);
  const sectorOk = source === "mine" && !!sector?.ok;
  // 기본 선택: 포트폴리오(불가면 종목, 둘 다 불가면 그냥 이야기)
  const mode: Mode = pick ?? (sectorOk ? "sector" : holdingsOk ? "holdings" : "none");
  const topic = TARGET_TOPIC[mode];
  const body = normBody(text);
  const l1 = body ? checkStoryText(body, mode !== "none") : null;
  const tooLong = isTooLong(body, BODY_MAX);
  const [savedNick, saveNick] = useNickname();
  const [nickDraft, setNickDraft] = useState<string | null>(null); // 입력 중 닉네임은 로컬 초안 — 올리기 성공 때만 자산 닉네임으로 저장(키 입력마다 저장 금지)
  const nickname = nickDraft ?? savedNick;
  const [anonPick, setAnonPick] = useState<boolean | null>(null);
  const anon = anonPick ?? false; // 기본 = 자산 닉네임(대표 결정 12-30). 자동 별명은 사용자가 켤 때만
  const nickCheck = checkNick(nickname);
  const nickOk = anon || nickCheck.ok;
  const nickLine = anon ? null : !nickname ? "닉네임을 정해 주세요" : nickCheck.ok ? null : NICK_LINE[nickCheck.code];

  useEffect(() => { if (!open) return; setStep(1); setError(null); setBlocked(null); setPrep(null); setShowMore(false); setShowQty(false); setShowRb(false); setConsent(false); }, [open]);

  // 구성 결과(기기 안 계산) — 미리보기·올리기가 같은 값을 쓴다
  const composed = useMemo(() => {
    if (mode === "sector" && sector?.ok) return { attach: sector.attach as Attach, names: undefined as Record<string, string> | undefined };
    if (mode === "holdings") {
      const r = composeHoldings(input, picked, showPct, undefined, showQty, showRb);
      return r.ok ? { attach: r.attach, names: r.names } : null;
    }
    return null;
  }, [mode, sector, input, picked, showPct, showQty, showRb]);
  const qtyOn = mode === "holdings" && showQty && !!composed && composed.attach.kind === "holdings" && composed.attach.items.some((i) => i.qb);
  const rbOn = mode === "holdings" && showRb && !!composed && composed.attach.kind === "holdings" && composed.attach.items.some((i) => i.rb);
  const needConsent = qtyOn || rbOn;
  const qtyBlock = needConsent && !consent; // 동의 체크 전에는 올릴 수 없다
  const consentWhat = [qtyOn ? "보유 범위" : "", rbOn ? "수익률 범위" : ""].filter(Boolean).join("·");
  const attachInvalid = (mode === "sector" && !sectorOk) || (mode === "holdings" && !composed);

  const feedAttach: FeedAttach | undefined = useMemo(() => {
    const a = composed?.attach;
    if (a?.kind === "sector") return a;
    if (a?.kind === "holdings") return { kind: "holdings", otherPct5: a.otherPct5, items: a.items.map((i) => ({ ticker: i.ticker, pct5: i.pct5, qb: i.qb, rb: i.rb, name: composed?.names?.[i.ticker] ?? i.ticker })) };
    return undefined;
  }, [composed]);
  const preview: FeedPost | null = useMemo(() => {
    if (!prep) return null;
    return { id: prep.threadId, h: prep.h, topic, body, attach: feedAttach, at: Date.now(), comments: [] };
  }, [topic, prep, feedAttach, body]);

  const canNext1 = mode === "none" || (!attachInvalid && (mode === "sector" || picked.length >= 1));
  const canNext2 = body.length > 0 && !tooLong;
  const goNext = async () => {
    if (busy || !guard.current.open()) return; // 빠른 두 번 누름으로 단계를 건너뛰지 않는다
    setError(null);
    if (step === 1) { if (canNext1) setStep(2); return; }
    if (tooLong) { setError(TOO_LONG_LINE); return; }
    if (l1 && !l1.ok) { scrollToBlocked(); return; }
    setBusy(true);
    try { setPrep(await storyActions.prepare()); setStep(3); } catch { setError(codeMessage("store")); }
    setBusy(false);
  };
  const submit = async () => {
    if (!prep || busy || paused || !nickOk || qtyBlock || !guard.current.open()) return;
    setBusy(true); setError(null); setBlocked(null);
    const r = await storyActions.post({ threadId: prep.threadId, topic, body, attach: composed?.attach, nick: anon || !nickCheck.ok ? undefined : nickCheck.nick });
    setBusy(false);
    if (!r.ok) {
      if (r.code === "text-rule" || r.code === "l3-reject") setBlocked({ body, why: r.why ?? "other", at: r.at ?? [] });
      else setError(codeMessage(r.code ?? ""));
      return;
    }
    if (!anon && nickCheck.ok && nickCheck.nick !== savedNick) saveNick(nickCheck.nick); // 올리기에 성공했을 때만 자산 닉네임에 저장
    setNickDraft(null);
    track("feature_use", { category: "story_write" });
    toast.success("올렸어요");
    setText(""); setPick(null); setPicked([]); setShowPct(false); setShowQty(false); setShowRb(false); setConsent(false);
    onOpenChange(false);
    onPosted();
  };
  const togglePick = (t: string) => setPicked((p) => (p.includes(t) ? p.filter((x) => x !== t) : p.length >= 5 ? p : [...p, t]));
  // 키보드 대응 — visualViewport 높이·오프셋을 CSS 변수로(미지원이면 100dvh)
  const [vv, setVv] = useState<{ h: number; t: number } | null>(null);
  useEffect(() => {
    if (!open || typeof window === "undefined" || !window.visualViewport) return;
    const v = window.visualViewport;
    const on = () => setVv({ h: v.height, t: v.offsetTop });
    on(); v.addEventListener("resize", on); v.addEventListener("scroll", on);
    return () => { v.removeEventListener("resize", on); v.removeEventListener("scroll", on); setVv(null); };
  }, [open]);
  const vvStyle = vv ? ({ "--vvh": `${vv.h}px`, "--vvt": `${vv.t}px` } as React.CSSProperties) : undefined;

  const sectorHint = source === "mine" && sector && !sector.ok ? (sector.reason === "single" ? "분야가 한 가지라 비중을 만들 수 없어요" : "분야 정보가 아직 없어요") : null;
  const sectorAttach = sector?.ok ? (sector.attach as Extract<FeedAttach, { kind: "sector" }>) : null;
  const nextDisabled = busy || locked || (step === 1 ? !canNext1 : !canNext2);
  const title = step === 1 ? "글 쓰기" : step === 2 ? "내용 쓰기" : "올리기 전 확인";
  const hint = step === 1 && mode === "holdings" && picked.length < 1 ? "종목을 1개 이상 골라 주세요" : null;

  /** 대상 카드 — 선택 = ring-2 골드, 비선택 = 링 0(그림자만). 하위 내용(sub)은 같은 표면 안에 펼쳐 한 덩어리로 보인다 */
  const card = (m: Mode, disabled: boolean, reason: string | null, icon: React.ReactNode, titleText: string, desc: string, preview: React.ReactNode, sub?: React.ReactNode) => (
    <div key={m} data-testid={`write-card-${m}`} className={`${SOFT_CARD} flex min-w-0 flex-col motion-safe:transition-shadow ${m === "none" || detail ? "md:col-span-2" : ""} ${mode === m ? "ring-2 ring-amber-500" : ""}`}>
    <button type="button" role="radio" aria-checked={mode === m} disabled={disabled} data-testid={`write-attach-${m}`} onClick={() => setPick(m)} className={`${FOCUS} tap flex w-full min-w-0 flex-col gap-3 rounded-[20px] p-4 text-left disabled:opacity-50`}>
      <span className="flex items-center gap-3">
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl text-black" style={{ background: KIND_COLOR[m] }}>{icon}</span>
        <span className="flex min-w-0 flex-1 flex-col"><span className="text-lg font-bold">{titleText}</span><span className="text-sm text-muted-foreground">{reason ?? desc}</span></span>
        <span aria-hidden className={`grid size-6 shrink-0 place-items-center rounded-full ${mode === m ? "text-black" : "bg-muted/60"}`} style={mode === m ? { background: STORY_GOLD } : undefined}>{mode === m && <Check className="size-4" />}</span>
      </span>
      {!disabled && !sub && preview}
    </button>
    {sub && <div data-testid={`write-sub-${m}`} className="mx-4 mb-4 border-t border-foreground/10 pt-3 pl-2 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-2 motion-safe:duration-150">{sub}</div>}
    </div>
  );

  const detail = mode === "holdings" && holdingsOk; // 종목 상세 입력은 그 카드 안에 붙여 펼치고, 다른 대상은 묶음 제목으로 떼어 놓는다
  const ruleHit = l1 && !l1.ok ? <BlockedSentences body={body} why={whyOf(l1.code)} at={locateRule(body, mode !== "none")} /> : null;
  const serverHit = blocked && blocked.body === body ? <BlockedSentences body={body} why={blocked.why} at={blocked.at} /> : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        data-testid="write-sheet"
        data-screenshot-hide
        aria-describedby="write-desc"
        onPointerDownOutside={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
        onOpenAutoFocus={(e) => e.preventDefault()}
        style={vvStyle}
        className="flex flex-col gap-0 overflow-hidden p-0 max-md:top-[var(--vvt,0px)] max-md:left-0 max-md:h-[var(--vvh,100dvh)] max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-none max-md:data-[state=open]:slide-in-from-bottom-4 max-md:data-[state=open]:zoom-in-100 sm:max-w-none md:top-[6dvh] md:left-1/2 md:h-auto md:max-h-[88dvh] md:max-w-[640px] md:-translate-x-1/2 md:translate-y-0 md:rounded-2xl"
      >
        <div className="flex h-14 shrink-0 items-center gap-2 border-b border-foreground/10 px-2 max-md:pt-[env(safe-area-inset-top)] md:px-4">
          {step === 1 ? (
            <button type="button" aria-label="닫기" onClick={() => onOpenChange(false)} className={`tap-icon grid size-10 shrink-0 place-items-center rounded-full ${FOCUS}`}><X aria-hidden className="size-5" /></button>
          ) : (
            <button type="button" aria-label="이전" data-testid="write-back" onClick={() => setStep(step - 1)} className={`tap-icon grid size-10 shrink-0 place-items-center rounded-full ${FOCUS}`}><ChevronLeft aria-hidden className="size-6" /></button>
          )}
          <div className="flex min-w-0 flex-1 flex-col items-center gap-1">
            <DialogTitle ref={titleRef} tabIndex={-1} className="truncate text-lg font-semibold outline-none">{title}</DialogTitle>
            <span data-testid="write-progress" role="progressbar" aria-label={`${step}/3`} aria-valuemin={1} aria-valuemax={3} aria-valuenow={step} className="flex gap-1">
              {[1, 2, 3].map((i) => <span key={i} className={`h-1 w-[18px] rounded-full ${i <= step ? "" : "bg-muted"}`} style={i <= step ? { background: STORY_GOLD } : undefined} />)}
            </span>
          </div>
          {step < 3 ? (
            <Button type="button" variant="brand" data-testid="write-next" className={`h-10 shrink-0 px-4 ${BRAND_PILL}`} disabled={busy || locked || nextDisabled} onClick={goNext}>다음</Button>
          ) : (
            <Button type="button" variant="brand" data-testid="write-submit" className={`h-10 shrink-0 px-4 ${BRAND_PILL}`} disabled={busy || paused || locked || !nickOk || qtyBlock} onClick={submit}>{busy ? "올리는 중" : "올리기"}</Button>
          )}
        </div>
        <DialogDescription id="write-desc" className="sr-only">익명으로 공개돼요 · 금액·정확한 수량은 올라가지 않아요</DialogDescription>
        {banner && <p data-testid="story-env-banner" className="mx-4 mt-2 shrink-0 rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">{banner}</p>}
        {paused && <p data-testid="write-paused" role="status" className="mx-4 mt-2 shrink-0 rounded-lg bg-muted px-3 py-2 text-sm font-bold">글쓰기는 잠시 쉬고 있어요</p>}
        {error && <p role="alert" data-testid="write-error" className="mx-4 mt-2 shrink-0 rounded-lg bg-muted px-3 py-2 text-sm font-bold">{error}</p>}

        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-x-hidden overflow-y-auto break-keep [overflow-wrap:anywhere] px-4 py-3 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150 md:px-6 [&>*]:min-w-0 [&>*]:shrink-0" key={step}>
          {step === 1 && (
            <>
              <div className="flex flex-col gap-1">
                <h2 className="text-xl font-black">무엇을 두고 이야기할까요?</h2>
                <p className="text-sm text-muted-foreground">내 주식 구성 중에서 골라요 · 금액과 정확한 수량은 올라가지 않아요</p>
              </div>
              <div role="radiogroup" aria-label="이야기 대상" className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {card("sector", !sectorOk, sectorHint, <PieChart aria-hidden className="size-5" />, "내 포트폴리오", "주식 분야 비중이 자동으로 붙어요",
                  sectorAttach && <SectorRing attach={sectorAttach} compact testId="write-sector-preview" />)}
                {card("holdings", !holdingsOk, source === "mine" && !holdingsOk ? "지원 종목이 있을 때 고를 수 있어요" : null, <List aria-hidden className="size-5" />, "종목 · 비중", "종목 1~5개를 골라 이야기해요",
                  <span className="flex flex-wrap gap-1.5 text-xs font-bold">{holdings.slice(0, 3).map((h) => <span key={h.ticker} title={h.name} className="max-w-full truncate rounded-full bg-muted/60 px-2.5 py-1">{holdingLabel(h.ticker, h.name)}</span>)}{holdings.length > 3 && <span className="rounded-full bg-muted/60 px-2.5 py-1">+{holdings.length - 3}</span>}</span>,
                  detail ? (
                    <div className="flex min-w-0 flex-col gap-3">
                      <p className="text-sm font-bold">종목 고르기 · <span data-testid="write-pick-count" className="tabular-nums">{picked.length} / 5 선택</span></p>
                      <div className="flex flex-wrap gap-x-2 gap-y-2.5 py-1">
                        {holdings.map((h) => {
                          const on = picked.includes(h.ticker);
                          return <button key={h.ticker} type="button" title={h.name} aria-pressed={on} aria-disabled={!on && picked.length >= 5} onClick={() => togglePick(h.ticker)} className={`${FOCUS} tap min-h-11 max-w-full truncate rounded-full px-4 text-sm font-bold ${on ? ON : OFF} ${!on && picked.length >= 5 ? "opacity-50" : ""}`}>{on && "✓ "}{holdingLabel(h.ticker, h.name)}</button>;
                        })}
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <label className="flex min-h-12 min-w-0 items-center justify-between gap-3 rounded-xl bg-muted/45 px-3">
                          <span className="min-w-0 flex-1 break-keep text-sm font-bold">비중 보이기</span>
                          <Switch className="shrink-0" data-testid="write-weights-toggle" checked={showPct} onCheckedChange={setShowPct} />
                        </label>
                        <p className="text-xs text-muted-foreground">켜도 5% 단위 구간으로만 보여요</p>
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <label className="flex min-h-12 min-w-0 items-center justify-between gap-3 rounded-xl bg-muted/45 px-3">
                          <span className="min-w-0 flex-1 break-keep text-sm font-bold">보유 범위 함께 보이기</span>
                          <Switch className="shrink-0" data-testid="write-qty-toggle" checked={showQty} onCheckedChange={(v) => { setShowQty(v); setConsent(false); }} />
                        </label>
                        {showQty && <p data-testid="write-qty-note" className="text-xs font-bold">{QTY_NOTE}</p>}
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <label className="flex min-h-12 min-w-0 items-center justify-between gap-3 rounded-xl bg-muted/45 px-3">
                          <span className="min-w-0 flex-1 break-keep text-sm font-bold">수익률 범위 함께 보이기</span>
                          <Switch className="shrink-0" data-testid="write-rb-toggle" checked={showRb} onCheckedChange={(v) => { setShowRb(v); setConsent(false); }} />
                        </label>
                        {showRb && <p data-testid="write-rb-note" className="text-xs font-bold">{RB_NOTE}</p>}
                      </div>
                      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
                    </div>
                  ) : undefined)}
                {detail && <h3 data-testid="write-other-group" className="mt-2 border-t border-foreground/10 pt-4 text-sm font-bold text-muted-foreground md:col-span-2">다른 이야기</h3>}
                {card("none", false, null, <MessageCircle aria-hidden className="size-5" />, "그냥 이야기", "아무것도 붙이지 않고 글만 올려요", null)}
              </div>
            </>
          )}
          {step === 2 && (
            <>
              <div data-testid="write-attached" className={`${SOFT_CARD} flex flex-col gap-2 p-3`}>
                <div className="flex items-center gap-2">
                  {mode !== "none" && <span className="rounded-full px-2 py-0.5 text-xs font-bold text-black" style={{ background: KIND_COLOR[mode] }}>{KIND_LABEL[mode]}</span>}
                  <span className="min-w-0 flex-1 truncate text-sm font-bold">{mode === "none" ? "그냥 이야기" : mode === "sector" ? "내 포트폴리오" : `${picked.length}종목`}</span>
                  <button type="button" data-testid="write-change" onClick={() => setStep(1)} className={`${FOCUS} tap-row min-h-10 rounded-full px-3 text-sm font-bold ${OFF}`}>바꾸기</button>
                </div>
                {mode === "sector" && sectorAttach && <SectorRing attach={sectorAttach} compact testId="write-attached-sector" />}
                {mode === "holdings" && <span className="flex flex-wrap gap-1.5 text-xs font-bold">{holdings.filter((h) => picked.includes(h.ticker)).map((h) => {
                  const pct = composed?.attach.kind === "holdings" ? composed.attach.items.find((i) => i.ticker === h.ticker)?.pct5 : undefined;
                  return <span key={h.ticker} title={h.name} className="max-w-full truncate rounded-full bg-muted/60 px-2.5 py-1">{holdingLabel(h.ticker, h.name)}{pct != null ? ` ${pct}%` : ""}</span>;
                })}</span>}
              </div>
              <div className="flex flex-col gap-1">
                <textarea data-testid="write-text" {...bind} placeholder={PLACEHOLDER[mode]} aria-invalid={!!(l1 && !l1.ok)} className={`${FOCUS} min-h-[180px] w-full resize-none break-keep [overflow-wrap:anywhere] rounded-xl bg-muted/45 p-3 text-base font-semibold leading-[1.55]`} />
                <div className="flex items-start justify-between gap-2 text-xs text-muted-foreground">
                  <span aria-live="polite" className={tooLong ? "text-foreground" : ""}>{tooLong ? TOO_LONG_LINE : "사고파는 권유·확정적인 예측은 쓸 수 없어요"}</span>
                  <span data-testid="write-count" className="shrink-0 tabular-nums">{count} / {BODY_MAX}</span>
                </div>
                {ruleHit ?? serverHit}
              </div>
            </>
          )}
          {step === 3 && preview && (
            <>
              {serverHit}
              <p data-testid="write-confirm" className="text-xs font-bold">아래 미리보기 내용만 공개 글로 저장돼요.</p>
              {needConsent && (
                <label data-testid="write-qty-consent" className="flex items-start gap-2.5 rounded-2xl bg-muted/45 p-3 text-sm font-bold">
                  <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]" />
                  <span>이 글에 {consentWhat}를 공개하는 데 동의해요{qtyOn && <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{QTY_NOTE}</span>}{rbOn && <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{RB_NOTE}</span>}</span>
                </label>
              )}
              <div data-testid="write-preview" className="flex flex-col gap-2 rounded-2xl border-[1.5px] border-dashed border-foreground/30 p-3">
                <span className="text-xs font-bold text-muted-foreground">남에게 이렇게 보여요</span>
                <PostCard post={preview} detail preview nickname={anon || !nickCheck.ok ? nicknameOf(preview.h) : nickCheck.nick} />
              </div>
              <div data-testid="write-nick" className="flex flex-col gap-2 rounded-2xl bg-muted/45 p-3">
                <label className="flex min-h-10 min-w-0 items-center justify-between gap-3">
                  <span className="min-w-0 flex-1 break-keep text-sm font-bold">이 글만 자동 별명으로 올리기</span>
                  <Switch className="shrink-0" data-testid="write-anon" checked={anon} onCheckedChange={setAnonPick} />
                </label>
                {!anon && (
                  <div className="flex flex-col gap-1">
                    <span className="text-xs font-bold text-muted-foreground">닉네임 · 올리면 내 자산 닉네임도 바뀌어요</span>
                    <input data-testid="write-nick-input" value={nickname} maxLength={NICK_MAX} onChange={(e) => setNickDraft(sanitizeNickname(e.target.value))} placeholder="닉네임(2~8자)" className={`${FOCUS} min-h-11 rounded-xl bg-background px-3 text-base`} />
                    <span role="status" className="text-xs font-bold">{nickLine ?? "이 닉네임이 공개돼요 · 같은 닉네임으로 쓴 글은 서로 이어져 보여요"}</span>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-2 text-xs font-bold">
                <span data-testid="write-chip-public" className="rounded-2xl bg-brand px-3 py-1.5 text-white">공개되는 것: 닉네임 · 글{mode === "sector" ? " · 분야 비중" : mode === "holdings" ? " · 종목" : ""}{qtyOn ? " · 보유 범위" : ""}{rbOn ? " · 수익률 범위" : ""}</span>
                <span data-testid="write-chip-private" className="rounded-2xl bg-muted px-3 py-1.5">저장되지 않는 것: 금액 · 정확한 수량 · 매입가 · {rbOn ? "정확한 수익률" : "수익률"} · 계좌</span>
              </div>
              <button type="button" aria-expanded={showMore} onClick={() => setShowMore((v) => !v)} className={`${FOCUS} tap-row min-h-10 self-start text-sm font-bold underline underline-offset-2`}>자세히</button>
              {showMore && (
                <ul className="list-disc pl-5 text-xs leading-relaxed text-muted-foreground">
                  <li>글은 올리기 전에 외부 AI가 규칙에 맞는지만 확인해요.</li>
                  <li>기기를 바꾸면 이전 글을 지울 수 없어요.</li>
                  <li>같은 구성을 반복해서 올리면 짐작될 수 있어요.</li>
                  <li>공개 글은 90일 뒤 자동으로 지워져요.</li>
                </ul>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
