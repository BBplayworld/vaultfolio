// 알림 문구·발송일 판정(#179, 4.91) — 순수 함수. 날짜표·공개 시세만 쓰고 사용자 정보는 보지 않는다. 평가어·조언·뉴스·AI 문장 0.
// 문구는 상태 안내('열렸어요')만 — 요청형·조언·금액·'내'·'보유' 0. 결산 창 첫날은 앱의 결산 창 로직(isSettlementWindowOpenDay)을 재사용한다.
import { formatCompareRate, rateTenths } from "@/lib/finance/market-compare";
import { isKrHoliday } from "@/lib/finance/kr-holidays";
import { taxDueDateById } from "@/lib/tax-utils";
import { isUsHoliday, rollbackToUsBusinessDay } from "@/lib/finance/us-holidays";
import { CARD_UNTIL_DAY, isSettlementWindowOpenDay } from "@/lib/report/settlement";
import type { PushCond, PushKind, PushPayload } from "./types";
import type { PushQuote } from "./quotes";

export const PUSH_FALLBACK_TITLE = "시크릿에셋";
export const PUSH_FALLBACK_BODY = "새 알림이 도착했어요";

/** 세금 일정 알림 날짜표(KST MM-DD, 연 7건 — 5.110). 달마다 1건, 12월만 2건. 근거 일정: tax-calendar.ts. 본문의 `{due:id}`(M/D)·`{dueK:id}`(M월 D일)는 발송 연도의 보정 마감일(taxDueDateById)로 채운다(#582 S2) — taxPushBody로 푼다 */
export const TAX_PUSH_DATES = {
  "01-15": { t: "1월 세금 일정", b: "연말정산 간소화 자료(근로자)가 1/15부터 열려요 · 부가세 2기 확정신고(사업자)는 {due:vat-2h-final}까지예요" },
  "05-01": { t: "5월은 세금 신고 기간이에요", b: "해외주식 양도소득세·종합소득세 신고는 {dueK:income-tax-final}까지예요" },
  "07-16": { t: "7월 세금 일정", b: "재산세 1기(주택 절반·건축물, 부동산) 납부가 7/16부터예요 · 부가세 1기 확정신고(사업자)도 이달이에요" },
  "09-16": { t: "9월 세금 일정", b: "재산세 2기(주택 나머지·토지, 부동산) 납부가 9/16부터예요" },
  "11-16": { t: "11월 세금 일정", b: "종합소득세 중간예납은 {due:income-tax-interim}까지예요(작년 종소세를 낸 사업·임대소득자)" },
  "12-01": { t: "12월 세금 일정", b: "종부세(고가·다주택) 납부는 {due:comprehensive-property-tax}까지 · 연금저축·IRP 세액공제는 12/31 납입분까지예요" },
  "12-24": { t: "연금저축·IRP 세액공제", b: "12/31 납입분까지예요" },
} as const satisfies Record<string, { t: string; b: string }>;

/** 본문 토큰을 발송 연도의 보정 마감일로 푼다. 모르는 id는 토큰이 남으므로 테스트가 모든 토큰 해석을 고정한다 */
export function taxPushBody(b: string, year: string | number): string {
  return b.replace(/\{(due|dueK):([a-z0-9-]+)\}/g, (all, kind: string, id: string) => {
    const d = taxDueDateById(id, year);
    if (!d) return all;
    const m = Number(d.slice(5, 7));
    const day = Number(d.slice(8, 10));
    return kind === "dueK" ? `${m}월 ${day}일` : `${m}/${day}`;
  });
}

/** '2026-11-12' → '11/12' */
export function formatMonthDay(date: string): string {
  const [, m, d] = date.split("-");
  return `${Number(m)}/${Number(d)}`;
}

export function buildSettleMessage(today: string): PushPayload {
  const month = Number(today.slice(5, 7));
  const next = month === 12 ? 1 : month + 1;
  return { m: "settle", t: `${month}월 결산이 열렸어요`, b: `${next}월 ${CARD_UNTIL_DAY}일까지 이번 달 자산 변화를 볼 수 있어요` };
}

/** 가장 가까운(오늘 포함, 없으면 다음 해) 세금 알림 문구 — preview 테스트용 */
export function nearestTaxMessage(today: string): PushPayload {
  const keys = Object.keys(TAX_PUSH_DATES).sort();
  const found = keys.find((k) => k >= today.slice(5));
  const key = found ?? keys[0];
  const year = found ? today.slice(0, 4) : String(Number(today.slice(0, 4)) + 1);
  const row = (TAX_PUSH_DATES as Record<string, { t: string; b: string }>)[key];
  return { m: "tax", t: row.t, b: taxPushBody(row.b, year) };
}

