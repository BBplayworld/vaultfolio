"use client";

// 투입 대비 성과 요약(5.268 #595 v5, 모션 시안 `proto/index.html` 장면 1·2) — 모드 탭 · 카운트업 금액 · % 배지 · 사실 문장 · 흐름 막대 · 원장 · 흐름 다시 보기.
// 값은 부모가 이미 계산한 요약(getAssetSummary·computeStockTotals)을 그대로 받는다(계산 0). motion은 화면이 보일 때 동적 import.
// DOM 규칙: 구간·글자·원장 행은 모션이 직접 쓰는 속성(left/width/opacity/transform/textContent)을 React가 다시 쓰지 않게
// 초기값(ref 고정)만 JSX에 두고, 이후 변화(모드 전환·값 변경)는 이 파일의 명령형 코드가 맡는다.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { RotateCcw } from "lucide-react";
import { ASSET_THEME } from "@/config/theme";
import { formatPriceByMode } from "@/lib/number-utils";
import { flowScale, flowStates, ledgerRows, type FlowInput, type FlowStage, type FlowStates } from "@/lib/report/performance-flow";
import { countUp, groupDigits, loadMotion, playedRegistry, prefersReducedMotion, signChar, spring, usePlayOnce, type MotionLib } from "./perf-motion-kit";

export type PerfMode = "all" | "stock";

