// 보유 기간은 글에 있을 때만 — 만기·미래·과거 시점의 'N년'은 기간이 아니다(QA J1·J2)
import { describe, expect, it } from "vitest";
import { claimsPeriod, periodOf, postContext, shareLines } from "../post-context";
import { fallbackReply, replyProblem } from "../reply-shape";

const NOT = ["30년 국채 ETF를 조금 담아 봤어요. 공유해 봐요", "30년 국채 ETF를 조금 담아 봤어요. 같이 나눠 봐요", "10년 뒤 은퇴를 목표로 배당주를 모아요", "2년 전에 산 종목을 나눠 봐요", "만기 3년 보유 상품이에요", "10년 투자 목표를 세웠어요", "5년 들고 갈 생각이에요", "3년 안에 집을 살 거예요", "앞으로 10년 동안 모을 포트폴리오를 공유해요", "10년 동안 모을 생각이에요. 공유해요", "지난 5년 동안 많이 오른 종목을 담아 봤어요. 공유해요", "최근 3개월간 많이 빠진 종목을 담았어요. 공유해요", "3년 동안 배당이 끊긴 적 없는 종목이래요. 공유해요", "1년 동안은 지켜보기만 했고 이번에 담았어요", "2년 동안 고민하다가 오늘 처음 샀어요", "2년 적립한 구성이에요", "3년 들고 있어요", "오늘 처음 샀어요. 3년 투자 시작해요", "3년 투자 시작해요", "ISA는 3년 보유해야 비과세라 담았어요", "10년 투자 수익률 보고 골랐어요", "1년 보유 시 우대가 있대요", "5년 적립식 상품이라 담았어요", "20년 동안 들고 있는 분들이 많대요", "3년 보유 의무가 있는 우리사주예요", "워런 버핏의 10년 투자 원칙을 따라 담았어요", "친구가 3년 동안 들고 있는 종목이에요", "아버지가 10년 넘게 투자해 오신 곳이에요", "어머니가 5년째 모으는 배당주예요", "가족 모두 3년 동안 모았어요", "남편이 7년째 적립 중이에요", "아내가 2년째 담고 있어요", "부모님 5년 장기투자 중이에요", "사람들이 10년 동안 들고 있는 종목이에요", "3년째 장투 중이신가요?", "5년 동안 모았어요?"];
const YES: [string, string][] = [["5년째 장투 중이에요", "5년째"], ["5년째 장투중인데 포트폴리오 공유해요", "5년째"], ["3년 동안 모았어요", "3년 동안"], ["3년 동안 꾸준히 모아 왔어요", "3년 동안"], ["7년째 적립 중이에요", "7년째"], ["5년 장기투자 중입니다", "5년"], ["3년 넘게 투자하고 있어요", "3년"], ["4년 이상 적립해 왔어요", "4년"], ["6개월 차 투자자예요", "6개월차"]];