/** 오늘(KST YYYY-MM-DD) 보낼 알림 목록 — 없으면 빈 배열 */
export function pushDueOn(today: string): { kind: PushKind; payload: PushPayload }[] {
  const due: { kind: PushKind; payload: PushPayload }[] = [];
  if (isSettlementWindowOpenDay(today)) due.push({ kind: "settle", payload: buildSettleMessage(today) });
  const tax = (TAX_PUSH_DATES as Record<string, { t: string; b: string }>)[today.slice(5)];
  if (tax) due.push({ kind: "tax", payload: { m: "tax", t: tax.t, b: taxPushBody(tax.b, today.slice(0, 4)) } });
  return due;
}

// ── 시장 알림(① 아침 시장 요약·② 국내 장 마감) ────────────────────────────

export const PUSH_BIG_INDEX_TENTHS = 20; // 지수 ±2.0% 이상 = 큰 움직임(조건 pm2의 발송 기준)
export const PUSH_BIG_FX_TENTHS = 10; // 환율 ±1.0% 이상 — 본문 맨 앞으로, 조건 pm2의 발송 기준에도 포함

/** 합치기 우선순위(09시 회차) — 앞이 제목·도착 화면을 정한다. 국내 장 마감은 16시 단독 회차 */
export const PUSH_MERGE_ORDER: readonly PushKind[] = ["settle", "tax", "morning", "kr"];

// 큰 움직임 판정 기준(고정 20/10) — 본문 정렬·제목 항목 선택용. 발송 게이트(hasBig)와 분리해, 발송 기준을 바꾸는 후속(M5)이 제목·본문 정렬을 건드리지 않게 한다
const isBig = (q: PushQuote) => Math.abs(rateTenths(q.rate)) >= (q.kind === "fx" ? PUSH_BIG_FX_TENTHS : PUSH_BIG_INDEX_TENTHS);
// 조건 pm2 발송 게이트 — 지수 ±2% 또는 환율 ±1%(환율은 날짜 검증을 통과해 quotes에 들어온 경우만)
const hasBig = (qs: readonly PushQuote[]) => qs.some((q) => Math.abs(rateTenths(q.rate)) >= (q.kind === "fx" ? PUSH_BIG_FX_TENTHS : PUSH_BIG_INDEX_TENTHS));

/**
 * 제목 항목(#582 M2) — 큰 움직임 지수 중 절댓값 최대 → 없으면 큰 움직임 환율 → 없으면 등락 절댓값 최대 지수.
 * 최대가 0.0%이거나 지수가 없는데 큰 환율도 없으면 null(접미 없이 현행 제목). 환율은 등락률만 쓴다(금액·수준값 0).
 */
export function marketTitleItem(qs: readonly PushQuote[]): string | null {
  const abs = (q: PushQuote) => Math.abs(rateTenths(q.rate));
  const top = (list: readonly PushQuote[]) => list.reduce<PushQuote | null>((m, q) => (m === null || abs(q) > abs(m) ? q : m), null);
  const idx = qs.filter((q) => q.kind === "index");
  const pick = top(idx.filter(isBig)) ?? top(qs.filter((q) => q.kind === "fx" && isBig(q))) ?? top(idx);
  if (!pick || abs(pick) === 0) return null;
  return `${pick.kind === "fx" ? "환율" : pick.label} ${formatCompareRate(pick.rate)}`;
}
const withItem = (base: string, qs: readonly PushQuote[]) => {
  const item = marketTitleItem(qs);
  return item ? `${base} · ${item}` : base;
};
/** 09시 합쳐짐에서 시장 요약이 둘째 줄로 내려갈 때 쓰는 라벨 — 제목(r.t)을 파싱하지 않는다 */
const MARKET_LINE_LABEL = { morning: "아침 시장", kr: "국내 종가" } as const;

function formatQuote(q: PushQuote): string {
  return q.kind === "fx" ? `환율 ${Math.round(q.price).toLocaleString("en-US")}원(${formatCompareRate(q.rate)})` : `${q.label} ${formatCompareRate(q.rate)}`;
}

/** 큰 움직임 항목을 앞으로(나머지는 원래 순서 유지) */
function bigFirst(qs: readonly PushQuote[]): PushQuote[] {
  return [...qs.filter(isBig), ...qs.filter((q) => !isBig(q))];
}

/** 오늘(KST 날짜) 휴장하는 시장 이름 — kr/us-holidays 상수. 없으면 빈 배열 */
export function holidayMarketsOn(today: string): string[] {
  const out: string[] = [];
  if (isUsHoliday(today)) out.push("미국");
  if (isKrHoliday(today)) out.push("국내");
  return out;
}

