// 5.277 #616 1-a — 종목 이야기 화면 렌더(AI 표시 3종·상태·내 종목 방·타일·규칙 카드·금지 문자열·새 저장 키 0)
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import type { Stock } from "@/types/asset";

const h = vi.hoisted(() => ({ stocks: [] as unknown[], state: { status: "loading" } as unknown }));
vi.mock("@/hooks/use-forum-feed", () => ({ useForumFeed: () => h.state }));
vi.mock("@/contexts/asset-data-context", () => ({ useAssetData: () => ({ assetData: { stocks: h.stocks, transactions: [] }, exchangeRates: { USD: 1400, JPY: 9 } }) }));
vi.mock("../../../../layout/navigation/navigation-context", () => ({ useAssetNavigation: () => ({ navigate: () => {} }) }));

import { __resetFeedCache, getFeedSnapshot, loadFeed, myRooms, type FeedState, postLabel, roomRowLabel, tileSubline, factsFromPoints } from "@/lib/forum/client";
import { fixtureFeed } from "@/lib/forum/fixtures";
import * as copy from "@/lib/forum/copy";
import { kstTodayString } from "@/lib/asset/import-inherit";
import { ForumBlock } from "../forum-block";
import { PostCard, tailLinkLabel } from "../forum-parts";
import { RulesCard, StockForumView } from "../forum-room-view";

const TODAY = kstTodayString();
const text = (html: string) => html.replace(/<[^>]+>/g, "");
const st = (id: string, ticker: string, o: Partial<Stock> = {}): Stock => ({ id, category: "domestic", name: `종목${ticker}`, ticker, quantity: 1, averagePrice: 100, currentPrice: 100, currency: "KRW", purchaseDate: "2026-01-01", ...o } as Stock);
const FORBIDDEN = /사요|팔아요|전망|기대|추천|찬반|게시판/;

const ready = (feed = fixtureFeed(TODAY)): FeedState => ({ status: "ready", feed });
beforeEach(() => { h.stocks = []; h.state = { status: "loading" }; __resetFeedCache(); });

describe("AI 표시 3종·면책 — 카드마다 누락 0", () => {
  const f = fixtureFeed(TODAY);
  it("PostCard: AI 칩(aria-label) · `· 가상 투자자` · `AI가 쓴 글이에요` · 면책, 손익색·금지 문자열 0", () => {
    for (const p of f.today) {
      const html = renderToStaticMarkup(<PostCard post={p} today={TODAY} open={false} onToggle={() => {}} onProfile={() => {}} />);
      expect(html).toContain('aria-label="AI 작성"');
      expect(text(html)).toContain("· 가상 투자자");
      expect(text(html)).toContain("AI가 쓴 글이에요");
      expect(text(html)).toContain("투자 권유가 아닌 AI의 논점 정리예요");
      expect(html).not.toMatch(/text-(rose|red|blue)-|bg-(rose|red|blue)-/);
      expect(text(html)).not.toMatch(FORBIDDEN);
    }
  });
  it("펼침 본문은 닫힘에서 inert, 근거 2+2·질문이 DOM에 있고 열림 240ms·닫힘 180ms 전환", () => {
    const p = f.today[0];
    const closed = renderToStaticMarkup(<PostCard post={p} today={TODAY} open={false} onToggle={() => {}} />);
    expect(closed).toContain('aria-expanded="false"');
    expect(closed).toContain("inert");
    expect(closed).toContain("duration-[180ms]");
    const open = renderToStaticMarkup(<PostCard post={p} today={TODAY} open onToggle={() => {}} />);
    expect(open).toContain('aria-expanded="true"');
    expect(open).toContain("duration-[240ms]");
    expect(text(open)).toContain(copy.PRO_HEAD);
    expect(text(open)).toContain(copy.CON_HEAD);
    expect(text(open)).toContain(p.question);
    expect(open.match(/<li/g)).toHaveLength(4);
  });
  it("블록용 카드(접기 없음)에는 question이 없다(M4)", () => {
    const p = f.today[0];
    const html = renderToStaticMarkup(<PostCard post={p} today={TODAY} clampIssue />);
    expect(text(html)).not.toContain(p.question);
    expect(html).toContain("line-clamp-2");
  });
  it("하람 링크 0, 다온·가온은 내 종목일 때만 명사형 꼬리 줄", () => {
    expect(tailLinkLabel("haram", true)).toBeNull();
    expect(tailLinkLabel("daon", false)).toBeNull();
    expect(tailLinkLabel("daon", true)).toBe("내 배당 기록");
    expect(tailLinkLabel("gaon", true)).toBe("환율 영향 보기");
    const html = renderToStaticMarkup(<PostCard post={f.today[0]} today={TODAY} open={false} onToggle={() => {}} tail={{ label: "내 배당 기록", onClick: () => {} }} />);
    expect(html).toContain('data-testid="forum-tail-link"');
    const opened = renderToStaticMarkup(<PostCard post={f.today[0]} today={TODAY} open onToggle={() => {}} tail={{ label: "내 배당 기록", onClick: () => {} }} />);
    expect(opened).not.toContain("forum-tail-link"); // 펼친 글에는 비노출(8-1)
  });
});

