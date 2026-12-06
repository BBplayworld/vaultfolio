"use client";

// 투자 탭 본문(#263): 지수 선택 → 머리 3줄 → 읽기 줄 → 그림 3층(+겹쳐 보기) → 크게 빠진 때 → 연도별 표 → ③ → 출처 4줄.
// 앱 투자 탭과 공개 가이드(`/guide/market-history`)가 이 컴포넌트 1벌을 그대로 쓴다. 데이터는 정적 번들(네트워크·저장 0).
// 앱에서는 next/dynamic으로 진입 때만 불러온다(invest-lazy.tsx) — 이 파일과 lib/invest 데이터는 첫 화면 번들에 넣지 않는다.
import { Check, ChevronDown, ChevronLeft, ChevronRight, Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useEffect, useMemo, useRef, useState } from "react";
import { InlineSelector } from "../../layout/ui/inline-selector";
import { buildIndexView, INDEX_KEYS, INDEX_META } from "@/lib/invest/calc";
import type { IndexKey } from "@/lib/invest/types";
import { BLS_INFO, FX_DATASET_HREF, FX_DATASET_LABEL, FX_INFO, FX_SOURCE, INDEX_INFO, PANEL_TERM_IDS, QUESTION_HEAD, RECOVERY_TAIL, TERMS, THREE_LABEL, headlineLines, readoutOf, recoverySummary, sourceLines, threeSourceLines, fmtPct } from "@/lib/invest/text";
import { marketHistory } from "@/lib/invest/market-history";
import { getProfitLossColor, LAYER_GHOST_DARK } from "@/config/theme";
import { track } from "@/lib/analytics/ga";
import { PeriodCard } from "./period-card";
import { NOWRAP_TAIL, NOWRAP_YEAR_SUFFIX, NoBreak, ReadoutChips } from "./nowrap";
import { YearGrid } from "./year-grid";
import { FoldPanel } from "@/components/ui/fold-panel";
import { defaultPeriod } from "@/lib/invest/period";
import { DropList, EpisodeDetail } from "./drop-list";
import { capWidth, layoutMain, MainChart, type OverlayKey } from "./main-chart";
import { useElementWidth, useMediaQuery, useMounted } from "./use-width";
import { YearTable } from "./year-table";
import { PatternSection } from "./pattern-section";
import { RiseDetail, RiseList } from "./rise-list";
import { buildPattern } from "@/lib/invest/pattern";
import { episodeIndexOfYear } from "@/lib/invest/calc";
import { ThreeView } from "./three-view";
import type { RegionSplit } from "@/lib/xray/region-split";

// 겹쳐 보기 항목: 물가·실업률은 연 값(계단선)이라 미국 지수에만, 원/달러(연평균 계단선)는 코스피에만 둔다(R2-1·R3-3)
const OVERLAY: Record<"us" | "kr", { key: OverlayKey; label: string; full: string; def: string }[]> = {
  us: [
    { key: "y10", label: "10년물", full: "미 10년물 국채 금리", def: "매달 마지막 날 값 · 오른쪽 축" },
    { key: "cpi", label: "물가", full: "미 소비자물가 상승률", def: "연평균 · 전년 대비 % · 오른쪽 축" },
    { key: "unemp", label: "실업률", full: "미 실업률", def: "연평균 % · 오른쪽 축" },
  ],
  kr: [
    { key: "y10", label: "10년물", full: "국고채 10년 금리", def: "매달 평균 · 오른쪽 축" },
    { key: "fx", label: "원/달러", full: "원/달러 환율", def: "연평균 · 1달러당 원 · 오른쪽 축" },
  ],
};
/** 칸 라벨: <360은 약칭(`S&P`·`나스닥`)으로 줄이고 접근 이름은 항상 정식 이름(SameYear 약칭 관행, C25) */
function ShortLabel({ full, short }: { full: string; short: string }) {
  return <><span className="max-[360px]:sr-only">{full}</span><span aria-hidden className="min-[360px]:hidden">{short}</span></>;
}
type Mode = IndexKey | "three";
const SHORT: Record<IndexKey, string> = { spx: "S&P", ndx: "나스닥", kospi: "코스피" };
const MODE_OPTIONS: { value: Mode; label: React.ReactNode; testId: string }[] = [
  ...INDEX_KEYS.map((k) => ({ value: k as Mode, label: <ShortLabel full={INDEX_META[k].label} short={SHORT[k]} />, testId: `invest-index-${k}` })),
  { value: "three", label: THREE_LABEL, testId: "invest-index-three" },
];
const THREE_HASH = "#invest/three";

