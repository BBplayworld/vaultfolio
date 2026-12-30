import { describe, expect, it } from "vitest";
import { validateUserText } from "../validate";

describe("사람 글·댓글 행동 권유 — 권하는 말투만 거절(낱말 조각 오탐 없음)", () => {
  it.each(["상담을 받아 봤어요", "농담처럼 말했어요", "삼성전자 30% 담고 있어요", "지출을 줄이니 여유가 생겨요", "ETF를 들고 있는데 궁금해요", "담아두게 됐어요", "배당이 들어오는 날이 좋아요", "지출을 줄여야 해서 고민이에요"])("통과: %s", (t) => {
    expect(validateUserText(t)).toMatchObject({ ok: true });
  });
  it.each(["삼성전자 사세요", "지금 파세요", "이건 담으세요", "삼성전자 팔아라", "비중 줄이세요", "삼성전자 추천해요", "반도체 담자", "다들 담읍시다", "삼성전자 넣읍시다", "삼성전자 사자", "지금 사자", "다 같이 파자"])("차단: %s", (t) => {
    expect(validateUserText(t).ok).toBe(false);
  });
});

describe("'사자' 낱말 오탐 보정(동물)", () => {
  it("'동물원에서 사자'는 통과, '삼성전자 사자'·'이거 사자'는 거절", () => {
    expect(validateUserText("동물원에서 사자").ok).toBe(true);
    expect(validateUserText("삼성전자 사자").ok).toBe(false);
    expect(validateUserText("이거 사자").ok).toBe(false);
  });
});
