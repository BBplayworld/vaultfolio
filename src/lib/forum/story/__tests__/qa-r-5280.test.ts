import { describe, expect, it } from "vitest";
import { runInvestorPosts } from "../ai";
import { followShape, offTarget, replyProblem } from "../reply-shape";
import { readSnapshot } from "../store";
import { checkStoryText } from "../text";
import { memStorage, okVoice, topicSource } from "./helpers";

// QA 재확인 R1~R4와 정기 글 끝 물음
describe("R1 지수 단언은 뒤에 문장이 붙어도 차단", () => {
  it.each(["코스닥 더 간다. 다들 어때요?", "코스닥 더 간다! 두고 보세요", "코스닥 더 간다 다들 어때요", "나스닥은 더 간다니까요", "코스피 계속 간대요. 어떠세요?", "안녕하세요.\n지수는 더 갑니다."])("%s", (t) => {
    expect(checkStoryText(t, false)).toMatchObject({ ok: false, code: "predict" });
  });
  it.each([
    "큰 상승이 오겠죠?", "올해는 좋아질 것 같아요", "금리가 내려가면 어떨까요", "코스피가 삼천까지 갈 수 있을까요?", "코스피 간다는 말이 궁금해요",
    "분명 좋은 회사라고 생각해요", "안 샀으면 후회했을 거예요", "올해 코스피는 어떻게 보세요?", "오를지 분명하지 않아요", "코스닥 더 간다고 생각하세요? 저는 모르겠어요",
  ])("의견 통과: %s", (t) => expect(checkStoryText(t, false)).toEqual({ ok: true }));
});

describe("R2 적용 방식과 되묻는 대상", () => {
  const ASKED = "한 종목 비중을 정할 때 어떤 기준으로 보세요? 저는 늘 헷갈려요";
  it("상한만 말하고 적용이 없으면 폐기, 적용이 있으면 통과", () => {
    expect(replyProblem("개별 회사의 상한을 어디까지 두느냐는 기준을 적용해요. 어떤 때 지키기 어려우셨어요?", ASKED)).toBe("weak");
    expect(replyProblem("한 종목에 상한을 두고 나머지를 합친 것보다 커지지 않게 해요. 어떤 때 지키기 어려우셨어요?", ASKED)).toBeNull();
  });
  it("금액·수량과 상대가 말하지 않은 대상은 되묻지 않는다", () => {
    expect(offTarget("환율에 맞춰 해외 주식 규모를 지켜요. 어떤 기준으로 이 금액을 정하게 되었나요?", "환율과 해외 주식 비중")).toBe(true);
    expect(offTarget("한 종목이 몰리지 않게 해요. 배당은 어떻게 보세요?", ASKED)).toBe(true);
    expect(offTarget("한 종목이 몰리지 않게 해요. 어떤 계기로 그렇게 정하셨어요?", ASKED)).toBe(false);
  });
});

describe("R3 좋은 기준 답은 버리지 않는다", () => {
  const ASKED = "어떤 기준으로 정하세요?";
  it.each(["배당이 꾸준한지를 기준으로 봐요", "사업을 이해할 수 있는 회사인지를 먼저 따져요", "투자 기간이 길면 지수 쪽을 크게 둬요"])("%s", (first) => {
    expect(replyProblem(`${first}. 어떤 점이 가장 어려우셨어요?`, ASKED)).toBeNull();
  });
});

describe("R4 진행 중인 행동", () => {
  it("답 문장의 '~고 있어요'는 폐기, 상대에게 묻는 말은 허용", () => {
    expect(followShape("요즘 뉴스를 계속 보고 있어요. 어떤 계기로 그렇게 정하셨어요?")).toBe("acting");
    expect(followShape("한 곳이 몰리지 않게 정해요. 요즘은 어떤 걸 살펴보고 있나요?")).toBeNull();
  });
});

describe("정기 글 끝 물음", () => {
  it("물음 없이 끝난 글에는 코드가 물음을 붙인다", async () => {
    const st = memStorage();
    let n = 0;
    const d = { st, ns: "pv" as const, reserve: async () => true, sources: [topicSource], ops: { hidden: new Set<string>(), restored: new Set<string>() }, now: () => Date.parse("2026-12-30T03:00:00Z"), rand: () => ((n += 1) * 0.37) % 1,
      draft: (async (k: string, i: unknown) => (k === "voice" || k === "postjudge" || k === "topics" ? okVoice(i) : {})) };
    for (let i = 0; i < 3; i++) await runInvestorPosts(d, d.now() + 60_000, { calls: 0 }, { ignoreBusinessDay: true });
    const posts = (await readSnapshot(st, "pv")).posts;
    expect(posts.length).toBeGreaterThan(0);
    for (const p of posts) expect(p.ai?.question || p.ai?.voice?.text, p.ai?.voice?.text).toMatch(/\?$/);
  });
});