const shiftDay = (date: string, days: number): string => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
/** 아침 회차(월~금)의 미국 기대 거래일 — 전날(KST) 기준 직전 미국 영업일. 조회 날짜와 본문 머리 `미국 M/D 종가`가 이 한 곳을 쓴다 */
export const expectedCloseDate = (today: string): string => rollbackToUsBusinessDay(new Date(`${shiftDay(today, -1)}T00:00:00Z`)).toISOString().slice(0, 10);
/** 직전 발송일(월~금 직전 평일)의 아침 요약이 이미 쓴 미국 거래일과 오늘 기대 거래일이 같으면 true — 같은 종가 반복 방지. 날짜 계산만 사용 */
export function isRepeatedClose(today: string): boolean {
  let prev = shiftDay(today, -1);
  while ([0, 6].includes(new Date(`${prev}T00:00:00Z`).getUTCDay())) prev = shiftDay(prev, -1);
  return expectedCloseDate(today) === expectedCloseDate(prev);
}

/** 오늘 직전에 미국 장이 쉰 평일(주말 제외) 중 가장 최근 날짜 — 최대 10일 전까지 */
function lastRestDate(today: string): string | null {
  for (let i = 1; i <= 10; i++) {
    const d = shiftDay(today, -i);
    if (![0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay()) && isUsHoliday(d)) return d;
  }
  return null;
}

/**
 * 아침 시장 요약(#241, 5.126) — `미국 11/23 종가 S&P 500 +0.8% · 나스닥 +1.1% | 환율 1,385원(+0.4%) | 오늘 미국 휴장`.
 * 국내 지수는 싣지 않는다(16시 '국내 장 마감' 담당). us = 직전 미국 장 종가, fx = 오늘 행 환율. 검증에 실패한 쪽은 호출부가 빈 배열로 넘기고, 둘 다 비면 null
 */
export function buildMorningMessage(today: string, us: readonly PushQuote[], fx: readonly PushQuote[], cond: PushCond): PushPayload | null {
  if (us.length === 0 && fx.length === 0) return null;
  if (cond === "pm2" && !hasBig(us) && !hasBig(fx)) return null;
  const segs: { text: string; big: boolean }[] = [];
  if (us.length > 0) segs.push({ text: `미국 ${formatMonthDay(expectedCloseDate(today))} 종가 ${bigFirst(us).map(formatQuote).join(" · ")}`, big: us.some(isBig) });
  if (fx.length > 0) segs.push({ text: fx.map(formatQuote).join(" · "), big: fx.some(isBig) });
  const ordered = [...segs.filter((x) => x.big), ...segs.filter((x) => !x.big)].map((x) => x.text);
  // 미국이 직전 아침 요약과 같은 거래일이라 시세를 비운 날은 같은 수치를 반복하지 않고 쉰 날짜만 적는다(예: '미국 11/26 휴장').
  // 오늘도 미국 휴장이면 '오늘 ○ 휴장'만 남겨 중복을 피한다. 조회 실패는 휴장으로 쓰지 않는다(반복 거래일일 때만 표기)
  const holidays = holidayMarketsOn(today);
  if (us.length === 0 && !holidays.includes("미국") && isRepeatedClose(today)) {
    const rest = lastRestDate(today);
    if (rest) ordered.push(`미국 ${formatMonthDay(rest)} 휴장`);
  }
  if (holidays.length > 0) ordered.push(`오늘 ${holidays.join("·")} 휴장`);
  return { m: "morning", t: withItem(`${formatMonthDay(today)} 아침 시장`, [...us, ...fx]), b: ordered.join(" | ") };
}

/** 국내 장 마감(16시) — `코스피 +0.5% · 코스닥 -0.3% · 환율 1,385원(+0.4%)` */
export function buildKrCloseMessage(today: string, kr: readonly PushQuote[], cond: PushCond): PushPayload | null {
  if (kr.length === 0) return null;
  if (cond === "pm2" && !hasBig(kr)) return null;
  return { m: "kr", t: withItem(`${formatMonthDay(today)} 국내 종가`, kr), b: bigFirst(kr).map(formatQuote).join(" · ") };
}

/** 09시 회차 합치기 — 우선순위 높은 종류가 제목·도착 화면, 나머지는 본문 둘째 줄에(시장 요약은 내용, 정적 안내는 제목만). 하루 1건 */
export function mergePushPayloads(list: readonly PushPayload[]): PushPayload | null {
  const sorted = [...list].sort((a, b) => PUSH_MERGE_ORDER.indexOf(a.m as PushKind) - PUSH_MERGE_ORDER.indexOf(b.m as PushKind));
  if (sorted.length === 0) return null;
  const [head, ...rest] = sorted;
  if (rest.length === 0) return head;
  // 시장 요약(morning·kr)은 제목만 붙이면 시세가 빠지므로 `아침 시장 · <본문>`으로 내용을 싣는다(라벨은 상수 — 제목 접미와 본문이 겹치지 않게 r.t를 쓰지 않는다).
  // settle·tax 같은 정적 안내는 기존처럼 제목만
  const line = rest
    .map((r) => (r.m === "morning" || r.m === "kr" ? `${MARKET_LINE_LABEL[r.m]}${r.b ? ` · ${r.b}` : ""}` : r.t))
    .join(" · ");
  return { ...head, b: `${head.b}\n${line}` };
}