describe("라벨·타일·내 종목 방 규칙(M1·M2·M3·M6)", () => {
  const f = fixtureFeed("2026-12-30");
  it("글 라벨: 오늘이면 `오늘의 쟁점 · 오늘`, 아니면 `최근 쟁점 · M/D 작성`, 방 행은 `AI 쟁점 있음 · M/D`", () => {
    expect(postLabel(f.today[0], "2026-12-30")).toBe("오늘의 쟁점 · 오늘");
    expect(postLabel(f.today[0], "2027-01-04")).toBe("최근 쟁점 · 12/30 작성");
    expect(roomRowLabel(f.today[0], "2026-12-30")).toBe("AI 쟁점 있음 · 오늘");
    expect(roomRowLabel(f.today[0], "2027-01-04")).toBe("AI 쟁점 있음 · 12/30");
  });
  it("내 종목 = 티커 정규화·증권사 합침·보유 중만·글 있는 종목만, 가나다순", () => {
    const stocks = [st("1", "005930", { name: "삼성전자" }), st("2", "005930", { name: "삼성전자" }), st("3", "000660", { name: "SK하이닉스" }), st("4", "069500", { name: "KODEX 200", quantity: 0 }), st("5", "123456", { name: "없는종목" }), st("6", "360750", { name: "TIGER 미국S&P500", inactiveStatus: "delisted" } as Partial<Stock>)];
    const rooms = myRooms(stocks, f);
    expect(rooms.map((r) => r.ticker)).toEqual(["000660", "005930"]);
  });
  it("타일 보조 줄 — N곳·0곳 기본 문구·정지·오류(줄 없음)", () => {
    const s = (feed = f) => ({ status: "ready" as const, feed });
    expect(tileSubline({ status: "loading" }, [])).toBe("오늘의 쟁점 읽기");
    expect(tileSubline(s(), [{ ticker: "a", name: "a", post: f.today[0] }, { ticker: "b", name: "b", post: f.today[1] }])).toBe("AI 쟁점 2곳");
    expect(tileSubline(s(), [])).toBe("오늘의 쟁점 읽기");
    expect(tileSubline(s({ ...f, paused: true }), [])).toBe("잠시 쉬고 있어요");
    expect(tileSubline({ status: "error" }, [])).toBeNull();
  });
  it("사실 줄 값은 기기 계산(전일 대비·52주 위치), 점이 모자라면 null", () => {
    expect(factsFromPoints([{ c: 100 }, { c: 110 }, { c: 105 }, { c: 120 }])).toEqual({ prev: ((120 - 105) / 105) * 100, pos52: 100 });
    expect(factsFromPoints([{ c: 1 }])).toEqual({ prev: null, pos52: null });
  });
});

