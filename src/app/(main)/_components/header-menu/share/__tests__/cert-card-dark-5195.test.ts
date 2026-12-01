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
    expect(preview).toContain("dark:rounded-sm"); // --radius 12px − 4 = 8px, 바깥 틀(sm 12px) 이하 — 동심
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
  it("미리보기 래퍼 — 다크 12px(sm 16px) 인셋, 위 4px", () => {
    const wrap = classOf(menu, "share-preview-wrap");
    expect(wrap).toEqual(expect.arrayContaining(["dark:px-3", "dark:pt-1", "dark:pb-3", "sm:dark:px-4", "sm:dark:pt-1", "sm:dark:pb-4"]));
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
