// 종목 이야기 기기 쪽 로직(#616 1-a, spec 2·3.4) — feed를 화면 수명 동안 메모리에 1회 받아 타일·블록·방이 공유한다(5분 뒤 재요청, 저장소·HTTP 캐시 0).
// 내 종목과의 대조는 기기에서만 한다: 서버로는 질의·종목 값이 나가지 않는다.
import type { Stock } from "@/types/asset";
import { normalizeTicker } from "@/lib/finance/finance-service";
import { kstTodayString } from "@/lib/asset/import-inherit";
import { isTrialMode } from "@/lib/trial/trial-mode";
import { fixtureFeed } from "./fixtures";
import type { ForumFeed, ForumPost } from "./types";

export const FEED_URL = "/api/forum/feed";
export const FEED_TTL_MS = 5 * 60_000;

export type FeedState = { status: "loading" } | { status: "ready"; feed: ForumFeed } | { status: "error" };

const LOADING: FeedState = { status: "loading" };
const ERROR: FeedState = { status: "error" };
const ERROR_HOLD_MS = 30_000; // 오류 직후 같은 화면 수명 안 재요청 폭주 방지
let cache: { at: number; state: FeedState } | null = null;
let errorAt = 0;
let trialSnap: { date: string; state: FeedState } | null = null;
let inflight: Promise<FeedState> | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
export const subscribeFeed = (l: () => void): (() => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** 안정된 스냅샷(useSyncExternalStore용) — 체험은 예시 글(오늘 KST로 치환), 그 밖은 메모리 캐시(5분) */
export function getFeedSnapshot(now = Date.now()): FeedState {
  if (isTrialMode()) {
    const d = kstTodayString(now);
    if (!trialSnap || trialSnap.date !== d) trialSnap = { date: d, state: { status: "ready", feed: fixtureFeed(d) } };
    return trialSnap.state;
  }
  if (cache && now - cache.at < FEED_TTL_MS) return cache.state;
  if (errorAt && now - errorAt < ERROR_HOLD_MS) return ERROR;
  return LOADING;
}
export const getServerFeedSnapshot = (): FeedState => LOADING;

/** 테스트·시드용 */
export function __resetFeedCache(feed?: ForumFeed): void {
  cache = feed ? { at: Date.now(), state: { status: "ready", feed } } : null;
  errorAt = 0; inflight = null; trialSnap = null;
  notify();
}

export function isFeed(v: unknown): v is ForumFeed {
  const f = v as Partial<ForumFeed> | null;
  return !!f && typeof f.paused === "boolean" && Array.isArray(f.today) && !!f.latest && typeof f.latest === "object";
}

export async function loadFeed(): Promise<FeedState> {
  const snap = getFeedSnapshot();
  if (snap.status !== "loading") return snap;
  if (inflight) return inflight;
  inflight = (async (): Promise<FeedState> => {
    try {
      const res = await fetch(FEED_URL, { method: "GET" }); // 질의·body 0
      if (!res.ok) { errorAt = Date.now(); return ERROR; }
      const json: unknown = await res.json();
      if (!isFeed(json)) { errorAt = Date.now(); return ERROR; }
      cache = { at: Date.now(), state: { status: "ready", feed: json } };
      errorAt = 0;
      return cache.state;
    } catch {
      errorAt = Date.now();
      return ERROR;
    } finally {
      inflight = null;
    }
  })();
  const r = await inflight;
  notify();
  return r;
}

export interface MyRoom { ticker: string; name: string; post: ForumPost }

/** 내 종목(티커 정규화·증권사 합침, 보유 중만) 중 `latest`에 글이 있는 종목 — 가나다순 */
export function myRooms(stocks: readonly Stock[], feed: ForumFeed): MyRoom[] {
  const seen = new Map<string, string>();
  for (const s of stocks) {
    if (!s.ticker || s.quantity <= 0 || s.inactiveStatus === "delisted") continue;
    const t = normalizeTicker(s).toUpperCase();
    if (t && !seen.has(t)) seen.set(t, s.name);
  }
  const out: MyRoom[] = [];
  for (const [ticker, name] of seen) { const post = feed.latest[ticker]; if (post) out.push({ ticker, name, post }); }
  return out.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)); // 코드포인트순 = 한글 가나다순(ICU 의존 0)
}

export const shortDate = (date: string): string => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
export const isToday = (post: ForumPost, today: string): boolean => post.date === today;
/** M3 라벨 — 오늘이면 `오늘의 쟁점 · 오늘`, 아니면 `최근 쟁점 · M/D 작성` */
export const postLabel = (post: ForumPost, today: string): string => (isToday(post, today) ? "오늘의 쟁점 · 오늘" : `최근 쟁점 · ${shortDate(post.date)} 작성`);
export const roomRowLabel = (post: ForumPost, today: string): string => `AI 쟁점 있음 · ${isToday(post, today) ? "오늘" : shortDate(post.date)}`;

/** 타일 보조 줄 — 로딩·0곳은 기본 `오늘의 쟁점 읽기`, 정지 `잠시 쉬고 있어요`, 오류는 줄 없음(null) */
export function tileSubline(state: FeedState, mine: MyRoom[]): string | null {
  if (state.status === "error") return null;
  if (state.status === "ready" && state.feed.paused) return "잠시 쉬고 있어요";
  if (state.status === "ready" && mine.length > 0) return `AI 쟁점 ${mine.length}곳`;
  return "오늘의 쟁점 읽기";
}

/** 오늘 사실 줄 — 기기 값(전일 대비·52주 안 위치). 서버·LLM으로 가지 않는다 */
export function factsFromPoints(points: readonly { c: number }[]): { prev: number | null; pos52: number | null } {
  if (points.length < 2) return { prev: null, pos52: null };
  const last = points[points.length - 1].c;
  const before = points[points.length - 2].c;
  const lo = Math.min(...points.map((p) => p.c));
  const hi = Math.max(...points.map((p) => p.c));
  return { prev: before > 0 ? ((last - before) / before) * 100 : null, pos52: hi > lo ? Math.round(((last - lo) / (hi - lo)) * 100) : null };
}
