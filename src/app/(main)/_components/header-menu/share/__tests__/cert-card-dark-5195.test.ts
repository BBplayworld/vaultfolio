// #404(5.195) 인증카드 다크 미리보기 안쪽 카드(r2-1) — 다크만 바뀌고 라이트·저장 PNG(캡처 분기)는 그대로 (소스 고정)
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const dir = join(__dirname, "..");
const menu = readFileSync(join(dir, "share-menu.tsx"), "utf8");
const card = readFileSync(join(dir, "share-card.tsx"), "utf8");

const classOf = (src: string, testId: string) => {
  const head = `data-testid="${testId}" className="`;
  const i = src.indexOf(head);
  expect(i, testId).toBeGreaterThan(-1);
  return src.slice(i + head.length, src.indexOf('"', i + head.length)).split(/\s+/);
};
// 카드 루트 className 삼항 — [프리뷰, 캡처]
const cardBranches = () => {
  const m = /className=\{responsive \? "([^"]*)" : "([^"]*)"\}\n\s*>/.exec(card);
  expect(m).not.toBeNull();
  return { preview: m![1].split(" "), capture: m![2] };
};
const nonDark = (cls: string[]) => cls.filter((c) => !/(^|:)dark:/.test(c));

describe("저장 PNG 변경 0 — 캡처 분기 고정", () => {
  it("캡처 카드 배경은 흰/#000(`bg-white dark:bg-black`) 그대로, testId 등 속성 추가 없음", () => {
    expect(cardBranches().capture).toBe("relative p-3 rounded-2xl bg-white dark:bg-black");
    expect(card).toContain('data-testid={responsive ? "share-preview-card" : undefined}');
  });
});

describe("프리뷰 카드 — 다크만 `bg-card`·8px 모서리, 테두리 없음", () => {
  it("다크 클래스", () => {
    const { preview } = cardBranches();
    expect(preview).toContain("dark:bg-card");
    // qa D-1: 모바일 패딩 4px·모서리 12px(래퍼 4px와 합 8px = 내용 폭 변경 전), sm 패딩 12px·모서리 8px(바깥 틀 12px 이하)
    expect(preview).toEqual(expect.arrayContaining(["dark:p-1", "dark:rounded-lg", "sm:dark:p-3", "sm:dark:rounded-sm"]));
    expect(preview.some((c) => /^(dark:)?border/.test(c))).toBe(false);
  });
  it("라이트 diff 0 — dark: 를 빼면 기존과 같다", () => {
    expect(nonDark(cardBranches().preview).join(" ")).toBe("relative p-2 sm:p-3 rounded-2xl bg-background w-full");
  });
});

describe("셸 — 제어 바 선·띠는 다크만 제거, 래퍼는 다크만 인셋", () => {
  it("제어 바", () => {
    const bar = classOf(menu, "share-control-bar");
    expect(bar).toEqual(expect.arrayContaining(["dark:border-y-0", "dark:bg-transparent"]));
    expect(nonDark(bar).join(" ")).toBe("flex flex-col gap-2 px-3 py-2 sm:px-5 sm:py-3 border-t border-b bg-muted/20");
  });
  it("미리보기 래퍼 — 다크 모바일 4px(sm 16px, 위 4px) 인셋", () => {
    const wrap = classOf(menu, "share-preview-wrap");
    expect(wrap).toEqual(expect.arrayContaining(["dark:px-1", "dark:pt-1", "dark:pb-1", "sm:dark:px-4", "sm:dark:pt-1", "sm:dark:pb-4"]));
    // 라이트 diff 0 — dark: 를 빼면 변경 전과 같다
    expect(nonDark(wrap).join(" ")).toBe(
      "type-fixed flex-none overflow-visible sm:flex-1 sm:overflow-y-auto px-0 py-1 sm:p-4 outline-none focus:outline-none focus-visible:outline-none [&_*]:outline-none [&_*]:focus:outline-none [&_*]:focus-visible:outline-none [&_*]:ring-0 [&_*]:focus:ring-0 [&_*]:focus-visible:ring-0 [&_path]:outline-none",
    );
  });
  it("틀 배경은 5.185 그대로(`dark:bg-background`)", () => {
    expect(menu).toMatch(/<DialogContent className="[^"]*\bdark:bg-background\b/);
  });
});

describe("투자 유형 제목 — 미리보기만 어절 단위 줄바꿈(C25, 320 다크 '마니/아' 꺾임)", () => {
  it("미리보기 분기 break-keep text-balance, 캡처 분기 불변", () => {
    expect(card).toContain(
      'className={responsive ? "text-xl sm:text-2xl font-extrabold tracking-tight break-keep text-balance" : "h-[45px] leading-[45px] font-extrabold tracking-tight"}',
    );
    expect(cardBranches().capture).toBe("relative p-3 rounded-2xl bg-white dark:bg-black");
  });
});

describe("워터마크 — 다크 모바일은 카드 패딩 4px에 맞춰 12px, 캡처 분기 불변", () => {
  it("미리보기·캡처 문자열", () => {
    expect(card).toContain(
      '? "absolute top-4 sm:top-5 right-4 sm:right-5 dark:top-3 dark:right-3 sm:dark:top-5 sm:dark:right-5 flex items-baseline gap-1 pointer-events-none"\n          : "absolute top-5 right-5 flex items-baseline gap-1 pointer-events-none"}',
    );
  });
});
