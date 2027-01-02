"use client";

// 이야기 글 카드·댓글·구성 블록(5.280, ui v7 §2.2) — 목록·상세·미리보기가 같은 컴포넌트를 쓴다.
// 소프트 카드(테두리 0·radius 20), AI는 라벨 텍스트 + 주제색 틴트·글로우, 사람은 라벨·그림자 0. 목록 하단에 댓글 수 표시(대표 지시), 반응 수 없음. 손익색 0.
import { ChevronRight } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { qbLabel } from "@/lib/forum/story/qty-band";
import { rbLabel } from "@/lib/forum/story/return-band";
import { memoFact, taxSourceName } from "@/lib/forum/story/tax-facts";
import { nicknameOf } from "@/lib/forum/story/identity";
import type { AiBody, FeedAttach, FeedComment, FeedPost } from "@/lib/forum/story/types";
import { LOSS_CHIP, LOSS_NOTE, PORTFOLIO_ASOF, PORTFOLIO_NOTE, PROFILE_LINES, VIRTUAL_PORTFOLIOS } from "@/lib/forum/story/portfolio";
import { ASSET_THEME, SHARE_ETC_COLOR, SHARE_SAFE_PALETTE } from "@/config/theme";
import { PortfolioRingCard, type RingSegment } from "../../../header-menu/share/portfolio-ring-card";
import { StockIcon } from "../tabs/stock-tab";
import { GOLD_TEXT, KIND_COLOR, KIND_LABEL, personaColor, PERSONA_NAME, SOFT_CARD, onColor, type Kind } from "./story-theme";

export const AI_LABEL = "AI 투자자";
export const HUMAN_NOTE = "투자 권유가 아닌 개인 의견이에요";
export const AI_NOTE = "투자 권유가 아닌 AI의 논점 정리예요";
export const AI_VOICE_NOTE = "투자 권유가 아닌 AI의 가상 이야기예요";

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

export function AiLabel() {
  return <span data-testid="story-ai-label" className="inline-flex shrink-0 items-center rounded-full bg-foreground px-2 py-0.5 text-xs font-bold text-background">{AI_LABEL}</span>;
}

/** 카테고리 배지 — v9: 화면 카테고리는 topic이 아니라 첨부 종류(attach.kind). 첨부가 없으면 렌더 0 */
export const kindOf = (post: Pick<FeedPost, "attach">): Kind => (post.attach?.kind === "sector" ? "sector" : post.attach?.kind === "holdings" ? "holdings" : "none");
export function KindBadge({ kind }: { kind: Kind }) {
  if (kind === "none") return null;
  const c = KIND_COLOR[kind];
  return <span data-testid="story-kind-badge" className="shrink-0 rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: c, color: onColor(c) }}>{KIND_LABEL[kind]}</span>;
}