describe("블록 — 상태별 DOM", () => {
  const html = (ticker = "005930", domestic = true) => renderToStaticMarkup(<ForumBlock ticker={ticker} domestic={domestic} facts={{ state: "ready", prev: 1.2, pos52: 60 }} />);
  it("로딩: 스켈레톤(헤더 유지)", () => { const r = html(); expect(r).toContain("forum-block-loading"); expect(r).toContain("이 종목 이야기"); });
  it("AI 쟁점 있음: 글 1개·사실 줄 `오늘 기준`(중립색)·면책, question 0", async () => {
    h.state = ready();
    const r = html();
    expect(r).toContain('data-testid="forum-block"');
    expect(r).toContain("data-screenshot-hide");
    expect(text(r)).toContain("오늘 기준 전일 대비 +1.2%");
    expect(r).toContain("forum-readonly");
    expect(text(r)).not.toContain("업황이 나쁠 때"); // 근거는 방 화면에서만
    expect(r).not.toMatch(/text-(rose|red|blue)-/);
    expect(text(r)).toContain("AI가 쓴 글이에요");
  });
  it("빈 방 2종 — 국내 `분기마다 바뀌어요`, 해외·비상장 `국내 상장 종목만`", () => {
    h.state = ready();
    expect(text(html("999999", true))).toContain("AI 가상 투자자가 다루는 종목은 분기마다 바뀌어요.");
    expect(text(html("AAPL", false))).toContain("AI는 국내 상장 종목만 다뤄요");
    expect(text(html("AAPL", false))).toContain("다른 종목 쟁점 보기");
  });
  it("끄기(paused)·feed 오류는 블록 DOM 0", async () => {
    h.state = { status: "error" };
    expect(html()).toBe("");
    h.state = ready({ ...fixtureFeed(TODAY), paused: true });
    expect(html()).toBe("");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("x"); }));
    __resetFeedCache();
    await loadFeed();
    expect(getFeedSnapshot().status).toBe("error");
    h.state = getFeedSnapshot();
    expect(html()).toBe("");
    vi.unstubAllGlobals();
  });
  it("시세 오류: 글은 그대로, 사실 줄만 오류 문구", () => {
    h.state = ready();
    const r = renderToStaticMarkup(<ForumBlock ticker="005930" domestic facts={{ state: "error", prev: null, pos52: null }} />);
    expect(text(r)).toContain("오늘 시세를 불러오지 못했어요");
    expect(text(r)).toContain("AI가 쓴 글이에요");
  });
});

