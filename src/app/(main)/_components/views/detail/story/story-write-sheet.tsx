"use client";

// 이야기 쓰기 시트(5.280, ui v7 §2.4) — 한 장 3단계: 1 글+주제 → 2 구성 붙이기 → 3 미리보기(+올리기).
// 시트에는 숫자·금액·수량·가격·시점 입력 칸이 없다. 구성은 compose 어댑터가 기기 안에서 만든 구간값뿐이고, 올리기 전 미리보기로 확인한 내용만 공개된다.
// 올리기 실패 시 입력은 그대로 남는다(닫지 않음). 정지·미리보기 환경 안내는 상태 줄로만.
import { X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { useAssetData } from "@/contexts/asset-data-context";
import { track } from "@/lib/analytics/ga";
import { isTrialMode } from "@/lib/trial/trial-mode";
import { BODY_MAX, TOPICS, TOPIC_LABEL, type Topic } from "@/lib/forum/story/constants";
import { codeMessage } from "@/lib/forum/story/errors";
import { canAttachHoldings, composeHoldings, composeSector, supportedHoldings, type DataSource } from "@/lib/forum/story/compose";
import { checkStoryText, isTooLong, normBody, reasonLine, TOO_LONG_LINE } from "@/lib/forum/story/text";
import type { Attach, FeedAttach, FeedPost } from "@/lib/forum/story/types";
import { useCappedText } from "./use-capped-text";
import { createStepGuard, lockMsFor } from "./step-guard";
import { PostCard } from "./story-card";
import { storyActions } from "./story-data";
import { GOLD_TEXT, STORY_GOLD, TOPIC_COLOR, onColor } from "./story-theme";
import { nicknameOf } from "@/lib/forum/story/identity";
import { checkNick, NICK_LINE, NICK_MAX } from "@/lib/forum/story/nick";
import { sanitizeNickname, useNickname } from "@/hooks/use-nickname";

type Mode = "none" | "sector" | "holdings";
const MODE_LABEL: Record<Mode, string> = { none: "안 붙임", sector: "분야 모양", holdings: "종목 · 비중" };
const MODE_HELP: Record<Mode, string> = { none: "글만 올려요", sector: "큰 분야 3개의 비중을 5% 단위로", holdings: "고른 종목 1~5개의 이름을 올려요" };
const STEPS = ["글", "구성", "미리보기"] as const;
const BLOCK = "min-h-[46px] rounded-xl px-3 text-sm font-bold outline-none ring-1 ring-foreground/25 focus-visible:ring-2 focus-visible:ring-ring/60 dark:ring-white/40";
const QTY_NOTE = "보유 수량이 '10~49주'처럼 범위로 공개돼요 · 정확한 수량·금액은 보내지 않아요";
const ON = "bg-amber-500 text-black ring-0"; // 선택 = 골드 면·검정 글자(ui v7), 인디고는 제출·확인 버튼만

export function WriteSheet({ open, onOpenChange, paused, onPosted, banner }: { open: boolean; onOpenChange: (o: boolean) => void; paused: boolean; onPosted: () => void; banner: string | null }) {
  const { assetData, exchangeRates } = useAssetData();
  const source: DataSource = isTrialMode() ? "trial" : "mine";
  const [step, setStep] = useState(1);
  const { text, setText, bind, count } = useCappedText(BODY_MAX);
  const [topic, setTopic] = useState<Topic | null>(null);
  const [mode, setMode] = useState<Mode>("none");
  const [picked, setPicked] = useState<string[]>([]);
  const [showPct, setShowPct] = useState(false);
  const [showQty, setShowQty] = useState(false); // 보유 범위 함께 보이기 — 글마다 OFF에서 시작
  const [qtyConsent, setQtyConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prep, setPrep] = useState<{ threadId: string; h: string } | null>(null);
  const [showMore, setShowMore] = useState(false);
  const guard = useRef(createStepGuard());
  const [locked, setLocked] = useState(false);
  // 단계가 바뀌면(시트가 열릴 때 포함) 700ms(3단계 올리기는 1500ms) 동안 진행 버튼 잠금 — 다음 → 올리기 연타로 미리보기를 못 보고 올라가는 것을 막는다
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
  const body = normBody(text);
  const l1 = body ? checkStoryText(body, mode !== "none") : null;
  const tooLong = isTooLong(body, BODY_MAX);
  const [nickname, setNickname] = useNickname();
  const [anonPick, setAnonPick] = useState<boolean | null>(null);
  const anon = anonPick ?? mode !== "none"; // 종목·분야를 붙인 글은 기본으로 자동 별명(구성이 한 닉네임으로 쌓이는 것을 줄인다)
  const nickCheck = checkNick(nickname);
  const nickOk = anon || nickCheck.ok;
  const nickLine = anon ? null : !nickname ? "닉네임을 정해 주세요" : nickCheck.ok ? null : NICK_LINE[nickCheck.code];

  useEffect(() => { if (!open) return; setStep(1); setError(null); setPrep(null); setShowMore(false); setShowQty(false); setQtyConsent(false); }, [open]);

  // 구성 결과(기기 안 계산) — 미리보기·올리기가 같은 값을 쓴다
  const composed = useMemo(() => {
    if (mode === "sector" && sector?.ok) return { attach: sector.attach as Attach, names: undefined as Record<string, string> | undefined };
    if (mode === "holdings") {
      const r = composeHoldings(input, picked, showPct, undefined, showQty);
      return r.ok ? { attach: r.attach, names: r.names } : null;
    }
    return null;
  }, [mode, sector, input, picked, showPct, showQty]);
  const qtyOn = mode === "holdings" && showQty && !!composed && composed.attach.kind === "holdings" && composed.attach.items.some((i) => i.qb);
  const qtyBlock = qtyOn && !qtyConsent; // 동의 체크 전에는 올릴 수 없다
  const attachInvalid = (mode === "sector" && !(sector?.ok)) || (mode === "holdings" && !composed);

  const preview: FeedPost | null = useMemo(() => {
    if (!topic || !prep) return null;
    let attach: FeedAttach | undefined;
    const a = composed?.attach;
    if (a?.kind === "sector") attach = a;
    if (a?.kind === "holdings") attach = { kind: "holdings", otherPct5: a.otherPct5, items: a.items.map((i) => ({ ticker: i.ticker, pct5: i.pct5, qb: i.qb, name: composed?.names?.[i.ticker] ?? i.ticker })) };
    return { id: prep.threadId, h: prep.h, topic, body, attach, at: Date.now(), comments: [] };
  }, [topic, prep, composed, body]);

  const goNext = async () => {
    if (busy || !guard.current.open()) return; // 빠른 두 번 누름으로 단계를 건너뛰지 않는다
    setError(null);
    if (step === 1) { if (tooLong) { setError(TOO_LONG_LINE); return; } if (l1 && !l1.ok) { setError(reasonLine(l1.code)); return; } setStep(2); return; }
    if (step === 2) {
      setBusy(true);
      try { setPrep(await storyActions.prepare()); setStep(3); } catch { setError(codeMessage("store")); }
      setBusy(false);
    }
  };
  const submit = async () => {
    if (!topic || !prep || busy || paused || !nickOk || !guard.current.open()) return;
    setBusy(true); setError(null);
    const r = await storyActions.post({ threadId: prep.threadId, topic, body, attach: composed?.attach, nick: anon || !nickCheck.ok ? undefined : nickCheck.nick });
    setBusy(false);
    if (!r.ok) { setError(r.code === "text-rule" ? "이 표현은 올릴 수 없어요. 고쳐서 다시 올려 주세요" : codeMessage(r.code ?? "")); return; }
    track("feature_use", { category: "story_write" });
    toast.success("올렸어요");
    setText(""); setTopic(null); setMode("none"); setPicked([]); setShowPct(false); setShowQty(false); setQtyConsent(false);
    onOpenChange(false);
    onPosted();
  };
  const togglePick = (t: string) => setPicked((p) => (p.includes(t) ? p.filter((x) => x !== t) : p.length >= 5 ? p : [...p, t]));
  const canNext1 = body.length > 0 && !!topic && !tooLong;
  const canNext2 = mode === "none" || !attachInvalid && (mode === "sector" || picked.length >= 1);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" hideClose data-testid="write-sheet" data-screenshot-hide className="max-h-[94dvh] gap-0 rounded-t-[20px] p-0" aria-describedby="write-desc">
        <div className="flex items-start gap-2 px-4 pt-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <SheetTitle className="text-xl font-black">글 쓰기</SheetTitle>
            <SheetDescription id="write-desc" className="text-xs text-muted-foreground">익명으로 공개돼요 · 금액·정확한 수량은 올라가지 않아요</SheetDescription>
          </div>
          <button type="button" aria-label="닫기" onClick={() => onOpenChange(false)} className="tap-icon grid size-10 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/50"><X aria-hidden className="size-5" /></button>
        </div>
        <div data-testid="write-progress" className="flex flex-col gap-1 px-4 pb-2 pt-2">
          <div className="flex gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={3} aria-valuenow={step}>
            {STEPS.map((_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < step ? "" : "bg-muted"}`} style={i < step ? { background: STORY_GOLD } : undefined} />)}
          </div>
          <div className="flex justify-between text-xs font-bold text-muted-foreground">{STEPS.map((l, i) => <span key={l} className={i + 1 === step ? GOLD_TEXT : ""}>{i + 1} {l}</span>)}</div>
        </div>
        {banner && <p data-testid="story-env-banner" className="mx-4 mb-1 rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">{banner}</p>}

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-3 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150" key={step}>
          {step === 1 && (
            <>
              <div className="flex flex-col gap-1">
                <textarea data-testid="write-text" {...bind} placeholder="이야기하고 싶은 것을 한마디로 적어 주세요" aria-invalid={!!(l1 && !l1.ok)} className="min-h-[108px] w-full resize-none rounded-xl bg-background p-3 text-base font-semibold leading-[1.55] outline-none ring-1 ring-foreground/25 focus-visible:ring-2 focus-visible:ring-ring/60 dark:ring-white/40" />
                <div className="flex items-start justify-between gap-2 text-xs text-muted-foreground">
                  <span aria-live="polite" className={tooLong || (l1 && !l1.ok) ? "text-foreground" : ""}>{tooLong ? TOO_LONG_LINE : l1 && !l1.ok ? reasonLine(l1.code) : "사고파는 권유·앞날 예측은 쓸 수 없어요"}</span>
                  <span data-testid="write-count" className="tabular-nums">{count} / {BODY_MAX}</span>
                </div>
              </div>
              <div role="group" aria-label="주제" className="grid grid-cols-2 gap-2">
                {TOPICS.map((t, n) => {
                  const on = topic === t; const c = TOPIC_COLOR[t];
                  return (
                    <button key={t} type="button" data-testid={`write-topic-${n}`} aria-pressed={on} onClick={() => setTopic(t)} className={`${BLOCK} motion-safe:transition-colors tap flex items-center gap-2 text-left ${on ? "ring-0" : ""}`} style={on ? { background: c, color: onColor(c) } : undefined}>
                      <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: on ? onColor(c) : c }} />{TOPIC_LABEL[t]}
                    </button>
                  );
                })}
              </div>
            </>
          )}
          {step === 2 && (
            <>
              <div role="radiogroup" aria-label="구성 붙이기" className="flex flex-col gap-2">
                {(["none", "sector", "holdings"] as Mode[]).map((m) => {
                  const disabled = (m === "sector" && !sector?.ok && source === "mine") || (m === "holdings" && !holdingsOk) || (m !== "none" && source !== "mine");
                  const hint = m === "sector" && sector && !sector.ok ? (sector.reason === "single" ? "한 분야뿐이라 붙일 수 없어요" : "분야 정보가 아직 없어요") : m === "holdings" && !holdingsOk ? "지원 종목이 있을 때 붙일 수 있어요" : null;
                  return (
                    <button key={m} type="button" role="radio" aria-checked={mode === m} disabled={disabled} data-testid={`write-attach-${m}`} onClick={() => setMode(m)} className={`${BLOCK} tap min-h-[60px] text-left disabled:opacity-50 ${mode === m ? ON : ""}`}>
                      <span className="block">{MODE_LABEL[m]}</span>
                      <span className="block text-xs font-normal opacity-80">{MODE_HELP[m]}</span>
                      {hint && <span className="block text-xs font-normal opacity-80">{hint}</span>}
                    </button>
                  );
                })}
              </div>
              {mode === "holdings" && (
                <div className="flex min-w-0 flex-col gap-2">
                  <p className="text-xs text-muted-foreground">공개할 종목을 1~5개 골라 주세요 · 정확한 수량은 올라가지 않아요</p>
                  <div className="flex flex-wrap gap-2">
                    {holdings.map((h) => (
                      <button key={h.ticker} type="button" aria-pressed={picked.includes(h.ticker)} onClick={() => togglePick(h.ticker)} className={`tap min-h-10 rounded-full px-3 text-sm font-bold outline-none ring-1 ring-foreground/25 focus-visible:ring-2 focus-visible:ring-ring/60 dark:ring-white/40 ${picked.includes(h.ticker) ? ON : ""}`}>{h.name}</button>
                    ))}
                  </div>
                  <label className="flex min-h-12 min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl bg-muted/50 px-3 py-1 text-sm font-bold">
                    <span className="min-w-0 flex-1">비중 보이기</span>
                    <button type="button" role="switch" aria-checked={showPct} data-testid="write-weights-toggle" onClick={() => setShowPct((v) => !v)} className={`relative h-7 w-12 shrink-0 rounded-lg outline-none ring-1 ring-foreground/25 focus-visible:ring-2 focus-visible:ring-ring/60 ${showPct ? "bg-brand" : "bg-background"}`}><span className={`absolute top-0.5 size-6 rounded-md bg-foreground motion-safe:transition-transform ${showPct ? "translate-x-[22px] bg-white" : "translate-x-0.5"}`} /></button>
                  </label>
                  <p className="text-xs text-muted-foreground">켜도 5% 단위 구간으로만 보여요</p>
                  <label className="flex min-h-12 min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl bg-muted/50 px-3 py-1 text-sm font-bold">
                    <span className="min-w-0 flex-1">보유 범위 함께 보이기</span>
                    <button type="button" role="switch" aria-checked={showQty} data-testid="write-qty-toggle" onClick={() => { setShowQty((v) => !v); setQtyConsent(false); }} className={`relative h-7 w-12 shrink-0 rounded-lg outline-none ring-1 ring-foreground/25 focus-visible:ring-2 focus-visible:ring-ring/60 ${showQty ? "bg-brand" : "bg-background"}`}><span className={`absolute top-0.5 size-6 rounded-md bg-foreground motion-safe:transition-transform ${showQty ? "translate-x-[22px] bg-white" : "translate-x-0.5"}`} /></button>
                  </label>
                  {showQty && <p data-testid="write-qty-note" className="text-xs font-bold">{QTY_NOTE}</p>}
                </div>
              )}
            </>
          )}
          {step === 3 && preview && (
            <>
              <div data-testid="write-preview" className="flex flex-col gap-2 rounded-2xl border-[1.5px] border-dashed border-foreground/30 p-3">
                <span className="text-xs font-bold text-muted-foreground">남에게 이렇게 보여요</span>
                <PostCard post={preview} detail preview nickname={anon || !nickCheck.ok ? nicknameOf(preview.h) : nickCheck.nick} />
              </div>
              <div data-testid="write-nick" className="flex flex-col gap-2 rounded-2xl bg-muted/50 p-3">
                <label className="flex items-center justify-between gap-3 text-sm font-bold">
                  <span>이 글만 자동 별명으로 올리기</span>
                  <input type="checkbox" role="switch" data-testid="write-anon" checked={anon} onChange={(e) => setAnonPick(e.target.checked)} className="size-5 accent-[var(--brand)]" />
                </label>
                {!anon && (
                  <div className="flex flex-col gap-1">
                    <span className="text-xs font-bold text-muted-foreground">닉네임 · 바꾸면 내 자산 닉네임도 바뀌어요</span>
                    <input data-testid="write-nick-input" value={nickname} maxLength={NICK_MAX} onChange={(e) => setNickname(sanitizeNickname(e.target.value))} placeholder="닉네임(2~8자)" className="min-h-11 rounded-xl bg-background px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring/50" />
                    <span role="status" className="text-xs font-bold">{nickLine ?? "이 닉네임이 공개돼요 · 같은 닉네임으로 쓴 글은 서로 이어져 보여요"}</span>
                  </div>
                )}
              </div>
              {qtyOn && (
                <label data-testid="write-qty-consent" className="flex items-start gap-2.5 rounded-2xl bg-muted/50 p-3 text-sm font-bold">
                  <input type="checkbox" checked={qtyConsent} onChange={(e) => setQtyConsent(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]" />
                  <span>이 글에 보유 범위를 공개하는 데 동의해요<span className="mt-0.5 block text-xs font-normal text-muted-foreground">{QTY_NOTE}</span></span>
                </label>
              )}
              <div className="flex flex-wrap gap-2 text-xs font-bold">
                <span data-testid="write-chip-public" className="rounded-full bg-brand px-3 py-1.5 text-white">공개되는 것: 닉네임 · 주제 · 글{composed ? " · 구성" : ""}{qtyOn ? " · 보유 범위" : ""}</span>
                <span data-testid="write-chip-private" className="rounded-full bg-muted px-3 py-1.5">저장되지 않는 것: 금액 · 정확한 수량 · 매입가 · 수익률 · 계좌</span>
              </div>
              <button type="button" aria-expanded={showMore} onClick={() => setShowMore((v) => !v)} className="tap-row min-h-10 self-start text-sm font-bold underline underline-offset-2">자세히</button>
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
          {paused && <p data-testid="write-paused" role="status" className="rounded-lg bg-muted px-3 py-2 text-sm font-bold">글쓰기는 잠시 쉬고 있어요</p>}
          {error && <p role="alert" data-testid="write-error" className="rounded-lg bg-muted px-3 py-2 text-sm font-bold">{error}</p>}
        </div>

        <div className="flex flex-col gap-2 border-t border-foreground/10 px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">
          {step === 3 && <p data-testid="write-confirm" className="text-xs font-bold">위 미리보기 내용만 공개 글로 저장돼요.</p>}
          <div className="flex gap-2">
            {step > 1 && <Button type="button" variant="outline" size="lg" className="h-12 flex-1" onClick={() => setStep(step - 1)}>이전</Button>}
            {step < 3 ? (
              <Button type="button" variant="brand" size="lg" data-testid="write-next" className="h-12 flex-[2] text-base font-bold" disabled={busy || locked || (step === 1 ? !canNext1 : !canNext2)} onClick={goNext}>다음</Button>
            ) : (
              <Button type="button" variant="brand" size="lg" data-testid="write-submit" className="h-12 flex-[2] text-base font-bold" disabled={busy || paused || locked || !nickOk || qtyBlock} onClick={submit}>{busy ? "올리는 중" : "올리기"}</Button>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
