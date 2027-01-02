// 5.280 — 이야기 화면: 입구 노출 규칙(team이면 DOM 0), 글 카드 규약(AI 라벨·댓글 수 0·금액 0), 색 whitelist·모션 금지 패턴 소스 단언
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAIN_PALETTE, SHARE_ETC_COLOR, SHARE_SAFE_PALETTE } from "@/config/theme";
import { __setAuditFlagForTest, storyAuditQuery, storyVisible } from "@/lib/forum/story/audit-flag";
import type { FeedPost } from "@/lib/forum/story/types";
import { AiLabel, CommentRow, PostCard, SectorRing } from "../story-card";
import { StoryView } from "../story-view";
import { KIND_COLOR, STORY_GOLD } from "../story-theme";

vi.mock("../../../../layout/navigation/navigation-context", () => ({ useAssetNavigation: () => ({ navigate: vi.fn() }) }));

const AI = { p: "daon" as const, issue: "쟁점이에요", pros: ["가", "나"], cons: ["다", "라"], question: "어떻게 보시나요?" };
const human: FeedPost = { id: "a".repeat(32), h: "b".repeat(32), topic: "sector", body: "분야 구성이 궁금해요", at: Date.now(), comments: [], attach: { kind: "sector", buckets: [{ key: "AI 및 반도체", pct5: 50 }, { key: "금융 및 핀테크", pct5: 30 }], otherPct5: 20 } };
afterEach(() => __setAuditFlagForTest(false));

describe("노출 규칙", () => {
  it("팀 모드 기본: 입구·화면 모두 DOM 0, 실측 표식이 있으면 노출·audit 질의 on", () => {
    expect(storyVisible()).toBe(false);
    expect(storyAuditQuery()).toBe(false);
    expect(renderToStaticMarkup(<StoryView />)).toBe("");
    __setAuditFlagForTest(true);
    expect(storyVisible()).toBe(true);
    expect(storyAuditQuery()).toBe(true);
  });
});

describe("글 카드", () => {
  it("사람 글: AI 라벨 0, 면책·막대 숫자·이름, 댓글 수·반응 0", () => {
    const html = renderToStaticMarkup(<PostCard post={human} mine onOpen={() => {}} />);
    expect(html).toContain("투자 권유가 아닌 개인 의견이에요");
    expect(html).not.toContain("AI 투자자");
    expect(html).toContain("내 글");
    expect(html).toContain('aria-label="AI 및 반도체 50%, 금융 및 핀테크 30%, 그 외 20%"');
    expect(html).not.toMatch(/좋아요|인기|반응|댓글 \d/);
  });
  it("AI 글: 라벨·AI 면책·주제색 틴트, 구조 본문(쟁점·질문)", () => {
    const html = renderToStaticMarkup(<PostCard post={{ ...human, h: "ai", ai: AI, body: undefined, attach: undefined }} />);
    expect(html).toContain("AI 투자자");
    expect(html).toContain("투자 권유가 아닌 AI의 논점 정리예요");
    expect(html).toContain("어떻게 보시나요?");
    expect(html).toContain(SHARE_ETC_COLOR); // 첨부 없는 글은 중립색 틴트(카테고리 = attach.kind)
  });
  it("포트폴리오 = 비중 링(인증카드 재사용): 조각 색 = 인증카드 팔레트·그 외 회색, 라벨 % 정수, 로고 0", () => {
    const html = renderToStaticMarkup(<SectorRing attach={{ kind: "sector", buckets: [{ key: "AI 및 반도체", pct5: 50 }, { key: "금융 및 핀테크", pct5: 30 }], otherPct5: 20 }} />);
    expect(html).toContain("story-attach-sector"); expect(html).toContain("포트폴리오"); expect(html).not.toContain("분야 모양"); expect(html).toContain('role="img"');
    expect(html).toContain("AI 및 반도체 50%, 금융 및 핀테크 30%, 그 외 20%");
    const fills = [...html.matchAll(/<path[^>]*fill="(#[0-9a-fA-F]{6})"/g)].map((m) => m[1].toLowerCase());
    expect(fills).toEqual([SHARE_SAFE_PALETTE[0].toLowerCase(), SHARE_SAFE_PALETTE[1].toLowerCase(), SHARE_ETC_COLOR.toLowerCase()]);
    expect(html).toContain("50%"); expect(html).not.toContain("50.0%");
    expect(html).not.toMatch(/<img/);
  });
  it("댓글: AI 첫 댓글은 라벨 + 페르소나 색 줄, 사람 댓글은 닉네임·글쓴이 칩", () => {
    const ai = renderToStaticMarkup(<ul><CommentRow c={{ id: "c-1", h: "ai", ai: AI, at: 1 }} /></ul>);
    expect(ai).toContain("story-ai-first");
    expect(ai).toContain("AI 투자자");
    expect(ai).toContain("다온"); // 이니셜 원 대신 이름
    const hu = renderToStaticMarkup(<ul><CommentRow c={{ id: "c-2", h: human.h, body: "저도요", at: 1 }} isAuthor /></ul>);
    expect(hu).toContain("글쓴이");
    expect(renderToStaticMarkup(<AiLabel />)).toContain("AI 투자자");
  });
});