const toneOf = (v: number) => (v > 0 ? "pos" : v < 0 ? "neg" : "zero");
const toneClass = (v: number) => (v > 0 ? ASSET_THEME.profit : v < 0 ? ASSET_THEME.loss : "text-foreground");
const rateOf = (d: FlowInput) => (d.cost > 0 ? (d.net / d.cost) * 100 : null);
const rateText = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}%`;
const heroSize = (text: string) => (text.length > 14 ? 28 : text.length > 12 ? 32 : text.length > 10 ? 36 : 42);
const tint = (pct: number): CSSProperties => ({ background: `color-mix(in srgb, currentColor ${pct}%, transparent)` });
const rowAmount = (v: number) => `${signChar(v)}${groupDigits(v)}원`;

const SEG_BG: Record<keyof FlowStates, CSSProperties> = {
  base: { background: "linear-gradient(90deg, color-mix(in srgb, var(--foreground) 16%, transparent), color-mix(in srgb, var(--foreground) 30%, transparent))" },
  gain: { background: "linear-gradient(90deg, color-mix(in srgb, currentColor 75%, transparent), currentColor)" },
  loss: { background: "linear-gradient(90deg, color-mix(in srgb, currentColor 75%, transparent), currentColor)" },
};
const segStyle = (k: keyof FlowStates, s: FlowStates[keyof FlowStates]): CSSProperties => ({ ...SEG_BG[k], left: `${s.left}%`, width: `${s.width}%`, opacity: s.opacity });

interface Props {
  all: FlowInput;
  /** 주식 줄 — 없으면(주식 0·상장폐지만) 모드 탭 없음 */
  stock: FlowInput | null;
  /** 주식만 보유(값 같음) — 탭 없이 한 줄, 이름 `모든 자산 · 주식` */
  merged: boolean;
  /** 해외 환차 있음 — `해외는 환율 변동 포함` */
  fxNote: boolean;
  /** 모드(모든 자산·주식)가 바뀌면 알린다 — 접힘 등 화면 쪽이 모드에 맞춰 보이게 */
  onModeChange?: (m: PerfMode) => void;
}

export function PerformanceSummary({ all, stock, merged, fxNote, onModeChange }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<PerfMode>("all");
  const effMode: PerfMode = merged || !stock ? "all" : mode;
  const d = effMode === "all" ? all : stock!;
  const S = useMemo(() => flowScale([all.cost > 0 ? (all.profit / all.cost) * 100 : 0, stock && stock.cost > 0 ? (stock.profit / stock.cost) * 100 : 0]), [all, stock]);
  useEffect(() => { onModeChange?.(effMode); }, [effMode]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = ledgerRows(d, effMode, merged);
  const rate = rateOf(d);
  const net = Math.round(d.net);
  const heroText = `${signChar(net)}${groupDigits(net)}`;
  const kicker = "평가손익";
  const sig = [all.cost, all.profit, all.interest, all.loan ?? "-", all.deposit ?? "-", all.netAsset ?? "-", stock?.cost ?? "-", stock?.profit ?? "-", merged].join("|");

  const refs = {
    big: useRef<HTMLSpanElement>(null), pill: useRef<HTMLSpanElement>(null), thumb: useRef<HTMLSpanElement>(null),
    base: useRef<HTMLDivElement>(null), gain: useRef<HTMLDivElement>(null), loss: useRef<HTMLDivElement>(null),
    mark: useRef<HTMLDivElement>(null), markL: useRef<HTMLDivElement>(null), netGlow: useRef<HTMLDivElement>(null), ledger: useRef<HTMLDivElement>(null),
  };
  const gen = useRef(0);
  const anims = useRef<{ cancel?: () => void }[]>([]);
  const hold = <T extends { cancel?: () => void }>(a: T): T => { anims.current.push(a); return a; };
  const latest = useRef({ d, S, heroText, rate });
  latest.current = { d, S, heroText, rate };
  const init = useRef<FlowStates>(flowStates(d, S, 4)).current; // JSX 초기값 고정 — 이후는 명령형

  // ── 명령형 헬퍼 ──
  const segEls = () => ({ base: refs.base.current, gain: refs.gain.current, loss: refs.loss.current });
  const rowEls = () => Array.from(refs.ledger.current?.querySelectorAll<HTMLElement>("[data-row]") ?? []);
  const setDirect = (st: FlowStates) => {
    const els = segEls();
    (Object.keys(st) as (keyof FlowStates)[]).forEach((k) => {
      const el = els[k]; if (!el) return;
      el.style.left = `${st[k].left}%`; el.style.width = `${st[k].width}%`; el.style.opacity = String(st[k].opacity);
    });
    const b = st.base.width || flowStates(d, S, 4).base.width;
    // 넣은 돈 눈금·라벨은 어떤 재생에서도 숨기지 않는다(opacity 대입·애니메이션 0) — 위치만 새 넣은 돈 끝으로
    if (refs.mark.current) refs.mark.current.style.left = `${b}%`;
    if (refs.markL.current) refs.markL.current.style.left = `${b}%`;
  };
  const showRowsDirect = (visible: boolean) => rowEls().forEach((el) => {
    el.style.opacity = visible ? "1" : "0"; el.style.transform = visible ? "none" : "translateY(6px)";
    const v = el.querySelector<HTMLElement>("[data-countup]");
    if (v && visible && v.dataset.final) v.textContent = v.dataset.final; // 카운트업 중이던 값도 최종 글자로
  });
  const flowTo = (m: MotionLib, dd: FlowInput, stage: FlowStage, reduced: boolean) => {
    const st = flowStates(dd, S, stage);
    const els = segEls();
    // motion은 요소별 마지막 값을 기억해, setDirect·showRowsDirect가 inline으로 바꿔 둔 값과 어긋나면 `기억값 → 같은 목표`로 보고 아무것도 그리지 않는다(행 탭·다시 보기 빈 원장 원인).
    // 그래서 시작값을 DOM inline에서 읽어 [시작, 목표] 키프레임으로 명시한다. 시작 = 목표면 애니메이션 없이 넘어간다.
    const ps = (Object.keys(st) as (keyof FlowStates)[]).map((k) => {
      const el = els[k]; if (!el) return Promise.resolve();
      const from = { left: parseFloat(el.style.left) || 0, width: parseFloat(el.style.width) || 0, opacity: el.style.opacity === "" ? 1 : parseFloat(el.style.opacity) };
      const to = st[k];
      if (Math.abs(from.left - to.left) < 0.01 && Math.abs(from.width - to.width) < 0.01 && Math.abs(from.opacity - to.opacity) < 0.01) return Promise.resolve();
      return hold(m.animate(el, { left: [`${from.left}%`, `${to.left}%`], width: [`${from.width}%`, `${to.width}%`], opacity: [from.opacity, to.opacity] }, spring(reduced, 0.65, 0.12))).finished;
    });
    const b = flowStates(dd, S, 4).base.width;
    if (refs.mark.current) refs.mark.current.style.left = `${b}%`;
    if (refs.markL.current) refs.markL.current.style.left = `${b}%`;
    return Promise.all(ps);
  };
  const reveal = (m: MotionLib, i: number, reduced: boolean, g?: number) => {
    const el = rowEls()[i]; if (!el) return Promise.resolve();
    const v = el.querySelector<HTMLElement>("[data-countup]");
    const run = hold(m.animate(el, { opacity: [0, 1], y: [6, 0] }, spring(reduced, 0.45, 0.1))).finished;
    // 순자산(주식 탭은 평가손익) 행 값만 0.9초 카운트업 — 끝에서 최종 글자 대입
    if (v && v.dataset.final && !reduced) {
      const to = Number(v.dataset.amount); const final = v.dataset.final;
      void countUp(m, v, to, (x) => `${to < 0 ? "−" : ""}${groupDigits(x)}원`, { delay: 0.1, duration: 0.9, reduced, alive: () => g === undefined || g === gen.current }).then(() => { if (g === undefined || g === gen.current) v.textContent = final; });
    }
    return run;
  };
  const pulse = (m: MotionLib, dd: FlowInput, reduced: boolean) => {
    const el = refs.netGlow.current; if (!el || reduced) return;
    const st = flowStates(dd, S, 4); const s = dd.net >= 0 ? st.gain : st.loss;
    el.style.left = `${s.left}%`; el.style.width = `${Math.max(s.width, 1.5)}%`;
    hold(m.animate(el, { opacity: [0, 1, 0] }, { duration: 1.1, ease: "easeInOut" }));
  };
  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  /** 흐름 처음부터(또는 upTo 단계까지) */
  const playFlow = async (m: MotionLib, dd: FlowInput, rr: ReturnType<typeof ledgerRows>, upTo: FlowStage, g: number, reduced: boolean) => {
    if (g !== gen.current) return; // 이미 다른 재생·최종 고정이 이긴 뒤라면 DOM을 건드리지 않는다(눈금·행이 숨은 채 남는 경쟁 방지)
    showRowsDirect(false); setDirect(flowStates(dd, S, 0));
    if (refs.netGlow.current) refs.netGlow.current.style.opacity = "0";
    for (let st = 1 as FlowStage; st <= 6; st = (st + 1) as FlowStage) {
      if (g !== gen.current) return;
      const idx = rr.findIndex((r) => r.stage === st);
      if (idx < 0) continue;
      if (st > upTo) break;
      await Promise.all([flowTo(m, dd, st, reduced), reveal(m, idx, reduced, g)]);
      if (!reduced) await wait(st === 1 ? 120 : 260);
    }
    if (g === gen.current && upTo >= 6) pulse(m, dd, reduced);
  };
  /** 재생 상태와 무관하게 최종 상태로 고정 — 진행 중 재생을 끊고(gen↑·애니메이션 취소) 막대·원장·금액·%를 최신 값으로 대입 */
  const applyFinal = () => {
    gen.current++;
    anims.current.forEach((a) => a.cancel?.()); anims.current = [];
    const L = latest.current;
    setDirect(flowStates(L.d, L.S, 4)); showRowsDirect(true);
    if (refs.big.current) refs.big.current.textContent = L.heroText;
    if (refs.pill.current && L.rate !== null) refs.pill.current.textContent = rateText(L.rate);
    if (refs.netGlow.current) refs.netGlow.current.style.opacity = "0";
    setSettled(true);
  };
  const [settled, setSettled] = useState(() => prefersReducedMotion() || playedRegistry.has("perf-summary"));
  const playHero = async (m: MotionLib, dd: FlowInput, g: number, reduced: boolean) => {
    if (g !== gen.current) return;
    setSettled(false);
    const alive = () => g === gen.current;
    const nn = Math.round(dd.net); const rt = rateOf(dd);
    await Promise.all([
      countUp(m, refs.big.current, nn, (v) => `${signChar(nn)}${groupDigits(v)}`, { delay: 0.05, reduced, alive }),
      rt === null ? Promise.resolve() : countUp(m, refs.pill.current, rt, (v) => `${rt > 0 ? "+" : rt < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}%`, { delay: 0.15, duration: 1.1, reduced, alive }),
    ]);
    if (g === gen.current) setSettled(true);
  };

  // ── 첫 재생: 화면에 들어올 때 1회 ──
  const phase = usePlayOnce(rootRef, "perf-summary", sig, async (m) => {
    const g = ++gen.current; const reduced = false;
    if (rootRef.current) m.animate(rootRef.current, { opacity: [0, 1], y: [16, 0] }, spring(reduced, 0.6, 0.12));
    await Promise.all([playHero(m, d, g, reduced), playFlow(m, d, rows, 6, g, reduced)]);
    if (g !== gen.current) applyFinal(); // 재생 중 값이 바뀌어 끊겼으면 최신 값으로 고정
  });

  // ── 모드 전환: 같은 막대 요소가 새 비율로 모핑, 원장 순차 등장, 숫자 다시 카운트업 ──
  const firstMode = useRef(true);
  useLayoutEffect(() => {
    if (firstMode.current) { firstMode.current = false; return; }
    const g = ++gen.current; const reduced = prefersReducedMotion();
    anims.current.forEach((a) => a.cancel?.()); anims.current = [];
    const t = refs.thumb.current;
    if (reduced) {
      setDirect(flowStates(d, S, 4)); showRowsDirect(true); setSettled(true);
      if (t) t.style.transform = effMode === "all" ? "none" : "translateX(100%)";
      return;
    }
    showRowsDirect(false);
    loadMotion().then(async (m) => {
      if (g !== gen.current) return;
      if (t) m.animate(t, { x: effMode === "all" ? "0%" : "100%" }, spring(false, 0.4, 0.12));
      const hero = playHero(m, d, g, false);
      // 막대 모핑과 행 순차 등장을 동시에 시작(첫 행이 막대 끝을 기다리지 않는다)
      const bar = flowTo(m, d, 4, false);
      for (let i = 0; i < rows.length; i++) { if (g !== gen.current) return; await reveal(m, i, false, g); }
      await bar;
      if (g === gen.current) pulse(m, d, false);
      await hero;
    }).catch(() => {}).finally(() => finalizeIf(g));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effMode]);

  // ── 값이 바뀌면(편집·시세 갱신) 재생 상태와 무관하게 최종 상태로 즉시 맞춘다(재카운트업 없음) ──
  const lastSig = useRef(sig);
  useEffect(() => {
    if (lastSig.current === sig) return;
    lastSig.current = sig;
    applyFinal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  /** 재생이 끝났거나 끊겨도 최종 상태(막대·눈금·원장 행·금액·히어로)를 보장 — gen은 올리지 않는다(진행 중 다른 재생을 끊지 않음) */
  const finalizeIf = (g: number) => {
    if (g !== gen.current) return;
    anims.current.forEach((a) => a.cancel?.()); anims.current = [];
    const L = latest.current;
    setDirect(flowStates(L.d, L.S, 4)); showRowsDirect(true);
    if (refs.big.current) refs.big.current.textContent = L.heroText;
    if (refs.pill.current && L.rate !== null) refs.pill.current.textContent = rateText(L.rate);
    if (refs.netGlow.current) refs.netGlow.current.style.opacity = "0";
    setSettled(true);
  };
  /** 처음부터 다시 재생 — 진행 중인 재생·애니메이션은 먼저 끊고(연속 탭 OK), 끝(또는 실패)에서 최종 상태로 고정 */
  const replay = () => {
    const reduced = prefersReducedMotion();
    const g = ++gen.current;
    anims.current.forEach((a) => a.cancel?.()); anims.current = [];
    if (reduced) { setDirect(flowStates(d, S, 4)); showRowsDirect(true); setSettled(true); return; }
    loadMotion()
      .then((m) => Promise.all([playHero(m, d, g, false), playFlow(m, d, rows, 6, g, false)]))
      .catch(() => {})
      .finally(() => finalizeIf(g));
  };
  /** 원장 행 탭 = 흐름 다시 보기와 같은 전체 재생(중간에서 멈춰 행이 숨은 채 남지 않게) */
  const replayTo = () => replay();
  useEffect(() => () => { gen.current++; }, []);

  const t = toneOf(d.net);
  const idle = phase === "idle";
  const showTabs = !merged && !!stock;

  return (
    <div ref={rootRef} data-testid="perf-summary" data-mode={effMode} className="relative space-y-4" style={idle ? { opacity: 0 } : undefined}>
      <div aria-hidden className={`pointer-events-none absolute -inset-x-4 -top-4 h-44 rounded-t-xl transition-opacity duration-700 ${settled ? "opacity-100" : "opacity-0"} ${toneClass(d.net)}`} style={{ background: "radial-gradient(60% 70% at 50% 0%, color-mix(in srgb, currentColor 22%, transparent), transparent 70%)" }} />

      {showTabs && (
        <div role="tablist" aria-label="기준 선택" className="relative flex w-full rounded-xl bg-foreground/8 p-0.5">
          <span ref={refs.thumb} aria-hidden className="absolute bottom-0.5 left-0.5 top-0.5 w-[calc(50%-2px)] rounded-[10px] bg-card shadow-sm dark:bg-foreground/12" style={{ transform: effMode === "all" ? undefined : "translateX(100%)" }} />
          {([["all", "모든 자산", "perf-mode-all"], ["stock", "주식 · 지금 가진 종목", "perf-mode-stock"]] as const).map(([k, label, tid]) => (
            <button key={k} type="button" role="tab" data-testid={tid} aria-selected={effMode === k} onClick={() => setMode(k)}
              className={`relative z-10 min-h-10 flex-1 rounded-[10px] px-1 text-sm max-[360px]:text-xs max-[360px]:tracking-tight whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring/50 motion-safe:transition-colors ${effMode === k ? "font-semibold text-foreground" : "font-medium text-muted-foreground"}`}>
              {label}
            </button>
          ))}
        </div>
      )}
      {!merged && !showTabs && <p className="text-sm font-semibold text-foreground">모든 자산</p>}
      {merged && <p className="text-sm font-semibold text-foreground break-keep"><span className="whitespace-nowrap">모든 자산 · 주식</span> <span className="whitespace-nowrap font-normal text-muted-foreground">(지금 가진 종목)</span></p>}

      <div className="relative">
        <p className="text-xs font-medium text-muted-foreground">{kicker}</p>
        <div
          data-testid="perf-hero" data-value={net} data-tone={t}
          className={`mt-1 flex items-baseline whitespace-nowrap font-bold leading-[1.1] tracking-tight tabular-nums motion-safe:transition-colors motion-safe:duration-500 ${settled ? toneClass(d.net) : "text-foreground"}`}
          style={{ fontSize: heroSize(heroText), filter: settled && net !== 0 ? "drop-shadow(0 0 14px color-mix(in srgb, currentColor 38%, transparent))" : undefined }}
        >
          <span ref={refs.big} aria-hidden>{heroText}</span>
          <span aria-hidden className="ml-1 font-bold opacity-80" style={{ fontSize: ".5em" }}>원</span>
        </div>
        <span className="sr-only">{`${kicker} ${heroText}원${rate !== null ? `, 넣은 돈 대비 ${rateText(rate)}` : ""}`}</span>
        {rate !== null && (
          <div data-testid="perf-pill-row" className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
          <div data-testid="perf-hero-pill" aria-hidden className={`inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-base font-bold leading-none tabular-nums motion-safe:transition-colors motion-safe:duration-500 ${settled ? toneClass(d.net) : "text-muted-foreground"}`} style={tint(12)}>
            <i className="text-2xs not-italic leading-none">{d.net > 0 ? "▲" : d.net < 0 ? "▼" : ""}</i>
            <span ref={refs.pill} className="leading-none">{rateText(rate)}</span>
          </div>
          <span data-testid="perf-pill-denom" className="text-xs leading-none text-muted-foreground whitespace-nowrap">넣은 돈 대비</span>
          </div>
        )}
        {/* 모든 자산 탭은 문장 0줄(안내는 ⓘ). 주식(병합 포함)만 정의가 다른 값이라 1줄 유지 */}
        {(merged || effMode === "stock") && (
          <p data-testid="perf-fact-excluded" className="mt-3 text-xs leading-relaxed text-muted-foreground text-pretty break-keep">
            판 종목·배당 제외{fxNote && <> · <span className="whitespace-nowrap">해외는 환율 포함</span></>}
          </p>
        )}
      </div>

      <div>
        <div className="relative pt-[18px]">
          <div aria-hidden data-testid="perf-flow-track" className="relative h-8 overflow-hidden rounded-xl bg-foreground/8 shadow-[inset_0_1px_2px_rgba(0,0,0,0.18)]">
            <div ref={refs.base} className="absolute inset-y-0 text-foreground" style={segStyle("base", init.base)} />
            <div ref={refs.gain} className={`absolute inset-y-0 ${ASSET_THEME.profit}`} style={segStyle("gain", init.gain)} />
            <div ref={refs.loss} className={`absolute inset-y-0 ${ASSET_THEME.loss}`} style={segStyle("loss", init.loss)} />
          </div>
          <div ref={refs.netGlow} aria-hidden className={`pointer-events-none absolute top-[18px] h-8 rounded-xl opacity-0 ${toneClass(d.net)}`} style={{ boxShadow: "0 0 22px 2px color-mix(in srgb, currentColor 50%, transparent)" }} />
          <div ref={refs.mark} aria-hidden className="absolute top-3.5 h-10 w-0.5 -translate-x-px rounded-sm bg-foreground" style={{ left: `${init.base.width}%`, opacity: 0.55 }} />
          <div ref={refs.markL} aria-hidden className="absolute top-0 -translate-x-1/2 whitespace-nowrap text-2xs text-muted-foreground" style={{ left: `${init.base.width}%` }}>넣은 돈</div>
        </div>

        <div ref={refs.ledger} role="list" className="mt-3 flex flex-col">
          {rows.map((r, i) => {
            const dot = r.key === "base" ? "bg-foreground/30" : r.key === "net" || r.key === "asset" ? "bg-foreground/60" : r.key === "loan" || r.key === "deposit" ? "bg-foreground/30" : `${r.amount < 0 ? ASSET_THEME.loss : ASSET_THEME.profit} bg-current`;
            return (
              <button key={`${effMode}-${r.key}`} type="button" role="listitem" data-row data-testid={`perf-ledger-row-${r.key}`} data-value={Math.round(r.amount)} onClick={replayTo}
                className={`grid min-h-10 w-full grid-cols-[12px_1fr_auto] items-center gap-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50 motion-safe:transition-colors hover:bg-foreground/5 ${i > 0 ? (r.key === "asset" || r.key === "net" ? "border-t border-foreground/20" : "border-t border-border/40") : ""}`}>
                <span aria-hidden className={`size-2 rounded-full ${dot}`} />
                <span className={`text-sm whitespace-nowrap ${r.total ? "font-bold text-foreground" : "text-muted-foreground"}`}>{r.label}</span>
                {(() => {
                  const text = r.key === "base" ? `${groupDigits(r.amount)}원` : r.key === "net" || r.key === "asset" ? `${r.amount < 0 ? "−" : ""}${groupDigits(r.amount)}원` : rowAmount(r.amount);
                  const counted = r.key === "net" || (r.total && r.key === "gain"); // 순자산 행(주식 탭은 평가손익 행)만 카운트업
                  return (
                    <span {...(counted ? { "data-countup": "", "data-amount": Math.round(r.amount), "data-final": text } : {})}
                      className={`whitespace-nowrap text-sm tabular-nums ${r.key === "net" ? `font-bold ${ASSET_THEME.importantText}` : r.total ? "font-bold text-foreground" : "font-semibold text-foreground"}`}>{text}</span>
                  );
                })()}
              </button>
            );
          })}
        </div>
        <button type="button" data-testid="perf-replay" onClick={replay} className="-ml-2 mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-[10px] px-2 text-xs text-muted-foreground outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring/50">
          <RotateCcw aria-hidden className="size-3.5" />흐름 다시 보기
        </button>
      </div>
    </div>
  );
}