/** 포트폴리오(분야 비중) — 인증카드 포트폴리오 비중 링(PortfolioRingCard) 재사용. 조각 안 로고 0, 라벨 %는 정수. 링 애니메이션 없음 */
export function SectorRing({ attach, testId = "story-attach-sector", compact }: { attach: Extract<FeedAttach, { kind: "sector" }>; testId?: string; compact?: boolean }) {
  const cells = [...attach.buckets.map((b) => ({ key: b.key, pct: b.pct5 })), ...(attach.otherPct5 > 0 ? [{ key: "그 외", pct: attach.otherPct5 }] : [])];
  const label = cells.map((c) => `${c.key} ${c.pct}%`).join(", ");
  const segments: RingSegment[] = cells.map((c, i) => ({ key: c.key, name: c.key, ticker: "", isForeign: false, truePct: c.pct, color: c.key === "그 외" ? SHARE_ETC_COLOR : SHARE_SAFE_PALETTE[i % SHARE_SAFE_PALETTE.length] }));
  // 폭 300px 미만이면 링 밖 라벨(겹침·글자 끊김) 대신 링 + 아래 범례 1열
  const ref = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const on = () => setNarrow(el.clientWidth < 300);
    on(); const ro = new ResizeObserver(on); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  if (compact) { // 글쓰기 카드용 — 링 88px + 범례, 링 밖 라벨 0
    return (
      <div data-testid={testId} role="img" aria-label={label} className="flex items-center gap-3 [--ring-divider:var(--card)]">
        <div className="w-[88px] shrink-0"><PortfolioRingCard segments={segments} responsive hideMarks trueArcs pctDigits={0} sideExtra={0} hideLabels /></div>
        <ul className="flex min-w-0 flex-1 flex-col gap-1">
          {cells.map((c, i) => (
            <li key={c.key} className="flex items-center gap-2 text-xs">
              <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: segments[i].color }} />
              <span className="min-w-0 flex-1 truncate">{c.key}</span>
              <span className="shrink-0 font-bold tabular-nums">{c.pct}%</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  return (
    <div data-testid={testId} className="flex flex-col gap-1.5">
      <span className="text-xs font-bold text-muted-foreground">포트폴리오</span>
      <div ref={ref} role="img" aria-label={label} className={`mx-auto w-full max-w-[420px] [--ring-divider:var(--card)] ${narrow ? "" : "-mx-2 w-[calc(100%+1rem)] max-w-[436px]"}`}>
        <PortfolioRingCard segments={segments} responsive hideMarks trueArcs pctDigits={0} sideExtra={narrow ? 0 : 120} hideLabels={narrow} />
      </div>
      {narrow && (
        <ul data-testid="story-sector-legend" className="flex flex-col gap-1">
          {cells.map((c, i) => (
            <li key={c.key} className="flex items-center gap-2 text-sm">
              <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: segments[i].color }} />
              <span className="min-w-0 flex-1 break-keep">{c.key}</span>
              <span className="shrink-0 font-bold tabular-nums">{c.pct}%</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** 해외 종목은 영문 티커(로고 조회 방식이 다르다) */
const isForeignTicker = (ticker: string): boolean => /^[A-Z]/.test(ticker);
/** 해외주식은 이름 대신 티커로 보인다(표시만 — 저장값은 그대로라 예전 글에도 적용).
 * 글에는 티커만 있어 분류 대신 티커 모양으로 가른다: 지원 종목 중 국내 코드는 숫자로, 해외(USD)는 영문으로 시작한다 */
export const holdingLabel = (ticker: string, name: string): string => (/^[A-Z]/.test(ticker) ? ticker : name);
export function HoldingChips({ attach }: { attach: Extract<FeedAttach, { kind: "holdings" }> }) {
  return (
    <div data-testid="story-attach-holdings" className="flex flex-col gap-1.5">
      <span className="text-xs font-bold text-muted-foreground">종목</span>
      <div className="flex flex-wrap gap-1.5">
        {attach.items.map((it, i) => (
          <span key={it.ticker} data-testid="story-holding-chip" className="inline-flex min-h-[30px] max-w-full flex-wrap items-center gap-x-1 rounded-2xl bg-muted px-3 py-1 text-sm font-bold shadow-sm">{/* 좁으면 조각째 다음 줄로 — 조각 안에서는 끊지 않는다 */}
            <span className="inline-flex min-w-0 items-center gap-1">
              <StockIcon ticker={it.ticker} name={it.name} isForeign={isForeignTicker(it.ticker)} color={SHARE_SAFE_PALETTE[i % SHARE_SAFE_PALETTE.length]} />
              <span title={it.name} className="min-w-0 break-keep [overflow-wrap:anywhere]">{holdingLabel(it.ticker, it.name)}</span>
            </span>
            {it.pct5 != null && <span className="whitespace-nowrap tabular-nums text-muted-foreground">{it.pct5}%</span>}
            {(it.qb || it.rb) && (
              <span className="inline-flex flex-wrap gap-x-1 text-xs font-normal tabular-nums text-muted-foreground">
                {it.qb && <span data-testid="story-holding-qb" className="whitespace-nowrap">{qbLabel(it.qb)}</span>}
                {it.rb && <span data-testid="story-holding-rb" className="whitespace-nowrap">· {rbLabel(it.rb)}</span>}
              </span>
            )}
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
  if (ai.voice) { // 새 정기 글 — 1인칭 본문 + 질문 1개(구 글·첫 댓글·종합은 아래 구조형)
    return (
      <div data-testid="story-ai-voice" className="flex flex-col gap-2 text-base leading-relaxed">
        <p className="whitespace-pre-wrap break-keep [overflow-wrap:anywhere] text-pretty">{ai.voice.text}</p>
        {ai.question && (<><Sub>묻고 싶어요</Sub><p className="font-semibold text-pretty">{ai.question}</p></>)}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 text-base leading-relaxed">
      <p className="font-semibold text-pretty break-keep [overflow-wrap:anywhere]">{ai.issue}</p>
      <Sub>이런 시각이 있어요</Sub>
      <ul className="list-disc pl-5">{ai.pros.map((t) => <li key={t} className="break-keep [overflow-wrap:anywhere]">{t}</li>)}</ul>
      <Sub>다른 시각도 있어요</Sub>
      <ul className="list-disc pl-5">{ai.cons.map((t) => <li key={t} className="break-keep [overflow-wrap:anywhere]">{t}</li>)}</ul>
      {ai.notes && ai.notes.length > 0 && <><Sub>나온 이야기</Sub><ul className="list-disc pl-5">{ai.notes.map((t) => <li key={t} className="break-keep [overflow-wrap:anywhere]">{t}</li>)}</ul></>}
      <Sub>남은 질문</Sub>
      <p className="text-pretty">{ai.question}</p>
    </div>
  );
}

/** 동향 1줄 — 공식 기관 발표 요약(출처 기관·날짜 표기, 링크 0) */
/** 글에 붙는 참고 1줄 — 동향 줄과 절세 메모가 같은 모양 */
function NoteLine({ testid, label, text, meta, href }: { testid: string; label: string; text: string; meta: string; href?: string }) {
  return (
    <p data-testid={testid} className="rounded-xl bg-muted/60 px-3 py-2 text-sm text-pretty break-keep [overflow-wrap:anywhere]">
      <span className={`mr-1.5 text-xs font-bold ${GOLD_TEXT}`}>{label}</span>{text} <span className="inline-block max-w-full text-xs text-muted-foreground">({href ? <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring/50">{meta}</a> : meta})</span>
    </p>
  );
}
export function TrendLine({ t }: { t: NonNullable<AiBody["trend"]> }) {
  const [, m, d] = t.date.split("-");
  return <NoteLine testid="story-trend" label="참고한 소식" text={t.text} meta={`${t.src}, ${Number(m)}/${Number(d)}`} href={t.url?.startsWith("https://") ? t.url : undefined} />;
}
/** 절세 메모 — 저장된 사실 ID로 팩 원문·출처·연도를 그대로 보여 준다(모델 문장 0) */
export function TaxMemo({ ids }: { ids: string[] | undefined }) {
  const f = memoFact(ids);
  return f ? <NoteLine testid="story-tax-memo" label="절세 메모" text={f.text} meta={`${taxSourceName(f.url)}, ${f.year}년 자료`} /> : null;
}

/** AI 가상 보유 카드 — 상세·주식 목록 행 톤(`StockIcon` + ASSET_THEME 이름·메타 토큰 재사용): 이름 · 가상 수량·분야 · 비중.
 *  가격·평가금액·수익률·평단 열은 아예 두지 않는다. 도담(손실 구간 가정)은 분야 이름 행(종목 0). 참고 문구는 AiFootnote 한 줄로 모았다 */
export function VirtualHolding({ persona, attach, months }: { persona: AiBody["p"]; attach: FeedAttach; months?: number }) {
  const loss = VIRTUAL_PORTFOLIOS[persona]?.status === "loss";
  const color = personaColor(persona);
  return (
    <div data-testid="story-virtual-holding" className="flex flex-col gap-1.5 rounded-2xl bg-muted/40 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span data-testid="story-virtual-chip" className="rounded-full bg-foreground px-2 py-0.5 text-xs font-bold text-background">AI 가상 보유</span>
        {loss && <span data-testid="story-virtual-status" className="rounded-full bg-muted px-2 py-0.5 text-xs font-bold">{LOSS_CHIP}</span>}
        <span className="text-sm font-semibold">{PERSONA_NAME[persona]}의 가상 보유 구성</span>
        {months != null && <span data-testid="story-virtual-period" className="text-xs font-bold text-muted-foreground">· {monthsText(months)} 보유</span>}
      </div>
      {attach.kind === "holdings" ? (
        <ul data-testid="story-virtual-rows" className="flex flex-col divide-y divide-foreground/10">
          {attach.items.map((it) => (
            <li key={it.ticker} data-testid="story-virtual-row" className="flex items-center gap-2.5 py-2">
              <StockIcon ticker={it.ticker} name={it.name} isForeign={isForeignTicker(it.ticker)} color={color} />
              <div className={`${ASSET_THEME.cardInfoLeft} min-w-0`}>
                <span title={it.name} className={ASSET_THEME.cardInfoName}>{holdingLabel(it.ticker, it.name)}</span>
                <div className={`${ASSET_THEME.cardInfoMeta} flex-wrap text-xs text-muted-foreground`}>
                  {it.qb && <span data-testid="story-virtual-qty" className="whitespace-nowrap tabular-nums">가상 {qbLabel(it.qb)}</span>}
                  {it.sector && <span className="whitespace-nowrap">{it.qb ? "· " : ""}{it.sector}</span>}
                </div>
              </div>
              {it.pct5 != null && <span className={`${ASSET_THEME.cardAmountMain} shrink-0`}>{it.pct5}%</span>}
            </li>
          ))}
        </ul>
      ) : (
        <SectorRing attach={attach} testId="story-virtual-sectors" />
      )}
    </div>
  );
}
/** AI 글·댓글 하단 참고 문구 — 1줄 요약 + `자세히` 펼침(승인된 안내 문장은 모두 펼침 안). 본문과 위 여백으로 구분하는 작은 muted 텍스트 */
export function AiFootnote({ persona, kind }: { persona: AiBody["p"]; kind: "voice" | "post" | "comment" }) {
  const loss = VIRTUAL_PORTFOLIOS[persona]?.status === "loss";
  const head = kind === "comment" ? "AI 정리 · 추천 아님" : "AI 가상 구성 · 실제 보유·추천 아님";
  return (
    <details data-testid="story-ai-footnote" className="group mt-0 min-w-0 break-keep text-xs text-muted-foreground [overflow-wrap:anywhere]">
      <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <span>{head}</span>
        <span className="whitespace-nowrap font-bold underline underline-offset-2 group-open:hidden">자세히</span>
        <span className="hidden whitespace-nowrap font-bold underline underline-offset-2 group-open:inline">접기</span>
      </summary>
      <div className="flex flex-col gap-1 pb-1">
        <p data-testid="story-virtual-note">{kind === "voice" ? AI_VOICE_NOTE : AI_NOTE}</p>
        {kind === "voice" && (
          <>
            <p>{PORTFOLIO_ASOF} · 글마다 다시 짠 가상 구성이에요</p>
            <p>{loss ? LOSS_NOTE : PORTFOLIO_NOTE}</p>
            <p data-testid="story-virtual-profile">{PERSONA_NAME[persona]} · {PROFILE_LINES[persona]}</p>
          </>
        )}
      </div>
    </details>
  );
}
const monthsText = (mo: number): string => (mo < 12 ? `${mo}개월` : mo % 12 === 0 ? `${mo / 12}년` : `${Math.floor(mo / 12)}년 ${mo % 12}개월`);

export function PostCard({ post, mine, detail, onOpen, preview, nickname, hot }: { hot?: boolean; post: FeedPost; mine?: boolean; detail?: boolean; onOpen?: () => void; preview?: boolean; nickname?: string }) {
  const isAi = !!post.ai;
  const tc = KIND_COLOR[kindOf(post)];
  const style: CSSProperties | undefined = isAi ? { backgroundImage: `linear-gradient(135deg, ${tc}17, transparent 60%)`, boxShadow: `0 10px 28px ${tc}47` } : undefined;
  return (
    <article data-testid={isAi ? "story-ai-post" : "story-post"} className={`flex flex-col gap-3 p-4 ${SOFT_CARD}`} style={style}>
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {isAi && post.ai && <AiLabel />}
        <KindBadge kind={kindOf(post)} />
        <span className="text-sm font-bold">{isAi ? (post.ai ? PERSONA_NAME[post.ai.p] : "") : nickname ?? post.nick ?? nicknameOf(post.h)}</span>
        {hot && <span data-testid="story-hot-badge" className="shrink-0 rounded-full bg-orange-500/10 px-2 py-0.5 text-xs font-bold text-orange-700 dark:text-orange-400">HOT</span>}
        {!preview && <span className="text-xs text-muted-foreground">{timeText(post.at)}</span>}
        {mine && <span data-testid="story-mine-chip" className={`rounded-full px-2 py-0.5 text-xs font-bold ring-1 ring-amber-500/50 ${GOLD_TEXT}`}>내 글</span>}
      </header>
      {isAi && post.ai?.trend && post.ai.voice?.t === "news" && <TrendLine t={post.ai.trend} />} {/* news 유형만 — 구 글의 본문 무관 동향은 숨김 */}
      {isAi && post.ai ? <AiBlock ai={post.ai} /> : <p className={`whitespace-pre-wrap break-keep [overflow-wrap:anywhere] text-base font-semibold leading-[1.55] text-pretty ${detail || preview ? "" : "line-clamp-3"}`}>{post.body}</p>}
      {isAi && post.ai?.voice?.tax && <TaxMemo ids={post.ai.voice.tax} />}
      {post.attach && (
        <div data-testid="story-attach" className="mt-1">{/* 본문과 보유 구성 사이 16px(카드 gap-3 + 4px) */}
          {isAi && post.ai ? <VirtualHolding persona={post.ai.p} attach={post.attach} months={post.ai.voice?.mo} />
            : post.attach.kind === "sector" ? <SectorRing attach={post.attach} /> : <HoldingChips attach={post.attach} />}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-start justify-between gap-x-2">
        <div className="min-w-0 flex-1 basis-48">
          {isAi && post.ai ? <AiFootnote persona={post.ai.p} kind={post.ai.voice ? "voice" : "post"} /> : <p className="flex min-h-10 items-center text-xs text-muted-foreground">{HUMAN_NOTE}</p>}
        </div>
        {onOpen && (
          <button type="button" data-testid="story-post-open" onClick={onOpen} className={`tap-row -mr-1 ml-auto flex min-h-10 shrink-0 items-center gap-0.5 text-sm font-bold outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${GOLD_TEXT}`}>
            {post.comments.length ? <span data-testid="story-comment-total" className="tabular-nums">댓글 {post.comments.length}</span> : "댓글 달기"} <ChevronRight aria-hidden className="size-4" />
          </button>
        )}
      </div>
    </article>
  );
}

export function CommentRow({ c, mine, isAuthor, pendingId }: { c: FeedComment; mine?: boolean; isAuthor?: boolean; pendingId?: string }) {
  const ai = c.ai;
  const color = ai ? personaColor(ai.p) : undefined;
  return (
    <li data-testid={ai ? "story-ai-first" : "story-comment"} data-pending-id={pendingId} className={`flex flex-col gap-1.5 py-3 ${ai ? "border-l-[5px] pl-3" : ""}`} style={ai ? { borderLeftColor: color } : undefined}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {ai ? <><AiLabel /><span className="text-sm font-bold">{PERSONA_NAME[ai.p]}</span></> : <span className="text-sm font-bold">{c.nick ?? nicknameOf(c.h)}</span>}
        {isAuthor && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-bold">글쓴이</span>}
        {mine && !ai && <span className={`rounded-full px-2 py-0.5 text-xs font-bold ring-1 ring-amber-500/50 ${GOLD_TEXT}`}>내 댓글</span>}
        <span className="text-xs text-muted-foreground">{timeText(c.at)}</span>
      </div>
      {ai ? <AiBlock ai={ai} /> : <p className="whitespace-pre-wrap break-keep [overflow-wrap:anywhere] text-base leading-relaxed text-pretty">{c.body}</p>}
      {ai && <AiFootnote persona={ai.p} kind="comment" />}
    </li>
  );
}