/** 층 높이를 고정한 스켈레톤(회색 면 3개, CLS 0) */
export function ChartSkeleton({ wide }: { wide: boolean }) {
  const h = layoutMain(buildIndexView(marketHistory, "spx"), 326, wide);
  return (
    <div data-testid="invest-chart-skeleton" aria-hidden className="flex flex-col gap-3" style={{ minHeight: h.H }}>
      <div className="rounded-xl bg-secondary" style={{ height: h.H1 }} />
      <div className="rounded-xl bg-secondary" style={{ height: h.H2 }} />
      <div className="rounded-xl bg-secondary" style={{ height: h.H3 }} />
    </div>
  );
}

// 1280 상세 패널: 패널 폭을 재서 확대 그림을 그린다(펼침 내용은 390 행 펼침과 같다)
function MeasuredDetail({ view, ep, index }: { view: ReturnType<typeof buildIndexView>; ep: ReturnType<typeof buildIndexView>["eps"][number]; index: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const w = useElementWidth(ref);
  return <div ref={ref} className="min-w-0 w-full">{w > 0 && <EpisodeDetail data={marketHistory} view={view} ep={ep} index={index} width={w} />}</div>;
}

/** 캡션 옆 ⓘ — 마우스 오버가 아니라 탭·키보드로 여는 설명(Popover). 눈에 보이는 크기 24px, 버튼(히트영역) 40×40 */
function InfoDot({ left, top, label, children }: { left: number; top: number; label: string; children: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label={label} data-testid="invest-info" style={{ left: left - 8, top: top - 8 }} className="group absolute z-[1] inline-flex size-10 items-center justify-center rounded-full text-muted-foreground outline-none">
          <span className="inline-flex size-6 items-center justify-center rounded-full group-focus-visible:ring-2 group-focus-visible:ring-ring/50"><Info aria-hidden className="size-3.5" /></span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-3 text-xs leading-relaxed text-pretty break-keep">{children}</PopoverContent>
    </Popover>
  );
}

/** 용어·출처 패널(접힘 기본). 안쪽: `용어` 7개(TERMS) → `출처` 줄. 용어 정의는 TERMS 참조 — 새 문장 0 */
function SourcePanel({ lines, datasetHref }: { lines: string[]; datasetHref?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-1">
      <button type="button" aria-expanded={open} aria-controls="invest-source-panel" data-testid="invest-source-button" onClick={() => setOpen((o) => !o)} className="inline-flex min-h-10 items-center gap-1 rounded-md text-xs text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
        용어·출처 · <span className="whitespace-nowrap">CC BY-SA 4.0</span><Info aria-hidden className="size-3.5" />
        <ChevronDown aria-hidden className={`size-3.5 motion-safe:transition-transform motion-safe:duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      <div id="invest-source-panel" {...(open ? {} : { inert: true })} className={`grid motion-safe:transition-[grid-template-rows,visibility] motion-safe:duration-200 ${open ? "visible grid-rows-[1fr]" : "invisible grid-rows-[0fr]"}`}>
        <div className="min-h-0 overflow-hidden">
          <div className="pb-1 pt-1 text-xs leading-relaxed text-muted-foreground text-pretty break-keep">
            <p className="font-semibold text-foreground">용어</p>
            <dl data-testid="invest-terms" className="mt-1 space-y-2">
              {PANEL_TERM_IDS.map((id) => <div key={id}><dt className="font-semibold text-foreground">{TERMS[id].term}</dt><dd>{TERMS[id].def}</dd></div>)}
            </dl>
            <div className="mt-3 border-t border-border/60 pt-2">
              <p className="font-semibold text-foreground">출처</p>
              <div data-testid="invest-source" className="mt-1 space-y-1.5">
                {/* 원/달러 출처(FX_SOURCE)는 l2 끝에 붙어 있지만 화면에서는 별도 줄로 나눠 읽기 쉽게 한다(`원/달러:`는 끊김 0) */}
                {lines.flatMap((t) => (t.endsWith(FX_SOURCE) ? [t.slice(0, -FX_SOURCE.length).trimEnd(), FX_SOURCE] : [t])).map((t, i) => <p key={i}><NoBreak text={t} phrases={t === FX_SOURCE ? ["원/달러:"] : undefined} /></p>)}
                {datasetHref && <p><a href={datasetHref} data-testid="fx-dataset-link" className="inline-flex min-h-10 items-center rounded-md text-brand underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 dark:text-indigo-300">{FX_DATASET_LABEL}</a></p>}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** A4: 크게 빠진 때 카드 머리 1줄. <360은 숨김(같은 값이 목록 행·펼침에 있음) */
function RecoveryLine({ view, className = "" }: { view: ReturnType<typeof buildIndexView>; className?: string }) {
  const r = recoverySummary(view);
  if (!r) return null;
  const B = ({ children }: { children: React.ReactNode }) => <b className="font-semibold text-foreground">{children}</b>;
  // 구분점은 뒤 어구에 붙여 한 덩어리로 묶는다 — 좁은 폭에서 줄 끝에 `·`이 매달리지 않는다(D-11 규칙)
  const dot = <span aria-hidden>· </span>;
  return (
    <p data-testid="invest-drop-recovery" className={`text-xs leading-snug text-muted-foreground text-pretty break-keep max-[360px]:hidden ${className}`}>
      {r.merged && r.long ? (
        <>가장 깊고 고점에서 전고점까지 가장 길었던 때 <span className="whitespace-nowrap"><B>{r.deep.name}</B> <B>{fmtPct(r.deep.dd)}</B></span> <span className="whitespace-nowrap">{dot}<B>{r.long.n}년</B></span></>
      ) : (
        <>
          가장 깊었던 때 <span className="whitespace-nowrap"><B>{r.deep.name}</B> <B>{fmtPct(r.deep.dd)}</B></span>
          {r.long && <> <span className="whitespace-nowrap">{dot}고점에서</span> 전고점까지 가장 길었던 때 <span className="whitespace-nowrap"><B>{r.long.name}</B> <B>{r.long.n}년</B></span></>}
        </>
      )}
      {r.skipped > 0 && <> <span className="whitespace-nowrap">{dot}{RECOVERY_TAIL(r.skipped)}</span></>}
    </p>
  );
}

export interface InvestViewProps {
  /** 공개 가이드면 SSR HTML에 지수 수준값을 넣지 않는다(그림·읽기·표는 마운트 뒤) */
  variant?: "app" | "guide";
  /** 기본 지수(내 자산 판정은 호출부가 한다 — 이 컴포넌트는 값을 저장·전송하지 않는다) */
  defaultIndex?: IndexKey;
  /** 진행 중 하락 모의(데이터 마지막 연도를 이 해로 자름). preview 점검용 */
  asof?: number;
  /** T1: 기간 카드 아래 `캡처로 내 비중 보기 ›` 1줄(앱·자산 0개 또는 체험일 때만 호출부가 true). 기본 숨김 */
  ratioLink?: boolean;
  /** B1(5.142): 내 첫 매입 해(기기 안 계산, 보유 주식 있고 체험 아닐 때만 호출부가 준다). 가이드는 없음 = 숨김 */
  firstBuyYear?: number;
  /** B2(5.142): 내 주식 국내·해외(X-Ray 지역 축 값). 없으면 숨김 */
  mySplit?: RegionSplit | null;
  /** B2를 누르면 주식 X-Ray 지역 축으로 이동(호출부가 이동·축 지정) */
  onOpenXray?: () => void;
  /** 5.200 #416: 보일 블록과 순서(가이드 market-history 전용). 없으면 전체(앱·다른 가이드 7편 그대로).
   *  주면 넓은 화면도 같은 한 줄 목록을 따른다. `fold`면 기본 접힘(SSR 유지, `{n}` = 지금 지수의 크게 빠진 횟수), drops의 `rise: false`면 크게 오른 해 부분 제외 */
  sections?: InvestSection[];
}

export type InvestSectionId = "first" | "drops" | "grid" | "period" | "deeper";
export interface InvestSection {
  id: InvestSectionId;
  fold?: string;
  rise?: boolean;
}

type InvestCategory = "invest_three" | "invest_decade" | "invest_ratio" | "invest_rise_tab" | "invest_pattern" | "invest_index_spx" | "invest_index_ndx" | "invest_index_kospi" | "invest_overlay" | "invest_table" | "invest_calc" | "invest_year_pick" | "invest_drop_open" | "invest_phase_table" | "invest_recession" | "invest_range" | "invest_my_start" | "invest_my_xray";

export function InvestView({ variant = "app", defaultIndex = "spx", asof, ratioLink = false, firstBuyYear, mySplit, onOpenXray, sections }: InvestViewProps) {
  const [idx, setIdx] = useState<IndexKey>(defaultIndex);
  // 세 지수 보기(#270): 앱은 해시 `#invest/three`로 바로 열린다(마운트 때 1회 읽기, 앱 전용 dynamic이라 SSR 불일치 0). 가이드는 URL을 만지지 않는다
  const [three, setThree] = useState(() => variant === "app" && typeof window !== "undefined" && window.location.hash === THREE_HASH);
  const [sel, setSel] = useState<number | null>(null);
  const [yr, setYr] = useState<number | null>(null);
  const [ov, setOv] = useState<OverlayKey | null>(null);
  const [menu, setMenu] = useState(false);
  const [listTab, setListTab] = useState<"drop" | "rise">("drop");
  const [riseSel, setRiseSel] = useState<number | null>(null);
  const [periodOverride, setPeriodOverride] = useState<{ sy: number; ey: number } | null>(null);
  const mounted = useMounted();
  // 5.200 ui-review 필수1: sections(가이드 한 줄 목록)는 1280+도 좁은 화면과 같게 — l3 중복·하락 미리 선택·wide 그림 높이 0
  const wide = useMediaQuery("(min-width: 1280px)") && !sections;
  const chartRef = useRef<HTMLDivElement>(null);
  const stepRef = useRef<HTMLDivElement>(null);
  // 칸 선택기를 누를 때는 해 선택을 지우지 않는다(지수→세 지수 전환에서 고른 해를 넘기기 위해)
  const selectorRef = useRef<HTMLDivElement>(null);
  const width = useElementWidth(chartRef);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const view = useMemo(() => buildIndexView(marketHistory, idx, asof), [idx, asof]);
  const threeViews = useMemo(() => (three ? { spx: buildIndexView(marketHistory, "spx", asof), ndx: buildIndexView(marketHistory, "ndx", asof), kospi: buildIndexView(marketHistory, "kospi", asof) } : null), [three, asof]);
  const pattern = useMemo(() => buildPattern(marketHistory, view), [view]);
  const deepest = useMemo(() => view.eps.reduce((b, e, k, a) => (e.dd < a[b].dd ? k : b), 0), [view]);
  const selEff = sel ?? (wide && view.eps.length ? deepest : null);
  const showLevels = variant === "app" || mounted;
  const head = headlineLines(view);
  const OVS = OVERLAY[view.rate];
  const ovCur = OVS.find((o) => o.key === ov) ?? null;
  const L = width > 0 ? layoutMain(view, width, wide) : null;

  // GA(spec 10절): page_title만(새 파라미터 0). 같은 동작은 진입당 1회, 기본 지수 선택은 보내지 않는다. 체험은 track이 no-op
  const sent = useRef(new Set<InvestCategory>());
  const once = (category: InvestCategory) => {
    if (sent.current.has(category)) return;
    sent.current.add(category);
    track("feature_use", { category });
  };
  const changeIndex = (k: IndexKey) => {
    if (k === idx) return;
    setIdx(k); setSel(null); setYr(null); setOv(null); setMenu(false); setRiseSel(null); setPeriodOverride(null);
    once(`invest_index_${k}`);
  };
  // 칸 전환은 replaceState만(history 추가 0·state 미사용) — 뒤로 가기는 투자 탭 진입 전 화면으로 간다
  const setHash = (h: string) => { if (variant === "app" && window.location.hash !== h) window.history.replaceState(null, "", h); };
  // 세 지수 → 한 지수 X: 고른 해를 X의 해 선택으로 넘긴다(X의 범위 밖이면 해제). 지수 → 세 지수: 고른 해는 그대로(공통 범위 안이면 그 분류 행이 열린다)
  const changeMode = (m: Mode, fromHash = false) => {
    if (m === "three") {
      if (three) return;
      setThree(true); setMenu(false); once("invest_three"); if (!fromHash) setHash(THREE_HASH);
      return;
    }
    if (!three) { changeIndex(m); return; }
    const nv = buildIndexView(marketHistory, m, asof);
    const keep = yr != null && yr >= nv.start + 1 && yr <= nv.last ? yr : null;
    const ep = keep != null ? episodeIndexOfYear(nv.eps, keep) : -1;
    setThree(false); setIdx(m); setYr(keep); setSel(ep >= 0 ? ep : null); setOv(null); setMenu(false); setRiseSel(null); setPeriodOverride(null);
    once(`invest_index_${m}`); if (!fromHash) setHash("#invest");
  };
  // D3(5.141 이월): 투자 탭 안에서 주소창으로 해시만 바꿔도 칸이 따라 바뀐다(replaceState는 이 이벤트를 만들지 않는다). 다른 탭 해시는 건드리지 않는다
  const hashRef = useRef({ three, idx, changeMode });
  useEffect(() => { hashRef.current = { three, idx, changeMode }; });
  useEffect(() => {
    if (variant !== "app") return;
    const on = () => {
      const h = window.location.hash, cur = hashRef.current;
      if (h === THREE_HASH) { if (!cur.three) cur.changeMode("three", true); }
      else if (h === "#invest" || h.startsWith("#invest/")) { if (cur.three) cur.changeMode(cur.idx, true); }
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, [variant]);
  // A2 ↔ 하락 전 12개월 양방향 링크(5.142): 번호가 올라가면 대상이 펼쳐지고 화면 위로 온다
  const [patternGo, setPatternGo] = useState(0);
  const [a2Go, setA2Go] = useState(0);
  const toPattern = () => { changeMode(idx); setPatternGo((g) => g + 1); };
  const toThree = () => { changeMode("three"); setA2Go((g) => g + 1); };
  const pickThreeYear = (y: number | null) => { setYr(y); if (y != null) once("invest_year_pick"); };
  // 해시로 바로 열린 경우도 진입 1회
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (three) once("invest_three"); }, []);
  // 모드 전환 뒤 본문 상단이 화면 위로 지나가 있으면 선택기 바로 아래로 즉시 올린다
  const rootRef = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const r = rootRef.current?.getBoundingClientRect();
    if (r && r.top < 0) window.scrollTo({ top: window.scrollY + r.top - 8, behavior: "instant" });
  }, [three]);
  // 그림 바깥을 탭하면 해 선택 해제, 겹쳐 보기 목록은 바깥 탭·Esc로 닫는다
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (yr != null && chartRef.current && !chartRef.current.contains(t) && !stepRef.current?.contains(t) && !selectorRef.current?.contains(t)) setYr(null);
      if (menu && !menuRef.current?.contains(t) && !btnRef.current?.contains(t)) setMenu(false);
    };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && menu) { setMenu(false); btnRef.current?.focus(); } };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", down); document.removeEventListener("keydown", key); };
  }, [yr, menu]);
  useEffect(() => { if (menu) menuRef.current?.querySelector<HTMLElement>("[aria-selected='true']")?.focus(); }, [menu]);

  const pickYear = (y: number) => {
    setYr(y); once("invest_year_pick");
    const k = view.eps.findIndex((e) => y > e.py && y <= e.ty);
    if (k >= 0) setSel(k);
  };
  // 하락 행 펼침(닫기는 집계하지 않는다) — 연도·금액 인자 없음
  const openDrop = (k: number | null) => { setSel(k); if (k != null) once("invest_drop_open"); };
  // D-1: 해 스테퍼 — 기존 pickYear만 호출한다(상태 신설 0). 선택이 없으면 어느 쪽이든 마지막 해부터
  const stepYear = (d: 1 | -1) => pickYear(yr == null ? view.last : Math.max(view.start + 1, Math.min(view.last, yr + d)));
  const stepCls = `inline-flex size-10 items-center justify-center rounded-xl bg-secondary ${LAYER_GHOST_DARK} text-foreground outline-none motion-safe:transition-[background-color,transform] motion-safe:duration-150 active:scale-[0.96] focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-40 disabled:active:scale-100`;
  const ro = yr != null ? readoutOf(view, yr, width > 0 && width < 300 ? 1 : 2) : null;
  const listW = width || 300;

  const changeTab = (t: "drop" | "rise") => { setListTab(t); if (t === "rise") once("invest_rise_tab"); };
  const riseDetailYear = riseSel ?? pattern.rise[pattern.rise.length - 1]?.y ?? null;
  const period = periodOverride ?? defaultPeriod(view);
  const onPeriod = (p: { sy: number; ey: number }) => { setPeriodOverride(p); once("invest_calc"); };
  const listSegment = (
    <div>
      <InlineSelector fullWidth value={listTab} onChange={changeTab} ariaLabel="목록 선택" options={[{ value: "drop", label: `크게 빠진 때 ${view.eps.length}`, testId: "list-tab-drop" }, { value: "rise", label: `크게 오른 해 ${pattern.rise.length}`, testId: "list-tab-rise" }]} />
    </div>
  );
  const listBody = (inline: boolean) => (listTab === "drop"
    ? <DropList data={marketHistory} view={view} sel={selEff} yr={yr} onSelect={openDrop} inlineDetail={inline} width={inline ? listW : 376} bare />
    : <RiseList view={view} pattern={pattern} selYear={inline ? riseSel : riseDetailYear} onSelect={setRiseSel} inlineDetail={inline} />);

  const chartCard = (
    <div className="rounded-2xl bg-card p-4 pb-3 shadow-sm dark:shadow-none" data-testid="invest-sec1">
      <div data-testid="invest-headline">
        <p className="text-lg font-bold leading-snug text-balance break-keep">{head.l1}</p>
        {head.l2 && <p className="mt-1 text-sm text-muted-foreground text-pretty break-keep">{head.l2.lead}<b className="font-semibold text-foreground">{head.l2.bold}</b>{head.l2.rest}</p>}
        {/* R3: 모바일은 base 줄을 `크게 빠진 때` 카드 각주로 옮긴다(첫 화면 숫자 예산). 1280은 현행 */}
        {wide && <p data-testid="invest-base" className="mt-2 text-xs leading-snug text-muted-foreground text-pretty break-keep">{head.l3}</p>}
      </div>
      {/* 읽기 줄 예약 영역: 첫 행 = 해 스테퍼(라벨이 해 고르기 안내를 겸함), 둘째 행 = 읽기 줄. 해를 골라도 높이가 변하지 않는다(5.138 N-2) */}
      <div data-testid="invest-readout" className="mt-2 flex min-h-[60px] flex-wrap content-start items-center gap-x-2 gap-y-0.5 max-[389px]:min-h-[76px] max-[360px]:min-h-[84px]">
        {showLevels && (
          <div
            ref={stepRef} role="group" aria-label="해 이동" data-testid="year-stepper" className="flex h-10 shrink-0 items-center gap-1"
            onKeyDown={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); stepYear(e.key === "ArrowLeft" ? -1 : 1); } }}
          >
            <button type="button" aria-label="이전 해" data-testid="year-prev" disabled={yr != null && yr <= view.start + 1} onClick={() => stepYear(-1)} className={stepCls}><ChevronLeft aria-hidden className="size-5" /></button>
            <span data-testid="year-stepper-label" className={yr != null ? "min-w-[4rem] text-center text-base font-semibold tabular-nums" : "min-w-[4rem] text-center text-xs text-muted-foreground"}>{yr != null ? `${yr}년` : "해 고르기"}</span>
            <button type="button" aria-label="다음 해" data-testid="year-next" disabled={yr != null && yr >= view.last} onClick={() => stepYear(1)} className={stepCls}><ChevronRight aria-hidden className="size-5" /></button>
          </div>
        )}
        {ro && showLevels && (
          <div aria-live="polite" data-testid="readout-main" className="flex min-w-0 flex-1 basis-0 flex-wrap items-center gap-x-1.5 text-xs">
            <ReadoutChips ro={ro} hideYear />
          </div>
        )}
        {ro && showLevels && ro.events && <div className="basis-full text-xs leading-snug break-keep"><span className="text-muted-foreground">사건</span> <NoBreak text={ro.events} phrases={[]} tails={NOWRAP_YEAR_SUFFIX} /></div>}
      </div>
      <div ref={chartRef} className="relative mt-1 min-w-0" data-testid="invest-chart-wrap">
        {L && showLevels ? (
          <>
            <MainChart data={marketHistory} view={view} width={width} wide={wide} selEp={selEff} selYear={yr} overlay={ov} onPickYear={pickYear} />
            <InfoDot left={capWidth(`지수 · 해마다 연말 값 · ${view.last}년 말까지`) + 2} top={-2} label="지수 값 설명">{INDEX_INFO}</InfoDot>
            <InfoDot left={capWidth(`${view.rate === "us" ? "미국 기준금리" : "한국 기준금리"} · 매달 값`) + 2} top={L.cap3 - 14} label="기준금리 설명">{(view.rate === "us" ? "연준 목표금리(범위면 상단)를 매달 이어서 그렸어요. 1982년 9월부터 자료가 있어요." : "한국은행 기준금리를 매달 이어서 그렸어요(2008년 3월 전은 콜금리 목표). 1999년 5월부터 자료가 있어요.") + (ov === "cpi" || ov === "unemp" ? ` 겹쳐 본 선: ${BLS_INFO}` : ov === "fx" ? ` 겹쳐 본 선: ${FX_INFO}` : "")}</InfoDot>
            <button
              ref={btnRef} type="button" aria-haspopup="listbox" aria-expanded={menu} aria-label={ovCur ? `겹쳐 보기, ${ovCur.label} 켜짐` : "겹쳐 보기"} data-testid="overlay-button"
              onClick={() => setMenu((m) => !m)}
              style={{ top: L.cap3 - 24 }} className="group absolute right-0 flex h-10 min-w-14 items-center justify-end outline-none"
            >
              <span className={`inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full pl-2.5 pr-1.5 text-xs font-semibold transition-[background-color,color,transform] duration-150 group-active:scale-[0.96] group-focus-visible:ring-2 group-focus-visible:ring-ring/50 ${ovCur ? "bg-brand/15 text-brand dark:text-indigo-300" : "bg-secondary text-foreground"}`}>
                {ovCur ? <><i aria-hidden className="inline-block h-0 w-3 rounded-[1px] border-t-2 border-brand" />{ovCur.label}</> : "겹쳐 보기"}
                <ChevronDown aria-hidden className={`size-3.5 ${ovCur ? "" : "text-muted-foreground"}`} />
              </span>
            </button>
            <div
              ref={menuRef} role="listbox" aria-label="겹쳐 보기 항목" data-testid="overlay-menu" {...(menu ? {} : { inert: true })}
              style={{ top: L.cap3 + 14 }}
              className={`absolute right-0 z-10 w-[236px] origin-top-right rounded-2xl bg-card p-1.5 shadow-[0_0_0_1px_var(--border),0_8px_24px_rgba(16,24,40,.14)] dark:bg-popover dark:shadow-[0_0_0_1px_var(--border),0_8px_24px_rgba(0,0,0,.45)] motion-safe:transition-[opacity,transform,visibility] motion-safe:duration-150 motion-safe:ease-out ${menu ? "visible scale-100 opacity-100" : "invisible -translate-y-1 scale-[0.98] opacity-0"}`}
            >
              {[null, ...OVS].map((o) => (
                <button
                  key={o?.key ?? "none"} type="button" role="option" aria-selected={ov === (o?.key ?? null)} data-ov={o ? o.key : "0"}
                  onClick={() => { setOv(o?.key ?? null); setMenu(false); btnRef.current?.focus(); if (o) once("invest_overlay"); }}
                  className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${ov === (o?.key ?? null) ? "bg-secondary" : ""}`}
                >
                  <span className="whitespace-nowrap">{o ? o.full : "겹쳐 보기 안 함"}{o && <small className="mt-px block text-xs font-normal text-muted-foreground">{o.def}</small>}</span>
                  <Check aria-hidden className={`size-4 shrink-0 text-brand dark:text-indigo-300 ${ov === (o?.key ?? null) ? "" : "invisible"}`} />
                </button>
              ))}
            </div>
          </>
        ) : <ChartSkeleton wide={wide} />}
      </div>
    </div>
  );

  const revs = { spx: marketHistory.idx.spx.rev, ndx: marketHistory.idx.ndx.rev, kospi: marketHistory.idx.kospi.rev };
  const src = threeViews ? threeSourceLines(threeViews, revs) : sourceLines(view, revs);
  const noRise = sections?.find((x) => x.id === "drops")?.rise === false;
  const dropsCard = (
    <div data-testid="invest-drops" className="rounded-2xl bg-card p-4 pb-3 shadow-sm dark:shadow-none">
      <p data-testid="q-drops" className="mb-2 text-xs text-muted-foreground text-balance break-keep">{QUESTION_HEAD.drops}</p>
      <h3 className="text-base font-bold">크게 빠진 때</h3>
      <RecoveryLine view={view} className="mt-1" />
      <DropList data={marketHistory} view={view} sel={selEff} yr={yr} onSelect={setSel} inlineDetail width={listW} bare />
      <p data-testid="invest-base" className="mt-1 text-xs leading-relaxed text-muted-foreground text-pretty break-keep">{head.l3}</p>
      {!noRise && <div className="mt-4 border-t border-border/60 pt-3">
        <h3 className="text-base font-bold">크게 오른 해<small className="ml-2 text-xs font-normal text-muted-foreground">한 해에 20% 넘게 오른 해 {pattern.rise.length}번</small></h3>
        <RiseList view={view} pattern={pattern} selYear={riseSel} onSelect={setRiseSel} inlineDetail limit={1} onMore={() => once("invest_rise_tab")} />
        <p data-testid="rise-answer" className="mt-2 text-xs leading-relaxed text-muted-foreground text-pretty break-keep"><NoBreak text={pattern.lines[2]} phrases={[]} tails={NOWRAP_TAIL} /></p>
      </div>}
    </div>
  );
  const deeperCard = (
    <div data-testid="invest-deeper" className="rounded-2xl bg-card p-4 pb-3 shadow-sm dark:shadow-none">
      <h3 className="text-base font-bold">더 깊이 보기</h3>
      <PatternSection key={`p-${idx}`} pattern={pattern} last={view.last} onOpen={() => once("invest_pattern")} go={patternGo} onThree={toThree} />
      <YearTable key={idx} view={view} onOpen={() => once("invest_table")} />
    </div>
  );
  const gridNode = <YearGrid key={`g-${idx}`} onYear={() => once("invest_year_pick")} view={view} period={period} showLevels={showLevels} question={QUESTION_HEAD.grid} showPeriod={!sections || sections.some((s) => s.id === "period")} />;
  const periodNode = <PeriodCard key={`c-${idx}`} view={view} period={period} onChange={onPeriod} question={QUESTION_HEAD.period} ratioLink={variant === "app" && ratioLink ? () => once("invest_ratio") : undefined} mine={variant === "app" && firstBuyYear != null ? { year: firstBuyYear, onUse: () => once("invest_my_start") } : undefined} onRange={() => once("invest_range")} />;
  // 모바일(<768) 섹션 순서 = 질문 순서(P2). 순서·기본 펼침은 이 배열 한 곳에서만 바꾼다(R4.2 결과 반영용).
  // 기본 펼침 4개(P3): 첫 화면·크게 빠진 때·격자·기간 카드. `deeper`(하락 전 12개월·크게 오른 해, 연도별 표)는 접힘(저장 0)
  const MOBILE_SECTIONS: { id: string; node: React.ReactNode }[] = [
    { id: "first", node: chartCard },
    { id: "drops", node: dropsCard },
    { id: "grid", node: gridNode },
    { id: "period", node: periodNode },
    { id: "deeper", node: deeperCard },
  ];
  return (
    <div ref={rootRef} data-testid="invest-view" data-variant={variant} className="flex min-w-0 flex-col gap-3 xl:mx-auto xl:w-full xl:max-w-[960px] xl:gap-4">
      {/* P4: 지수 선택기 상단 고정(모바일). 체험 배너·PWA safe-area 아래에 붙는다 */}
      <div ref={selectorRef} data-testid="invest-index-sticky" className="sticky top-[max(var(--trial-bar-h,0px),env(safe-area-inset-top,0px))] z-20 -mx-3 -mt-1 bg-background/95 px-3 py-0.5 shadow-[0_1px_0_0_var(--border)] backdrop-blur-md xl:static xl:mx-0 xl:mt-0 xl:shadow-none xl:bg-transparent xl:px-0 xl:py-0 xl:backdrop-blur-none">
        <InlineSelector fullWidth tight value={three ? "three" : idx} onChange={changeMode} options={MODE_OPTIONS} ariaLabel="지수 선택" className="w-full" />
      </div>
      {threeViews && <ThreeView data={marketHistory} views={threeViews} yr={yr} onYear={pickThreeYear} onMetric={() => once("invest_decade")} mySplit={variant === "app" ? mySplit : null} onMine={onOpenXray ? () => { once("invest_my_xray"); onOpenXray(); } : undefined} a2Go={a2Go} onBasis={() => once("invest_phase_table")} onPattern={toPattern} onRecession={() => once("invest_recession")} />}
      {/* sections는 기존 모바일 칸 자리에 그린다(자식 칸 수 불변 → useId 등 다른 7편 출력 diff 0) */}
      {!three && (sections ? sections.map((sec) => {
        const node = MOBILE_SECTIONS.find((m) => m.id === sec.id)!.node;
        return (
          <div key={sec.id} data-section={sec.id} className="min-w-0">
            {sec.fold ? (
              <FoldPanel testId={`invest-fold-${sec.id}`} label={sec.fold.replace("{n}", String(view.eps.length))} buttonClassName="rounded-2xl bg-card px-4 py-3 text-base font-bold shadow-sm dark:shadow-none" panelClassName="pt-3">
                {node}
              </FoldPanel>
            ) : node}
          </div>
        );
      }) : !wide && MOBILE_SECTIONS.map((sec) => <div key={sec.id} data-section={sec.id} className="min-w-0">{sec.node}</div>))}
      {!three && !sections && wide && (
        <>
          {chartCard}
          <div className="grid grid-cols-[400px_minmax(0,1fr)] items-stretch gap-4">
            <div className="min-w-0 h-full rounded-2xl bg-card p-4 pb-3 shadow-sm dark:shadow-none">{listSegment}{listTab === "drop" && <RecoveryLine view={view} className="mt-2" />}{listBody(false)}</div>
            <div data-testid="invest-detail" className="h-full min-w-0 overflow-hidden rounded-2xl bg-card p-4 shadow-sm dark:shadow-none">
              {listTab === "rise" ? (
                pattern.rise.find((r) => r.y === riseDetailYear) ? (
                  <>
                    <div className="mb-1.5 flex items-baseline gap-2 text-base font-bold">{riseDetailYear}년<small className="text-xs font-normal text-muted-foreground">크게 오른 해</small></div>
                    <RiseDetail view={view} r={pattern.rise.find((r) => r.y === riseDetailYear)!} />
                  </>
                ) : <p className="text-sm text-muted-foreground">크게 오른 해가 없었어요</p>
              ) : selEff != null && view.eps[selEff] ? (
                <>
                  <div className="mb-1.5 flex items-baseline gap-2 text-base font-bold">{view.eps[selEff].name}<small className="text-xs font-normal text-muted-foreground">{view.eps[selEff].py}~{view.eps[selEff].ty}년</small></div>
                  <MeasuredDetail view={view} ep={view.eps[selEff]} index={selEff} />
                </>
              ) : <p className="text-sm text-muted-foreground">왼쪽에서 하락을 고르면 그 시기가 보여요</p>}
            </div>
          </div>
          <div className="rounded-2xl bg-card p-4 pb-3 shadow-sm dark:shadow-none"><PatternSection key={`p-${idx}`} pattern={pattern} last={view.last} onOpen={() => once("invest_pattern")} go={patternGo} onThree={toThree} /></div>
          <div className="rounded-2xl bg-card p-4 pb-3 shadow-sm dark:shadow-none"><YearTable key={idx} view={view} onOpen={() => once("invest_table")} /></div>
          <div className="grid grid-cols-[440px_minmax(0,1fr)] items-stretch gap-4"><div className="min-w-0 [&>section]:h-full">{gridNode}</div><div className="min-w-0 [&>section]:h-full">{periodNode}</div></div>
        </>
      )}
      <SourcePanel lines={src} datasetHref={view.rate === "kr" ? FX_DATASET_HREF : undefined} />
    </div>
  );
}

export default InvestView;