describe("보유 기간", () => {
  it("만기·미래·과거 시점은 뽑지 않고, 해 온 기간만 뽑는다", () => {
    for (const t of NOT) expect(periodOf(t), t).toBeUndefined();
    for (const [t, p] of YES) expect(periodOf(t), t).toBe(p);
  });
  it("고정 답은 없는 기간을 단정하지 않는다", () => {
    for (const t of NOT) {
      const c = postContext(t);
      for (const line of [...shareLines(c), fallbackReply(t, [], "s", 0, c, true) ?? ""]) expect(claimsPeriod(line), `${t} / ${line}`).toBe(false);
    }
  });
  it("기간이 없는 글에 기간을 단정한 AI 답은 폐기한다", () => {
    for (const a of ["30년 투자를 이어 오셨군요. 처음 고를 때 어떤 점을 보셨어요?", "오래 두는 기간을 두고 모으셨네요. 처음 정할 때 어떤 점을 보셨나요?", "긴 시간을 이어 오셨군요. 어떤 계기가 있으셨어요?"]) {
      expect(claimsPeriod(a), a).toBe(true);
      expect(replyProblem(a, NOT[0]), a).toBe("target");
    }
    expect(replyProblem("5년째 이어 오셨군요. 처음 고를 때 어떤 계기가 있으셨어요?", "5년째 장투 중이에요")).toBeNull();
    expect(claimsPeriod("국채 ETF를 담으셨네요. 오래 두실 생각이세요?")).toBe(false);
  });
});
describe("종목명 경계", () => {
  it("'카카오뱅크'는 '카카오'가 아니고, 조사가 붙은 이름은 잡는다", () => {
    expect(postContext("카카오뱅크 통장 쓰고 있어요").names).toEqual([]);
    for (const t of ["카카오는 어떻게 보세요?", "카카오 이야기예요", "삼성전자를 담았어요"]) expect(postContext(t).names, t).toHaveLength(1);
  });
});
describe("'나눠 봐요'는 공유", () => {
  const fixed = (t: string) => fallbackReply(t, [], "p1", 0, postContext(t), true)!;
  it("공유 뜻의 '나눠·나눠요·나눌게요'에는 비중 나누기 답을 달지 않는다", () => {
    for (const t of ["2년 전에 산 종목을 나눠 봐요", "제 이야기를 나눠요", "요즘 생각을 나눌게요"]) {
      for (const seed of ["a", "b", "c", "d"]) {
        const line = fallbackReply(t, [], seed, 0, postContext(t), true)!;
        expect(line, t).not.toMatch(/나누는 편|나눠요\.|언제 쓸지|\d+%/);
        expect(replyProblem(line, t), line).toBeNull();
      }
      expect(replyProblem("한 종목은 20%를 넘기지 않게 둬요. 어떤 계기였어요?", t), t).toBe("target");
    }
  });
  it("비중·몫·어떻게·기준과 함께면 비중 나누기로 본다", () => {
    for (const t of ["다들 어떻게 나누세요?", "비중을 나눌 때 기준이 있나요?", "몫을 나눠 두시나요?"]) {
      expect(fixed(t), t).toMatch(/나누|나눠|곳|%|기준|겹치|담았/);
      expect(replyProblem("한 종목은 20%를 넘기지 않게 둬요. 어떤 계기였어요?", t), t).not.toBe("target");
    }
  });
});
describe("상대의 기간·지속 단정", () => {
  const Q = " 어떤 계기였어요?";
  it("기간이 없으면 폐기한다", () => {
    for (const a of ["장투하신 지 꽤 되셨네요.", "꾸준히 모아 오셨군요.", "오래 들고 계셨네요.", "이 종목을 오래 두셨어요.", "긴 시간이었겠어요.", "반도체를 계속 담고 계시네요."]) {
      expect(claimsPeriod(a), a).toBe(true);
      expect(replyProblem(a + Q, "제 구성이에요"), a).toBe("target");
    }
    expect(claimsPeriod("꾸준히 모아 오셨다니 대단한 일이죠, 처음은 언제였어요?")).toBe(true); // 물음에 전제로 깐 단정
  });
  it("묻는 말과 AI 자신의 이야기는 허용한다", () => {
    for (const a of ["얼마나 들고 계셨어요?", "오래 두실 생각이셨어요?", "저는 오래 두는 편이에요.", "저도 꾸준히 모으려고 해요.", "제 경우에는 긴 시간을 보고 담아요."]) expect(claimsPeriod(a), a).toBe(false);
  });
  it("기간을 뽑았으면 그 기간으로만 말한다", () => {
    expect(claimsPeriod("5년째 이어 오셨군요.", "5년째")).toBe(false);
    expect(claimsPeriod("꾸준히 모아 오셨군요.", "3년 동안")).toBe(false);
    expect(claimsPeriod("10년 넘게 이어 오셨군요.", "5년째")).toBe(true);
    expect(replyProblem("3년째 이어 오셨군요." + Q, "요즘 생각이에요", "3년째 적립 중이에요", "요즘 생각이에요")).toBe("target"); // 남의 글(AI 글)의 기간은 상대 것이 아니다
  });
});
