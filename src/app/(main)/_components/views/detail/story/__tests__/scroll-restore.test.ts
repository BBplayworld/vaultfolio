// 5.280 — 피드 스크롤 복원: 열었던 글 위치로(높이가 바뀌어도 id 기준), 글이 없으면 저장한 scrollY
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FEED_SCROLL_TOP_GAP, feedScrollTarget } from "../scroll-restore";

describe("feedScrollTarget", () => {
  it("글이 화면 아래(rectTop 600)에 있으면 현재 scrollY에 더해 위쪽 여유만 남기고 맞춘다", () => {
    expect(feedScrollTarget(600, 0, 999)).toBe(600 - FEED_SCROLL_TOP_GAP);
    expect(feedScrollTarget(-300, 1500, 999)).toBe(1500 - 300 - FEED_SCROLL_TOP_GAP); // 새 글로 밀려도 같은 글에 맞는다
  });
  it("글이 없으면(삭제·가려짐) 열기 직전 scrollY, 음수는 0", () => {
    expect(feedScrollTarget(null, 0, 840)).toBe(840);
    expect(feedScrollTarget(10, 0, 0)).toBe(0);
  });
  it("피드는 글 id를 data-post-id로 표시하고, 열 때 id·scrollY를 저장한 뒤 상세에서 돌아오면 복원(소스 단언)", () => {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- 고정 경로 소스 읽기
    const s = readFileSync(path.resolve(__dirname, "../story-view.tsx"), "utf8");
    expect(s).toContain("data-post-id={p.id}");
    expect(s).toMatch(/lastOpen\.current = \{ id, y: window\.scrollY \}/);
    expect(s).toMatch(/behavior: "auto"/);
  });
});