describe("머리줄·여백", () => {
  it("라벨은 'AI 투자자'뿐(이니셜 원 0), 순서는 라벨·카테고리·이름·HOT, 구성 위 여백", () => {
    expect(renderToStaticMarkup(<AiLabel />)).toMatch(/^<span data-testid="story-ai-label"[^>]*>AI 투자자<\/span>$/);
    const html = renderToStaticMarkup(<PostCard post={{ ...human, h: "ai", ai: AI, body: undefined }} hot />);
    const at = ["story-ai-label", "story-kind-badge", ">다온<", "story-hot-badge"].map((w) => html.indexOf(w));
    expect(at.every((x, i) => x >= 0 && (i === 0 || x > at[i - 1]))).toBe(true);
    expect(renderToStaticMarkup(<PostCard post={human} />)).toMatch(/data-testid="story-attach" class="mt-1"/);
    expect(renderToStaticMarkup(<PostCard post={human} />)).not.toContain("story-hot-badge");
  });
});

describe("디자인 규약 소스 단언", () => {
  const dir = path.resolve(__dirname, "..");
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- 고정 디렉터리의 소스 파일 목록
  const files = readdirSync(dir).filter((f) => /\.tsx?$/.test(f)).map((f) => ({ f, s: readFileSync(path.join(dir, f), "utf8") }));
  it("글자 수 상한 — n / 최대 카운터 명시, maxLength 대신 IME 안전 입력(use-capped-text), 댓글은 낙관적 추가(pending)", () => {
    const view = files.find((x) => x.f === "story-view.tsx")!.s, sheet = files.find((x) => x.f === "story-write-sheet.tsx")!.s;
    for (const src of [view, sheet]) { expect(src.replace(/maxLength=\{NICK_MAX\}/g, "")).not.toMatch(/maxLength=/); expect(src).toContain("useCappedText"); }
    expect(view).toMatch(/\{count\} \/ \{COMMENT_MAX\}/); expect(sheet).toMatch(/\{count\} \/ \{BODY_MAX\}/);
    const hook = files.find((x) => x.f === "use-capped-text.ts")!.s;
    expect(hook).toContain("onCompositionStart"); expect(hook).toContain("onCompositionEnd"); expect(hook).not.toMatch(/maxLength=/);
    expect(view).toContain("setPending");
    expect(view).toMatch(/setText\(""\); setPending/);
  });
  it("hex 색은 story-theme의 gold 1개뿐(나머지는 MAIN_PALETTE·SHARE_ETC_COLOR 참조)", () => {
    for (const { f, s } of files) {
      const hexes = [...s.matchAll(/#[0-9a-fA-F]{6}\b/g)].map((m) => m[0].toLowerCase());
      expect(hexes.filter((x) => x !== "#f59e0b"), f).toEqual([]);
    }
  });
  it("transition-all·will-change·분홍[7]·하늘[9] 0, 모션은 motion-safe", () => {
    for (const { f, s } of files) {
      expect(s, f).not.toMatch(/transition-all|will-change|MAIN_PALETTE\[7\]|MAIN_PALETTE\[9\]/);
      for (const m of s.matchAll(/(?<![\w-])animate-(in|pulse)/g)) expect(s.slice(Math.max(0, m.index! - 12), m.index!), `${f} 모션`).toMatch(/motion-safe:$/);
    }
  });
  it("쓰기 시트에 숫자·금액·수량 입력 칸 0", () => {
    const s = files.find((x) => x.f === "story-write-sheet.tsx")!.s;
    expect(s).not.toMatch(/type="number"|inputMode|NumberInput/);
  });
});

describe("v9 카테고리 배지·대상 규약", () => {
  it("피드 배지는 attach.kind: 포트폴리오(골드)·종목 · 비중, 첨부 없으면 배지 0, 주제 칩 문자열 0", () => {
    const sector = renderToStaticMarkup(<PostCard post={human} />);
    expect(sector).toContain("story-kind-badge"); expect(sector).toContain("포트폴리오"); expect(sector).toContain(KIND_COLOR.sector);
    const hold = renderToStaticMarkup(<PostCard post={{ ...human, attach: { kind: "holdings", items: [{ ticker: "005930", name: "삼성전자", pct5: 100 }], otherPct5: 0 } }} />);
    expect(hold).toContain("종목 · 비중"); expect(hold).toContain(KIND_COLOR.holdings);
    const none = renderToStaticMarkup(<PostCard post={{ ...human, attach: undefined }} />);
    expect(none).not.toContain("story-kind-badge");
    expect(`${sector}${hold}${none}`).not.toMatch(/경기|배당|분야 모양|안 붙임/);
  });
  it("쓰기: 주제 칩·상시 링 0, 대상 카드 2장+그냥 이야기, topic 자동 채움, 자산 닉네임 기본", () => {
    const s = readFileSync(path.resolve(__dirname, "../story-write-sheet.tsx"), "utf8");
    expect(s).not.toMatch(/write-topic|TOPIC_LABEL|안 붙임|분야 모양|ring-white\/40|ring-foreground\/25/);
    expect(s).toContain('data-testid={`write-attach-${m}`}'); expect(s).toContain('card("none"');
    expect(s).toMatch(/TARGET_TOPIC[^=]*= \{ sector: "sector", holdings: "industry", none: "cycle" \}/);
    expect(s).toContain("anonPick ?? false");
    expect(s).toContain("BRAND_PILL");
  });
});

describe("댓글 수·댓글 올리기 전 확인(대표 지시)", () => {
  const dir = path.resolve(__dirname, "..");
  it("목록 카드: 댓글이 있으면 수(tabular-nums), 0이면 '댓글 달기'", () => {
    const none = renderToStaticMarkup(<PostCard post={human} onOpen={() => {}} />);
    expect(none).toContain("댓글 달기");
    const two = renderToStaticMarkup(<PostCard post={{ ...human, comments: [{ id: "c-1", h: "x", body: "a", at: 1 }, { id: "c-2", h: "x", body: "b", at: 2 }] }} onOpen={() => {}} />);
    expect(two).toContain("댓글 2");
    expect(two).toContain("tabular-nums");
  });
  it("올리기 버튼은 확인 창을 열고, 확인 버튼(brand)에서만 전송한다", () => {
    const view = readFileSync(path.join(dir, "story-view.tsx"), "utf8");
    expect(view).toContain("onClick={askSend}");
    expect(view).toMatch(/story-comment-confirm-ok[^\n]*variant: "brand"[^\n]*onClick=\{send\}/);
    expect(view).toContain("story-comment-preview");
    // 높이 지정은 brand 변형 뒤(앞이면 h-9가 덮는다), 닫으면 초점 복귀
    expect(view).toContain('className={`${buttonVariants({ variant: "brand" })} h-12 sm:h-10`}');
    expect(view).toContain("onCloseAutoFocus={restoreFocus}");
  });
  it("규칙 거절 안내는 걸린 문장 상자 한 곳 — 오류 줄·카운터에 사유를 되풀이하지 않고 상자로 스크롤", () => {
    const sources = { view: readFileSync(path.resolve(__dirname, "../story-view.tsx"), "utf8"), sheet: readFileSync(path.resolve(__dirname, "../story-write-sheet.tsx"), "utf8") };
    for (const [f, s] of Object.entries(sources)) {
      expect(s, f).not.toContain("reasonLine");
      expect(s, f).toContain("scrollToBlocked()");
      expect(s, f).toContain("<BlockedSentences");
    }
  });
});