describe("방 화면", () => {
  it("순서: 내 종목 방 → 오늘의 쟁점(다온 → 하람 → 가온), 면책·서버 문구, 읽기 전용 줄", () => {
    h.stocks = [st("1", "005930", { name: "삼성전자" })];
    h.state = ready();
    const r = renderToStaticMarkup(<StockForumView />);
    expect(r.indexOf("forum-my-rooms")).toBeLessThan(r.indexOf("forum-today"));
    const ids = [...r.matchAll(/data-testid="forum-ai-post" data-persona="(\w+)"/g)].map((m) => m[1]);
    expect(ids).toHaveLength(3); // 방 1 + 오늘의 쟁점 2 — 같은 글 중복 0(F1)
    expect(text(r)).toContain(copy.DISCLAIMER);
    expect(text(r)).toContain(copy.SERVER_LINE);
    expect(text(r)).toContain(copy.READONLY_LINE);
    expect(text(r)).toContain(copy.ROOM_END_NOTE);
    const room = r.slice(r.indexOf("forum-my-rooms"), r.indexOf("forum-today"));
    expect(room).not.toContain("forum-mine-chip"); // 내 종목 방 카드에 칩 없음(F1)
    expect(text(r)).not.toMatch(FORBIDDEN);
  });
  it("내 종목 방에 나온 글은 오늘의 쟁점에서 빠지고, 남는 글이 0이면 구획 제목까지 숨긴다(F1)", () => {
    const f = fixtureFeed(TODAY);
    const only = f.today.filter((p) => f.latest[p.ticker]?.id === p.id);
    h.stocks = only.map((p, i) => st(String(i), p.ticker, { name: p.name }));
    h.state = ready({ ...f, today: only });
    const r = renderToStaticMarkup(<StockForumView />);
    const pid = [...r.matchAll(/data-post-id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(pid).size).toBe(pid.length); // 같은 글 2회 0
    expect(pid.length).toBeGreaterThan(0);
    expect(r).not.toContain("forum-today");
  });
  it("내 종목 방 0행이면 안내 1줄만(구획 제목·빈 카드 0), 오늘의 쟁점은 그대로", () => {
    h.stocks = [st("1", "123456")];
    h.state = ready();
    const r = renderToStaticMarkup(<StockForumView />);
    expect(text(r)).toContain(copy.ROOM_NONE);
    expect(r).not.toContain("forum-room-row");
    expect(text(r)).not.toContain("내 종목 방내");
    expect(r).toContain("forum-today");
  });
  it("정지·오류·로딩 상태 문구", async () => {
    h.state = ready({ ...fixtureFeed(TODAY), paused: true });
    expect(text(renderToStaticMarkup(<StockForumView />))).toContain(copy.PAUSED_ROOM);
    h.state = { status: "error" };
    expect(text(renderToStaticMarkup(<StockForumView />))).toContain(copy.ERROR_ROOM);
    h.state = { status: "loading" };
    expect(renderToStaticMarkup(<StockForumView />)).toContain("forum-loading");
  });
  it("규칙 카드 — 3줄·1332·확인했어요 버튼, 인라인(모달 아님)·180ms 접힘", () => {
    const r = renderToStaticMarkup(<RulesCard onDone={() => {}} />);
    expect(text(r)).toContain("금융감독원 1332");
    expect(r.match(/<li/g)).toHaveLength(3);
    expect(r).toContain("확인했어요");
    expect(r).toContain("duration-[180ms]");
    expect(r).not.toContain('role="dialog"');
  });
});

describe("문구·저장 키·서버 전송 가드", () => {
  it("copy.ts 모든 문구에 금지 문자열 0, `보유자가 많은`·`인기`·`많이 보는`·`주목` 0, 손익 낱말 0", () => {
    const all = Object.values(copy).flatMap((v) => (Array.isArray(v) ? v : typeof v === "object" ? Object.values(v as object) : [v])).filter((v) => typeof v === "string") as string[];
    for (const s of all) { expect(s).not.toMatch(FORBIDDEN); expect(s).not.toMatch(/보유자가 많은|인기|많이 보는|주목/); }
  });
  /* eslint-disable security/detect-non-literal-fs-filename -- 테스트가 자기 소스 폴더를 읽는다 */
  it("종목 이야기 코드는 localStorage·STORAGE_KEYS를 직접 쓰지 않는다(규칙 카드 닫힘은 feature-usage 재사용, 새 로컬 키 0)", () => {
    const roots = [path.resolve(__dirname, ".."), path.resolve(__dirname, "../../../../../../../lib/forum")];
    for (const root of roots) {
      for (const f of readdirSync(root).filter((x) => /\.tsx?$/.test(x))) {
        const src = readFileSync(path.join(root, f), "utf8");
        expect(src, f).not.toMatch(/localStorage|sessionStorage|STORAGE_KEYS|document\.cookie/);
      }
    }
    expect(readFileSync(path.resolve(__dirname, "../forum-room-view.tsx"), "utf8")).toContain("dismissTip(RULES_DISMISS_ID)");
    expect(copy.RULES_DISMISS_ID).toBe("forum-rules-1a");
  });
  /* eslint-enable security/detect-non-literal-fs-filename */
  it("feed 호출은 질의·body 없음(GET, URL에 `?` 0), 사용자 종목을 보내는 코드 0", () => {
    const client = readFileSync(path.resolve(__dirname, "../../../../../../../lib/forum/client.ts"), "utf8");
    expect(client).toContain('export const FEED_URL = "/api/forum/feed"');
    expect(client).not.toMatch(/fetch\(`|fetch\(FEED_URL \+|body:|URLSearchParams/);
  });
});
